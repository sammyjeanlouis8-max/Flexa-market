/**
 * Native wallet surfaces are intentionally unavailable on Android/iOS.
 * Web remains the channel for FM Wallet / MonCash / FM Card / transfers.
 */
import { Feather } from "@expo/vector-icons";
import { useRouter } from "expo-router";
import React from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import colors from "@/constants/colors";

export default function NativeWalletUnavailable({
  title = "Not available on mobile",
}: {
  title?: string;
}) {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  return (
    <View style={[styles.root, { paddingTop: insets.top + 24 }]} testID="native-wallet-unavailable">
      <Feather name="smartphone" size={40} color={colors.flexaGreen} />
      <Text style={styles.title}>{title}</Text>
      <Text style={styles.body}>
        FM Wallet, wallet balance, recharge, money transfer, FM Card, and MonCash are not available in
        the Flexa Market mobile apps. Use Flexa Market Web for those features.
      </Text>
      <Pressable
        style={styles.btn}
        onPress={() => (router.canGoBack() ? router.back() : router.replace("/"))}
        testID="native-wallet-unavailable-back"
      >
        <Text style={styles.btnText}>Back</Text>
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
    backgroundColor: "#FFFFFF",
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: 28,
    gap: 12,
  },
  title: { fontSize: 18, fontWeight: "800", color: "#0F172A", textAlign: "center" },
  body: { fontSize: 13, color: "#64748B", textAlign: "center", lineHeight: 19 },
  btn: {
    marginTop: 8,
    backgroundColor: colors.flexaGreen,
    borderRadius: 12,
    paddingHorizontal: 20,
    paddingVertical: 12,
  },
  btnText: { color: "#fff", fontWeight: "800" },
});
