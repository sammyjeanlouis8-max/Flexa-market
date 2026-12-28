import { useEffect, useState, type ReactNode } from "react";
import { Link } from "wouter";
import { useTranslation } from "react-i18next";
import { MapPin, Search } from "lucide-react";
import { useAuth } from "@/contexts/auth";
import { BeautyPageGate } from "@/components/beauty/BeautyPageGate";
import { BeautyEmpty, BeautyNotice, BeautyShell } from "@/components/beauty/BeautyShell";
import { BeautyCard, BeautyCardSkeleton } from "@/components/beauty/BeautyCard";
import { BeautyCategoryCard } from "@/components/beauty/BeautyCategoryCard";
import {
  fetchBeautyBusiness,
  fetchBeautyBusinesses,
  fetchBeautyFavorites,
  fetchBeautyRecentlyViewed,
  formatBeautyPrice,
  type BeautyBusiness,
  type BeautyProfessional,
  type BeautyService,
} from "@/lib/beautyApi";
import { BEAUTY_PRIMARY_CATEGORIES } from "@/lib/beautyCategoriesCatalog";
import { SUPPORTED_COUNTRIES } from "@/lib/countries";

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
        <h2 className="text-base font-extrabold tracking-tight text-[hsl(350,20%,14%)] sm:text-lg">
          {title}
        </h2>
        {href && (
          <Link href={href} className="text-xs font-semibold text-[hsl(350,45%,40%)]">
            {t("beauty.seeAll", { defaultValue: "See all" })}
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
  const [nearby, setNearby] = useState<BeautyBusiness[]>([]);
  const [featured, setFeatured] = useState<BeautyBusiness[]>([]);
  const [topRated, setTopRated] = useState<BeautyBusiness[]>([]);
  const [recent, setRecent] = useState<BeautyBusiness[]>([]);
  const [favorites, setFavorites] = useState<BeautyBusiness[]>([]);
  const [services, setServices] = useState<Array<BeautyService & { businessName: string }>>([]);
  const [professionals, setProfessionals] = useState<Array<BeautyProfessional & { businessName: string }>>([]);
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
      fetchBeautyBusinesses({ ...base, sortBy: lat != null ? "distance" : "rating" }),
      fetchBeautyBusinesses({ ...base, featured: true, sortBy: "rating" }),
      fetchBeautyBusinesses({ ...base, minRating: 4, sortBy: "rating" }),
      user ? fetchBeautyRecentlyViewed().catch(() => []) : Promise.resolve([]),
      user ? fetchBeautyFavorites().catch(() => []) : Promise.resolve([]),
    ])
      .then(async ([nearRes, featRes, topRes, recentRows, favRows]) => {
        if (cancelled) return;
        setNearby(nearRes.businesses);
        setFeatured(featRes.businesses);
        setTopRated(topRes.businesses);
        setRecent(recentRows);
        setFavorites(favRows);
        setError(null);
        const source = [...featRes.businesses, ...nearRes.businesses, ...topRes.businesses]
          .filter((row, index, all) => all.findIndex((item) => item.id === row.id) === index)
          .slice(0, 6);
        const details = await Promise.all(
          source.map((row) => fetchBeautyBusiness(row.id, { country: country || undefined }).catch(() => null)),
        );
        if (cancelled) return;
        const nextServices: Array<BeautyService & { businessName: string }> = [];
        const nextPros: Array<BeautyProfessional & { businessName: string }> = [];
        for (const detail of details) {
          if (!detail) continue;
          for (const service of detail.services ?? []) {
            if (service.status && service.status !== "active" && service.status !== "published") continue;
            nextServices.push({ ...service, businessName: detail.name });
          }
          for (const pro of detail.professionals ?? []) {
            if (pro.isActive === false) continue;
            nextPros.push({ ...pro, businessName: detail.name });
          }
        }
        setServices(nextServices.slice(0, 8));
        setProfessionals(nextPros.slice(0, 8));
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
      ? t("beauty.authRequired")
      : error === "restricted"
        ? t("beauty.accessRestricted")
        : error
          ? t("beauty.loadError")
          : null;

  const searchHref = q.trim()
    ? `/beauty/discover?q=${encodeURIComponent(q.trim())}${country ? `&country=${encodeURIComponent(country)}` : ""}`
    : `/beauty/discover${country ? `?country=${encodeURIComponent(country)}` : ""}`;

  return (
    <div className="space-y-6" data-testid="beauty-home">
      <BeautyNotice>{t("beauty.privacyNotice")}</BeautyNotice>

      <div className="space-y-3">
        <form
          className="flex flex-col gap-2 sm:flex-row"
          onSubmit={(e) => {
            e.preventDefault();
            window.location.assign(searchHref);
          }}
        >
          <label className="flex min-w-0 flex-1 items-center gap-2 rounded-xl border border-[hsl(350,20%,88%)] bg-white px-3 py-3 shadow-sm">
            <Search className="h-4 w-4 shrink-0 text-[hsl(350,40%,42%)]" />
            <input
              value={q}
              onChange={(e) => setQ(e.target.value)}
              placeholder={t("beauty.searchServicesSalonsPros", {
                defaultValue: "Search services, salons, and professionals",
              })}
              className="min-w-0 flex-1 bg-transparent text-sm outline-none"
              data-testid="beauty-home-search"
            />
          </label>
          <button
            type="submit"
            className="inline-flex items-center justify-center rounded-xl bg-[hsl(350,45%,38%)] px-5 py-3 text-sm font-bold text-white"
          >
            {t("beauty.searchAction", { defaultValue: "Search" })}
          </button>
        </form>

        <div className="flex flex-wrap items-center gap-2">
          <label className="flex min-w-0 flex-1 items-center gap-2 rounded-xl border border-[hsl(350,20%,88%)] bg-white px-3 py-2.5 text-sm shadow-sm">
            <MapPin className="h-4 w-4 shrink-0 text-[hsl(350,40%,42%)]" />
            <select
              className="min-w-0 flex-1 bg-transparent text-sm font-medium outline-none"
              value={country}
              onChange={(e) => setCountry(e.target.value)}
              aria-label={t("beauty.chooseLocation")}
            >
              <option value="">{t("beauty.chooseLocation")}</option>
              {SUPPORTED_COUNTRIES.map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
            </select>
          </label>
          <Link
            href={`/beauty/map${country ? `?country=${encodeURIComponent(country)}` : ""}`}
            className="rounded-xl border border-[hsl(350,20%,88%)] bg-white px-3 py-2.5 text-xs font-bold text-[hsl(350,40%,35%)] shadow-sm"
          >
            {t("beauty.viewMap")}
          </Link>
        </div>
      </div>

      <section className="space-y-3">
        <div className="flex items-end justify-between gap-2">
          <h2 className="text-base font-extrabold tracking-tight text-[hsl(350,20%,14%)]">
            {t("beauty.categoriesTitle", { defaultValue: "Beauty Categories" })}
          </h2>
          <Link
            href="/beauty/categories"
            className="text-xs font-semibold text-[hsl(350,45%,40%)]"
          >
            {t("beauty.seeAllCount", {
              defaultValue: "See all ({{count}})",
              count: BEAUTY_PRIMARY_CATEGORIES.length,
            })}
          </Link>
        </div>
        <div className="grid grid-cols-2 gap-3 md:grid-cols-3 lg:grid-cols-4" data-testid="beauty-home-categories">
          {BEAUTY_PRIMARY_CATEGORIES.map((tile) => (
            <BeautyCategoryCard
              key={tile.slug}
              href={tile.href}
              labelKey={tile.labelKey}
              fallback={tile.slug}
              photo={tile.photo}
              icon={tile.icon}
            />
          ))}
        </div>
        <Link
          href="/beauty/categories"
          className="flex w-full items-center justify-center gap-2 rounded-full border-2 border-[hsl(350,45%,38%)] bg-white px-4 py-3 text-sm font-bold text-[hsl(350,45%,32%)]"
          data-testid="beauty-view-all-categories"
        >
          {t("beauty.viewAllCategories", { defaultValue: "View All Categories" })}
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
          <BeautyCardSkeleton />
          <BeautyCardSkeleton />
        </div>
      ) : (
        <>
          <Section title={t("beauty.popularServices", { defaultValue: "Popular services" })} href="/beauty/discover">
            {services.length === 0 ? (
              <BeautyEmpty
                title={t("beauty.emptyServicesTitle", { defaultValue: "No services yet" })}
                body={t("beauty.emptyNearbyBody")}
              />
            ) : (
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-4" data-testid="beauty-home-services">
                {services.map((service) => (
                  <Link
                    key={service.id}
                    href={`/beauty/service/${service.id}`}
                    className="flex gap-3 rounded-2xl border border-[hsl(350,20%,90%)] bg-white p-3"
                  >
                    {service.imageUrl ? (
                      <img src={service.imageUrl} alt="" className="h-16 w-16 shrink-0 rounded-xl object-cover" />
                    ) : (
                      <span className="h-16 w-16 shrink-0 rounded-xl bg-[hsl(350,30%,94%)]" />
                    )}
                    <span className="min-w-0">
                      <span className="block truncate text-sm font-semibold text-[hsl(350,18%,16%)]">{service.name}</span>
                      <span className="mt-0.5 block truncate text-xs text-[hsl(350,10%,42%)]">{service.businessName}</span>
                      <span className="mt-1 block text-xs font-semibold text-[hsl(350,45%,36%)]">
                        {formatBeautyPrice(service.price, service.currency)}
                      </span>
                    </span>
                  </Link>
                ))}
              </div>
            )}
          </Section>

          <Section title={t("beauty.professionals", { defaultValue: "Professionals" })} href="/beauty/discover">
            {professionals.length === 0 ? (
              <BeautyEmpty
                title={t("beauty.emptyProfessionals", { defaultValue: "No professionals yet" })}
                body={t("beauty.emptyNearbyBody")}
              />
            ) : (
              <div className="grid grid-cols-2 gap-3 md:grid-cols-3 lg:grid-cols-4" data-testid="beauty-home-professionals">
                {professionals.map((pro) => (
                  <Link
                    key={pro.id}
                    href={`/beauty/pro/${pro.id}`}
                    className="rounded-2xl border border-[hsl(350,20%,90%)] bg-white p-3"
                  >
                    {pro.photoUrl ? (
                      <img src={pro.photoUrl} alt="" className="mb-2 h-24 w-full rounded-xl object-cover" />
                    ) : (
                      <span className="mb-2 block h-24 rounded-xl bg-[hsl(350,30%,94%)]" />
                    )}
                    <span className="block truncate text-sm font-semibold text-[hsl(350,18%,16%)]">{pro.fullName}</span>
                    <span className="mt-0.5 block truncate text-xs text-[hsl(350,10%,42%)]">{pro.businessName}</span>
                  </Link>
                ))}
              </div>
            )}
          </Section>

          <Section title={t("beauty.availableSalons", { defaultValue: "Available salons" })} href="/beauty/discover">
            {nearby.length === 0 ? (
              <BeautyEmpty title={t("beauty.emptyNearbyTitle")} body={t("beauty.emptyNearbyBody")} />
            ) : (
              <div className="grid grid-cols-1 gap-3 md:grid-cols-2 xl:grid-cols-3" data-testid="beauty-home-salons">
                {nearby.map((b) => (
                  <BeautyCard key={b.id} business={b} />
                ))}
              </div>
            )}
          </Section>

          <Section title={t("beauty.nearYou")} href="/beauty/discover">
            {nearby.length === 0 ? (
              <BeautyEmpty title={t("beauty.emptyNearbyTitle")} body={t("beauty.emptyNearbyBody")} />
            ) : (
              <div className="grid grid-cols-1 gap-3 md:grid-cols-2 xl:grid-cols-3">
                {nearby.map((b) => (
                  <BeautyCard key={b.id} business={b} />
                ))}
              </div>
            )}
          </Section>

          {featured.length > 0 && (
            <Section title={t("beauty.featured")} href="/beauty/discover?featured=1">
              <div className="space-y-3">
                {featured.map((b) => (
                  <BeautyCard key={b.id} business={b} />
                ))}
              </div>
            </Section>
          )}

          {topRated.length > 0 && (
            <Section title={t("beauty.topRated")} href="/beauty/discover?minRating=4">
              <div className="space-y-3">
                {topRated.map((b) => (
                  <BeautyCard key={b.id} business={b} />
                ))}
              </div>
            </Section>
          )}

          {/* Promotions: only show when featured list doubles as promo inventory from API */}
          {featured.some((b) => b.featured) && (
            <Section title={t("beauty.promotions")}>
              <div className="space-y-3">
                {featured.filter((b) => b.featured).map((b) => (
                  <BeautyCard key={`promo-${b.id}`} business={b} />
                ))}
              </div>
            </Section>
          )}

          {recent.length > 0 && (
            <Section title={t("beauty.recentlyViewed")}>
              <div className="space-y-3">
                {recent.map((b) => (
                  <BeautyCard key={b.id} business={b} compact />
                ))}
              </div>
            </Section>
          )}

          {favorites.length > 0 && (
            <Section title={t("beauty.favorites")} href="/beauty/favorites">
              <div className="space-y-3">
                {favorites.map((b) => (
                  <BeautyCard key={b.id} business={b} compact />
                ))}
              </div>
            </Section>
          )}
        </>
      )}

      <div className="rounded-2xl border border-[hsl(350,25%,88%)] bg-gradient-to-br from-[hsl(350,40%,97%)] to-white p-5 text-center">
        <p className="text-sm font-semibold text-[hsl(350,25%,28%)]">
          {t("beauty.registerBusiness")}
        </p>
        <Link
          href="/beauty/onboarding"
          className="mt-3 inline-flex rounded-xl bg-[hsl(350,45%,38%)] px-4 py-2.5 text-sm font-bold text-white"
        >
          {t("beauty.onboardingTitle")}
        </Link>
      </div>
    </div>
  );
}

export default function SedureBeauty() {
  return (
    <BeautyPageGate>
      <BeautyShell>
        <HubBody />
      </BeautyShell>
    </BeautyPageGate>
  );
}
