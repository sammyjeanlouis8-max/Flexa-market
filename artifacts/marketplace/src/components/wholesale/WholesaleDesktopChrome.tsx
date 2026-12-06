/**
 * Flexa Wholesale desktop chrome — reference header + green secondary nav.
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
  Store,
  User,
  Warehouse,
} from "lucide-react";
import { useAuth } from "@/contexts/auth";
import { useSocket } from "@/hooks/useSocket";
import { COUNTRY_FLAGS, SUPPORTED_COUNTRIES } from "@/lib/countries";
import { PUBLIC_LANGUAGES, setLanguage, type SupportedLanguage } from "@/i18n";
import { cn } from "@/lib/utils";
import { useShoppingLocation } from "@/contexts/shopping-location";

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

const NAV_LINKS = [
  { href: "/wholesale/categories", label: "All Categories", icon: true },
  { href: "/wholesale/deals", label: "Wholesale Deals" },
  { href: "/wholesale/map", label: "Suppliers" },
  { href: "/wholesale/warehouses", label: "Warehouses" },
  { href: "/wholesale/recent", label: "New Arrivals" },
  { href: "/wholesale/deals?mode=quote", label: "Bulk Request" },
] as const;

export function WholesaleDesktopChrome({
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
  const shopping = useShoppingLocation();
  const [q, setQ] = useState(searchValue ?? "");
  const [countryOpen, setCountryOpen] = useState(false);
  const [langOpen, setLangOpen] = useState(false);

  useEffect(() => {
    if (searchValue != null) setQ(searchValue);
  }, [searchValue]);

  const activeCountry =
    country ||
    shopping.country ||
    user?.country ||
    "Haiti";
  const langCode = (i18n.language || "en").slice(0, 2).toUpperCase();

  const submitSearch = (e?: FormEvent) => {
    e?.preventDefault();
    const next = q.trim();
    onSearchChange?.(next);
    if (onSearchSubmit) onSearchSubmit(next);
    else if (next) setLocation(`/wholesale/search?q=${encodeURIComponent(next)}`);
    else setLocation("/wholesale/search");
  };

  return (
    <div className="hidden lg:block" data-testid="wholesale-desktop-chrome">
      {/* Top white bar */}
      <div className="border-b border-border/70 bg-white">
        <div className="mx-auto flex max-w-[1400px] items-center gap-4 px-5 py-3">
          <Link href="/wholesale" className="flex shrink-0 items-center gap-2.5" data-testid="wholesale-brand">
            <span className="flex h-11 w-11 items-center justify-center rounded-xl bg-[#105D33] text-white shadow-sm">
              <Warehouse className="h-5 w-5" />
            </span>
            <span className="leading-tight">
              <span className="block text-[18px] font-extrabold tracking-tight text-[#0F172A]">
                Flexa Wholesale
              </span>
              <span className="block text-[11px] font-semibold text-[#105D33]">
                {t("wholesale.brandLineDesktop", {
                  defaultValue: "B2B Marketplace · Buy in Bulk",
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
              placeholder={t("wholesale.searchPlaceholderDesktop", {
                defaultValue: "Search wholesale products, suppliers, categories...",
              })}
              className="h-11 w-full rounded-full border border-[#D1D5DB] bg-white pl-4 pr-14 text-sm outline-none ring-[#105D33] focus:ring-2"
              data-testid="wholesale-desktop-search"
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
                data-testid="wholesale-country-selector"
              >
                <span>{activeCountry ? COUNTRY_FLAGS[activeCountry] || "🌍" : "🌍"}</span>
                <span className="max-w-[5.5rem] truncate">{activeCountry || "Country"}</span>
                <ChevronDown className="h-3.5 w-3.5 opacity-60" />
              </button>
              {countryOpen ? (
                <div className="absolute right-0 z-50 mt-1 max-h-72 w-56 overflow-y-auto rounded-xl border border-border bg-white py-1 shadow-lg">
                  {SUPPORTED_COUNTRIES.map((c) => (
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
                data-testid="wholesale-language-selector"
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
              data-testid="wholesale-messages"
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
              href="/wholesale/orders"
              className="inline-flex h-10 items-center gap-1.5 rounded-lg px-2 text-[13px] font-semibold text-[#334155] hover:bg-muted"
              data-testid="wholesale-orders"
            >
              <ClipboardList className="h-4 w-4" />
              <span className="hidden xl:inline">Orders</span>
            </Link>

            <Link
              href="/wholesale/seller"
              className="inline-flex h-10 items-center gap-1.5 rounded-lg px-2 text-[13px] font-semibold text-[#334155] hover:bg-muted"
              data-testid="wholesale-seller-center"
            >
              <Store className="h-4 w-4" />
              <span className="hidden xl:inline">Seller Center</span>
            </Link>

            <Link
              href={user ? "/profile" : "/auth/login"}
              className="inline-flex h-10 w-10 items-center justify-center rounded-full border border-border text-[#64748B] hover:bg-muted"
              aria-label="Account"
              data-testid="wholesale-account"
            >
              <User className="h-4 w-4" />
            </Link>

            <Link
              href="/"
              className="ml-1 inline-flex h-10 items-center gap-1.5 rounded-full border border-[#105D33]/25 bg-[#ECFDF5] px-3 text-[12px] font-bold text-[#105D33] hover:bg-[#D1FAE5]"
              data-testid="wholesale-exit-to-market"
            >
              <Home className="h-3.5 w-3.5" />
              Flexa Market
            </Link>
            {trailing}
          </div>
        </div>
      </div>

      {/* Green secondary nav */}
      <div className="bg-[#105D33] text-white">
        <div className="mx-auto flex max-w-[1400px] items-center gap-1 px-5 py-2">
          <Link
            href="/wholesale/categories"
            className="inline-flex items-center gap-2 rounded-md bg-[#147A42] px-3 py-2 text-[13px] font-bold hover:bg-[#169248]"
            data-testid="wholesale-nav-all-categories"
          >
            <Menu className="h-4 w-4" />
            All Categories
          </Link>
          {NAV_LINKS.filter((l) => l.label !== "All Categories").map((l) => (
            <Link
              key={l.label}
              href={l.href}
              className="rounded-md px-3 py-2 text-[13px] font-semibold text-white/95 hover:bg-white/10"
              data-testid={`wholesale-nav-${l.label.toLowerCase().replace(/\s+/g, "-")}`}
            >
              {l.label}
            </Link>
          ))}
          <div className="flex-1" />
          <Link
            href="/wholesale/seller"
            className="inline-flex items-center gap-1.5 rounded-full bg-[#FFCC00] px-4 py-2 text-[13px] font-extrabold text-[#111827] hover:bg-[#F5C400]"
            data-testid="wholesale-nav-sell"
          >
            <Plus className="h-4 w-4" />
            Sell Wholesale
          </Link>
        </div>
      </div>
    </div>
  );
}

export function WholesaleMobileTopBar({ actions }: { actions?: ReactNode }) {
  const { t } = useTranslation();
  const [location] = useLocation();
  const atHome = location === "/wholesale" || location === "/wholesale/";
  const brand = t("nav.flexaWholesale", { defaultValue: "Flexa Wholesale" });

  return (
    <header className="sticky top-0 z-30 border-b border-[hsl(152,30%,22%)]/20 bg-[hsl(152,55%,16%)] text-white lg:hidden">
      <div className="mx-auto flex max-w-5xl items-center gap-2 px-3 py-3 sm:gap-3 sm:px-4">
        <Link href="/wholesale" className="flex min-w-0 flex-1 items-center gap-2">
          <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-white text-[hsl(152,65%,20%)] shadow-sm">
            <Warehouse className="h-5 w-5" />
          </span>
          <div className="min-w-0">
            <h1 className="truncate text-[16px] font-extrabold leading-tight tracking-tight">{brand}</h1>
            {!atHome ? (
              <p className="truncate text-[11px] text-white/70">
                {t("wholesale.brandLine", { defaultValue: "Wholesale · Bulk · B2B Trade" })}
              </p>
            ) : null}
          </div>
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

export function wholesaleChromeClassName(...parts: Array<string | false | null | undefined>) {
  return cn(parts);
}
