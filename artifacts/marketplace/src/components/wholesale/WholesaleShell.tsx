import { useEffect, useMemo, type ReactNode } from "react";
import { Link, useLocation } from "wouter";
import { useTranslation } from "react-i18next";
import {
  LayoutGrid,
  MessageCircle,
  Package,
  Store,
  Warehouse,
} from "lucide-react";
import { useAuth } from "@/contexts/auth";
import { canAccessWholesaleAdmin } from "@/lib/wholesaleAccess";
import { ALIBABA } from "@/lib/alibabaWholesaleTheme";
import { WHOLESALE_HOME_CATEGORIES } from "@/lib/wholesaleHomepageCatalog";
import { cn } from "@/lib/utils";
import {
  WholesaleDesktopChrome,
  WholesaleMobileTopBar,
} from "@/components/wholesale/WholesaleDesktopChrome";
import {
  AlibabaMobileBottomNav,
  AlibabaPageFrame,
} from "@/components/wholesale/alibaba/AlibabaChrome";

export function WholesaleShell({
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
  alibabaBrowse = false,
  activeChip,
  hideChips,
  homeCatalog = false,
}: {
  children: ReactNode;
  /** Page section name — never replaces the Flexa Wholesale brand. */
  title?: string;
  subtitle?: string;
  actions?: ReactNode;
  searchValue?: string;
  onSearchChange?: (v: string) => void;
  onSearchSubmit?: (q: string) => void;
  country?: string;
  onCountryChange?: (c: string) => void;
  /** Homepage uses denser desktop padding */
  dense?: boolean;
  /** Buyer browse pages get full Alibaba mobile chrome (tabs/search/chips/bottom nav). */
  alibabaBrowse?: boolean;
  activeChip?: string;
  hideChips?: boolean;
  homeCatalog?: boolean;
}) {
  const { t } = useTranslation();
  const { user } = useAuth();
  const [location] = useLocation();
  const brand = t("nav.flexaWholesale", { defaultValue: "Flexa Wholesale" });
  const showAdmin = canAccessWholesaleAdmin(user);

  const tabs = useMemo(() => {
    const list: Array<{
      href: string;
      labelKey: string;
      fallback: string;
      icon: typeof LayoutGrid;
      match: (p: string) => boolean;
    }> = [
      {
        href: "/wholesale",
        labelKey: "wholesale.tabCatalog",
        fallback: "Products",
        icon: LayoutGrid,
        match: (p) =>
          p === "/wholesale" ||
          p.startsWith("/wholesale/categories") ||
          p.startsWith("/wholesale/search") ||
          p.startsWith("/wholesale/country") ||
          p.startsWith("/wholesale/featured") ||
          p.startsWith("/wholesale/compare") ||
          p.startsWith("/wholesale/recent") ||
          p.startsWith("/wholesale/help") ||
          p.startsWith("/wholesale/pickup") ||
          p.startsWith("/wholesale/map") ||
          p.startsWith("/wholesale/city") ||
          p.startsWith("/wholesale/products"),
      },
      {
        href: "/wholesale/warehouses",
        labelKey: "wholesale.tabManufacturers",
        fallback: "Suppliers",
        icon: Warehouse,
        match: (p) => p.startsWith("/wholesale/warehouses") || p.startsWith("/wholesale/stores"),
      },
      {
        href: "/wholesale/seller",
        labelKey: "wholesale.tabMyProducts",
        fallback: "My Products",
        icon: Package,
        match: (p) => p.startsWith("/wholesale/seller") || p.startsWith("/wholesale/verification"),
      },
      {
        href: "/wholesale/inquiries",
        labelKey: "wholesale.tabInquiries",
        fallback: "Chat",
        icon: MessageCircle,
        match: (p) =>
          p.startsWith("/wholesale/inquiries") ||
          p.startsWith("/wholesale/favorites") ||
          p.startsWith("/wholesale/notifications") ||
          p.startsWith("/wholesale/deals") ||
          p.startsWith("/wholesale/quotes") ||
          p.startsWith("/wholesale/orders") ||
          p.startsWith("/wholesale/disputes") ||
          p.startsWith("/wholesale/blocked"),
      },
    ];
    if (showAdmin) {
      list.push({
        href: "/wholesale/admin",
        labelKey: "wholesale.tabAdmin",
        fallback: "Admin",
        icon: Store,
        match: (p) => p.startsWith("/wholesale/admin"),
      });
    }
    return list;
  }, [showAdmin]);

  useEffect(() => {
    const prev = document.title;
    document.title = title ? `${title} · ${brand}` : brand;
    return () => {
      document.title = prev;
    };
  }, [brand, title]);

  const categoryLinks = WHOLESALE_HOME_CATEGORIES.map((c) => ({
    slug: c.slug,
    label: t(`wholesale.category-${c.slug}`, { defaultValue: c.label }),
    href: c.href,
  }));

  const autoBrowse =
    alibabaBrowse ||
    location === "/wholesale" ||
    location === "/wholesale/" ||
    location.startsWith("/wholesale/warehouses") ||
    location.startsWith("/wholesale/search") ||
    location.startsWith("/wholesale/map") ||
    location.startsWith("/wholesale/categories") ||
    location.startsWith("/wholesale/featured") ||
    location.startsWith("/wholesale/recent") ||
    location.startsWith("/wholesale/deals") ||
    location.startsWith("/wholesale/products") ||
    location.startsWith("/wholesale/stores");

  return (
    <div
      className={cn("min-h-dvh dark:!bg-[#111]", autoBrowse && "max-lg:flex max-lg:h-dvh max-lg:flex-col max-lg:overflow-hidden")}
      style={{ background: ALIBABA.bg }}
      data-testid="wholesale-shell"
    >
      <div data-wholesale-scroll className={autoBrowse ? "min-h-0 flex-1 overflow-y-auto overscroll-contain lg:contents" : "contents"}>
        <WholesaleDesktopChrome
          searchValue={searchValue}
          onSearchChange={onSearchChange}
          onSearchSubmit={onSearchSubmit}
          country={country}
          onCountryChange={onCountryChange}
          trailing={actions}
        />
        <WholesaleMobileTopBar actions={actions} />

        {autoBrowse ? (
          !homeCatalog && !/^\/wholesale\/(stores|products)\//.test(location) && <AlibabaPageFrame
            searchValue={searchValue}
            onSearchChange={onSearchChange}
            onSearchSubmit={onSearchSubmit}
            activeChip={activeChip}
            categoryLinks={categoryLinks}
            hideChips={hideChips}
          />
        ) : (
          <nav
            className="sticky top-0 z-40 flex gap-1 overflow-x-auto border-b border-[#EEE] bg-white px-3 py-2 lg:hidden"
            aria-label="Flexa Wholesale"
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
                    active ? "text-white" : "text-[#444] hover:bg-[#F5F5F5]",
                  )}
                  style={active ? { background: ALIBABA.orange } : undefined}
                  data-testid={`wholesale-tab-${tab.href.replace(/\//g, "-")}`}
                >
                  <Icon className="h-3.5 w-3.5" />
                  {t(tab.labelKey, { defaultValue: tab.fallback })}
                </Link>
              );
            })}
          </nav>
        )}

        <main
          className={cn(
            // Match Flexa Market desktop density: full usable width, not a narrow phone column.
            "mx-auto w-full max-w-[1600px] px-0 py-0 pb-4 sm:px-0",
            dense || autoBrowse
              ? "lg:px-5 lg:py-5"
              : "lg:px-5 lg:py-5",
            autoBrowse ? "lg:px-5" : "px-3 py-4 sm:px-4 sm:py-5",
          )}
        >
          {(title || subtitle) && !autoBrowse && (
            <div className="mb-4 px-3 lg:px-0">
              {title && (
                <h2 className="text-xl font-extrabold tracking-tight text-[#222] sm:text-2xl">
                  {title}
                </h2>
              )}
              {subtitle && <p className="mt-1 text-sm text-[#526074]">{subtitle}</p>}
            </div>
          )}
          {children}
        </main>
      </div>

      {autoBrowse ? <AlibabaMobileBottomNav /> : null}
    </div>
  );
}

