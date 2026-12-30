import { useFocusEffect, useLocalSearchParams, useRouter } from "expo-router";
import React, { useCallback, useState } from "react";
import { ActivityIndicator, Alert, Pressable, StyleSheet, Switch, Text, View } from "react-native";
import { WholesaleGate } from "@/components/wholesale/WholesaleGate";
import { useLanguage } from "@/context/LanguageContext";
import { WholesaleShell } from "@/components/wholesale/WholesaleShell";
import { useAuth } from "@/context/AuthContext";
import {
  fetchWholesaleQuotation,
  formatMoney,
  respondWholesaleQuotation,
  sendWholesalePaymentRequest,
} from "@/lib/wholesaleApi";
import { wholesaleTheme as T } from "@/lib/wholesaleTheme";
import { RetryError } from "@/components/RetryError";
import { useScreenText } from "@/hooks/useScreenText";

export default function QuoteDetailsScreen() {
  const tr = useScreenText();
  const { t } = useLanguage();
  const { id } = useLocalSearchParams<{ id: string }>();
  const quoteId = Number(id);
  const { token, user } = useAuth();
  const router = useRouter();
  const [data, setData] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [acceptTerms, setAcceptTerms] = useState(false);

  const load = useCallback(async () => {
    if (!token || !Number.isFinite(quoteId)) return;
    setLoading(true);
    setError(null);
    try {
      setData(await fetchWholesaleQuotation(quoteId, { token }));
    } catch (e: any) {
      setError(e?.message || tr("Could not load. Try again."));
    } finally {
      setLoading(false);
    }
  }, [token, quoteId]);

  useFocusEffect(useCallback(() => { void load(); }, [load]));

  const quote = data?.quotation;
  const isBuyer = user?.id === quote?.buyerId;
  const isSeller = user?.id === quote?.sellerId;

  const onRespond = async (action: "accept" | "decline" | "request_changes") => {
    if (!token || !quote || busy) return;
    if (action === "accept" && !acceptTerms) {
      Alert.alert(tr("Terms required"), tr("Accept Wholesale Terms before accepting."));
      return;
    }
    setBusy(true);
    try {
      await respondWholesaleQuotation(
        quote.id,
        {
          action,
          acceptTerms: action === "accept" ? acceptTerms : undefined,
          expectedVersion: action === "accept" ? quote.version : undefined,
        },
        { token },
      );
      await load();
    } catch (e: any) {
      Alert.alert(tr("Quotation"), e?.message || tr("Action failed"));
      await load();
    } finally {
      setBusy(false);
    }
  };

  const onPaymentRequest = async () => {
    if (!token || !quote || busy) return;
    setBusy(true);
    try {
      const result = await sendWholesalePaymentRequest(quote.id, { token });
      await load();
      const payId = result?.paymentRequest?.id;
      if (payId) router.push(`/wholesale/payments/${payId}`);
    } catch (e: any) {
      Alert.alert(tr("Payment request"), e?.message || tr("Failed"));
    } finally {
      setBusy(false);
    }
  };

  return (
    <WholesaleGate>
      <WholesaleShell title={t("wholesale_titleQuotation") || "Quotation"} subtitle={t("wholesale_subtitleQuotation") || "Accept, request changes, or decline"}>
        {loading ? (
          <ActivityIndicator color={T.accent} />
        ) : error ? (
          <RetryError message={error} onRetry={() => load()} />
        ) : !quote ? (
          <Text style={styles.empty}>{tr("Quotation not found.")}</Text>
        ) : (
          <View style={styles.card}>
            <Text style={styles.title}>{quote.publicRef}</Text>
            <Text style={styles.meta}>{tr("Status:")} {quote.status} · v{quote.version}</Text>
            {(quote.items || []).map((it: any) => (
              <Text key={it.id} style={styles.meta}>
                {it.quantity}× {it.title} · {formatMoney(it.lineSubtotal, quote.currency)}
              </Text>
            ))}
            <Text style={styles.price}>{tr("Total:")} {formatMoney(quote.total, quote.currency)}</Text>
            <Text style={styles.meta}>
              {tr("Native checkout is Stripe card only. Wallet and FM Card are unavailable in the app.")}
            </Text>

            {Array.isArray(data?.versions) && data.versions.length > 0 ? (
              <View style={{ marginTop: 8 }}>
                <Text style={styles.section}>{tr("Version history")}</Text>
                {data.versions.slice(0, 5).map((v: any) => (
                  <Text key={v.id} style={styles.meta}>
                    v{v.version} · {v.changeNote || tr("Snapshot")}
                  </Text>
                ))}
              </View>
            ) : null}

            {isBuyer && (quote.status === "pending" || quote.status === "change_requested") ? (
              <View style={{ gap: 8, marginTop: 12 }}>
                <View style={styles.termsRow}>
                  <Switch value={acceptTerms} onValueChange={setAcceptTerms} />
                  <Pressable onPress={() => router.push("/wholesale/terms")}>
                    <Text style={styles.link}>{tr("Accept Wholesale Terms")}</Text>
                  </Pressable>
                </View>
                <Pressable
                  testID="wholesale-accept-quote"
                  style={styles.cta}
                  disabled={busy}
                  onPress={() => void onRespond("accept")}
                >
                  <Text style={styles.ctaText}>{tr("Accept Quote")}</Text>
                </Pressable>
                <Pressable
                  testID="wholesale-request-changes"
                  style={styles.secondary}
                  disabled={busy}
                  onPress={() => void onRespond("request_changes")}
                >
                  <Text style={styles.secondaryText}>{tr("Request Changes")}</Text>
                </Pressable>
                <Pressable
                  testID="wholesale-decline-quote"
                  style={styles.secondary}
                  disabled={busy}
                  onPress={() => void onRespond("decline")}
                >
                  <Text style={styles.secondaryText}>{tr("Decline Quote")}</Text>
                </Pressable>
              </View>
            ) : null}

            {isSeller && quote.status === "accepted" ? (
              <Pressable
                testID="wholesale-send-payment-request"
                style={[styles.cta, { marginTop: 12 }]}
                disabled={busy}
                onPress={() => void onPaymentRequest()}
              >
                <Text style={styles.ctaText}>{tr("Send Payment Request")}</Text>
              </Pressable>
            ) : null}

            {quote.conversationId ? (
              <Pressable
                testID="wholesale-open-quote-chat"
                style={styles.linkWrap}
                onPress={() => router.push(`/chat/${quote.conversationId}`)}
              >
                <Text style={styles.link}>{tr("Open conversation")}</Text>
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
  section: { fontSize: 12, fontWeight: "800", color: T.ink },
  price: { fontSize: 15, fontWeight: "700", color: T.accent },
  empty: { fontSize: 14, color: T.muted },
  error: { fontSize: 14, color: "#b91c1c" },
  termsRow: { flexDirection: "row", alignItems: "center", gap: 10 },
  cta: {
    backgroundColor: T.accent,
    borderRadius: 12,
    paddingVertical: 12,
    alignItems: "center",
  },
  ctaText: { color: T.white, fontWeight: "800" },
  secondary: {
    borderRadius: 12,
    paddingVertical: 12,
    alignItems: "center",
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: T.line,
  },
  secondaryText: { color: T.ink, fontWeight: "700" },
  linkWrap: { marginTop: 8 },
  link: { color: T.accent, fontWeight: "700", textDecorationLine: "underline" },
});
