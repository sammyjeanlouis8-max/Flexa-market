/**
 * Native cart checkout — Stripe card only (no Wallet / FM Card / MonCash).
 * Multi-item carts check out one listing at a time via /stripe-checkout
 * (honest sequential Stripe — no multi-listing session).
 */
import { cartParam } from "../../../lib/finance/fulfillment";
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
import { AppHeader } from "@/components/shell/AppHeader";
import { useAuth } from "@/context/AuthContext";
import { useCart } from "@/context/CartContext";
import { useLanguage } from "@/context/LanguageContext";
import colors from "@/constants/colors";
import { beginOtaBusy, endOtaBusy } from "@/lib/otaBusyGate";
import { cartTotalsByCurrency, formatCompactAmount } from "@/lib/flexaCurrency";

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

  const currencyTotals = useMemo(
    () => cartTotalsByCurrency(checkoutItems),
    [checkoutItems],
  );

  const payItem = (listingId: number, quantity: number) => {
    if (!token || !user) {
      router.push("/auth/login");
      return;
    }
    if (!Number.isSafeInteger(quantity) || quantity < 1) {
      return;
    }
    router.push({
      pathname: "/stripe-checkout",
      params: {
        listingId: String(listingId),
        quantity: String(quantity),
      },
    });
  };

  // Single selected item → jump straight to Stripe with quantity preserved
  useEffect(() => {
    if (checkoutItems.length > 1 && token && user) {
      router.replace({pathname:"/fulfillment",params:{lines:cartParam(checkoutItems)}});
    } else if (checkoutItems.length === 1 && token && user) {
      const item = checkoutItems[0];
      router.replace({
        pathname: "/stripe-checkout",
        params: {
          listingId: String(item.listingId),
          quantity: String(item.quantity),
        },
      });
    }
  }, [checkoutItems, token, user, router]);

  return (
    <View style={styles.root} testID="checkout-stripe-only">
      <AppHeader
        title={t("market_checkoutTitle")}
        showBack
        showMenu={false}
        showBell={false}
        showCart={false}
        showProfile={false}
        onBack={() => (router.canGoBack() ? router.back() : router.replace("/cart"))}
      />

      <ScrollView contentContainerStyle={{ padding: 16, paddingBottom: insets.bottom + 24 }}>
        {checkoutItems.length > 0 ? (
          <View style={styles.heroCard}>
            <View style={styles.heroDecorA} />
            <View style={styles.heroDecorB} />
            <Text style={styles.heroEyebrow}>{t("market_orderSummary") || "ORDER SUMMARY"}</Text>
            {currencyTotals.map((row) => (
              <Text key={row.currency} style={styles.heroTotal} testID={`checkout-total-${row.currency}`}>
                {formatCompactAmount(row.total, row.currency)}
              </Text>
            ))}
            <Text style={styles.heroMeta}>
              {checkoutItems.length} item{checkoutItems.length === 1 ? "" : "s"} · pay each with card
            </Text>
          </View>
        ) : null}

        <View style={styles.trustStrip}>
          <Feather name="lock" size={14} color={colors.flexaEmerald} />
          <Text style={styles.trustText}>Secure Stripe payment · encrypted checkout</Text>
          <Feather name="shield" size={14} color={colors.flexaGreen} />
        </View>

        <View style={styles.sectionCard}>
          <View style={styles.sectionHeader}>
            <View style={styles.sectionIcon}>
              <Feather name="credit-card" size={16} color={colors.flexaGreen} />
            </View>
            <Text style={styles.sectionTitle}>How checkout works</Text>
          </View>
          <Text style={styles.bannerText}>{t("market_checkoutSequentialNote")}</Text>

          {checkoutItems.length > 1 ? (
            <View style={styles.multiHint} testID="checkout-multi-item-hint">
              <Feather name="info" size={14} color="#B45309" />
              <Text style={styles.multiHintText}>
                {`${t("market_checkoutMultiItemHint")} (${checkoutItems.length})`}
              </Text>
            </View>
          ) : null}

          {checkoutItems.length === 0 ? (
            <Text style={styles.empty}>{t("market_checkoutEmpty")}</Text>
          ) : (
            checkoutItems.map((item, index) => (
              <View key={item.listingId} style={styles.itemCard}>
                <View style={styles.itemDetails}>
                  <View style={styles.itemIndex}>
                    <Text style={styles.itemIndexText}>{index + 1}</Text>
                  </View>
                  <View style={{ flex: 1, minWidth: 0 }}>
                    <Text style={styles.itemTitle} numberOfLines={2}>
                      {item.title}
                    </Text>
                    <Text style={styles.itemMeta}>
                      {t("market_qty")} {item.quantity}
                      {" · "}
                      {formatCompactAmount(
                        Number(item.price) * item.quantity,
                        item.currency || "USD",
                      )}
                    </Text>
                  </View>
                </View>
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel={t("market_payWithCard") + " · " + item.title}
                  style={styles.payBtn}
                  onPress={() => payItem(item.listingId, item.quantity)}
                  testID={`checkout-pay-${item.listingId}`}
                >
                  <Text style={styles.payBtnText}>{t("market_payWithCard")}</Text>
                </Pressable>
              </View>
            ))
          )}
        </View>
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.light.background },
  heroCard: {
    borderRadius: colors.radius + 4,
    padding: 18,
    marginBottom: 12,
    overflow: "hidden",
    backgroundColor: colors.flexaGreenDeep,
  },
  heroDecorA: {
    position: "absolute",
    width: 110,
    height: 110,
    borderRadius: 55,
    backgroundColor: "rgba(255,255,255,0.08)",
    top: -28,
    right: -12,
  },
  heroDecorB: {
    position: "absolute",
    width: 64,
    height: 64,
    borderRadius: 32,
    backgroundColor: "rgba(255,255,255,0.06)",
    bottom: 10,
    left: 16,
  },
  heroEyebrow: {
    color: "rgba(255,255,255,0.72)",
    fontSize: 11,
    fontWeight: "800",
    letterSpacing: 0.8,
  },
  heroTotal: { color: "#fff", fontSize: 28, fontWeight: "900", marginTop: 6 },
  heroMeta: { color: "rgba(255,255,255,0.82)", fontSize: 13, marginTop: 6, fontWeight: "600" },
  trustStrip: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 8,
    backgroundColor: colors.flexaEmeraldLight,
    borderRadius: colors.radius,
    borderWidth: 1,
    borderColor: "#A7F3D0",
    paddingVertical: 10,
    paddingHorizontal: 12,
    marginBottom: 14,
  },
  trustText: { fontSize: 12, fontWeight: "700", color: colors.flexaEmerald, flex: 1, textAlign: "center" },
  sectionCard: {
    backgroundColor: colors.light.card,
    borderRadius: colors.radius,
    borderWidth: 1,
    borderColor: colors.light.border,
    padding: 14,
  },
  sectionHeader: { flexDirection: "row", alignItems: "center", gap: 10, marginBottom: 10 },
  sectionIcon: {
    width: 34,
    height: 34,
    borderRadius: 10,
    backgroundColor: colors.flexaEmeraldLight,
    alignItems: "center",
    justifyContent: "center",
  },
  sectionTitle: { fontSize: 16, fontWeight: "800", color: colors.light.text },
  bannerText: { fontSize: 13, lineHeight: 19, color: colors.light.mutedForeground, fontWeight: "600" },
  multiHint: {
    flexDirection: "row",
    alignItems: "flex-start",
    gap: 8,
    marginTop: 12,
    backgroundColor: "#FFFBEB",
    borderRadius: 12,
    borderWidth: 1,
    borderColor: "#FDE68A",
    padding: 10,
  },
  multiHintText: { flex: 1, fontSize: 13, lineHeight: 18, color: "#92400E", fontWeight: "600" },
  empty: {
    color: colors.light.mutedForeground,
    fontWeight: "600",
    marginTop: 16,
    textAlign: "center",
    paddingVertical: 12,
  },
  itemDetails: { flexDirection: "row", alignItems: "center", gap: 10 },
  itemCard: {
    gap: 10,
    backgroundColor: colors.light.secondary,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: colors.light.border,
    padding: 12,
    marginTop: 10,
  },
  itemIndex: {
    width: 28,
    height: 28,
    borderRadius: 14,
    backgroundColor: colors.flexaGreen,
    alignItems: "center",
    justifyContent: "center",
  },
  itemIndexText: { color: "#fff", fontWeight: "800", fontSize: 12 },
  itemTitle: { fontSize: 14, fontWeight: "800", color: colors.light.text },
  itemMeta: { fontSize: 12, color: colors.light.mutedForeground, marginTop: 4, fontWeight: "600" },
  payBtn: {
    alignItems: "center",
    justifyContent: "center",
    minHeight: 48,
    backgroundColor: colors.flexaGreen,
    borderRadius: 12,
    paddingHorizontal: 12,
    paddingVertical: 10,
  },
  payBtnText: {
    textAlign: "center", color: colors.light.primaryForeground, fontWeight: "800", fontSize: 15},
});
