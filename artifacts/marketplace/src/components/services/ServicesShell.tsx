import { useEffect, type CSSProperties, type ReactNode } from "react";
import { Link, useLocation } from "wouter";
import { useTranslation } from "react-i18next";
import { ArrowLeft, CalendarHeart, Heart, Home, LayoutGrid, Shield, Wrench, Store } from "lucide-react";
import { cn } from "@/lib/utils";

const TABS = [
  {
    href: "/services",
    labelKey: "services.tabHome",
    fallback: "Home",
    icon: LayoutGrid,
    match: (p: string) =>
      p === "/services"
      || p === "/services/"
      || p.startsWith("/services/discover")
      || p.startsWith("/services/studio")
      || p.startsWith("/services/barbershop")
      || p.startsWith("/services/categories")
      || p.startsWith("/services/c/")
      || p.startsWith("/services/map")
      || p.startsWith("/services/service/")
      || p.startsWith("/services/pro/")
      || p.startsWith("/services/book")
      || /^\/services\/\d+/.test(p),
  },
  {
    href: "/services/my-bookings",
    labelKey: "services.tabBookings",
    fallback: "My Bookings",
    icon: CalendarHeart,
    match: (p: string) =>
      p.startsWith("/services/my-bookings")
      || p.startsWith("/services/my-quotes")
      || p.startsWith("/services/booking/")
      || p.startsWith("/services/bookings/"),
  },
  {
    href: "/services/safety",
    labelKey: "services.tabSafety",
    fallback: "Safety",
    icon: Shield,
    match: (p: string) => p.startsWith("/services/safety"),
  },
  {
    href: "/services/center",
    labelKey: "services.tabCenter",
    fallback: "Services Center",
    icon: Store,
    match: (p: string) =>
      p.startsWith("/services/center")
      || p.startsWith("/services/onboarding")
      || p.startsWith("/services/register"),
  },
  {
    href: "/services/favorites",
    labelKey: "services.tabFavorites",
    fallback: "Favorites",
    icon: Heart,
    match: (p: string) => p.startsWith("/services/favorites"),
  },
] as const;

/** Forest green / orange — Flexa Market services chrome. */
const shellVars = {
  "--services-blush": "#F3FAF6",
  "--services-blush-deep": "#E6F4EC",
  "--services-charcoal": "#00682d",
  "--services-charcoal-soft": "#0A3D28",
  "--services-rose": "#00682d",
  "--services-rose-soft": "#F97316",
  "--services-ink": "#0F172A",
  "--services-muted": "#64748B",
  "--services-card": "#ffffff",
  "--services-border": "rgba(15, 92, 58, 0.16)",
  "--services-orange": "#F97316",
} as CSSProperties;

