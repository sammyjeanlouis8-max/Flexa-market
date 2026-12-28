import { useEffect, type CSSProperties, type ReactNode } from "react";
import { Link, useLocation } from "wouter";
import { useTranslation } from "react-i18next";
import { ArrowLeft, CalendarHeart, Home, MessageCircle, Scissors, Search, Store } from "lucide-react";
import { cn } from "@/lib/utils";

const TABS = [
  {
    href: "/beauty",
    labelKey: "beauty.tabHome",
    fallback: "Accueil",
    icon: Home,
    match: (p: string) => p === "/beauty" || p === "/beauty/",
  },
  {
    href: "/beauty/discover",
    labelKey: "beauty.tabDiscover",
    fallback: "Découvrir",
    icon: Search,
    match: (p: string) =>
      p.startsWith("/beauty/discover")
      || p.startsWith("/beauty/studio")
      || p.startsWith("/beauty/barbershop")
      || p.startsWith("/beauty/categories")
      || p.startsWith("/beauty/c/")
      || p.startsWith("/beauty/map")
      || p.startsWith("/beauty/favorites")
      || /^\/beauty\/\d+/.test(p),
  },
  {
    href: "/beauty/my-appointments",
    labelKey: "beauty.tabAppointmentsNav",
    fallback: "Rendez-vous",
    icon: CalendarHeart,
    match: (p: string) =>
      p.startsWith("/beauty/my-appointments")
      || p.startsWith("/beauty/booking/")
      || p.startsWith("/beauty/book/"),
  },
  {
    href: "/messages",
    labelKey: "beauty.tabMessages",
    fallback: "Messages",
    icon: MessageCircle,
    match: (p: string) => p.startsWith("/messages"),
  },
  {
    href: "/beauty/center",
    labelKey: "beauty.tabCenterNav",
    fallback: "Centre",
    icon: Store,
    match: (p: string) =>
      p.startsWith("/beauty/center")
      || p.startsWith("/beauty/onboarding")
      || p.startsWith("/beauty/register"),
  },
] as const;

/** Soft blush / rose charcoal — gender-neutral premium beauty. */
const shellVars = {
  "--beauty-blush": "#F4F7F5",
  "--beauty-blush-deep": "#E7F3EC",
  "--beauty-charcoal": "#00583B",
  "--beauty-charcoal-soft": "#003F2B",
  "--beauty-rose": "#00583B",
  "--beauty-rose-soft": "#00875A",
  "--beauty-ink": "#171717",
  "--beauty-muted": "#667085",
  "--beauty-card": "#FFFFFF",
  "--beauty-border": "#E4E7EC",
} as CSSProperties;

