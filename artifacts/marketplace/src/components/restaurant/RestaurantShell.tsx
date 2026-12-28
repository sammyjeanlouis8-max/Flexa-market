import { useEffect, useMemo, useState, type ReactNode } from "react";
import { Link, useLocation } from "wouter";
import { useTranslation } from "react-i18next";
import {
  Bell,
  CalendarClock,
  ClipboardList,
  Home,
  LayoutGrid,
  Search,
  ShoppingBag,
  User,
  Leaf,
  UtensilsCrossed,
} from "lucide-react";
import { cn } from "@/lib/utils";
import {
  RestaurantDesktopChrome,
  RestaurantMobileTopBar,
} from "@/components/restaurant/RestaurantDesktopChrome";
import { cartTotals, getRestaurantCart } from "@/lib/restaurantCart";

const TABS = [
  {
    href: "/restaurant",
    labelKey: "restaurant.tabHome",
    fallback: "Home",
    icon: LayoutGrid,
    match: (p: string) =>
      p === "/restaurant"
      || p.startsWith("/restaurant/discover")
      || p.startsWith("/restaurant/search")
      || p.startsWith("/restaurant/map")
      || p.startsWith("/restaurant/restaurants")
      || p.startsWith("/restaurant/food-trucks")
      || p.startsWith("/restaurant/home-kitchens")
      || p.startsWith("/restaurant/bakeries")
      || p.startsWith("/restaurant/catering")
      || /^\/restaurant\/\d+/.test(p),
  },
  {
    href: "/restaurant/my-orders",
    labelKey: "restaurant.tabOrders",
    fallback: "Orders",
    icon: ShoppingBag,
    match: (p: string) => p.startsWith("/restaurant/my-orders"),
  },
  {
    href: "/restaurant/my-reservations",
    labelKey: "restaurant.tabReservations",
    fallback: "Reservations",
    icon: CalendarClock,
    match: (p: string) => p.startsWith("/restaurant/my-reservations"),
  },
  {
    href: "/restaurant/owner",
    labelKey: "restaurant.tabMyRestaurant",
    fallback: "My restaurant",
    icon: UtensilsCrossed,
    match: (p: string) =>
      p.startsWith("/restaurant/owner")
      || p.startsWith("/restaurant/add")
      || p.startsWith("/restaurant/identity")
      || p.startsWith("/restaurant/food-safety"),
  },
] as const;

const HOME_TABS = [
  { href: "/restaurant", labelKey: "restaurant.tabHome", fallback: "Home", icon: Home, match: (p: string) => p === "/restaurant" || p === "/restaurant/" },
  { href: "/restaurant/discover", labelKey: "restaurant.tabDiscoverNav", fallback: "Discover", icon: Search, match: (p: string) => p.startsWith("/restaurant/discover") || p.startsWith("/restaurant/search") || p.startsWith("/restaurant/map") },
  { href: "/restaurant/cart", labelKey: "restaurant.tabCart", fallback: "Cart", icon: ShoppingBag, match: (p: string) => p.startsWith("/restaurant/cart") || p.startsWith("/restaurant/checkout") },
  { href: "/restaurant/my-orders", labelKey: "restaurant.tabMyOrders", fallback: "Orders", icon: ClipboardList, match: (p: string) => p.startsWith("/restaurant/my-orders") },
  { href: "/restaurant/owner", labelKey: "restaurant.tabProfile", fallback: "Profile", icon: User, match: (p: string) => p.startsWith("/restaurant/owner") },
] as const;

