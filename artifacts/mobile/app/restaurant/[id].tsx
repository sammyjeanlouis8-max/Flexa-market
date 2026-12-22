import {accessRevoked, mayUseDish, menuCalendar, displayMenuDate, servingHours} from "../../../../lib/restaurant/menuSafety";
import {resolveMediaUrl} from "@/lib/mediaUrl";
import { DishDetail } from "@/components/restaurant/DishDetail";
/**
 * Flexa Restaurant — Premium Pro Max customer restaurant + menu.
 * Real DigitalOcean API data only (no fake catalog).
 */
import { Ionicons } from "@expo/vector-icons";
import { useFocusEffect, useLocalSearchParams, useRouter } from "expo-router";
import React, { useCallback, useEffect, useMemo, useState } from "react";
import {
  ActivityIndicator, useColorScheme, useWindowDimensions,
  AppState,
  Alert,
  FlatList,
  Linking,
  KeyboardAvoidingView, Platform,
  Modal,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import {
  FlexaMarketLogoMark,
  FoodImage,
  IconButton,
  PremiumHeader,
  RestaurantProfileCard,
  StatusBadge,
} from "@/components/restaurant/premium/RestaurantPremium";
import { useAuth } from "@/context/AuthContext";
import { useMarketplace } from "@/context/MarketplaceContext";
import { useLanguage } from "@/context/LanguageContext";
import { blockUser, reportContent } from "@/lib/engagementApi";
import { getApiBase } from "@/lib/api";
import {
  fetchDailyMenu, reserveRestaurantDish,
  fetchDishComments,
  fetchDishOptions,
  fetchRestaurant,
  formatMoney,
  reportRestaurant,
  type DailyMenuItem,
  type DishComment,
  type DishOptionGroup,
  type Restaurant,
} from "@/lib/restaurantApi";
import {
  buildTelHref,
  buildWhatsAppHref,
  restaurantHasPublicLocation,
} from "@/lib/restaurantContact";
import {
  cartConflictsWithRestaurant,
  clearRestaurantCart,
  getRestaurantCart,
  upsertCartLine,
} from "@/lib/restaurantCart";
import { isFavorite, toggleFavorite } from "@/lib/restaurantFavorites";
import { C } from "@/lib/restaurantTheme";

type TabKey = "menu" | "info" | "reviews";

function formatHours(row: Restaurant,closed:string,unknown:string): string {
  const hours = row.hours || [];
  if (!hours.length) return unknown;
  const today = ["Sun","Mon","Tue","Wed","Thu","Fri","Sat"].indexOf(new Intl.DateTimeFormat("en-US",{weekday:"short",timeZone:row.timezone||"America/Port-au-Prince"}).format(new Date()));
  const slot = hours.find((h) => h.weekday === today);
  if (slot?.isClosed) return closed;
  if (!slot?.openTime || !slot.closeTime) return unknown;
  return `${slot.openTime} – ${slot.closeTime}`;
}

function publicAddress(row: Restaurant): string {
  if (String(row.businessType || "").toLowerCase() === "home_kitchen") {
    return row.publicPickupAddress || `${row.city}, ${row.country}`;
  }
  if (row.showPublicAddress && row.streetAddress) {
    return `${row.streetAddress}, ${row.city}`;
  }
  return row.publicPickupAddress || `${row.city}, ${row.country}`;
}

export default function RestaurantDetailScreen() {
  const { user } = useAuth();
  return <AccountView key={[user?.id, useLocalSearchParams<{id?:string}>().id].join(":")} />;
}

function AccountView() {
  const { t, lang } = useLanguage();
  const dark = useColorScheme() === "dark";
  const columns = useWindowDimensions().width >= 740 ? 3 : 2;
  const ink = dark ? "#f3faf7" : C.text;
  const muted = dark ? "#cbd5e1" : "#475569";
  const tx = (key: string, fallback: string) => {
    const value = t(key);
    return !value || value === key ? fallback : value;
  };
  const { token, user } = useAuth();
  const { country: marketCountry } = useMarketplace();
  const browseCountry = user?.country || marketCountry || "Haiti";
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { id, dish } = useLocalSearchParams<{ id: string; dish?: string }>();
  const restaurantId = Number(id);

  const [row, setRow] = useState<Restaurant | null>(null);
  const [chosenDate, setChosenDate] = useState("");
  const [loadedDate, setLoadedDate] = useState("");
  const dates = menuCalendar(row?.timezone);
  const day = chosenDate > dates[0] ? chosenDate : dates[0];
  const future = day > dates[0];
  const dateLabel = (date:string) => date === dates[0] ? t("restaurant_dishToday")
    : date === dates[1] ? t("restaurant_dishTomorrow") : displayMenuDate(date,lang);
  const heading = day === dates[0] ? t("restaurant_todaysMenu")
    : day === dates[1] ? t("restaurant_tomorrowsMenu") : dateLabel(day);
  const [items, setItems] = useState<DailyMenuItem[]>([]);
  const [detail,setDetail]=useState<number>();
  const [photoIndex,setPhotoIndex]=useState<number>();
  const photos = Array.from(new Set([row?.coverUrl, ...(row?.galleryPhotos ?? [])]
    .filter((src): src is string => !!src)));
  const selectedDish=items.find(i=>i.id===detail);
  const openedFromFeed = React.useRef<string | undefined>(undefined);
  useEffect(() => {
    if (!dish || !loadedDate || openedFromFeed.current === dish) return;
    openedFromFeed.current = dish;
    const requested = items.find(entry => entry.id === Number(dish));
    if (requested) setDetail(requested.id);
  }, [dish, loadedDate, items]);
  const sequence=React.useRef(0);
  const [menuReady,setMenuReady]=useState(false);
  const [menuFailed,setMenuFailed]=useState(false);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [fav, setFav] = useState(false);
  const [cartQty, setCartQty] = useState(0);
  const [cartTotal, setCartTotal] = useState(0);
  const [search, setSearch] = useState("");
  const [category, setCategory] = useState("all");
  const [tab, setTab] = useState<TabKey>("menu");
  const [pending, setPending] = useState<number | null>(null);

  const [reserveDay, setReserveDay] = useState("");
  const [fulfillment, setFulfillment] = useState<"pickup" | "delivery">("pickup");
  const [address, setAddress] = useState("");
  const [customQty,setCustomQty]=useState(1);
  const [customize, setCustomize] = useState<DailyMenuItem | null>(null);
  const [groups, setGroups] = useState<DishOptionGroup[]>([]);
  const [selected, setSelected] = useState<Record<number, number[]>>({});
  const [notes, setNotes] = useState("");
  const [comments, setComments] = useState<DishComment[]>([]);

  const account = React.useRef(0);
  const activeRequest = React.useRef<AbortController | null>(null);
  const refreshCart = useCallback(async () => {
    const session = account.current;
    const cart = await getRestaurantCart();
    if (session !== account.current) return;
    if (!cart || Number(cart.restaurantId) !== restaurantId) {
      setCartQty(0);
      setCartTotal(0);
      return;
    }
    setCartQty(cart.lines.reduce((s, l) => s + l.quantity, 0));
    setCartTotal(cart.lines.reduce((s, l) => s + l.price * l.quantity, 0));
  }, [restaurantId]);

  const load = useCallback(async () => {
    if (!Number.isFinite(restaurantId)) return;
    const request=++sequence.current;
    activeRequest.current?.abort();
    const controller = new AbortController();
    activeRequest.current = controller;
    const timeout = setTimeout(() => controller.abort(), 25000);
    try {
      const r=await fetchRestaurant(restaurantId,{token,country:browseCountry,signal:controller.signal});
      if(request!==sequence.current)return;
      setRow(r);setError(null);
      void fetchDishComments(restaurantId,{token}).then(rows=>{
        if(request===sequence.current)setComments(rows);
      }).catch(()=>{});
      try{
        const today = menuCalendar(r.timezone)[0];
        const requested = chosenDate > today ? chosenDate : today;
        const menu=await fetchDailyMenu(restaurantId,requested,{token,country:browseCountry,catalog:true,signal:controller.signal});
        if(request!==sequence.current)return;
        if (menu.menuDate !== requested) throw new Error("Unexpected menu date");
        setLoadedDate(requested);
        setItems(menu.items);setMenuReady(true);setMenuFailed(false);
        if (typeof menu.openNow === "boolean") setRow({...r, openNow:menu.openNow});
      } catch (e) {
        if (accessRevoked(e)) throw e;
        if (request === sequence.current) setMenuFailed(true);
      }
    }catch(e){
      if(request===sequence.current){
        if(accessRevoked(e)){setCustomize(null);setComments([]);setRow(null);setItems([]);setDetail(undefined);setMenuReady(false)}
        setError(t("restaurant_loadError"));
      }
    }finally{clearTimeout(timeout);if(request===sequence.current)setLoading(false)}
  }, [restaurantId,token,browseCountry,t,chosenDate]);

  useEffect(()=>{
    setItems([]);setRow(null);setPhotoIndex(undefined);setDetail(undefined);setLoading(true);setMenuReady(false);setMenuFailed(false);
    setCategory("all");setSearch("");setComments([]);
    setReserveDay("");setAddress("");setCustomize(null);setGroups([]);setPending(null);setCartQty(0);setCartTotal(0);
    const session = ++account.current;
    if(Number.isFinite(restaurantId))void isFavorite(restaurantId).then(value=>{
      if (session === account.current) setFav(value);
    });
    return () => { account.current = session + 1; };
  },[restaurantId,token,browseCountry]);

  useFocusEffect(useCallback(()=>{
    void load();void refreshCart();
    const listener=AppState.addEventListener("change",state=>{
      if(state==="active"){void load();void refreshCart()}
    });
    const timer = setInterval(() => {
      if (AppState.currentState === "active") void load();
    }, 90000);
    return ()=>{clearInterval(timer);listener.remove();sequence.current++;activeRequest.current?.abort()};
  },[load,refreshCart]));

  const categories = useMemo(() => {
    const map = new Map<string, number>();
    for (const item of items) {
      const key = (item.category || "Menu").trim() || "Menu";
      map.set(key, (map.get(key) || 0) + 1);
    }
    return Array.from(map.entries()).map(([name]) => ({ id: name, name }));
  }, [items]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return items.filter((item) => {
      const cat = (item.category || "Menu").trim() || "Menu";
      const categoryMatch = category === "all" || cat === category;
      const textMatch = `${item.name} ${item.description || ""}`.toLowerCase().includes(q);
      return categoryMatch && textMatch;
    });
  }, [items, category, search]);

  const isOpen = !!(row && !row.temporarilyClosed && (row.openNow ?? row.isOpenNow));
  const published = String(row?.status || "").toLowerCase() === "published";
  const isOwner = !!(user?.id && row?.ownerId && Number(user.id) === Number(row.ownerId));
  const currency = items[0]?.currency || "USD";
  const canPickup = (row?.fulfillment === "pickup" || row?.fulfillment === "both") && row.pickupAvailable !== false;
  const canDeliver = (row?.fulfillment === "both" || row?.fulfillment === "delivery")
    && row.deliveryAvailable !== false && !row.deliverySuspended && row.ownerManagedDelivery !== false;
  const canReserve = (dish: DailyMenuItem) => mayUseDish(dish, "reserve", {
    fresh: loadedDate === day && menuReady && !menuFailed && !error,
    open: false,
    reservations: !isOwner && future && published && !row?.temporarilyClosed && !!row?.acceptsReservations &&
      !!row.acceptsNextDayReservations && (canPickup || canDeliver),
  });
  const canOrder = (dish: DailyMenuItem) => mayUseDish(dish, "order", {
    fresh: loadedDate === day && !future && menuReady && !menuFailed && !error, open: !isOwner && isOpen && published,
  });
  const reservationContext = React.useRef({day,items,canReserve});
  reservationContext.current = {day,items,canReserve};
  const submitting = React.useRef(false);
  async function requestReservation(item: DailyMenuItem, quantity: number) {
    if (!canReserve(item) || submitting.current || !row) return;
    if (!token) { router.push("/auth/login" as any); return; }
    const session = account.current;
    submitting.current = true;
    setPending(item.id);
    try {
      const choices = item.dishModelId
        ? (await fetchDishOptions(row.id,item.dishModelId,{token,country:browseCountry})).filter(g => g.options.length)
        : [];
      if (session !== account.current) return;
      const current = reservationContext.current;
      const match = current.items.find(entry => entry.id === item.id);
      if (!match || current.day !== day || !current.canReserve(match) ||
          item.price !== match.price || item.currency !== match.currency || item.availableFrom !== match.availableFrom) {
        Alert.alert(t("restaurant_dishUnavailable"));
        return;
      }
      setGroups(choices);
      setCustomQty(quantity);
      setSelected({});
      setReserveDay(day);
      setAddress("");
      setFulfillment(canPickup ? "pickup" : "delivery");
      setNotes("");
      setCustomize(item);
    } catch {
      if (session === account.current) Alert.alert(t("restaurant_optionsFailed"));
    } finally {
      submitting.current = false;
      if (session === account.current) setPending(null);
    }
  }

  async function sendReservation(item: DailyMenuItem, optionIds: number[]) {
    const match = items.find(entry => entry.id === item.id);
    if (!token || !match || reserveDay !== day || !canReserve(match) || match.price !== item.price ||
        match.currency !== item.currency || match.availableFrom !== item.availableFrom ||
        match.dishModelId !== item.dishModelId || !(fulfillment === "pickup" ? canPickup : canDeliver)) {
      Alert.alert(t("restaurant_dishUnavailable"));
      return;
    }
    if (fulfillment === "delivery" && address.trim().length < 4) {
      Alert.alert(t("restaurant_reserveAddress"));
      return;
    }
    const session = account.current;
    setPending(item.id);
    try {
      const saved = await reserveRestaurantDish(restaurantId,token,{
        dailyMenuItemId:item.id, reservationDate:reserveDay, reservationTime:item.availableFrom,
        quantity:customQty, fulfillment, optionIds, notes:notes.trim(),
        deliveryAddress: fulfillment === "delivery" ? address.trim() : undefined,
      });
      if (session !== account.current) return;
      setCustomize(null);
      setAddress("");
      setReserveDay("");
      Alert.alert(t("restaurant_dishRequested"), reserveDay+" · #"+saved.id);
      void load();
    } catch {
      if (session === account.current) Alert.alert(t("common_error"),t("restaurant_reserveFailed"));
    } finally {
      if (session === account.current) setPending(null);
    }
  }
  const latest = React.useRef(items);
  latest.current = future || loadedDate !== day || menuFailed || error || !isOpen || !published ? [] : items;
  function stillAvailable(item: DailyMenuItem) {
    return latest.current.some(entry => entry.id === item.id && entry.price === item.price &&
      entry.currency === item.currency && entry.dishModelId === item.dishModelId && canOrder(entry));
  }

  async function addLine(
    item: DailyMenuItem,
    extras?: { quantity?:number; optionIds?: number[]; optionLabels?: string[]; priceDelta?: number; notes?: string },
  ) {
    if (!row) return;
    const session = account.current;
    if (!stillAvailable(item)) {
      Alert.alert(
        t("common_error") || "Unavailable",
        t("restaurant_soldOut") || "This dish is sold out.",
      );
      return;
    }
    if (await cartConflictsWithRestaurant(row.id)) {
      const replace = await new Promise<boolean>((resolve) => {
        Alert.alert(
          t("restaurant_replaceCartTitle") || "Replace cart?",
          t("restaurant_replaceCartBody")
            || "Your cart has items from another restaurant. Replace it?",
          [
            { text: t("common_cancel") || "Cancel", style: "cancel", onPress: () => resolve(false) },
            { text: t("common_continue") || "Replace", style: "destructive", onPress: () => resolve(true) },
          ],
        );
      });
      if (!replace || session !== account.current || !stillAvailable(item)) return;
      await clearRestaurantCart();
    }
    if (session !== account.current || !stillAvailable(item)) return;
    await upsertCartLine(
      { id: row.id, name: row.name },
      {
        dailyMenuItemId: item.id,
        name: item.name,
        price: item.price + (extras?.priceDelta || 0),
        currency: item.currency,
        quantity: extras?.quantity ?? 1,
        photo: item.photos?.[0] || null,
        optionIds: extras?.optionIds,
        optionLabels: extras?.optionLabels,
        notes: extras?.notes,
        mode: "order",
      },
      "add",
    );
    setCustomize(null);
    await refreshCart();
  }

  async function openCustomize(item: DailyMenuItem,quantity=1) {
    if (submitting.current) return;
    submitting.current=true;
    try { await prepareOrder(item,quantity); }
    finally { submitting.current=false; }
  }

  async function prepareOrder(item: DailyMenuItem,quantity:number) {
    const session = account.current;
    if (!stillAvailable(item)) {
      Alert.alert(
        t("common_error") || "Unavailable",
        t("restaurant_notOrderableNow") || "Not available right now.",
      );
      return;
    }
    if (!item.dishModelId || !row) {
      setPending(item.id);
      try {
        await addLine(item,{quantity});
      } finally {
        setPending(null);
      }
      return;
    }
    setPending(item.id);
    try {
      const g = (await fetchDishOptions(row.id, item.dishModelId, { token, country: browseCountry })).filter(group => group.options.length > 0);
      if (session !== account.current || !stillAvailable(item)) return;
      if (!g.length) {
        await addLine(item,{quantity});
        return;
      }
      setReserveDay("");
      setCustomQty(quantity);
      setCustomize(item);
      setGroups(g);
      const initial: Record<number, number[]> = {};
      for (const group of g) {
        initial[group.id] =
          group.required ? group.options.filter(o => !o.soldOut && !o.priceDelta).slice(0, Math.max(1,group.minSelect)).map(o => o.id) : [];
      }
      setSelected(initial);
      setNotes("");
    } catch {
      Alert.alert(t("restaurant_optionsFailed"));
    } finally {
      setPending(null);
    }
  }

  async function confirmCustomize() {
    if (!customize) return;
    for (const g of groups) {
      const picked = selected[g.id] || [];
      if (picked.length < Math.max(g.required ? 1 : 0, g.minSelect)) {
        Alert.alert(g.name, t("restaurant_requiredChoice"));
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
    if (submitting.current) return;
    submitting.current=true;
    try {
      if (reserveDay) {
        await sendReservation(customize, optionIds);
        return;
      }
      await addLine(customize, {
      quantity:customQty,
      optionIds,
      optionLabels,
      priceDelta,
      notes: notes.trim() || undefined,
    }); } finally { submitting.current=false; }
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

  async function onFavorite() {
    if (!Number.isFinite(restaurantId)) return;
    const next = await toggleFavorite(restaurantId);
    setFav(next.includes(restaurantId));
  }

  function onCall() {
    const href = buildTelHref(row?.phone || row?.whatsapp || "");
    if (!href) {
      Alert.alert(t("common_error") || "Unavailable", t("restaurant_noPhone") || "No phone listed.");
      return;
    }
    void Linking.openURL(href);
  }

  async function onMessage() {
    if (!row?.ownerId || isOwner) return;
    if (!token) {
      router.push("/auth/login" as any);
      return;
    }
    try {
      const res = await fetch(`${getApiBase()}/restaurants/${row.id}/conversations`, {
        method: "POST",
        headers: {
          Accept: "application/json",
          "Content-Type": "application/json",
          Authorization: `Bearer ${token}`,
        },
        body: "{}",
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || "Could not start chat");
      router.push(`/chat/${data.id}` as any);
    } catch (e: unknown) {
      const wa = buildWhatsAppHref(row.whatsapp || row.phone || "", `Hello ${row.name}`);
      if (wa) {
        void Linking.openURL(wa);
        return;
      }
      Alert.alert(
        t("restaurant_messageFailed") || "Message failed",
        e instanceof Error ? e.message : "Try again",
      );
    }
  }

  function onReportRestaurant() {
    if (!row || isOwner) return;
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
          text: t("restaurant_reportHygiene") || "Hygiene / unsafe food",
          onPress: () =>
            void reportRestaurant(row.id, { reason: "hygiene", details: "Customer report from restaurant page" }, { token })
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
        {
          text: t("restaurant_reportMisleading") || "Misleading photo / fraud",
          onPress: () =>
            void reportRestaurant(row.id, { reason: "misleading_photo", details: "Customer report from restaurant page" }, { token })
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
      t("restaurant_blockBody") || "You will no longer see this restaurant or their messages. Continue?",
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

  const listHeader = (
    <View>
      {row ? (
        <RestaurantProfileCard
          name={row.name}
          logoUrl={row.logoUrl}
          coverUrl={row.coverUrl ? resolveMediaUrl(row.coverUrl) : null}
          onOpenCover={() => setPhotoIndex(0)}
          address={publicAddress(row)}
          cuisine={(row.cuisineTags || []).join(" · ") || row.businessType || "Restaurant"}
          verified={row.identityStatus === "verified"}
          rating={row.avgRating != null && row.avgRating > 0 ? row.avgRating : null}
          reviewCount={row.ratingCount || 0}
          actions={
            isOwner ? (
              <View style={{ gap: 7 }} testID="restaurant-owner-manage">
                <IconButton
                  icon="restaurant-outline"
                  label={t("restaurant_addToDailyMenu") || "Add menu"}
                  onPress={() =>
                    router.push(`/restaurant/owner/menu?rid=${row.id}` as any)
                  }
                  filled
                />
                <IconButton
                  icon="create-outline"
                  label={t("restaurant_dishModels") || "Dishes"}
                  onPress={() =>
                    router.push(`/restaurant/owner/dishes?rid=${row.id}` as any)
                  }
                />
              </View>
            ) : (
              <View style={{ gap: 7 }}>
                <IconButton
                  icon="call-outline"
                  label={t("common_call") || "Call"}
                  onPress={onCall}
                  filled
                />
                <IconButton
                  icon="chatbubble-ellipses-outline"
                  label={t("common_message") || "Message"}
                  onPress={onMessage}
                />
              </View>
            )
          }
        />
      ) : null}

      {row && !!row.galleryPhotos?.length && photos.length > 0 && (
        <ScrollView horizontal showsHorizontalScrollIndicator={false}
          contentContainerStyle={{gap: 8, paddingHorizontal: 12, paddingVertical: 8}}>
          {photos.map((src,i) => (
            <Pressable key={src} accessibilityRole="imagebutton" accessibilityLabel={row.name + " " + (i + 1)}
              onPress={() => setPhotoIndex(i)}>
              <FoodImage uri={resolveMediaUrl(src)} style={{width:96,height:72,borderRadius:12}}/>
            </Pressable>
          ))}
        </ScrollView>
      )}
      {row ? (
        <View style={styles.serviceRow}>
          {row.deliveryAvailable !== false && row.ownerManagedDelivery !== false ? (
            <View style={styles.serviceCard}>
              <Ionicons name="bicycle-outline" size={22} color={C.primary} />
              <Text style={styles.serviceTitle}>{t("restaurant_deliveryAvailable") || "Delivery"}</Text>
            </View>
          ) : null}
          {row.pickupAvailable !== false ? (
            <View style={styles.serviceCard}>
              <Ionicons name="bag-handle-outline" size={22} color={C.primary} />
              <Text style={styles.serviceTitle}>{t("restaurant_pickup") || "Pickup"}</Text>
            </View>
          ) : null}
          <View style={styles.serviceCard}>
            <Ionicons name="time-outline" size={22} color={C.primary} />
            <Text style={styles.serviceTitle}>
              {isOpen ? t("restaurant_openNow") || "Open now" : t("restaurant_closed") || "Closed"}
            </Text>
            <Text style={styles.smallText}>{formatHours(row,t("restaurant_closed"),t("restaurant_businessHours"))}</Text>
          </View>
        </View>
      ) : null}

      <View style={styles.tabs}>
        {(
          [
            ["menu", t("restaurant_menu") || "Menu"],
            ["info", t("restaurant_information") || "Information"],
            ["reviews", t("restaurant_reviews") || "Reviews"],
          ] as const
        ).map(([key, label]) => (
          <Pressable
            key={key}
            style={[styles.tab, tab === key && styles.activeTab]}
            onPress={() => setTab(key)}
          >
            <Text style={[styles.tabText, tab === key && styles.activeTabText]}>{label}</Text>
          </Pressable>
        ))}
      </View>

      {tab === "menu" ? (
        <>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.categoryList}>
            {dates.map(date => (
              <Pressable key={date} accessibilityRole="button" accessibilityState={{selected: date === day}}
                style={[styles.category,{minHeight:44,backgroundColor:date===day?"#006934":C.white}]}
                onPress={()=>{
                  if (date === day) return;
                  sequence.current++;
                  activeRequest.current?.abort();
                  setItems([]); setMenuReady(false); setMenuFailed(false); setDetail(undefined);
                  setCategory("all"); setSearch(""); setChosenDate(date);
                }}>
                <Text style={[styles.categoryText,{color:date===day?"white":C.text}]}>{dateLabel(date)}</Text>
              </Pressable>
            ))}
          </ScrollView>
          <View style={styles.searchRow}>
            <View style={styles.searchBox}>
              <Ionicons name="search-outline" size={20} color={C.muted} />
              <TextInput
                value={search}
                onChangeText={setSearch}
                placeholder={t("restaurant_searchMenu") || "Search menu…"}
                placeholderTextColor={C.muted}
                style={styles.searchInput}
              />
            </View>
            <IconButton
              icon="options-outline"
              label={t("common_filters") || "Filters"}
              onPress={() => setCategory(category === "all" ? (categories[0]?.id || "all") : "all")}
            />
          </View>
          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            contentContainerStyle={styles.categoryList}
          >
            <Pressable
              onPress={() => setCategory("all")}
              style={[styles.category, category === "all" && styles.selectedCategory]}
            >
              <Ionicons
                name="restaurant-outline"
                size={20}
                color={category === "all" ? C.primary : C.text}
              />
              <Text style={styles.categoryText}>
                {(() => {
                  const label = t("common_all");
                  return !label || label === "common_all" ? "All" : label;
                })()}
              </Text>
            </Pressable>
            {categories.map((c) => (
              <Pressable
                key={c.id}
                onPress={() => setCategory(c.id)}
                style={[styles.category, category === c.id && styles.selectedCategory]}
              >
                <Ionicons
                  name="fast-food-outline"
                  size={20}
                  color={category === c.id ? C.primary : C.text}
                />
                <Text style={styles.categoryText} numberOfLines={2}>
                  {c.name}
                </Text>
              </Pressable>
            ))}
          </ScrollView>
          <View style={styles.sectionHeading}>
            <View style={styles.greenIndicator} />
            <Text style={[styles.sectionTitle,{color:ink}]}>
              {heading} {menuReady ? `(${filtered.length})` : ""}
            </Text>
          </View>
        </>
      ) : null}

      {tab === "info" && row ? (
        <View style={styles.infoCard}>
          <Text style={styles.infoTitle}>{t("restaurant_information") || "Information"}</Text>
          {row.description ? <Text style={styles.infoBody}>{row.description}</Text> : null}
          <Text style={styles.infoBody}>{publicAddress(row)}</Text>
          <Text style={styles.infoBody}>{formatHours(row,t("restaurant_closed"),t("restaurant_businessHours"))}</Text>
          <Text style={styles.infoMuted}>{t("restaurant_deliveryManagedByBusiness")}</Text>
          {restaurantHasPublicLocation(row) ? (
            <StatusBadge active label={t("restaurant_locationAvailable") || "Location available"} />
          ) : null}
          {!isOwner && row.ownerId ? (
            <View style={styles.safetyRow}>
              <Pressable
                testID="restaurant-report"
                style={styles.safetyBtn}
                onPress={onReportRestaurant}
              >
                <Text style={styles.safetyText}>{t("restaurant_report") || "Report"}</Text>
              </Pressable>
              <Pressable
                testID="restaurant-block"
                style={styles.safetyBtn}
                onPress={onBlockOwner}
              >
                <Text style={styles.safetyText}>{t("restaurant_block") || "Block"}</Text>
              </Pressable>
            </View>
          ) : null}
        </View>
      ) : null}

      {tab === "reviews" ? (
        <View style={styles.infoCard}>
          <Text style={styles.infoTitle}>{t("restaurant_reviews") || "Reviews"}</Text>
          <Text style={styles.infoBody}>
            {(row?.avgRating ?? 0) > 0
              ? `${(row?.avgRating ?? 0).toFixed(1)} · ${row?.ratingCount || 0} reviews`
              : t("restaurant_noReviews") || "No reviews yet."}
          </Text>
          <Text style={[styles.infoTitle, { marginTop: 16 }]}>
            {t("restaurant_dishComments") || "Customer comments"}
          </Text>
          {comments.length === 0 ? (
            <Text style={styles.infoBody}>
              {t("restaurant_noDishComments") || "No dish comments yet. Complete an order to leave feedback."}
            </Text>
          ) : (
            comments.slice(0, 20).map((c) => (
              <View key={c.id} style={styles.commentCard} testID={`restaurant-dish-comment-${c.id}`}>
                <View style={{ flexDirection: "row", justifyContent: "space-between", gap: 8 }}>
                  <Text style={[styles.commentBody, { flex: 1 }]}>{c.body}</Text>
                  {token ? (
                    <View style={{ flexDirection: "row", gap: 10 }}>
                      <Pressable
                        testID={`restaurant-dish-comment-report-${c.id}`}
                        hitSlop={8}
                        onPress={() =>
                          Alert.alert(
                            t("restaurant_reportComment") || "Report comment",
                            t("restaurant_reportCommentBody") || "Report this comment as inappropriate?",
                            [
                              { text: t("common_cancel") || "Cancel", style: "cancel" },
                              {
                                text: t("common_report") || "Report",
                                style: "destructive",
                                onPress: () =>
                                  void reportContent(
                                    {
                                      targetType: "restaurant_dish_comment",
                                      targetId: c.id,
                                      reason: "Inappropriate restaurant dish comment",
                                    },
                                    token,
                                  )
                                    .then(() =>
                                      Alert.alert(
                                        t("restaurant_reported") || "Reported",
                                        t("restaurant_reportedBody") ||
                                          "Thanks — moderators will review.",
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
                          )
                        }
                      >
                        <Ionicons name="flag-outline" size={16} color={C.muted} />
                      </Pressable>
                      <Pressable
                        testID={`restaurant-dish-comment-block-${c.id}`}
                        hitSlop={8}
                        onPress={() =>
                          Alert.alert(
                            t("restaurant_blockUser") || "Block user",
                            t("restaurant_blockUserBody") ||
                              "Block this commenter? You will no longer see their activity.",
                            [
                              { text: t("common_cancel") || "Cancel", style: "cancel" },
                              {
                                text: t("common_block") || "Block",
                                style: "destructive",
                                onPress: () =>
                                  void blockUser(Number(c.customerId), token)
                                    .then(() =>
                                      Alert.alert(
                                        t("restaurant_blocked") || "Blocked",
                                        t("restaurant_blockedBody") || "User blocked.",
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
                          )
                        }
                      >
                        <Ionicons name="hand-left-outline" size={16} color={C.muted} />
                      </Pressable>
                    </View>
                  ) : null}
                </View>
                {c.ownerReply ? (
                  <Text style={styles.commentReply}>
                    {t("restaurant_ownerReply") || "Owner"}: {c.ownerReply}
                  </Text>
                ) : null}
                <Text style={styles.commentMeta}>{new Date(c.createdAt).toLocaleDateString()}</Text>
              </View>
            ))
          )}
        </View>
      ) : null}
    </View>
  );

  return (
    <View style={[styles.screen, { backgroundColor:dark?"#101b1b":C.background, paddingTop: insets.top }]}>
      <PremiumHeader
        title="Flexa Market"
        subtitle={t("restaurant_title") || "Restaurant"}
        logo={<FlexaMarketLogoMark size={28} />}
        onBack={() => router.back()}
        right={
          <View style={styles.inline}>
            <Pressable onPress={() => void onFavorite()} style={styles.touchTarget} accessibilityLabel="Favorite">
              <Ionicons name={fav ? "heart" : "heart-outline"} size={23} color={C.white} />
            </Pressable>
            <Pressable
              onPress={() => router.push("/restaurant/cart" as any)}
              style={styles.touchTarget}
              accessibilityLabel="Cart"
            >
              <Ionicons name="cart-outline" size={24} color={C.white} />
              {cartQty > 0 ? (
                <View style={styles.cartCounter}>
                  <Text style={styles.counterText}>{cartQty}</Text>
                </View>
              ) : null}
            </Pressable>
          </View>
        }
      />

      {photoIndex !== undefined && row && <DishDetail key="photos" restaurant={row.name}
        galleryPhotos={photos} initialIndex={photoIndex} close={() => setPhotoIndex(undefined)}/>}
      {selectedDish && row && <DishDetail dish={selectedDish} restaurant={row.name} close={()=>setDetail(undefined)}
        dateLabel={heading} reserve={future}
        order={canOrder(selectedDish) || canReserve(selectedDish) ? quantity=>{
          setDetail(undefined);
          if (future) void requestReservation(selectedDish,quantity);
          else void openCustomize(selectedDish,quantity);
        } : undefined}/>}
      {(menuFailed || error) && <Pressable style={{padding:14}} onPress={()=>void load()}><Text style={styles.err}>{t("restaurant_dishRetry")}</Text></Pressable>}
      {loading ? (
        <ActivityIndicator color={C.primary} style={{ marginTop: 32 }} />
      ) : !row ? (
        <Text style={styles.err}>{error || t("restaurant_notFound")}</Text>
      ) : tab !== "menu" ? (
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
          contentContainerStyle={styles.listContent}
        >
          {listHeader}
        </ScrollView>
      ) : (
        <FlatList
          key={columns}
          numColumns={columns}
          columnWrapperStyle={{gap:"2%"}}
          data={filtered}
          keyExtractor={(item) => String(item.id)}
          keyboardShouldPersistTaps="handled"
          showsVerticalScrollIndicator={false}
          contentContainerStyle={styles.listContent}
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
          ListHeaderComponent={listHeader}
          ListEmptyComponent={!menuReady ? (menuFailed?null:<ActivityIndicator/>) : items.length ? <Text>{t("restaurant_dishNoMatch")}</Text> :
            <View style={styles.emptyMenu}>
              <Ionicons name="cafe-outline" size={28} color={C.primary} />
              <Text style={styles.infoMuted}>
                {isOwner
                  ? tx(
                      "restaurant_emptyMenuOwner",
                      "No items on today's menu. Add a dish, then publish it to today's menu.",
                    )
                  : t("restaurant_dishEmptyDate")}
              </Text>
              {isOwner && row ? (
                <View style={{ gap: 8, marginTop: 12, width: "100%", paddingHorizontal: 24 }}>
                  <Pressable
                    style={styles.ownerEmptyCta}
                    onPress={() =>
                      router.push(`/restaurant/owner/menu?rid=${row.id}` as any)
                    }
                    testID="restaurant-empty-add-menu"
                  >
                    <Text style={styles.ownerEmptyCtaText}>
                      {tx("restaurant_addToDailyMenu", "Add to today's menu")}
                    </Text>
                  </Pressable>
                  <Pressable
                    style={styles.ownerEmptySecondary}
                    onPress={() =>
                      router.push(`/restaurant/owner/dishes?rid=${row.id}` as any)
                    }
                    testID="restaurant-empty-add-dish"
                  >
                    <Text style={styles.ownerEmptySecondaryText}>
                      {tx("restaurant_addDish", "Create dish first")}
                    </Text>
                  </Pressable>
                </View>
              ) : null}
            </View>
          }
          renderItem={({ item }) => {
            const available = canOrder(item) || canReserve(item);
            return (
              <View style={[styles.menuCard,{width:columns===2?"49%":"32%",backgroundColor:dark?"#192b29":C.white}]}>
                <Pressable accessibilityRole="button" accessibilityLabel={item.name}
                  style={{flex:1,gap:5,padding:9}} onPress={()=>setDetail(item.id)}>
                  {!!item.photos?.[0] && <FoodImage uri={resolveMediaUrl(item.photos[0])} style={styles.menuThumb} />}
                  <Text style={[styles.menuTitle,{color:ink}]} numberOfLines={2}>{item.name}</Text>
                  {!!item.description && <Text style={[styles.menuDesc,{color:muted}]} numberOfLines={2}>{item.description}</Text>}
                  <Text style={[styles.menuPrice,{marginTop:"auto",color:dark?"#8cf3c5":"#006934"}]}>{formatMoney(item.price,item.currency)}</Text>
                  {!!servingHours(item) && <Text style={[styles.smallText,{color:muted}]}>{servingHours(item)}</Text>}
                  {!available && <Text style={{color:muted}} testID={`restaurant-menu-unavailable-${item.id}`}>{t("restaurant_dishUnavailable")}</Text>}
                </Pressable>
                {available && <Pressable accessibilityRole="button" disabled={pending!==null}
                  style={{minHeight:44,justifyContent:"center",padding:6,margin:7,marginTop:0,borderRadius:12,backgroundColor:"#006934"}}
                  onPress={()=>{
                    if (future) void requestReservation(item,1);
                    else if (available) void openCustomize(item);
                  }}>
                  {pending===item.id ? <ActivityIndicator color="white"/> :
                    <Text style={{fontWeight:"700",textAlign:"center",color:"white"}}>
                      {future ? t("restaurant_dishReserve")+" · "+dateLabel(day) : t("restaurant_addToCart")}
                    </Text>}
                </Pressable>}
              </View>
            );
          }}
        />
      )}

      {cartQty > 0 ? (
        <Pressable
          style={[styles.cartBar, { paddingBottom: Math.max(12, insets.bottom) }]}
          onPress={() => router.push("/restaurant/cart" as any)}
        >
          <View style={styles.cartBarInner}>
            <View style={styles.cartQtyPill}>
              <Text style={styles.cartQtyText}>{cartQty}</Text>
            </View>
            <Text style={styles.cartBarLabel}>{t("restaurant_viewCart") || "View my basket"}</Text>
            <Text style={styles.cartBarTotal}>{formatMoney(cartTotal, currency)}</Text>
          </View>
        </Pressable>
      ) : null}

      <Modal visible={!!customize} animationType="slide" transparent
        onRequestClose={() => { if (!submitting.current) setCustomize(null); }}>
        <KeyboardAvoidingView behavior={Platform.OS === "ios" ? "padding" : undefined} style={styles.modalWrap}>
          <ScrollView keyboardShouldPersistTaps="handled" style={[styles.modal, { flexGrow: 0 }]}
            contentContainerStyle={{padding:18,paddingBottom:Math.max(18,insets.bottom)}}>
            <Text style={styles.menuTitle}>{customize?.name}</Text>
            {!!reserveDay && customize && (
              <>
                <Text style={styles.smallText}>{reserveDay} · {servingHours(customize)} · × {customQty}</Text>
                <View style={{flexDirection:"row",gap:12}}>
                  {(["pickup","delivery"] as const).map(mode =>
                    (mode === "pickup" ? canPickup : canDeliver) && (
                      <Pressable key={mode} accessibilityRole="radio" accessibilityState={{checked:fulfillment === mode}}
                        disabled={pending !== null} onPress={() => setFulfillment(mode)}
                        style={{minHeight:44,justifyContent:"center"}}>
                        <Text style={styles.infoTitle}>{mode === fulfillment ? "◉ " : "○ "}
                          {t(mode === "pickup" ? "restaurant_pickup" : "restaurant_delivery")}</Text>
                      </Pressable>
                    ))}
                </View>
                {fulfillment === "delivery" && <TextInput value={address} onChangeText={setAddress}
                  style={styles.input} maxLength={500} editable={pending === null}
                  accessibilityLabel={t("restaurant_reserveAddress")}
                  placeholder={t("restaurant_reserveAddress")} placeholderTextColor={C.muted}/>}
              </>
            )}
            {groups.map((g) => (
              <View key={g.id} style={{ marginTop: 10 }}>
                <Text style={styles.infoTitle}>
                  {g.name}
                  {g.required ? " *" : ""}
                </Text>
                {g.options.map((o) => (
                  <Pressable
                    key={o.id}
                    disabled={o.soldOut || pending !== null}
                    onPress={() => toggleOption(g, o.id)}
                    style={styles.optRow}
                  >
                    <Text style={{ flex: 1, opacity: o.soldOut ? 0.4 : 1, color: C.text }}>
                      {(selected[g.id] || []).includes(o.id) ? "☑ " : "☐ "}
                      {o.name}
                      {o.priceDelta
                        ? ` (+${formatMoney(o.priceDelta, customize?.currency || "USD")})`
                        : ""}
                    </Text>
                  </Pressable>
                ))}
              </View>
            ))}
            <TextInput
              value={notes} maxLength={500} editable={pending === null}
              onChangeText={setNotes}
              placeholder={t("restaurant_dishNotes")}
              placeholderTextColor={C.muted}
              style={styles.input}
            />
            <Pressable style={styles.addBtn} disabled={pending !== null} onPress={() => void confirmCustomize()}>
              {pending !== null ? <ActivityIndicator color="white"/> : <Text style={styles.addText}>
                {t(reserveDay ? "restaurant_dishReserve" : "restaurant_addToCart")}
                {customize && " · " + formatMoney(customQty * (customize.price + groups.reduce(
                  (sum, group) => sum + group.options.reduce((total, option) =>
                    total + (selected[group.id]?.includes(option.id) ? Number(option.priceDelta) || 0 : 0),0),0)),customize.currency)}
              </Text>}
            </Pressable>
            <Pressable disabled={pending !== null} onPress={() => setCustomize(null)} style={{ marginTop: 10 }}>
              <Text style={{ textAlign: "center", color: C.muted, fontWeight: "700" }}>
                {t("common_close") || "Close"}
              </Text>
            </Pressable>
          </ScrollView>
        </KeyboardAvoidingView>
      </Modal>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: C.background },
  inline: { flexDirection: "row", alignItems: "center" },
  touchTarget: {
    width: 48,
    height: 48,
    alignItems: "center",
    justifyContent: "center",
  },
  cartCounter: {
    position: "absolute",
    top: 4,
    right: 2,
    minWidth: 16,
    height: 16,
    borderRadius: 8,
    backgroundColor: C.gold,
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: 3,
  },
  counterText: { color: C.dark, fontSize: 10, fontWeight: "900" },
  listContent: { padding: 14, paddingBottom: 120 },
  serviceRow: { flexDirection: "row", gap: 8, marginBottom: 12 },
  serviceCard: {
    flex: 1,
    backgroundColor: C.white,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: C.border,
    padding: 10,
    alignItems: "center",
    gap: 4,
  },
  serviceTitle: { fontSize: 11, fontWeight: "800", color: C.text, textAlign: "center" },
  smallText: { fontSize: 10, color: C.muted, textAlign: "center" },
  tabs: {
    flexDirection: "row",
    backgroundColor: C.white,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: C.border,
    padding: 4,
    marginBottom: 12,
  },
  tab: { flex: 1, paddingVertical: 10, borderRadius: 10, alignItems: "center" },
  activeTab: { backgroundColor: C.primary },
  tabText: { fontSize: 13, fontWeight: "700", color: C.muted },
  activeTabText: { color: C.white },
  searchRow: { flexDirection: "row", alignItems: "center", gap: 8, marginBottom: 10 },
  searchBox: {
    flex: 1,
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    backgroundColor: "#EFF2F0",
    borderRadius: 24,
    borderWidth: 1,
    borderColor: C.border,
    paddingHorizontal: 12,
    minHeight: 44,
  },
  searchInput: { flex: 1, color: C.text, fontSize: 14, fontWeight: "500", paddingVertical: 8 },
  categoryList: { gap: 8, paddingBottom: 8 },
  category: {
    width: 84,
    minHeight: 66,
    borderRadius: 13,
    backgroundColor: C.white,
    borderWidth: 1,
    borderColor: C.border,
    alignItems: "center",
    justifyContent: "center",
    padding: 7,
    gap: 5,
  },
  selectedCategory: { borderColor: C.primary, backgroundColor: C.light },
  categoryText: { fontSize: 11, fontWeight: "700", color: C.text, textAlign: "center" },
  sectionHeading: { flexDirection: "row", alignItems: "center", gap: 8, marginVertical: 8 },
  greenIndicator: { width: 4, height: 22, borderRadius: 4, backgroundColor: C.primary },
  sectionTitle: { fontSize: 16, fontWeight: "800", color: C.text },
  menuCard: {
    backgroundColor: C.white,
    borderRadius: 15,
    borderWidth: 1,
    borderColor: C.border,
    marginBottom: 8,
  },
  menuThumb: { width: "100%", aspectRatio: 1.32, borderRadius: 12 },
  menuTitle: { fontSize: 15, fontWeight: "800", color: C.text },
  menuDesc: { fontSize: 12, color: C.muted, lineHeight: 16 },
  menuPrice: { fontSize: 15, fontWeight: "800", color: C.primary },
  addBtn: {
    marginTop: 8,
    alignSelf: "flex-start",
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
    backgroundColor: C.primary,
    borderRadius: 12,
    paddingHorizontal: 12,
    paddingVertical: 8,
    minHeight: 44,
  },
  addDisabled: { opacity: 0.4 },
  addText: { color: C.white, fontWeight: "800", fontSize: 12 },
  emptyMenu: { alignItems: "center", paddingVertical: 28, gap: 8 },
  ownerEmptyCta: {
    backgroundColor: C.primary,
    borderRadius: 14,
    paddingVertical: 12,
    alignItems: "center",
  },
  ownerEmptyCtaText: { color: "#fff", fontWeight: "800", fontSize: 14 },
  ownerEmptySecondary: {
    borderRadius: 14,
    paddingVertical: 12,
    alignItems: "center",
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: C.primary,
    backgroundColor: "#fff",
  },
  ownerEmptySecondaryText: { color: C.primary, fontWeight: "800", fontSize: 14 },
  infoCard: {
    backgroundColor: C.white,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: C.border,
    padding: 14,
    gap: 8,
    marginBottom: 12,
  },
  infoTitle: { fontSize: 15, fontWeight: "800", color: C.text },
  infoBody: { fontSize: 13, color: C.text, lineHeight: 19 },
  infoMuted: { fontSize: 12, color: C.muted, lineHeight: 17 },
  commentCard: {
    marginTop: 8,
    paddingTop: 8,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: C.border,
    gap: 4,
  },
  commentBody: { fontSize: 13, color: C.text, lineHeight: 18 },
  commentReply: { fontSize: 12, color: C.primary, lineHeight: 17, fontWeight: "600" },
  commentMeta: { fontSize: 11, color: C.muted },
  safetyRow: { flexDirection: "row", gap: 8, marginTop: 8 },
  safetyBtn: {
    flex: 1,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: C.border,
    paddingVertical: 10,
    alignItems: "center",
  },
  safetyText: { fontWeight: "700", color: C.muted, fontSize: 12 },
  cartBar: {
    position: "absolute",
    left: 0,
    right: 0,
    bottom: 0,
    backgroundColor: C.white,
    borderTopWidth: 1,
    borderTopColor: C.border,
    paddingTop: 8,
    paddingHorizontal: 12,
  },
  cartBarInner: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    backgroundColor: C.dark,
    borderRadius: 16,
    minHeight: 52,
    paddingHorizontal: 14,
  },
  cartQtyPill: {
    minWidth: 22,
    height: 22,
    borderRadius: 11,
    backgroundColor: C.danger,
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: 5,
  },
  cartQtyText: { color: C.white, fontWeight: "800", fontSize: 11 },
  cartBarLabel: { flex: 1, color: C.white, fontWeight: "700", fontSize: 14 },
  cartBarTotal: { color: C.white, fontWeight: "800", fontSize: 15 },
  err: { color: C.danger, padding: 20, fontWeight: "700" },
  modalWrap: {
    flex: 1,
    backgroundColor: "rgba(0,0,0,0.45)",
    justifyContent: "flex-end",
  },
  modal: {
    backgroundColor: C.white,
    borderTopLeftRadius: 20,
    borderTopRightRadius: 20,
    maxHeight: "80%",
  },
  optRow: { paddingVertical: 8 },
  input: {
    marginTop: 10,
    borderWidth: 1,
    borderColor: C.border,
    borderRadius: 12,
    padding: 12,
    color: C.text,
    backgroundColor: C.background,
  },
});
