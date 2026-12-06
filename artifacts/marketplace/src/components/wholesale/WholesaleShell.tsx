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
import { cn } from "@/lib/utils";
import {
  WholesaleDesktopChrome,
  WholesaleMobileTopBar,
} from "@/components/wholesale/WholesaleDesktopChrome";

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
        fallback: "Catalog",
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
        labelKey: "wholesale.tabDepots",
        fallback: "Depots",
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

  return (
    <div className="min-h-dvh bg-[#F8FAFC] dark:bg-[hsl(152,14%,8%)]" data-testid="wholesale-shell">
      <WholesaleDesktopChrome
        searchValue={searchValue}
        onSearchChange={onSearchChange}
        onSearchSubmit={onSearchSubmit}
        country={country}
        onCountryChange={onCountryChange}
        trailing={actions}
      />
      <WholesaleMobileTopBar actions={actions} />

      {/* Mobile tab strip */}
      <nav
        className="flex gap-1 overflow-x-auto border-b border-border/60 bg-white px-3 py-2 lg:hidden"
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
                active
                  ? "bg-[#105D33] text-white"
                  : "text-[#334155] hover:bg-muted",
              )}
              data-testid={`wholesale-tab-${tab.href.replace(/\//g, "-")}`}
            >
              <Icon className="h-3.5 w-3.5" />
              {t(tab.labelKey, { defaultValue: tab.fallback })}
            </Link>
          );
        })}
      </nav>

      <main
        className={cn(
          "mx-auto px-3 py-4 pb-24 sm:px-4 sm:py-5",
          dense ? "max-w-[1400px] lg:px-5 lg:py-5" : "max-w-5xl lg:max-w-[1400px] lg:px-5",
        )}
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
      className="flex flex-col items-center justify-center rounded-xl border border-dashed border-border bg-white px-6 py-10 text-center dark:bg-[hsl(152,16%,12%)]"
      data-testid="wholesale-empty"
    >
      <span className="flex h-12 w-12 items-center justify-center rounded-full bg-[#ECFDF5] text-[#105D33]">
        <Warehouse className="h-6 w-6" />
      </span>
      <p className="mt-3 text-[15px] font-bold text-foreground">{title}</p>
      <p className="mt-1.5 max-w-sm text-[13px] leading-relaxed text-muted-foreground">{body}</p>
      {action ? <div className="mt-4 flex flex-wrap items-center justify-center gap-2">{action}</div> : null}
    </div>
  );
}

export function WholesaleStat({ label, value }: { label: string; value: string | number }) {
  return (
    <div className="rounded-xl border border-border/80 bg-white p-4 shadow-sm dark:bg-[hsl(152,16%,12%)]">
      <p className="text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">{label}</p>
      <p className="mt-1 text-2xl font-extrabold text-[#105D33]">{value}</p>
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
      className="flex items-center justify-between gap-3 rounded-xl border border-border/80 bg-white px-3 py-3 shadow-sm dark:bg-[hsl(152,16%,12%)]"
    >
      <div className="min-w-0">
        <p className="truncate text-sm font-semibold">{title}</p>
        <p className="truncate text-xs text-muted-foreground">{meta}</p>
      </div>
      {badge ? (
        <span className="shrink-0 rounded-md bg-[#ECFDF5] px-2 py-0.5 text-[10px] font-bold uppercase text-[#105D33]">
          {badge}
        </span>
      ) : null}
    </Link>
  );
}
