/**
 * Flexa Restaurant desktop chrome — reference header + green secondary nav.
 */
import { useEffect, useState, type FormEvent, type ReactNode } from "react";
import { Link, useLocation } from "wouter";
import { useTranslation } from "react-i18next";
import {
  ChevronDown,
  ClipboardList,
  Globe,
  Home,
  Menu,
  MessageCircle,
  Plus,
  Search,
  ShoppingBag,
  User,
  UtensilsCrossed,
} from "lucide-react";
import { useAuth } from "@/contexts/auth";
import { useSocket } from "@/hooks/useSocket";
import { COUNTRY_FLAGS, SUPPORTED_COUNTRIES } from "@/lib/countries";
import { PUBLIC_LANGUAGES, setLanguage, type SupportedLanguage } from "@/i18n";
import { cn } from "@/lib/utils";
import { useShoppingLocation } from "@/contexts/shopping-location";
import { cartTotals, getRestaurantCart } from "@/lib/restaurantCart";
import { restaurantRegistrationCountries } from "@/lib/restaurantCountryPolicy";

const UNREAD_POLL_MS = 60_000;

function useUnreadMessageCount(): number {
  const { user } = useAuth();
  const socket = useSocket();
  const [count, setCount] = useState(0);
  useEffect(() => {
    if (!user) {
      setCount(0);
      return;
    }
    let cancelled = false;
    const fetchCount = async () => {
      try {
        const tk = localStorage.getItem("flexamarket_token");
        if (!tk) return;
        const res = await fetch("/api/conversations/unread-count", {
          headers: { Authorization: `Bearer ${tk}` },
        });
        if (!res.ok) return;
        const data = await res.json();
        if (!cancelled) setCount(typeof data.count === "number" ? data.count : 0);
      } catch {
        /* non-critical */
      }
    };
    void fetchCount();
    const iv = setInterval(fetchCount, UNREAD_POLL_MS);
    const unsub = socket.onNewMessage(() => {
      void fetchCount();
    });
    return () => {
      cancelled = true;
      clearInterval(iv);
      unsub();
    };
  }, [user, socket]);
  return count;
}

function useCartItemCount(): number {
  const [count, setCount] = useState(0);
  useEffect(() => {
    const sync = () => setCount(cartTotals(getRestaurantCart()).itemCount);
    sync();
    window.addEventListener("storage", sync);
    window.addEventListener("focus", sync);
    const iv = window.setInterval(sync, 2000);
    return () => {
      window.removeEventListener("storage", sync);
      window.removeEventListener("focus", sync);
      clearInterval(iv);
    };
  }, []);
  return count;
}

const NAV_LINKS = [
  { href: "/restaurant/discover", label: "All Cuisines" },
  { href: "/restaurant/restaurants", label: "Restaurants" },
  { href: "/restaurant/discover?sort=popular", label: "Popular Dishes" },
  { href: "/restaurant/discover?openNow=1", label: "Deals" },
  { href: "/restaurant/discover?sort=new", label: "New Restaurants" },
] as const;

