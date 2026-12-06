/**
 * Native cart checkout — Stripe card only (no Wallet / FM Card / MonCash).
 * Multi-item carts check out one listing at a time via /stripe-checkout
 * (honest sequential Stripe — no multi-listing session).
 */
import { Feather } from "@expo/vector-icons";
import { useLocalSearchParams, useRouter } from "expo-router";
import React, { useEffect, useMemo } from "react";
import {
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
import colors from "@/constants/colors";
import { beginOtaBusy, endOtaBusy } from "@/lib/otaBusyGate";

export default function CheckoutScreen() {
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const { ids } = useLocalSearchParams<{ ids?: string }>();
  const { token, user } = useAuth();
  const { items } = useCart();
  const { t } = useLanguage();

  useEffect(() => {
    beginOtaBusy("checkout");
    return () => endOtaBusy("checkout");
  }, []);

  const selectedIds = useMemo(() => {
    if (!ids) return new Set(items.map((i) => i.listingId));
    return new Set(
      String(ids)
        .split(",")
        .map((s) => Number(s.trim()))
        .filter((n) => n > 0),
    );
  }, [ids, items]);

  const checkoutItems = useMemo(
    () => items.filter((i) => selectedIds.has(i.listingId)),
    [items, selectedIds],
  );

  const payItem = (listingId: number) => {
    if (!token || !user) {
      router.push("/auth/login");
      return;
    }
    router.push({
      pathname: "/stripe-checkout",
      params: { listingId: String(listingId) },
    });
  };

  // Single selected item → jump straight to Stripe
  useEffect(() => {
    if (checkoutItems.length === 1 && token && user) {
      router.replace({
        pathname: "/stripe-checkout",
        params: { listingId: String(checkoutItems[0].listingId) },
      });
    }
  }, [checkoutItems, token, user, router]);

  return (
    <View style={[styles.root, { paddingTop: insets.top + 8 }]} testID="checkout-stripe-only">
      <View style={styles.topBar}>
        <Pressable
          testID="auto-checkout-27d893b5"
          style={styles.back}
          onPress={() => (router.canGoBack() ? router.back() : router.replace("/cart"))}
        >
          <Feather name="arrow-left" size={22} color="#0F172A" />
        </Pressable>
        <Text style={styles.title}>{t("market_checkoutTitle")}</Text>
        <View style={{ width: 40 }} />
      </View>

      <ScrollView contentContainerStyle={{ padding: 16, paddingBottom: insets.bottom + 24 }}>
        <View style={styles.banner}>
          <Feather name="credit-card" size={18} color={colors.flexaGreen} />
          <Text style={styles.bannerText}>{t("market_checkoutSequentialNote")}</Text>
        </View>

        {checkoutItems.length > 1 ? (
          <Text style={styles.multiHint} testID="checkout-multi-item-hint">
            {`${t("market_checkoutMultiItemHint")} (${checkoutItems.length})`}
          </Text>
        ) : null}

        {checkoutItems.length === 0 ? (
          <Text style={styles.empty}>{t("market_checkoutEmpty")}</Text>
        ) : (
          checkoutItems.map((item, index) => (
            <View key={item.listingId} style={styles.row}>
              <View style={{ flex: 1 }}>
                <Text style={styles.itemTitle} numberOfLines={2}>
                  {index + 1}. {item.title}
                </Text>
                <Text style={styles.itemMeta}>
                  {t("market_qty")} {item.quantity} · ${Number(item.price).toFixed(2)}
                </Text>
              </View>
              <Pressable
                style={styles.payBtn}
                onPress={() => payItem(item.listingId)}
                testID={`checkout-pay-${item.listingId}`}
              >
                <Text style={styles.payBtnText}>{t("market_payWithCard")}</Text>
              </Pressable>
            </View>
          ))
        )}
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: "#F8FAFC" },
  topBar: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingHorizontal: 12,
    marginBottom: 4,
  },
  back: {
    width: 40,
    height: 40,
    borderRadius: 20,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: "#FFFFFF",
    borderWidth: 1,
    borderColor: "#E2E8F0",
  },
  title: { fontSize: 18, fontWeight: "800", color: "#0F172A" },
  banner: {
    flexDirection: "row",
    gap: 10,
    alignItems: "flex-start",
    backgroundColor: "#ECFDF5",
    borderRadius: 12,
    borderWidth: 1,
    borderColor: "#A7F3D0",
    padding: 12,
    marginBottom: 14,
  },
  bannerText: { flex: 1, fontSize: 13, lineHeight: 19, color: "#065F46", fontWeight: "600" },
  multiHint: {
    fontSize: 13,
    lineHeight: 18,
    color: "#92400E",
    fontWeight: "600",
    backgroundColor: "#FFFBEB",
    borderRadius: 10,
    borderWidth: 1,
    borderColor: "#FDE68A",
    padding: 10,
    marginBottom: 12,
  },
  empty: { color: "#64748B", fontWeight: "600", marginTop: 24, textAlign: "center" },
  row: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    backgroundColor: "#FFFFFF",
    borderRadius: 14,
    borderWidth: 1,
    borderColor: "#E2E8F0",
    padding: 14,
    marginBottom: 10,
  },
  itemTitle: { fontSize: 15, fontWeight: "700", color: "#0F172A" },
  itemMeta: { fontSize: 12, color: "#64748B", marginTop: 4, fontWeight: "600" },
  payBtn: {
    backgroundColor: colors.flexaGreen,
    borderRadius: 10,
    paddingHorizontal: 12,
    paddingVertical: 10,
  },
  payBtnText: { color: "#FFFFFF", fontWeight: "800", fontSize: 12 },
});
