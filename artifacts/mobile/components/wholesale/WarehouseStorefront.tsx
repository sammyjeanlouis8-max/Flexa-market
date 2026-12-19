import { wholesaleStoreColumns, wholesaleStoreCardWidth, wholesaleStockState } from "@/lib/wholesaleHomeLayout";
import React, { useMemo, useState } from "react";
import { Image } from "expo-image";
import {
  ActivityIndicator,
  FlatList,
  Linking,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  useWindowDimensions,
  View,
} from "react-native";
import { CATALOG_LIST_VIRTUALIZATION } from "@/lib/listVirtualization";

type StorefrontWarehouse = {
  name: string;
  logoUrl?: string | null;
  coverImageUrl?: string | null;
  /** May be null when public privacy redacts the street. */
  address: string | null;
  city: string;
  country: string;
  email?: string | null;
  phone?: string | null;
  description?: string | null;
  verificationStatus: string;
};

type StorefrontProduct = {
  id: number;
  title: string;
  imageUrl: string;
  formattedPrice: string;
  minimumOrder: number;
  category?: string | null;
  stockQuantity?: number | null;
};

type StorefrontProps = {
  warehouse: StorefrontWarehouse;
  products: StorefrontProduct[];
  orange: string;
  t: (key: string) => string;
  onProduct: (id: number) => void;
  onMessage: () => void;
  onStore?: () => void;
  loading?: boolean;
  loadingMore?: boolean;
  hasMore?: boolean;
  onLoadMore?: () => void;
  error?: string | null;
};

