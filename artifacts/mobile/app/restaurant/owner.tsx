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
import { ModuleReviewBanner } from "@/components/ModuleReviewBanner";
import { useAuth } from "@/context/AuthContext";
import { useLanguage } from "@/context/LanguageContext";
import { getCanonicalRole } from "@/lib/adminAccess";
import {
  deleteDishModel,
  fetchDishModels,
  fetchOwnerStats,
  fetchRestaurantOrders,
  fetchRestaurants,
  formatMoney,
  patchOrderStatus,
  setDishAvailability,
  statusLabel,
  updateFoodTruckLocation,
  updateRestaurant,
  type DishModel,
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

function identityStepState(r: Restaurant): {
  ok: boolean;
  pending: boolean;
  label: string;
} {
  const status = String(r.identityStatus || "").toLowerCase();
  // Owner progress: submitted docs count as done; Super Admin still verifies before public publish.
  if (status === "verified") {
    return { ok: true, pending: false, label: "Identity verified" };
  }
  if (status === "pending_review" || status === "under_review" || status === "processing") {
    return { ok: true, pending: true, label: "Identity under review" };
  }
  if (status === "rejected") {
    return { ok: false, pending: false, label: "Identity rejected — resubmit" };
  }
  return { ok: false, pending: false, label: "Identity verified" };
}

function publishChecklist(r: Restaurant) {
  const hasImage = !!(r.logoUrl || r.coverUrl);
  const hasPhone = phoneOk(r.phone) || phoneOk(r.whatsapp);
  const identity = identityStepState(r);
  const safetyOk = !!r.foodSafetyCompleted;
  return [
    { key: "image", ok: hasImage, label: "Logo or cover photo", pending: false },
    { key: "phone", ok: hasPhone, label: "Valid business phone", pending: false },
    { key: "identity", ok: identity.ok, label: identity.label, pending: identity.pending },
    { key: "safety", ok: safetyOk, label: "Food safety completed", pending: false },
    { key: "profile", ok: !!(r.name && r.city && r.country), label: "Complete profile", pending: false },
  ];
}

export default function RestaurantOwnerScreen() {
  const { user } = useAuth();
  return <AccountView key={user?.id ?? "guest"} />;
}

function AccountView() {
  const { t } = useLanguage();
  const { token, user } = useAuth();
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const params = useLocalSearchParams<{ rid?: string }>();
  const ridParam = Number(params.rid) || 0;

  const [mine, setMine] = useState<Restaurant[]>([]);
  const [orders, setOrders] = useState<Order[]>([]);
  const [dishes, setDishes] = useState<DishModel[]>([]);
  const [catalogId,setCatalogId] = useState<number>();
  const [catalogFailed,setCatalogFailed] = useState(false);
  const generation=React.useRef(0);
  React.useEffect(()=>{
    setMine([]);setDishes([]);setCatalogId(undefined);setCatalogFailed(false);
    setStats(null);setOrders([]);
  },[token,ridParam]);
  const [stats, setStats] = useState<OwnerStats | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [publishing, setPublishing] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);
  const [truckLabel, setTruckLabel] = useState("");
  const [busyDishId, setBusyDishId] = useState<number | null>(null);

  // Prefer explicit rid. Never silently swap when multiple restaurants exist.
  const active = useMemo(() => {
    if (ridParam > 0) return mine.find((r) => r.id === ridParam) ?? null;
    if (mine.length === 1) return mine[0] ?? null;
    return null;
  }, [mine, ridParam]);
  const checklist = useMemo(() => (active ? publishChecklist(active) : []), [active]);
  const checklistReady = checklist.every((c) => c.ok);
  const isPublished = String(active?.status || "").toLowerCase() === "published";
  const isSubmitted = ["submitted", "under_review"].includes(String(active?.status || "").toLowerCase());

  const openIdentity = useCallback(
    (restaurant: Restaurant, nextStep: "owner" | "food-safety" = "owner") => {
      router.push({
        pathname: "/restaurant/owner/identity",
        params: { rid: String(restaurant.id), next: nextStep },
      } as any);
    },
    [router],
  );

  const load = useCallback(async () => {
    const request=++generation.current;
    setMsg(null);
    try {
      const list = await fetchRestaurants({ mine: true }, { token });
      if(request!==generation.current)return;
      setMine(list);
      const current =
        ridParam > 0
          ? list.find((r) => r.id === ridParam) ?? null
          : list.length === 1
            ? list[0]
            : null;
      if (current) {
        const [statsResult, ordersResult, catalogResult] = await Promise.allSettled([
          fetchOwnerStats(current.id, {token}),
          fetchRestaurantOrders({restaurantId:current.id},{token}),
          fetchDishModels(current.id,{token}),
        ]);
        if(request!==generation.current)return;
        if(statsResult.status==="fulfilled")setStats(statsResult.value);
        if(ordersResult.status==="fulfilled")setOrders(ordersResult.value.slice(0,8));
        if(statsResult.status==="rejected" || ordersResult.status==="rejected")setMsg(t("restaurant_loadError"));
        setCatalogFailed(catalogResult.status==="rejected");
        if(catalogResult.status==="fulfilled"){
          setCatalogId(current.id);
          setDishes(catalogResult.value);
        }
      } else {
        setStats(null);
        setOrders([]);
        setDishes([]);
      }
    } catch (e: any) {
      if(request!==generation.current)return;
      setCatalogFailed(true);
      setMsg(e?.message || t("restaurant_loadError") || "Could not load dashboard");
    }
  }, [token, ridParam, t]);

  useFocusEffect(
    useCallback(() => {
      let live=true;
      void load().finally(()=>{if(live)setLoading(false)});
      return ()=>{live=false;generation.current++};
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

  function confirmDeleteDish(dish: DishModel) {
    if (!active || !token) return;
    Alert.alert(
      t("restaurant_deleteMenuItem") || "Delete dish?",
      dish.name,
      [
        { text: t("common_cancel") || "Cancel", style: "cancel" },
        {
          text: t("common_delete") || "Delete",
          style: "destructive",
          onPress: () => {
            void (async () => {
              setBusyDishId(dish.id);
              try {
                await deleteDishModel(active.id, dish.id, { token });
                setDishes((prev) => prev.filter((d) => d.id !== dish.id));
              } catch (e: any) {
                Alert.alert(t("common_error") || "Error", e?.message || "Delete failed");
              } finally {
                setBusyDishId(null);
              }
            })();
          },
        },
      ],
    );
  }

  async function toggleDishAvailable(dish: DishModel) {
    if (!active || !token) return;
    setBusyDishId(dish.id);
    try {
      const next = !dish.defaultAvailable;
      const updated = await setDishAvailability(active.id, dish.id, next, { token });
      setDishes((prev) => prev.map((d) => (d.id === dish.id ? { ...d, ...updated, defaultAvailable: next } : d)));
    } catch (e: any) {
      Alert.alert(t("common_error") || "Error", e?.message || t("restaurant_updateErrorLabel"));
    } finally {
      setBusyDishId(null);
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

  const isSuperAdmin = getCanonicalRole(user as any) === "superadmin";
  const openNow = !!(active && !active.temporarilyClosed);

  const currentStats = stats?.restaurantId === active?.id ? stats : null;
  const counts = currentStats?.orders;
  const orderCount = counts
    ? counts.new + counts.preparing + counts.ready + counts.outForDelivery
    : null;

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
            onPress={() =>
              active
                ? router.push(`/restaurant/owner/orders?rid=${active.id}` as any)
                : router.push("/restaurant/add" as any)
            }
            accessibilityLabel={t("notifications_title") || "Notifications"}
          >
            <Ionicons name="notifications-outline" size={24} color={C.white} />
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
        contentContainerStyle={{ padding: 14, paddingBottom: 88 + insets.bottom }}
      >
        <Text style={styles.note}>{t("restaurant_freeLaunchNote")}</Text>
        <Text style={styles.policy}>{t("restaurant_deliveryManagedByBusiness")}</Text>

        {loading ? (
          <ActivityIndicator color={C.primary} style={{ marginTop: 24 }} />
        ) : catalogFailed && !active ? (
          <Pressable style={styles.card} onPress={()=>void load()}><Text>{t("restaurant_dishRetry")}</Text></Pressable>
        ) : !active && mine.length > 1 ? (
          <View style={styles.card} testID="restaurant-owner-pick-restaurant">
            <Text style={styles.title}>
              {t("restaurant_selectRestaurant") || "Select a restaurant"}
            </Text>
            <Text style={styles.muted}>
              {t("restaurant_selectRestaurantHint") ||
                "You manage multiple restaurants — choose which one to open."}
            </Text>
            {mine.map((r) => (
              <Pressable
                key={r.id}
                style={[styles.btn, { marginTop: 8 }]}
                onPress={() =>
                  router.setParams({ rid: String(r.id) })
                }
              >
                <Text style={styles.btnText}>{r.name}</Text>
              </Pressable>
            ))}
          </View>
        ) : !active ? (
          <View style={styles.card} testID="restaurant-owner-empty">
            <Text style={styles.title}>{t("restaurant_myRestaurant") || "My restaurant"}</Text>
            <Text style={styles.muted}>{t("restaurant_emptyTitle")}</Text>
            <Pressable
              style={styles.btn}
              onPress={() => router.push("/restaurant/add" as any)}
              testID="restaurant-owner-add-restaurant"
              accessibilityLabel={t("restaurant_addRestaurant") || "Add Restaurant"}
            >
              <Text style={styles.btnText}>
                {t("restaurant_addRestaurant") || "+ Ajouter un restaurant"}
              </Text>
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

            {!isPublished && !checklistReady ? (
              <View style={styles.nextStepsCard} testID="restaurant-owner-next-steps">
                <Text style={styles.nextStepsTitle}>
                  {t("restaurant_nextStepsTitle") || "Finish verification to go live"}
                </Text>
                <Text style={styles.muted}>
                  {t("restaurant_nextStepsBody") ||
                    "Identity and food safety must be completed before Super Admin can publish your restaurant."}
                </Text>
                {checklist
                  .filter((c) => !c.ok)
                  .slice(0, 3)
                  .map((c) => (
                    <Text key={c.key} style={styles.nextStepsItem}>
                      • {c.label}
                    </Text>
                  ))}
                <Pressable
                  style={styles.btn}
                  testID="restaurant-owner-next-steps-cta"
                  onPress={() => {
                    const identityMissing = checklist.some((c) => c.key === "identity" && !c.ok);
                    const safetyMissing = checklist.some((c) => c.key === "safety" && !c.ok);
                    const imageMissing = checklist.some((c) => c.key === "image" && !c.ok);
                    if (identityMissing) {
                      openIdentity(active, "food-safety");
                      return;
                    }
                    if (safetyMissing) {
                      router.push({
                        pathname: "/restaurant/owner/food-safety",
                        params: { rid: String(active.id) },
                      } as any);
                      return;
                    }
                    if (imageMissing) {
                      router.push({
                        pathname: "/restaurant/owner/settings",
                        params: { rid: String(active.id) },
                      } as any);
                      return;
                    }
                    router.push({
                      pathname: "/restaurant/owner/settings",
                      params: { rid: String(active.id) },
                    } as any);
                  }}
                >
                  <Text style={styles.btnText}>
                    {checklist.some((c) => c.key === "identity" && !c.ok)
                      ? t("restaurant_completeIdentity") || "Complete identity verification"
                      : checklist.some((c) => c.key === "safety" && !c.ok)
                        ? t("restaurant_completeFoodSafety") || "Complete food safety quiz"
                        : t("restaurant_completeProfile") || "Complete required profile"}
                  </Text>
                </Pressable>
              </View>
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
                    {active.city}, {active.country} · {statusLabel(active.businessType || "restaurant", t)}
                  </Text>
                  <View style={styles.badgeRow}>
                    <StatusBadge
                      active={isPublished}
                      label={statusLabel(isSubmitted ? "submitted" : active.status, t)}
                    />
                    <StatusBadge
                      active={
                        ["verified", "pending_review", "under_review", "processing"].includes(
                          String(active.identityStatus).toLowerCase(),
                        )
                      }
                      label={
                        String(active.identityStatus).toLowerCase() === "verified"
                          ? t("restaurant_identityVerified") || "ID verified"
                          : ["pending_review", "under_review", "processing"].includes(
                                String(active.identityStatus).toLowerCase(),
                              )
                            ? t("restaurant_identityUnderReview") || "ID under review"
                            : t("restaurant_identityUnverified") || "ID unverified"
                      }
                    />
                  </View>
                </View>
              </View>

              <ModuleReviewBanner
                status={active.status}
                reviewStatus={active.reviewStatus}
                autoApproveAt={active.autoApproveAt}
                rejectionReason={active.rejectionReason}
                testID="restaurant-owner-review-banner"
              />

              <View style={styles.openRow}>
                <View>
                  <Text style={styles.openLabel}>{t(openNow ? "restaurant_ownerOpenLabel" : "restaurant_ownerClosedLabel")}</Text>
                  <Text style={styles.muted}>{t("restaurant_ownerOpenHint")}</Text>
                </View>
                <Switch
                  value={openNow}
                  onValueChange={(v) => void toggleOpen(v)}
                  trackColor={{ false: "#D1D5DB", true: "#86EFAC" }}
                  thumbColor={openNow ? C.primary : "#F3F4F6"}
                />
              </View>
            </View>

            <View style={styles.ownerIntro}>
              <View style={styles.ownerIntroIcon}>
                <Ionicons name="restaurant-outline" size={22} color={C.white} />
              </View>
              <View style={{ flex: 1 }}>
                <Text style={styles.ownerIntroTitle}>{t("restaurant_brand") || "Flexa Restaurant"}</Text>
                <Text style={styles.ownerIntroSub}>
                  {t("restaurant_manageYourRestaurant") || "Manage your restaurant space"}
                </Text>
              </View>
            </View>

            <View style={styles.shortcuts}>
              {[
                { key: "dishes", icon: "restaurant-outline" as const, label: t("restaurant_menu") || "Menu" },
                { key: "orders", icon: "bag-handle-outline" as const, label: t("restaurant_orders") || "Orders" },
                { key: "reservations", icon: "calendar-outline" as const, label: t("restaurant_reservations") || "Reservations" },
                { key: "preview", icon: "eye-outline" as const, label: t("restaurant_preview") || "Preview" },
                { key: "settings", icon: "settings-outline" as const, label: t("restaurant_settings") || "Settings" },
              ].map((item) => (
                <Pressable
                  key={item.key}
                  style={styles.shortcut}
                  onPress={() => {
                    if (item.key === "preview") {
                      router.push(`/restaurant/${active.id}` as any);
                      return;
                    }
                    router.push(`/restaurant/owner/${item.key}?rid=${active.id}` as any);
                  }}
                >
                  <Ionicons name={item.icon} size={20} color={C.primary} />
                  <Text style={styles.shortcutText} numberOfLines={2} adjustsFontSizeToFit>{item.label}</Text>
                </Pressable>
              ))}
            </View>

            <View style={styles.sectionRow}>
              <Text style={styles.section}>{t("restaurant_todaySummary") || "Today's summary"}</Text>
              <Pressable onPress={() => router.push(`/restaurant/owner/orders?rid=${active.id}` as any)}>
                <Text style={styles.linkText}>{t("restaurant_viewReport") || "View report →"}</Text>
              </Pressable>
            </View>
            <View style={styles.statsRow}>
              <View style={styles.stat}>
                <Ionicons name="bag-handle-outline" size={18} color={C.gold} />
                <Text style={styles.statVal}>{orderCount ?? "—"}</Text>
                <Text style={styles.statLabel}>{t("restaurant_orders") || "Orders"}</Text>
              </View>
              <View style={styles.stat}>
                <Ionicons name="calendar-outline" size={18} color={C.primary} />
                <Text style={styles.statVal}>{currentStats?.reservations?.pending ?? "—"}</Text>
                <Text style={styles.statLabel}>{t("restaurant_pendingBookings")}</Text>
              </View>
              <View style={styles.stat}>
                <Ionicons name="star-outline" size={18} color={C.gold} />
                <Text style={styles.statVal}>
                  {currentStats?.avgRating
                    ? Number(currentStats?.avgRating).toFixed(1)
                    : (active.avgRating ? Number(active.avgRating).toFixed(1) : "—")}
                </Text>
                <Text style={styles.statLabel}>{t("restaurant_rating") || "Rating"}</Text>
              </View>
            </View>

            <View style={styles.menuHeading}>
              <View style={{ flex: 1 }}>
                <Text style={styles.section}>{t("restaurant_menuManagement") || "Menu management"}</Text>
                <Text style={styles.muted}>
                  {t("restaurant_manageMenuDescription") || "Add, edit, or remove your dishes."}
                </Text>
              </View>
              <Pressable
                testID="restaurant-add-dish"
                style={styles.addDishBtn}
                onPress={() => router.push(`/restaurant/owner/dishes?rid=${active.id}` as any)}
              >
                <Ionicons name="add" size={18} color={C.white} />
                <Text style={styles.addDishText}>{t("restaurant_addMenuItem") || "Add a dish"}</Text>
              </Pressable>
            </View>

            <Pressable accessibilityRole="button" style={[styles.linkCard,{marginBottom:12}]} onPress={()=>router.push(`/restaurant/owner/menu?rid=${active.id}` as any)}>
              <Ionicons name="calendar-outline" size={22} color={C.primary}/>
              <Text style={[styles.title,{flex:1}]}>{t("restaurant_dailyMenu")}</Text>
              <Ionicons name="chevron-forward" size={18} color={C.primary}/>
            </Pressable>
            {catalogFailed && <Pressable style={styles.card} onPress={()=>void load()}><Text>{t("restaurant_dishRetry")}</Text></Pressable>}
            {catalogId !== active.id ? (catalogFailed ? null : <ActivityIndicator/>) : dishes.length === 0 ? (
              <Pressable
                style={styles.emptyMenu}
                onPress={() => router.push(`/restaurant/owner/dishes?rid=${active.id}` as any)}
              >
                <Ionicons name="restaurant-outline" size={28} color={C.primary} />
                <Text style={styles.title}>{t("restaurant_addFirstMenuItem") || "Add your first dish"}</Text>
              </Pressable>
            ) : (
              dishes.map((dish) => (
                <View key={dish.id} style={styles.dishCard}>
                  <FoodImage uri={dish.photos?.[0]} style={styles.dishImg} />
                  <View style={{ flex: 1, minWidth: 0, gap: 3 }}>
                    <Text style={styles.title} numberOfLines={2}>{dish.name}</Text>
                    {dish.description ? (
                      <Text style={styles.muted} numberOfLines={1}>{dish.description}</Text>
                    ) : null}
                    <Text style={styles.dishPrice}>{formatMoney(dish.price, dish.currency || "USD")}</Text>
                    <StatusBadge
                      active={dish.defaultAvailable !== false}
                      label={
                        dish.defaultAvailable !== false
                          ? (t("common_available") || "Available")
                          : (t("common_unavailable") || "Unavailable")
                      }
                    />
                  </View>
                  <View style={{ flexDirection: "row", justifyContent: "flex-end", width: "100%" }}>
                  <Pressable
                    hitSlop={2}
                    accessibilityRole="button"
                    style={{minHeight:44,flex:1,flexDirection:"row",alignItems:"center",justifyContent:"center",gap:6,borderRadius:12,backgroundColor:C.primary}}
                    disabled={busyDishId === dish.id}
                    accessibilityLabel={t("restaurant_editTemplate")}
                    onPress={() => router.push(`/restaurant/owner/dishes?rid=${active.id}&edit=${dish.id}` as any)}
                  >
                    <Ionicons name="create-outline" size={18} color="white" /><Text style={{color:"white",fontWeight:"800",flexShrink:1}}>{t("restaurant_editTemplate")}</Text>
                  </Pressable>
                  <Pressable
                    hitSlop={2}
                    accessibilityRole="button"
                    style={styles.iconBtn}
                    disabled={busyDishId === dish.id}
                    accessibilityLabel={t(dish.defaultAvailable ? "restaurant_dishUnpublish" : "restaurant_dishPublish")}
                    onPress={() => void toggleDishAvailable(dish)}
                  >
                    <Ionicons
                      name={dish.defaultAvailable === false ? "eye-off-outline" : "eye-outline"}
                      size={18}
                      color={C.muted}
                    />
                  </Pressable>
                  <Pressable
                    hitSlop={2}
                    accessibilityRole="button"
                    style={styles.iconBtn}
                    disabled={busyDishId === dish.id}
                    accessibilityLabel={t("restaurant_deleteTemplate")}
                    onPress={() => confirmDeleteDish(dish)}
                  >
                    {busyDishId === dish.id ? (
                      <ActivityIndicator size="small" color={C.danger} />
                    ) : (
                      <Ionicons name="trash-outline" size={18} color={C.danger} />
                    )}
                  </Pressable>
                  </View>
                </View>
              ))
            )}

            <View style={styles.settingsGrid}>
              {[
                {
                  key: "settings",
                  icon: "time-outline" as const,
                  title: t("restaurant_businessHours") || "Business hours",
                  body: t("restaurant_hoursManage") || "Hours & delivery",
                },
                {
                  key: "settings",
                  icon: "bicycle-outline" as const,
                  title: t("restaurant_delivery") || "Delivery",
                  body: active.deliveryAvailable
                    ? (t("common_available") || "Available")
                    : (t("common_unavailable") || "Unavailable"),
                },
                {
                  key: "identity",
                  icon: "id-card-outline" as const,
                  title: t("restaurant_identityVerification") || "Identity verification",
                  body: active.identityStatus || "—",
                },
                {
                  key: "food-safety",
                  icon: "shield-checkmark-outline" as const,
                  title: t("restaurant_foodSafety") || "Food safety",
                  body: active.foodSafetyCompleted
                    ? (t("restaurant_compliant") || "Completed")
                    : (t("restaurant_incomplete") || "Incomplete"),
                },
              ].map((tile, idx) => (
                <Pressable
                  key={`${tile.key}-${idx}`}
                  style={styles.settingCard}
                  onPress={() => router.push(`/restaurant/owner/${tile.key}?rid=${active.id}` as any)}
                >
                  <Ionicons name={tile.icon} size={20} color={C.primary} />
                  <View style={{ flex: 1 }}>
                    <Text style={styles.settingTitle}>{tile.title}</Text>
                    <Text style={styles.muted}>{tile.body}</Text>
                  </View>
                  <Ionicons name="chevron-forward" size={16} color={C.muted} />
                </Pressable>
              ))}
            </View>

            {!isPublished ? (
              <View style={styles.card}>
                <Text style={styles.title}>{t("restaurant_publishChecklist") || "Publication checklist"}</Text>
                {checklist.map((c) => (
                  <View key={c.key} style={styles.checkRow}>
                    <Ionicons
                      name={
                        c.pending
                          ? "time-outline"
                          : c.ok
                            ? "checkmark-circle"
                            : "ellipse-outline"
                      }
                      size={18}
                      color={c.ok ? C.primary : C.muted}
                    />
                    <Text style={[styles.checkText, !c.ok && { color: C.muted }]}>
                      {c.key === "identity" && c.pending
                        ? t("restaurant_identityUnderReview") || c.label
                        : c.key === "identity" && !c.ok && String(active.identityStatus).toLowerCase() === "rejected"
                          ? t("restaurant_identityRejectedResubmit") || c.label
                          : c.label}
                    </Text>
                    {!c.ok && (c.key === "identity" || c.key === "safety") ? (
                      <Pressable
                        onPress={() => {
                          if (c.key === "identity") openIdentity(active, "owner");
                          else {
                            router.push({
                              pathname: "/restaurant/owner/food-safety",
                              params: { rid: String(active.id) },
                            } as any);
                          }
                        }}
                      >
                        <Text style={styles.linkText}>{t("restaurant_fixLabel")}</Text>
                      </Pressable>
                    ) : null}
                    {!c.ok && c.key === "image" ? (
                      <Pressable
                        onPress={() =>
                          router.push({
                            pathname: "/restaurant/owner/settings",
                            params: { rid: String(active.id) },
                          } as any)
                        }
                      >
                        <Text style={styles.linkText}>{t("restaurant_fixLabel")}</Text>
                      </Pressable>
                    ) : null}
                  </View>
                ))}
                <Pressable
                  style={[
                    styles.btn,
                    (publishing || (isSubmitted && checklistReady)) && { opacity: 0.55 },
                  ]}
                  disabled={publishing || (isSubmitted && checklistReady)}
                  onPress={() => {
                    if (!checklistReady) {
                      const identityMissing = checklist.some((c) => c.key === "identity" && !c.ok);
                      const safetyMissing = checklist.some((c) => c.key === "safety" && !c.ok);
                      if (identityMissing) {
                        openIdentity(active, "owner");
                        return;
                      }
                      if (safetyMissing) {
                        router.push({
                          pathname: "/restaurant/owner/food-safety",
                          params: { rid: String(active.id) },
                        } as any);
                        return;
                      }
                      Alert.alert(
                        t("restaurant_publishBlocked") || "Cannot submit yet",
                        checklist
                          .filter((c) => !c.ok)
                          .map((m) => `• ${m.label}`)
                          .join("\n"),
                      );
                      return;
                    }
                    void submitForReview();
                  }}
                  testID="restaurant-owner-submit-cta"
                >
                  {publishing ? (
                    <ActivityIndicator color={C.white} />
                  ) : (
                    <Text style={styles.btnText}>
                      {!checklistReady
                        ? t("restaurant_completeNextStep") || "Complete next required step"
                        : isSubmitted
                          ? t("restaurant_awaitingApproval") || "Awaiting admin approval"
                          : t("restaurant_submitForReview") || "Submit for review"}
                    </Text>
                  )}
                </Pressable>
                <Text style={[styles.muted, { marginTop: 8 }]}>
                  {t("restaurant_submittedForReview") ||
                    "Public listing goes live after automatic approval (~5 minutes), once your country is enabled."}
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

            {OWNER_LINKS.filter(l=>l.path!=="menu").map((l) => (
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
                    <Text style={styles.badge}>{statusLabel(o.status, t)}</Text>
                  </View>
                  <Text style={styles.muted}>
                    {formatMoney(o.total, o.currency)} · {t(o.fulfillment === "delivery" ? "restaurant_delivery" : "restaurant_pickup")}
                  </Text>
                  <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.row}>
                    {["confirmed", "preparing", "ready_for_pickup", "out_for_delivery", "completed"].map((s) => (
                      <Pressable key={s} style={styles.mini} onPress={() => void setStatus(o.id, s)}>
                        <Text style={styles.miniText}>{t("restaurant_action_" + s)}</Text>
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

      {active ? (
        <View style={[styles.bottomNav, { paddingBottom: Math.max(8, insets.bottom) }]}>
          {[
            { key: "dashboard", icon: "home-outline" as const, label: t("restaurant_dashboard") || "Dashboard" },
            { key: "orders", icon: "bag-handle-outline" as const, label: t("restaurant_orders") || "Orders" },
            { key: "dishes", icon: "restaurant-outline" as const, label: t("restaurant_menu") || "Menu" },
            { key: "reservations", icon: "calendar-outline" as const, label: t("restaurant_reservations") || "Reservations" },
            { key: "settings", icon: "settings-outline" as const, label: t("restaurant_settings") || "Settings" },
          ].map((item) => {
            const activeTab = item.key === "dashboard";
            return (
              <Pressable
                key={item.key}
                style={styles.bottomItem}
                onPress={() => {
                  if (item.key === "dashboard") return;
                  router.push(`/restaurant/owner/${item.key}?rid=${active.id}` as any);
                }}
              >
                <Ionicons name={item.icon} size={22} color={activeTab ? C.primary : C.muted} />
                <Text
                  style={[styles.bottomLabel, activeTab && { color: C.primary, fontWeight: "800" }]}
                  numberOfLines={1}
                >
                  {item.label}
                </Text>
              </Pressable>
            );
          })}
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: C.background },
  touchTarget: { width: 48, height: 48, alignItems: "center", justifyContent: "center" },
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
  nextStepsCard: {
    backgroundColor: "#ECFDF5",
    borderRadius: 16,
    borderWidth: 1,
    borderColor: "#A7F3D0",
    padding: 14,
    marginBottom: 12,
    gap: 8,
  },
  nextStepsTitle: { fontSize: 16, fontWeight: "900", color: C.ink },
  nextStepsItem: { fontSize: 13, fontWeight: "600", color: C.ink },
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
  statLabel: { fontSize: 12, color: C.muted, marginTop: 2, fontWeight: "700" },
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
  ownerIntro: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    backgroundColor: C.primary,
    borderRadius: 16,
    padding: 14,
    marginBottom: 12,
  },
  ownerIntroIcon: {
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: "rgba(255,255,255,0.2)",
    alignItems: "center",
    justifyContent: "center",
  },
  ownerIntroTitle: { color: C.white, fontSize: 18, fontWeight: "800" },
  ownerIntroSub: { color: "#E1F3E7", fontSize: 12, marginTop: 2 },
  shortcuts: { flexDirection: "row", flexWrap: "wrap", gap: 6, marginBottom: 12 },
  shortcut: {
    flexGrow: 1,
    flexBasis: "30%",
    minHeight: 64,
    borderRadius: 12,
    backgroundColor: C.white,
    borderWidth: 1,
    borderColor: C.border,
    alignItems: "center",
    justifyContent: "center",
    gap: 4,
    padding: 4,
  },
  shortcutText: { fontSize: 10, fontWeight: "700", color: C.text, textAlign: "center" },
  sectionRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    marginBottom: 4,
  },
  menuHeading: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    marginTop: 8,
    marginBottom: 10,
  },
  addDishBtn: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
    backgroundColor: C.primary,
    borderRadius: 12,
    minHeight: 44,
    paddingHorizontal: 12,
  },
  addDishText: { color: C.white, fontWeight: "800", fontSize: 12 },
  emptyMenu: {
    backgroundColor: C.white,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: C.border,
    padding: 20,
    alignItems: "center",
    gap: 8,
    marginBottom: 12,
  },
  dishCard: {
    flexWrap: "wrap",
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    backgroundColor: C.white,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: C.border,
    padding: 9,
    marginBottom: 8,
  },
  dishImg: { width: 72, height: 72, borderRadius: 10 },
  dishPrice: { fontSize: 14, fontWeight: "800", color: C.primary },
  iconBtn: {
    width: 44,
    height: 44,
    alignItems: "center",
    justifyContent: "center",
  },
  settingsGrid: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 8,
    marginTop: 8,
    marginBottom: 12,
  },
  settingCard: {
    width: "48%",
    flexGrow: 1,
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    backgroundColor: C.white,
    borderRadius: 13,
    borderWidth: 1,
    borderColor: C.border,
    minHeight: 68,
    padding: 10,
  },
  settingTitle: { fontSize: 12, fontWeight: "800", color: C.text },
  miniText: { fontSize: 11, fontWeight: "800", color: C.primary },
  msg: { marginTop: 12, color: C.primary, fontWeight: "700", lineHeight: 18 },
  bottomNav: {
    flexDirection: "row",
    backgroundColor: C.white,
    borderTopWidth: 1,
    borderTopColor: C.border,
    paddingTop: 8,
  },
  bottomItem: {
    flex: 1,
    minHeight: 44,
    alignItems: "center",
    justifyContent: "center",
    gap: 3,
  },
  bottomLabel: { fontSize: 10, color: C.muted, fontWeight: "600" },
});
