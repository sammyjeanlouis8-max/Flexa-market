import { useEffect, useState, type ReactNode } from "react";
import { Link } from "wouter";
import { useTranslation } from "react-i18next";
import { ArrowRight, MapPin, Search } from "lucide-react";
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
import {
  SERVICES_DIGITAL_CATEGORIES,
  SERVICES_DIGITAL_COVER,
  SERVICES_HERO_IMAGE,
  SERVICES_HOME_CATEGORIES,
  SERVICES_HOME_DIGITAL_CATEGORIES,
  SERVICES_LOCAL_CATEGORIES,
  SERVICES_LOCAL_COVER,
  SERVICES_PRIMARY_CATEGORIES,
} from "@/lib/servicesCategoriesCatalog";
import { SUPPORTED_COUNTRIES } from "@/lib/countries";

function Section({
  title,
  href,
  children,
  seeAllLabel,
}: {
  title: string;
  href?: string;
  children: ReactNode;
  seeAllLabel?: string;
}) {
  const { t } = useTranslation();
  return (
    <section className="space-y-3">
      <div className="flex items-end justify-between gap-2">
        <h2 className="text-base font-extrabold tracking-tight text-[hsl(152,20%,14%)] sm:text-lg">
          {title}
        </h2>
        {href && (
          <Link href={href} className="text-xs font-semibold text-[#F97316]">
            {seeAllLabel || t("services.seeAll", { defaultValue: "See all" })}
          </Link>
        )}
      </div>
      {children}
    </section>
  );
}

