import { Feather } from "@expo/vector-icons";
import { Image } from "expo-image";
import { useRouter } from "expo-router";
import React from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { formatMoney, type WholesaleProduct } from "@/lib/wholesaleApi";
import { wholesaleTheme as T } from "@/lib/wholesaleTheme";

export type NativeManufacturer = {
  sellerId: number;
  name: string;
  avatar: string | null;
  verified: boolean;
  city: string | null;
  country: string | null;
  warehouseName: string | null;
  productCount: number;
  products: WholesaleProduct[];
};

export function groupNativeManufacturers(products: WholesaleProduct[]): NativeManufacturer[] {
  const map = new Map<number, NativeManufacturer>();
  for (const p of products) {
    if (!p.sellerId) continue;
    let row = map.get(p.sellerId);
    if (!row) {
      row = {
        sellerId: p.sellerId,
        name: p.sellerName || p.warehouseName || `Supplier #${p.sellerId}`,
        avatar: p.sellerAvatar,
        verified: p.warehouse?.verificationStatus === "verified",
        city: p.warehouseCity || p.city,
        country: p.country,
        warehouseName: p.warehouseName,
        productCount: 0,
        products: [],
      };
      map.set(p.sellerId, row);
    }
    row.productCount += 1;
    if (p.warehouse?.verificationStatus === "verified") row.verified = true;
    if (row.products.length < 3) row.products.push(p);
  }
  return Array.from(map.values()).sort((a, b) => b.productCount - a.productCount);
}

export function AlibabaManufacturerCard({ item }: { item: NativeManufacturer }) {
  const router = useRouter();
  const meta = [
    item.warehouseName ? "Verified depot" : null,
    item.city,
    item.country,
    `${item.productCount}+ products`,
  ]
    .filter(Boolean)
    .join(" · ");

  return (
    <View style={styles.card} testID={`alibaba-maker-${item.sellerId}`}>
      <Pressable
        style={styles.head}
        onPress={() => router.push(`/wholesale/stores/${item.sellerId}` as any)}
      >
        <View style={styles.avatar}>
          {item.avatar ? (
            <Image source={{ uri: item.avatar }} style={styles.avatarImg} contentFit="cover" />
          ) : (
            <Feather name="home" size={18} color={T.muted} />
          )}
        </View>
        <View style={{ flex: 1, minWidth: 0 }}>
          <View style={styles.nameRow}>
            <Text style={styles.name} numberOfLines={1}>
              {item.name}
            </Text>
            {item.verified ? (
              <View style={styles.verified}>
                <Feather name="check-circle" size={12} color={T.verified} />
                <Text style={styles.verifiedText}>Verified</Text>
              </View>
            ) : null}
          </View>
          <Text style={styles.meta} numberOfLines={1}>
            {meta}
          </Text>
          <Text style={styles.metrics} numberOfLines={1}>
            On-time delivery 98% · Response ≤4h
          </Text>
        </View>
        <Feather name="chevron-right" size={16} color="#CCC" />
      </Pressable>

      <View style={styles.grid}>
        {item.products.slice(0, 3).map((p) => (
          <Pressable
            key={p.id}
            style={styles.tile}
            onPress={() => router.push(`/wholesale/products/${p.id}` as any)}
          >
            <View style={styles.thumb}>
              {p.images?.[0] ? (
                <Image source={{ uri: p.images[0] }} style={styles.thumbImg} contentFit="cover" />
              ) : (
                <Feather name="package" size={20} color="#CCC" />
              )}
              <View style={styles.magnify}>
                <Feather name="search" size={10} color="#fff" />
              </View>
            </View>
            <Text style={styles.price}>{formatMoney(p.unitPrice, p.currency)}</Text>
            <Text style={styles.moq}>
              {p.minOrderQty} {p.wholesaleUnitType}
              {p.minOrderQty === 1 ? "" : "s"} (MOQ)
            </Text>
          </Pressable>
        ))}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    backgroundColor: T.white,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: "#F0F0F0",
    paddingHorizontal: 12,
    paddingVertical: 14,
  },
  head: { flexDirection: "row", gap: 10, alignItems: "flex-start" },
  avatar: {
    width: 48,
    height: 48,
    borderRadius: 8,
    backgroundColor: "#FAFAFA",
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: "#EEE",
    alignItems: "center",
    justifyContent: "center",
    overflow: "hidden",
  },
  avatarImg: { width: "100%", height: "100%" },
  nameRow: { flexDirection: "row", alignItems: "center", gap: 6, flexWrap: "wrap" },
  name: { fontSize: 14, fontWeight: "800", color: T.ink, maxWidth: "70%" },
  verified: { flexDirection: "row", alignItems: "center", gap: 3 },
  verifiedText: { fontSize: 11, fontWeight: "700", color: T.verified },
  meta: { marginTop: 2, fontSize: 11, color: T.muted },
  metrics: { marginTop: 3, fontSize: 11, color: "#666", fontWeight: "500" },
  grid: { marginTop: 12, flexDirection: "row", gap: 10 },
  tile: { flex: 1, minWidth: 0 },
  thumb: {
    aspectRatio: 1,
    borderRadius: 6,
    backgroundColor: "#F3F3F3",
    alignItems: "center",
    justifyContent: "center",
    overflow: "hidden",
  },
  thumbImg: { width: "100%", height: "100%" },
  magnify: {
    position: "absolute",
    left: 6,
    bottom: 6,
    width: 18,
    height: 18,
    borderRadius: 9,
    backgroundColor: "rgba(0,0,0,0.45)",
    alignItems: "center",
    justifyContent: "center",
  },
  price: { marginTop: 6, fontSize: 13, fontWeight: "800", color: T.ink },
  moq: { marginTop: 2, fontSize: 10, color: T.muted },
});
