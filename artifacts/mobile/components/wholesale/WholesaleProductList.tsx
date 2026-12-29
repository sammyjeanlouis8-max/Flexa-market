import React, { useMemo, useState } from "react";
import {
  ActivityIndicator,
  Pressable,
  StyleSheet,
  Text,
  View,
  useWindowDimensions,
} from "react-native";
import type { WholesaleProduct } from "@/lib/wholesaleApi";
import {
  wholesaleStoreCardWidth,
  wholesaleStoreColumns,
} from "@/lib/wholesaleHomeLayout";
import { wholesaleTheme as T, WHOLESALE_COLORS } from "@/lib/wholesaleTheme";
import { useLanguage } from "@/context/LanguageContext";
import { WholesaleProductCard } from "./WholesaleProductCard";
import { useScreenText } from "@/hooks/useScreenText";

const GAP = 12;
const H_PAD = 16;

export function WholesaleProductList({
  products,
  loading,
  error,
  empty,
  hasMore,
  loadingMore,
  onLoadMore,
  layout = "home",
  isStoreOwner = false,
}: {
  products: WholesaleProduct[];
  loading?: boolean;
  error?: string | null;
  empty?: string;
  hasMore?: boolean;
  loadingMore?: boolean;
  onLoadMore?: () => void;
  layout?: "home" | "store";
  isStoreOwner?: boolean;
}) {
  const tr = useScreenText();
  const { t } = useLanguage();
  const { width, fontScale } = useWindowDimensions();
  const [containerWidth, setContainerWidth] = useState(0);

  const { columns, cardWidth } = useMemo(() => {
    const available =
      containerWidth > 0
        ? containerWidth
        : Math.max(1, width - H_PAD * 2);
    if (layout === "store") {
      const cols = wholesaleStoreColumns(available, products.length || 1, fontScale);
      return {
        columns: cols,
        cardWidth: wholesaleStoreCardWidth(available, cols, GAP),
      };
    }
    const cols = available >= 900 ? 4 : available >= 600 ? 3 : 2;
    return {
      columns: cols,
      cardWidth: wholesaleStoreCardWidth(available, cols, GAP),
    };
  }, [containerWidth, products.length, layout, fontScale, width]);

  if (loading) return <ActivityIndicator color={T.accent} style={{ marginTop: 16 }} />;
  if (error) return <Text style={styles.error}>{error}</Text>;
  if (products.length === 0) {
    return <Text style={styles.empty}>{empty || tr("No products found.")}</Text>;
  }

  return (
    <View
      style={[styles.wrap, layout === "store" && styles.storeWrap]}
      onLayout={(e) => {
        const w = Math.floor(e.nativeEvent.layout.width);
        if (w > 0 && w !== containerWidth) setContainerWidth(w);
      }}
      testID="wholesale-product-list"
    >
      <View style={[styles.grid, { gap: GAP }, layout === "store" && products.length === 1 && { justifyContent: "center" }]} testID={`wholesale-grid-cols-${columns}`}>
        {products.map((p) => (
          <WholesaleProductCard
            key={p.id}
            product={p}
            favoritedInitially={p.favorited}
            width={cardWidth}
            layout={layout === "store" ? "store" : undefined}
            isStoreOwner={isStoreOwner}
          />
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
            <Text style={styles.moreText}>{t("wholesale_loadMore") || "Load more"}</Text>
          )}
        </Pressable>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { gap: 12, paddingHorizontal: 0 },
  storeWrap: { marginHorizontal: H_PAD },
  grid: { flexDirection: "row", flexWrap: "wrap" },
  empty: { color: T.muted, fontSize: 14, textAlign: "center", marginTop: 12 },
  error: { color: T.danger, fontWeight: "700", marginTop: 12 },
  moreBtn: {
    alignSelf: "center",
    minHeight: 44,
    paddingHorizontal: 18,
    borderRadius: 10,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: T.line,
    backgroundColor: WHOLESALE_COLORS.white,
    alignItems: "center",
    justifyContent: "center",
  },
  moreText: { color: T.forest, fontWeight: "800", fontSize: 13 },
});
