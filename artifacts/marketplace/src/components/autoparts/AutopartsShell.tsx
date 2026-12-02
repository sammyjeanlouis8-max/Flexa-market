import { useEffect, type CSSProperties, type ReactNode } from "react";
import { Link, useLocation } from "wouter";
import { useTranslation } from "react-i18next";
import {
  ArrowLeft,
  Car,
  Heart,
  Home,
  Package,
  ShoppingBag,
  Store,
  ClipboardList,
} from "lucide-react";
import { cn } from "@/lib/utils";

const TABS = [
  {
    href: "/autoparts",
    labelKey: "autoparts.tabStores",
    fallback: "Boutiques",
    icon: Store,
    match: (p: string) =>
      p === "/autoparts"
      || p === "/autoparts/"
      || p.startsWith("/autoparts/stores")
      || /^\/autoparts\/store\/\d+/.test(p),
  },
  {
    href: "/autoparts/categories",
    labelKey: "autoparts.tabProducts",
    fallback: "Produits",
    icon: Package,
    match: (p: string) =>
      p.startsWith("/autoparts/categories")
      || p.startsWith("/autoparts/product/")
      || p.startsWith("/autoparts/compatibility")
      || p.startsWith("/autoparts/scan-results"),
  },
  {
    href: "/autoparts/request",
    labelKey: "autoparts.tabRequest",
    fallback: "Demande",
    icon: ClipboardList,
    match: (p: string) =>
      p.startsWith("/autoparts/request")
      || p.startsWith("/autoparts/requests"),
  },
  {
    href: "/orders",
    labelKey: "autoparts.tabOrders",
    fallback: "Mes commandes",
    icon: ShoppingBag,
    match: (p: string) => p.startsWith("/orders") || p.startsWith("/order/"),
  },
  {
    href: "/autoparts/garage",
    labelKey: "autoparts.tabFavorites",
    fallback: "Favoris",
    icon: Heart,
    match: (p: string) =>
      p.startsWith("/autoparts/garage")
      || p.startsWith("/saved"),
  },
] as const;

/** Dark green Autoparts chrome. */
const shellVars = {
  "--ap-blush": "#F3FAF6",
  "--ap-blush-deep": "#E6F4EC",
  "--ap-charcoal": "#0A3D28",
  "--ap-charcoal-soft": "#0F5C3A",
  "--ap-accent": "#0F5C3A",
  "--ap-orange": "#F97316",
  "--ap-ink": "#0F172A",
  "--ap-muted": "#64748B",
  "--ap-card": "#ffffff",
  "--ap-border": "rgba(15, 92, 58, 0.16)",
} as CSSProperties;

export function AutopartsShell({
  children,
  title,
  subtitle,
  actions,
}: {
  children: ReactNode;
  title?: string;
  subtitle?: string;
  actions?: ReactNode;
}) {
  const { t } = useTranslation();
  const [location] = useLocation();
  const brand = t("nav.flexaAutoparts", { defaultValue: "Autoparts" });
  const marketLabel = t("autoparts.toFlexaMarket", { defaultValue: "Flexa Market" });
  const atHome = location === "/autoparts" || location === "/autoparts/";

  useEffect(() => {
    const prev = document.title;
    document.title = title ? `${title} · ${brand}` : brand;
    return () => {
      document.title = prev;
    };
  }, [brand, title]);

  return (
    <div
      className="min-h-dvh bg-[var(--ap-blush)] dark:bg-[hsl(152,14%,8%)]"
      style={shellVars}
      data-testid="autoparts-shell"
    >
      <header className="sticky top-0 z-30 border-b border-[var(--ap-charcoal)]/20 bg-[var(--ap-charcoal)] text-white">
        <div className="mx-auto flex max-w-5xl items-center gap-2 px-3 py-3 sm:gap-3 sm:px-4">
          {!atHome && (
            <Link
              href="/autoparts"
              className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-white/10 hover:bg-white/15"
              aria-label={t("autoparts.backHome", { defaultValue: "Back to Autoparts" })}
            >
              <ArrowLeft className="h-4 w-4" />
            </Link>
          )}
          <Link href="/autoparts" className="flex min-w-0 flex-1 items-center gap-2.5">
            <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-white text-[var(--ap-accent)] shadow-sm">
              <Car className="h-5 w-5" />
            </span>
            <div className="min-w-0">
              <h1 className="truncate text-[19px] font-extrabold leading-tight tracking-tight sm:text-[21px]">
                {brand}
              </h1>
              <p className="truncate text-[11px] font-medium text-white/70">
                {t("autoparts.brandLine", { defaultValue: "Pièces · Accessoires · Experts" })}
              </p>
            </div>
          </Link>
          <Link
            href="/"
            className="inline-flex shrink-0 items-center gap-1.5 rounded-full bg-white px-2.5 py-2 text-[11px] font-bold text-[var(--ap-charcoal)] shadow-sm hover:bg-white/95 sm:px-3 sm:text-[12px]"
            data-testid="autoparts-exit-to-market"
          >
            <Home className="h-3.5 w-3.5 shrink-0" />
            <span className="max-w-[7.5rem] truncate sm:max-w-none">{marketLabel}</span>
          </Link>
          {actions}
        </div>

        <nav className="mx-auto flex max-w-5xl gap-1 overflow-x-auto px-3 pb-2 sm:px-4" aria-label="Flexa Autoparts">
          {TABS.map((tab) => {
            const active = tab.match(location);
            const Icon = tab.icon;
            return (
              <Link
                key={tab.href}
                href={tab.href}
                className={cn(
                  "inline-flex shrink-0 items-center gap-1.5 rounded-lg px-3 py-1.5 text-[12px] font-semibold transition-colors",
                  active ? "bg-white text-[var(--ap-charcoal)]" : "text-white/80 hover:bg-white/10",
                )}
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
              <h2 className="text-xl font-extrabold tracking-tight text-[var(--ap-ink)] sm:text-2xl">
                {title}
              </h2>
            )}
            {subtitle && <p className="mt-1 text-sm text-[var(--ap-muted)]">{subtitle}</p>}
          </div>
        )}
        {children}
      </main>
    </div>
  );
}

export function AutopartsEmpty({
  title,
  body,
  action,
}: {
  title: string;
  body: string;
  action?: ReactNode;
}) {
  return (
    <div className="rounded-2xl border border-dashed border-[var(--ap-border)] bg-white/70 px-5 py-10 text-center dark:border-[hsl(152,15%,28%)] dark:bg-[hsl(152,14%,12%)]">
      <Car className="mx-auto h-8 w-8 text-[var(--ap-accent)]" />
      <h2 className="mt-3 text-base font-bold text-foreground">{title}</h2>
      <p className="mx-auto mt-1.5 max-w-sm text-sm text-muted-foreground">{body}</p>
      {action && <div className="mt-4 flex justify-center">{action}</div>}
    </div>
  );
}

export function AutopartsNotice({ children }: { children: ReactNode }) {
  return (
    <p className="rounded-xl border border-[hsl(152,30%,82%)] bg-[hsl(152,40%,96%)] px-3 py-2 text-xs text-[hsl(152,35%,28%)] dark:border-[hsl(152,20%,30%)] dark:bg-[hsl(152,16%,14%)] dark:text-[hsl(152,30%,80%)]">
      {children}
    </p>
  );
}
