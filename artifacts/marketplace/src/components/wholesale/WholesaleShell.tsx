import { useEffect, useMemo, type ReactNode } from "react";
import { Link, useLocation } from "wouter";
import { useTranslation } from "react-i18next";
import {
  ArrowLeft,
  Home,
  LayoutGrid,
  MessageCircle,
  Package,
  Store,
  Warehouse,
} from "lucide-react";
import { useAuth } from "@/contexts/auth";
import { canAccessWholesaleAdmin } from "@/lib/wholesaleAccess";
import { cn } from "@/lib/utils";

export function WholesaleShell({
  children,
  title,
  subtitle,
  actions,
}: {
  children: ReactNode;
  /** Page section name — never replaces the Flexa Wholesale brand. */
  title?: string;
  subtitle?: string;
  actions?: ReactNode;
}) {
  const { t } = useTranslation();
  const { user } = useAuth();
  const [location] = useLocation();
  const brand = t("nav.flexaWholesale", { defaultValue: "Flexa Wholesale" });
  const marketLabel = t("wholesale.toFlexaMarket", { defaultValue: "Flexa Market" });
  const atHome = location === "/wholesale" || location === "/wholesale/";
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
    <div className="min-h-dvh bg-[hsl(152,22%,97%)] dark:bg-[hsl(152,14%,8%)]">
      <header className="sticky top-0 z-30 border-b border-[hsl(152,30%,22%)]/20 bg-[hsl(152,55%,16%)] text-white">
        <div className="mx-auto flex max-w-5xl items-center gap-2 px-3 py-3 sm:gap-3 sm:px-4">
          {!atHome && (
            <Link
              href="/wholesale"
              className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-white/10 hover:bg-white/15"
              aria-label={t("wholesale.backHome", { defaultValue: "Back to Flexa Wholesale" })}
            >
              <ArrowLeft className="h-4 w-4" />
            </Link>
          )}
          <Link href="/wholesale" className="flex min-w-0 flex-1 items-center gap-2">
            <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-white text-[hsl(152,65%,20%)] shadow-sm sm:h-10 sm:w-10">
              <Warehouse className="h-5 w-5" />
            </span>
            <div className="min-w-0">
              <h1 className="truncate text-[16px] font-extrabold leading-tight tracking-tight sm:text-[21px]">
                {brand}
              </h1>
              <p className="hidden truncate text-[11px] font-medium text-white/70 sm:block">
                {t("wholesale.brandLine", {
                  defaultValue: "Wholesale · Bulk · B2B Trade",
                })}
              </p>
            </div>
          </Link>
          <div className="flex shrink-0 items-center gap-1.5 sm:gap-2">
            <Link
              href="/"
              className="inline-flex items-center gap-1.5 rounded-full bg-white px-2 py-2 text-[11px] font-bold text-[hsl(152,65%,18%)] shadow-sm hover:bg-white/95 sm:px-3 sm:text-[12px]"
              data-testid="wholesale-exit-to-market"
              aria-label={t("wholesale.exitToMarket", { defaultValue: "Back to Flexa Market" })}
            >
              <Home className="h-3.5 w-3.5 shrink-0" />
              <span className="hidden max-w-[7.5rem] truncate xs:inline sm:max-w-none sm:inline">
                {marketLabel}
              </span>
            </Link>
            {actions}
          </div>
        </div>

        <nav className="mx-auto flex max-w-5xl gap-1 overflow-x-auto px-3 pb-2 sm:px-4" aria-label="Flexa Wholesale">
          {tabs.map((tab) => {
            const active = tab.match(location);
            const Icon = tab.icon;
            return (
              <Link
                key={tab.href}
                href={tab.href}
                className={cn(
                  "inline-flex shrink-0 items-center gap-1.5 rounded-lg px-3 py-1.5 text-[12px] font-semibold transition-colors",
                  active ? "bg-white text-[hsl(152,65%,18%)]" : "text-white/80 hover:bg-white/10",
                )}
                data-testid={`wholesale-tab-${tab.href.replace(/\//g, "-")}`}
              >
                <Icon className="h-3.5 w-3.5" />
                {t(tab.labelKey, { defaultValue: tab.fallback })}
              </Link>
            );
          })}
        </nav>
      </header>

      <main className="mx-auto max-w-5xl px-3 py-4 pb-24 sm:px-4 sm:py-5">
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
    <div className="rounded-2xl border border-dashed border-[hsl(152,30%,70%)] bg-white/70 px-5 py-10 text-center dark:border-[hsl(152,20%,28%)] dark:bg-[hsl(152,18%,12%)]">
      <Warehouse className="mx-auto h-8 w-8 text-[hsl(152,45%,35%)]" />
      <h2 className="mt-3 text-base font-bold text-foreground">{title}</h2>
      <p className="mx-auto mt-1.5 max-w-sm text-sm text-muted-foreground">{body}</p>
      {action && <div className="mt-4 flex justify-center">{action}</div>}
    </div>
  );
}

export function WholesaleStat({ label, value }: { label: string; value: string | number }) {
  return (
    <div className="rounded-2xl border border-border/70 bg-white p-4 dark:bg-[hsl(152,16%,12%)]">
      <p className="text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">{label}</p>
      <p className="mt-1 text-2xl font-extrabold text-[hsl(152,55%,28%)]">{value}</p>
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
      className="flex items-center justify-between gap-3 rounded-xl border border-border/70 bg-white px-3 py-3 dark:bg-[hsl(152,16%,12%)]"
    >
      <div className="min-w-0">
        <p className="truncate text-sm font-semibold">{title}</p>
        <p className="truncate text-xs text-muted-foreground">{meta}</p>
      </div>
      {badge && (
        <span className="shrink-0 rounded-md bg-[hsl(152,40%,92%)] px-2 py-0.5 text-[10px] font-bold uppercase text-[hsl(152,50%,28%)] dark:bg-[hsl(152,30%,20%)] dark:text-[hsl(152,50%,75%)]">
          {badge}
        </span>
      )}
    </Link>
  );
}