export function WarehouseStorefront({
  warehouse,
  products,
  orange,
  t,
  onProduct,
  onMessage,
  onStore,
  loading,
  loadingMore,
  hasMore,
  onLoadMore,
  error,
}: StorefrontProps) {
  const { width, fontScale } = useWindowDimensions();
  const [measuredWidth, setMeasuredWidth] = useState(0);
  const available = Math.max(1, (measuredWidth || width) - 24);
  const columns = wholesaleStoreColumns(available, products.length, fontScale);
  const [q, setQ] = useState("");
  const [category, setCategory] = useState<string>("all");

  const categories = useMemo(() => {
    const set = new Set<string>();
    for (const p of products) {
      if (p.category) set.add(p.category);
    }
    return ["all", ...Array.from(set)];
  }, [products]);

  const filtered = useMemo(() => {
    const needle = q.trim().toLowerCase();
    return products.filter((p) => {
      if (category !== "all" && p.category !== category) return false;
      if (!needle) return true;
      return p.title.toLowerCase().includes(needle);
    });
  }, [products, q, category]);

  const cardWidth = wholesaleStoreCardWidth(available, columns);

  return (
    <FlatList
          {...CATALOG_LIST_VIRTUALIZATION}
      onLayout={e => setMeasuredWidth(Math.floor(e.nativeEvent.layout.width))}
      style={styles.screen}
      data={filtered}
      key={`cols-${columns}`}
      numColumns={columns}
      keyExtractor={(item) => String(item.id)}
      columnWrapperStyle={columns > 1 ? styles.productRow : undefined}
      contentContainerStyle={styles.content}
      onEndReached={() => {
        if (hasMore && onLoadMore && !loadingMore) onLoadMore();
      }}
      onEndReachedThreshold={0.4}
      ListHeaderComponent={
        <View>
          <View style={styles.card}>
            {warehouse.coverImageUrl ? (
              <Image recyclingKey={warehouse.coverImageUrl || "cover"} source={{ uri: warehouse.coverImageUrl }} style={styles.cover} contentFit="cover" cachePolicy="memory-disk" />
            ) : (
              <View style={[styles.cover, styles.coverEmpty]} />
            )}
            {warehouse.logoUrl ? (
              <Image recyclingKey={warehouse.logoUrl || "logo"} source={{ uri: warehouse.logoUrl }} style={styles.logo} contentFit="cover" cachePolicy="memory-disk" />
            ) : (
              <View style={[styles.logo, styles.logoEmpty]} />
            )}
            <Text style={styles.name}>{warehouse.name}</Text>
            {warehouse.verificationStatus === "verified" ? (
              <Text style={styles.verified}>{t("wholesale_verified") || "Verified"}</Text>
            ) : null}
            <Text style={styles.meta}>
              {[warehouse.address, warehouse.city, warehouse.country]
                .filter(Boolean)
                .join(", ")}
            </Text>
            {warehouse.description ? (
              <Text style={styles.description}>{warehouse.description}</Text>
            ) : null}
            {warehouse.phone ? (
              <Pressable
                onPress={() => void Linking.openURL(`tel:${warehouse.phone}`)}
                style={styles.touchTarget}
                testID="wholesale-storefront-call"
              >
                <Text style={styles.contact}>{warehouse.phone}</Text>
              </Pressable>
            ) : null}
            {warehouse.email ? (
              <Pressable
                onPress={() => void Linking.openURL(`mailto:${warehouse.email}`)}
                style={styles.touchTarget}
                testID="wholesale-storefront-email"
              >
                <Text style={styles.contact}>{warehouse.email}</Text>
              </Pressable>
            ) : null}
            {onStore && (
              <Pressable accessibilityRole="link" onPress={onStore} style={styles.touchTarget}>
                <Text style={styles.contact}>{t("wholesale_store")} →</Text>
              </Pressable>
            )}
            <Pressable onPress={onMessage} style={styles.touchTarget} testID="wholesale-storefront-message">
              <View style={[styles.button, { backgroundColor: orange }]}>
                <Text style={styles.buttonText}>{t("common_message") || t("wholesale_contactSupplier") || "Message"}</Text>
              </View>
            </Pressable>
          </View>

          <View style={styles.tools}>
            <TextInput
              value={q}
              onChangeText={setQ}
              placeholder={t("wholesale_searchPlaceholder") || "Search products…"}
              placeholderTextColor="#888888"
              style={styles.search}
              testID="wholesale-storefront-search"
            />
            <View style={styles.chips}>
              {categories.map((c) => (
                <Pressable
                  key={c}
                  onPress={() => setCategory(c)}
                  style={[styles.chip, category === c && { backgroundColor: orange }]}
                >
                  <Text style={[styles.chipText, category === c && styles.chipTextOn]}>
                    {c === "all" ? t("wholesale_catAll") || "All" : c}
                  </Text>
                </Pressable>
              ))}
            </View>
            <Text style={styles.sectionTitle}>
              {t("wholesale_products") || "Products"} ({filtered.length})
            </Text>
          </View>

          {loading ? <ActivityIndicator color={orange} style={{ marginVertical: 16 }} /> : null}
          {error ? <Text style={styles.error}>{error}</Text> : null}
          {!loading && !error && filtered.length === 0 ? (
            <Text style={styles.empty}>{t("wholesale_emptyTitle") || "No products"}</Text>
          ) : null}
        </View>
      }
      renderItem={({ item }) => {
        const stock = wholesaleStockState(item.stockQuantity, item.minimumOrder);
        return (
        <Pressable
          onPress={() => onProduct(item.id)}
          accessibilityRole="button"
          style={[styles.productCard, { width: cardWidth }, (columns === 1 || filtered.length === 1) && { marginHorizontal: "auto" }]}
          testID={`wholesale-storefront-product-${item.id}`}
        >
          <Image
            recyclingKey={`ws-sf-${item.id}`}
            source={{ uri: item.imageUrl || "https://via.placeholder.com/300?text=Flexa" }}
            style={styles.productImage}
            contentFit="contain"
            cachePolicy="memory-disk"
          />
          <View style={styles.productBody}>
            <Text numberOfLines={2} style={styles.productTitle}>
              {item.title}
            </Text>
            <Text style={[styles.price, { color: "#005C40" }]}>{item.formattedPrice}</Text>
            <Text style={styles.minOrder}>
              {t("wholesale_minimumOrder") || t("wholesale_minOrder") || "Min. order"}: {item.minimumOrder}
            </Text>
            {stock && <Text style={[styles.stock, { color: stock.color }]}>{t(stock.key)}</Text>}
          </View>
        </Pressable>
        );
      }}
      ListFooterComponent={
        loadingMore ? <ActivityIndicator color={orange} style={{ marginVertical: 12 }} /> : null
      }
    />
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: "#F5F5F5" },
  content: { paddingBottom: 40 },
  card: {
    backgroundColor: "#FFFFFF",
    borderRadius: 12,
    padding: 12,
    margin: 12,
    marginBottom: 8,
  },
  cover: { width: "100%", height: 145, borderRadius: 12 },
  coverEmpty: { backgroundColor: "#EEEEEE" },
  logo: {
    width: 76,
    height: 76,
    borderRadius: 38,
    borderWidth: 3,
    borderColor: "#FFFFFF",
    marginTop: -28,
    marginLeft: 8,
    marginBottom: 8,
  },
  logoEmpty: { backgroundColor: "#EEEEEE" },
  name: { fontSize: 19, fontWeight: "700", color: "#222222" },
  verified: { color: "#15803D", fontWeight: "700", marginTop: 4, fontSize: 12 },
  meta: { fontSize: 12, color: "#666666", marginTop: 6 },
  description: { fontSize: 13, color: "#333333", marginTop: 8, lineHeight: 18 },
  contact: { fontSize: 13, color: "#333333", fontWeight: "600" },
  touchTarget: { minHeight: 48, justifyContent: "center" },
  button: {
    height: 38,
    borderRadius: 10,
    paddingHorizontal: 14,
    alignItems: "center",
    justifyContent: "center",
    marginTop: 4,
  },
  buttonText: { color: "#FFFFFF", fontSize: 13, fontWeight: "600" },
  tools: { paddingHorizontal: 12, marginBottom: 8 },
  search: {
    minHeight: 44,
    borderWidth: 1,
    borderColor: "#DDDDDD",
    borderRadius: 10,
    paddingHorizontal: 12,
    backgroundColor: "#FFFFFF",
    fontSize: 14,
    marginBottom: 8,
  },
  chips: { flexDirection: "row", flexWrap: "wrap", gap: 8, marginBottom: 10 },
  chip: {
    paddingHorizontal: 10,
    paddingVertical: 7,
    borderRadius: 999,
    backgroundColor: "#EEEEEE",
    minHeight: 44,
    justifyContent: "center",
  },
  chipText: { fontSize: 12, fontWeight: "700", color: "#333333" },
  chipTextOn: { color: "#FFFFFF" },
  sectionTitle: { fontSize: 16, fontWeight: "700", marginBottom: 10, color: "#222222" },
  productRow: { paddingHorizontal: 12, columnGap: 12, justifyContent: "flex-start" },
  productCard: {
    backgroundColor: "#FFFFFF",
    borderRadius: 12,
    overflow: "hidden",
    marginBottom: 10,
  },
  productImage: { width: "100%", aspectRatio: 1, backgroundColor: "#EEEEEE" },
  productBody: { padding: 10 },
  productTitle: { fontSize: 14, color: "#222222", fontWeight: "600" },
  price: { fontWeight: "800", fontSize: 17, marginTop: 3 },
  minOrder: { fontSize: 12, color: "#666666", marginTop: 2 },
  stock: { fontSize: 13, marginTop: 2, fontWeight: "600" },
  error: { color: "#B91C1C", paddingHorizontal: 12, marginBottom: 8 },
  empty: { color: "#666666", paddingHorizontal: 12, marginBottom: 12 },
});
