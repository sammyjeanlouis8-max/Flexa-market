/**
 * Order confirmation after Stripe / cart checkout.
 * Prefers verified backend order status over navigation params alone.
 */
import { Feather } from "@expo/vector-icons";
import { LinearGradient } from "expo-linear-gradient";
import { useLocalSearchParams, useRouter } from "expo-router";
import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  ActivityIndicator,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useCart } from "@/context/CartContext";
import { fetchListingPaymentStatus } from "@/lib/stripeCheckoutApi";
import { useAuth } from "@/context/AuthContext";
import { useLanguage } from "@/context/LanguageContext";
import type { CheckoutOrder } from "@/lib/checkoutApi";
import { formatCompactAmount } from "@/lib/flexaCurrency";
import {
  fetchOrderDetail,
  fetchPurchases,
  type OrderDetail,
  type PurchaseOrder,
} from "@/lib/ordersApi";
import { useScreenText } from "@/hooks/useScreenText";

const FOREST = "#146C43";
const FOREST_DARK = "#0F5434";
const MINT = "#ECFDF5";
const ORANGE = "#F97316";

type ViewState =
  | "loading"
  | "confirmed"
  | "processing"
  | "pending"
  | "failed"
  | "canceled"
  | "unavailable"
  | "network";

function isPaidStatus(status: string | null | undefined): boolean {
  const s = String(status || "").toLowerCase();
  return s === "completed" || s === "paid" || s === "succeeded";
}

function isPendingStatus(status: string | null | undefined): boolean {
  const s = String(status || "").toLowerCase();
  return (
    s === "pending"
    || s === "processing"
    || s === "requires_action"
    || s === "requires_capture"
  );
}

function isFailedStatus(status: string | null | undefined): boolean {
  const s = String(status || "").toLowerCase();
  return s === "failed" || s === "canceled" || s === "cancelled" || s === "refunded";
}

