import { Feather } from "@expo/vector-icons";
import { useRouter } from "expo-router";
import React, { useMemo } from "react";
import {
  ActivityIndicator,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from "react-native";
import { DigitalMarketplaceCard } from "@/components/services/DigitalMarketplaceCard";
import { useLanguage } from "@/context/LanguageContext";
import { DIGITAL_HUB_ICON_CATEGORIES } from "@/lib/digitalHubCategories";
import {
  formatDigitalStartingPrice,
  type DigitalListing,
} from "@/lib/digitalServicesApi";
import { SERVICES_FEATHER_GLYPH } from "@/lib/servicesCategoriesCatalog";

const C = {
  green: "#00583B",
  ink: "#101020",
  muted: "#626877",
  border: "#DFE4E8",
  white: "#FFFFFF",
  soft: "#F3F5F6",
};

type Props = {
  listings: DigitalListing[];
  loading: boolean;
  error: string | null;
  selectedCategory: string | null;
  onSelectCategory: (slug: string | null) => void;
  onRetry: () => void;
  /** When filtering by category/search — vertical list instead of carousels. */
  filteredMode: boolean;
};

function featherName(icon: string): keyof typeof Feather.glyphMap {
  const mapped = SERVICES_FEATHER_GLYPH[icon] || icon;
  return (mapped in Feather.glyphMap ? mapped : "grid") as keyof typeof Feather.glyphMap;
}

export function DigitalServicesHomeContent({
  listings,
  loading,
  error,
  selectedCategory,
  onSelectCategory,
  onRetry,
  filteredMode,
}: Props) {
  const { t } = useLanguage();
  const router = useRouter();

  /** Inspired + Trending must never show the same gig twice on Accueil. */
  const { inspired, trending } = useMemo(() => {
    const inspiredList = listings.slice(0, 10);
    const inspiredIds = new Set(inspiredList.map((g) => g.id));
    const ranked = [...listings]
      .filter((g) => !inspiredIds.has(g.id))
      .sort((a, b) => {
        const scoreA = (Number(a.avgRating) || 0) * 10 + (Number(a.reviewCount) || 0);
        const scoreB = (Number(b.avgRating) || 0) * 10 + (Number(b.reviewCount) || 0);
        if (scoreB !== scoreA) return scoreB - scoreA;
        return (Number(b.sellerCompletedOrders) || 0) - (Number(a.sellerCompletedOrders) || 0);
      });
    return { inspired: inspiredList, trending: ranked.slice(0, 10) };
  }, [listings]);

  const openGig = (id: number) => router.push(`/services/digital/${id}` as any);

  const iconRow = (
    <ScrollView
      horizontal
      showsHorizontalScrollIndicator={false}
      contentContainerStyle={styles.iconsPad}
      style={styles.iconsList}
      testID="services-digital-icon-cats"
    >
      <Pressable
        style={styles.iconItem}
        onPress={() => onSelectCategory(null)}
        testID="services-digital-icon-all"
      >
        <View style={[styles.iconCircle, selectedCategory == null && styles.iconCircleOn]}>
          <Feather name="grid" size={20} color={selectedCategory == null ? C.white : C.ink} />
        </View>
        <Text style={[styles.iconLabel, selectedCategory == null && styles.iconLabelOn]} numberOfLines={1}>
          {t("services_gigFilterAll") || "Tous"}
        </Text>
      </Pressable>
      {DIGITAL_HUB_ICON_CATEGORIES.map((cat) => {
        const on = selectedCategory === cat.slug;
        return (
          <Pressable
            key={cat.slug}
            style={styles.iconItem}
            onPress={() => onSelectCategory(cat.slug)}
            testID={`services-digital-icon-${cat.slug}`}
          >
            <View style={[styles.iconCircle, on && styles.iconCircleOn]}>
              <Feather name={featherName(cat.icon)} size={20} color={on ? C.white : C.ink} />
            </View>
            <Text style={[styles.iconLabel, on && styles.iconLabelOn]} numberOfLines={1}>
              {t(cat.shortLabelKey) || cat.shortFallback}
            </Text>
          </Pressable>
        );
      })}
    </ScrollView>
  );

  if (loading && listings.length === 0) {
    return (
      <View>
        {iconRow}
        <ActivityIndicator color={C.green} style={{ marginTop: 36 }} />
      </View>
    );
  }

  if (error && listings.length === 0) {
    return (
      <View>
        {iconRow}
        <View style={styles.empty}>
          <Text style={styles.err}>{error}</Text>
          <Pressable style={styles.retry} onPress={onRetry} testID="services-digital-home-retry">
            <Text style={styles.retryText}>{t("common_retry") || "Retry"}</Text>
          </Pressable>
        </View>
      </View>
    );
  }

  if (filteredMode) {
    return (
      <View>
        {iconRow}
        <Text style={styles.sectionTitle}>
          {t("services_digitalFeedTitle") || "Services numériques"}
        </Text>
        {listings.length === 0 ? (
          <View style={styles.empty} testID="services-digital-filter-empty">
            <Feather name="briefcase" size={28} color={C.muted} />
            <Text style={styles.emptyTitle}>
              {t("services_noDigitalListings") || "No services published yet."}
            </Text>
          </View>
        ) : (
          <View style={styles.grid} testID="services-digital-filtered-grid">
            {listings.map((g) => (
              <DigitalMarketplaceCard
                key={g.id}
                id={g.id}
                providerName={g.sellerName}
                providerAvatarUrl={g.sellerAvatar}
                onProvider={g.sellerId ? () => router.push(`/services/provider/${g.sellerId}` as any) : undefined}
                title={g.title}
                imageUrl={g.coverImage}
                formattedPrice={formatDigitalStartingPrice(g)}
                rating={g.avgRating}
                reviewCount={g.reviewCount}
                fullWidth
                onOpen={() => openGig(g.id)}
              />
            ))}
          </View>
        )}
      </View>
    );
  }

  return (
    <View testID="services-digital-browse-home">
      {iconRow}

      {inspired.length > 0 ? (
        <Section
          title={t("services_inspiredByHistory") || "Inspiré par votre historique de navigation"}
          onSeeAll={() => router.push("/services/digital" as any)}
          seeAllLabel={t("services_seeAll") || "Voir tout"}
        >
          <ScrollView
            horizontal={inspired.length > 1}
            scrollEnabled={inspired.length > 1}
            showsHorizontalScrollIndicator={false}
            contentContainerStyle={styles.carouselPad}
            testID="services-digital-inspired"
          >
            {inspired.map((g) => (
              <DigitalMarketplaceCard
                fullWidth={inspired.length === 1}
                key={`inspired-${g.id}`}
                id={g.id}
                providerName={g.sellerName}
                providerAvatarUrl={g.sellerAvatar}
                onProvider={g.sellerId ? () => router.push(`/services/provider/${g.sellerId}` as any) : undefined}
                title={g.title}
                imageUrl={g.coverImage}
                formattedPrice={formatDigitalStartingPrice(g)}
                rating={g.avgRating}
                reviewCount={g.reviewCount}
                onOpen={() => openGig(g.id)}
              />
            ))}
          </ScrollView>
        </Section>
      ) : null}

      {trending.length > 0 ? (
        <Section
          title={t("services_trendingNow") || "Tendances du moment"}
          onSeeAll={() => router.push("/services/digital" as any)}
          seeAllLabel={t("services_seeAll") || "Voir tout"}
        >
          <ScrollView
            horizontal={trending.length > 1}
            scrollEnabled={trending.length > 1}
            showsHorizontalScrollIndicator={false}
            contentContainerStyle={styles.carouselPad}
            testID="services-digital-trending"
          >
            {trending.map((g) => (
              <DigitalMarketplaceCard
                fullWidth={trending.length === 1}
                key={`trend-${g.id}`}
                id={g.id}
                providerName={g.sellerName}
                providerAvatarUrl={g.sellerAvatar}
                onProvider={g.sellerId ? () => router.push(`/services/provider/${g.sellerId}` as any) : undefined}
                title={g.title}
                imageUrl={g.coverImage}
                formattedPrice={formatDigitalStartingPrice(g)}
                rating={g.avgRating}
                reviewCount={g.reviewCount}
                onOpen={() => openGig(g.id)}
              />
            ))}
          </ScrollView>
        </Section>
      ) : null}
    </View>
  );
}

function Section({
  title,
  seeAllLabel,
  onSeeAll,
  children,
}: {
  title: string;
  seeAllLabel: string;
  onSeeAll: () => void;
  children: React.ReactNode;
}) {
  return (
    <View style={styles.sectionBlock}>
      <View style={styles.sectionHead}>
        <Text style={styles.sectionTitle} numberOfLines={2}>
          {title}
        </Text>
        <Pressable onPress={onSeeAll} hitSlop={8} accessibilityRole="button">
          <Text style={styles.seeAll}>
            {seeAllLabel} ›
          </Text>
        </Pressable>
      </View>
      {children}
    </View>
  );
}

const styles = StyleSheet.create({
  iconsList: { marginBottom: 8, maxHeight: 92 },
  iconsPad: { gap: 14, paddingRight: 8, paddingVertical: 4 },
  iconItem: { width: 72, alignItems: "center", gap: 6 },
  iconCircle: {
    width: 56,
    height: 56,
    borderRadius: 28,
    backgroundColor: C.soft,
    borderWidth: 1,
    borderColor: C.border,
    alignItems: "center",
    justifyContent: "center",
  },
  iconCircleOn: { backgroundColor: C.green, borderColor: C.green },
  iconLabel: { fontSize: 11, fontWeight: "700", color: C.ink, textAlign: "center" },
  iconLabelOn: { color: C.green },
  sectionBlock: { marginTop: 10, marginBottom: 8 },
  sectionHead: {
    flexDirection: "row",
    alignItems: "flex-start",
    justifyContent: "space-between",
    gap: 12,
    marginBottom: 12,
  },
  sectionTitle: {
    flex: 1,
    fontSize: 17,
    fontWeight: "900",
    color: C.ink,
    letterSpacing: -0.2,
  },
  seeAll: { fontSize: 13, fontWeight: "800", color: C.green, marginTop: 2 },
  carouselPad: { gap: 12, paddingRight: 8 },
  grid: { gap: 14 },
  empty: { alignItems: "center", padding: 36, gap: 10 },
  emptyTitle: { color: C.muted, textAlign: "center", fontSize: 14 },
  err: { color: "#b91c1c", textAlign: "center", fontSize: 13 },
  retry: {
    backgroundColor: C.green,
    borderRadius: 12,
    paddingHorizontal: 16,
    paddingVertical: 10,
  },
  retryText: { color: C.white, fontWeight: "800" },
});
