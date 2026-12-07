import { Feather } from "@expo/vector-icons";
import { LinearGradient } from "expo-linear-gradient";
import { useLocalSearchParams, useRouter } from "expo-router";
import React, { useCallback, useEffect, useState } from "react";
import {
  ActivityIndicator,
  Alert,
  Image,
  Modal,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";
import { RestaurantContactBar } from "@/components/restaurant/RestaurantContactBar";
import { RestaurantShell } from "@/components/restaurant/RestaurantShell";
import { useAuth } from "@/context/AuthContext";
import { useLanguage } from "@/context/LanguageContext";
import { blockUser, reportContent } from "@/lib/engagementApi";
import {
  fetchDailyMenu,
  fetchDishOptions,
  fetchRestaurant,
  formatMoney,
  type DailyMenuItem,
  type DishOptionGroup,
  type Restaurant,
} from "@/lib/restaurantApi";
import { upsertCartLine } from "@/lib/restaurantCart";
import { isFavorite } from "@/lib/restaurantFavorites";
import { restaurantTheme as T } from "@/lib/restaurantTheme";

const FOREST = "#146C43";
const FOREST_DARK = "#0F5434";
const MINT = "#ECFDF5";
const ORANGE = "#F97316";

export default function RestaurantDetailScreen() {
  const { t } = useLanguage();
  const { token, user } = useAuth();
  const router = useRouter();
  const { id } = useLocalSearchParams<{ id: string }>();
  const restaurantId = Number(id);

  const [row, setRow] = useState<Restaurant | null>(null);
  const [items, setItems] = useState<DailyMenuItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [msg, setMsg] = useState<string | null>(null);
  const [fav, setFav] = useState(false);

  const [customize, setCustomize] = useState<DailyMenuItem | null>(null);
  const [groups, setGroups] = useState<DishOptionGroup[]>([]);
  const [selected, setSelected] = useState<Record<number, number[]>>({});
  const [notes, setNotes] = useState("");

  const load = useCallback(async () => {
    if (!Number.isFinite(restaurantId)) return;
    setError(null);
    const r = await fetchRestaurant(restaurantId, { token });
    setRow(r);
    try {
      const menu = await fetchDailyMenu(restaurantId, undefined, { token });
      setItems(menu.items || []);
    } catch {
      // Owner GET /daily-menu can 404 on production until ownerId Number() compare deploys.
      setItems([]);
    }
  }, [restaurantId, token]);

  useEffect(() => {
    setLoading(true);
    void load()
      .catch((e: Error) => setError(e.message || t("restaurant_notFound")))
      .finally(() => setLoading(false));
    if (Number.isFinite(restaurantId)) {
      void isFavorite(restaurantId).then(setFav);
    }
  }, [load, t, restaurantId]);

  async function openCustomize(item: DailyMenuItem) {
    setMsg(null);
    if (!item.orderableNow) {
      setMsg(t("restaurant_notOrderableNow") || "Not available right now.");
      return;
    }
    if (!item.dishModelId || !row) {
      await addLine(item);
      return;
    }
    try {
      const g = await fetchDishOptions(row.id, item.dishModelId, { token });
      if (!g.length) {
        await addLine(item);
        return;
      }
      setCustomize(item);
      setGroups(g);
      const initial: Record<number, number[]> = {};
      for (const group of g) {
        initial[group.id] =
          group.required && group.options[0] && !group.options[0].soldOut ? [group.options[0].id] : [];
      }
      setSelected(initial);
      setNotes("");
    } catch {
      await addLine(item);
    }
  }

  async function addLine(
    item: DailyMenuItem,
    extras?: { optionIds?: number[]; optionLabels?: string[]; priceDelta?: number; notes?: string },
  ) {
    if (!row) return;
    await upsertCartLine(
      { id: row.id, name: row.name },
      {
        dailyMenuItemId: item.id,
        name: item.name,
        price: item.price + (extras?.priceDelta || 0),
        currency: item.currency,
        quantity: 1,
        photo: item.photos?.[0] || null,
        optionIds: extras?.optionIds,
        optionLabels: extras?.optionLabels,
        notes: extras?.notes,
        mode: "order",
      },
    );
    setCustomize(null);
    setMsg(t("restaurant_addedCart") || "Added to cart.");
  }

  async function confirmCustomize() {
    if (!customize) return;
    for (const g of groups) {
      const picked = selected[g.id] || [];
      if (g.required && picked.length < Math.max(1, g.minSelect)) {
        setMsg(`Select required options for ${g.name}`);
        return;
      }
    }
    const optionIds: number[] = [];
    const optionLabels: string[] = [];
    let priceDelta = 0;
    for (const g of groups) {
      for (const oid of selected[g.id] || []) {
        const opt = g.options.find((o) => o.id === oid);
        if (!opt || opt.soldOut) continue;
        optionIds.push(oid);
        optionLabels.push(opt.name);
        priceDelta += Number(opt.priceDelta) || 0;
      }
    }
    await addLine(customize, { optionIds, optionLabels, priceDelta, notes: notes.trim() || undefined });
  }

  function toggleOption(group: DishOptionGroup, optionId: number) {
    setSelected((prev) => {
      const cur = prev[group.id] || [];
      if (group.maxSelect > 1) {
        const has = cur.includes(optionId);
        let next = has ? cur.filter((x) => x !== optionId) : [...cur, optionId];
        if (next.length > group.maxSelect) next = next.slice(-group.maxSelect);
        return { ...prev, [group.id]: next };
      }
      return { ...prev, [group.id]: cur.includes(optionId) ? [] : [optionId] };
    });
  }

  const isOwner = !!(user?.id && row?.ownerId && Number(user.id) === Number(row.ownerId));

  function onReportRestaurant() {
    if (!row?.ownerId || isOwner) return;
    if (!token) {
      router.push("/auth/login" as any);
      return;
    }
    Alert.alert(
      t("restaurant_reportTitle") || "Report restaurant",
      t("restaurant_reportBody") || "Report this restaurant to Flexa moderation?",
      [
        { text: t("common_cancel") || "Cancel", style: "cancel" },
        {
          text: t("restaurant_reportInappropriate") || "Inappropriate",
          onPress: () =>
            void reportContent(
              {
                targetType: "user",
                targetId: Number(row.ownerId),
                reason: "Inappropriate restaurant listing",
              },
              token,
            )
              .then(() =>
                Alert.alert(
                  t("restaurant_reportedTitle") || "Reported",
                  t("restaurant_reportedBody") || "Thanks — our team will review this restaurant.",
                ),
              )
              .catch((e: unknown) =>
                Alert.alert(
                  t("restaurant_reportFailed") || "Report failed",
                  e instanceof Error ? e.message : "Try again",
                ),
              ),
        },
      ],
    );
  }

  function onBlockOwner() {
    if (!row?.ownerId || isOwner) return;
    if (!token) {
      router.push("/auth/login" as any);
      return;
    }
    Alert.alert(
      t("restaurant_blockTitle") || "Block restaurant owner",
      t("restaurant_blockBody") ||
        "You will no longer see this restaurant or their messages. Continue?",
      [
        { text: t("common_cancel") || "Cancel", style: "cancel" },
        {
          text: t("restaurant_block") || "Block",
          style: "destructive",
          onPress: () =>
            void blockUser(Number(row.ownerId), token)
              .then(() =>
                Alert.alert(
                  t("restaurant_blockedTitle") || "Blocked",
                  t("restaurant_blockedBody") || "Restaurant owner blocked.",
                ),
              )
              .catch((e: unknown) =>
                Alert.alert(
                  t("restaurant_blockFailed") || "Block failed",
                  e instanceof Error ? e.message : "Try again",
                ),
              ),
        },
      ],
    );
  }

  return (
    <RestaurantShell title={row?.name} subtitle={row ? `${row.city}, ${row.country}` : undefined} scroll={false}>
      <ScrollView
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={() => {
              setRefreshing(true);
              void load().finally(() => setRefreshing(false));
            }}
            tintColor={FOREST}
          />
        }
        contentContainerStyle={{ paddingBottom: 28 }}
      >
        {loading ? (
          <ActivityIndicator color={FOREST} style={{ marginTop: 24 }} />
        ) : error || !row ? (
          <Text style={styles.err}>{error || t("restaurant_notFound")}</Text>
        ) : (
          <>
            <View style={styles.heroWrap}>
              {(row.coverUrl || row.logoUrl) ? (
                <Image source={{ uri: (row.coverUrl || row.logoUrl) as string }} style={styles.heroImg} />
              ) : null}
              <LinearGradient
                colors={["transparent", "rgba(15,84,52,0.92)"]}
                style={styles.heroOverlay}
              >
                <Text style={styles.heroEyebrow}>{row.city}</Text>
                <Text style={styles.heroTitle}>{row.name}</Text>
                <View style={styles.heroMeta}>
                  {(row.avgRating ?? 0) > 0 ? (
                    <View style={styles.heroPill}>
                      <Feather name="star" size={13} color={ORANGE} />
                      <Text style={styles.heroPillText}>
                        {(row.avgRating ?? 0).toFixed(1)}
                        {(row.ratingCount ?? 0) > 0 ? ` (${row.ratingCount})` : ""}
                      </Text>
                    </View>
                  ) : null}
                  <View style={styles.heroPill}>
                    <Feather name="clock" size={13} color={FOREST_DARK} />
                    <Text style={styles.heroPillText}>
                      {row.openNow || row.isOpenNow ? t("restaurant_openNow") : t("restaurant_closed")}
                    </Text>
                  </View>
                  {items.length > 0 ? (
                    <View style={styles.heroPill}>
                      <Feather name="book-open" size={13} color={FOREST_DARK} />
                      <Text style={styles.heroPillText}>{items.length}</Text>
                    </View>
                  ) : null}
                </View>
              </LinearGradient>
            </View>

            <View style={styles.deliveryNote}>
              <Feather name="info" size={14} color={FOREST} />
              <Text style={styles.note}>{t("restaurant_deliveryManagedByBusiness")}</Text>
            </View>
            <RestaurantContactBar
              restaurant={row}
              saved={fav}
              onSavedChange={setFav}
              onViewMenu={() => {
                /* menu is below — keep scroll natural */
              }}
              onReserve={() => setMsg(t("restaurant_reserveHint") || "Choose a meal to reserve.")}
            />
            {!isOwner && row.ownerId ? (
              <View style={styles.safetyRow}>
                <Pressable testID="restaurant-report" style={styles.safetyBtn} onPress={onReportRestaurant}>
                  <Text style={styles.safetyText}>{t("restaurant_report") || "Report"}</Text>
                </Pressable>
                <Pressable testID="restaurant-block" style={styles.safetyBtn} onPress={onBlockOwner}>
                  <Text style={styles.safetyText}>{t("restaurant_block") || "Block"}</Text>
                </Pressable>
              </View>
            ) : null}
            {row.description ? (
              <View style={styles.aboutCard}>
                <Text style={styles.body}>{row.description}</Text>
              </View>
            ) : (
              <Text style={styles.bodyMuted}>{t("restaurant_noDescription") || ""}</Text>
            )}

            <View style={styles.sectionHeader}>
              <Feather name="book-open" size={18} color={FOREST_DARK} />
              <Text style={styles.section}>{t("restaurant_todayMenu") || "Today's menu"}</Text>
            </View>
            {items.length === 0 ? (
              <View style={styles.emptyMenu}>
                <Feather name="coffee" size={22} color={FOREST_DARK} />
                <Text style={styles.muted}>{t("restaurant_emptyMenu") || "No meals yet."}</Text>
              </View>
            ) : (
              items.map((item) => (
                <View key={item.id} style={styles.card}>
                  <View style={styles.cardRow}>
                    <View style={styles.thumb}>
                      {item.photos?.[0] ? (
                        <Image source={{ uri: item.photos[0] }} style={styles.thumbImg} />
                      ) : (
                        <View style={styles.thumbPlaceholder}>
                          <Feather name="image" size={20} color={FOREST} />
                        </View>
                      )}
                    </View>
                    <View style={{ flex: 1 }}>
                      <Text style={styles.cardTitle}>{item.name}</Text>
                      <Text style={styles.price}>{formatMoney(item.price, item.currency)}</Text>
                      {item.allergens ? (
                        <View style={styles.allergenRow}>
                          <Feather name="alert-circle" size={12} color={T.muted} />
                          <Text style={styles.muted}>{item.allergens}</Text>
                        </View>
                      ) : null}
                      <Pressable testID="auto-id-00b53e8a"
                        style={[styles.addBtn, !item.orderableNow && styles.addDisabled]}
                        disabled={!item.orderableNow}
                        onPress={() => void openCustomize(item)}
                      >
                        <Feather name="plus" size={14} color={T.white} />
                        <Text style={styles.addText}>{t("restaurant_addToCart") || "Add"}</Text>
                      </Pressable>
                    </View>
                  </View>
                </View>
              ))
            )}
            {msg ? <Text style={styles.msg}>{msg}</Text> : null}
            <Pressable testID="auto-id-664fd0a5" onPress={() => router.push("/restaurant/cart" as any)}>
              <LinearGradient
                colors={[FOREST, FOREST_DARK]}
                start={{ x: 0, y: 0 }}
                end={{ x: 1, y: 0 }}
                style={styles.cartBar}
              >
                <Feather name="shopping-bag" size={18} color={T.white} />
                <Text style={styles.cartBarText}>{t("restaurant_viewCart") || "View cart"}</Text>
              </LinearGradient>
            </Pressable>
          </>
        )}
      </ScrollView>

      <Modal visible={!!customize} animationType="slide" transparent>
        <View style={styles.modalWrap}>
          <View style={styles.modal}>
            <Text style={styles.cardTitle}>{customize?.name}</Text>
            {groups.map((g) => (
              <View key={g.id} style={styles.group}>
                <Text style={styles.groupTitle}>
                  {g.name}{g.required ? " *" : ""}
                </Text>
                {g.options.map((o) => (
                  <Pressable testID="auto-id-0551b028"
                    key={o.id}
                    disabled={o.soldOut}
                    onPress={() => toggleOption(g, o.id)}
                    style={styles.optRow}
                  >
                    <Text style={{ flex: 1, opacity: o.soldOut ? 0.4 : 1 }}>
                      {(selected[g.id] || []).includes(o.id) ? "☑ " : "☐ "}
                      {o.name}
                      {o.priceDelta ? ` (+${formatMoney(o.priceDelta, customize?.currency || "USD")})` : ""}
                    </Text>
                  </Pressable>
                ))}
              </View>
            ))}
            <TextInput
              value={notes}
              onChangeText={setNotes}
              placeholder={t("restaurant_orderNotesPlaceholder") || "Special instructions"}
              placeholderTextColor={T.muted}
              style={styles.input}
            />
            <Pressable testID="auto-id-fb135eef" style={styles.addBtn} onPress={() => void confirmCustomize()}>
              <Text style={styles.addText}>{t("restaurant_addToCart") || "Add to cart"}</Text>
            </Pressable>
            <Pressable testID="auto-id-9a3cdd5f" onPress={() => setCustomize(null)} style={{ marginTop: 10 }}>
              <Text style={{ textAlign: "center", color: T.muted, fontWeight: "700" }}>
                {t("common_close") || "Close"}
              </Text>
            </Pressable>
          </View>
        </View>
      </Modal>
    </RestaurantShell>
  );
}

