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
  ScanSearch,
  ShoppingBag,
  ShoppingCart,
  Store,
  MessageCircle,
  User,
} from "lucide-react";
import { cn } from "@/lib/utils";
import "./autoparts-desktop.css";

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
    fallback: "Shop Parts",
    icon: Package,
    match: (p: string) =>
      p.startsWith("/autoparts/categories")
      || p.startsWith("/autoparts/product/")
      || p.startsWith("/autoparts/compatibility")
      || p.startsWith("/autoparts/scan-results"),
  },
  {
    href: "/autoparts/garage",
    labelKey: "autoparts.tabGarage",
    fallback: "Find by Vehicle",
    icon: Car,
    match: (p: string) => p.startsWith("/autoparts/garage"),
  },
  {
    href: "/smart-scan",
    labelKey: "autoparts.smartScan",
    fallback: "Smart Scan",
    icon: ScanSearch,
    match: (p: string) => p.startsWith("/smart-scan"),
  },
  {
    href: "/autoparts/request",
    labelKey: "autoparts.tabRequest",
    fallback: "Part Request",
    icon: ClipboardList,
    match: (p: string) =>
      p.startsWith("/autoparts/request") || p.startsWith("/autoparts/requests"),
  },
  {
    href: "/autoparts/orders",
    labelKey: "autoparts.tabOrders",
    fallback: "My Orders",
    icon: ShoppingBag,
    match: (p: string) => p.startsWith("/autoparts/orders"),
  },
  {
    href: "/messages", labelKey: "nav.messages", fallback: "Messages", icon: MessageCircle,
    match: (p: string) => p.startsWith("/messages"),
  },
  {
    href: "/autoparts/merchant", labelKey: "nav.myAccount", fallback: "My Account", icon: User,
    match: (p: string) => p.startsWith("/autoparts/merchant") || p.startsWith("/autoparts/register"),
  },
] as const;

/** Compact Autoparts desktop tokens — Pro Max 2027. */
const shellVars = {
  "--ap-blush": "#f7f9f8",
  "--ap-blush-deep": "#edf7f1",
  "--ap-charcoal": "#00452d",
  "--ap-charcoal-soft": "#008c4b",
  "--ap-accent": "#008c4b",
  "--ap-orange": "#FF7518",
  "--ap-ink": "#17221c",
  "--ap-muted": "#68756d",
  "--ap-card": "#ffffff",
  "--ap-border": "#e3e8e5",
  "--ap-green": "#008c4b",
  "--ap-dark": "#00452d",
  "--ap-light": "#edf7f1",
  "--ap-text": "#17221c",
} as CSSProperties;