export function RestaurantDesktopChrome({
  searchValue,
  onSearchChange,
  onSearchSubmit,
  country,
  onCountryChange,
  trailing,
}: {
  searchValue?: string;
  onSearchChange?: (v: string) => void;
  onSearchSubmit?: (q: string) => void;
  country?: string;
  onCountryChange?: (c: string) => void;
  trailing?: ReactNode;
}) {
  const { t, i18n } = useTranslation();
  const { user } = useAuth();
  const [, setLocation] = useLocation();
  const unread = useUnreadMessageCount();
  const cartCount = useCartItemCount();
  const shopping = useShoppingLocation();
  const [q, setQ] = useState(searchValue ?? "");
  const [countryOpen, setCountryOpen] = useState(false);
  const [langOpen, setLangOpen] = useState(false);

  useEffect(() => {
    if (searchValue != null) setQ(searchValue);
  }, [searchValue]);

  const activeCountry = country || shopping.country || user?.country || "Haiti";
  const langCode = (i18n.language || "en").slice(0, 2).toUpperCase();
  const countryOptions = restaurantRegistrationCountries([...SUPPORTED_COUNTRIES]);

  const submitSearch = (e?: FormEvent) => {
    e?.preventDefault();
    const next = q.trim();
    onSearchChange?.(next);
    if (onSearchSubmit) onSearchSubmit(next);
    else if (next) setLocation(`/restaurant/discover?q=${encodeURIComponent(next)}`);
    else setLocation("/restaurant/discover");
  };

  return (
    <div className="hidden lg:block" data-testid="restaurant-desktop-chrome">
      <div className="border-b border-border/70 bg-white">
        <div className="mx-auto flex w-full max-w-[1440px] items-center gap-4 px-5 py-3">
          <Link href="/restaurant" className="flex shrink-0 items-center gap-2.5" data-testid="restaurant-brand">
            <span className="flex h-11 w-11 items-center justify-center rounded-full bg-[#105D33] text-white shadow-sm">
              <UtensilsCrossed className="h-5 w-5" />
            </span>
            <span className="leading-tight">
              <span className="block text-[18px] font-extrabold tracking-tight text-[#105D33]">
                Flexa Restaurant
              </span>
              <span className="block text-[11px] font-semibold text-[#334155]">
                {t("restaurant.brandLineDesktop", {
                  defaultValue: "Order · Discover · List Your Restaurant",
                })}
              </span>
            </span>
          </Link>

          <form onSubmit={submitSearch} className="relative mx-2 flex min-w-0 flex-1 max-w-3xl">
            <input
              value={q}
              onChange={(e) => {
                setQ(e.target.value);
                onSearchChange?.(e.target.value);
              }}
              placeholder={t("restaurant.searchPlaceholderDesktop", {
                defaultValue: "Search restaurants, cuisines or dishes...",
              })}
              className="h-11 w-full rounded-full border border-[#D1D5DB] bg-white pl-4 pr-14 text-sm outline-none ring-[#105D33] focus:ring-2"
              data-testid="restaurant-desktop-search"
            />
            <button
              type="submit"
              className="absolute right-1 top-1 flex h-9 w-9 items-center justify-center rounded-full bg-[#105D33] text-white hover:bg-[#0d4c29]"
              aria-label={t("buttons.search", { defaultValue: "Search" })}
            >
              <Search className="h-4 w-4" />
            </button>
          </form>

          <div className="flex shrink-0 items-center gap-1.5">
            <div className="relative">
              <button
                type="button"
                onClick={() => {
                  setCountryOpen((v) => !v);
                  setLangOpen(false);
                }}
                className="inline-flex h-10 items-center gap-1.5 rounded-lg px-2 text-[13px] font-semibold text-[#334155] hover:bg-muted"
                data-testid="restaurant-country-selector"
              >
                <span>{COUNTRY_FLAGS[activeCountry] || "🌍"}</span>
                <span className="max-w-[5.5rem] truncate">{activeCountry}</span>
                <ChevronDown className="h-3.5 w-3.5 opacity-60" />
              </button>
              {countryOpen ? (
                <div className="absolute right-0 z-50 mt-1 max-h-72 w-56 overflow-y-auto rounded-xl border border-border bg-white py-1 shadow-lg">
                  {countryOptions.map((c) => (
                    <button
                      key={c}
                      type="button"
                      className="flex w-full items-center gap-2 px-3 py-2 text-left text-sm hover:bg-muted"
                      onClick={() => {
                        onCountryChange?.(c);
                        shopping.setGuestCountry(c);
                        setCountryOpen(false);
                      }}
                    >
                      <span>{COUNTRY_FLAGS[c]}</span>
                      <span>{c}</span>
                    </button>
                  ))}
                </div>
              ) : null}
            </div>

            <div className="relative">
              <button
                type="button"
                onClick={() => {
                  setLangOpen((v) => !v);
                  setCountryOpen(false);
                }}
                className="inline-flex h-10 items-center gap-1 rounded-lg px-2 text-[13px] font-semibold text-[#334155] hover:bg-muted"
                data-testid="restaurant-language-selector"
              >
                <Globe className="h-4 w-4" />
                {langCode}
                <ChevronDown className="h-3.5 w-3.5 opacity-60" />
              </button>
              {langOpen ? (
                <div className="absolute right-0 z-50 mt-1 w-40 rounded-xl border border-border bg-white py-1 shadow-lg">
                  {PUBLIC_LANGUAGES.map((lang) => (
                    <button
                      key={lang.code}
                      type="button"
                      className="flex w-full px-3 py-2 text-left text-sm hover:bg-muted"
                      onClick={() => {
                        setLanguage(lang.code as SupportedLanguage);
                        setLangOpen(false);
                      }}
                    >
                      {lang.name}
                    </button>
                  ))}
                </div>
              ) : null}
            </div>

            <Link
              href="/messages"
              className="relative inline-flex h-10 items-center gap-1.5 rounded-lg px-2 text-[13px] font-semibold text-[#334155] hover:bg-muted"
              data-testid="restaurant-messages"
            >
              <MessageCircle className="h-4 w-4" />
              <span className="hidden xl:inline">Messages</span>
              {unread > 0 ? (
                <span className="absolute -right-0.5 -top-0.5 flex h-4 min-w-4 items-center justify-center rounded-full bg-red-500 px-1 text-[10px] font-bold text-white">
                  {unread > 99 ? "99+" : unread}
                </span>
              ) : null}
            </Link>

            <Link
              href="/restaurant/my-orders"
              className="inline-flex h-10 items-center gap-1.5 rounded-lg px-2 text-[13px] font-semibold text-[#334155] hover:bg-muted"
              data-testid="restaurant-orders"
            >
              <ClipboardList className="h-4 w-4" />
              <span className="hidden xl:inline">Orders</span>
            </Link>

            <Link
              href="/restaurant/cart"
              className="relative inline-flex h-10 items-center gap-1.5 rounded-lg px-2 text-[13px] font-semibold text-[#334155] hover:bg-muted"
              data-testid="restaurant-cart"
            >
              <ShoppingBag className="h-4 w-4" />
              <span className="hidden xl:inline">Cart</span>
              {cartCount > 0 ? (
                <span className="absolute -right-0.5 -top-0.5 flex h-4 min-w-4 items-center justify-center rounded-full bg-[#105D33] px-1 text-[10px] font-bold text-white">
                  {cartCount > 99 ? "99+" : cartCount}
                </span>
              ) : null}
            </Link>

            <Link
              href={user ? "/profile" : "/auth/login?next=%2Frestaurant"}
              className="inline-flex h-10 w-10 items-center justify-center rounded-full border border-border text-[#64748B] hover:bg-muted"
              aria-label="Account"
              data-testid="restaurant-account"
            >
              <User className="h-4 w-4" />
            </Link>

            <Link
              href="/"
              className="ml-1 inline-flex h-10 items-center gap-1.5 rounded-full border border-[#105D33]/25 bg-[#ECFDF5] px-3 text-[12px] font-bold text-[#105D33] hover:bg-[#D1FAE5]"
              data-testid="restaurant-exit-to-market"
            >
              <Home className="h-3.5 w-3.5" />
              Flexa Market
            </Link>
            {trailing}
          </div>
        </div>
      </div>

      <div className="bg-[#105D33] text-white">
        <div className="mx-auto flex w-full max-w-[1440px] items-center gap-1 px-5 py-2">
          <Link
            href="/restaurant/discover"
            className="inline-flex items-center gap-2 rounded-md bg-[#147A42] px-3 py-2 text-[13px] font-bold hover:bg-[#169248]"
            data-testid="restaurant-nav-all-cuisines"
          >
            <Menu className="h-4 w-4" />
            All Cuisines
          </Link>
          {NAV_LINKS.filter((l) => l.label !== "All Cuisines").map((l) => (
            <Link
              key={l.label}
              href={l.href}
              className="rounded-md px-3 py-2 text-[13px] font-semibold text-white/95 hover:bg-white/10"
              data-testid={`restaurant-nav-${l.label.toLowerCase().replace(/\s+/g, "-")}`}
            >
              {l.label}
            </Link>
          ))}
          <div className="flex-1" />
          <Link
            href="/restaurant/add"
            className="inline-flex h-11 items-center gap-1.5 rounded-lg bg-[#FFCC00] px-4 text-[13px] font-extrabold text-[#111827] hover:bg-[#F5C400]"
            data-testid="restaurant-nav-add"
          >
            <Plus className="h-4 w-4" />
            Add Restaurant
          </Link>
        </div>
      </div>
    </div>
  );
}

