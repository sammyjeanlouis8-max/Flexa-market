import { useFocusEffect, useLocalSearchParams } from "expo-router";
import React, { useCallback, useState } from "react";
import {
  ActivityIndicator,
  Alert,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";
import { WholesaleGate } from "@/components/wholesale/WholesaleGate";
import { WholesaleShell } from "@/components/wholesale/WholesaleShell";
import { useAuth } from "@/context/AuthContext";
import { useLanguage } from "@/context/LanguageContext";
import {
  confirmWholesaleOrderDelivered,
  createDispute,
  fetchWholesaleOrder,
  formatMoney,
  shipWholesaleOrder,
  submitWholesaleOrderReview,
} from "@/lib/wholesaleApi";
import { wholesaleTheme as T } from "@/lib/wholesaleTheme";

export default function WholesaleOrderDetailScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const orderId = Number(id);
  const { token, user } = useAuth();
  const { t } = useLanguage();
  const [data, setData] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [carrier, setCarrier] = useState("");
  const [trackingNumber, setTrackingNumber] = useState("");
  const [rating, setRating] = useState("5");
  const [comment, setComment] = useState("");
  const [disputeReason, setDisputeReason] = useState("");

  const load = useCallback(async () => {
    if (!token || !Number.isFinite(orderId)) return;
    setLoading(true);
    try {
      setData(await fetchWholesaleOrder(orderId, { token }));
      setError(null);
    } catch (e: any) {
      setError(e?.message || "Not found");
    } finally {
      setLoading(false);
    }
  }, [token, orderId]);

  useFocusEffect(useCallback(() => { void load(); }, [load]));

  const order = data?.order;
  const isBuyer = user && Number(user.id) === order?.buyerId;
  const isSeller = user && Number(user.id) === order?.sellerId;
  const isPaid = !!(order?.paidAt || (order && order.status !== "awaiting_payment" && order.status !== "cancelled"));

  const onShip = async () => {
    if (!token || !order || busy) return;
    if (order.fulfillmentMode === "carrier") {
      const c = carrier.trim();
      const tn = trackingNumber.trim();
      if (!c || !tn) {
        setError(t("wholesale_carrierTrackingRequired") || "Carrier and tracking number required");
        return;
      }
      setBusy(true);
      try {
        await shipWholesaleOrder(order.id, { carrier: c, trackingNumber: tn }, { token });
        await load();
      } catch (e: any) {
        setError(e?.message || "Ship failed");
      } finally {
        setBusy(false);
      }
      return;
    }
    setBusy(true);
    try {
      await shipWholesaleOrder(order.id, {}, { token });
      await load();
    } catch (e: any) {
      setError(e?.message || "Ship failed");
    } finally {
      setBusy(false);
    }
  };

  const onConfirm = async () => {
    if (!token || !order || busy) return;
    setBusy(true);
    try {
      await confirmWholesaleOrderDelivered(order.id, { token });
      await load();
    } catch (e: any) {
      setError(e?.message || "Confirm failed");
    } finally {
      setBusy(false);
    }
  };

  const onDispute = async () => {
    if (!token || !order || busy) return;
    const reason = disputeReason.trim();
    if (reason.length < 4) {
      setError("Describe the dispute");
      return;
    }
    setBusy(true);
    try {
      await createDispute({ orderId: order.id, reason }, { token });
      setDisputeReason("");
      Alert.alert("Dispute opened", "The other party was notified.");
      await load();
    } catch (e: any) {
      setError(e?.message || "Could not open dispute");
    } finally {
      setBusy(false);
    }
  };

  const onReview = async () => {
    if (!token || !order || busy) return;
    setBusy(true);
    try {
      await submitWholesaleOrderReview(
        order.id,
        { overallRating: Number(rating) || 5, comment },
        { token },
      );
      Alert.alert(t("wholesale_reviewSubmitted") || "Thanks for your review");
      await load();
    } catch (e: any) {
      setError(e?.message || "Review failed");
    } finally {
      setBusy(false);
    }
  };

  return (
    <WholesaleGate>
      <WholesaleShell title={order?.publicRef || "Order"} subtitle={t("wholesale_subtitleOrder") || "Fulfillment · Livrezon / carrier · reviews"}>
        {loading ? (
          <ActivityIndicator color={T.accent} />
        ) : error && !order ? (
          <Text style={styles.error}>{error}</Text>
        ) : !order ? (
          <Text style={styles.meta}>Not found</Text>
        ) : (
          <View style={styles.wrap}>
            <View style={styles.card}>
              <Text style={styles.price}>{formatMoney(order.total, order.currency)}</Text>
              <Text style={styles.meta}>
                {order.status} · {order.fulfillmentMode}
              </Text>
              <Text style={styles.hint}>
                {t("wholesale_deliveryRuleHint") ||
                  "Haiti delivery uses Flexa Livrezon. Other countries use carrier + tracking. Pickup OK."}
              </Text>
              {order.fulfillmentMode === "livrezon" ? (
                <Text style={styles.meta} testID="wholesale-livrezon-badge">
                  {t("wholesale_livrezonDelivery") || "Flexa Livrezon (Haiti)"}
                  {order.deliveryId ? ` · #${order.deliveryId}` : ""}
                </Text>
              ) : null}
              {order.carrier && (order.trackingNumber || order.trackingRef) ? (
                <Text style={styles.meta}>
                  {order.carrier}: {order.trackingNumber || order.trackingRef}
                </Text>
              ) : null}
              {(order.shippingAddress || order.shippingCity) ? (
                <Text style={styles.meta}>
                  {[order.shippingName, order.shippingPhone, order.shippingAddress, order.shippingCity]
                    .filter(Boolean)
                    .join(" · ")}
                </Text>
              ) : order.fulfillmentMode === "pickup" ? (
                <Text style={styles.meta}>{t("wholesale_warehousePickup") || "Warehouse pickup"}</Text>
              ) : null}
            </View>

            {error ? <Text style={styles.error}>{error}</Text> : null}

            {isSeller && isPaid && order.status !== "delivered" && order.fulfillmentMode === "carrier" ? (
              <View style={styles.card}>
                <TextInput
                  style={styles.input}
                  value={carrier}
                  onChangeText={setCarrier}
                  placeholder={t("wholesale_carrierCompany") || "Carrier company"}
                  placeholderTextColor={T.muted}
                  testID="wholesale-carrier-input"
                />
                <TextInput
                  style={styles.input}
                  value={trackingNumber}
                  onChangeText={setTrackingNumber}
                  placeholder={t("wholesale_trackingNumber") || "Tracking number"}
                  placeholderTextColor={T.muted}
                  autoCapitalize="characters"
                  testID="wholesale-tracking-input"
                />
              </View>
            ) : null}

            {isSeller && isPaid && !["delivered", "shipped", "cancelled"].includes(order.status) ? (
              <Pressable
                style={styles.secondary}
                disabled={busy}
                onPress={() => void onShip()}
                testID="wholesale-ship-btn"
              >
                <Text style={styles.secondaryText}>
                  {order.fulfillmentMode === "livrezon"
                    ? t("wholesale_markPackageReady") || "Ready for Livrezon"
                    : order.fulfillmentMode === "carrier"
                      ? t("wholesale_addCarrierTracking") || "Ship with tracking"
                      : t("wholesale_markReadyPickup") || "Ready for pickup"}
                </Text>
              </Pressable>
            ) : null}

            {(isBuyer || isSeller) && isPaid && order.status !== "delivered" ? (
              <Pressable style={styles.secondary} disabled={busy} onPress={() => void onConfirm()}>
                <Text style={styles.secondaryText}>
                  {t("wholesale_confirmDelivered") || "Confirm delivered"}
                </Text>
              </Pressable>
            ) : null}

            {isBuyer && isPaid && !data?.review ? (
              <View style={styles.card}>
                <Text style={styles.title}>{t("wholesale_leaveReview") || "Leave a review"}</Text>
                <TextInput
                  value={rating}
                  onChangeText={setRating}
                  keyboardType="number-pad"
                  style={styles.input}
                  placeholder="1-5"
                  placeholderTextColor={T.muted}
                />
                <TextInput
                  value={comment}
                  onChangeText={setComment}
                  style={[styles.input, { minHeight: 72 }]}
                  multiline
                  placeholder={t("wholesale_reviewComment") || "Comment"}
                  placeholderTextColor={T.muted}
                />
                <Pressable style={styles.primary} disabled={busy} onPress={() => void onReview()}>
                  <Text style={styles.primaryText}>{t("wholesale_submitReview") || "Submit review"}</Text>
                </Pressable>
              </View>
            ) : null}

            {(isBuyer || isSeller) && order.status !== "cancelled" ? (
              <View style={styles.card}>
                <Text style={styles.title}>Open a dispute</Text>
                <TextInput
                  value={disputeReason}
                  onChangeText={setDisputeReason}
                  style={[styles.input, { minHeight: 72 }]}
                  multiline
                  placeholder="What went wrong with this order?"
                  placeholderTextColor={T.muted}
                  testID="wholesale-dispute-reason"
                />
                <Pressable
                  style={styles.secondary}
                  disabled={busy}
                  onPress={() => void onDispute()}
                  testID="wholesale-dispute-submit"
                >
                  <Text style={styles.secondaryText}>Submit dispute</Text>
                </Pressable>
              </View>
            ) : null}

            {data?.review ? (
              <Text style={styles.meta}>
                Review: {data.review.overallRating}/5 — {data.review.comment || "—"}
              </Text>
            ) : null}
          </View>
        )}
      </WholesaleShell>
    </WholesaleGate>
  );
}

const styles = StyleSheet.create({
  wrap: { gap: 10 },
  card: {
    backgroundColor: T.white,
    borderRadius: 14,
    padding: 16,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: T.line,
    gap: 8,
  },
  title: { fontSize: 14, fontWeight: "800", color: T.ink },
  meta: { fontSize: 13, color: T.muted },
  hint: { fontSize: 12, color: T.muted, lineHeight: 17 },
  price: { fontSize: 22, fontWeight: "800", color: T.accent },
  input: {
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: T.line,
    borderRadius: 10,
    paddingHorizontal: 12,
    paddingVertical: 10,
    color: T.ink,
    backgroundColor: T.mint,
  },
  primary: {
    backgroundColor: T.accent,
    borderRadius: 12,
    paddingVertical: 12,
    alignItems: "center",
  },
  primaryText: { color: "#fff", fontWeight: "800", fontSize: 14 },
  secondary: {
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: T.line,
    borderRadius: 12,
    paddingVertical: 12,
    alignItems: "center",
    backgroundColor: T.white,
  },
  secondaryText: { color: T.ink, fontWeight: "800", fontSize: 14 },
  error: { color: "#b91c1c", fontWeight: "700" },
});