const styles = StyleSheet.create({
  heroWrap: {
    height: 180,
    borderRadius: 16,
    overflow: "hidden",
    marginBottom: 12,
    backgroundColor: FOREST_DARK,
  },
  heroImg: { ...StyleSheet.absoluteFillObject, width: "100%", height: "100%" },
  heroOverlay: {
    ...StyleSheet.absoluteFillObject,
    justifyContent: "flex-end",
    paddingHorizontal: 16,
    paddingVertical: 14,
  },
  heroEyebrow: {
    fontSize: 11,
    fontWeight: "800",
    color: "rgba(255,255,255,0.8)",
    textTransform: "uppercase",
    letterSpacing: 0.6,
  },
  heroTitle: { fontSize: 22, fontWeight: "900", color: "#FFFFFF", marginTop: 4 },
  heroMeta: { flexDirection: "row", flexWrap: "wrap", gap: 8, marginTop: 10 },
  heroPill: {
    flexDirection: "row",
    alignItems: "center",
    gap: 5,
    backgroundColor: MINT,
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 999,
  },
  heroPillText: { fontSize: 11, fontWeight: "800", color: FOREST_DARK },
  safetyRow: { flexDirection: "row", gap: 8, marginBottom: 12 },
  safetyBtn: {
    flex: 1,
    backgroundColor: MINT,
    borderRadius: 10,
    height: 40,
    alignItems: "center",
    justifyContent: "center",
    borderWidth: 1,
    borderColor: "#A7F3D0",
  },
  safetyText: { fontSize: 13, fontWeight: "800", color: FOREST_DARK },
  deliveryNote: {
    flexDirection: "row",
    alignItems: "flex-start",
    gap: 8,
    marginBottom: 10,
    backgroundColor: MINT,
    borderRadius: 12,
    padding: 10,
    borderWidth: 1,
    borderColor: "#A7F3D0",
  },
  note: { flex: 1, fontSize: 12, color: FOREST_DARK, lineHeight: 17, fontWeight: "600" },
  aboutCard: {
    backgroundColor: T.white,
    borderRadius: 16,
    padding: 14,
    marginBottom: 12,
    borderWidth: 1,
    borderColor: "#E2E8F0",
  },
  bodyMuted: { fontSize: 13, color: T.muted, marginBottom: 12 },
  sectionHeader: { flexDirection: "row", alignItems: "center", gap: 8, marginBottom: 8 },
  emptyMenu: {
    alignItems: "center",
    gap: 8,
    padding: 24,
    backgroundColor: T.white,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: "#E2E8F0",
    marginBottom: 8,
  },
  allergenRow: { flexDirection: "row", alignItems: "center", gap: 4, marginTop: 4 },
  favBtn: {
    alignSelf: "flex-start",
    marginBottom: 10,
    backgroundColor: T.white,
    borderRadius: 14,
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: T.line,
  },
  favText: { fontWeight: "800", color: T.accent, fontSize: 13 },
  body: { fontSize: 14, color: T.ink, lineHeight: 20, marginBottom: 12 },
  section: { fontSize: 16, fontWeight: "800", color: FOREST_DARK },
  card: {
    backgroundColor: T.white,
    borderRadius: 16,
    padding: 12,
    marginBottom: 8,
    borderWidth: 1,
    borderColor: "#E2E8F0",
    shadowColor: "#0F172A",
    shadowOpacity: 0.04,
    shadowRadius: 8,
    shadowOffset: { width: 0, height: 2 },
    elevation: 1,
  },
  cardRow: { flexDirection: "row", gap: 12 },
  thumb: {
    width: 88,
    height: 88,
    borderRadius: 14,
    backgroundColor: MINT,
    overflow: "hidden",
    borderWidth: 1,
    borderColor: "#A7F3D0",
  },
  thumbImg: { width: "100%", height: "100%" },
  thumbPlaceholder: { flex: 1, alignItems: "center", justifyContent: "center" },
  cardTitle: { fontWeight: "800", color: T.ink, fontSize: 15 },
  price: { color: T.accent, fontWeight: "800", marginTop: 2 },
  muted: { color: T.muted, fontSize: 12, marginTop: 2 },
  addBtn: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    marginTop: 8,
    alignSelf: "flex-start",
    backgroundColor: FOREST,
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: 20,
    minHeight: 36,
    justifyContent: "center",
  },
  addDisabled: { opacity: 0.4 },
  addText: { color: T.white, fontWeight: "800", fontSize: 12 },
  cartBar: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 8,
    marginTop: 16,
    borderRadius: 16,
    paddingVertical: 14,
  },
  cartBarText: { color: T.white, fontWeight: "900", fontSize: 15 },
  msg: { marginTop: 8, color: T.accent, fontWeight: "700" },
  err: { color: "#b91c1c" },
  modalWrap: { flex: 1, backgroundColor: "rgba(0,0,0,0.45)", justifyContent: "flex-end" },
  modal: {
    backgroundColor: T.white,
    borderTopLeftRadius: 20,
    borderTopRightRadius: 20,
    padding: 16,
    maxHeight: "85%",
  },
  group: { marginTop: 12, borderWidth: StyleSheet.hairlineWidth, borderColor: T.line, borderRadius: 12, padding: 10 },
  groupTitle: { fontWeight: "800", marginBottom: 6, color: T.ink },
  optRow: { paddingVertical: 8 },
  input: {
    marginTop: 12,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: T.line,
    borderRadius: 12,
    padding: 12,
    color: T.ink,
  },
});
