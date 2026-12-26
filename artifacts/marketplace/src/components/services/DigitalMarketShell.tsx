import { useEffect, type ReactNode } from "react";
import { Link, useLocation } from "wouter";
import { useTranslation } from "react-i18next";
import { Briefcase, CalendarDays, ChevronDown, Grid2x2, Home, Shield, ShoppingBag, User } from "lucide-react";
import { useAuth } from "@/contexts/auth";
import { DIGITAL_MARKET_GREEN } from "./digitalMarketUi";

const NAV = [
  { href: "/services", key: "home", labelKey: "services.tabHome", fallback: "Accueil", icon: Home },
  { href: "/services/my-bookings", key: "bookings", labelKey: "services.navReservations", fallback: "Réservations", icon: CalendarDays },
  { href: "/services/center", key: "myservices", labelKey: "services.navMyServices", fallback: "Mes services", icon: Briefcase },
  { href: "/services/safety", key: "safety", labelKey: "services.navSecurity", fallback: "Sécurité", icon: Shield },
  { href: "/services/favorites", key: "profile", labelKey: "services.navProfile", fallback: "Profil", icon: User },
] as const;

function navActive(pathname: string, key: (typeof NAV)[number]["key"]) {
  if (key === "home") {
    return pathname === "/services" || pathname === "/services/" || pathname.startsWith("/services/digital");
  }
  if (key === "bookings") return pathname.startsWith("/services/my-bookings") || pathname.startsWith("/services/digital/orders");
  if (key === "myservices") return pathname.startsWith("/services/center") || pathname.startsWith("/services/digital/sell");
  if (key === "safety") return pathname.startsWith("/services/safety");
  return pathname.startsWith("/services/favorites") || pathname.startsWith("/services/provider");
}

export function DigitalMarketShell({
  children,
  title,
}: {
  children: ReactNode;
  title?: string;
}) {
  const { t } = useTranslation();
  const { user } = useAuth();
  const [location] = useLocation();
  const brand = t("nav.flexaServices", { defaultValue: "Flexa Services" });

  useEffect(() => {
    const prev = document.title;
    document.title = title ? `${title} · ${brand}` : brand;
    return () => {
      document.title = prev;
    };
  }, [brand, title]);

  const profileHref = user?.id ? `/services/provider/${user.id}` : "/auth/login?next=/services";

  return (
    <div className="min-h-dvh bg-white text-[#111827]" data-testid="digital-market-shell">
      <header
        className="sticky top-0 z-30 rounded-b-[28px] px-4 pb-4 pt-3 text-white shadow-sm"
        style={{ background: DIGITAL_MARKET_GREEN }}
      >
        <div className="mx-auto flex w-full items-start justify-between gap-3" style={{ maxWidth: 960 }}>
          <div className="min-w-0">
            <h1 className="truncate text-[28px] font-extrabold leading-none tracking-tight">{brand}</h1>
            <Link
              href="/"
              className="mt-2 inline-flex items-center gap-1.5 text-sm font-semibold text-white/95"
              data-testid="services-exit-to-market"
            >
              <ShoppingBag className="h-4 w-4" />
              {t("services.toFlexaMarket", { defaultValue: "Flexa Market" })}
            </Link>
          </div>
          <Link
            href="/"
            className="inline-flex shrink-0 items-center gap-1.5 rounded-full bg-white px-3 py-2 text-sm font-bold text-[#166534] shadow-sm"
            data-testid="digital-market-switch"
          >
            <Grid2x2 className="h-4 w-4" />
            {t("services.marketShort", { defaultValue: "Market" })}
            <ChevronDown className="h-4 w-4" />
          </Link>
        </div>
      </header>

      <main className="mx-auto w-full px-4 pb-28 pt-4" style={{ maxWidth: 960 }}>{children}</main>

      <nav
        className="fixed inset-x-0 bottom-0 z-30 border-t border-slate-200 bg-white/95 pb-[max(8px,env(safe-area-inset-bottom))] pt-2 backdrop-blur"
        aria-label={brand}
        data-testid="services-bottom-nav"
      >
        <div className="mx-auto flex w-full" style={{ maxWidth: 960 }}>
          {NAV.map((item) => {
            const active = navActive(location, item.key);
            const Icon = item.icon;
            const href = item.key === "profile" ? profileHref : item.href;
            return (
              <Link
                key={item.key}
                href={href}
                className={`flex min-h-12 flex-1 flex-col items-center justify-center gap-0.5 text-[11px] font-semibold ${
                  active ? "text-[#16A34A]" : "text-slate-700"
                }`}
                data-testid={`services-nav-${item.key}`}
              >
                <Icon className="h-5 w-5" strokeWidth={active ? 2.4 : 1.8} />
                {t(item.labelKey, { defaultValue: item.fallback })}
              </Link>
            );
          })}
        </div>
      </nav>
    </div>
  );
}