export default function CheckoutSuccessScreen() {
  const tr = useScreenText();
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const { token } = useAuth();
  const { settleCheckout } = useCart();
  const { t } = useLanguage();
  const {
    orders: ordersRaw,
    deliveryTotal: deliveryRaw,
    listingId: listingIdParam,
    quantity: quantityParam,
    orderId: orderIdParam,
    status: statusParam,
    stripe,
  } = useLocalSearchParams<{
    orders?: string;
    deliveryTotal?: string;
    listingId?: string;
    quantity?: string;
    orderId?: string;
    status?: string;
    stripe?: string;
  }>();

  const legacyOrders: CheckoutOrder[] = useMemo(() => {
    try {
      const parsed = JSON.parse(String(ordersRaw || "[]"));
      return Array.isArray(parsed) ? parsed : [];
    } catch {
      return [];
    }
  }, [ordersRaw]);

  const listingId = Number(listingIdParam) || 0;
  const quantityHint = Number(quantityParam) || 0;
  const orderIdHint = Number(orderIdParam) || 0;

  const [viewState, setViewState] = useState<ViewState>("loading");
  const [order, setOrder] = useState<OrderDetail | null>(null);
  const [purchase, setPurchase] = useState<PurchaseOrder | null>(null);
  const [error, setError] = useState<string | null>(null);

  const checks = useRef(0);
  const verify = useCallback(async () => {
    setError(null);

    // Legacy cart checkout payload with order ids — treat as confirmed summary.
    if (legacyOrders.length > 0) {
      setViewState("confirmed");
      return;
    }

    if (!token) {
      setViewState("unavailable");
      setError(t("market_loginRequired") || "Sign in to verify your order.");
      return;
    }

    setViewState("loading");
    try {
      if (orderIdHint > 0 && stripe === "1") {
        const status = await fetchListingPaymentStatus(orderIdHint, { token });
        if (status.listingId !== listingId) {
          setViewState("unavailable");
          return;
        }
        if (isPaidStatus(status.paymentStatus)) {
          settleCheckout(orderIdHint, status.listingId);
          const detail = await fetchOrderDetail(orderIdHint, { token });
          setOrder(detail);
          setViewState("confirmed");
        } else if (isFailedStatus(status.paymentStatus) || ["expired", "amount_mismatch"].includes(status.paymentStatus)) {
          setViewState("failed");
        } else {
          setViewState("pending");
        }
        return;
      }
      if (orderIdHint > 0) {
        const detail = await fetchOrderDetail(orderIdHint, { token });
        setOrder(detail);
        if (isPaidStatus(detail.paymentStatus)) setViewState("confirmed");
        else if (isPendingStatus(detail.paymentStatus)) setViewState("pending");
        else if (isFailedStatus(detail.paymentStatus)) setViewState("failed");
        else setViewState("processing");
        return;
      }

      if (listingId > 0) {
        const purchases = await fetchPurchases({ token });
        const match = purchases.find((row) => row.listingId === listingId);
        if (!match) {
          // Payment may still be settling — do not claim paid.
          setViewState("processing");
          setError(
            t("market_paymentPending")
              || "Payment is processing. Check Orders in a moment.",
          );
          return;
        }
        setPurchase(match);
        try {
          const detail = await fetchOrderDetail(match.id, { token });
          setOrder(detail);
        } catch {
          /* purchase row is enough for summary */
        }
        if (isPaidStatus(match.paymentStatus)) setViewState("confirmed");
        else if (isPendingStatus(match.paymentStatus)) setViewState("pending");
        else if (isFailedStatus(match.paymentStatus)) setViewState("failed");
        else setViewState("processing");
        return;
      }

      if (String(statusParam || "").toLowerCase() === "canceled") {
        setViewState("canceled");
        return;
      }

      setViewState("unavailable");
      setError(t("market_orderUnavailable") || "Order details are unavailable.");
    } catch {
      setViewState("network");
      setError(
        t("market_networkUnavailable")
          || "Network unavailable. Retry to verify payment status.",
      );
    }
  }, [legacyOrders.length, token, orderIdHint, listingId, statusParam, stripe, settleCheckout, t]);

  useEffect(() => {
    checks.current = 0;
    void verify();
  }, [verify]);

  useEffect(() => {
    // Recheck the same order only. A listing may have several purchases.
    if (!orderIdHint || !["pending", "processing", "network"].includes(viewState) || checks.current >= 12) return;
    const timer = setTimeout(() => {
      checks.current++;
      void verify();
    }, 5000);
    return () => clearTimeout(timer);
  }, [viewState, orderIdHint, verify]);

  const deliveryTotal = Number(deliveryRaw || 0) || 0;
  const productTotal = legacyOrders.reduce((s, o) => s + Number(o.amount || 0), 0);
  const grandTotal = Math.round((productTotal + deliveryTotal) * 100) / 100;
  const firstOrderId = order?.orderId ?? purchase?.id ?? legacyOrders[0]?.txId;

  const displayAmount = order?.amount ?? purchase?.amount ?? grandTotal;
  const displayCurrency = order?.currency || purchase?.currency || "USD";
  const displayTitle =
    order?.listing?.title || purchase?.listingTitle || legacyOrders[0]?.title || tr("Order");
  const displayQty = quantityHint > 0 ? quantityHint : 1;
  const paymentStatusLabel =
    order?.paymentStatus || purchase?.paymentStatus || (viewState === "confirmed" ? "paid" : viewState);

  const heroTitle =
    viewState === "confirmed"
      ? (t("market_orderConfirmed") || "Order confirmed")
      : viewState === "pending" || viewState === "processing"
        ? (t("market_paymentPending") || "Payment processing")
        : viewState === "failed"
          ? (t("market_paymentFailed") || "Payment failed")
          : viewState === "canceled"
            ? (t("market_paymentCanceled") || "Payment canceled")
            : viewState === "network"
              ? (t("market_networkUnavailable") || "Network error")
              : (t("market_orderUnavailable") || "Order unavailable");

  const nextSteps = useMemo(
    () => [
      {
        key: "track",
        label: t("market_trackOrder") || "Track order",
        icon: "navigation" as const,
        filled: true,
        testID: "auto-checkout-success-255adede",
        onPress: () =>
          router.replace(firstOrderId ? `/orders/${firstOrderId}` : "/orders"),
      },
      {
        key: "orders",
        label: t("market_allOrders") || "All orders",
        icon: "package" as const,
        filled: false,
        testID: "auto-checkout-success-ece8e605",
        onPress: () => router.replace("/orders"),
      },
      {
        key: "shop",
        label: t("market_keepShopping") || "Keep shopping",
        icon: "shopping-bag" as const,
        filled: false,
        testID: "auto-checkout-success-1f98325b",
        onPress: () => router.replace("/search"),
      },
      {
        key: "home",
        label: t("market_home") || "Home",
        icon: "home" as const,
        filled: false,
        testID: "auto-checkout-success-home",
        onPress: () => router.replace("/(tabs)"),
      },
    ],
    [router, firstOrderId, t],
  );

  return (
    <View style={styles.root} testID="checkout-success-screen">
      <ScrollView
        contentContainerStyle={{
          paddingBottom: Math.max(insets.bottom, 24) + 24,
        }}
        showsVerticalScrollIndicator={false}
      >
        <LinearGradient
          colors={[FOREST, FOREST_DARK]}
          start={{ x: 0, y: 0 }}
          end={{ x: 1, y: 1 }}
          style={[styles.hero, { paddingTop: insets.top + 16 }]}
        >
          <View style={styles.celebrateRing}>
            {viewState === "loading" ? (
              <ActivityIndicator color="#FFFFFF" />
            ) : (
              <Feather
                name={
                  viewState === "confirmed"
                    ? "check-circle"
                    : viewState === "failed" || viewState === "canceled"
                      ? "x-circle"
                      : "clock"
                }
                size={44}
                color="#FFFFFF"
              />
            )}
          </View>
          <Text style={styles.heroEyebrow}>
            {viewState === "confirmed"
              ? (t("market_paymentComplete") || "Payment complete")
              : (t("market_paymentStatus") || "Payment status")}
          </Text>
          <Text style={styles.heroTitle}>{heroTitle}</Text>
          {error ? <Text style={styles.heroSub}>{error}</Text> : null}
          {viewState === "confirmed" || viewState === "pending" || viewState === "processing" ? (
            <View style={styles.heroStat}>
              {stripe !== "1" || order ? (
                <Text style={styles.heroStatValue}>
                  {formatCompactAmount(Number(displayAmount) || 0, displayCurrency)}
                </Text>
              ) : null}
              <Text style={styles.heroStatLabel}>
                {t("market_status") || "Status"}: {paymentStatusLabel}
              </Text>
            </View>
          ) : null}
          {(viewState === "network" || viewState === "processing" || viewState === "pending") ? (
            <Pressable
              style={styles.retryBtn}
              onPress={() => void verify()}
              testID="checkout-success-retry"
            >
              <Text style={styles.retryText}>{t("retry") || "Réessayer"}</Text>
            </Pressable>
          ) : null}
        </LinearGradient>

        <View style={styles.body}>
          {legacyOrders.length > 0 ? (
            <>
              <Text style={styles.sectionLabel}>{t("market_orderSummary") || "Order summary"}</Text>
              <View style={styles.list}>
                {legacyOrders.map((o) => (
                  <Pressable
                    testID="auto-checkout-success-14db458b"
                    key={o.txId}
                    style={styles.row}
                    onPress={() => router.push(`/orders/${o.txId}`)}
                  >
                    <View style={styles.pkg}>
                      <Feather name="package" size={18} color={ORANGE} />
                    </View>
                    <View style={{ flex: 1 }}>
                      <Text style={styles.rowTitle} numberOfLines={1}>
                        {o.title}
                      </Text>
                      <Text style={styles.rowMeta}>
                        #{o.txId} · {formatCompactAmount(Number(o.amount) || 0, "USD")}
                        {(o.deliveryFee ?? 0) > 0
                          ? ` · ship ${formatCompactAmount(Number(o.deliveryFee) || 0, "USD")}`
                          : ""}
                      </Text>
                    </View>
                    <Text style={styles.paid}>{t("market_paid") || "Paid"}</Text>
                  </Pressable>
                ))}
              </View>
              <View style={styles.totals}>
                <View style={styles.feeRow}>
                  <Text style={styles.feeLabel}>{t("market_products") || "Products"}</Text>
                  <Text style={styles.feeValue}>{formatCompactAmount(productTotal, "USD")}</Text>
                </View>
                {deliveryTotal > 0 ? (
                  <View style={styles.feeRow}>
                    <Text style={styles.feeLabel}>{t("market_shipping") || "Shipping"}</Text>
                    <Text style={styles.feeValue}>{formatCompactAmount(deliveryTotal, "USD")}</Text>
                  </View>
                ) : null}
                <View style={styles.feeRow}>
                  <Text style={styles.totalLabel}>{t("market_totalPaid") || "Total paid"}</Text>
                  <Text style={styles.totalValue}>{formatCompactAmount(grandTotal, "USD")}</Text>
                </View>
              </View>
            </>
          ) : order || purchase ? (
            <>
              <Text style={styles.sectionLabel}>{t("market_orderSummary") || "Order summary"}</Text>
              <View style={styles.list}>
                <Pressable
                  style={styles.row}
                  onPress={() =>
                    firstOrderId ? router.push(`/orders/${firstOrderId}`) : undefined
                  }
                  testID="checkout-success-order-row"
                >
                  <View style={styles.pkg}>
                    <Feather name="package" size={18} color={ORANGE} />
                  </View>
                  <View style={{ flex: 1 }}>
                    <Text style={styles.rowTitle} numberOfLines={2}>
                      {displayTitle}
                    </Text>
                    <Text style={styles.rowMeta}>
                      #{firstOrderId}
                      {" · "}
                      {t("market_qty") || "Qty"} {displayQty}
                      {" · "}
                      {formatCompactAmount(Number(displayAmount) || 0, displayCurrency)}
                    </Text>
                    <Text style={styles.rowMeta}>
                      {t("market_status") || "Status"}: {paymentStatusLabel}
                    </Text>
                  </View>
                  <Text style={styles.paid}>
                    {viewState === "confirmed"
                      ? (t("market_paid") || "Paid")
                      : paymentStatusLabel}
                  </Text>
                </Pressable>
              </View>
            </>
          ) : null}

          <Text style={styles.sectionLabel}>{t("market_whatsNext") || "What's next"}</Text>
          <View style={styles.quickGrid}>
            {nextSteps.map((step) => (
              <Pressable
                key={step.key}
                testID={step.testID}
                style={[styles.quickTile, step.filled && styles.quickTileFilled]}
                onPress={step.onPress}
              >
                <Feather
                  name={step.icon}
                  size={20}
                  color={step.filled ? "#fff" : FOREST}
                />
                <Text
                  style={[styles.quickLabel, step.filled && styles.quickLabelFilled]}
                  numberOfLines={2}
                >
                  {step.label}
                </Text>
              </Pressable>
            ))}
          </View>
        </View>
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: "#F8FAFC" },
  hero: {
    paddingHorizontal: 20,
    paddingBottom: 22,
    alignItems: "center",
    borderBottomLeftRadius: 16,
    borderBottomRightRadius: 16,
  },
  celebrateRing: {
    width: 80,
    height: 80,
    borderRadius: 40,
    backgroundColor: "rgba(255,255,255,0.18)",
    alignItems: "center",
    justifyContent: "center",
    marginBottom: 12,
    borderWidth: 2,
    borderColor: "rgba(255,255,255,0.35)",
  },
  heroEyebrow: {
    fontSize: 11,
    fontWeight: "800",
    color: "rgba(255,255,255,0.75)",
    letterSpacing: 0.8,
    textTransform: "uppercase",
  },
  heroTitle: { fontSize: 24, fontWeight: "900", color: "#FFFFFF", marginTop: 4, textAlign: "center" },
  heroSub: {
    fontSize: 14,
    color: "rgba(255,255,255,0.88)",
    marginTop: 6,
    textAlign: "center",
  },
  heroStat: {
    marginTop: 16,
    backgroundColor: "rgba(255,255,255,0.14)",
    borderRadius: 12,
    paddingHorizontal: 20,
    paddingVertical: 12,
    alignItems: "center",
  },
  heroStatValue: { fontSize: 22, fontWeight: "900", color: "#FFFFFF" },
  heroStatLabel: { fontSize: 12, color: MINT, marginTop: 4, fontWeight: "600" },
  retryBtn: {
    marginTop: 14,
    backgroundColor: "#FFFFFF",
    borderRadius: 10,
    paddingHorizontal: 18,
    paddingVertical: 10,
  },
  retryText: { color: FOREST, fontWeight: "800", fontSize: 14 },
  body: { padding: 16, gap: 12 },
  sectionLabel: {
    fontSize: 12,
    fontWeight: "800",
    color: "#64748B",
    letterSpacing: 0.6,
    textTransform: "uppercase",
    marginTop: 8,
  },
  list: { gap: 8 },
  row: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    backgroundColor: "#FFFFFF",
    borderRadius: 12,
    padding: 12,
    borderWidth: 1,
    borderColor: "#E2E8F0",
  },
  pkg: {
    width: 40,
    height: 40,
    borderRadius: 10,
    backgroundColor: "#FFF7ED",
    alignItems: "center",
    justifyContent: "center",
  },
  rowTitle: { fontSize: 15, fontWeight: "700", color: "#0F172A" },
  rowMeta: { fontSize: 12, color: "#64748B", marginTop: 2 },
  paid: { fontSize: 12, fontWeight: "800", color: FOREST },
  totals: {
    backgroundColor: "#FFFFFF",
    borderRadius: 12,
    padding: 14,
    borderWidth: 1,
    borderColor: "#E2E8F0",
    gap: 8,
  },
  feeRow: { flexDirection: "row", justifyContent: "space-between", alignItems: "center" },
  feeLabel: { fontSize: 14, color: "#64748B" },
  feeValue: { fontSize: 14, fontWeight: "700", color: "#0F172A" },
  totalLabel: { fontSize: 15, fontWeight: "800", color: "#0F172A" },
  totalValue: { fontSize: 16, fontWeight: "900", color: FOREST },
  quickGrid: { flexDirection: "row", flexWrap: "wrap", gap: 10 },
  quickTile: {
    width: "47%",
    backgroundColor: "#FFFFFF",
    borderRadius: 12,
    padding: 14,
    gap: 8,
    borderWidth: 1,
    borderColor: "#E2E8F0",
  },
  quickTileFilled: { backgroundColor: FOREST, borderColor: FOREST },
  quickLabel: { fontSize: 13, fontWeight: "700", color: FOREST },
  quickLabelFilled: { color: "#FFFFFF" },
});
