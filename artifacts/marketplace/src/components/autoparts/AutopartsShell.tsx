import { useEffect, type CSSProperties, type ReactNode } from "react";
import { Link, useLocation } from "wouter";
import { useTranslation } from "react-i18next";
import {
  ArrowLeft,
  Car,
  ClipboardList,
  Heart,
  Home,
  Package,
  ShoppingBag,
  ShoppingCart,
  Store,
  Truck,
} from "lucide-react";
import { cn } from "@/lib/utils";

const TABS = [
  {
    href: "/autoparts",
    labelKey: "autoparts.tabHome",
    fallback: "Home",
    icon: Home,
    match: (p: string) => p === "/autoparts" || p === "/autoparts/",
  },
  {
    href: "/autoparts/stores",
    labelKey: "autoparts.tabStores",
    fallback: "Stores",
    icon: Store,
    match: (p: string) =>
      p.startsWith("/autoparts/stores") || /^\/autoparts\/store\/\d+/.test(p),
  },
  {
    href: "/autoparts/categories",
    labelKey: "autoparts.tabProducts",
    fallback: "Products",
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
    fallback: "Request a Part",
    icon: ClipboardList,
    match: (p: string) =>
      p.startsWith("/autoparts/request") || p.startsWith("/autoparts/requests"),
  },
  {
    href: "/orders",
    labelKey: "autoparts.tabOrders",
    fallback: "My Orders",
    icon: ShoppingBag,
    match: (p: string) => p.startsWith("/orders") || p.startsWith("/order/"),
  },
  {
    href: "/autoparts/garage",
    labelKey: "autoparts.tabGarage",
    fallback: "My Garage",
    icon: Truck,
    match: (p: string) => p.startsWith("/autoparts/garage"),
  },
] as const;

/** Premium Autoparts chrome — matches design system. */
const shellVars = {
  "--ap-blush": "#F7FAF8",
  "--ap-blush-deep": "#E8F3EC",
  "--ap-charcoal": "#0B3929",
  "--ap-charcoal-soft": "#287A55",
  "--ap-accent": "#287A55",
  "--ap-orange": "#FF7518",
  "--ap-ink": "#0F172A",
  "--ap-muted": "#64748B",
  "--ap-card": "#ffffff",
  "--ap-border": "rgba(11, 57, 41, 0.14)",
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
  const brand = t("nav.flexaAutoparts", { defaultValue: "Flexa Auto Parts" });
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
      <header className="sticky top-0 z-30 border-b border-black/10 bg-[var(--ap-charcoal)] text-white pt-[env(safe-area-inset-top)]">
        <div className="mx-auto flex max-w-5xl items-center gap-2 px-3 py-2.5 sm:gap-3 sm:px-4">
          {!atHome ? (
            <Link
              href="/autoparts"
              className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-white/10 hover:bg-white/15"
              aria-label={t("autoparts.backHome", { defaultValue: "Back to Autoparts" })}
            >
              <ArrowLeft className="h-4 w-4" />
            </Link>
          ) : (
            <Link
              href="/"
              className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-white/10 hover:bg-white/15"
              aria-label={marketLabel}
              data-testid="autoparts-exit-to-market"
            >
              <ArrowLeft className="h-4 w-4" />
            </Link>
          )}
          <Link href="/autoparts" className="flex min-w-0 flex-1 items-center gap-2.5">
            <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-white text-[var(--ap-accent)] shadow-sm">
              <Car className="h-5 w-5" />
            </span>
            <div className="min-w-0">
              <h1 className="truncate text-[17px] font-extrabold leading-tight tracking-tight sm:text-[19px]">
                {brand}
              </h1>
              <p className="truncate text-[10px] font-medium text-white/70 sm:text-[11px]">
                {t("autoparts.brandLine", {
                  defaultValue: "Auto Parts • Accessories • Experts",
                })}
              </p>
            </div>
          </Link>
          <Link
            href="/saved"
            className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-white/10 hover:bg-white/15"
            aria-label={t("autoparts.tabFavorites", { defaultValue: "Favorites" })}
            data-testid="autoparts-favorites"
          >
            <Heart className="h-4 w-4" />
          </Link>
          <Link
            href="/cart"
            className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-white/10 hover:bg-white/15"
            aria-label={t("nav.cart", { defaultValue: "Cart" })}
            data-testid="autoparts-cart"
          >
            <ShoppingCart className="h-4 w-4" />
          </Link>
          {actions}
        </div>

        <nav
          className="mx-auto flex max-w-5xl gap-1 overflow-x-auto px-3 pb-2.5 sm:px-4"
          aria-label="Flexa Auto Parts"
        >
          {TABS.map((tab) => {
            const active = tab.match(location);
            const Icon = tab.icon;
            return (
              <Link
                key={tab.href}
                href={tab.href}
                className={cn(
                  "inline-flex shrink-0 items-center gap-1.5 rounded-full px-3 py-1.5 text-[12px] font-semibold transition-colors",
                  active
                    ? "bg-white text-[var(--ap-charcoal)]"
                    : "text-white/85 hover:bg-white/10",
                )}
              >
                <Icon className="h-3.5 w-3.5 shrink-0" />
                <span className="whitespace-nowrap">{t(tab.labelKey, { defaultValue: tab.fallback })}</span>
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
    <div className="rounded-2xl border border-dashed border-[var(--ap-border)] bg-white px-5 py-8 text-center shadow-sm">
      <Car className="mx-auto h-8 w-8 text-[var(--ap-accent)]" />
      <h2 className="mt-3 text-base font-bold text-foreground">{title}</h2>
      <p className="mx-auto mt-1.5 max-w-sm text-sm text-muted-foreground">{body}</p>
      {action && <div className="mt-4 flex justify-center">{action}</div>}
    </div>
  );
}

export function AutopartsNotice({ children }: { children: ReactNode }) {
  return (
    <p className="rounded-xl border border-[var(--ap-border)] bg-[var(--ap-blush-deep)] px-3 py-2 text-xs text-[var(--ap-charcoal)]">
      {children}
    </p>
  );
}
