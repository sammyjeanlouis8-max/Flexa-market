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
import { createServicesQuote } from "@/lib/servicesApi";
import { servicesTheme as T } from "@/lib/servicesTheme";

/** Request a quote from a services pro (API: POST /services/quotes). */
export default function ServicesQuoteScreen() {
  const { t } = useLanguage();
  const { token } = useAuth();
  const router = useRouter();
  const params = useLocalSearchParams<{ businessId?: string; serviceId?: string }>();
  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [submitting, setSubmitting] = useState(false);

  async function submit() {
    if (!description.trim()) {
      Alert.alert(t("services_quoteRequired") || "Please describe what you need.");
      return;
    }
    if (!token) {
      Alert.alert(t("services_signInRequired") || "Sign in required");
      return;
    }
    const businessId = params.businessId ? Number(params.businessId) : NaN;
    if (!Number.isFinite(businessId)) {
      Alert.alert(t("services_loadError") || "Error", "Missing business");
      return;
    }
    setSubmitting(true);
    try {
      await createServicesQuote(
        {
          businessId,
          serviceId: params.serviceId ? Number(params.serviceId) : undefined,
          title: title.trim() || undefined,
          description: description.trim(),
        },
        { token },
      );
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
        <Text style={styles.label}>{t("services_quoteTitle") || "Title (optional)"}</Text>
        <TextInput
          style={styles.titleInput}
          value={title}
          onChangeText={setTitle}
          placeholder={t("services_quoteTitlePlaceholder") || "e.g. Kitchen faucet install"}
          placeholderTextColor={T.muted}
        />
        <Text style={styles.label}>{t("services_quoteDescribe") || "Describe the job"}</Text>
        <TextInput
          style={styles.input}
          multiline
          numberOfLines={5}
          value={description}
          onChangeText={setDescription}
          placeholder={t("services_quotePlaceholder") || "What do you need done?"}
          placeholderTextColor={T.muted}
          textAlignVertical="top"
        />
        <Pressable
          testID="auto-quote-ed605e28"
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
  titleInput: {
    borderRadius: 12,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: T.line,
    padding: 12,
    fontSize: 14,
    color: T.ink,
    backgroundColor: T.blushSoft,
  },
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
