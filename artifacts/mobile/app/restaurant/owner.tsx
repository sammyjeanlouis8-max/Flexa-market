/**
 * Flexa Restaurant — Premium Pro Max owner dashboard.
 * Real backend stats/orders; publish flow submits for review correctly.
 */
import { Ionicons } from "@expo/vector-icons";
import { useFocusEffect, useLocalSearchParams, useRouter } from "expo-router";
import * as Location from "expo-location";
import React, { useCallback, useMemo, useState } from "react";
import {
  ActivityIndicator,
  Alert,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Switch,
  Text,
  TextInput,
  View,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import {
  FlexaMarketLogoMark,
  FoodImage,
  PremiumHeader,
  StatusBadge,
} from "@/components/restaurant/premium/RestaurantPremium";
import { useAuth } from "@/context/AuthContext";
import { useLanguage } from "@/context/LanguageContext";
import {
  fetchOwnerStats,
  fetchRestaurantOrders,
  fetchRestaurants,
  formatMoney,
  patchOrderStatus,
  statusLabel,
  updateFoodTruckLocation,
  updateRestaurant,
  type Order,
  type OwnerStats,
  type Restaurant,
} from "@/lib/restaurantApi";
import { isValidBusinessPhone as phoneOk } from "@/lib/restaurantContact";
import { C } from "@/lib/restaurantTheme";

const OWNER_LINKS = [
  { path: "orders", title: "Orders", icon: "receipt-outline" as const, body: "Incoming & active orders" },
  { path: "reservations", title: "Reservations", icon: "calendar-outline" as const, body: "Table / meal reservations" },
  { path: "menu", title: "Daily menu", icon: "restaurant-outline" as const, body: "Publish today's dishes" },
  { path: "dishes", title: "Dish catalog", icon: "fast-food-outline" as const, body: "Photos, prices, options" },
  { path: "settings", title: "Hours & delivery", icon: "time-outline" as const, body: "Business hours & zones" },
  { path: "identity", title: "Identity", icon: "shield-checkmark-outline" as const, body: "Owner verification docs" },
  { path: "food-safety", title: "Food safety", icon: "medkit-outline" as const, body: "Safety quiz & acknowledgment" },
] as const;

function publishChecklist(r: Restaurant) {
  const hasImage = !!(r.logoUrl || r.coverUrl);
  const hasPhone = phoneOk(r.phone) || phoneOk(r.whatsapp);
  const identityOk = String(r.identityStatus || "").toLowerCase() === "verified";
  const safetyOk = !!r.foodSafetyCompleted;
  return [
    { key: "image", ok: hasImage, label: "Logo or cover photo" },
    { key: "phone", ok: hasPhone, label: "Valid business phone" },
    { key: "identity", ok: identityOk, label: "Identity verified" },
    { key: "safety", ok: safetyOk, label: "Food safety completed" },
    { key: "profile", ok: !!(r.name && r.city && r.country), label: "Complete profile" },
  ];
}

export default function RestaurantOwnerScreen() {
  const { t } = useLanguage();
  const { token, user } = useAuth();
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const params = useLocalSearchParams<{ rid?: string }>();
  const ridParam = Number(params.rid) || 0;

  const [mine, setMine] = useState<Restaurant[]>([]);
  const [orders, setOrders] = useState<Order[]>([]);
  const [stats, setStats] = useState<OwnerStats | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [publishing, setPublishing] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);
  const [truckLabel, setTruckLabel] = useState("");

  const active = mine.find((r) => (ridParam ? r.id === ridParam : true)) ?? mine[0];
  const checklist = useMemo(() => (active ? publishChecklist(active) : []), [active]);
  const checklistReady = checklist.every((c) => c.ok);
  const isPublished = String(active?.status || "").toLowerCase() === "published";
  const isSubmitted = String(active?.status || "").toLowerCase() === "submitted";

  const load = useCallback(async () => {
    setMsg(null);
    try {
      const list = await fetchRestaurants({ mine: true }, { token });
      setMine(list);
      const current = list.find((r) => (ridParam ? r.id === ridParam : true)) ?? list[0];
      if (current) {
        const [s, o] = await Promise.all([
          fetchOwnerStats(current.id, { token }),
          fetchRestaurantOrders({ restaurantId: current.id }, { token }),
        ]);
        setStats(s);
        setOrders(o.slice(0, 8));
      } else {
        setStats(null);
        setOrders([]);
      }
    } catch (e: any) {
      setMsg(e?.message || t("restaurant_loadError") || "Could not load dashboard");
    }
  }, [token, ridParam, t]);

  useFocusEffect(
    useCallback(() => {
      setLoading(true);
      void load().finally(() => setLoading(false));
    }, [load]),
  );

  /**
   * Owners cannot force-publish. Correct flow:
   * - submit:true → Under Review (after soft gates)
   * - staff forcePublish after country approval
   * Previously { publish:true } mislabeled "Published" while API set submitted / or hard-failed.
   */
  async function submitForReview() {
    if (!active || !token) return;
    const missing = checklist.filter((c) => !c.ok);
    if (missing.length) {
      Alert.alert(
        t("restaurant_publishBlocked") || "Cannot submit yet",
        missing.map((m) => `• ${m.label}`).join("\n"),
      );
      return;
    }
    setPublishing(true);
    setMsg(null);
    try {
      const updated = await updateRestaurant(
        active.id,
        {
          submit: true,
          foodResponsibilityAccepted: true,
          temporarilyClosed: false,
        },
        { token },
      );
      setMine((prev) => prev.map((r) => (r.id === updated.id ? updated : r)));
      setMsg(
        t("restaurant_submittedForReview") ||
          "Submitted for review. Public publish happens after Super Admin approval.",
      );
    } catch (e: any) {
      const message = e?.message || "Submit failed";
      setMsg(message);
      Alert.alert(t("restaurant_publishFailed") || "Publication failed", message);
    } finally {
      setPublishing(false);
    }
  }

  async function toggleOpen(nextOpen: boolean) {
    if (!active || !token) return;
    try {
      const updated = await updateRestaurant(
        active.id,
        { temporarilyClosed: !nextOpen },
        { token },
      );
      setMine((prev) => prev.map((r) => (r.id === updated.id ? updated : r)));
    } catch (e: any) {
      Alert.alert(t("common_error") || "Error", e?.message || "Could not update open status");
    }
  }

  async function setStatus(id: number, status: string) {
    if (!token) return;
    const updated = await patchOrderStatus(id, status, { token });
    setOrders((prev) => prev.map((o) => (o.id === id ? updated : o)));
    if (active) fetchOwnerStats(active.id, { token }).then(setStats).catch(() => undefined);
  }

  async function publishTruckLocation(withGps = false) {
    if (!active || !token || !truckLabel.trim()) return;
    try {
      let latitude: number | undefined;
      let longitude: number | undefined;
      if (withGps) {
        const perm = await Location.requestForegroundPermissionsAsync();
        if (perm.status !== "granted") {
          setMsg(t("restaurant_locationPermissionDenied") || "Location permission denied");
          return;
        }
        const pos = await Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.Balanced });
        latitude = pos.coords.latitude;
        longitude = pos.coords.longitude;
      }
      const updated = await updateFoodTruckLocation(
        active.id,
        { locationLabel: truckLabel.trim(), latitude, longitude },
        { token },
      );
      setMine((prev) => prev.map((r) => (r.id === updated.id ? updated : r)));
      setMsg(
        latitude != null
          ? t("restaurant_locationUpdatedGps") || "Operating location published with GPS"
          : t("restaurant_locationUpdated") || "Operating location published",
      );
    } catch (e: any) {
      setMsg(e?.message || "Location update failed");
    }
  }

  const isSuperAdmin = String((user as any)?.role || "").toLowerCase() === "super_admin";
  const openNow = !!(active && !active.temporarilyClosed);

  const orderCount =
    Number((stats as any)?.orders?.new || 0) +
    Number((stats as any)?.orders?.preparing || 0) +
    Number((stats as any)?.orders?.ready || 0) +
    Number((stats as any)?.openOrders || 0) +
    Number((stats as any)?.ordersToday || 0);
  const revenue =
    Number((stats as any)?.revenueToday || 0) ||
    Number((stats as any)?.revenue || 0) ||
    0;

  return (
    <View style={[styles.screen, { paddingTop: insets.top }]}>
      <PremiumHeader
        title="Flexa Market"
        subtitle={t("restaurant_ownerDashboard") || "Owner dashboard"}
        logo={<FlexaMarketLogoMark size={28} />}
        onBack={() => router.replace("/restaurant" as any)}
        right={
          <Pressable
            style={styles.touchTarget}
            onPress={() => router.push("/restaurant/add" as any)}
            accessibilityLabel="Add restaurant"
          >
            <Ionicons name="add-circle-outline" size={26} color={C.white} />
          </Pressable>
        }
      />

      <ScrollView
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={() => {
              setRefreshing(true);
              void load().finally(() => setRefreshing(false));
            }}
            tintColor={C.primary}
          />
        }
        contentContainerStyle={{ padding: 14, paddingBottom: 40 + insets.bottom }}
      >
        <Text style={styles.note}>{t("restaurant_freeLaunchNote")}</Text>
        <Text style={styles.policy}>{t("restaurant_deliveryManagedByBusiness")}</Text>

        {loading ? (
          <ActivityIndicator color={C.primary} style={{ marginTop: 24 }} />
        ) : !active ? (
          <View style={styles.card}>
            <Text style={styles.title}>{t("restaurant_myRestaurant") || "My restaurant"}</Text>
            <Text style={styles.muted}>{t("restaurant_emptyTitle")}</Text>
            <Pressable style={styles.btn} onPress={() => router.push("/restaurant/add" as any)}>
              <Text style={styles.btnText}>{t("restaurant_addRestaurant")}</Text>
            </Pressable>
          </View>
        ) : (
          <>
            {mine.length > 1 ? (
              <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.chipRow}>
                {mine.map((r) => (
                  <Pressable
                    key={r.id}
                    style={[styles.chip, active.id === r.id && styles.chipOn]}
                    onPress={() => router.setParams({ rid: String(r.id) })}
                  >
                    <Text style={[styles.chipText, active.id === r.id && styles.chipTextOn]}>{r.name}</Text>
                  </Pressable>
                ))}
              </ScrollView>
            ) : null}

            <View style={styles.profileCard}>
              <FoodImage uri={active.coverUrl || active.logoUrl} style={styles.cover} />
              <View style={styles.profileBody}>
                <FoodImage uri={active.logoUrl} style={styles.logo} />
                <View style={{ flex: 1, minWidth: 0 }}>
                  <Text style={styles.title} numberOfLines={2}>
                    {active.name}
                  </Text>
                  <Text style={styles.muted}>
                    {active.city}, {active.country} · {active.businessType || "restaurant"}
                  </Text>
                  <View style={styles.badgeRow}>
                    <StatusBadge
                      active={isPublished}
                      label={isPublished ? "Published" : isSubmitted ? "Under review" : active.status}
                    />
                    <StatusBadge
                      active={String(active.identityStatus).toLowerCase() === "verified"}
                      label={`ID: ${active.identityStatus}`}
                    />
                  </View>
                </View>
              </View>

              <View style={styles.openRow}>
                <View>
                  <Text style={styles.openLabel}>{openNow ? "Open for orders" : "Temporarily closed"}</Text>
                  <Text style={styles.muted}>Customers see live open/closed status</Text>
                </View>
                <Switch
                  value={openNow}
                  onValueChange={(v) => void toggleOpen(v)}
                  trackColor={{ false: "#D1D5DB", true: "#86EFAC" }}
                  thumbColor={openNow ? C.primary : "#F3F4F6"}
                />
              </View>
            </View>

            <View style={styles.statsRow}>
              <View style={styles.stat}>
                <Text style={styles.statVal}>{String(orderCount || 0)}</Text>
                <Text style={styles.statLabel}>Orders</Text>
              </View>
              <View style={styles.stat}>
                <Text style={styles.statVal}>{formatMoney(revenue, "USD")}</Text>
                <Text style={styles.statLabel}>Revenue</Text>
              </View>
              <View style={styles.stat}>
                <Text style={styles.statVal}>
                  {(stats as any)?.avgRating ? Number((stats as any).avgRating).toFixed(1) : "—"}
                </Text>
                <Text style={styles.statLabel}>Rating</Text>
              </View>
            </View>

            {!isPublished ? (
              <View style={styles.card}>
                <Text style={styles.title}>{t("restaurant_publishChecklist") || "Publication checklist"}</Text>
                {checklist.map((c) => (
                  <View key={c.key} style={styles.checkRow}>
                    <Ionicons
                      name={c.ok ? "checkmark-circle" : "ellipse-outline"}
                      size={18}
                      color={c.ok ? C.primary : C.muted}
                    />
                    <Text style={[styles.checkText, !c.ok && { color: C.muted }]}>{c.label}</Text>
                    {!c.ok && (c.key === "identity" || c.key === "safety") ? (
                      <Pressable
                        onPress={() =>
                          router.push(
                            `/restaurant/owner/${c.key === "identity" ? "identity" : "food-safety"}?rid=${active.id}` as any,
                          )
                        }
                      >
                        <Text style={styles.linkText}>Fix</Text>
                      </Pressable>
                    ) : null}
                    {!c.ok && c.key === "image" ? (
                      <Pressable onPress={() => router.push(`/restaurant/owner/settings?rid=${active.id}` as any)}>
                        <Text style={styles.linkText}>Fix</Text>
                      </Pressable>
                    ) : null}
                  </View>
                ))}
                <Pressable
                  style={[styles.btn, (!checklistReady || publishing || isSubmitted) && { opacity: 0.55 }]}
                  disabled={!checklistReady || publishing || isSubmitted}
                  onPress={() => void submitForReview()}
                >
                  {publishing ? (
                    <ActivityIndicator color={C.white} />
                  ) : (
                    <Text style={styles.btnText}>
                      {isSubmitted
                        ? t("restaurant_awaitingApproval") || "Awaiting admin approval"
                        : t("restaurant_submitForReview") || "Submit for review"}
                    </Text>
                  )}
                </Pressable>
                <Text style={[styles.muted, { marginTop: 8 }]}>
                  Public listing goes live only after Super Admin approval for your country.
                </Text>
              </View>
            ) : null}

            {active.businessType === "food_truck" ? (
              <View style={styles.card}>
                <Text style={styles.title}>{t("restaurant_truckLocation") || "Food truck location"}</Text>
                <TextInput
                  value={truckLabel}
                  onChangeText={setTruckLabel}
                  placeholder="e.g. Delmas 33 corner"
                  placeholderTextColor={C.muted}
                  style={styles.input}
                />
                <View style={styles.row}>
                  <Pressable style={styles.secondary} onPress={() => void publishTruckLocation(false)}>
                    <Text style={styles.secondaryText}>{t("restaurant_publishLocation") || "Publish label"}</Text>
                  </Pressable>
                  <Pressable style={styles.btn} onPress={() => void publishTruckLocation(true)}>
                    <Text style={styles.btnText}>{t("restaurant_publishLocationGps") || "Publish + GPS"}</Text>
                  </Pressable>
                </View>
              </View>
            ) : null}

            {OWNER_LINKS.map((l) => (
              <Pressable
                key={l.path}
                style={styles.linkCard}
                onPress={() => router.push(`/restaurant/owner/${l.path}?rid=${active.id}` as any)}
              >
                <View style={styles.linkIcon}>
                  <Ionicons name={l.icon} size={20} color={C.primary} />
                </View>
                <View style={{ flex: 1 }}>
                  <Text style={styles.title}>{l.title}</Text>
                  <Text style={styles.muted}>{l.body}</Text>
                </View>
                <Ionicons name="chevron-forward" size={18} color={C.muted} />
              </Pressable>
            ))}

            <Text style={styles.section}>{t("restaurant_incomingOrders") || "Incoming orders"}</Text>
            {orders.length === 0 ? (
              <Text style={styles.muted}>{t("restaurant_noOrders") || "No orders yet."}</Text>
            ) : (
              orders.map((o) => (
                <View key={o.id} style={styles.card}>
                  <View style={styles.rowBetween}>
                    <Text style={styles.title}>#{o.id}</Text>
                    <Text style={styles.badge}>{statusLabel(o.status)}</Text>
                  </View>
                  <Text style={styles.muted}>
                    {formatMoney(o.total, o.currency)} · {o.fulfillment}
                  </Text>
                  <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.row}>
                    {["confirmed", "preparing", "ready_for_pickup", "out_for_delivery", "completed"].map((s) => (
                      <Pressable key={s} style={styles.mini} onPress={() => void setStatus(o.id, s)}>
                        <Text style={styles.miniText}>{statusLabel(s)}</Text>
                      </Pressable>
                    ))}
                  </ScrollView>
                </View>
              ))
            )}

            {isSuperAdmin ? (
              <Pressable
                style={styles.linkCard}
                onPress={() => router.push("/restaurant/admin/countries" as any)}
              >
                <View style={styles.linkIcon}>
                  <Ionicons name="globe-outline" size={20} color={C.primary} />
                </View>
                <View style={{ flex: 1 }}>
                  <Text style={styles.title}>{t("restaurant_adminCountries") || "Country availability"}</Text>
                  <Text style={styles.muted}>{t("restaurant_adminCountriesBody") || "Super Admin regulatory controls"}</Text>
                </View>
                <Ionicons name="chevron-forward" size={18} color={C.muted} />
              </Pressable>
            ) : null}
          </>
        )}

        {msg ? <Text style={styles.msg}>{msg}</Text> : null}
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: C.background },
  touchTarget: { width: 40, height: 40, alignItems: "center", justifyContent: "center" },
  note: { fontSize: 12, color: C.muted, marginBottom: 6, lineHeight: 17 },
  policy: { fontSize: 12, color: C.primary, marginBottom: 12, lineHeight: 17, fontWeight: "600" },
  card: {
    backgroundColor: C.white,
    borderRadius: 16,
    padding: 14,
    marginBottom: 10,
    borderWidth: 1,
    borderColor: C.border,
  },
  profileCard: {
    backgroundColor: C.white,
    borderRadius: 18,
    overflow: "hidden",
    borderWidth: 1,
    borderColor: C.border,
    marginBottom: 12,
  },
  cover: { width: "100%", height: 120 },
  profileBody: { flexDirection: "row", gap: 12, padding: 14, alignItems: "flex-start" },
  logo: {
    width: 56,
    height: 56,
    borderRadius: 14,
    marginTop: -32,
    borderWidth: 3,
    borderColor: C.white,
    backgroundColor: C.light,
  },
  badgeRow: { flexDirection: "row", flexWrap: "wrap", gap: 6, marginTop: 8 },
  openRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingHorizontal: 14,
    paddingBottom: 14,
    gap: 12,
  },
  openLabel: { fontWeight: "800", color: C.text },
  title: { fontWeight: "800", color: C.text, fontSize: 15 },
  muted: { marginTop: 4, fontSize: 13, color: C.muted },
  chipRow: { gap: 8, marginBottom: 10 },
  chip: {
    backgroundColor: C.white,
    borderRadius: 999,
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderWidth: 1,
    borderColor: C.border,
  },
  chipOn: { backgroundColor: C.primary, borderColor: C.primary },
  chipText: { fontSize: 12, fontWeight: "800", color: C.text },
  chipTextOn: { color: C.white },
  statsRow: { flexDirection: "row", gap: 8, marginBottom: 12 },
  stat: {
    flex: 1,
    backgroundColor: C.white,
    borderRadius: 14,
    padding: 12,
    alignItems: "center",
    borderWidth: 1,
    borderColor: C.border,
  },
  statVal: { fontWeight: "900", color: C.primary, fontSize: 16 },
  statLabel: { fontSize: 10, color: C.muted, marginTop: 2, fontWeight: "700" },
  checkRow: { flexDirection: "row", alignItems: "center", gap: 8, marginTop: 8 },
  checkText: { flex: 1, fontSize: 13, fontWeight: "600", color: C.text },
  linkText: { color: C.primary, fontWeight: "800", fontSize: 13 },
  btn: {
    backgroundColor: C.primary,
    borderRadius: 14,
    paddingVertical: 13,
    paddingHorizontal: 16,
    alignItems: "center",
    marginTop: 12,
  },
  btnText: { color: C.white, fontWeight: "900" },
  secondary: {
    borderRadius: 14,
    paddingVertical: 12,
    paddingHorizontal: 14,
    borderWidth: 1,
    borderColor: C.border,
    backgroundColor: C.white,
    alignItems: "center",
    marginTop: 8,
  },
  secondaryText: { fontWeight: "800", color: C.text },
  input: {
    backgroundColor: C.light,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: C.border,
    padding: 12,
    color: C.text,
    marginTop: 8,
  },
  row: { flexDirection: "row", flexWrap: "wrap", gap: 8, marginTop: 10 },
  rowBetween: { flexDirection: "row", justifyContent: "space-between", gap: 8 },
  linkCard: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    backgroundColor: C.white,
    borderRadius: 16,
    padding: 14,
    marginBottom: 8,
    borderWidth: 1,
    borderColor: C.border,
  },
  linkIcon: {
    width: 40,
    height: 40,
    borderRadius: 12,
    backgroundColor: C.light,
    alignItems: "center",
    justifyContent: "center",
  },
  section: { fontSize: 15, fontWeight: "800", color: C.text, marginTop: 10, marginBottom: 8 },
  badge: {
    fontSize: 10,
    fontWeight: "800",
    textTransform: "uppercase",
    color: C.primary,
    backgroundColor: C.light,
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 999,
    overflow: "hidden",
  },
  mini: {
    backgroundColor: C.light,
    borderRadius: 10,
    paddingHorizontal: 8,
    paddingVertical: 6,
  },
  miniText: { fontSize: 11, fontWeight: "800", color: C.primary },
  msg: { marginTop: 12, color: C.primary, fontWeight: "700", lineHeight: 18 },
});
