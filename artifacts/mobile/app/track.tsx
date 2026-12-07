/**
 * Public tracking entry — lookup FM- tracking numbers via /api/track/:tn
 */
import { Feather } from "@expo/vector-icons";
import { LinearGradient } from "expo-linear-gradient";
import { useRouter } from "expo-router";
import React, { useState } from "react";
import { Pressable, ScrollView, StyleSheet, Text, TextInput, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { AppHeader } from "@/components/shell/AppHeader";

const FOREST = "#146C43";
const FOREST_DARK = "#0F5434";
const MINT = "#ECFDF5";

export default function TrackScreen() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const [tn, setTn] = useState("FM-");
  const [error, setError] = useState<string | null>(null);

  const go = () => {
    const v = tn.trim().toUpperCase();
    if (!v.startsWith("FM-") || v.length < 6) {
      setError("Enter a valid tracking number (FM-XXXXXXXXX)");
      return;
    }
    setError(null);
    router.push(`/track/${encodeURIComponent(v)}`);
  };

  return (
    <View style={styles.root}>
      <AppHeader title="Track order" showBack />
      <ScrollView
        contentContainerStyle={[styles.scroll, { paddingBottom: Math.max(insets.bottom, 24) }]}
        keyboardShouldPersistTaps="handled"
      >
        <LinearGradient
          colors={[FOREST, FOREST_DARK]}
          start={{ x: 0, y: 0 }}
          end={{ x: 1, y: 1 }}
          style={styles.hero}
        >
          <View style={styles.heroIcon}>
            <Feather name="map-pin" size={24} color="#fff" />
          </View>
          <Text style={styles.heroEyebrow}>Delivery</Text>
          <Text style={styles.heroTitle}>Public delivery tracking</Text>
          <Text style={styles.heroSub}>
            Enter the FM tracking number from your receipt or SMS.
          </Text>
        </LinearGradient>

        <View style={styles.formCard}>
          <Text style={styles.fieldLabel}>Tracking number</Text>
          <View style={[styles.inputWrap, error ? styles.inputWrapErr : null]}>
            <Feather name="hash" size={18} color="#64748B" />
            <TextInput
              style={styles.input}
              value={tn}
              onChangeText={setTn}
              autoCapitalize="characters"
              placeholder="FM-XXXXXXXXX"
              placeholderTextColor="#94A3B8"
              onSubmitEditing={go}
            />
          </View>
          {error ? (
            <View style={styles.errRow}>
              <Feather name="alert-circle" size={14} color="#B91C1C" />
              <Text style={styles.err}>{error}</Text>
            </View>
          ) : null}
          <Pressable testID="auto-track-d33cfa03" style={styles.btn} onPress={go}>
            <Feather name="search" size={18} color="#fff" />
            <Text style={styles.btnText}>Track shipment</Text>
          </Pressable>
        </View>

        <View style={styles.tipCard}>
          <Feather name="package" size={16} color={FOREST} />
          <Text style={styles.tipText}>
            Signed-in? Open My Orders for live status on all purchases.
          </Text>
        </View>

        <Pressable testID="auto-track-385cb7a1" style={styles.linkBtn} onPress={() => router.push("/orders")}>
          <Text style={styles.link}>Open my orders</Text>
          <Feather name="chevron-right" size={18} color={FOREST} />
        </Pressable>
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: "#F8FAFC" },
  scroll: { padding: 16 },
  hero: {
    borderRadius: 20,
    padding: 16,
    marginBottom: 14,
    alignItems: "flex-start",
  },
  heroIcon: {
    width: 48,
    height: 48,
    borderRadius: 14,
    backgroundColor: "rgba(255,255,255,0.18)",
    alignItems: "center",
    justifyContent: "center",
    borderWidth: 1,
    borderColor: "rgba(255,255,255,0.25)",
    marginBottom: 10,
  },
  heroEyebrow: {
    fontSize: 11,
    fontWeight: "800",
    color: "rgba(255,255,255,0.75)",
    letterSpacing: 0.8,
    textTransform: "uppercase",
  },
  heroTitle: { fontSize: 22, fontWeight: "900", color: "#fff", marginTop: 4 },
  heroSub: { fontSize: 13, color: "rgba(255,255,255,0.88)", marginTop: 6, lineHeight: 18 },
  formCard: {
    backgroundColor: "#fff",
    borderRadius: 20,
    borderWidth: 1,
    borderColor: "#E2E8F0",
    padding: 16,
    marginBottom: 12,
  },
  fieldLabel: {
    fontSize: 12,
    fontWeight: "800",
    color: "#64748B",
    textTransform: "uppercase",
    letterSpacing: 0.5,
    marginBottom: 8,
  },
  inputWrap: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    backgroundColor: "#F8FAFC",
    borderWidth: 1,
    borderColor: "#E2E8F0",
    borderRadius: 14,
    paddingHorizontal: 12,
    height: 52,
  },
  inputWrapErr: { borderColor: "#FECACA", backgroundColor: "#FEF2F2" },
  input: {
    flex: 1,
    fontSize: 16,
    fontWeight: "700",
    color: "#0F172A",
    letterSpacing: 0.5,
  },
  errRow: { flexDirection: "row", alignItems: "center", gap: 6, marginTop: 8 },
  err: { color: "#B91C1C", fontSize: 13, fontWeight: "600", flex: 1 },
  btn: {
    marginTop: 14,
    height: 50,
    borderRadius: 14,
    backgroundColor: FOREST,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 8,
  },
  btnText: { color: "#fff", fontWeight: "800", fontSize: 15 },
  tipCard: {
    flexDirection: "row",
    alignItems: "flex-start",
    gap: 10,
    backgroundColor: MINT,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: "#A7F3D0",
    padding: 14,
    marginBottom: 12,
  },
  tipText: { flex: 1, fontSize: 13, lineHeight: 19, color: "#065F46", fontWeight: "600" },
  linkBtn: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 4,
    paddingVertical: 8,
  },
  link: { color: FOREST, fontWeight: "800" },
});