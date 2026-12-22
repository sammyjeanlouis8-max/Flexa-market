import { useAuth } from "@/contexts/auth";
import { useEffect, useState } from "react";
import { Link, useLocation, useSearch } from "wouter";
import { useTranslation } from "react-i18next";
import {
  Bell,
  CalendarClock,
  ChefHat,
  Clock3,
  LayoutGrid,
  MessageCircle,
  Plus,
  Settings,
  ShoppingBag,
  Star,
  Store,
  Truck,
  UtensilsCrossed,
} from "lucide-react";
import { RestaurantPageGate } from "@/components/restaurant/RestaurantPageGate";
import { RestaurantEmpty, RestaurantNotice, RestaurantShell } from "@/components/restaurant/RestaurantShell";
import {
  fetchOwnerStats,
  fetchRestaurantOrders,
  fetchRestaurants,
  formatMoney,
  patchOrderStatus,
  statusLabelKey,
  updateFoodTruckLocation,
  updateRestaurant,
  type Order,
  type Restaurant,
} from "@/lib/restaurantApi";
import { cn } from "@/lib/utils";

const SIDEBAR = [
  { href: "/restaurant/owner", title: "ownerDashboard", icon: LayoutGrid, match: (p: string) => p === "/restaurant/owner" || p.startsWith("/restaurant/owner?") },
  { href: "/restaurant/add", title: "addRestaurant", icon: Plus, match: (p: string) => p.startsWith("/restaurant/add") },
  { href: "/restaurant/owner/menu", title: "dailyMenu", icon: LayoutGrid, match: (p: string) => p.includes("/owner/menu") },
  { href: "/restaurant/owner/dishes", title: "dishModels", icon: ChefHat, match: (p: string) => p.includes("/owner/dishes") },
  { href: "/restaurant/owner/orders", title: "orders", icon: ShoppingBag, match: (p: string) => p.includes("/owner/orders") },
  { href: "/restaurant/owner/reservations", title: "tabReservations", icon: CalendarClock, match: (p: string) => p.includes("/owner/reservations") },
  { href: "/restaurant/owner/settings", title: "businessHours", icon: Clock3, match: (p: string) => p.includes("/owner/settings") },
  { href: "/messages", title: "message", icon: MessageCircle, match: () => false },
] as const;

const OWNER_CTA =
  "inline-flex h-11 w-fit items-center gap-2 rounded-lg px-4 text-sm font-bold transition";

export default function OwnerDashboard() {
  const { user } = useAuth();
  return <AccountView key={[user?.id, useSearch()].join(":")} />;
}

