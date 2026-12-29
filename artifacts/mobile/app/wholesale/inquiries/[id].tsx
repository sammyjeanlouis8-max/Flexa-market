import { useFocusEffect, useLocalSearchParams, useRouter } from "expo-router";
import React, { useCallback, useState } from "react";
import { ActivityIndicator, Pressable, StyleSheet, Text, TextInput, View } from "react-native";
import { WholesaleGate } from "@/components/wholesale/WholesaleGate";
import { useLanguage } from "@/context/LanguageContext";
import { WholesaleShell } from "@/components/wholesale/WholesaleShell";
import { useAuth } from "@/context/AuthContext";
import { fetchInquiry, formatMoney, patchInquiry, type WholesaleInquiryDetail } from "@/lib/wholesaleApi";
import { wholesaleTheme as T } from "@/lib/wholesaleTheme";
import { useScreenText } from "@/hooks/useScreenText";

export default function InquiryDetailsScreen() {
  const tr = useScreenText();
  const { t } = useLanguage();
  const { id } = useLocalSearchParams<{ id: string }>();
  const inquiryId = Number(id);
  const { token, user } = useAuth();
  const router = useRouter();
  const [inquiry, setInquiry] = useState<WholesaleInquiryDetail | null>(null);
  const [quote, setQuote] = useState("");
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    if (!token || !Number.isFinite(inquiryId)) return;
    setLoading(true);
    setError(null);
    try {
      const row = await fetchInquiry(inquiryId, { token });
      setInquiry(row);
      if (row.quotedUnitPrice != null) setQuote(String(row.quotedUnitPrice));
    } catch (e: any) {
      setError(e?.message || tr("Could not load. Try again."));
    } finally {
      setLoading(false);
    }
  }, [token, inquiryId]);

  useFocusEffect(useCallback(() => { void load(); }, [load]));

  const isSeller = inquiry && user?.id === inquiry.sellerId;

  const onQuote = async () => {
    if (!token || !inquiry) return;
    const price = Number(quote);
    if (!Number.isFinite(price) || price <= 0) {
      setError(tr("Enter a valid quote price"));
      return;
    }
    setSaving(true);
    setError(null);
    try {
      const updated = await patchInquiry(inquiry.id, { quotedUnitPrice: price, status: "quoted" }, { token });
      setInquiry({ ...inquiry, ...updated });
    } catch (e: any) {
      setError(e?.message || tr("Quote failed"));
    } finally {
      setSaving(false);
    }
  };

  const onClose = async () => {
    if (!token || !inquiry) return;
    setSaving(true);
    try {
      const updated = await patchInquiry(inquiry.id, { status: "closed" }, { token });
      setInquiry({ ...inquiry, ...updated });
    } catch (e: any) {
      setError(e?.message || tr("Could not close"));
    } finally {
      setSaving(false);
    }
  };

  return (
    <WholesaleGate>
      <WholesaleShell
        title={(t("wholesale_inquiryNumber") || "Inquiry #{{id}}").replace("{{id}}", String(inquiryId))}
        subtitle={t("wholesale_subtitleInquiry") || "Chat-only wholesale negotiation"}
      >
        {loading ? (
          <ActivityIndicator color={T.accent} />
        ) : error && !inquiry ? (
          <Text style={styles.error}>{error}</Text>
        ) : !inquiry ? (
          <Text style={styles.empty}>{tr("Inquiry not found.")}</Text>
        ) : (
          <View style={styles.card}>
            <Text style={styles.title}>{inquiry.product?.title || tr("Product")}</Text>
            <Text style={styles.meta}>{tr("Qty")} {inquiry.qty} {tr("· Status")} {inquiry.status}</Text>
            <Text style={styles.meta}>{tr("Buyer:")} {inquiry.buyer?.name || inquiry.buyerId}</Text>
            <Text style={styles.meta}>{tr("Seller:")} {inquiry.seller?.name || inquiry.sellerId}</Text>
            {inquiry.quotedUnitPrice != null ? (
              <Text style={styles.quote}>
                {tr("Quote")} {formatMoney(inquiry.quotedUnitPrice)} × {inquiry.qty} ={" "}
                {formatMoney(inquiry.quotedUnitPrice * inquiry.qty)}
              </Text>
            ) : null}
            <Text style={styles.body}>{inquiry.message}</Text>
            {error ? <Text style={styles.error}>{error}</Text> : null}
            {isSeller && inquiry.status !== "closed" ? (
              <View style={styles.row}>
                <TextInput
                  value={quote}
                  onChangeText={setQuote}
                  keyboardType="decimal-pad"
                  placeholder={tr("Quoted unit price")}
                  placeholderTextColor={T.muted}
                  style={styles.input}
                />
                <Pressable testID="auto-id-8fefe639" style={styles.btn} onPress={() => void onQuote()} disabled={saving}>
                  <Text style={styles.btnText}>{tr("Send quote")}</Text>
                </Pressable>
              </View>
            ) : null}
            {inquiry.status !== "closed" ? (
              <Pressable testID="auto-id-52e0043c" style={[styles.btn, styles.secondary]} onPress={() => void onClose()} disabled={saving}>
                <Text style={[styles.btnText, { color: T.accent }]}>{tr("Mark closed")}</Text>
              </Pressable>
            ) : null}
            {inquiry.conversationId ? (
              <Pressable testID="auto-id-ec1dcfff" style={styles.link} onPress={() => router.push(`/chat/${inquiry.conversationId}`)}>
                <Text style={styles.linkText}>{tr("Open chat")}</Text>
              </Pressable>
            ) : null}
            {inquiry.productId ? (
              <Pressable testID="auto-id-e10db9ea" style={styles.link} onPress={() => router.push(`/wholesale/products/${inquiry.productId}`)}>
                <Text style={styles.linkText}>{tr("View product")}</Text>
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
  quote: { fontSize: 14, fontWeight: "700", color: T.accent },
  body: { fontSize: 14, color: T.ink, lineHeight: 20 },
  row: { flexDirection: "row", gap: 8, marginTop: 8 },
  input: {
    flex: 1,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: T.line,
    borderRadius: 10,
    paddingHorizontal: 10,
    paddingVertical: 10,
    color: T.ink,
  },
  btn: {
    backgroundColor: T.accent,
    borderRadius: 10,
    paddingHorizontal: 14,
    paddingVertical: 12,
    alignItems: "center",
  },
  secondary: { backgroundColor: T.accentSoft, marginTop: 8 },
  btnText: { color: T.white, fontWeight: "800" },
  link: { marginTop: 4 },
  linkText: { color: T.accent, fontWeight: "700" },
  empty: { color: T.muted },
  error: { color: T.danger, fontWeight: "700" },
});
