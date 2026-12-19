/**
 * Modal shown when home-service chat/booking requires customer identity.
 */
import { Feather } from "@expo/vector-icons";
import React from "react";
import { Modal, Pressable, StyleSheet, Text, View } from "react-native";
import { useLanguage } from "@/context/LanguageContext";
import colors from "@/constants/colors";

type Props = {
  visible: boolean;
  onVerify: () => void;
  onCancel: () => void;
};

export function CustomerHomeIdentityGate({ visible, onVerify, onCancel }: Props) {
  const { t } = useLanguage();
  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onCancel}>
      <View style={styles.backdrop}>
        <View style={styles.card}>
          <View style={styles.iconWrap}>
            <Feather name="shield" size={22} color={colors.flexaGreen} />
          </View>
          <Text style={styles.title}>
            {t("homeIdv_title") || "Verify your identity"}
          </Text>
          <Text style={styles.body}>
            {t("homeIdv_body") ||
              "For everyone's safety, identity verification is required before requesting a service at your home."}
          </Text>
          <Pressable testID="home-idv-verify" style={styles.primary} onPress={onVerify}>
            <Text style={styles.primaryText}>
              {t("homeIdv_verifyCta") || "Verify my identity"}
            </Text>
          </Pressable>
          <Pressable testID="home-idv-cancel" style={styles.secondary} onPress={onCancel}>
            <Text style={styles.secondaryText}>{t("common_cancel") || "Cancel"}</Text>
          </Pressable>
          <Text style={styles.footer}>
            {t("homeIdv_footer") ||
              "You only need to verify your identity once across Flexa Market."}
          </Text>
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    backgroundColor: "rgba(15,23,42,0.45)",
    alignItems: "center",
    justifyContent: "center",
    padding: 24,
  },
  card: {
    width: "100%",
    maxWidth: 400,
    backgroundColor: "#fff",
    borderRadius: 16,
    padding: 20,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: "#E2E8F0",
  },
  iconWrap: {
    width: 44,
    height: 44,
    borderRadius: 12,
    backgroundColor: "#ECFDF5",
    alignItems: "center",
    justifyContent: "center",
    marginBottom: 12,
  },
  title: { fontSize: 18, fontWeight: "800", color: "#0F172A", marginBottom: 8 },
  body: { fontSize: 14, lineHeight: 20, color: "#475569", marginBottom: 16 },
  primary: {
    height: 48,
    borderRadius: 12,
    backgroundColor: colors.flexaGreen,
    alignItems: "center",
    justifyContent: "center",
  },
  primaryText: { color: "#fff", fontWeight: "800", fontSize: 15 },
  secondary: {
    minHeight: 48,
    borderRadius: 12,
    alignItems: "center",
    justifyContent: "center",
    marginTop: 8,
  },
  secondaryText: { color: "#64748B", fontWeight: "700", fontSize: 14 },
  footer: {
    marginTop: 12,
    fontSize: 12,
    lineHeight: 17,
    color: "#94A3B8",
    textAlign: "center",
  },
});
