import {accessRevoked, mayUseDish, menuCalendar, displayMenuDate, servingHours} from "../../../../../lib/restaurant/menuSafety";
import { DishDetail } from "./DishDetail";
import React, { useEffect, useMemo, useRef, useState } from "react";
import { Link, useLocation, useRoute } from "wouter";
import { useTranslation } from "react-i18next";
import {
  ArrowLeft,
  BadgeCheck,
  Bike,
  CalendarClock,
  Clock,
  Heart,
  Info,
  MapPin,
  Plus,
  Share2,
  Shield,
  ShoppingBag,
  Star,
  Store,
  UtensilsCrossed,
} from "lucide-react";
import { RestaurantPageGate } from "@/components/restaurant/RestaurantPageGate";
import { RestaurantContactBar } from "@/components/restaurant/RestaurantContactBar";
import { RestaurantEmpty, RestaurantNotice, RestaurantShell } from "@/components/restaurant/RestaurantShell";
import {
  businessTypeLabelKey,
  fetchDailyMenu, restaurantBrowseCountry,
  fetchDishOptions,
  fetchRestaurant,
  formatMoney,
  type DailyMenuItem,
  type DishOptionGroup,
  type Restaurant,
} from "@/lib/restaurantApi";
import { cartTotals, getRestaurantCart, upsertCartLine, type RestaurantCartState } from "@/lib/restaurantCart";
import { isRestaurantFavorite, toggleRestaurantFavorite } from "@/lib/restaurantFavorites";
import { useAuth } from "@/contexts/auth";

import { cn } from "@/lib/utils";

type Tab = "menu" | "info" | "photos" | "about";

export default function RestaurantDetail() {
  const { user } = useAuth();
  return <AccountView key={user?.id ?? "guest"} />;
}