export function ServicesShell({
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
  const brand = t("nav.flexaServices", { defaultValue: "Flexa Services" });
  const marketLabel = t("services.toFlexaMarket", { defaultValue: "Flexa Market" });
  const brandLine = t("services.brandLine", { defaultValue: "Local & Digital Professionals" });
  const atHome = location === "/services" || location === "/services/";

  useEffect(() => {
    const prev = document.title;
    document.title = title ? `${title} · ${brand}` : brand;
    return () => {
      document.title = prev;
    };
  }, [brand, title]);

  return (
    <div
      className="min-h-dvh bg-[var(--services-blush)] dark:bg-[hsl(152,14%,8%)]"
      style={shellVars}
      data-testid="services-shell"
    >
      <header className="sticky top-0 z-30 border-b border-[var(--services-charcoal)]/20 bg-[var(--services-charcoal)] text-white">
        <div className="mx-auto flex w-full max-w-[1440px] items-center gap-2 px-3 py-2 sm:gap-3 sm:px-5">
          {!atHome && (
            <Link
              href="/services"
              className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-white/10 hover:bg-white/15"
              aria-label={t("services.backHome", { defaultValue: "Back to Flexa Services" })}
            >
              <ArrowLeft className="h-4 w-4" />
            </Link>
          )}
          <Link href="/services" className="flex min-w-0 flex-1 items-center gap-2.5">
            <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-white text-[var(--services-rose)] shadow-sm">
              <img src="/flexa-logo-v2.png" className="size-10 rounded-xl object-contain" alt="Flexa Market"/>
            </span>
            <div className="min-w-0">
              <h1 className="text-[17px] font-extrabold leading-tight tracking-tight sm:text-[21px]">
                {brand}
              </h1>
              <p className="hidden sm:block text-[11px] font-medium text-white/70">
                {brandLine}
              </p>
            </div>
          </Link>
          <Link
            href="/"
            className="inline-flex shrink-0 items-center gap-1.5 rounded-full bg-white px-2.5 py-2 text-[11px] font-bold text-[var(--services-charcoal)] shadow-sm hover:bg-white/95 sm:px-3 sm:text-[12px]"
            data-testid="services-exit-to-market"
          >
            <Home className="h-3.5 w-3.5 shrink-0" />
            <span className="max-w-[7.5rem] truncate sm:max-w-none">{marketLabel}</span>
          </Link>
          {actions}
        </div>

        {atHome&&<nav className="flex flex-wrap justify-center gap-1 pb-2 sm:hidden">{TABS.slice(1).map(tab=><Link key={tab.href} className="rounded-lg bg-white/10 px-2 py-3 text-xs font-semibold" href={tab.href}>{t(tab.labelKey,{defaultValue:tab.fallback})}</Link>)}</nav>}
        <nav className="mx-auto hidden w-full max-w-[1440px] flex-wrap gap-1 sm:flex px-3 pb-2 sm:px-5" aria-label="Flexa Services">
          {TABS.map((tab) => {
            const active = tab.match(location);
            const Icon = tab.icon;
            return (
              <Link
                key={tab.href}
                href={tab.href}
                className={cn(
                  "inline-flex shrink-0 items-center gap-1.5 rounded-lg px-3 py-1.5 text-[12px] font-semibold transition-colors",
                  active ? "bg-white text-[var(--services-charcoal)]" : "text-white/80 hover:bg-white/10",
                )}
              >
                <Icon className="h-3.5 w-3.5" />
                {t(tab.labelKey, { defaultValue: tab.fallback })}
              </Link>
            );
          })}
        </nav>
      </header>

      <main className="mx-auto w-full px-3 py-4 pb-24 sm:px-5 sm:py-5" style={{ maxWidth: 1440 }}>
        {(title || subtitle) && (
          <div className="mb-4">
            {title && (
              <h2 className="text-xl font-extrabold tracking-tight text-[var(--services-ink)] sm:text-2xl">
                {title}
              </h2>
            )}
            {subtitle && <p className="mt-1 text-sm text-[var(--services-muted)]">{subtitle}</p>}
          </div>
        )}
        {children}
      </main>
    </div>
  );
}

export function ServicesEmpty({
  title,
  body,
  action,
}: {
  title: string;
  body: string;
  action?: ReactNode;
}) {
  return (
    <div className="rounded-2xl border border-dashed border-[var(--services-border)] bg-white/70 px-5 py-10 text-center dark:border-[hsl(152,15%,28%)] dark:bg-[hsl(152,14%,12%)]">
      <Wrench className="mx-auto h-8 w-8 text-[var(--services-rose)]" />
      <h2 className="mt-3 text-base font-bold text-foreground">{title}</h2>
      <p className="mx-auto mt-1.5 max-w-sm text-sm text-muted-foreground">{body}</p>
      {action && <div className="mt-4 flex justify-center">{action}</div>}
    </div>
  );
}

export function ServicesNotice({ children }: { children: ReactNode }) {
  return (
    <p className="rounded-xl border border-[hsl(152,30%,82%)] bg-[hsl(152,40%,96%)] px-3 py-2 text-xs text-[hsl(152,35%,28%)] dark:border-[hsl(152,20%,30%)] dark:bg-[hsl(152,16%,14%)] dark:text-[hsl(152,30%,80%)]">
      {children}
    </p>
  );
}
