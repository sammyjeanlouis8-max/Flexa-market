import React, { useMemo } from "react";
import { ActivityIndicator, Dimensions, Pressable, StyleSheet, Text, View } from "react-native";
import type { WholesaleProduct } from "@/lib/wholesaleApi";
import { wholesaleTheme as T } from "@/lib/wholesaleTheme";
import { WholesaleProductCard } from "./WholesaleProductCard";

const GAP = 6;

export function WholesaleProductList({
  products,
  loading,
  error,
  empty,
  hasMore,
  loadingMore,
  onLoadMore,
}: {
  products: WholesaleProduct[];
  loading?: boolean;
  error?: string | null;
  empty?: string;
  hasMore?: boolean;
  loadingMore?: boolean;
  onLoadMore?: () => void;
}) {
  const cardWidth = useMemo(() => {
    const w = Dimensions.get("window").width;
    const columns = w >= 900 ? 4 : 3;
    return Math.floor((w - 16 - GAP * (columns - 1)) / columns);
  }, []);

  if (loading) return <ActivityIndicator color={T.accent} style={{ marginTop: 16 }} />;
  if (error) return <Text style={styles.error}>{error}</Text>;
  if (products.length === 0) return <Text style={styles.empty}>{empty || "No products found."}</Text>;

  return (
    <View style={styles.wrap}>
      <View style={styles.grid}>
        {products.map((p) => (
          <WholesaleProductCard key={p.id} product={p} width={cardWidth} />
        ))}
      </View>
      {hasMore && onLoadMore ? (
        <Pressable
          testID="wholesale-list-load-more"
          style={styles.moreBtn}
          onPress={onLoadMore}
          disabled={loadingMore}
        >
          {loadingMore ? (
            <ActivityIndicator color={T.forest} />
          ) : (
            <Text style={styles.moreText}>Load more</Text>
          )}
        </Pressable>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { gap: 12 },
  grid: { flexDirection: "row", flexWrap: "wrap", gap: GAP },
  empty: { color: T.muted, fontSize: 14, textAlign: "center", marginTop: 12 },
  error: { color: T.danger, fontWeight: "700", marginTop: 12 },
  moreBtn: {
    alignSelf: "center",
    height: 40,
    paddingHorizontal: 18,
    borderRadius: 10,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: T.line,
    backgroundColor: T.white,
    alignItems: "center",
    justifyContent: "center",
  },
  moreText: { color: T.forest, fontWeight: "800", fontSize: 13 },
});
