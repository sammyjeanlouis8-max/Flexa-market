import { useEffect, useState, type ReactNode } from "react";
import { Link } from "wouter";
import { useTranslation } from "react-i18next";
import { Laptop, MapPin, Search, Wrench } from "lucide-react";
import { useAuth } from "@/contexts/auth";
import { ServicesPageGate } from "@/components/services/ServicesPageGate";
import { ServicesEmpty, ServicesNotice, ServicesShell } from "@/components/services/ServicesShell";
import { ServicesCard, ServicesCardSkeleton } from "@/components/services/ServicesCard";
import { ServicesCategoryCard } from "@/components/services/ServicesCategoryCard";
import {
  fetchServicesBusinesses,
  fetchServicesFavorites,
  fetchServicesRecentlyViewed,
  type ServicesBusiness,
} from "@/lib/servicesApi";
import { SERVICES_HOME_CATEGORIES, SERVICES_PRIMARY_CATEGORIES } from "@/lib/servicesCategoriesCatalog";
import { SUPPORTED_COUNTRIES } from "@/lib/countries";
import { DIGITAL_SERVICES_CHECKOUT_ENABLED } from "@/lib/digitalServicesAccess";

function Section({
  title,
  href,
  children,
}: {
  title: string;
  href?: string;
  children: ReactNode;
}) {
  const { t } = useTranslation();
  return (
    <section className="space-y-3">
      <div className="flex items-end justify-between gap-2">
        <h2 className="text-base font-extrabold tracking-tight text-[hsl(152,20%,14%)] sm:text-lg">
          {title}
        </h2>
        {href && (
          <Link href={href} className="text-xs font-semibold text-[hsl(152,45%,40%)]">
            {t("services.seeAll", { defaultValue: "See all" })}
          </Link>
        )}
      </div>
      {children}
    </section>
  );
}

