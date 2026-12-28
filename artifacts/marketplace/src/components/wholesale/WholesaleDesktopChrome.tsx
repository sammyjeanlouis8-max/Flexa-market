import { hasWholesaleParent } from "@/lib/wholesaleHistory";
import { catalogText } from "../../../../../lib/wholesale/catalog";
/**
 * Flexa Wholesale desktop chrome — Flexa green B2B header.
 */
import { useEffect, useState, type FormEvent, type ReactNode } from "react";
import { Link, useLocation } from "wouter";
import { useTranslation } from "react-i18next";
import {
  ArrowLeft,
  Camera,
  ChevronDown,
  ClipboardList,
  Globe,
  Home,
  Menu,
  MessageCircle,
  Mic,
  Plus,
  Search,
  Store,
  User,
} from "lucide-react";
import { useAuth } from "@/contexts/auth";
import { canAccessWholesaleAdmin } from "@/lib/wholesaleAccess";
import { useSocket } from "@/hooks/useSocket";
import { COUNTRY_FLAGS, SUPPORTED_COUNTRIES } from "@/lib/countries";
import { PUBLIC_LANGUAGES, setLanguage, type SupportedLanguage } from "@/i18n";
import { ALIBABA } from "@/lib/alibabaWholesaleTheme";
import { cn } from "@/lib/utils";
import { useShoppingLocation } from "@/contexts/shopping-location";
import { AlibabaModeTabs } from "@/components/wholesale/alibaba/AlibabaChrome";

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
  { href: "/wholesale/deals", key:"deals", label: "Wholesale Deals" },
  { href: "/wholesale/warehouses", key:"suppliers", label: "Manufacturers" },
  { href: "/wholesale/map", key:"map", label: "Global" },
  { href: "/wholesale/recent", key:"recent", label: "New Arrivals" },
  { href: "/wholesale/deals?mode=quote", key:"requests", label: "Bulk Request" },
] as const;

