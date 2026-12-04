/**
 * Flexa Auto Parts — browse vehicles/auto-parts, reference search, visual (photo) search.
 */
import { Feather } from "@expo/vector-icons";
import { useRouter } from "expo-router";
import React, { useState } from "react";
import {
  ActivityIndicator,
  Alert,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";
import { AppHeader } from "@/components/shell/AppHeader";
import colors from "@/constants/colors";
import { useAuth } from "@/context/AuthContext";
import { pickImagesWithSource } from "@/lib/mediaPicker";
import { visualSearchImage } from "@/lib/visualSearchApi";

export default function AutoPartsHubScreen() {
  const router = useRouter();
  const { token } = useAuth();
  const [refQ, setRefQ] = useState("");
  const [busy, setBusy] = useState(false);

  const searchByReference = () => {
    const q = refQ.trim();
    if (!q) {
      Alert.alert("Reference required", "Enter a part number, brand, or vehicle.");
      return;
    }
    router.push({
      pathname: "/search",
      params: { category: "vehicles", q },
    } as any);
  };

  const searchByPhoto = async () => {
    if (!token) {
      router.push("/auth/login");
      return;
    }
    const assets = await pickImagesWithSource({
      title: "Auto Parts photo search",
      allowsMultipleSelection: false,
      quality: 0.85,
    });
    if (!assets[0]) return;
    setBusy(true);
    try {
      const result = await visualSearchImage(assets[0].uri, {
        token,
        mimeType: assets[0].mimeType || "image/jpeg",
        fileName: assets[0].fileName || "part.jpg",
      });
      const q = result.keywords || result.description;
      if (!q) {
        Alert.alert(
          "No match",
          "Could not identify a part from this photo. Try again or search by reference.",
        );
        return;
      }
      router.push({
        pathname: "/search",
        params: { category: "vehicles", q },
      } as any);
    } catch (e) {
      Alert.alert(
        "Photo search failed",
        e instanceof Error ? e.message : "Visual search unavailable",
      );
    } finally {
      setBusy(false);
    }
  };

  return (
    <View style={styles.root} testID="auto-parts-hub">
      <AppHeader title="Flexa Auto Parts" showBack showBrand={false} />
      <ScrollView contentContainerStyle={styles.pad}>
        <View style={styles.hero}>
          <Text style={styles.title}>Flexa Auto Parts</Text>
          <Text style={styles.copy}>
            Find parts by reference or photo. Sell inventory with brand, model,
            and year in the listing. Message sellers to confirm fitment.
          </Text>
        </View>

        <View style={styles.refBox}>
          <TextInput
            value={refQ}
            onChangeText={setRefQ}
            placeholder="Part # / brand / vehicle year"
            placeholderTextColor="#94A3B8"
            style={styles.refInput}
            onSubmitEditing={searchByReference}
            testID="autoparts-ref-input"
          />
          <Pressable
            style={styles.refBtn}
            onPress={searchByReference}
            testID="autoparts-ref-search"
          >
            <Feather name="search" size={18} color="#FFFFFF" />
          </Pressable>
        </View>

        <Pressable
          style={[styles.btn, styles.btnPrimary]}
          onPress={() =>
            router.push({
              pathname: "/search",
              params: { category: "vehicles", q: "auto parts" },
            } as any)
          }
          testID="autoparts-browse"
        >
          <Feather name="settings" size={18} color="#FFFFFF" />
          <Text style={styles.btnTextPrimary}>Browse Auto Parts</Text>
        </Pressable>

        <Pressable
          style={[styles.btn, styles.btnSecondary, busy && { opacity: 0.6 }]}
          onPress={() => void searchByPhoto()}
          disabled={busy}
          testID="autoparts-photo-search"
        >
          {busy ? (
            <ActivityIndicator color={colors.flexaGreen} />
          ) : (
            <Feather name="camera" size={18} color={colors.flexaGreen} />
          )}
          <Text style={styles.btnText}>
            {busy ? "Analyzing photo…" : "Search by photo (AI)"}
          </Text>
        </Pressable>

        <Pressable
          style={[styles.btn, styles.btnSecondary]}
          onPress={() =>
            router.push({
              pathname: "/sell",
              params: { categorySlug: "vehicles" },
            } as any)
          }
          testID="autoparts-sell"
        >
          <Feather name="plus-circle" size={18} color={colors.flexaGreen} />
          <Text style={styles.btnText}>Add / edit Auto Part</Text>
        </Pressable>

        <Pressable
          style={[styles.btn, styles.btnSecondary]}
          onPress={() => router.push("/my-listings")}
          testID="autoparts-inventory"
        >
          <Feather name="list" size={18} color={colors.flexaGreen} />
          <Text style={styles.btnText}>My inventory listings</Text>
        </Pressable>

        <Pressable
          style={[styles.btn, styles.btnSecondary]}
          onPress={() => router.push("/inbox")}
          testID="autoparts-inbox"
        >
          <Feather name="message-circle" size={18} color={colors.flexaGreen} />
          <Text style={styles.btnText}>Message sellers</Text>
        </Pressable>

        <Pressable
          style={[styles.btn, styles.btnSecondary]}
          onPress={() => router.replace("/")}
          testID="autoparts-home"
        >
          <Feather name="home" size={18} color={colors.flexaGreen} />
          <Text style={styles.btnText}>Marketplace Home</Text>
        </Pressable>

        <Text style={styles.note}>
          • Barcode/QR scanner needs an Expo barcode package — use reference or
          photo search until added.
        </Text>
        <Text style={styles.note}>
          • Visual search: POST /api/listings/visual-search (signed-in).
        </Text>
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: "#F8FAFC" },
  pad: { padding: 20, gap: 10, paddingBottom: 40 },
  hero: {
    backgroundColor: "#FFFFFF",
    borderRadius: 16,
    borderWidth: 1,
    borderColor: "#E2E8F0",
    padding: 18,
    gap: 8,
    marginBottom: 4,
  },
  title: { fontSize: 20, fontWeight: "800", color: "#0F172A" },
  copy: { fontSize: 14, lineHeight: 21, color: "#64748B" },
  refBox: {
    flexDirection: "row",
    gap: 8,
    alignItems: "center",
    marginBottom: 4,
  },
  refInput: {
    flex: 1,
    backgroundColor: "#FFFFFF",
    borderWidth: 1,
    borderColor: "#E2E8F0",
    borderRadius: 12,
    paddingHorizontal: 12,
    paddingVertical: 12,
    fontWeight: "600",
    color: "#0F172A",
  },
  refBtn: {
    width: 48,
    height: 48,
    borderRadius: 12,
    backgroundColor: colors.flexaGreen,
    alignItems: "center",
    justifyContent: "center",
  },
  btn: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 8,
    borderRadius: 12,
    paddingVertical: 14,
  },
  btnPrimary: { backgroundColor: colors.flexaGreen },
  btnSecondary: {
    backgroundColor: "#FFFFFF",
    borderWidth: 1,
    borderColor: "#E2E8F0",
  },
  btnText: { fontWeight: "700", fontSize: 14, color: colors.flexaGreen },
  btnTextPrimary: { fontWeight: "700", fontSize: 14, color: "#FFFFFF" },
  note: { fontSize: 12, lineHeight: 18, color: "#94A3B8", marginTop: 2 },
});
