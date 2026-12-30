import { useFocusEffect, useLocalSearchParams, useRouter } from "expo-router";
import React, { useCallback, useState } from "react";
import { ActivityIndicator, Alert, Pressable, StyleSheet, Switch, Text, View } from "react-native";
import { WholesaleGate } from "@/components/wholesale/WholesaleGate";
import { useLanguage } from "@/context/LanguageContext";
import { WholesaleShell } from "@/components/wholesale/WholesaleShell";
import { useAuth } from "@/context/AuthContext";
import {
  checkoutWholesalePayment,
  fetchWholesalePaymentRequest,
  formatMoney,
} from "@/lib/wholesaleApi";
import { presentWholesalePayment } from "@/lib/wholesaleStripePay";
import { wholesaleTheme as T } from "@/lib/wholesaleTheme";
import { RetryError } from "@/components/RetryError";
import { useScreenText } from "@/hooks/useScreenText";

export default function WholesalePaymentScreen() {
  const tr = useScreenText();
  const { t } = useLanguage();
  const { id } = useLocalSearchParams<{ id: string }>();
  const paymentId = Number(id);
  const { token, user } = useAuth();
  const router = useRouter();
  const [payment, setPayment] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [acceptTerms, setAcceptTerms] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    if (!token || !Number.isFinite(paymentId)) return;
    setLoading(true);
    try {
      setPayment(await fetchWholesalePaymentRequest(paymentId, { token }));
      setError(null);
    } catch (e: any) {
      setError(e?.message || tr("Failed to load"));
    } finally {
      setLoading(false);
    }
  }, [token, paymentId]);

  useFocusEffect(useCallback(() => { void load(); }, [load]));

  const onPay = async () => {
    if (!token || !payment || busy) return;
    if (!acceptTerms) {
      Alert.alert(tr("Terms required"), tr("Accept Wholesale Terms before paying."));
      return;
    }
    setBusy(true);
    try {
      // Native apps are Stripe-only (server enforces).
      const data = await checkoutWholesalePayment(
        payment.id,
        { method: "stripe", acceptTerms: true },
        { token },
      );
      if (!data.clientSecret) {
        Alert.alert(tr("Stripe unavailable"), data.error || tr("No client secret returned"));
        return;
      }
      const result = await presentWholesalePayment({
        clientSecret: data.clientSecret,
        paymentRequestId: payment.id,
        token,
        country: user?.country,
      });
      if (result.status === "completed" || result.status === "pending_verification") {
        Alert.alert(tr("Payment"), result.status === "completed"
          ? tr("Card confirmed. Waiting for webhook to mark order paid.")
          : result.message);
        await load();
        if (payment.orderId) router.push(`/wholesale/orders/${payment.orderId}`);
      } else if (result.status === "canceled") {
        Alert.alert(tr("Canceled"), tr("Payment canceled"));
      } else {
        Alert.alert(tr("Payment"), result.message || tr("Payment failed"));
      }
    } catch (e: any) {
      Alert.alert(tr("Payment"), e?.message || tr("Checkout failed"));
    } finally {
      setBusy(false);
    }
  };

  return (
    <WholesaleGate>
      <WholesaleShell title={t("wholesale_titlePayQuotation") || "Pay quotation"} subtitle={t("wholesale_subtitlePayQuotation") || "Stripe card only on iOS/Android — no Wallet or FM Card"}>
        {loading ? (
          <ActivityIndicator color={T.accent} />
        ) : error ? (
          <RetryError message={error} onRetry={() => load()} />
        ) : !payment ? (
          <Text style={styles.meta}>{tr("Not found")}</Text>
        ) : (
          <View style={styles.card}>
            <Text style={styles.title}>{payment.publicRef}</Text>
            <Text style={styles.meta}>{tr("Quote")} {payment.quotationRef}</Text>
            <Text style={styles.price}>{formatMoney(payment.amount, payment.currency)}</Text>
            <Text style={styles.meta}>{tr("Status:")} {payment.status}</Text>
            <Text style={styles.meta}>{tr("FM Card and Wallet are unavailable in the app.")}</Text>
            {payment.status === "pending" ? (
              <>
                <View style={styles.termsRow}>
                  <Switch value={acceptTerms} onValueChange={setAcceptTerms} />
                  <Pressable onPress={() => router.push("/wholesale/terms")}>
                    <Text style={styles.link}>{tr("Accept Wholesale Terms")}</Text>
                  </Pressable>
                </View>
                <Pressable
                  testID="wholesale-native-pay-now"
                  style={[styles.cta, busy && { opacity: 0.7 }]}
                  disabled={busy}
                  onPress={() => void onPay()}
                >
                  {busy ? <ActivityIndicator color={T.white} /> : <Text style={styles.ctaText}>{tr("Pay Now (Stripe)")}</Text>}
                </Pressable>
              </>
            ) : null}
            {payment.orderId ? (
              <Pressable onPress={() => router.push(`/wholesale/orders/${payment.orderId}`)}>
                <Text style={styles.link}>{tr("Open order")}</Text>
              </Pressable>
            ) : null}
          </View>
        )}
      </WholesaleShell>
    </WholesaleGate>
  );
}

const styles = StyleSheet.create({
  card: {
    backgroundColor: T.white,
    borderRadius: 14,
    padding: 16,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: T.line,
    gap: 8,
  },
  title: { fontSize: 16, fontWeight: "800", color: T.ink },
  meta: { fontSize: 13, color: T.muted },
  price: { fontSize: 22, fontWeight: "800", color: T.accent },
  error: { color: "#b91c1c" },
  termsRow: { flexDirection: "row", alignItems: "center", gap: 10, marginTop: 8 },
  cta: {
    marginTop: 8,
    backgroundColor: T.accent,
    borderRadius: 12,
    paddingVertical: 14,
    alignItems: "center",
  },
  ctaText: { color: T.white, fontWeight: "800" },
  link: { color: T.accent, fontWeight: "700", textDecorationLine: "underline" },
});
