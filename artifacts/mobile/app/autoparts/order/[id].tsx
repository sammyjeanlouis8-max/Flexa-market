import { useLocalSearchParams, useRouter } from "expo-router";
import React, { useCallback, useEffect, useState } from "react";
import {
  ActivityIndicator,
  Alert,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";
import { AutopartsShell } from "@/components/autoparts/AutopartsShell";
import { useAuth } from "@/context/AuthContext";
import { useLanguage } from "@/context/LanguageContext";
import { networkErrorLabel } from "@/lib/i18nLabel";
import {
  confirmAutopartsOrderDelivered,
  fetchAutopartsOrder,
  formatAutopartsMoney,
  payAutopartsOrder,
  shipAutopartsOrder,
  submitAutopartsOrderReview,
  verifyAutopartsOrderPayment,
  type AutopartsOrder,
} from "@/lib/autopartsApi";
import { presentAutopartsPayment } from "@/lib/autopartsStripePay";
import { autopartsTheme as T } from "@/lib/autopartsTheme";
import { useScreenText } from "@/hooks/useScreenText";

export default function AutopartsOrderDetailScreen() {
  const tr = useScreenText();
  const { id, pay, from } = useLocalSearchParams<{ id: string; pay?: string; from?: string }>();
  const { t } = useLanguage();
  const { token, user } = useAuth();
  const router = useRouter();
  const [order, setOrder] = useState<AutopartsOrder | null>(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [rawError, setError] = useState<string | null>(null);
  const error = networkErrorLabel(rawError, t);
  const [rating, setRating] = useState("5");
  const [comment, setComment] = useState("");
  const [carrier, setCarrier] = useState("");
  const [trackingNumber, setTrackingNumber] = useState("");

  const reload = useCallback(async () => {
    if (!id) return;
    const o = await fetchAutopartsOrder(id, { token });
    setOrder(o);
    return o;
  }, [id, token]);

  useEffect(() => {
    if (!id) return;
    let cancelled = false;
    setLoading(true);
    reload()
      .then(async (o) => {
        if (cancelled || !o) return;
        setError(null);
        if ((pay === "1" || String(pay) === "1") && o.status === "awaiting_payment" && !["paid", "refunded"].includes(o.paymentStatus) && token) {
          try {
            const paid = await payAutopartsOrder(o.id, {}, { token });
            const secret = paid.payment?.clientSecret as string | null;
            if (secret) {
              const result = await presentAutopartsPayment({
                clientSecret: secret,
                orderId: o.id,
                token,
                country: user?.country,
              });
              if (result.status === "completed" || result.status === "pending_verification") {
                await verifyAutopartsOrderPayment(o.id, { token });
                if (!cancelled) await reload();
              }
            }
          } catch (e: any) {
            if (!cancelled) setError(e?.message || tr("Pay failed"));
          }
        }
      })
      .catch((e: any) => {
        if (!cancelled) {
          setOrder(null);
          setError(e?.message || tr("Error"));
        }
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [id, pay, reload, token, user?.country]);

  async function onPay() {
    if (!order || !token || busy) return;
    setBusy(true);
    try {
      const paid = await payAutopartsOrder(order.id, {}, { token });
      const secret = paid.payment?.clientSecret as string | null;
      if (!secret) {
        await reload();
        return;
      }
      const result = await presentAutopartsPayment({
        clientSecret: secret,
        orderId: order.id,
        token,
        country: user?.country,
      });
      if (result.status === "completed" || result.status === "pending_verification") {
        await verifyAutopartsOrderPayment(order.id, { token });
        await reload();
      } else if (result.status === "failed") {
        setError(result.message);
      }
    } catch (e: any) {
      setError(e?.message || tr("Pay failed"));
    } finally {
      setBusy(false);
    }
  }

  async function onShip() {
    if (!order || !token || busy) return;
    if (order.fulfillmentMode === "carrier") {
      const c = carrier.trim();
      const tn = trackingNumber.trim();
      if (!c || !tn) {
        setError(
          t("autoparts_carrierTrackingRequired") ||
            "Enter carrier company and tracking number (Livrezon is Haiti-only).",
        );
        return;
      }
      setBusy(true);
      try {
        await shipAutopartsOrder(order.id, { carrier: c, trackingNumber: tn }, { token });
        await reload();
      } catch (e: any) {
        setError(e?.message || tr("Ship failed"));
      } finally {
        setBusy(false);
      }
      return;
    }
    setBusy(true);
    try {
      await shipAutopartsOrder(order.id, {}, { token });
      await reload();
    } catch (e: any) {
      setError(e?.message || tr("Ship failed"));
    } finally {
      setBusy(false);
    }
  }

  async function onConfirm() {
    if (!order || !token || busy) return;
    setBusy(true);
    try {
      await confirmAutopartsOrderDelivered(order.id, { token });
      await reload();
    } catch (e: any) {
      setError(e?.message || tr("Confirm failed"));
    } finally {
      setBusy(false);
    }
  }

  async function onReview() {
    if (!order || !token || busy) return;
    setBusy(true);
    try {
      await submitAutopartsOrderReview(
        order.id,
        { overallRating: Number(rating) || 5, comment },
        { token },
      );
      Alert.alert(t("autoparts_reviewSubmitted") || "Thanks for your review");
      await reload();
    } catch (e: any) {
      setError(e?.message || tr("Review failed"));
    } finally {
      setBusy(false);
    }
  }

  if (loading) {
    return (
      <AutopartsShell title={t("autoparts_orderDetail") || "Order"}>
        <ActivityIndicator color={T.accent} />
      </AutopartsShell>
    );
  }
  if (!order) {
    return (
      <AutopartsShell title={t("autoparts_orderDetail") || "Order"}>
        <Text style={styles.err}>{error || t("autoparts_orderNotFound") || "Not found"}</Text>
      </AutopartsShell>
    );
  }

  const isBuyer = user && Number(user.id) === order.buyerId;
  const isSeller = user && Number(user.id) === order.sellerId;

  return (
    <AutopartsShell title={`#${order.id}`}>
      <View style={styles.card}>
        <Text style={styles.price}>
          {formatAutopartsMoney(order.total ?? order.totalMinor / 100, order.currency)}
        </Text>
        <Text style={styles.meta}>
          {order.status} · {order.paymentStatus} · {order.fulfillmentMode}
        </Text>
        {order.trackingNumber ? (
          <Text style={styles.meta}>
            {order.carrier}: {order.trackingNumber}
          </Text>
        ) : null}
        {order.deliveryId ? <Text style={styles.meta}>{tr("Livrezon #")}{order.deliveryId}</Text> : null}
      </View>
      {error ? <Text style={styles.err}>{error}</Text> : null}

      {isBuyer && order.status === "awaiting_payment" && !["paid", "refunded"].includes(order.paymentStatus) ? (
        <Pressable style={styles.primary} disabled={busy} onPress={() => void onPay()}>
          <Text style={styles.primaryText}>{t("autoparts_payNow") || "Pay now"}</Text>
        </Pressable>
      ) : null}

      {isSeller && order.paymentStatus === "paid" && ["paid", "preparing"].includes(order.status) && order.fulfillmentMode === "carrier" ? (
        <View style={styles.card}>
          <Text style={styles.meta}>
            {t("autoparts_carrierShipHint") ||
              "Outside Haiti: ship with an existing carrier and enter the tracking number."}
          </Text>
          <TextInput
            style={styles.input}
            value={carrier}
            onChangeText={setCarrier}
            placeholder={t("autoparts_carrierCompany") || "Carrier company"}
            placeholderTextColor={T.muted}
            testID="autoparts-carrier-input"
          />
          <TextInput
            style={styles.input}
            value={trackingNumber}
            onChangeText={setTrackingNumber}
            placeholder={t("autoparts_trackingNumber") || "Tracking number"}
            placeholderTextColor={T.muted}
            autoCapitalize="characters"
            testID="autoparts-tracking-input"
          />
        </View>
      ) : null}

      {isSeller && order.paymentStatus === "paid" && ["paid", "preparing"].includes(order.status) ? (
        <Pressable style={styles.secondary} disabled={busy} onPress={() => void onShip()}>
          <Text style={styles.secondaryText}>
            {order.fulfillmentMode === "livrezon"
              ? t("autoparts_readyForLivrezon") || "Ready for Livrezon"
              : order.fulfillmentMode === "carrier"
                ? t("autoparts_shipWithTracking") || "Ship with tracking"
                : t("autoparts_ship") || "Ship / ready"}
          </Text>
        </Pressable>
      ) : null}

      {isBuyer && order.paymentStatus === "paid" && (
          (order.fulfillmentMode === "pickup" && order.status === "ready_for_fulfillment") ||
          (order.fulfillmentMode === "carrier" && order.status === "shipped" && !!order.trackingNumber)
        ) ? (
        <Pressable style={styles.secondary} disabled={busy} onPress={() => void onConfirm()}>
          <Text style={styles.secondaryText}>{t("autoparts_confirmDelivered") || "Confirm delivered"}</Text>
        </Pressable>
      ) : null}

      {isBuyer && order.paymentStatus === "paid" && order.status === "delivered" ? (
        <View style={styles.card}>
          <Text style={styles.title}>{t("autoparts_leaveReview") || "Leave a review"}</Text>
          <TextInput
            value={rating}
            onChangeText={setRating}
            keyboardType="number-pad"
            style={styles.input}
            placeholder="1-5"
          />
          <TextInput
            value={comment}
            onChangeText={setComment}
            style={[styles.input, { minHeight: 72 }]}
            multiline
            placeholder={t("autoparts_reviewComment") || "Comment"}
          />
          <Pressable style={styles.primary} disabled={busy} onPress={() => void onReview()}>
            <Text style={styles.primaryText}>{t("autoparts_submitReview") || "Submit review"}</Text>
          </Pressable>
        </View>
      ) : null}

      <Pressable onPress={() => router.push((from === "store" ? "/autoparts/orders?scope=store" : "/autoparts/orders") as any)}>
        <Text style={styles.link}>{t("autoparts_backToOrders") || "Back to orders"}</Text>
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
    padding: 14,
    marginBottom: 12,
  },
  price: { fontSize: 22, fontWeight: "900", color: T.greenSoft },
  meta: { marginTop: 4, color: T.muted, fontSize: 12 },
  title: { fontWeight: "800", color: T.ink, marginBottom: 8 },
  primary: {
    backgroundColor: T.greenSoft,
    borderRadius: 12,
    paddingVertical: 14,
    alignItems: "center",
    marginBottom: 10,
  },
  primaryText: { color: T.white, fontWeight: "800" },
  secondary: {
    backgroundColor: T.white,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: T.border,
    paddingVertical: 14,
    alignItems: "center",
    marginBottom: 10,
  },
  secondaryText: { color: T.ink, fontWeight: "800" },
  input: {
    borderWidth: 1,
    borderColor: T.border,
    borderRadius: 10,
    paddingHorizontal: 10,
    paddingVertical: 8,
    marginBottom: 8,
    backgroundColor: T.white,
  },
  link: { color: T.greenSoft, fontWeight: "700", textAlign: "center", marginTop: 8 },
  err: { color: "#B91C1C", marginBottom: 8 },
});