export function BeautyShell({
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
  const brand = t("nav.seduireBeauty", { defaultValue: "Séduire Beauty" });
  const marketLabel = t("beauty.toFlexaMarket", { defaultValue: "Flexa Market" });
  const atHome = location === "/beauty" || location === "/beauty/";

  useEffect(() => {
    const prev = document.title;
    document.title = title ? `${title} · ${brand}` : brand;
    return () => {
      document.title = prev;
    };
  }, [brand, title]);

  return (
    <div
      className="min-h-dvh bg-[var(--beauty-blush)] dark:bg-[hsl(350,14%,8%)]"
      style={shellVars}
      data-testid="beauty-shell"
    >
      <header className="sticky top-0 z-30 bg-[var(--beauty-charcoal)] text-white">
        <div
          className="mx-auto flex w-full items-center gap-2 px-3 py-3 sm:gap-3 sm:px-5"
          style={{ maxWidth: 1440 }}
        >
          {!atHome && (
            <Link
              href="/beauty"
              className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-white/10 hover:bg-white/15"
              aria-label={t("beauty.backHome", { defaultValue: "Back to Séduire Beauty" })}
            >
              <ArrowLeft className="h-4 w-4" />
            </Link>
          )}
          <Link href="/beauty" className="flex min-w-0 flex-1 items-center gap-2.5">
            {atHome ? (
              <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-white text-[var(--beauty-rose)] shadow-sm">
                <Scissors className="h-4 w-4" />
              </span>
            ) : null}
            <div className="min-w-0">
              <h1 className="truncate text-[18px] font-extrabold leading-tight tracking-tight">
                {brand}
              </h1>
              <p className="truncate text-[12px] font-medium text-white/80">
                {title || subtitle || t("beauty.brandLine", { defaultValue: "Beauty · Studio · Barbershop" })}
              </p>
            </div>
          </Link>
          <Link
            href="/"
            className="inline-flex shrink-0 items-center gap-1.5 rounded-full bg-white px-2.5 py-2 text-[11px] font-bold text-[var(--beauty-charcoal)] shadow-sm hover:bg-white/95 sm:px-3 sm:text-[12px]"
            data-testid="beauty-exit-to-market"
          >
            <Home className="h-3.5 w-3.5 shrink-0" />
            <span className="max-w-[7.5rem] truncate sm:max-w-none">{marketLabel}</span>
          </Link>
          {actions}
        </div>

        <nav
          className="mx-auto hidden w-full gap-1 overflow-x-auto px-3 pb-1.5 sm:px-5 lg:flex"
          style={{ maxWidth: 1440 }}
          aria-label="Séduire Beauty"
        >
          {TABS.map((tab) => {
            const active = tab.match(location);
            const Icon = tab.icon;
            return (
              <Link
                key={tab.href}
                href={tab.href}
                className={cn(
                  "inline-flex shrink-0 items-center gap-1.5 rounded-lg px-2.5 py-1 text-[12px] font-semibold transition-colors",
                  active ? "bg-white text-[var(--beauty-charcoal)]" : "text-white/80 hover:bg-white/10",
                )}
              >
                <Icon className="h-3.5 w-3.5" />
                {t(tab.labelKey, { defaultValue: tab.fallback })}
              </Link>
            );
          })}
        </nav>
      </header>

      <main className="mx-auto w-full px-3 py-4 pb-28 sm:px-5 sm:py-5 lg:pb-8" style={{ maxWidth: 1440 }}>
        {children}
      </main>

      <nav
        className="fixed inset-x-0 bottom-0 z-40 border-t border-[#E4E7EC] bg-white px-1 pb-[max(0.4rem,env(safe-area-inset-bottom))] pt-1.5 lg:hidden"
        aria-label="Séduire Beauty"
        data-testid="beauty-bottom-nav"
      >
        <div className="mx-auto flex max-w-lg">
          {TABS.map((tab) => {
            const active = tab.match(location);
            const Icon = tab.icon;
            return (
              <Link
                key={tab.href}
                href={tab.href}
                className={cn(
                  "flex min-h-12 flex-1 flex-col items-center justify-center gap-0.5 text-[10px] font-semibold",
                  active ? "text-[#00583B]" : "text-[#667085]",
                )}
              >
                <Icon className="h-5 w-5" />
                {t(tab.labelKey, { defaultValue: tab.fallback })}
              </Link>
            );
          })}
        </div>
      </nav>
    </div>
  );
}

export function BeautyEmpty({
  title,
  body,
  action,
}: {
  title: string;
  body: string;
  action?: ReactNode;
}) {
  return (
    <div className="rounded-2xl border border-dashed border-[var(--beauty-border)] bg-white/70 px-5 py-10 text-center dark:border-[hsl(350,15%,28%)] dark:bg-[hsl(350,14%,12%)]">
      <Scissors className="mx-auto h-8 w-8 text-[var(--beauty-rose)]" />
      <h2 className="mt-3 text-base font-bold text-foreground">{title}</h2>
      <p className="mx-auto mt-1.5 max-w-sm text-sm text-muted-foreground">{body}</p>
      {action && <div className="mt-4 flex justify-center">{action}</div>}
    </div>
  );
}

export function BeautyNotice({ children }: { children: ReactNode }) {
  return (
    <p className="rounded-xl border border-[hsl(350,30%,82%)] bg-[hsl(350,40%,96%)] px-3 py-2 text-xs text-[hsl(350,35%,28%)] dark:border-[hsl(350,20%,30%)] dark:bg-[hsl(350,16%,14%)] dark:text-[hsl(350,30%,80%)]">
      {children}
    </p>
  );
}