export function WholesaleEmpty({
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
      className="mx-3 flex flex-col items-center justify-center rounded-xl border border-dashed border-[#E5E5E5] bg-white px-6 py-10 text-center lg:mx-0"
      data-testid="wholesale-empty"
    >
      <span
        className="flex h-12 w-12 items-center justify-center rounded-full"
        style={{ background: ALIBABA.orangeSoft, color: ALIBABA.orange }}
      >
        <Warehouse className="h-6 w-6" />
      </span>
      <p className="mt-3 text-[15px] font-bold text-[#222]">{title}</p>
      <p className="mt-1.5 max-w-sm text-[13px] leading-relaxed text-[#526074]">{body}</p>
      {action ? <div className="mt-4 flex flex-wrap items-center justify-center gap-2">{action}</div> : null}
    </div>
  );
}

export function WholesaleStat({ label, value }: { label: string; value: string | number }) {
  return (
    <div className="rounded-xl border border-[#EEE] bg-white p-4 shadow-sm">
      <p className="text-[11px] font-semibold uppercase tracking-wide text-[#526074]">{label}</p>
      <p className="mt-1 text-2xl font-extrabold" style={{ color: ALIBABA.orange }}>
        {value}
      </p>
    </div>
  );
}

export function WholesaleListCard({
  title,
  meta,
  href,
  badge,
}: {
  title: string;
  meta: string;
  href: string;
  badge?: string;
}) {
  return (
    <Link
      href={href}
      className="flex items-center justify-between gap-3 rounded-xl border border-[#EEE] bg-white px-3 py-3 shadow-sm"
    >
      <div className="min-w-0">
        <p className="truncate text-sm font-semibold text-[#222]">{title}</p>
        <p className="truncate text-xs text-[#526074]">{meta}</p>
      </div>
      {badge ? (
        <span
          className="shrink-0 rounded-md px-2 py-0.5 text-[10px] font-bold uppercase"
          style={{ background: ALIBABA.orangeSoft, color: ALIBABA.orangeDeep }}
        >
          {badge}
        </span>
      ) : null}
    </Link>
  );
}