function AccountView() {
  const { t, i18n } = useTranslation();
  const { user } = useAuth();
  const [, params] = useRoute("/restaurant/:id");
  const [, setLocation] = useLocation();
  const id = Number(params?.id);
  const [restaurant, setRestaurant] = useState<Restaurant | null>(null);
  const [errorStatus, setErrorStatus] = useState<number | null>(null);
  const [snapshot, setSnapshot] = useState<{date:string;key:string;items:DailyMenuItem[];openNow?:boolean}>();
  const [failure, setFailure] = useState("");
  const [query,setQuery]=useState("");
  const [detail,setDetail]=useState<number>();
  const [photoIndex,setPhotoIndex]=useState<number>();
  const [retry,setRetry]=useState(0);
  const [chosenDate, setMenuDate] = useState("");
  const dates = menuCalendar(restaurant?.timezone);
  const menuDate = chosenDate > dates[0] ? chosenDate : dates[0];
  const dateLabel = (day:string) => day === dates[0] ? t("restaurant.dishToday")
    : day === dates[1] ? t("restaurant.dishTomorrow") : displayMenuDate(day,i18n.language);
  const heading = menuDate === dates[0] ? t("restaurant.todaysMenu")
    : menuDate === dates[1] ? t("restaurant.tomorrowsMenu") : dateLabel(menuDate);
  const country = user?.country || restaurantBrowseCountry();
  const key = [id,menuDate,user?.id,country].join("/");
  const navigation = useRef(false);
  const showDish = React.useCallback((dishId:number) => {
    if (navigation.current) return;
    navigation.current = true;
    history.pushState({...history.state, restaurantDish: { key, dishId }}, "", "#dish-" + dishId);
    setDetail(dishId);
  }, [key]);
  function showPhoto(index: number) {
    if (navigation.current) return;
    navigation.current = true;
    history.pushState({...history.state, restaurantDish:{key, photoIndex:index}}, "", "#photo-" + index);
    setPhotoIndex(index);
  }
  function closeDish() {
    setPhotoIndex(undefined);
    if (history.state?.restaurantDish?.key === key) history.back();
    navigation.current = false;
    setDetail(undefined);
  }
  useEffect(() => {
    function restore() {
      const state = history.state?.restaurantDish;
      const next = state?.key === key ? state.dishId : undefined;
      const photo = state?.key === key ? state.photoIndex : undefined;
      setPhotoIndex(photo);
      navigation.current = next !== undefined || photo !== undefined;
      setDetail(next);
    }
    window.addEventListener("popstate",restore);
    return () => window.removeEventListener("popstate",restore);
  }, [key]);
  const [profileRetry, setProfileRetry] = useState(0);
  const ready = snapshot?.key === key;
  const items = useMemo(()=>snapshot?.key === key ? snapshot.items : [],[snapshot,key]);
  const selectedDish = items.find(i=>i.id===detail);
  useEffect(() => {
    if (!ready) return;
    const url = new URL(window.location.href);
    const requested = url.searchParams.get("dish");
    if (!requested) return;
    url.searchParams.delete("dish");
    history.replaceState(history.state, "", url);
    const match = items.find(entry => entry.id === Number(requested));
    if (match) showDish(match.id);
  }, [items,ready,showDish]);
  useEffect(() => {
    if (ready && detail !== undefined && !selectedDish) {
      navigation.current=false;
      setDetail(undefined);
      if (history.state?.restaurantDish?.key === key) history.back();
    }
  }, [ready, detail, selectedDish, key]);
  const [tab, setTab] = useState<Tab>("menu");
  const [category, setCategory] = useState("all");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<number | null>(null);
  const [actionMsg, setActionMsg] = useState<string | null>(null);
  const [cart, setCart] = useState<RestaurantCartState | null>(null);
  const [customizeMode, setCustomizeMode] = useState<"order" | "reserve">("order");
  const [customQty,setCustomQty]=useState(1);
  const [customizeItem, setCustomizeItem] = useState<DailyMenuItem | null>(null);
  const [optionGroups, setOptionGroups] = useState<DishOptionGroup[]>([]);
  const [selectedOptions, setSelectedOptions] = useState<Record<number, number[]>>({});
  const [customizeNotes, setCustomizeNotes] = useState("");
  const [saved, setSaved] = useState(false);
  const [shareMsg, setShareMsg] = useState<string | null>(null);

  useEffect(() => {
    setCart(getRestaurantCart());
  }, [user?.id]);

  useEffect(() => {
    if (Number.isFinite(id)) setSaved(isRestaurantFavorite(id));
  }, [id]);

  useEffect(() => {
    if (!Number.isFinite(id)) return;
    let cancelled = false;
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 25000);
    setLoading(true);
    setRestaurant(null);
    setSnapshot(undefined);
    setErrorStatus(null);
    fetchRestaurant(id,controller.signal)
      .then((r) => {
        if (!cancelled) {
          setRestaurant(r);
          setError(null);
        }
      })
      .catch((err: Error & { status?: number }) => {
        if (!cancelled) {
          setRestaurant(null);
          setError(err.message);
          setErrorStatus(err.status ?? null);
        }
      })
      .finally(() => {
        clearTimeout(timeout);
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
      controller.abort();
      clearTimeout(timeout);
    };
  }, [id,user?.id,country,profileRetry]);

  useEffect(() => {
    if (restaurant?.id !== id) return;
    let cancelled = false;
    let pending = false;
    let controller: AbortController | undefined;
    async function refresh(){
      if (pending || document.hidden) return;
      pending=true;
      const request = new AbortController();
      controller = request;
      const timeout = setTimeout(() => request.abort(), 25000);
      try {
        const menu = await fetchDailyMenu(id, menuDate, true, request.signal);
        if (menu.menuDate !== menuDate) throw new Error("Unexpected menu day");
        if (!cancelled) {setSnapshot({key,date:menu.menuDate,items:menu.items,openNow:menu.openNow});setFailure("")}
      } catch (e) {
        if (cancelled) return;
        setFailure(key);
        if (accessRevoked(e)) {
          setSnapshot(undefined);
          setDetail(undefined);
          setCustomizeItem(null);
          setRestaurant(null);
          setErrorStatus((e as {status:number}).status);
        }
      } finally {clearTimeout(timeout);pending=false}
    }
    void refresh();
    document.addEventListener("visibilitychange",refresh);
    window.addEventListener("online", refresh);
    const timer=setInterval(refresh,90000);
    return ()=>{cancelled=true;controller?.abort();window.removeEventListener("online",refresh);clearInterval(timer);document.removeEventListener("visibilitychange",refresh)};
  }, [id, restaurant, menuDate,key,retry]);

  useEffect(()=>{navigation.current=false;setCategory("all");setQuery("");setPhotoIndex(undefined);setDetail(undefined);setCustomizeItem(null);setActionMsg(null)},[key]);

  const open = (ready?snapshot.openNow:undefined) ?? restaurant?.openNow ?? restaurant?.isOpenNow ?? false;
  const service = {
    fresh: ready && failure !== key && restaurant?.id === id && (!user || Number(user.id) !== Number(restaurant.ownerId)),
    open: open && menuDate === dates[0],
    reservations: menuDate > dates[0] && !restaurant?.temporarilyClosed && !!restaurant?.acceptsReservations && !!restaurant?.acceptsNextDayReservations,
  };
  const current = useRef({key, items, service});
  current.current = {key, items, service};
  useEffect(() => () => {current.current = {...current.current,items:[]}}, []);
  function canUse(item: DailyMenuItem, mode: "order" | "reserve") {
    const latest = current.current;
    if (latest.key !== key) return false;
    const row = latest.items.find(entry => entry.id === item.id);
    return !!row && row.price === item.price && row.currency === item.currency &&
      row.dishModelId === item.dishModelId && mayUseDish(row, mode, latest.service);
  }

  const categories = useMemo(() => {
    const set = new Set<string>();
    for (const item of items) if (item.category) set.add(item.category);
    return ["all", ...Array.from(set)];
  }, [items]);

  const filteredItems = useMemo(
    () => (category === "all" ? items : items.filter((i) => (i.category || "").toLowerCase() === category.toLowerCase())).filter(i=>[i.name,i.description,i.ingredients].join(" ").toLocaleLowerCase().includes(query.trim().toLocaleLowerCase())),
    [items, category,query],
  );

  const totals = cartTotals(
    cart && cart.restaurantId === id ? cart : null,
    restaurant?.deliveryFee || 0,
  );

  const adding = useRef(false);
  async function openCustomize(item: DailyMenuItem, mode: "order" | "reserve",quantity=1) {
    if (adding.current) return;
    adding.current=true;
    setBusyId(item.id);
    try { await prepareLine(item, mode, quantity); }
    finally {
      // Keep fast responses from accepting the second tap of a double-click.
      window.setTimeout(() => { adding.current=false; setBusyId(null); }, 350);
    }
  }

  async function prepareLine(item: DailyMenuItem, mode: "order" | "reserve",quantity=1) {
    if (!restaurant) return;
    if (!canUse(item,mode)) {
      setActionMsg(t("restaurant.notOrderableNow", { defaultValue: "This meal is not available to order right now." }));
      return;
    }
    if (!item.dishModelId && mode === "order") {
      addToCart(item, mode,{quantity});
      return;
    }
    try {
      const groups = item.dishModelId ? (await fetchDishOptions(restaurant.id, item.dishModelId)).filter(group => group.options.length > 0) : [];
      if (!canUse(item,mode)) return;
      if (!groups.length && mode === "order") {
        addToCart(item, mode,{quantity});
        return;
      }
      setCustomQty(quantity);
      setCustomizeMode(mode);
      setCustomizeNotes("");
      setCustomizeItem(item);
      setOptionGroups(groups);
      const initial: Record<number, number[]> = {};
      for (const g of groups) {
        initial[g.id] = g.required ? g.options.filter(o => !o.soldOut && !o.priceDelta).slice(0, Math.max(1,g.minSelect)).map(o => o.id) : [];
      }
      setSelectedOptions(initial);
    } catch {
      setActionMsg(t("restaurant.optionsFailed"));
    }
  }

  function toggleOption(group: DishOptionGroup, optionId: number) {
    setSelectedOptions((prev) => {
      const cur = prev[group.id] || [];
      const multi = group.maxSelect > 1;
      if (multi) {
        const has = cur.includes(optionId);
        let next = has ? cur.filter((id) => id !== optionId) : [...cur, optionId];
        if (next.length > group.maxSelect) next = next.slice(-group.maxSelect);
        return { ...prev, [group.id]: next };
      }
      return { ...prev, [group.id]: cur.includes(optionId) ? [] : [optionId] };
    });
  }

  function addToCart(
    item: DailyMenuItem,
    mode: "order" | "reserve",
    extras?: { quantity?:number; optionIds?: number[]; optionLabels?: string[]; priceDelta?: number; notes?: string },
  ) {
    if (!restaurant) return;
    if (!canUse(item,mode)) {
      setActionMsg(t("restaurant.notOrderableNow", { defaultValue: "This meal is not available to order right now." }));
      return;
    }
    const next = upsertCartLine(
      { id: restaurant.id, name: restaurant.name },
      {
        dailyMenuItemId: item.id,
        name: item.name,
        price: item.price + (extras?.priceDelta || 0),
        currency: item.currency,
        quantity: extras?.quantity??1,
        photo: item.photos?.[0] || null,
        reservationDate: mode === "reserve" ? snapshot?.date : undefined,
        availableFrom: item.availableFrom,
        availableUntil: item.availableUntil,
        optionIds: extras?.optionIds,
        optionLabels: extras?.optionLabels,
        notes: extras?.notes,
        mode,
      },
      "add",
    );
    setCart(next);
    setCustomizeItem(null);
    setCustomizeNotes("");
    setActionMsg(
      mode === "reserve"
        ? t("restaurant.addedReserve", { defaultValue: "Added for reservation." })
        : t("restaurant.addedCart", { defaultValue: "Added to cart." }),
    );
  }

  function confirmCustomize() {
    if (!customizeItem) return;
    for (const g of optionGroups) {
      const picked = selectedOptions[g.id] || [];
      if (g.required && picked.length < Math.max(1, g.minSelect)) {
        setActionMsg(t("restaurant.selectRequiredOptions", { defaultValue: `Select required options for ${g.name}` }));
        return;
      }
      if (picked.length < g.minSelect) {
        setActionMsg(t("restaurant.selectMinOptions", { defaultValue: `Select at least ${g.minSelect} for ${g.name}` }));
        return;
      }
    }
    const optionIds: number[] = [];
    const optionLabels: string[] = [];
    let priceDelta = 0;
    for (const g of optionGroups) {
      for (const oid of selectedOptions[g.id] || []) {
        const opt = g.options.find((o) => o.id === oid);
        if (!opt || opt.soldOut) continue;
        optionIds.push(oid);
        optionLabels.push(opt.name);
        priceDelta += Number(opt.priceDelta) || 0;
      }
    }
    addToCart(customizeItem, customizeMode, { quantity:customQty, optionIds, optionLabels, priceDelta, notes: customizeNotes.trim() || undefined });
  }

  if (loading) {
    return (
      <RestaurantPageGate>
        <div className="min-h-dvh bg-[hsl(152,22%,97%)] p-4">
          <div className="mx-auto max-w-3xl animate-pulse space-y-3">
            <div className="h-56 rounded-2xl bg-neutral-200" />
            <div className="h-28 rounded-2xl bg-white" />
            <div className="h-40 rounded-2xl bg-white" />
          </div>
        </div>
      </RestaurantPageGate>
    );
  }

  if (error || !restaurant) {
    return (
      <RestaurantPageGate>
        <div className="mx-auto max-w-3xl p-4">
          <RestaurantEmpty
            title={errorStatus === 404 || !error ? t("restaurant.notFound") : error}
            body={errorStatus === 404 ? (error ?? "") : ""}
            action={<div className="flex flex-wrap items-center justify-center gap-3">
              <button type="button" onClick={()=>setProfileRetry(v=>v+1)} className="min-h-11 rounded-xl bg-emerald-800 px-4 text-white">{t("restaurant.dishRetry")}</button>
              <Link href="/restaurant">{t("restaurant.backDiscover")}</Link>
            </div>}
          />
        </div>
      </RestaurantPageGate>
    );
  }

  const weekday = new Intl.DateTimeFormat("en-US",{timeZone:restaurant.timezone||"America/Port-au-Prince",weekday:"short"}).format(new Date());
  const hours=restaurant.hours?.find(h=>h.weekday===["Sun","Mon","Tue","Wed","Thu","Fri","Sat"].indexOf(weekday));
  const typeLabel = t(`restaurant.${businessTypeLabelKey(restaurant.businessType)}`);
  const locationLine =
    [restaurant.publicPickupAddress || restaurant.streetAddress || restaurant.serviceArea,restaurant.city,restaurant.country].filter(Boolean).join(", ");
  const photos = Array.from(new Set([
    restaurant.coverUrl,
    ...(restaurant.galleryPhotos ?? []),
    restaurant.logoUrl,
    ...items.flatMap((i) => i.photos || []),
  ].filter((src): src is string => !!src)));

  return (
    <RestaurantPageGate>
      <RestaurantShell dense>
      <div className="min-h-dvh bg-[hsl(152,22%,97%)] pb-28 lg:min-h-0 lg:bg-transparent lg:pb-8">
        {photoIndex !== undefined && <DishDetail key="photos" restaurant={restaurant.name}
          galleryPhotos={photos} initialIndex={photoIndex} close={closeDish}/>}
        {selectedDish && <DishDetail dish={selectedDish} restaurant={restaurant.name} close={closeDish} dateLabel={heading}
          actionLabel={t(canUse(selectedDish,"order")?"restaurant.addToCart":"restaurant.dishReserve")}
          action={(canUse(selectedDish,"order")) || (canUse(selectedDish,"reserve"))
          ? quantity=>{closeDish();void openCustomize(selectedDish, canUse(selectedDish,"order")?"order":"reserve",quantity)} : undefined}/>}
        {/* Hero */}
        <div className="relative mx-auto max-w-3xl lg:max-w-6xl">
          <div className="relative h-36 overflow-hidden bg-[hsl(152,30%,20%)] sm:h-52 sm:rounded-b-3xl lg:h-[220px] lg:rounded-xl">
            {restaurant.coverUrl ? (
              <button type="button" className="h-full w-full" onClick={() => showPhoto(0)}>
                <img src={restaurant.coverUrl} alt={restaurant.name} className="h-full w-full object-cover" />
              </button>
            ) : (
              <div className="flex h-full items-center justify-center text-white/40">
                <UtensilsCrossed className="h-16 w-16" />
              </div>
            )}
            <div className="pointer-events-none absolute inset-0 bg-gradient-to-t from-black/55 via-black/10 to-black/25" />
            <div className="absolute left-3 top-3 flex items-center gap-2">
              <Link
                href="/restaurant"
                className="flex h-10 w-10 items-center justify-center rounded-full bg-black/35 text-white backdrop-blur"
                aria-label={t("restaurant.backDiscover")}
              >
                <ArrowLeft className="h-5 w-5" />
              </Link>
              <span className="rounded-full bg-[hsl(152,55%,28%)] px-2.5 py-1 text-[11px] font-bold text-white">
                {typeLabel}
              </span>
            </div>
            <div className="absolute right-3 top-3 flex gap-2">
              <button
                type="button"
                className="flex h-10 w-10 items-center justify-center rounded-full bg-black/35 text-white backdrop-blur"
                aria-label={t("restaurant.share", { defaultValue: "Share" })}
                data-testid="restaurant-share"
                onClick={async () => {
                  setShareMsg(null);
                  const url =
                    typeof window !== "undefined"
                      ? `${window.location.origin}/api/og/restaurant/${id}`
                      : `https://flexamarket.com/api/og/restaurant/${id}`;
                  const title = restaurant?.name || "Flexa Restaurant";
                  try {
                    if (navigator.share) {
                      await navigator.share({ title, url });
                    } else if (navigator.clipboard?.writeText) {
                      await navigator.clipboard.writeText(url);
                      setShareMsg(t("restaurant.linkCopied", { defaultValue: "Link copied" }));
                    }
                  } catch {
                    /* user cancelled share */
                  }
                }}
              >
                <Share2 className="h-4 w-4" />
              </button>
              <button
                type="button"
                className="flex h-10 w-10 items-center justify-center rounded-full bg-black/35 text-white backdrop-blur"
                aria-label={t("restaurant.save", { defaultValue: "Save" })}
                aria-pressed={saved}
                data-testid="restaurant-favorite-header"
                onClick={() => {
                  if (!Number.isFinite(id)) return;
                  const next = toggleRestaurantFavorite(id);
                  setSaved(next.includes(id));
                }}
              >
                <Heart className={cn("h-4 w-4", saved && "fill-red-400 text-red-400")} />
              </button>
            </div>
            {shareMsg && (
              <p className="absolute bottom-3 right-3 rounded-full bg-black/55 px-3 py-1 text-[11px] font-semibold text-white">
                {shareMsg}
              </p>
            )}
          </div>

          {/* Overlapping info card */}
          <div className="relative z-10 -mt-10 px-3 sm:px-4">
            <div className="lg:grid lg:grid-cols-[1fr_1fr_auto] lg:items-center lg:gap-6 rounded-2xl border border-black/5 bg-white p-4 text-slate-900 shadow-[0_12px_30px_rgba(15,40,30,0.12)]">
              <div className="flex gap-3">
                <div className="h-14 w-14 shrink-0 overflow-hidden rounded-2xl border border-black/5 bg-[hsl(152,40%,92%)]">
                  {restaurant.logoUrl ? (
                    <img src={restaurant.logoUrl} alt="" className="h-full w-full object-cover" />
                  ) : (
                    <div className="flex h-full items-center justify-center text-[hsl(152,55%,28%)]">
                      <Store className="h-6 w-6" />
                    </div>
                  )}
                </div>
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <h1 className="text-xl font-extrabold tracking-tight text-[hsl(152,30%,12%)]">{restaurant.name}</h1>
                    {(restaurant.identityVerifiedBadge || restaurant.identityStatus === "verified") && (
                      <BadgeCheck className="h-5 w-5 text-[hsl(152,55%,32%)]" />
                    )}
                    <span
                      className={cn(
                        "rounded-full px-2 py-0.5 text-[10px] font-bold uppercase",
                        open ? "bg-[hsl(152,50%,90%)] text-[hsl(152,55%,25%)]" : "bg-neutral-100 text-neutral-500",
                      )}
                    >
                      {open ? t("restaurant.openNow") : t("restaurant.closed", { defaultValue: "Closed" })}
                    </span>
                  </div>
                  {restaurant.ratingCount>0 && <p className="mt-1 flex items-center gap-1 text-sm font-semibold">
                    <Star className="h-4 w-4 fill-amber-400 text-amber-400" />
                    {restaurant.avgRating > 0 ? restaurant.avgRating.toFixed(1) : "—"}
                    <span className="font-normal text-slate-600">({restaurant.ratingCount})</span>
                    {restaurant.cuisineTags?.[0] && (
                      <span className="font-normal text-slate-600">· {restaurant.cuisineTags.join(" · ")}</span>
                    )}
                  </p>}
                  <p className="mt-1 flex items-start gap-1 text-xs text-slate-600">
                    <MapPin className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[hsl(152,45%,35%)]" />
                    {locationLine}
                  </p>
                </div>
              </div>

              <div className="mt-3 lg:mt-0 lg:border-0 lg:pt-0 grid grid-cols-3 gap-2 border-t border-black/5 pt-3 text-center">

                <QuickStat
                  icon={ShoppingBag}
                  label={t("restaurant.pickup")}
                  muted={restaurant.fulfillment === "delivery"}
                />
                <QuickStat
                  icon={Bike}
                  label={t("restaurant.delivery")}
                  muted={restaurant.fulfillment === "pickup"}
                />
                <QuickStat
                  icon={Clock}
                  label={
                    hours && !hours.isClosed && hours.openTime && hours.closeTime ? hours.openTime+" – "+hours.closeTime : t("restaurant.businessHours")
                  }
                />
              </div>

              {restaurant.addressPrivacyNote && (
                <div className="lg:col-span-3 mt-3 flex gap-2 rounded-xl bg-[hsl(152,45%,95%)] px-3 py-2 text-xs text-[hsl(152,45%,22%)]">
                  <Shield className="mt-0.5 h-4 w-4 shrink-0" />
                  <p>{t("restaurant.homeKitchenPrivacy", { defaultValue: restaurant.addressPrivacyNote })}</p>
                </div>
              )}

              {(restaurant.fulfillment === "delivery" || restaurant.fulfillment === "both") && (
                <div className="lg:col-span-3"><RestaurantNotice>
                  {t("restaurant.deliveryDisclaimer", {
                    defaultValue: restaurant.deliveryDisclaimer || "Delivery is arranged and managed by this restaurant.",
                  })}
                </RestaurantNotice></div>
              )}

              <div className="mt-4 lg:col-start-3 lg:row-start-1 lg:mt-0">
                <RestaurantContactBar
                  restaurant={restaurant}
                />
              </div>
            </div>
          </div>
        </div>

        {/* Tabs — no general Reviews feed */}
        <div className="mx-auto mt-4 max-w-6xl px-3 sm:px-4">
          <div className="flex gap-1 overflow-x-auto border-b border-black/5 dark:rounded-xl dark:bg-white">
            {(["menu", "info", "photos", "about"] as Tab[]).map((key) => (
              <button
                key={key}
                type="button"
                onClick={() => setTab(key)}
                className={cn(
                  "shrink-0 px-3 py-2.5 text-sm font-bold",
                  tab === key
                    ? "border-b-2 border-[hsl(152,55%,28%)] text-[hsl(152,55%,22%)]"
                    : "text-slate-600",
                )}
              >
                {t(`restaurant.tab${key[0].toUpperCase()}${key.slice(1)}`, {
                  defaultValue: key[0].toUpperCase() + key.slice(1),
                })}
              </button>
            ))}
          </div>

          {actionMsg && (
            <p className="mt-3 rounded-xl border border-[hsl(152,40%,80%)] bg-[hsl(152,45%,96%)] px-3 py-2 text-sm">{actionMsg}</p>
          )}

          {tab === "menu" && (
            <div className="mt-4 space-y-4 dark:rounded-2xl dark:bg-slate-950 dark:p-2 dark:text-white" id="restaurant-menu" style={{scrollMarginTop:80}}>
              <div className="flex gap-2 overflow-x-auto pb-1">
                {dates.map(day => (
                  <button key={day} type="button" aria-pressed={day === menuDate}
                    className={cn("min-h-11 shrink-0 rounded-full border px-4 text-sm font-bold",
                      day === menuDate ? "bg-emerald-800 text-white" : "bg-white text-slate-900 dark:bg-slate-800 dark:text-white")}
                    onClick={() => setMenuDate(day)}>{dateLabel(day)}</button>
                ))}
              </div>
              <input type="search" value={query} onChange={e=>setQuery(e.target.value)} aria-label={t("restaurant.dishSearch")} placeholder={t("restaurant.dishSearch")} className="w-full rounded-2xl border bg-white px-4 py-3 text-base text-slate-900"/>
              <div className="-mx-1 flex gap-2 overflow-x-auto px-1">
                {categories.map((c) => (
                  <button
                    key={c}
                    type="button"
                    onClick={() => setCategory(c)}
                    className={cn(
                      "min-h-11 shrink-0 rounded-full px-4 py-2 text-xs font-bold capitalize",
                      category === c ? "bg-[hsl(152,55%,28%)] text-white" : "bg-white border text-slate-900",
                    )}
                  >
                    {c === "all" ? t("restaurant.catAll", { defaultValue: "All" }) : c}
                  </button>
                ))}
              </div>

              <div className="flex items-center gap-2">
                <h2 className="text-base font-extrabold">{heading} {ready && `(${filteredItems.length})`}</h2>
                {open && filteredItems.some((i) => i.orderableNow) && (
                  <span className="rounded-full bg-[hsl(152,50%,90%)] px-2 py-0.5 text-[10px] font-bold uppercase text-[hsl(152,55%,25%)]">
                    {t("restaurant.availAvailableNow")}
                  </span>
                )}
              </div>

              {failure===key && <button role="alert" onClick={()=>setRetry(v=>v+1)} className="rounded-xl border p-3 text-red-800">{t("restaurant.dishRetry")}</button>}
              {!ready ? failure!==key && <p role="status">{t("common.loading")}</p> : filteredItems.length===0 ?
                <p>{t(items.length?"restaurant.dishNoMatch":"restaurant.dishEmptyDate")}</p> : (
                <ul className="grid grid-cols-2 gap-3 md:grid-cols-3 lg:grid-cols-4 lg:gap-5">
                  {filteredItems.map((item) => (
                    <li key={item.id} className="relative flex min-w-0 flex-col overflow-hidden rounded-2xl border border-black/5 bg-white shadow-sm dark:bg-slate-900">
                      <button type="button" onClick={()=>showDish(item.id)}
                        className="flex flex-1 flex-col text-left text-slate-950 after:absolute after:inset-0 focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-emerald-600 dark:text-white">
                        {item.photos[0] && <img loading="lazy" src={item.photos[0]} alt="" className="aspect-[4/3] w-full object-cover"/>}
                        <span className="block w-full break-words px-3 pt-3 font-extrabold leading-tight">{item.name}</span>
                        {item.description && <span className="mt-1 line-clamp-2 w-full break-words px-3 text-xs leading-5 text-slate-600 dark:text-slate-300">{item.description}</span>}
                        <span className="mt-auto px-3 pt-2 font-bold text-emerald-800 dark:text-emerald-300">{formatMoney(item.price,item.currency)}</span>
                        <span className="px-3 pb-2 text-xs">{servingHours(item)}</span>
                      </button>
                      {mayUseDish(item,"order",service) || mayUseDish(item,"reserve",service) ? (
                        <button type="button" disabled={busyId !== null}
                          className="relative mx-2 mb-2 flex min-h-11 items-center justify-center gap-1 rounded-xl bg-emerald-800 px-2 py-1 text-xs font-bold text-white disabled:opacity-60"
                          onClick={() => void openCustomize(item, service.open ? "order":"reserve")}>
                          {service.open ? <Plus size={16}/> : <CalendarClock size={16}/>}
                          {service.open ? t("restaurant.addToCart") : t("restaurant.dishReserve")+" · "+dateLabel(menuDate)}
                        </button>
                      ) : <span className="pointer-events-none px-3 pb-3 text-xs text-slate-600 dark:text-slate-300">
                        {t("restaurant.dishUnavailable")}
                      </span>}
                    </li>
                  ))}
                </ul>
              )}
            </div>
          )}

          {tab === "info" && (
            <div className="mt-4 space-y-3 rounded-2xl border border-black/5 bg-white p-4 text-sm">
              <p className="flex items-start gap-2"><Info className="mt-0.5 h-4 w-4" />{restaurant.description || t("restaurant.noDescription", { defaultValue: "No description yet." })}</p>
              <p className="flex items-start gap-2"><MapPin className="mt-0.5 h-4 w-4" />{locationLine}</p>
              <p className="flex items-start gap-2"><Clock className="mt-0.5 h-4 w-4" />
                {restaurant.hours?.length
                  ? restaurant.hours.map((h) => (
                      <span key={h.weekday} className="mr-2 inline-block text-xs">
                        {["Sun","Mon","Tue","Wed","Thu","Fri","Sat"][h.weekday]}: {h.isClosed ? "Closed" : `${h.openTime}–${h.closeTime}`}
                      </span>
                    ))
                  : "—"}
              </p>
            </div>
          )}

          {tab === "photos" && (
            <div className="mt-4 grid grid-cols-2 gap-2 sm:grid-cols-3">
              {photos.length === 0 ? (
                <p className="col-span-full text-sm text-muted-foreground">{t("restaurant.noPhotos", { defaultValue: "No photos yet." })}</p>
              ) : (
                photos.map((src, i) => (
                  <button type="button" key={src} onClick={() => showPhoto(i)} className="rounded-xl">
                    <img src={src} alt={restaurant.name + " " + (i+1)} className="aspect-square w-full rounded-xl object-cover" loading="lazy" />
                  </button>
                ))
              )}
            </div>
          )}

          {tab === "about" && (
            <div className="mt-4 space-y-3 rounded-2xl border border-black/5 bg-white p-4 text-sm">
              <RestaurantNotice>{t("restaurant.identityBadgeNote")}</RestaurantNotice>
              <RestaurantNotice>{t("restaurant.freeLaunchNote")}</RestaurantNotice>
              <p className="text-muted-foreground">{restaurant.description}</p>
            </div>
          )}
        </div>

        {/* Sticky cart bar */}
        {totals.itemCount > 0 && <div className="fixed inset-x-0 bottom-0 z-40 border-t border-black/5 bg-white/95 p-3 backdrop-blur">
          <div className="mx-auto flex max-w-3xl gap-2">
            <button
              type="button"
              onClick={() => setLocation("/restaurant/cart")}
              className="flex flex-1 items-center justify-center gap-2 rounded-2xl border-2 border-[hsl(152,55%,28%)] py-3 text-sm font-extrabold text-[hsl(152,55%,28%)]"
            >
              <ShoppingBag className="h-4 w-4" />
              {t("restaurant.viewCart", { defaultValue: "View Cart" })} ({totals.itemCount})
            </button>
            <button
              type="button"
              onClick={() => setLocation(totals.itemCount ? "/restaurant/checkout" : "/restaurant/cart")}
              className="flex flex-1 items-center justify-center gap-2 rounded-2xl bg-[hsl(152,55%,28%)] py-3 text-sm font-extrabold text-white"
            >
              <CalendarClock className="h-4 w-4" />
              {totals.itemCount
                ? t("restaurant.checkout", { defaultValue: "Checkout" })
                : t("restaurant.reserveFood", { defaultValue: "Reserve Food" })}
            </button>
          </div>
        </div>}

        {customizeItem && (
          <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/40 p-3 sm:items-center">
            <div className="max-h-[85vh] w-full max-w-md overflow-y-auto rounded-2xl bg-white p-4 shadow-xl">
              <div className="mb-3 flex items-start justify-between gap-2">
                <div>
                  <p className="font-extrabold">{customizeItem.name}</p>
                  <p className="text-sm text-[hsl(152,55%,28%)]">{formatMoney(customizeItem.price, customizeItem.currency)}</p>
                </div>
                <button type="button" onClick={() => setCustomizeItem(null)} className="text-sm font-bold text-muted-foreground">
                  {t("common.close", { defaultValue: "Close" })}
                </button>
              </div>
              {customizeItem.allergens ? (
                <p className="mb-2 text-xs text-muted-foreground">
                  {t("restaurant.allergens")}: {customizeItem.allergens}
                </p>
              ) : null}
              <div className="space-y-3">
                {optionGroups.map((g) => (
                  <fieldset key={g.id} className="rounded-xl border p-3">
                    <legend className="px-1 text-sm font-bold">
                      {g.name}{g.required ? " *" : ""}
                    </legend>
                    <div className="mt-1 space-y-1">
                      {g.options.map((o) => (
                        <label key={o.id} className={cn("flex items-center gap-2 text-sm", o.soldOut && "opacity-40")}>
                          <input
                            type={g.maxSelect > 1 ? "checkbox" : "radio"}
                            name={`group-${g.id}`}
                            disabled={o.soldOut}
                            checked={(selectedOptions[g.id] || []).includes(o.id)}
                            onChange={() => toggleOption(g, o.id)}
                          />
                          <span className="flex-1">{o.name}</span>
                          {o.priceDelta ? (
                            <span className="text-xs font-semibold">+{formatMoney(o.priceDelta, customizeItem.currency)}</span>
                          ) : null}
                          {o.soldOut ? <span className="text-[10px] uppercase">{t("restaurant.availSoldOut")}</span> : null}
                        </label>
                      ))}
                    </div>
                  </fieldset>
                ))}
              </div>
              <textarea
                className="mt-3 w-full rounded-xl border px-3 py-2 text-sm"
                rows={2}
                maxLength={500}
                value={customizeNotes}
                placeholder={t("restaurant.orderNotesPlaceholder")}
                onChange={(e) => setCustomizeNotes(e.target.value)}
              />
              <button
                type="button"
                onClick={confirmCustomize}
                className="mt-3 w-full rounded-2xl bg-[hsl(152,55%,28%)] py-3 text-sm font-extrabold text-white lg:w-fit lg:px-6"
              >
                {t(customizeMode === "reserve" ? "restaurant.dishReserve" : "restaurant.addToCart")} · {formatMoney(
                  customQty * (customizeItem.price + optionGroups.reduce((sum, group) => sum + group.options.reduce(
                    (total, option) => total + (selectedOptions[group.id]?.includes(option.id) ? Number(option.priceDelta) || 0 : 0), 0), 0)),
                  customizeItem.currency)}
              </button>
            </div>
          </div>
        )}
      </div>
      </RestaurantShell>
    </RestaurantPageGate>
  );
}

function QuickStat({
  icon: Icon,
  label,
  muted,
}: {
  icon: typeof Store;
  label: string;
  muted?: boolean;
}) {
  return (
    <div className={cn("flex flex-col items-center gap-1", muted && "line-through")}>
      <span className="flex h-9 w-9 items-center justify-center rounded-full bg-[hsl(152,40%,95%)] text-[hsl(152,55%,28%)]">
        <Icon className="h-4 w-4" />
      </span>
      <span className="text-xs font-semibold leading-tight text-slate-700">{label}</span>
    </div>
  );
}
