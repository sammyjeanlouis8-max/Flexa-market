/**
 * Order confirmation after Stripe hosted checkout (native physical goods).
 * Trusts ONLY authenticated GET /api/stripe/checkout/session — never client totals,
 * browser dismiss, or synthetic txId values.
 */
import { Feather } from "@expo/vector-icons";
import { useLocalSearchParams, useRouter } from "expo-router";
import React, { useCallback, useEffect, useRef, useState } from "react";
import {
  ActivityIndicator,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useAuth } from "@/context/AuthContext";
import { useCart } from "@/context/CartContext";
import { useLanguage } from "@/context/LanguageContext";
import {
  getStripeCheckoutSession,
  type CheckoutPaymentState,
  type StripeCheckoutSessionStatus,
} from "@/lib/stripeCheckoutApi";

const CHECKOUT_DRAFT_KEY = "flexa_native_checkout_draft_v1";

export default function CheckoutSuccessScreen() {
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const { t } = useLanguage();
  const { token } = useAuth();
  const { removeItem } = useCart();
  const {
    sessionId: sessionIdRaw,
    remainingIds: remainingIdsRaw,
  } = useLocalSearchParams<{
    sessionId?: string;
    remainingIds?: string;
    orders?: string;
    deliveryTotal?: string;
    paymentMethod?: string;
  }>();

  const sessionId = String(sessionIdRaw || "").trim();
  const [loading, setLoading] = useState(true);
  const [timedOut, setTimedOut] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<StripeCheckoutSessionStatus | null>(null);
  const cartClearedRef = useRef(false);
  const pollGen = useRef(0);

  const remainingIds = String(remainingIdsRaw || "")
    .split(",")
    .map((s) => Number(s.trim()))
    .filter((n) => n > 0);

  const verify = useCallback(async () => {
    if (!sessionId || !token) {
      setError(t("checkout_invalidSession") || "Invalid payment session");
      setLoading(false);
      return;
    }
    const gen = ++pollGen.current;
    setLoading(true);
    setError(null);
    setTimedOut(false);

    const softTimer = setTimeout(() => {
      if (pollGen.current === gen) setTimedOut(true);
    }, 8000);

    try {
      let last: StripeCheckoutSessionStatus | null = null;
      for (let i = 0; i < 10; i++) {
        if (pollGen.current !== gen) return;
        last = await getStripeCheckoutSession(sessionId, { token });
        setResult(last);
        if (
          last.paymentState === "paid" ||
          last.paymentState === "failed" ||
          last.paymentState === "canceled" ||
          last.paymentState === "expired"
        ) {
          break;
        }
        await new Promise((r) => setTimeout(r, 1200));
      }
      if (pollGen.current !== gen) return;
      if (last?.paymentState === "paid" && last.transaction?.listingId && !cartClearedRef.current) {
        cartClearedRef.current = true;
        removeItem(last.transaction.listingId);
        try {
          const AsyncStorage = (
            await import("@react-native-async-storage/async-storage")
          ).default;
          await AsyncStorage.removeItem(CHECKOUT_DRAFT_KEY);
        } catch {
          /* ignore */
        }
      }
    } catch (e) {
      if (pollGen.current !== gen) return;
      setError(e instanceof Error ? e.message : t("checkout_verifyFailed") || "Verification failed");
    } finally {
      clearTimeout(softTimer);
      if (pollGen.current === gen) setLoading(false);
    }
  }, [sessionId, token, removeItem, t]);

  useEffect(() => {
    void verify();
    return () => {
      pollGen.current += 1;
    };
  }, [verify]);

  const state: CheckoutPaymentState | "unknown" = result?.paymentState ?? "unknown";
  const orderId =
    result?.transaction?.id && result.transaction.id > 0
      ? result.transaction.id
      : null;
  const verifiedAmount =
    result?.transaction?.buyerTotal != null
      ? Number(result.transaction.buyerTotal)
      : result?.amount ?? null;
  const currency = (result?.currency || "usd").toUpperCase();
  const amountStr =
    verifiedAmount != null
      ? new Intl.NumberFormat("en-US", {
          style: "currency",
          currency: currency.length === 3 ? currency : "USD",
        }).format(verifiedAmount)
      : null;

  const isPaid = state === "paid" && !!orderId;
  const isProcessing =
    state === "processing" || state === "pending" || (loading && !error);

  return (
    <View style={[styles.root, { paddingTop: insets.top + 12 }]}>
      <ScrollView
        contentContainerStyle={{
          padding: 20,
          paddingBottom: Math.max(insets.bottom, 24) + 24,
          alignItems: "center",
        }}
      >
        {loading && !result ? (
          <>
            <ActivityIndicator color="#F97316" size="large" />
            <Text style={styles.title}>
              {t("checkout_verifying") || "Verifying payment"}
            </Text>
            <Text style={styles.sub}>
              {t("checkout_verifyingHint") ||
                "Confirming with Stripe. Do not close this screen."}
            </Text>
            {timedOut ? (
              <Text style={styles.warn}>
                {t("checkout_verifyingSlow") ||
                  "Still confirming. Check Orders before paying again."}
              </Text>
            ) : null}
          </>
        ) : isPaid ? (
          <>
            <View style={styles.iconWrapOk}>
              <Feather name="check-circle" size={40} color="#059669" />
            </View>
            <Text style={styles.title}>
              {t("checkout_paymentSuccessful") || "Payment successful"}
            </Text>
            <Text style={styles.sub}>
              {t("checkout_paymentVerified") || "Payment verified with Stripe"}
            </Text>
            <View style={styles.card}>
              <View style={styles.feeRow}>
                <Text style={styles.feeLabel}>
                  {t("checkout_amountPaid") || "Amount paid"}
                </Text>
                <Text style={styles.feeValue}>{amountStr ?? "—"}</Text>
              </View>
              <View style={styles.feeRow}>
                <Text style={styles.feeLabel}>
                  {t("checkout_orderNumber") || "Order"}
                </Text>
                <Text style={styles.feeValue}>#{orderId}</Text>
              </View>
              {result?.transaction?.shippingName ? (
                <View style={styles.feeRow}>
                  <Text style={styles.feeLabel}>
                    {t("checkout_shipTo") || "Ship to"}
                  </Text>
                  <Text style={styles.feeValue} numberOfLines={1}>
                    {result.transaction.shippingName}
                  </Text>
                </View>
              ) : null}
              <Text style={styles.paidBadge}>
                {t("checkout_paid") || "Paid"}
              </Text>
            </View>
          </>
        ) : isProcessing ? (
          <>
            <View style={styles.iconWrapWait}>
              <Feather name="clock" size={36} color="#D97706" />
            </View>
            <Text style={styles.title}>
              {t("checkout_paymentProcessing") || "Payment processing"}
            </Text>
            <Text style={styles.sub}>
              {t("checkout_paymentProcessingHint") ||
                "Your payment is not confirmed yet. Cart items are kept until the server verifies payment."}
            </Text>
            {amountStr ? (
              <Text style={styles.meta}>
                {t("checkout_sessionAmount") || "Session amount"}: {amountStr}
              </Text>
            ) : null}
          </>
        ) : (
          <>
            <View style={styles.iconWrapBad}>
              <Feather name="x-circle" size={40} color="#DC2626" />
            </View>
            <Text style={styles.title}>
              {state === "canceled"
                ? t("checkout_paymentCanceled") || "Payment canceled"
                : state === "expired"
                  ? t("checkout_paymentExpired") || "Payment session expired"
                  : t("checkout_paymentNotConfirmed") || "Payment not confirmed"}
            </Text>
            <Text style={styles.sub}>
              {error ||
                t("checkout_paymentNotVerified") ||
                "No charge was confirmed. Your cart was preserved."}
            </Text>
          </>
        )}

        <View style={styles.actions}>
          {isPaid && orderId ? (
            <Pressable
              style={styles.primaryBtn}
              onPress={() => router.replace(`/orders/${orderId}`)}
            >
              <Text style={styles.primaryBtnText}>
                {t("checkout_viewOrder") || "View order details"}
              </Text>
            </Pressable>
          ) : null}

          {isPaid && remainingIds.length > 0 ? (
            <Pressable
              style={styles.primaryBtn}
              onPress={() =>
                router.replace({
                  pathname: "/checkout",
                  params: { ids: remainingIds.join(",") },
                })
              }
            >
              <Text style={styles.primaryBtnText}>
                {t("checkout_continueRemaining") ||
                  `Continue checkout (${remainingIds.length})`}
              </Text>
            </Pressable>
          ) : null}

          {!isPaid ? (
            <Pressable style={styles.primaryBtn} onPress={() => void verify()}>
              <Text style={styles.primaryBtnText}>
                {t("common_retry") || "Try again"}
              </Text>
            </Pressable>
          ) : null}

          {!isPaid ? (
            <Pressable
              style={styles.secondaryBtn}
              onPress={() => router.replace("/checkout")}
            >
              <Text style={styles.secondaryBtnText}>
                {t("checkout_returnCheckout") || "Return to checkout"}
              </Text>
            </Pressable>
          ) : null}

          <Pressable
            style={styles.secondaryBtn}
            onPress={() => router.replace("/orders")}
          >
            <Text style={styles.secondaryBtnText}>
              {t("checkout_allOrders") || "All orders"}
            </Text>
          </Pressable>

          <Pressable style={styles.linkBtn} onPress={() => router.replace("/")}>
            <Text style={styles.linkBtnText}>
              {t("checkout_continueShopping") || "Continue shopping"}
            </Text>
          </Pressable>
        </View>
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: "#F8FAFC" },
  iconWrapOk: {
    width: 72,
    height: 72,
    borderRadius: 36,
    backgroundColor: "#D1FAE5",
    alignItems: "center",
    justifyContent: "center",
    marginBottom: 12,
  },
  iconWrapWait: {
    width: 72,
    height: 72,
    borderRadius: 36,
    backgroundColor: "#FEF3C7",
    alignItems: "center",
    justifyContent: "center",
    marginBottom: 12,
  },
  iconWrapBad: {
    width: 72,
    height: 72,
    borderRadius: 36,
    backgroundColor: "#FEE2E2",
    alignItems: "center",
    justifyContent: "center",
    marginBottom: 12,
  },
  title: {
    fontSize: 22,
    fontWeight: "900",
    color: "#0F172A",
    textAlign: "center",
  },
  sub: {
    fontSize: 14,
    color: "#64748B",
    marginTop: 4,
    marginBottom: 8,
    textAlign: "center",
    lineHeight: 20,
  },
  warn: {
    marginTop: 8,
    color: "#92400E",
    backgroundColor: "#FFFBEB",
    padding: 10,
    borderRadius: 12,
    fontSize: 12,
    fontWeight: "600",
    textAlign: "center",
    overflow: "hidden",
  },
  meta: { fontSize: 12, color: "#64748B", marginTop: 4 },
  card: {
    width: "100%",
    marginTop: 12,
    backgroundColor: "#FFFFFF",
    borderRadius: 14,
    padding: 14,
    borderWidth: 1,
    borderColor: "#E2E8F0",
    gap: 8,
  },
  feeRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    gap: 12,
  },
  feeLabel: { color: "#64748B", fontSize: 13, fontWeight: "600" },
  feeValue: { color: "#0F172A", fontSize: 14, fontWeight: "800", flexShrink: 1 },
  paidBadge: {
    alignSelf: "flex-start",
    marginTop: 4,
    fontSize: 11,
    fontWeight: "800",
    color: "#047857",
    backgroundColor: "#ECFDF5",
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 8,
    overflow: "hidden",
  },
  actions: { width: "100%", gap: 10, marginTop: 20 },
  primaryBtn: {
    height: 50,
    borderRadius: 14,
    backgroundColor: "#F97316",
    alignItems: "center",
    justifyContent: "center",
  },
  primaryBtnText: { color: "#fff", fontWeight: "800", fontSize: 15 },
  secondaryBtn: {
    height: 50,
    borderRadius: 14,
    backgroundColor: "#F1F5F9",
    borderWidth: 1,
    borderColor: "#E2E8F0",
    alignItems: "center",
    justifyContent: "center",
  },
  secondaryBtnText: { color: "#0F172A", fontWeight: "800", fontSize: 15 },
  linkBtn: { alignItems: "center", paddingVertical: 8 },
  linkBtnText: { color: "#F97316", fontWeight: "700", fontSize: 14 },
});