function HubBody() {
  const { t } = useTranslation();
  const { user } = useAuth();
  const [country, setCountry] = useState(user?.country || "Haiti");
  const [q, setQ] = useState("");
  const [lat, setLat] = useState<number | null>(null);
  const [lng, setLng] = useState<number | null>(null);
  const [nearby, setNearby] = useState<ServicesBusiness[]>([]);
  const [featured, setFeatured] = useState<ServicesBusiness[]>([]);
  const [topRated, setTopRated] = useState<ServicesBusiness[]>([]);
  const [recent, setRecent] = useState<ServicesBusiness[]>([]);
  const [favorites, setFavorites] = useState<ServicesBusiness[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (user?.country && !country) setCountry(user.country);
  }, [user?.country, country]);

  useEffect(() => {
    if (!navigator.geolocation) return;
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setLat(pos.coords.latitude);
        setLng(pos.coords.longitude);
      },
      () => undefined,
      { enableHighAccuracy: false, timeout: 8000 },
    );
  }, []);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    const base = {
      country: country || undefined,
      lat: lat ?? undefined,
      lng: lng ?? undefined,
      nearby: lat != null && lng != null,
      radiusKm: lat != null && lng != null ? 40 : undefined,
      limit: 8,
    };
    Promise.all([
      fetchServicesBusinesses({ ...base, sortBy: lat != null ? "distance" : "rating" }),
      fetchServicesBusinesses({ ...base, featured: true, sortBy: "rating" }),
      fetchServicesBusinesses({ ...base, minRating: 4, sortBy: "rating" }),
      user ? fetchServicesRecentlyViewed().catch(() => []) : Promise.resolve([]),
      user ? fetchServicesFavorites().catch(() => []) : Promise.resolve([]),
    ])
      .then(([nearRes, featRes, topRes, recentRows, favRows]) => {
        if (cancelled) return;
        setNearby(nearRes.businesses);
        setFeatured(featRes.businesses);
        setTopRated(topRes.businesses);
        setRecent(recentRows);
        setFavorites(favRows);
        setError(null);
      })
      .catch((err: Error) => {
        if (cancelled) return;
        setNearby([]);
        setFeatured([]);
        setTopRated([]);
        const raw = String(err?.message || "");
        if (/401|unauthorized/i.test(raw)) setError("auth");
        else if (/403|restricted|preview|country/i.test(raw)) setError("restricted");
        else setError("load");
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [country, lat, lng, user]);

  const friendlyError =
    error === "auth"
      ? t("services.authRequired")
      : error === "restricted"
        ? t("services.accessRestricted")
        : error
          ? t("services.loadError")
          : null;

  const searchHref = q.trim()
    ? `/services/discover?q=${encodeURIComponent(q.trim())}${country ? `&country=${encodeURIComponent(country)}` : ""}`
    : `/services/discover${country ? `?country=${encodeURIComponent(country)}` : ""}`;

  return (
    <div className="space-y-6">
      <ServicesNotice>{t("services.privacyNotice")}</ServicesNotice>

      {/* Hub split: Local Services vs Digital Services (single Services menu entry) */}
      <div className="space-y-2" data-testid="services-hub-split">
        <p className="text-xs font-bold uppercase tracking-wide text-muted-foreground">
          {t("services.hubChooseType", {
            defaultValue: "Choose Local or Digital",
          })}
        </p>
        <div className="grid gap-3 sm:grid-cols-2">
          <div className="rounded-2xl border border-[hsl(152,25%,88%)] bg-white p-4 shadow-sm">
            <div className="flex items-center gap-2">
              <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-[hsl(152,40%,94%)] text-[hsl(152,45%,35%)]">
                <Wrench className="h-4 w-4" />
              </span>
              <div>
                <p className="text-sm font-extrabold text-[hsl(152,20%,14%)]">
                  {t("services.localServicesTitle", { defaultValue: "Local Services" })}
                </p>
                <p className="text-[11px] text-muted-foreground">
                  {t("services.localServicesDesc", {
                    defaultValue: "Book nearby pros, trades & studios",
                  })}
                </p>
              </div>
            </div>
            <Link
              href="/services/discover"
              className="mt-3 inline-flex w-full items-center justify-center rounded-xl bg-[hsl(152,45%,38%)] px-3 py-2.5 text-sm font-bold text-white"
              data-testid="services-hub-local"
            >
              {t("services.exploreLocal", { defaultValue: "Explore local" })}
            </Link>
          </div>
          <div className="rounded-2xl border border-[hsl(152,25%,88%)] bg-white p-4 shadow-sm">
            <div className="flex items-center gap-2">
              <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-orange-50 text-[#F97316]">
                <Laptop className="h-4 w-4" />
              </span>
              <div>
                <p className="text-sm font-extrabold text-[hsl(152,20%,14%)]">
                  {t("digitalServices.sectionLabel", { defaultValue: "Digital Services" })}
                </p>
                <p className="text-[11px] text-muted-foreground">
                  {t("services.digitalServicesDesc", {
                    defaultValue: "Remote freelance gigs — design, code & more",
                  })}
                </p>
              </div>
            </div>
            <Link
              href="/services/digital"
              className="mt-3 inline-flex w-full items-center justify-center rounded-xl border-2 border-[#F97316] bg-white px-3 py-2.5 text-sm font-bold text-[#EA580C]"
              data-testid="services-hub-digital"
            >
              {t("services.exploreDigital", { defaultValue: "Explore digital" })}
            </Link>
            {!DIGITAL_SERVICES_CHECKOUT_ENABLED && (
              <p className="mt-2 text-[10px] font-medium text-amber-700">
                {t("digitalServices.checkoutDisabledShort", {
                  defaultValue: "Purchases temporarily disabled",
                })}
              </p>
            )}
          </div>
        </div>
      </div>

      <Link
        href="/services/safety"
        className="flex items-center justify-between gap-3 rounded-2xl border border-orange-200 bg-gradient-to-r from-orange-50 to-emerald-50 px-4 py-3 shadow-sm"
        data-testid="services-hub-safety"
      >
        <span>
          <span className="block text-sm font-extrabold text-[hsl(152,30%,18%)]">
            {t("services.safetyCenter", { defaultValue: "Safety Center" })}
          </span>
          <span className="block text-xs text-muted-foreground">
            {t("services.safetyHubHint", {
              defaultValue: "PINs, trusted contacts, incidents & emergency help",
            })}
          </span>
        </span>
        <span className="rounded-full bg-orange-500 px-3 py-1 text-[11px] font-bold text-white">
          {t("services.tabSafety", { defaultValue: "Safety" })}
        </span>
      </Link>

      <div className="space-y-3">
        <div className="flex flex-wrap items-center gap-2">
          <label className="flex min-w-0 flex-1 items-center gap-2 rounded-xl border border-[hsl(152,20%,88%)] bg-white px-3 py-2.5 text-sm shadow-sm">
            <MapPin className="h-4 w-4 shrink-0 text-[hsl(152,40%,42%)]" />
            <select
              className="min-w-0 flex-1 bg-transparent text-sm font-medium outline-none"
              value={country}
              onChange={(e) => setCountry(e.target.value)}
              aria-label={t("services.chooseLocation")}
            >
              <option value="">{t("services.chooseLocation")}</option>
              {SUPPORTED_COUNTRIES.map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
            </select>
          </label>
          <Link
            href={`/services/map${country ? `?country=${encodeURIComponent(country)}` : ""}`}
            className="rounded-xl border border-[hsl(152,20%,88%)] bg-white px-3 py-2.5 text-xs font-bold text-[hsl(152,40%,35%)] shadow-sm"
          >
            {t("services.viewMap")}
          </Link>
        </div>

        <form
          className="flex gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            window.location.assign(searchHref);
          }}
        >
          <label className="flex min-w-0 flex-1 items-center gap-2 rounded-xl border border-[hsl(152,20%,88%)] bg-white px-3 py-2.5 shadow-sm">
            <Search className="h-4 w-4 shrink-0 text-muted-foreground" />
            <input
              value={q}
              onChange={(e) => setQ(e.target.value)}
              placeholder={t("services.searchPlaceholder")}
              className="min-w-0 flex-1 bg-transparent text-sm outline-none"
            />
          </label>
          <Link
            href={searchHref}
            className="inline-flex items-center rounded-xl bg-[hsl(152,45%,38%)] px-4 py-2.5 text-sm font-bold text-white"
          >
            {t("services.discoverTitle", { defaultValue: "Discover" })}
          </Link>
        </form>
      </div>

      <Link
        href="/services/discover"
        className="relative block overflow-hidden rounded-2xl bg-[#0F5C3A] px-5 py-6 text-white shadow-[0_10px_28px_rgba(15,92,58,0.25)]"
        data-testid="services-hero-book"
      >
        <span className="pointer-events-none absolute -right-10 -top-10 h-40 w-40 rounded-full bg-[#F97316] opacity-30" />
        <p className="text-[11px] font-bold uppercase tracking-wide text-white/75">
          {t("services.hubTitle", { defaultValue: "Flexa Services" })}
        </p>
        <h2 className="mt-1 text-2xl font-black tracking-tight">
          {t("services.bookAService", { defaultValue: "Book a Service" })}
        </h2>
        <p className="mt-2 max-w-md text-sm text-white/85">
          {t("services.hubSubtitle", { defaultValue: "Local pros & trades near you — book or call in minutes." })}
        </p>
        <span className="mt-4 inline-flex items-center gap-2 rounded-full bg-[#F97316] px-4 py-2 text-sm font-bold">
          {t("services.bookNow", { defaultValue: "Book now" })} →
        </span>
      </Link>

      <section className="space-y-3">
        <div className="flex items-end justify-between gap-2">
          <h2 className="text-base font-extrabold tracking-tight text-[hsl(152,20%,14%)]">
            {t("services.categoriesTitle", { defaultValue: "Service Categories" })}
          </h2>
          <Link
            href="/services/categories"
            className="text-xs font-semibold text-[#F97316]"
          >
            {t("services.seeAllCount", {
              defaultValue: "See all ({{count}})",
              count: SERVICES_PRIMARY_CATEGORIES.length,
            })}
          </Link>
        </div>
        <div className="grid grid-cols-3 gap-2 sm:grid-cols-4 sm:gap-3">
          {SERVICES_HOME_CATEGORIES.map((tile) => (
            <ServicesCategoryCard
              key={tile.slug}
              href={tile.href}
              labelKey={tile.labelKey}
              fallback={tile.slug}
              photo={tile.photo}
              icon={tile.icon}
              color={tile.color}
            />
          ))}
        </div>
        <Link
          href="/services/categories"
          className="flex w-full items-center justify-center gap-2 rounded-full border-2 border-[hsl(152,45%,38%)] bg-white px-4 py-3 text-sm font-bold text-[hsl(152,45%,32%)]"
          data-testid="services-view-all-categories"
        >
          {t("services.viewAllCategories", { defaultValue: "View All Categories" })}
          <span aria-hidden>→</span>
        </Link>
      </section>

      {friendlyError && (
        <div className="rounded-2xl border border-destructive/15 bg-white p-4 text-sm font-semibold text-[hsl(0,55%,40%)]">
          {friendlyError}
        </div>
      )}

      {loading ? (
        <div className="space-y-3">
          <ServicesCardSkeleton />
          <ServicesCardSkeleton />
        </div>
      ) : (
        <>
          <Section title={t("services.nearYou")} href="/services/discover">
            {nearby.length === 0 ? (
              <ServicesEmpty title={t("services.emptyNearbyTitle")} body={t("services.emptyNearbyBody")} />
            ) : (
              <div className="space-y-3">
                {nearby.map((b) => (
                  <ServicesCard key={b.id} business={b} />
                ))}
              </div>
            )}
          </Section>

          {featured.length > 0 && (
            <Section title={t("services.featured")} href="/services/discover?featured=1">
              <div className="space-y-3">
                {featured.map((b) => (
                  <ServicesCard key={b.id} business={b} />
                ))}
              </div>
            </Section>
          )}

          {topRated.length > 0 && (
            <Section title={t("services.topRated")} href="/services/discover?minRating=4">
              <div className="space-y-3">
                {topRated.map((b) => (
                  <ServicesCard key={b.id} business={b} />
                ))}
              </div>
            </Section>
          )}

          {/* Promotions: only show when featured list doubles as promo inventory from API */}
          {featured.some((b) => b.featured) && (
            <Section title={t("services.promotions")}>
              <div className="space-y-3">
                {featured.filter((b) => b.featured).map((b) => (
                  <ServicesCard key={`promo-${b.id}`} business={b} />
                ))}
              </div>
            </Section>
          )}

          {recent.length > 0 && (
            <Section title={t("services.recentlyViewed")}>
              <div className="space-y-3">
                {recent.map((b) => (
                  <ServicesCard key={b.id} business={b} compact />
                ))}
              </div>
            </Section>
          )}

          {favorites.length > 0 && (
            <Section title={t("services.favorites")} href="/services/favorites">
              <div className="space-y-3">
                {favorites.map((b) => (
                  <ServicesCard key={b.id} business={b} compact />
                ))}
              </div>
            </Section>
          )}
        </>
      )}

      <div className="rounded-2xl border border-[hsl(152,25%,88%)] bg-gradient-to-br from-[hsl(152,40%,97%)] to-white p-5 text-center">
        <p className="text-sm font-semibold text-[hsl(152,25%,28%)]">
          {t("services.registerBusiness")}
        </p>
        <Link
          href="/services/onboarding"
          className="mt-3 inline-flex rounded-xl bg-[hsl(152,45%,38%)] px-4 py-2.5 text-sm font-bold text-white"
        >
          {t("services.onboardingTitle")}
        </Link>
      </div>
    </div>
  );
}

export default function FlexaServices() {
  return (
    <ServicesPageGate>
      <ServicesShell>
        <HubBody />
      </ServicesShell>
    </ServicesPageGate>
  );
}