export function RestaurantShell({
  children,
  title,
  subtitle,
  actions,
  searchValue,
  onSearchChange,
  onSearchSubmit,
  country,
  onCountryChange,
  dense = false,
  home = false,
  detail = false,
}: {
  children: ReactNode;
  title?: string;
  subtitle?: string;
  actions?: ReactNode;
  searchValue?: string;
  onSearchChange?: (v: string) => void;
  onSearchSubmit?: (q: string) => void;
  country?: string;
  onCountryChange?: (c: string) => void;
  dense?: boolean;
  home?: boolean;
  /** Dish detail owns its own back / title / cart header. */
  detail?: boolean;
}) {
  const { t } = useTranslation();
  const [location, setLocation] = useLocation();
  const brand = t("nav.flexaRestaurant", { defaultValue: "Flexa Restaurant" });
  const tabs = useMemo(() => TABS, []);
  const [cartCount, setCartCount] = useState(0);

  useEffect(() => {
    const prev = document.title;
    document.title = title ? `${title} · ${brand}` : brand;
    return () => {
      document.title = prev;
    };
  }, [brand, title]);

  useEffect(() => {
    if (!home) return;
    const sync = () => setCartCount(cartTotals(getRestaurantCart()).itemCount);
    sync();
    window.addEventListener("focus", sync);
    const id = window.setInterval(sync, 1500);
    return () => {
      window.removeEventListener("focus", sync);
      window.clearInterval(id);
    };
  }, [home, location]);

  return (
    <div className={`min-h-dvh ${home ? "bg-[#F4F6F5]" : detail ? "bg-white" : "bg-[#F8FAFC] dark:bg-[hsl(152,14%,8%)]"}`} data-testid="restaurant-shell">
      <div className={home || detail ? "hidden lg:block" : undefined}>
        <RestaurantDesktopChrome
          searchValue={searchValue}
          onSearchChange={onSearchChange}
          onSearchSubmit={onSearchSubmit}
          country={country}
          onCountryChange={onCountryChange}
          trailing={actions}
        />
      </div>
      {home ? (
        <header className="bg-[#0B5A32] px-4 pb-4 pt-3 text-white lg:hidden" data-testid="restaurant-home-header">
          <div className="flex items-center gap-2">
            <Link href="/restaurant" className="flex min-w-0 flex-1 items-center gap-2">
              <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-white text-[#0B5A32]">
                <Leaf className="h-5 w-5" />
              </span>
              <span className="min-w-0">
                <span className="block truncate text-[18px] font-extrabold leading-tight">{brand}</span>
                <span className="block truncate text-[12px] text-white/80">{t("restaurant.brandLineHome", { defaultValue: "Order · Discover" })}</span>
              </span>
            </Link>
            <Link href="/notifications" className="inline-flex h-10 w-10 items-center justify-center" aria-label={t("restaurant.notifications", { defaultValue: "Notifications" })}>
              <Bell className="h-5 w-5" />
            </Link>
            <Link href="/" className="inline-flex h-9 items-center rounded-full bg-white px-3 text-[13px] font-extrabold text-[#0B5A32]">
              Market
            </Link>
          </div>
          <label className="mt-3 flex min-h-12 items-center gap-2 rounded-full bg-white px-4 text-[#667085] shadow-sm">
            <Search className="h-4 w-4" />
            <input
              value={searchValue || ""}
              onChange={(event) => onSearchChange?.(event.target.value)}
              onKeyDown={(event) => {
                if (event.key === "Enter") onSearchSubmit?.(searchValue || "");
              }}
              placeholder={t("restaurant.searchPlaceholderHome", { defaultValue: "Search for a restaurant, a dish..." })}
              className="min-w-0 flex-1 bg-transparent text-sm font-semibold text-[#111827] outline-none placeholder:font-medium placeholder:text-[#98A2B3]"
              data-testid="restaurant-home-search"
            />
          </label>
        </header>
      ) : detail ? null : (
        <RestaurantMobileTopBar actions={actions} />
      )}

      <nav
        className={`${home || detail ? "hidden" : "flex"} gap-1 overflow-x-auto border-b border-border/60 bg-white px-3 py-2 lg:hidden`}
        aria-label="Flexa Restaurant"
      >
        {tabs.map((tab) => {
          const active = tab.match(location);
          const Icon = tab.icon;
          return (
            <Link
              key={tab.href}
              href={tab.href}
              className={cn(
                "inline-flex shrink-0 items-center gap-1.5 rounded-lg px-3 py-1.5 text-[12px] font-semibold transition-colors",
                active ? "bg-[#105D33] text-white" : "text-[#334155] hover:bg-muted",
              )}
            >
              <Icon className="h-3.5 w-3.5" />
              {t(tab.labelKey, { defaultValue: tab.fallback })}
            </Link>
          );
        })}
      </nav>

      <main
        className={cn(
          home
            ? "mx-auto w-full px-4 pb-28 pt-4 lg:px-5 lg:pb-8 lg:pt-5"
            : detail
              ? "mx-auto w-full px-0 py-0"
              : "mx-auto w-full px-3 py-4 pb-24 sm:px-4 sm:py-5",
          !home && !detail && (dense ? "lg:px-5 lg:py-5" : "lg:px-5"),
        )}
        style={{ maxWidth: home ? 720 : 1440 }}
      >
        {(title || subtitle) && (
          <div className="mb-4">
            {title && (
              <h2 className="text-xl font-extrabold tracking-tight text-foreground sm:text-2xl">{title}</h2>
            )}
            {subtitle && <p className="mt-1 text-sm text-muted-foreground">{subtitle}</p>}
          </div>
        )}
        {children}
      </main>

      {home ? (
        <nav className="fixed inset-x-0 bottom-0 z-40 border-t border-[#E4E7EC] bg-white px-1 pb-[max(8px,env(safe-area-inset-bottom))] pt-1 lg:hidden" aria-label="Flexa Restaurant" data-testid="restaurant-home-bottom-nav">
          <div className="mx-auto grid max-w-lg grid-cols-5">
            {HOME_TABS.map((tab) => {
              const active = tab.match(location);
              const Icon = tab.icon;
              return (
                <button
                  key={tab.href}
                  type="button"
                  onClick={() => setLocation(tab.href)}
                  className={`flex min-h-12 flex-col items-center justify-center gap-0.5 text-[11px] font-bold ${active ? "text-[#008A36]" : "text-[#667085]"}`}
                >
                  <span className="relative">
                    <Icon className="h-5 w-5" />
                    {tab.href === "/restaurant/cart" && cartCount > 0 ? (
                      <span className="absolute -right-2 -top-1 inline-flex h-4 min-w-4 items-center justify-center rounded-full bg-[#E11D48] px-1 text-[9px] font-extrabold text-white">{cartCount}</span>
                    ) : null}
                  </span>
                  {t(tab.labelKey, { defaultValue: tab.fallback })}
                </button>
              );
            })}
          </div>
        </nav>
      ) : null}
    </div>
  );
}

export function RestaurantEmpty({
  title,
  body,
  action,
}: {
  title: string;
  body: string;
  action?: ReactNode;
}) {
  return (
    <div
      className="flex flex-col items-center justify-center rounded-xl border border-dashed border-border bg-white px-6 py-10 text-center dark:bg-[hsl(152,16%,12%)]"
      data-testid="restaurant-empty"
    >
      <span className="flex h-12 w-12 items-center justify-center rounded-full bg-[#ECFDF5] text-[#105D33]">
        <UtensilsCrossed className="h-6 w-6" />
      </span>
      <h2 className="mt-3 text-[15px] font-bold text-foreground">{title}</h2>
      <p className="mx-auto mt-1.5 max-w-sm text-[13px] leading-relaxed text-muted-foreground">{body}</p>
      {action ? <div className="mt-4 flex flex-wrap items-center justify-center gap-2">{action}</div> : null}
    </div>
  );
}

export function RestaurantNotice({ children }: { children: ReactNode }) {
  return (
    <p className="rounded-xl border border-[hsl(152,35%,75%)] bg-[hsl(152,40%,95%)] px-3 py-2 text-xs text-[hsl(152,45%,22%)] dark:border-[hsl(152,25%,30%)] dark:bg-[hsl(152,20%,14%)] dark:text-[hsl(152,40%,80%)]">
      {children}
    </p>
  );
}