function AccountView() {
  const { t } = useTranslation();
  const search = useSearch();
  const [, setLocation] = useLocation();
  const rid = new URLSearchParams(search).get("rid");
  const [mine, setMine] = useState<Restaurant[]>([]);
  const [orders, setOrders] = useState<Order[]>([]);
  const [stats, setStats] = useState<{
    orders: { new: number; preparing: number; ready: number; outForDelivery: number; completed: number; cancelled: number };
    reservations: { pending: number; confirmed: number; total: number };
    avgRating: number;
    ratingCount: number;
  } | null>(null);
  const [loading, setLoading] = useState(true);
  const [msg, setMsg] = useState<string | null>(null);
  const [truckLabel, setTruckLabel] = useState("");
  const path = typeof window !== "undefined" ? window.location.pathname : "/restaurant/owner";

  const [attempt, retry] = useState(0);
  const [failed, setFailed] = useState(false);
  const [ordersState, setOrdersState] = useState<"loading" | "ready" | "error">("loading");

  useEffect(() => {
    let live = true;
    setLoading(true);
    setFailed(false);
    fetchRestaurants({ mine: true })
      .then(rows => { if (live) setMine(rows); })
      .catch(() => { if (live) setFailed(true); })
      .finally(() => { if (live) setLoading(false); });
    return () => { live = false; };
  }, [attempt]);

  // An explicit selection must never fall back to another business.
  const active = rid === null
    ? (mine.length === 1 ? mine[0] : undefined)
    : mine.find(r => String(r.id) === rid);
  const activeId = active?.id;
  const ridQ = active ? `?rid=${active.id}` : "";

  useEffect(() => {
    if (!activeId) return;
    let live = true;
    fetchOwnerStats(activeId)
      .then(value => { if (live) setStats(value); })
      .catch(() => { if (live) setStats(null); });
    setOrdersState("loading");
    fetchRestaurantOrders({ restaurantId: activeId })
      .then(rows => {
        if (!live) return;
        setOrders(rows);
        setOrdersState("ready");
      })
      .catch(() => { if (live) setOrdersState("error"); });
    return () => { live = false; };
  }, [activeId, attempt]);

  async function publish() {
    if (!active) return;
    setMsg(null);
    const identity = String(active.identityStatus || "").toLowerCase();
    const identityOk = identity === "verified" || identity === "pending_review";
    const safetyOk = !!active.foodSafetyCompleted;
    if (!identityOk || !safetyOk) {
      setMsg(
        t("restaurant.completeVerificationFirst", {
          defaultValue:
            "Finish identity verification and food safety before submitting for review.",
        }),
      );
      return;
    }
    try {
      // Owners cannot force-publish. submit:true → under review (Super Admin / auto-approve).
      const updated = await updateRestaurant(active.id, {
        submit: true,
        foodResponsibilityAccepted: true,
        temporarilyClosed: false,
      });
      setMine((prev) => prev.map((r) => (r.id === updated.id ? updated : r)));
      setMsg(
        t("restaurant.submittedForReview", {
          defaultValue: "Submitted for review. Public listing goes live after automatic approval (~5 minutes).",
        }),
      );
    } catch (e) {
      setMsg(e instanceof Error ? e.message : "Publish failed");
    }
  }

  async function toggleOpen() {
    if (!active) return;
    const updated = await updateRestaurant(active.id, { temporarilyClosed: !active.temporarilyClosed });
    setMine((prev) => prev.map((r) => (r.id === updated.id ? updated : r)));
  }

  async function setStatus(id: number, status: string) {
    const updated = await patchOrderStatus(id, status);
    setOrders((prev) => prev.map((o) => (o.id === id ? updated : o)));
    if (active) fetchOwnerStats(active.id).then(setStats).catch(() => undefined);
  }

  function isIncoming(status: string) {
    const s = String(status || "").toLowerCase();
    return ["order_placed", "pending", "placed"].includes(s);
  }

  async function publishTruckLocation(opts?: { withGps?: boolean }) {
    if (!active || !truckLabel.trim()) return;
    try {
      let latitude: number | undefined;
      let longitude: number | undefined;
      if (opts?.withGps && typeof navigator !== "undefined" && navigator.geolocation) {
        const pos = await new Promise<GeolocationPosition>((resolve, reject) => {
          navigator.geolocation.getCurrentPosition(resolve, reject, {
            enableHighAccuracy: true,
            timeout: 12000,
            maximumAge: 30_000,
          });
        });
        latitude = pos.coords.latitude;
        longitude = pos.coords.longitude;
      }
      const updated = await updateFoodTruckLocation(active.id, {
        locationLabel: truckLabel.trim(),
        latitude,
        longitude,
      });
      setMine((prev) => prev.map((r) => (r.id === updated.id ? updated : r)));
      setMsg(
        t("restaurant.locationUpdated", {
          defaultValue: latitude != null
            ? "Operating location published with GPS pin"
            : "Operating location published",
        }),
      );
    } catch (e) {
      setMsg(e instanceof Error ? e.message : "Location update failed");
    }
  }

  return (
    <RestaurantPageGate requireAuth>
      <RestaurantShell
        dense
        title={t("restaurant.ownerDashboard")}
        subtitle={t("restaurant.ownerDashboardSubtitle")}
        actions={active && (
          <div className="flex flex-wrap items-center justify-end gap-2">
            <Link
              href={`/restaurant/owner/dishes${ridQ}`}
              className={cn(OWNER_CTA, "border border-[#105D33]/25 bg-white text-[#105D33] hover:bg-[#ECFDF5]")}
              data-testid="restaurant-owner-add-dish"
            >
              <ChefHat className="h-4 w-4" />
              {t("restaurant.createDish")}
            </Link>

          </div>
        )}
      >
        <RestaurantNotice>{t("restaurant.freeLaunchNote")}</RestaurantNotice>

        <div className="mt-4 grid gap-4 lg:grid-cols-[220px_minmax(0,1fr)]">
          <aside
            className="hidden h-fit rounded-xl border border-border bg-white p-3 shadow-sm lg:block"
            data-testid="restaurant-owner-sidebar"
          >
            <p className="mb-2 px-2 text-[11px] font-bold uppercase tracking-wide text-muted-foreground">
              {t("restaurant.tabMyRestaurant")}
            </p>
            <nav className="space-y-0.5">
              {SIDEBAR.map((item) => {
                const Icon = item.icon;
                const href = item.href.startsWith("/messages") || item.href === "/restaurant/add"
                  ? item.href
                  : `${item.href}${ridQ}`;
                const activeNav = item.match(path);
                return (
                  <Link
                    key={`${t(`restaurant.${item.title}`)}-${item.href}`}
                    href={href}
                    className={cn(
                      "flex items-center gap-2 rounded-lg px-2.5 py-2 text-[13px] font-semibold transition",
                      activeNav
                        ? "bg-[#ECFDF5] text-[#105D33]"
                        : "text-[#334155] hover:bg-[#F8FAFC]",
                    )}
                  >
                    <Icon className="h-4 w-4 shrink-0" />
                    {t(`restaurant.${item.title}`)}
                  </Link>
                );
              })}
            </nav>
          </aside>

          <div className="min-w-0">
            {loading ? (
              <p className="text-sm text-muted-foreground">{t("common.loading")}</p>
            ) : failed ? (
              <button className="min-h-11 font-bold" onClick={() => retry(n => n + 1)}>
                {t("restaurant.retryLoad")}
              </button>
            ) : !active && (mine.length > 0 || rid !== null) ? (
              <div className="grid gap-2">
                {rid !== null && <p role="alert">{t("restaurant.notFound")}</p>}
                {mine.map(row => (
                  <Link className="rounded-xl border bg-white p-4 font-semibold" key={row.id}
                    href={`/restaurant/owner?rid=${row.id}`}>{row.name}</Link>
                ))}
                {mine.length === 0 && <Link href="/restaurant/owner">{t("restaurant.ownerDashboard")}</Link>}
              </div>
            ) : !active ? (
              <RestaurantEmpty
                title={t("restaurant.myRestaurant")}
                body={t("restaurant.emptyBody")}
                action={
                  <Link
                    href="/restaurant/add"
                    className={cn(OWNER_CTA, "bg-[#105D33] text-white hover:bg-[#0d4c29]")}
                    data-testid="restaurant-owner-add-empty"
                  >
                    <Plus className="h-4 w-4" />
                    {t("restaurant.addRestaurant")}
                  </Link>
                }
              />
            ) : (
              <div className="space-y-4">
                <div className="rounded-xl border border-border bg-white p-4 shadow-sm">
                  <div className="flex items-start gap-3">
                    <div className="h-14 w-14 overflow-hidden rounded-xl bg-[#ECFDF5]">
                      {active.logoUrl ? <img src={active.logoUrl} alt="" className="h-full w-full object-cover" /> : null}
                    </div>
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div>
                          <p className="font-extrabold text-[#0F172A]">{active.name}</p>
                          <p className="text-xs text-muted-foreground">
                            {t(`restaurant.${statusLabelKey("restaurant", active.status)}`)} ·{" "}
                            {t(`restaurant.${statusLabelKey("identity", active.identityStatus)}`)}
                          </p>
                        </div>
                        <button
                          type="button"
                          onClick={() => void toggleOpen()}
                          className={cn(
                            "relative h-7 w-12 rounded-full transition",
                            !active.temporarilyClosed ? "bg-[#105D33]" : "bg-neutral-300",
                          )}
                          aria-label={t("restaurant.openToggle", { defaultValue: "Open now toggle" })}
                        >
                          <span
                            className={cn(
                              "absolute top-0.5 h-6 w-6 rounded-full bg-white shadow transition",
                              !active.temporarilyClosed ? "left-5" : "left-0.5",
                            )}
                          />
                        </button>
                      </div>
                      <p className="mt-1 text-xs font-semibold text-[#105D33]">
                        {!active.temporarilyClosed ? t("restaurant.openNow") : t("restaurant.temporarilyClosed")}
                      </p>
                      <div className="mt-3 flex flex-wrap gap-2">
                        <Link
                          href={`/restaurant/${active.id}`}
                          className={cn(OWNER_CTA, "h-10 border border-border bg-white text-[#105D33]")}
                        >
                          {t("restaurant.restaurantDetail")}
                        </Link>
                        {active.status !== "published" ? (
                          <button
                            type="button"
                            onClick={() => {
                              const identityOk =
                                String(active.identityStatus || "").toLowerCase() === "verified";
                              const safetyOk = !!active.foodSafetyCompleted;
                              if (!identityOk) {
                                setLocation(`/restaurant/owner/identity?rid=${active.id}`);
                                return;
                              }
                              if (!safetyOk) {
                                setLocation(`/restaurant/owner/food-safety?rid=${active.id}`);
                                return;
                              }
                              void publish();
                            }}
                            className={cn(OWNER_CTA, "h-10 bg-[#105D33] text-white")}
                            data-testid="restaurant-owner-publish"
                          >
                            {["submitted", "under_review"].includes(
                              String(active.status || "").toLowerCase(),
                            )
                              ? t("restaurant.awaitingApproval", {
                                  defaultValue: "Awaiting admin approval",
                                })
                              : String(active.identityStatus || "").toLowerCase() !== "verified"
                                ? t("restaurant.completeIdentity", {
                                    defaultValue: "Complete identity verification",
                                  })
                                : !active.foodSafetyCompleted
                                  ? t("restaurant.completeFoodSafety", {
                                      defaultValue: "Complete food safety quiz",
                                    })
                                  : t("restaurant.submitForReview", {
                                      defaultValue: "Submit for review",
                                    })}
                          </button>
                        ) : null}
                      </div>
                    </div>
                    <Bell className="h-5 w-5 text-muted-foreground" />
                  </div>
                  {msg && <p className="mt-2 text-sm font-semibold text-[#105D33]">{msg}</p>}
                </div>

                <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-4">
                  {[

                    { href: `/restaurant/owner/menu${ridQ}`, title: t("restaurant.dailyMenu"), icon: LayoutGrid },
                    { href: `/restaurant/owner/dishes${ridQ}`, title: t("restaurant.editTemplate"), icon: ChefHat },
                    { href: `/restaurant/owner/settings${ridQ}`, title: t("restaurant.businessHours"), icon: Clock3 },
                    { href: `/restaurant/owner/identity${ridQ}`, title: t("restaurant.identityVerification"), icon: UtensilsCrossed },
                  ].map((l) => {
                    const Icon = l.icon;
                    return (
                      <Link
                        key={l.href}
                        href={l.href}
                        className="flex flex-col items-center gap-2 text-center text-sm rounded-xl border border-border bg-white p-4 shadow-sm"
                      >
                        <span className="flex h-10 w-10 items-center justify-center rounded-lg bg-[#ECFDF5] text-[#105D33]">
                          <Icon className="h-5 w-5" />
                        </span>
                        <p className="font-bold">{l.title}</p>
                      </Link>
                    );
                  })}
                </div>
                {stats && (
                  <div className="grid grid-cols-2 gap-2 sm:grid-cols-4" data-testid="restaurant-owner-stats">
                    <StatCard label={t("restaurant.statNew", { defaultValue: "New Orders" })} value={stats.orders.new} highlight />
                    <StatCard label={t("restaurant.statPreparing", { defaultValue: "Preparing" })} value={stats.orders.preparing} />
                    <StatCard label={t("restaurant.statReady", { defaultValue: "Ready" })} value={stats.orders.ready} />
                    <StatCard label={t("restaurant.statCompleted", { defaultValue: "Completed" })} value={stats.orders.completed} />
                  </div>
                )}

                {stats && <a className="flex min-h-11 items-center justify-between rounded-xl border p-3 text-sm font-semibold"
                  href={`/restaurant/owner/reservations${ridQ}`}>
                  {t("restaurant.pendingBookings")}
                  <span className="rounded-full bg-emerald-100 px-3 py-1 text-emerald-900">{stats.reservations.pending}</span>
                </a>}
                {stats && (stats.avgRating > 0 || stats.ratingCount > 0) ? (
                  <p className="inline-flex items-center gap-1.5 text-sm font-semibold text-[#334155]">
                    <Star className="h-4 w-4 fill-amber-400 text-amber-400" />
                    {stats.avgRating.toFixed(1)} ({stats.ratingCount} reviews)
                  </p>
                ) : null}

                {active.businessType === "food_truck" && (
                  <div className="rounded-xl border border-border bg-white p-4 shadow-sm">
                    <p className="text-sm font-extrabold">{t("restaurant.updateTruckLocation", { defaultValue: "Update operating location" })}</p>
                    <p className="mt-1 text-xs text-muted-foreground">
                      {t("restaurant.truckLocationNote", {
                        defaultValue: "Publish where you are serving now. Flexa does not continuously track private GPS.",
                      })}
                    </p>
                    <div className="mt-2 flex flex-col gap-2 sm:flex-row sm:items-center">
                      <input
                        value={truckLabel}
                        onChange={(e) => setTruckLabel(e.target.value)}
                        className="h-11 flex-1 rounded-lg border px-3 text-sm"
                        placeholder={t("restaurant.locationPlaceholder", { defaultValue: "e.g. Near City Hall, WPB" })}
                      />
                      <button
                        type="button"
                        onClick={() => void publishTruckLocation()}
                        className={cn(OWNER_CTA, "border border-[#105D33]/30 text-[#105D33]")}
                      >
                        {t("restaurant.publishLabel", { defaultValue: "Publish label" })}
                      </button>
                      <button
                        type="button"
                        onClick={() => void publishTruckLocation({ withGps: true })}
                        className={cn(OWNER_CTA, "bg-[#105D33] text-white")}
                        data-testid="truck-publish-gps"
                      >
                        {t("restaurant.publishWithGps", { defaultValue: "Publish + GPS" })}
                      </button>
                    </div>
                  </div>
                )}

                <section>
                  <div className="mb-2 flex items-center justify-between">
                    <h3 className="font-extrabold">{t("restaurant.incomingOrders", { defaultValue: "Incoming orders" })}</h3>
                    <Link href={`/restaurant/owner/orders${ridQ}`} className="text-xs font-bold text-[#105D33]">
                      {t("restaurant.seeAll", { defaultValue: "See all" })}
                    </Link>
                  </div>
                  {ordersState === "loading" ? (
                    <p>{t("common.loading")}</p>
                  ) : ordersState === "error" ? (
                    <button className="min-h-11 font-bold" onClick={() => retry(n => n + 1)}>
                      {t("restaurant.retryLoad")}
                    </button>
                  ) : orders.filter((o) => isIncoming(o.status)).length === 0 ? (
                    <p className="text-sm text-muted-foreground">{t("restaurant.noOrders")}</p>
                  ) : (
                    <ul className="space-y-2">
                      {orders.filter((o) => isIncoming(o.status)).slice(0, 5).map((o) => (
                        <li key={o.id} className="rounded-xl border border-border bg-white p-3 shadow-sm">
                          <div className="flex items-start justify-between gap-2">
                            <div>
                              <p className="font-extrabold">#{o.id}</p>
                              <p className="text-xs text-muted-foreground">
                                {new Date(o.createdAt).toLocaleString()} · {o.fulfillment}
                              </p>
                              <p className="mt-1 text-sm font-semibold">{formatMoney(o.total, o.currency)}</p>
                              {o.specialInstructions && (
                                <p className="mt-1 text-xs text-muted-foreground">{o.specialInstructions}</p>
                              )}
                            </div>
                            <span className="rounded-full bg-red-100 px-2 py-0.5 text-[10px] font-bold uppercase text-red-700">
                              {t("restaurant.orderPending")}
                            </span>
                          </div>
                          <div className="mt-3 flex flex-wrap gap-2">
                            <button
                              type="button"
                              onClick={() => void setStatus(o.id, "confirmed")}
                              className={cn(OWNER_CTA, "h-10 bg-[#105D33] text-white")}
                            >
                              {t("restaurant.accept", { defaultValue: "Accept" })}
                            </button>
                            <button
                              type="button"
                              onClick={() => void setStatus(o.id, "rejected")}
                              className={cn(OWNER_CTA, "h-10 border border-red-300 text-red-600")}
                            >
                              {t("restaurant.reject", { defaultValue: "Reject" })}
                            </button>
                          </div>
                        </li>
                      ))}
                    </ul>
                  )}
                </section>


              </div>
            )}
          </div>
        </div>
      </RestaurantShell>
    </RestaurantPageGate>
  );
}

function StatCard({ label, value, highlight }: { label: string; value: number; highlight?: boolean }) {
  return (
    <div
      className={cn(
        "rounded-xl border p-3 text-center shadow-sm",
        highlight ? "border-[#105D33]/35 bg-[#ECFDF5]" : "border-border bg-white",
      )}
    >
      <p className="text-2xl font-extrabold text-[#105D33]">{value}</p>
      <p className="mt-0.5 text-[11px] font-semibold text-muted-foreground">{label}</p>
    </div>
  );
}
