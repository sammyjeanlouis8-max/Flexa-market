import { useAuth } from "@/context/AuthContext";
import { Feather } from "@expo/vector-icons";
import { LinearGradient } from "expo-linear-gradient";
import { useFocusEffect, useRouter } from "expo-router";
import React, { useCallback, useMemo, useState } from "react";
import { Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import { RestaurantShell } from "@/components/restaurant/RestaurantShell";
import { useLanguage } from "@/context/LanguageContext";
import { formatMoney } from "@/lib/restaurantApi";
import {
  cartTotals,
  clearRestaurantCart,
  getRestaurantCart,
  upsertCartLine,
  type RestaurantCartState,
} from "@/lib/restaurantCart";
import { restaurantTheme as T } from "@/lib/restaurantTheme";

const FOREST = "#146C43";
const FOREST_DARK = "#0F5434";
const MINT = "#ECFDF5";
const ORANGE = "#F97316";

export default function RestaurantCartScreen() {
  const { user } = useAuth();
  return <AccountView key={user?.id ?? "guest"} />;
}

function AccountView() {
  const { t } = useLanguage();
  const router = useRouter();
  const [cart, setCart] = useState<RestaurantCartState | null>(null);
  const [cartLoading, setCartLoading] = useState(true);

  const reload = useCallback(async () => {
    setCartLoading(true);
    try {
      setCart(await getRestaurantCart());
    } finally {
      setCartLoading(false);
    }
  }, []);

  useFocusEffect(
    useCallback(() => {
      void reload();
    }, [reload]),
  );

  const totals = cartTotals(cart);
  const lineCount = useMemo(
    () => cart?.lines.filter((l) => l.mode === "order").reduce((n, l) => n + l.quantity, 0) ?? 0,
    [cart],
  );

  async function changeQty(lineIndex: number, delta: number) {
    if (!cart) return;
    const line = cart.lines[lineIndex];
    if (!line) return;
    const nextQty = Math.max(0, Math.floor(line.quantity + delta));
    const next = await upsertCartLine(
      { id: cart.restaurantId, name: cart.restaurantName },
      { ...line, quantity: nextQty },
    );
    setCart(next.lines.length ? next : null);
  }

  return (
    <RestaurantShell title={t("restaurant_cart") || "Cart"} subtitle={cart?.restaurantName} scroll={false}>
      <ScrollView contentContainerStyle={styles.scrollContent}>
        <LinearGradient
          colors={[FOREST, FOREST_DARK]}
          start={{ x: 0, y: 0 }}
          end={{ x: 1, y: 1 }}
          style={styles.hero}
        >
          <Text style={styles.heroEyebrow}>{t("restaurant_cart") || "Cart"}</Text>
          <Text style={styles.heroTitle}>{cart?.restaurantName || t("restaurant_cart")}</Text>
          {cart && cart.lines.length > 0 ? (
            <View style={styles.heroMeta}>
              <View style={styles.heroPill}>
                <Feather name="shopping-bag" size={13} color={FOREST_DARK} />
                <Text style={styles.heroPillText}>
                  {lineCount} {t("restaurant_items") || "items"}
                </Text>
              </View>
              <View style={styles.heroPill}>
                <Feather name="dollar-sign" size={13} color={FOREST_DARK} />
                <Text style={styles.heroPillText}>{formatMoney(totals.subtotal, totals.currency)}</Text>
              </View>
            </View>
          ) : null}
        </LinearGradient>

        {cartLoading ? (
          <View style={styles.emptyCard} testID="restaurant-cart-loading">
            <Text style={styles.emptyTitle}>{t("common_loading") || "Loading…"}</Text>
          </View>
        ) : !cart || cart.lines.length === 0 ? (
          <View style={styles.emptyCard} testID="restaurant-cart-empty">
            <View style={styles.emptyIconTile}>
              <Feather name="shopping-cart" size={24} color={FOREST_DARK} />
            </View>
            <Text style={styles.emptyTitle}>{t("restaurant_cartEmpty") || "Your restaurant cart is empty"}</Text>
            <Pressable testID="auto-cart-528532c3" style={styles.secondaryBtn} onPress={() => router.push("/restaurant/discover" as any)}>
              <Feather name="compass" size={14} color={FOREST} />
              <Text style={styles.secondaryBtnText}>{t("restaurant_discoverTitle")}</Text>
            </Pressable>
          </View>
        ) : (
          <>
            {cart.lines.map((line, idx) => (
              <View key={`${line.dailyMenuItemId}-${idx}`} style={styles.card}>
                <View style={styles.cardTop}>
                  <View style={styles.iconTile}>
                    <Feather name="coffee" size={16} color={FOREST} />
                  </View>
                  <View style={{ flex: 1, minWidth: 0 }}>
                    <Text style={styles.title}>
                      {line.name}
                      {line.optionLabels?.length ? ` (${line.optionLabels.join(", ")})` : ""}
                    </Text>
                    {line.notes?.trim() ? <Text style={styles.linePrice}>{line.notes}</Text> : null}
                    <Text style={styles.linePrice}>
                      {formatMoney(line.price, line.currency)} × {line.quantity}
                    </Text>
                  </View>
                </View>
                <View style={styles.row}>
                  <Pressable testID="auto-cart-9405735d" accessibilityRole="button" accessibilityLabel={t("uiMinus")} style={styles.qty} onPress={() => void changeQty(idx, -1)}>
                    <Feather name="minus" size={16} color={FOREST} />
                  </Pressable>
                  <Text style={styles.qtyVal}>{line.quantity}</Text>
                  <Pressable testID="auto-cart-e5ad6353" accessibilityRole="button" accessibilityLabel={t("uiPlus")} style={styles.qty} onPress={() => void changeQty(idx, 1)}>
                    <Feather name="plus" size={16} color={FOREST} />
                  </Pressable>
                </View>
              </View>
            ))}

            <View style={styles.summaryCard}>
              <Text style={styles.summaryLabel}>{t("restaurant_subtotal") || "Subtotal"}</Text>
              <Text style={styles.total}>{formatMoney(totals.subtotal, totals.currency)}</Text>
            </View>

            <Pressable testID="auto-cart-c92ffb21" onPress={() => router.push("/restaurant/checkout" as any)}>
              <LinearGradient
                colors={[ORANGE, "#EA580C"]}
                start={{ x: 0, y: 0 }}
                end={{ x: 1, y: 0 }}
                style={styles.checkoutBtn}
              >
                <Feather name="credit-card" size={18} color={T.white} />
                <Text style={styles.checkoutText}>{t("restaurant_checkout") || "Checkout"}</Text>
              </LinearGradient>
            </Pressable>

            <Pressable testID="auto-cart-fbee3d96"
              onPress={() => {
                void clearRestaurantCart().then(() => setCart(null));
              }}
              style={styles.clearRow}
            >
              <Feather name="trash-2" size={14} color={T.muted} />
              <Text style={styles.clearText}>{t("restaurant_clearCart") || "Clear"}</Text>
            </Pressable>
          </>
        )}
      </ScrollView>
    </RestaurantShell>
  );
}

const styles = StyleSheet.create({
  scrollContent: { paddingBottom: 28 },
  hero: {
    marginBottom: 12,
    paddingHorizontal: 16,
    paddingVertical: 18,
    borderRadius: 16,
  },
  heroEyebrow: {
    fontSize: 11,
    fontWeight: "800",
    color: "rgba(255,255,255,0.75)",
    letterSpacing: 0.8,
    textTransform: "uppercase",
    marginBottom: 6,
  },
  heroTitle: { fontSize: 20, fontWeight: "800", color: "#FFFFFF" },
  heroMeta: { flexDirection: "row", flexWrap: "wrap", gap: 8, marginTop: 12 },
  heroPill: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    backgroundColor: MINT,
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 999,
  },
  heroPillText: { fontSize: 12, fontWeight: "800", color: FOREST_DARK },
  emptyCard: {
    gap: 12,
    backgroundColor: T.white,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: "#E2E8F0",
    padding: 20,
    alignItems: "center",
  },
  emptyIconTile: {
    width: 52,
    height: 52,
    borderRadius: 14,
    backgroundColor: MINT,
    alignItems: "center",
    justifyContent: "center",
    borderWidth: 1,
    borderColor: "#A7F3D0",
  },
  emptyTitle: { color: T.ink, fontWeight: "900", fontSize: 15, textAlign: "center" },
  secondaryBtn: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: FOREST,
    paddingHorizontal: 16,
    paddingVertical: 12,
    backgroundColor: T.white,
    marginTop: 4,
  },
  secondaryBtnText: { color: FOREST, fontWeight: "800", fontSize: 13 },
  card: {
    backgroundColor: T.white,
    borderRadius: 16,
    padding: 14,
    marginBottom: 8,
    borderWidth: 1,
    borderColor: "#E2E8F0",
    shadowColor: "#0F172A",
    shadowOpacity: 0.04,
    shadowRadius: 8,
    shadowOffset: { width: 0, height: 2 },
    elevation: 1,
  },
  cardTop: { flexDirection: "row", gap: 12, alignItems: "flex-start" },
  iconTile: {
    width: 40,
    height: 40,
    borderRadius: 12,
    backgroundColor: MINT,
    alignItems: "center",
    justifyContent: "center",
    borderWidth: 1,
    borderColor: "#A7F3D0",
  },
  title: { fontWeight: "800", color: T.ink, fontSize: 15 },
  linePrice: { color: T.muted, fontSize: 13, marginTop: 4 },
  row: { flexDirection: "row", alignItems: "center", gap: 12, marginTop: 12 },
  qty: {
    width: 48,
    height: 48,
    borderRadius: 12,
    backgroundColor: MINT,
    borderWidth: 1,
    borderColor: "#A7F3D0",
    alignItems: "center",
    justifyContent: "center",
  },
  qtyVal: { fontWeight: "800", color: T.ink, minWidth: 24, textAlign: "center", fontSize: 16 },
  summaryCard: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    backgroundColor: MINT,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: "#A7F3D0",
    padding: 16,
    marginVertical: 12,
  },
  summaryLabel: { fontWeight: "700", color: FOREST_DARK, fontSize: 14 },
  total: { fontWeight: "900", color: FOREST_DARK, fontSize: 18 },
  checkoutBtn: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 8,
    borderRadius: 16,
    paddingVertical: 16,
  },
  checkoutText: { color: T.white, fontWeight: "900", fontSize: 16 },
  clearRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 6,
    marginTop: 16,
    paddingVertical: 8,
  },
  clearText: { color: T.muted, fontWeight: "700" },
});