/**
 * Native Favorites — GET/DELETE /api/favorites
 */
import { Feather } from "@expo/vector-icons";
import { Image } from "expo-image";
import { useFocusEffect, useRouter } from "expo-router";
import React, { useCallback, useMemo, useState } from "react";
import {
  ActivityIndicator,
  Alert,
  FlatList,
  Pressable,
  RefreshControl,
  StyleSheet,
  Text,
  View,
} from "react-native";
import { AppHeader } from "@/components/shell/AppHeader";
import { useAuth } from "@/context/AuthContext";
import { useLanguage } from "@/context/LanguageContext";
import type { Listing } from "@/lib/api";
import { fetchFavorites, removeFavorite } from "@/lib/favoritesApi";
import { formatMoney } from "@/lib/orderUi";
import { resolveMediaUrl } from "@/lib/mediaUrl";
import { CATALOG_LIST_VIRTUALIZATION } from "@/lib/listVirtualization";
import { useScreenText } from "@/hooks/useScreenText";

const FOREST = "#146C43";
const MINT = "#ECFDF5";

type FilterKey = "all" | "available" | "unavailable";

function isUnavailable(item: Listing) {
  return Boolean(item.status && item.status !== "available" && item.status !== "active");
}

export default function FavoritesScreen() {
  const tr = useScreenText();
  const router = useRouter();
  const { token, isLoading: authLoading } = useAuth();
  const { t } = useLanguage();
  const [items, setItems] = useState<Listing[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [refreshing, setRefreshing] = useState(false);
  const [removingId, setRemovingId] = useState<number | null>(null);
  const [filter, setFilter] = useState<FilterKey>("all");

  const load = useCallback(
    async (mode: "initial" | "refresh" = "initial") => {
      if (!token) return;
      if (mode === "refresh") setRefreshing(true);
      try {
        const rows = await fetchFavorites({ token });
        setItems(rows);
        setError(null);
      } catch (e) {
        setError(e instanceof Error ? e.message : tr("Could not load favorites"));
      } finally {
        setRefreshing(false);
      }
    },
    [token],
  );

  useFocusEffect(
    useCallback(() => {
      if (!authLoading && !token) {
        router.replace("/auth/login");
        return;
      }
      if (token) void load("initial");
    }, [authLoading, token, router, load]),
  );

  const filtered = useMemo(() => {
    const rows = items ?? [];
    if (filter === "available") return rows.filter((x) => !isUnavailable(x));
    if (filter === "unavailable") return rows.filter((x) => isUnavailable(x));
    return rows;
  }, [items, filter]);

  const counts = useMemo(() => {
    const rows = items ?? [];
    return {
      all: rows.length,
      available: rows.filter((x) => !isUnavailable(x)).length,
      unavailable: rows.filter((x) => isUnavailable(x)).length,
    };
  }, [items]);

  const onRemove = (listing: Listing) => {
    Alert.alert(tr("Remove favorite?"), listing.title, [
      { text: t("cancel"), style: "cancel" },
      {
        text: tr("Remove"),
        style: "destructive",
        onPress: async () => {
          if (!token) return;
          setRemovingId(listing.id);
          try {
            await removeFavorite(listing.id, { token });
            setItems((prev) => (prev ?? []).filter((x) => x.id !== listing.id));
          } catch (e) {
            Alert.alert(
              tr("Could not remove"),
              e instanceof Error ? e.message : tr("Try again"),
            );
          } finally {
            setRemovingId(null);
          }
        },
      },
    ]);
  };

  const renderItem = ({ item }: { item: Listing }) => {
    const img = resolveMediaUrl(item.images?.[0]) ?? item.images?.[0] ?? null;
    const unavailable = isUnavailable(item);
    return (
      <Pressable
        testID="auto-favorites-a6bef124"
        style={[styles.card, unavailable && styles.cardUnavailable]}
        onPress={() => {
          if (unavailable) {
            Alert.alert(
              tr("Unavailable"),
              tr("This listing may be sold or removed. You can still remove it from favorites."),
            );
            return;
          }
          router.push(`/listing/${item.id}`);
        }}
      >
        {img ? (
          <Image source={{ uri: img }} style={styles.thumb} contentFit="cover" />
        ) : (
          <View style={[styles.thumb, styles.thumbEmpty]}>
            <Feather name="image" size={18} color="#94A3B8" />
          </View>
        )}
        <View style={styles.meta}>
          <Text style={styles.title} numberOfLines={2}>
            {item.title}
          </Text>
          <Text style={styles.price}>
            {formatMoney(Number(item.price || 0), item.currency)}
          </Text>
          <Text style={styles.sub}>
            {[item.city ?? item.location, item.country].filter(Boolean).join(" · ")}
            {unavailable ? " · Unavailable" : ""}
          </Text>
        </View>
        <Pressable
          testID="auto-favorites-6a1a62dc"
          hitSlop={10}
          onPress={() => onRemove(item)}
          disabled={removingId === item.id}
          accessibilityLabel={tr("Remove favorite")}
        >
          {removingId === item.id ? (
            <ActivityIndicator color="#EF4444" />
          ) : (
            <Feather name="heart" size={22} color="#EF4444" />
          )}
        </Pressable>
      </Pressable>
    );
  };

  const chips: { key: FilterKey; label: string }[] = [
    { key: "all", label: tr("All ({0})", counts.all) },
    { key: "available", label: tr("Available ({0})", counts.available) },
    { key: "unavailable", label: tr("Unavailable ({0})", counts.unavailable) },
  ];

  return (
    <View style={styles.root}>
      <AppHeader title={t("myFavorites")} showBack showBrand={false} showCart={false} />

      {authLoading || (token && items === null && !error) ? (
        <ActivityIndicator color={FOREST} style={{ marginTop: 40 }} />
      ) : error ? (
        <View style={styles.empty}>
          <Text style={styles.error}>{error}</Text>
          <Pressable testID="auto-favorites-2bf141d1" style={styles.cta} onPress={() => load("initial")}>
            <Text style={styles.ctaText}>{tr("Retry")}</Text>
          </Pressable>
        </View>
      ) : (
        <FlatList
          {...CATALOG_LIST_VIRTUALIZATION}
          data={filtered}
          keyExtractor={(item) => String(item.id)}
          renderItem={renderItem}
          contentContainerStyle={{
            paddingHorizontal: 12,
            paddingBottom: 24,
            flexGrow: 1,
          }}
          ListHeaderComponent={
            items && items.length > 0 ? (
              <View style={styles.chipRow}>
                {chips.map((c) => (
                  <Pressable
                    key={c.key}
                    style={[styles.chip, filter === c.key && styles.chipActive]}
                    onPress={() => setFilter(c.key)}
                  >
                    <Text style={[styles.chipText, filter === c.key && styles.chipTextActive]}>
                      {c.label}
                    </Text>
                  </Pressable>
                ))}
              </View>
            ) : null
          }
          ItemSeparatorComponent={() => <View style={{ height: 10 }} />}
          refreshControl={
            <RefreshControl refreshing={refreshing} onRefresh={() => load("refresh")} tintColor={FOREST} />
          }
          ListEmptyComponent={
            <View style={styles.empty}>
              <View style={styles.emptyIcon}>
                <Feather name="heart" size={28} color={FOREST} />
              </View>
              <Text style={styles.emptyTitle}>{tr("No favorites yet")}</Text>
              <Text style={styles.emptySub}>
                {tr("Save products from listing details. Favorites stay synced to your account and marketplace country.")}
              </Text>
              <Pressable
                testID="auto-favorites-233a24cd"
                style={styles.cta}
                onPress={() => router.replace("/")}
              >
                <Text style={styles.ctaText}>{tr("Browse marketplace")}</Text>
              </Pressable>
            </View>
          }
        />
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: "#F8FAFC" },
  chipRow: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 8,
    paddingVertical: 10,
  },
  chip: {
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: 999,
    backgroundColor: "#F1F5F9",
    borderWidth: 1,
    borderColor: "#E2E8F0",
  },
  chipActive: {
    backgroundColor: FOREST,
    borderColor: FOREST,
  },
  chipText: { fontSize: 12, fontWeight: "800", color: "#64748B" },
  chipTextActive: { color: "#FFFFFF" },
  card: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    backgroundColor: "#FFFFFF",
    borderRadius: 16,
    padding: 12,
    borderWidth: 1,
    borderColor: "#E2E8F0",
  },
  cardUnavailable: { opacity: 0.72 },
  thumb: { width: 72, height: 72, borderRadius: 12, backgroundColor: "#E2E8F0" },
  thumbEmpty: { alignItems: "center", justifyContent: "center" },
  meta: { flex: 1, gap: 3 },
  title: { fontSize: 14, fontWeight: "800", color: "#0F172A" },
  price: { fontSize: 15, fontWeight: "800", color: "#0F172A" },
  sub: { fontSize: 12, color: "#64748B" },
  empty: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    padding: 32,
    gap: 10,
    minHeight: 280,
  },
  emptyIcon: {
    width: 56,
    height: 56,
    borderRadius: 16,
    backgroundColor: MINT,
    borderWidth: 1,
    borderColor: "#A7F3D0",
    alignItems: "center",
    justifyContent: "center",
    marginBottom: 4,
  },
  emptyTitle: { fontSize: 17, fontWeight: "800", color: "#0F172A" },
  emptySub: {
    fontSize: 14,
    color: "#64748B",
    textAlign: "center",
    lineHeight: 20,
  },
  error: { color: "#B91C1C", fontWeight: "700", textAlign: "center" },
  cta: {
    marginTop: 8,
    backgroundColor: FOREST,
    borderRadius: 16,
    paddingHorizontal: 16,
    paddingVertical: 12,
  },
  ctaText: { color: "#fff", fontWeight: "800" },
});