export function AutopartsShell({
  children,
  title,
  subtitle,
  actions,
  /** Hide sticky chrome when a page renders its own desktop header (e.g. home). */
  chrome = "default",
  /** Wider main for dense product grids / Smart Scan two-col. */
  wide = true,
}: {
  children: ReactNode;
  title?: string;
  subtitle?: string;
  actions?: ReactNode;
  chrome?: "default" | "none";
  wide?: boolean;
}) {
  const { t } = useTranslation();
  const [location] = useLocation();
  const brand = t("nav.flexaAutoparts", { defaultValue: "Flexa Auto Parts" });
  const marketLabel = t("autoparts.toFlexaMarket", { defaultValue: "Flexa Market" });
  const atHome = location === "/autoparts" || location === "/autoparts/";
  const contentMax = wide ? "max-w-[1440px]" : "max-w-[1100px]";

  useEffect(() => {
    const prev = document.title;
    document.title = title ? `${title} · ${brand}` : brand;
    return () => {
      document.title = prev;
    };
  }, [brand, title]);

  if (chrome === "none") {
    return (
      <div
        className="ap-desktop min-h-dvh bg-[var(--ap-blush)]"
        style={shellVars}
        data-testid="autoparts-shell"
        data-chrome="none"
      >
        {children}
      </div>
    );
  }

  return (
    <div
      className="ap-desktop min-h-dvh bg-[var(--ap-blush)] dark:bg-[hsl(152,14%,8%)]"
      style={shellVars}
      data-testid="autoparts-shell"
    >
      <header className="sticky top-0 z-30 border-b border-black/10 bg-[var(--ap-charcoal)] text-white pt-[env(safe-area-inset-top)]">
        <div className={cn("mx-auto flex items-center gap-2 px-3 py-2 sm:gap-3 sm:px-5", contentMax)}>
          {!atHome ? (
            <Link
              href="/autoparts"
              className="flex h-8 w-8 shrink-0 items-center justify-center rounded-md bg-white/10 hover:bg-white/15"
              aria-label={t("autoparts.backHome", { defaultValue: "Back to Autoparts" })}
            >
              <ArrowLeft className="h-4 w-4" />
            </Link>
          ) : (
            <Link
              href="/"
              className="flex h-8 w-8 shrink-0 items-center justify-center rounded-md bg-white/10 hover:bg-white/15"
              aria-label={marketLabel}
              data-testid="autoparts-exit-to-market"
            >
              <ArrowLeft className="h-4 w-4" />
            </Link>
          )}
          <Link href="/autoparts" className="flex min-w-0 flex-1 items-center gap-2">
            <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-white text-[var(--ap-accent)] shadow-sm">
              <Car className="h-4 w-4" />
            </span>
            <div className="min-w-0">
              <h1 className="truncate text-[15px] font-extrabold leading-tight tracking-tight sm:text-[17px]">
                {brand}
              </h1>
              <p className="truncate text-[10px] font-medium text-white/70">
                {t("autoparts.brandLine", {
                  defaultValue: "Parts · Accessories · Experts",
                })}
              </p>
            </div>
          </Link>
          <Link
            href="/autoparts/favorites"
            className="flex h-8 w-8 shrink-0 items-center justify-center rounded-md bg-white/10 hover:bg-white/15"
            aria-label={t("autoparts.tabFavorites", { defaultValue: "Favorites" })}
            data-testid="autoparts-favorites"
          >
            <Heart className="h-4 w-4" />
          </Link>
          <Link
            href="/autoparts/orders"
            className="flex h-8 w-8 shrink-0 items-center justify-center rounded-md bg-white/10 hover:bg-white/15"
            aria-label={t("autoparts.tabOrders", { defaultValue: "My Orders" })}
            data-testid="autoparts-cart"
          >
            <ShoppingCart className="h-4 w-4" />
          </Link>
          <Link href="/autoparts/merchant" className="flex h-9 w-9 shrink-0 items-center justify-center rounded-md bg-white/10 hover:bg-white/15 lg:hidden" aria-label={t("nav.myAccount", { defaultValue: "My Account" })} data-testid="autoparts-account-shortcut">
            <User className="h-4 w-4" />
          </Link>
          {actions}
        </div>

        <nav
          className={cn("mx-auto flex gap-1 overflow-x-auto px-3 pb-2 sm:px-5", contentMax)}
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
                  "inline-flex h-8 shrink-0 items-center gap-1.5 rounded-md px-2.5 text-[12px] font-semibold transition-colors",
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

      <main
        className="mx-auto px-3 py-4 pb-28 sm:px-5 sm:py-5"
        style={{ maxWidth: wide ? 1440 : 1100 }}
      >
        {(title || subtitle) && (
          <div className="mb-3">
            {title && (
              <h2 className="text-lg font-extrabold tracking-tight text-[var(--ap-ink)] sm:text-xl">
                {title}
              </h2>
            )}
            {subtitle && <p className="mt-0.5 text-xs text-[var(--ap-muted)] sm:text-sm">{subtitle}</p>}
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
    <div className="rounded-lg border border-dashed border-[var(--ap-border)] bg-white px-5 py-8 text-center shadow-sm">
      <Car className="mx-auto h-7 w-7 text-[var(--ap-accent)]" />
      <h2 className="mt-3 text-sm font-bold text-foreground">{title}</h2>
      <p className="mx-auto mt-1.5 max-w-sm text-xs text-muted-foreground sm:text-sm">{body}</p>
      {action && <div className="mt-4 flex justify-center">{action}</div>}
    </div>
  );
}

export function AutopartsNotice({ children }: { children: ReactNode }) {
  return (
    <p className="rounded-md border border-[var(--ap-border)] bg-[var(--ap-blush-deep)] px-3 py-2 text-xs text-[var(--ap-charcoal)]">
      {children}
    </p>
  );
}
