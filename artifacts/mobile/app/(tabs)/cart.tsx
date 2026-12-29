/**
 * Native shopping cart — AsyncStorage persistence + country filtering.
 * Checkout continues on /checkout → Stripe card (no Wallet).
 */
import { Feather } from "@expo/vector-icons";
import { Image } from "expo-image";
import { useRouter } from "expo-router";
import React, { useMemo, useState } from "react";
import {
  ActivityIndicator,
  Alert,
  FlatList,
  Pressable,
  StyleSheet,
  Text,
  View,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { AppHeader } from "@/components/shell/AppHeader";
import { useAuth } from "@/context/AuthContext";
import { useCart, type CartItem } from "@/context/CartContext";
import { useLanguage } from "@/context/LanguageContext";
import { useMarketplace } from "@/context/MarketplaceContext";
import {
  cartHasDominicanItems,
  isDominicanListingCountry,
} from "@/lib/checkoutApi";
import { cartTotalsByCurrency, formatCompactAmount } from "@/lib/flexaCurrency";
import { fillI18n } from "@/lib/i18nLabel";
import { useScreenText } from "@/hooks/useScreenText";

const QTY_OPTIONS = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 15, 20, 25, 30];
const FOREST = "#146C43";
const MINT = "#ECFDF5";

function groupBySeller(items: CartItem[]): { sellerId: number; items: CartItem[] }[] {
  const map = new Map<number, CartItem[]>();
  for (const item of items) {
    const g = map.get(item.sellerId) ?? [];
    g.push(item);
    map.set(item.sellerId, g);
  }
  return Array.from(map.entries()).map(([sellerId, group]) => ({ sellerId, items: group }));
}

function formatMoney(amount: number, currency: string | null) {
  if (currency) return formatCompactAmount(amount, currency);
  const symbol = "$";
  return `${symbol}${amount.toLocaleString(undefined, {
    minimumFractionDigits: amount % 1 ? 2 : 0,
    maximumFractionDigits: 2,
  })}`;
}