function BrowseBack() {
  const [path, navigate] = useLocation();
  const { i18n } = useTranslation();
  if (!/^\/wholesale\/(products|stores)\//.test(path)) return null;
  return (
    <button type="button" data-testid="wholesale-back" aria-label={catalogText(i18n.language)("goBack")}
      className="flex size-11 shrink-0 items-center justify-center rounded-full bg-white/15 text-white hover:bg-white/25 lg:bg-emerald-50 lg:text-emerald-900 lg:hover:bg-emerald-100"
      onClick={() => hasWholesaleParent() ? history.back() : navigate("/wholesale", { replace: true })}>
      <ArrowLeft size={21} />
    </button>
  );
}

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

  const staff = canAccessWholesaleAdmin(user) || user?.role === "moderator";
  const lockedCountry = !staff && user?.country ? user.country : "";
  const activeCountry = lockedCountry || country || shopping.country || user?.country || "Haiti";
  const copy = catalogText(i18n.language);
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
      <div className="border-b border-[#EEEEEE] bg-white">
        <div className="mx-auto flex w-full max-w-[1600px] items-center gap-4 px-5 py-3">
          <BrowseBack />
          <Link
            href="/wholesale"
            className="flex shrink-0 items-center gap-2.5"
            data-testid="wholesale-brand"
          >
            <img src="/flexa-logo-v2.png" alt="" className="size-10 object-contain" />
            <span className="leading-tight">
              <span className="block text-[18px] font-semibold tracking-tight text-[#222]">
                Flexa Wholesale
              </span>
              <span className="block text-[11px] font-semibold" style={{ color: ALIBABA.orange }}>
                {t("wholesale.brandLineDesktop", {
                  defaultValue: "B2B Marketplace · Manufacturers · MOQ",
                })}
              </span>
            </span>
          </Link>

          <form
            onSubmit={submitSearch}
            className="relative mx-2 flex min-w-0 flex-1 max-w-3xl items-center gap-1 rounded-full border border-[#E5E5E5] bg-white py-1 pl-3 pr-1"
          >
            <Camera className="h-4 w-4 shrink-0 text-[#888]" />
            <input
              value={q}
              onChange={(e) => {
                setQ(e.target.value);
                onSearchChange?.(e.target.value);
              }}
              placeholder={t("wholesale.searchPlaceholderDesktop", {
                defaultValue: "Search wholesale products, manufacturers, MOQ…",
              })}
              className="h-9 w-full bg-transparent text-sm outline-none"
              data-testid="wholesale-desktop-search"
            />
            <Mic className="h-4 w-4 shrink-0 text-[#888]" />
            <button
              type="submit"
              className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg text-white"
              style={{ background: ALIBABA.orange }}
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
                className="inline-flex h-10 items-center gap-1.5 rounded-lg px-2 text-[13px] font-semibold text-[#444] hover:bg-[#F5F5F5]"
                disabled={Boolean(lockedCountry)}
                aria-expanded={!lockedCountry && countryOpen}
                data-testid="wholesale-country-selector"
              >
                <span>{activeCountry ? COUNTRY_FLAGS[activeCountry] || "🌍" : "🌍"}</span>
                <span className="max-w-[5.5rem] truncate">{activeCountry || "Country"}</span>
                {!lockedCountry && <ChevronDown className="h-3.5 w-3.5 opacity-60" />}
              </button>
              {countryOpen && !lockedCountry ? (
                <div className="absolute right-0 z-50 mt-1 max-h-72 w-56 overflow-y-auto rounded-xl border border-[#EEE] bg-white py-1 shadow-lg">
                  {SUPPORTED_COUNTRIES.map((c) => (
                    <button
                      key={c}
                      type="button"
                      className="flex w-full items-center gap-2 px-3 py-2 text-left text-sm hover:bg-[#F5F5F5]"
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
                className="inline-flex h-10 items-center gap-1 rounded-lg px-2 text-[13px] font-semibold text-[#444] hover:bg-[#F5F5F5]"
                data-testid="wholesale-language-selector"
              >
                <Globe className="h-4 w-4" />
                {langCode}
                <ChevronDown className="h-3.5 w-3.5 opacity-60" />
              </button>
              {langOpen ? (
                <div className="absolute right-0 z-50 mt-1 w-40 rounded-xl border border-[#EEE] bg-white py-1 shadow-lg">
                  {PUBLIC_LANGUAGES.map((lang) => (
                    <button
                      key={lang.code}
                      type="button"
                      className="flex w-full px-3 py-2 text-left text-sm hover:bg-[#F5F5F5]"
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
              className="relative inline-flex h-10 items-center gap-1.5 rounded-lg px-2 text-[13px] font-semibold text-[#444] hover:bg-[#F5F5F5]"
              data-testid="wholesale-messages"
            >
              <MessageCircle className="h-4 w-4" />
              <span className="hidden xl:inline">Messages</span>
              {unread > 0 ? (
                <span className="absolute -right-0.5 -top-0.5 flex h-4 min-w-4 items-center justify-center rounded-full bg-[#FF4D4F] px-1 text-[10px] font-bold text-white">
                  {unread > 99 ? "99+" : unread}
                </span>
              ) : null}
            </Link>

            <Link
              href="/wholesale/orders"
              className="inline-flex h-10 items-center gap-1.5 rounded-lg px-2 text-[13px] font-semibold text-[#444] hover:bg-[#F5F5F5]"
              data-testid="wholesale-orders"
            >
              <ClipboardList className="h-4 w-4" />
              <span className="hidden xl:inline">Orders</span>
            </Link>

            <Link
              href="/wholesale/seller"
              className="inline-flex h-10 items-center gap-1.5 rounded-lg px-2 text-[13px] font-semibold text-[#444] hover:bg-[#F5F5F5]"
              data-testid="wholesale-seller-center"
            >
              <Store className="h-4 w-4" />
              <span className="hidden xl:inline">Seller Center</span>
            </Link>

            <Link
              href={user ? "/profile" : "/auth/login"}
              className="inline-flex h-10 w-10 items-center justify-center rounded-full border border-[#E5E5E5] text-[#666] hover:bg-[#F5F5F5]"
              aria-label="Account"
              data-testid="wholesale-account"
            >
              <User className="h-4 w-4" />
            </Link>

            <Link
              href="/"
              className="ml-1 inline-flex h-10 items-center gap-1.5 rounded-full border px-3 text-[12px] font-bold hover:opacity-90"
              style={{
                borderColor: `${ALIBABA.orange}40`,
                background: ALIBABA.orangeSoft,
                color: ALIBABA.orangeDeep,
              }}
              data-testid="wholesale-exit-to-market"
            >
              <Home className="h-3.5 w-3.5" />
              Flexa Market
            </Link>
            {trailing}
          </div>
        </div>
        <div className="mx-auto w-full max-w-[1600px] px-5">
          <AlibabaModeTabs className="px-0" />
        </div>
      </div>

      <div className="text-white" style={{ background: ALIBABA.orange }}>
        <div className="mx-auto flex w-full max-w-[1600px] items-center gap-1 px-5 py-2">
          <Link
            href="/wholesale/categories"
            className="inline-flex items-center gap-2 rounded-md px-3 py-2 text-[13px] font-bold hover:bg-black/10"
            style={{ background: "rgba(0,0,0,0.12)" }}
            data-testid="wholesale-nav-all-categories"
          >
            <Menu className="h-4 w-4" />
            {copy("categories")}
          </Link>
          {NAV_LINKS.map((l) => (
            <Link
              key={l.label}
              href={l.href}
              className="rounded-md px-3 py-2 text-[13px] font-semibold text-white/95 hover:bg-white/10"
              data-testid={`wholesale-nav-${l.label.toLowerCase().replace(/\s+/g, "-")}`}
            >
              {copy(l.key)}
            </Link>
          ))}
          <div className="flex-1" />
          <Link
            href="/wholesale/seller"
            className="inline-flex items-center gap-1.5 rounded-full bg-white px-4 py-2 text-[13px] font-semibold text-[#222] hover:bg-[#FFF8F2]"
            data-testid="wholesale-nav-sell"
          >
            <Plus className="h-4 w-4" style={{ color: ALIBABA.orange }} />
            Sell Wholesale
          </Link>
        </div>
      </div>
    </div>
  );
}

export function WholesaleMobileTopBar({ actions }: { actions?: ReactNode }) {
  const { t } = useTranslation();
  const brand = t("nav.flexaWholesale", { defaultValue: "Flexa Wholesale" });

  return (
    <header
      className="relative z-30 text-white lg:hidden"
      style={{ background: ALIBABA.orange }}
    >
      <div className="mx-auto flex max-w-5xl items-center gap-2 px-3 py-3 sm:gap-3 sm:px-4">
        <BrowseBack />
        <Link href="/wholesale" className="flex min-w-0 flex-1 items-center gap-2">
          <img src="/flexa-logo-v2.png" alt="" className="size-9 shrink-0 object-contain" />
          <div className="min-w-0">
            <h1 className="truncate text-[16px] font-semibold leading-tight tracking-tight">
              {brand}
            </h1>
            <p className="truncate text-[11px] text-white/80">
              {t("wholesale.brandLine", { defaultValue: "Wholesale · Manufacturers · MOQ" })}
            </p>
          </div>
        </Link>
        <Link
          href="/"
          className="inline-flex items-center gap-1.5 rounded-full border border-white/80 px-3 py-2 text-xs font-bold text-white"
        >
          <Home className="h-3.5 w-3.5" />
          Market
        </Link>
      </div>
      {actions && <div className="flex flex-wrap justify-end gap-2 px-3 pb-2">{actions}</div>}
    </header>
  );
}

export function wholesaleChromeClassName(...parts: Array<string | false | null | undefined>) {
  return cn(parts);
}
