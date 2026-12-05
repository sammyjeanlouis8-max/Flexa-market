import { Feather } from "@expo/vector-icons";
import { useLocalSearchParams, useRouter } from "expo-router";
import React, { useState } from "react";
import {
  Alert,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";
import { ServicesShell } from "@/components/services/ServicesShell";
import { useAuth } from "@/context/AuthContext";
import { useLanguage } from "@/context/LanguageContext";
import { getApiBase } from "@/lib/api";
import { servicesTheme as T } from "@/lib/servicesTheme";

/** Request a quote from a services pro (API: POST /services/quotes). */
export default function ServicesQuoteScreen() {
  const { t } = useLanguage();
  const { token } = useAuth();
  const router = useRouter();
  const params = useLocalSearchParams<{ businessId?: string; serviceId?: string }>();
  const [message, setMessage] = useState("");
  const [submitting, setSubmitting] = useState(false);

  async function submit() {
    if (!message.trim()) {
      Alert.alert(t("services_quoteRequired") || "Please describe what you need.");
      return;
    }
    setSubmitting(true);
    try {
      const res = await fetch(`${getApiBase()}/services/quotes`, {
        method: "POST",
        headers: {
          Accept: "application/json",
          "Content-Type": "application/json",
          ...(token ? { Authorization: `Bearer ${token}` } : {}),
        },
        body: JSON.stringify({
          businessId: params.businessId ? Number(params.businessId) : undefined,
          serviceId: params.serviceId ? Number(params.serviceId) : undefined,
          message: message.trim(),
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data?.error || "Quote request failed");
      Alert.alert(
        t("services_quoteSentTitle") || "Quote requested",
        t("services_quoteSentBody") || "The pro will reply with a quote soon.",
      );
      router.back();
    } catch (e: any) {
      Alert.alert(t("services_loadError") || "Error", e?.message || "Failed");
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <ServicesShell title={t("services_requestQuote") || "Request a quote"}>
      <View style={styles.card}>
        <Text style={styles.label}>{t("services_quoteDescribe") || "Describe the job"}</Text>
        <TextInput
          style={styles.input}
          multiline
          numberOfLines={5}
          value={message}
          onChangeText={setMessage}
          placeholder={t("services_quotePlaceholder") || "What do you need done?"}
          placeholderTextColor={T.muted}
          textAlignVertical="top"
        />
        <Pressable testID="auto-quote-ed605e28"
          style={[styles.btn, submitting && { opacity: 0.6 }]}
          onPress={() => void submit()}
          disabled={submitting}
        >
          <Feather name="send" size={16} color={T.white} />
          <Text style={styles.btnText}>
            {submitting
              ? t("common_loading") || "Sending…"
              : t("services_sendQuote") || "Send quote request"}
          </Text>
        </Pressable>
      </View>
    </ServicesShell>
  );
}

const styles = StyleSheet.create({
  card: {
    backgroundColor: T.white,
    borderRadius: 16,
    padding: 16,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: T.line,
    gap: 10,
  },
  label: { fontWeight: "800", color: T.ink, fontSize: 14 },
  input: {
    minHeight: 120,
    borderRadius: 12,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: T.line,
    padding: 12,
    fontSize: 14,
    color: T.ink,
    backgroundColor: T.blushSoft,
  },
  btn: {
    marginTop: 8,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 8,
    backgroundColor: T.orange,
    borderRadius: 12,
    paddingVertical: 13,
  },
  btnText: { color: T.white, fontWeight: "800", fontSize: 14 },
});