export default function CartScreen() {
  const tr = useScreenText();
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const { user, token, isLoading: authLoading } = useAuth();
  const { t } = useLanguage();
  const { country } = useMarketplace();
  const {
    items,
    ready,
    removeItem,
    clearCart,
    updateQuantity,
    itemsForCountry,
  } = useCart();

  const visibleItems = useMemo(
    () => itemsForCountry(country),
    [itemsForCountry, country],
  );
  const hiddenCount = items.length - visibleItems.length;

  const [footerHeight, setFooterHeight] = useState(0);
  const [selected, setSelected] = useState<Set<number>>(new Set());
  const [selectionReady, setSelectionReady] = useState(false);
  const [qtyPickerFor, setQtyPickerFor] = useState<number | null>(null);

  // Prune removed lines; select all on first cart load.
  React.useEffect(() => {
    if (!ready) return;
    const ids = new Set(visibleItems.map((i) => i.listingId));
    if (!selectionReady) {
      setSelected(new Set(ids));
      setSelectionReady(true);
      return;
    }
    setSelected((prev) => new Set([...prev].filter((id) => ids.has(id))));
  }, [visibleItems, ready, selectionReady]);

  const selectedItems = useMemo(
    () => visibleItems.filter((i) => selected.has(i.listingId)),
    [visibleItems, selected],
  );
  const currencyTotals = useMemo(
    () => cartTotalsByCurrency(selectedItems),
    [selectedItems],
  );
  const summaryCurrency = useMemo(() => {
    return currencyTotals.length === 1 ? currencyTotals[0].currency : null;
  }, [currencyTotals]);
  const subtotal = useMemo(
    () => (currencyTotals.length === 1 ? currencyTotals[0].total : null),
    [currencyTotals],
  );
  const sellerGroups = useMemo(() => groupBySeller(visibleItems), [visibleItems]);
  const hasDominican = cartHasDominicanItems(selectedItems);

  const toggleSelect = (listingId: number) => {
    setSelected((prev) => {
      const next = new Set(prev);
      if (next.has(listingId)) next.delete(listingId);
      else next.add(listingId);
      return next;
    });
  };

  const onClear = () => {
    Alert.alert(t("cart_clearTitle"), t("cart_clearBody"), [
      { text: t("cart_cancel"), style: "cancel" },
      {
        text: t("cart_clear"),
        style: "destructive",
        onPress: () => {
          clearCart();
          setSelected(new Set());
        },
      },
    ]);
  };

  const onCheckout = () => {
    if (selectedItems.length === 0) {
      Alert.alert(t("cart_selectItems"), t("cart_selectItemsBody"));
      return;
    }
    if (!token || !user) {
      router.push("/auth/login");
      return;
    }
    // Always Stripe card checkout (single or multi-item picker). No Wallet.
    if (selectedItems.length === 1) {
      const selectedItem = selectedItems[0];
      const qty = Number(selectedItem.quantity);
      if (!Number.isSafeInteger(qty) || qty < 1) {
        Alert.alert(t("cart_invalidQty"), t("cart_invalidQtyBody"));
        return;
      }
      router.push({
        pathname: "/stripe-checkout",
        params: {
          listingId: String(selectedItem.listingId),
          quantity: String(qty),
        },
      });
      return;
    }
    const ids = selectedItems.map((i) => i.listingId).join(",");
    router.push({ pathname: "/checkout", params: { ids } });
  };

  const renderItem = ({ item }: { item: CartItem }) => {
    const checked = selected.has(item.listingId);
    const dominican = isDominicanListingCountry(item.country);
    return (
      <View style={[styles.row, dominican && styles.rowWarn]}>
        <Pressable accessibilityLabel={tr("Select")} testID="auto-cart-3d6ee53d"
          onPress={() => toggleSelect(item.listingId)}
          style={styles.check}
          accessibilityRole="checkbox"
          accessibilityState={{ checked }}
        >
          <Feather
            name={checked ? "check-square" : "square"}
            size={22}
            color={checked ? FOREST : "#94A3B8"}
          />
        </Pressable>
        <Pressable accessibilityRole="button" accessibilityLabel={tr("Add photo")} testID="auto-cart-409fc972"
          style={styles.thumbWrap}
          onPress={() => router.push(`/listing/${item.listingId}`)}
        >
          {item.image ? (
            <Image
              source={{ uri: item.image }}
              style={styles.thumb}
              contentFit="cover"
            />
          ) : (
            <View style={[styles.thumb, styles.thumbPlaceholder]}>
              <Feather name="image" size={18} color="#94A3B8" />
            </View>
          )}
        </Pressable>
        <View style={styles.meta}>
          <Pressable testID="auto-cart-233c8f92" onPress={() => router.push(`/listing/${item.listingId}`)}>
            <Text style={styles.title} numberOfLines={2}>
              {item.title}
            </Text>
          </Pressable>
          <Text style={styles.price}>
            {formatMoney(item.price, item.currency)}
          </Text>
          {dominican ? (
            <Text style={styles.warnText}>{t("cart_buyOnListing")}</Text>
          ) : null}
          <View style={styles.qtyRow}>
            <Pressable testID="auto-cart-536bbb8a"
              style={styles.qtyBtn}
              onPress={() => setQtyPickerFor(item.listingId)}
            >
              <Text style={styles.qtyBtnText}>{fillI18n(t("cart_qty"), { count: item.quantity })}</Text>
              <Feather name="chevron-down" size={14} color="#475569" />
            </Pressable>
            <Pressable testID="auto-cart-8c08f06a"
              onPress={() => removeItem(item.listingId)}
              hitSlop={8}
              accessibilityLabel={t("cart_remove")}
            >
              <Feather name="trash-2" size={18} color="#EF4444" />
            </Pressable>
          </View>
        </View>
      </View>
    );
  };

  return (
    <View style={styles.root}>
      <AppHeader title={t("cart_title")} showBrand={false} />
      <View style={styles.topBar}>
        <Text style={styles.topTitle}>{t("cart_yourCart")}</Text>
        {items.length > 0 ? (
          <Pressable testID="auto-cart-ef4095d5" onPress={onClear} hitSlop={8}>
            <Text style={styles.clearText}>{t("cart_clear")}</Text>
          </Pressable>
        ) : (
          <View style={{ width: 48 }} />
        )}
      </View>

      {!ready || authLoading ? (
        <ActivityIndicator color="#F97316" style={{ marginTop: 48 }} />
      ) : visibleItems.length === 0 ? (
        <View style={styles.empty}>
          <View style={styles.emptyIconWrap}>
            <Feather name="shopping-bag" size={32} color={FOREST} />
          </View>
          <Text style={styles.emptyTitle}>{t("cart_emptyTitle")}</Text>
          <Text style={styles.emptySub}>
            {hiddenCount > 0
              ? fillI18n(t("cart_emptyHidden"), { count: hiddenCount, country })
              : t("cart_emptyHint")}
          </Text>
          <Pressable testID="auto-cart-1c2ff2e8" style={styles.primaryBtn} onPress={() => router.replace("/")}>
            <Text style={styles.primaryBtnText}>{t("cart_continueShopping")}</Text>
          </Pressable>
        </View>
      ) : (
        <>
          {hiddenCount > 0 ? (
            <Text style={styles.countryNote}>
              {fillI18n(t("cart_showingHidden"), {
                visible: visibleItems.length,
                country,
                hidden: hiddenCount,
              })}
            </Text>
          ) : null}
          <FlatList
            data={sellerGroups}
            keyExtractor={(g) => String(g.sellerId)}
            contentContainerStyle={{ paddingBottom: footerHeight + 12, paddingHorizontal: 12, paddingTop: 4 }}
            renderItem={({ item: group, index }) => (
              <View style={index > 0 ? styles.sellerBlock : undefined}>
                <View style={styles.sellerHeader}>
                  <Feather name="user" size={12} color={FOREST} />
                  <Text style={styles.sellerHeaderText}>
                    {group.items.length > 1
                      ? fillI18n(t("cart_sellerItems"), { id: group.sellerId, count: group.items.length })
                      : fillI18n(t("cart_seller"), { id: group.sellerId })}
                  </Text>
                </View>
                {group.items.map((line, li) => (
                  <View key={line.listingId} style={li > 0 ? { marginTop: 10 } : undefined}>
                    {renderItem({ item: line })}
                  </View>
                ))}
              </View>
            )}
            ItemSeparatorComponent={() => <View style={{ height: 14 }} />}
            ListFooterComponent={
              <View style={styles.trustRow}>
                <Feather name="shield" size={12} color={FOREST} />
                <Text style={styles.trustText}>{t("cart_secureStripe")}</Text>
                <Feather name="truck" size={12} color="#2563EB" />
                <Text style={styles.trustText}>{t("cart_deliveryPerSeller")}</Text>
              </View>
            }
          />

          <View
            onLayout={({ nativeEvent }) => setFooterHeight(Math.ceil(nativeEvent.layout.height))}
            style={[
              styles.footer,
              { paddingBottom: Math.max(insets.bottom, 12) },
            ]}
          >
            <View style={styles.summaryCard}>
              <View style={styles.footerMeta}>
                <Text style={styles.footerLabel}>
                  {fillI18n(t("cart_selectedSubtotal"), { count: selectedItems.length })}
                </Text>
                {currencyTotals.length > 1 ? (
                  <View style={{ alignItems: "flex-end", gap: 2 }}>
                    {currencyTotals.map((row) => (
                      <Text key={row.currency} style={styles.footerTotal}>
                        {formatCompactAmount(row.total, row.currency)}
                      </Text>
                    ))}
                  </View>
                ) : (
                  <Text style={styles.footerTotal}>
                    {subtotal == null
                      ? "—"
                      : formatMoney(subtotal, summaryCurrency)}
                  </Text>
                )}
              </View>
              {currencyTotals.length > 1 ? (
                <Text style={styles.multiSellerNote}>
                  {t("cart_mixedCurrencies")}
                </Text>
              ) : null}
              {sellerGroups.length > 1 ? (
                <Text style={styles.multiSellerNote}>
                  {fillI18n(t("cart_multiSeller"), { count: sellerGroups.length })}
                </Text>
              ) : null}
            </View>
            {hasDominican ? (
              <Text style={styles.footerWarn}>
                {t("cart_dominicanNote")}
              </Text>
            ) : null}
            <Pressable testID="auto-cart-cc35c590"
              style={[
                styles.checkoutBtn,
                selectedItems.length === 0 && styles.checkoutBtnDisabled,
              ]}
              onPress={onCheckout}
              disabled={selectedItems.length === 0}
            >
              <Text style={styles.checkoutBtnText}>
                {!token ? t("cart_signInCheckout") : t("cart_checkoutCard")}
              </Text>
            </Pressable>
          </View>
        </>
      )}

      {qtyPickerFor != null ? (
        <View style={styles.sheetBackdrop}>
          <Pressable accessibilityRole="button" accessibilityLabel={tr("Close")} testID="auto-cart-9342b66a"
            style={StyleSheet.absoluteFill}
            onPress={() => setQtyPickerFor(null)}
          />
          <View style={[styles.sheet, { paddingBottom: insets.bottom + 16 }]}>
            <Text style={styles.sheetTitle}>{t("cart_quantity")}</Text>
            <View style={styles.qtyGrid}>
              {QTY_OPTIONS.map((q) => (
                <Pressable testID="auto-cart-bed64e69"
                  key={q}
                  style={styles.qtyChip}
                  onPress={() => {
                    updateQuantity(qtyPickerFor, q);
                    setQtyPickerFor(null);
                  }}
                >
                  <Text style={styles.qtyChipText}>{q}</Text>
                </Pressable>
              ))}
            </View>
          </View>
        </View>
      ) : null}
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
    paddingVertical: 8,
  },
  iconBtn: {
    width: 40,
    height: 40,
    borderRadius: 20,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: "#FFFFFF",
    borderWidth: 1,
    borderColor: "#E2E8F0",
  },
  topTitle: { fontSize: 17, fontWeight: "800", color: "#0F172A" },
  clearText: { color: "#EF4444", fontWeight: "700", fontSize: 14, minWidth: 48, textAlign: "right" },
  countryNote: {
    marginHorizontal: 16,
    marginBottom: 8,
    color: "#64748B",
    fontSize: 12,
  },
  empty: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    padding: 32,
    gap: 10,
  },
  emptyIconWrap: {
    width: 72,
    height: 72,
    borderRadius: 16,
    backgroundColor: MINT,
    borderWidth: 1,
    borderColor: "#A7F3D0",
    alignItems: "center",
    justifyContent: "center",
    marginBottom: 4,
  },
  emptyTitle: { fontSize: 18, fontWeight: "800", color: "#0F172A" },
  emptySub: { fontSize: 14, color: "#64748B", textAlign: "center", lineHeight: 20 },
  sellerBlock: { marginTop: 4 },
  sellerHeader: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    backgroundColor: MINT,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: "#A7F3D0",
    paddingHorizontal: 12,
    paddingVertical: 8,
    marginBottom: 8,
  },
  sellerHeaderText: { fontSize: 11, fontWeight: "800", color: "#065F46" },
  trustRow: {
    flexDirection: "row",
    flexWrap: "wrap",
    alignItems: "center",
    justifyContent: "center",
    gap: 6,
    marginTop: 16,
    paddingHorizontal: 8,
  },
  trustText: { fontSize: 10, fontWeight: "700", color: "#64748B", marginRight: 8 },
  primaryBtn: {
    marginTop: 12,
    backgroundColor: FOREST,
    borderRadius: 16,
    paddingHorizontal: 20,
    paddingVertical: 12,
  },
  primaryBtnText: { color: "#fff", fontWeight: "800" },
  row: {
    flexDirection: "row",
    gap: 10,
    backgroundColor: "#FFFFFF",
    borderRadius: 16,
    padding: 12,
    borderWidth: 1,
    borderColor: "#E2E8F0",
  },
  rowWarn: { borderColor: "#FDBA74", backgroundColor: "#FFF7ED" },
  check: { paddingTop: 8 },
  thumbWrap: { borderRadius: 12, overflow: "hidden" },
  thumb: { width: 72, height: 72, borderRadius: 12, backgroundColor: "#E2E8F0" },
  thumbPlaceholder: { alignItems: "center", justifyContent: "center" },
  meta: { flex: 1, gap: 4 },
  title: { fontSize: 14, fontWeight: "700", color: "#0F172A" },
  price: { fontSize: 15, fontWeight: "800", color: "#0F172A" },
  warnText: { fontSize: 11, fontWeight: "700", color: "#C2410C" },
  qtyRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    marginTop: 4,
  },
  qtyBtn: {
    justifyContent: "center",
    minHeight: 48,
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
    backgroundColor: "#F1F5F9",
    borderRadius: 8,
    paddingHorizontal: 10,
    paddingVertical: 6,
  },
  qtyBtnText: { fontSize: 13, fontWeight: "700", color: "#334155" },
  footer: {
    position: "absolute",
    left: 0,
    right: 0,
    bottom: 0,
    backgroundColor: "#FFFFFF",
    borderTopWidth: 1,
    borderTopColor: "#D1FAE5",
    paddingHorizontal: 16,
    paddingTop: 12,
    gap: 8,
    shadowColor: "#000",
    shadowOpacity: 0.06,
    shadowRadius: 12,
    shadowOffset: { width: 0, height: -4 },
    elevation: 8,
  },
  summaryCard: {
    backgroundColor: MINT,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: "#A7F3D0",
    paddingHorizontal: 12,
    paddingVertical: 10,
    gap: 4,
  },
  multiSellerNote: { fontSize: 11, fontWeight: "600", color: "#047857" },
  footerMeta: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
  },
  footerLabel: { color: "#64748B", fontSize: 13, fontWeight: "600" },
  footerTotal: { fontSize: 20, fontWeight: "900", color: "#0F172A" },
  footerWarn: { color: "#C2410C", fontSize: 12, fontWeight: "600" },
  checkoutBtn: {
    height: 50,
    borderRadius: 16,
    backgroundColor: FOREST,
    alignItems: "center",
    justifyContent: "center",
  },
  checkoutBtnDisabled: { backgroundColor: "#E2E8F0" },
  checkoutBtnText: { color: "#FFFFFF", fontWeight: "800", fontSize: 15 },
  sheetBackdrop: {
    ...StyleSheet.absoluteFillObject,
    backgroundColor: "rgba(15,23,42,0.45)",
    justifyContent: "flex-end",
  },
  sheet: {
    backgroundColor: "#FFFFFF",
    borderTopLeftRadius: 20,
    borderTopRightRadius: 20,
    padding: 16,
  },
  sheetTitle: {
    fontSize: 16,
    fontWeight: "800",
    color: "#0F172A",
    marginBottom: 12,
  },
  qtyGrid: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  qtyChip: {
    width: 48,
    height: 48,
    borderRadius: 10,
    backgroundColor: "#F1F5F9",
    alignItems: "center",
    justifyContent: "center",
  },
  qtyChipText: { fontWeight: "800", color: "#0F172A" },
});
