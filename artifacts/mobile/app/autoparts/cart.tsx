import { useRouter } from "expo-router";
import React, { useCallback, useMemo, useRef, useState } from "react";
import {
  ActivityIndicator,
  Alert,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";
import { useFocusEffect } from "expo-router";
import { AutopartsShell } from "@/components/autoparts/AutopartsShell";
import { useAuth } from "@/context/AuthContext";
import { useLanguage } from "@/context/LanguageContext";
import {
  createAutopartsOrder,
  formatAutopartsMoney,
  isAutopartsPaymentConfirmed,
  payAutopartsOrder,
  verifyAutopartsOrderPayment,
  type AutopartsOrder,
} from "@/lib/autopartsApi";
import {
  readAutopartsCart,
  removeAutopartsCartItem,
  updateAutopartsCartQty,
  type AutopartsCartItem,
} from "@/lib/autopartsCart";
import { presentAutopartsPayment } from "@/lib/autopartsStripePay";
import { autopartsTheme as T } from "@/lib/autopartsTheme";

type AutopartsCheckoutStatus =
  | "idle"
  | "creating_order"
  | "awaiting_payment"
  | "verifying_payment"
  | "paid"
  | "canceled"
  | "failed"
  | "pending_verification";

type AutopartsFulfillment = "pickup" | "delivery";

function newCheckoutAttemptId(listingId: number, quantity: number): string {
  return `ap-${listingId}-q${quantity}-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
}

export default function AutopartsCartScreen() {
  const { t } = useLanguage();
  const { token, user } = useAuth();
  const router = useRouter();
  const [rows, setRows] = useState<AutopartsCartItem[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [checkoutStatus, setCheckoutStatus] = useState<AutopartsCheckoutStatus>("idle");
  const [fulfillmentMode, setFulfillmentMode] = useState<AutopartsFulfillment>("pickup");
  const [shipAddress, setShipAddress] = useState("");
  const [shipCity, setShipCity] = useState(String(user?.city || ""));
  const [shipPhone, setShipPhone] = useState("");
  const [paidOrderIds, setPaidOrderIds] = useState<number[]>([]);
  const checkoutLock = useRef(false);
  const attemptKeys = useRef<Map<number, { details: string; key: string; confirmedKey?: string }>>(new Map());

  const load = useCallback(async () => {
    setRows(await readAutopartsCart());
  }, []);

  useFocusEffect(
    useCallback(() => {
      void load();
    }, [load]),
  );

  const currencyTotals = useMemo(() => {
    const map = new Map<string, number>();
    for (const row of rows) {
      const cur = String(row.currency || "USD").toUpperCase();
      map.set(cur, (map.get(cur) || 0) + Number(row.price) * Number(row.quantity));
    }
    return [...map.entries()].map(([currency, total]) => ({ currency, total }));
  }, [rows]);

  async function getOrCreatePendingAutopartsOrder(
    row: AutopartsCartItem,
  ): Promise<AutopartsOrder> {
    // Keep delivery details in memory only. Never embed them in the server key.
    const details = JSON.stringify([user?.id, row.quantity, row.price, row.currency, fulfillmentMode,
      ...(fulfillmentMode === "delivery" ? [shipAddress.trim(), shipCity.trim(), shipPhone.trim(), user?.name] : [])]);
    const previous = attemptKeys.current.get(row.listingId);
    const key = previous?.details === details ? previous.key : newCheckoutAttemptId(row.listingId, row.quantity);
    const confirmedKey = previous?.confirmedKey;
    attemptKeys.current.set(row.listingId, { details, key, confirmedKey });
    const body: Record<string, unknown> = {
      listingId: row.listingId,
      quantity: row.quantity,
      fulfillmentMode,
      checkoutKey: key,
      replacesCheckoutKey: confirmedKey === key ? undefined : confirmedKey,
    };
    if (fulfillmentMode === "delivery") {
      body.shippingAddress = shipAddress.trim();
      body.shippingCity = shipCity.trim();
      body.shippingPhone = shipPhone.trim() || undefined;
      body.shippingName = user?.name || undefined;
    }
    const order = await createAutopartsOrder(body, { token: token! });
    attemptKeys.current.set(row.listingId, { details, key, confirmedKey: key });
    return order;
  }

  async function checkout() {
    if (!token || !user) {
      router.push("/auth/login" as any);
      return;
    }
    if (!rows.length || busy || checkoutLock.current) return;

    if (fulfillmentMode === "delivery") {
      if (!shipAddress.trim() || !shipCity.trim()) {
        setError(
          t("autoparts_deliveryAddressRequired") ||
            "Enter delivery address and city before checkout.",
        );
        return;
      }
    }

    checkoutLock.current = true;
    setBusy(true);
    setError(null);
    const confirmedPaid: number[] = [];

    try {
      // Snapshot current rows — unpaid items stay when we break early.
      const snapshot = [...rows];
      for (const row of snapshot) {
        setCheckoutStatus("creating_order");
        const order = await getOrCreatePendingAutopartsOrder(row);

        if (isAutopartsPaymentConfirmed({ order, paymentStatus: order.paymentStatus })) {
          await removeAutopartsCartItem(row.listingId);
          attemptKeys.current.delete(row.listingId);
          confirmedPaid.push(order.id);
          setCheckoutStatus("paid");
          continue;
        }

        setCheckoutStatus("awaiting_payment");
        const payment = await payAutopartsOrder(
          order.id,
          {},
          { token },
        );

        if (payment.payment?.alreadyPaid) {
          await removeAutopartsCartItem(row.listingId);
          attemptKeys.current.delete(row.listingId);
          confirmedPaid.push(order.id);
          setCheckoutStatus("paid");
          continue;
        }

        const secret = payment.payment?.clientSecret as string | null | undefined;
        if (!secret) {
          setCheckoutStatus("pending_verification");
          setError(
            t("autoparts_paymentConfirmFailed") ||
              "Impossible de confirmer le paiement.",
          );
          break;
        }

        const result = await presentAutopartsPayment({
          clientSecret: secret,
          orderId: order.id,
          token,
          country: user.country,
        });

        if (result.status === "canceled") {
          setCheckoutStatus("canceled");
          setError(
            t("autoparts_paymentCanceledCartKept") ||
              "Paiement annulé. Votre panier est conservé.",
          );
          break;
        }

        if (result.status === "failed" || result.status === "unavailable") {
          setCheckoutStatus("failed");
          setError(result.message || t("autoparts_paymentFailed") || "Le paiement a échoué.");
          break;
        }

        setCheckoutStatus("verifying_payment");
        const verification = await verifyAutopartsOrderPayment(order.id, { token });
        const confirmed = isAutopartsPaymentConfirmed(verification);

        if (!confirmed) {
          setCheckoutStatus("pending_verification");
          setError(
            t("autoparts_paymentPendingVerify") ||
              "Paiement en attente de confirmation.",
          );
          // Keep attempt key so retry reuses the pending order.
          break;
        }

        await removeAutopartsCartItem(row.listingId);
        attemptKeys.current.delete(row.listingId);
        confirmedPaid.push(order.id);
        setCheckoutStatus("paid");
      }

      setPaidOrderIds(confirmedPaid);
      const remaining = await readAutopartsCart();
      setRows(remaining);

      if (confirmedPaid.length && remaining.length === 0) {
        if (confirmedPaid.length === 1) {
          router.replace(`/autoparts/order/${confirmedPaid[0]}` as any);
        } else {
          router.replace("/autoparts/orders" as any);
        }
      } else if (confirmedPaid.length && remaining.length > 0) {
        setError(
          t("autoparts_partialCheckout") ||
            `${confirmedPaid.length} paid · ${remaining.length} still in cart.`,
        );
      }
    } catch (e: any) {
      setCheckoutStatus("failed");
      setError(e?.message || t("autoparts_checkoutFailed") || "Impossible de finaliser la commande.");
    } finally {
      try {
        await load();
      } finally {
        checkoutLock.current = false;
        setBusy(false);
      }
    }
  }

  const onQtyMinus = (row: AutopartsCartItem) => {
    if (row.quantity <= 1) {
      Alert.alert(
        t("autoparts_remove") || "Remove",
        t("autoparts_removeConfirm") || "Remove this part from your cart?",
        [
          { text: t("common_cancel") || "Cancel", style: "cancel" },
          {
            text: t("autoparts_remove") || "Remove",
            style: "destructive",
            onPress: () => void removeAutopartsCartItem(row.listingId).then(setRows),
          },
        ],
      );
      return;
    }
    void updateAutopartsCartQty(row.listingId, row.quantity - 1).then(setRows);
  };

  return (
    <AutopartsShell title={t("autoparts_cart") || "Cart"}>
      {rows.length === 0 ? (
        <Text style={styles.empty}>{t("autoparts_cartEmpty") || "Your Auto Parts cart is empty."}</Text>
      ) : (
        rows.map((row) => (
          <View key={row.listingId} style={styles.card}>
            <Text style={styles.title}>{row.title}</Text>
            <Text style={styles.price}>
              {formatAutopartsMoney(row.price * row.quantity, row.currency)}
            </Text>
            <View style={styles.row}>
              <Pressable
                accessibilityRole="button" accessibilityLabel={t("uiMinus")} style={styles.qtyBtn}
                onPress={() => onQtyMinus(row)}
                testID={`autoparts-cart-qty-minus-${row.listingId}`}
              >
                <Text style={styles.qtyText}>−</Text>
              </Pressable>
              <Text style={styles.qtyValue}>{row.quantity}</Text>
              <Pressable
                accessibilityRole="button" accessibilityLabel={t("uiPlus")} style={styles.qtyBtn}
                onPress={() =>
                  void updateAutopartsCartQty(row.listingId, row.quantity + 1).then(setRows)
                }
                testID={`autoparts-cart-qty-plus-${row.listingId}`}
              >
                <Text style={styles.qtyText}>+</Text>
              </Pressable>
              <Pressable style={{ minHeight: 48, justifyContent: "center" }} onPress={() => void removeAutopartsCartItem(row.listingId).then(setRows)}>
                <Text style={styles.remove}>{t("autoparts_remove") || "Remove"}</Text>
              </Pressable>
            </View>
          </View>
        ))
      )}

      {rows.length ? (
        <View style={styles.summaryCard} testID="autoparts-cart-summary">
          <Text style={styles.summaryTitle}>{t("autoparts_orderSummary") || "Order summary"}</Text>
          {currencyTotals.map((row) => (
            <View key={row.currency} style={styles.summaryRow}>
              <Text style={styles.summaryLabel}>
                {t("autoparts_subtotal") || "Subtotal"} ({row.currency})
              </Text>
              <Text style={styles.summaryValue}>
                {formatAutopartsMoney(row.total, row.currency)}
              </Text>
            </View>
          ))}
          <Text style={styles.summaryHint}>
            {t("autoparts_partsSubtotalOnly") ||
              "Parts subtotal only. Delivery charges are separate."}
          </Text>
        </View>
      ) : null}

      {rows.length ? (
        <View style={styles.fulfillRow}>
          <Pressable
            style={[styles.fulfillBtn, fulfillmentMode === "pickup" && styles.fulfillActive]}
            onPress={() => setFulfillmentMode("pickup")}
            testID="autoparts-cart-fulfill-pickup"
          >
            <Text style={styles.fulfillText}>{t("autoparts_pickup") || "Pickup"}</Text>
          </Pressable>
          <Pressable
            style={[styles.fulfillBtn, fulfillmentMode === "delivery" && styles.fulfillActive]}
            onPress={() => setFulfillmentMode("delivery")}
            testID="autoparts-cart-fulfill-delivery"
          >
            <Text style={styles.fulfillText}>{t("autoparts_delivery") || "Delivery"}</Text>
          </Pressable>
        </View>
      ) : null}

      {rows.length && fulfillmentMode === "delivery" ? (
        <View style={styles.shipBox}>
          <TextInput
            style={styles.shipInput}
            value={shipAddress}
            onChangeText={setShipAddress}
            placeholder={t("autoparts_deliveryAddress") || "Delivery address"}
            placeholderTextColor={T.muted}
            testID="autoparts-cart-ship-address"
          />
          <TextInput
            style={styles.shipInput}
            value={shipCity}
            onChangeText={setShipCity}
            placeholder={t("autoparts_deliveryCity") || "City"}
            placeholderTextColor={T.muted}
            testID="autoparts-cart-ship-city"
          />
          <TextInput
            style={styles.shipInput}
            value={shipPhone}
            onChangeText={setShipPhone}
            placeholder={t("autoparts_deliveryPhone") || "Phone"}
            placeholderTextColor={T.muted}
            keyboardType="phone-pad"
            testID="autoparts-cart-ship-phone"
          />
        </View>
      ) : null}

      {checkoutStatus !== "idle" ? (
        <Text style={styles.status} testID="autoparts-cart-checkout-status">
          {checkoutStatus}
          {paidOrderIds.length ? ` · paid ${paidOrderIds.length}` : ""}
        </Text>
      ) : null}
      {error ? <Text style={styles.err}>{error}</Text> : null}
      {rows.length ? (
        <Pressable
          testID="autoparts-cart-checkout"
          style={[styles.cta, busy && { opacity: 0.6 }]}
          disabled={busy}
          onPress={() => void checkout()}
        >
          {busy ? (
            <ActivityIndicator color="#fff" />
          ) : (
            <Text style={styles.ctaText}>{t("autoparts_checkout") || "Checkout"}</Text>
          )}
        </Pressable>
      ) : null}
      <Pressable onPress={() => router.push("/autoparts/orders" as any)}>
        <Text style={styles.link}>{t("autoparts_tabOrders") || "My Orders"}</Text>
      </Pressable>
    </AutopartsShell>
  );
}

const styles = StyleSheet.create({
  card: {
    backgroundColor: T.white,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: T.border,
    padding: 12,
    marginBottom: 8,
  },
  title: { fontWeight: "800", color: T.ink },
  price: { marginTop: 4, fontWeight: "800", color: T.greenSoft },
  row: {
    flexWrap: "wrap", flexDirection: "row", alignItems: "center", gap: 10, marginTop: 8 },
  qtyBtn: {
    width: 48,
    height: 48,
    borderRadius: 16,
    alignItems: "center",
    justifyContent: "center",
    borderWidth: 1,
    borderColor: T.border,
  },
  qtyText: { fontWeight: "800", color: T.ink },
  qtyValue: { fontWeight: "800", color: T.ink, minWidth: 20, textAlign: "center" },
  remove: { marginLeft: "auto", color: "#B91C1C", fontWeight: "700" },
  empty: { color: T.muted, textAlign: "center", marginTop: 24 },
  err: { color: "#B91C1C", marginTop: 8 },
  status: { marginTop: 8, color: T.muted, fontSize: 12, fontWeight: "700" },
  cta: {
    marginTop: 12,
    backgroundColor: T.greenSoft,
    borderRadius: 14,
    paddingVertical: 14,
    alignItems: "center",
  },
  ctaText: { color: "#fff", fontWeight: "800" },
  link: { marginTop: 14, textAlign: "center", color: T.greenSoft, fontWeight: "700" },
  summaryCard: {
    backgroundColor: T.white,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: T.border,
    padding: 12,
    marginTop: 8,
    gap: 6,
  },
  summaryTitle: { fontWeight: "800", color: T.ink, marginBottom: 4 },
  summaryRow: { flexDirection: "row", justifyContent: "space-between" },
  summaryLabel: { color: T.muted, fontSize: 13 },
  summaryValue: { fontWeight: "800", color: T.ink, fontSize: 13 },
  summaryHint: { color: T.muted, fontSize: 11, marginTop: 4 },
  fulfillRow: { flexDirection: "row", gap: 8, marginTop: 12 },
  fulfillBtn: {
    flex: 1,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: T.border,
    paddingVertical: 12,
    alignItems: "center",
    backgroundColor: T.white,
  },
  fulfillActive: { borderColor: T.greenSoft, backgroundColor: "#E8F7EF" },
  fulfillText: { fontWeight: "800", color: T.ink },
  shipBox: { marginTop: 10, gap: 8 },
  shipInput: {
    borderWidth: 1,
    borderColor: T.border,
    borderRadius: 12,
    paddingHorizontal: 12,
    paddingVertical: 10,
    color: T.ink,
    backgroundColor: T.white,
  },
});