export function RestaurantMobileTopBar({ actions }: { actions?: ReactNode }) {
  const { t } = useTranslation();
  const [location] = useLocation();
  const atHome = location === "/restaurant" || location === "/restaurant/";
  const brand = t("nav.flexaRestaurant", { defaultValue: "Flexa Restaurant" });

  return (
    <header className="sticky top-0 z-30 border-b border-[hsl(152,30%,22%)]/20 bg-[hsl(152,55%,16%)] text-white lg:hidden">
      <div className="mx-auto flex max-w-5xl items-center gap-2 px-3 py-3 sm:gap-3 sm:px-4">
        <Link href="/restaurant" className="flex min-w-0 flex-1 items-center gap-2">
          <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-white text-[hsl(152,65%,20%)] shadow-sm">
            <UtensilsCrossed className="h-5 w-5" />
          </span>
          <div className="min-w-0">
            <h1 className="truncate text-[16px] font-extrabold leading-tight tracking-tight">{brand}</h1>
            {!atHome ? (
              <p className="truncate text-[11px] text-white/70">
                {t("restaurant.brandLine", { defaultValue: "Order · Discover · List" })}
              </p>
            ) : null}
          </div>
        </Link>
        <Link
          href="/restaurant/add"
          className="inline-flex h-9 items-center gap-1 rounded-lg bg-[#FFCC00] px-2.5 text-[11px] font-extrabold text-[#111827]"
          data-testid="restaurant-mobile-add"
        >
          <Plus className="h-3.5 w-3.5" />
          Add
        </Link>
        <Link
          href="/"
          className="inline-flex items-center gap-1.5 rounded-full bg-white px-2.5 py-2 text-[11px] font-bold text-[hsl(152,65%,18%)]"
        >
          <Home className="h-3.5 w-3.5" />
          Market
        </Link>
        {actions}
      </div>
    </header>
  );
}

export function restaurantChromeClassName(...parts: Array<string | false | null | undefined>) {
  return cn(parts);
}