function DomainCard({
  href,
  title,
  subtitle,
  cover,
  testId,
}: {
  href: string;
  title: string;
  subtitle: string;
  cover: string;
  testId: string;
}) {
  return (
    <Link
      href={href}
      className="group flex min-w-0 flex-1 flex-col overflow-hidden rounded-2xl bg-white shadow-[0_6px_18px_rgba(15,40,30,0.1)] ring-1 ring-[hsl(152,25%,90%)]"
      data-testid={testId}
    >
      <span className="relative block aspect-[16/10] overflow-hidden bg-[hsl(152,20%,92%)]">
        <img
          src={cover}
          alt=""
          width={640}
          height={400}
          loading="lazy"
          decoding="async"
          className="h-full w-full object-cover transition duration-300 group-hover:scale-[1.03]"
        />
      </span>
      <span className="flex items-center gap-2 px-3 py-3">
        <span className="min-w-0 flex-1">
          <span className="block text-sm font-extrabold text-[hsl(152,25%,14%)]">{title}</span>
          <span className="mt-0.5 block text-[11px] leading-snug text-muted-foreground">{subtitle}</span>
        </span>
        <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-[#0F5C3A] text-white">
          <ArrowRight className="h-4 w-4" aria-hidden />
        </span>
      </span>
    </Link>
  );
}

function HubBody() {
  const { t } = useTranslation();
  const { user } = useAuth();
  const [country, setCountry] = useState(user?.country || "Haiti");
  const [q, setQ] = useState("");
  const [lat, setLat] = useState<number | null>(null);
  const [lng, setLng] = useState<number | null>(null);
  const [geoDenied, setGeoDenied] = useState(false);
  const [nearby, setNearby] = useState<ServicesBusiness[]>([]);
  const [featured, setFeatured] = useState<ServicesBusiness[]>([]);
  const [topRated, setTopRated] = useState<ServicesBusiness[]>([]);
  const [digitalPros, setDigitalPros] = useState<ServicesBusiness[]>([]);
  const [recent, setRecent] = useState<ServicesBusiness[]>([]);
  const [favorites, setFavorites] = useState<ServicesBusiness[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (user?.country && !country) setCountry(user.country);
  }, [user?.country, country]);

  function requestLocation() {
    if (!navigator.geolocation) {
      setGeoDenied(true);
      return;
    }
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setLat(pos.coords.latitude);
        setLng(pos.coords.longitude);
        setGeoDenied(false);
      },
      () => setGeoDenied(true),
      { enableHighAccuracy: false, timeout: 8000 },
    );
  }

  useEffect(() => {
    // Permission-gated: only request after mount; user can also tap "Use my location".
    requestLocation();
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
      fetchServicesBusinesses({ ...base, domain: "local", sortBy: lat != null ? "distance" : "rating" }),
      fetchServicesBusinesses({ ...base, domain: "local", featured: true, sortBy: "rating" }),
      fetchServicesBusinesses({ ...base, domain: "local", minRating: 4, sortBy: "rating" }),
      // Digital: remote discovery — no distance radius restriction.
      fetchServicesBusinesses({ country: country || undefined, domain: "digital", sortBy: "rating", limit: 8 }),
      user ? fetchServicesRecentlyViewed().catch(() => []) : Promise.resolve([]),
      user ? fetchServicesFavorites().catch(() => []) : Promise.resolve([]),
    ])
      .then(([nearRes, featRes, topRes, digitalRes, recentRows, favRows]) => {
        if (cancelled) return;
        setNearby(nearRes.businesses);
        setFeatured(featRes.businesses);
        setTopRated(topRes.businesses);
        setDigitalPros(digitalRes.businesses);
        setRecent(recentRows);
        setFavorites(favRows);
        setError(null);
      })
      .catch((err: Error) => {
        if (cancelled) return;
        setNearby([]);
        setFeatured([]);
        setTopRated([]);
        setDigitalPros([]);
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
      <p className="text-[11px] leading-relaxed text-muted-foreground">
        {t("services.illustrativePhotosNotice", {
          defaultValue:
            "Category photographs are illustrative and do not depict registered providers.",
        })}
      </p>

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
          <button
            type="button"
            onClick={requestLocation}
            className="rounded-xl border border-[hsl(152,20%,88%)] bg-white px-3 py-2.5 text-xs font-bold text-[hsl(152,40%,35%)] shadow-sm"
          >
            {t("services.useMyLocation", { defaultValue: "Use my location" })}
          </button>
          <Link
            href={`/services/map${country ? `?country=${encodeURIComponent(country)}` : ""}`}
            className="rounded-xl border border-[hsl(152,20%,88%)] bg-white px-3 py-2.5 text-xs font-bold text-[hsl(152,40%,35%)] shadow-sm"
          >
            {t("services.viewMap")}
          </Link>
        </div>
        {geoDenied && (
          <p className="text-[11px] text-muted-foreground">
            {t("services.locationPermissionHint", {
              defaultValue: "Location is optional. Choose a country above or enable location to find local pros nearby.",
            })}
          </p>
        )}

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

      {/* Photographic hero — matches Flexa Services reference */}
      <Link
        href="/services/discover?domain=local"
        className="relative block overflow-hidden rounded-2xl shadow-[0_10px_28px_rgba(15,92,58,0.25)]"
        data-testid="services-hero-book"
      >
        <div className="grid min-h-[220px] grid-cols-1 sm:min-h-[240px] sm:grid-cols-2">
          <div className="relative z-10 flex flex-col justify-center bg-gradient-to-br from-[#0A3D28] via-[#0F5C3A] to-[#147A4D] px-5 py-6 text-white sm:px-7 sm:py-7">
            <h2 className="text-2xl font-black tracking-tight sm:text-3xl">
              {t("services.findLocalProfessionals", { defaultValue: "Find Local Professionals" })}
            </h2>
            <p className="mt-2 text-sm text-white/85">
              {t("services.heroSubtitle", {
                defaultValue: "Home · Repair · Installation · Maintenance",
              })}
            </p>
            <span className="mt-5 inline-flex w-fit items-center gap-2 rounded-full bg-[#F97316] px-4 py-2.5 text-sm font-bold shadow-md">
              {t("services.bookNow", { defaultValue: "Book now" })} →
            </span>
          </div>
          <div className="relative min-h-[160px] sm:min-h-full">
            <img
              src={SERVICES_HERO_IMAGE}
              alt=""
              width={900}
              height={560}
              className="absolute inset-0 h-full w-full object-cover"
              decoding="async"
            />
          </div>
        </div>
      </Link>

      {/* Local vs Digital domain entry */}
      <div className="flex flex-col gap-3 sm:flex-row">
        <DomainCard
          href="/services/categories?domain=local"
          title={t("services.localServices", { defaultValue: "Local Services" })}
          subtitle={t("services.localServicesSubtitle", {
            defaultValue: "Home, repair, installation, maintenance.",
          })}
          cover={SERVICES_LOCAL_COVER}
          testId="services-domain-local"
        />
        <DomainCard
          href="/services/categories?domain=digital"
          title={t("services.digitalServices", { defaultValue: "Digital Services" })}
          subtitle={t("services.digitalServicesSubtitle", {
            defaultValue: "Design, programming, marketing, video.",
          })}
          cover={SERVICES_DIGITAL_COVER}
          testId="services-domain-digital"
        />
      </div>

      <Section
        title={t("services.popularLocalServices", { defaultValue: "Popular Local Services" })}
        href="/services/categories?domain=local"
        seeAllLabel={t("services.seeAllCount", {
          defaultValue: "See all ({{count}})",
          count: SERVICES_LOCAL_CATEGORIES.length,
        })}
      >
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
      </Section>

      <Section
        title={t("services.popularDigitalServices", { defaultValue: "Popular Digital Services" })}
        href="/services/categories?domain=digital"
        seeAllLabel={t("services.seeAllCount", {
          defaultValue: "See all ({{count}})",
          count: SERVICES_DIGITAL_CATEGORIES.length,
        })}
      >
        <div className="grid grid-cols-3 gap-2 sm:grid-cols-4 sm:gap-3">
          {SERVICES_HOME_DIGITAL_CATEGORIES.map((tile) => (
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
        <p className="text-[11px] text-muted-foreground">
          {t("services.digitalPaymentPolicyNote", {
            defaultValue:
              "Digital service checkout on iOS/Android apps is evaluated per store payment policy and may require in-app purchase or web checkout.",
          })}
        </p>
      </Section>

      <Link
        href="/services/categories"
        className="flex w-full items-center justify-center gap-2 rounded-full border-2 border-[hsl(152,45%,38%)] bg-white px-4 py-3 text-sm font-bold text-[hsl(152,45%,32%)]"
        data-testid="services-view-all-categories"
      >
        {t("services.viewAllCategories", { defaultValue: "View All Categories" })}
        <span aria-hidden>→</span>
      </Link>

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
          <Section title={t("services.nearYou")} href="/services/discover?domain=local">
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

          {digitalPros.length > 0 && (
            <Section
              title={t("services.remoteProfessionals", { defaultValue: "Remote professionals" })}
              href="/services/discover?domain=digital"
            >
              <div className="space-y-3">
                {digitalPros.map((b) => (
                  <ServicesCard key={b.id} business={b} />
                ))}
              </div>
            </Section>
          )}

          {featured.length > 0 && (
            <Section title={t("services.featured")} href="/services/discover?featured=1&domain=local">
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

      <p className="sr-only">
        {SERVICES_PRIMARY_CATEGORIES.length} categories available
      </p>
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
