import { useEffect, useMemo, type ReactNode } from "react";
import { Link, useLocation } from "wouter";
import { useTranslation } from "react-i18next";
import {
  CalendarClock,
  LayoutGrid,
  ShoppingBag,
  UtensilsCrossed,
} from "lucide-react";
import { cn } from "@/lib/utils";
import {
  RestaurantDesktopChrome,
  RestaurantMobileTopBar,
} from "@/components/restaurant/RestaurantDesktopChrome";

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
  /** Dish detail owns its own back / title / cart header. */
  detail?: boolean;
}) {
  const { t } = useTranslation();
  const [location] = useLocation();
  const brand = t("nav.flexaRestaurant", { defaultValue: "Flexa Restaurant" });
  const tabs = useMemo(() => TABS, []);

  useEffect(() => {
    const prev = document.title;
    document.title = title ? `${title} · ${brand}` : brand;
    return () => {
      document.title = prev;
    };
  }, [brand, title]);

  return (
    <div className={`min-h-dvh ${detail ? "bg-white" : "bg-[#F8FAFC] dark:bg-[hsl(152,14%,8%)]"}`} data-testid="restaurant-shell">
      <div className={detail ? "hidden lg:block" : undefined}>
        <RestaurantDesktopChrome
          searchValue={searchValue}
          onSearchChange={onSearchChange}
          onSearchSubmit={onSearchSubmit}
          country={country}
          onCountryChange={onCountryChange}
          trailing={actions}
        />
      </div>
      {detail ? null : <RestaurantMobileTopBar actions={actions} />}

      <nav
        className={`${detail ? "hidden" : "flex"} gap-1 overflow-x-auto border-b border-border/60 bg-white px-3 py-2 lg:hidden`}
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
          detail ? "mx-auto w-full px-0 py-0" : "mx-auto w-full px-3 py-4 pb-24 sm:px-4 sm:py-5",
          !detail && (dense ? "lg:px-5 lg:py-5" : "lg:px-5"),
        )}
        style={{ maxWidth: 1440 }}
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
