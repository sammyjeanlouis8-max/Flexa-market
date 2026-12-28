import { useEffect, useMemo, useState } from "react";
import { Link, useSearch } from "wouter";
import { useTranslation } from "react-i18next";
import { Filter, MapPin, Search } from "lucide-react";
import { useAuth } from "@/contexts/auth";
import { ServicesPageGate } from "@/components/services/ServicesPageGate";
import { ServicesEmpty, ServicesShell } from "@/components/services/ServicesShell";
import { ServicesCard, ServicesCardSkeleton } from "@/components/services/ServicesCard";
import { fetchServicesBusinesses, type ServicesBusiness } from "@/lib/servicesApi";
import { SUPPORTED_COUNTRIES } from "@/lib/countries";
import { cn } from "@/lib/utils";

export default function ServicesDiscover({
  embedded,
  initialType = "all",
  initialCategorySlug,
  title,
  subtitle,
}: {
  embedded?: boolean;
  initialType?: string;
  initialCategorySlug?: string;
  title?: string;
  subtitle?: string;
} = {}) {
  const body = (
    <DiscoverBody initialType={initialType} initialCategorySlug={initialCategorySlug} />
  );
  if (embedded) return body;
  return (
    <ServicesPageGate>
      <ServicesShell title={title} subtitle={subtitle}>
        {body}
      </ServicesShell>
    </ServicesPageGate>
  );
}

/** Route entry for `/services/discover` (no custom props from wouter). */
export function ServicesDiscoverPage() {
  return <ServicesDiscover />;
}

function DiscoverBody({
  initialType = "all",
  initialCategorySlug,
}: {
  initialType?: string;
  initialCategorySlug?: string;
}) {
  const { t } = useTranslation();
  const { user } = useAuth();
  const search = useSearch();
  const qs = useMemo(
    () => new URLSearchParams(search.startsWith("?") ? search.slice(1) : search),
    [search],
  );

  const [q, setQ] = useState(qs.get("q") || "");
  const [debouncedQ, setDebouncedQ] = useState(q);
  const [country, setCountry] = useState(qs.get("country") || user?.country || "Haiti");
  const [businessType, setBusinessType] = useState(initialType);
  const [categorySlug] = useState(initialCategorySlug || qs.get("categorySlug") || "");
  const domainParam = qs.get("domain");
  const domain =
    domainParam === "local" || domainParam === "digital" ? domainParam : undefined;
  const [openNow, setOpenNow] = useState(false);
  const [homeService, setHomeService] = useState(false);
  const [delivery, setDelivery] = useState<"all" | "remote" | "on_site">(
    domainParam === "digital" ? "remote" : domainParam === "local" ? "on_site" : "all",
  );
  const [commune, setCommune] = useState(qs.get("commune") || "");
  const [minRating, setMinRating] = useState(qs.get("minRating") ? Number(qs.get("minRating")) : 0);
  const [maxPrice, setMaxPrice] = useState("");
  const [radiusKm, setRadiusKm] = useState(40);
  const [sortBy, setSortBy] = useState<"rating" | "distance" | "name" | "price">("distance");
  const [view, setView] = useState<"list" | "map">(
    qs.get("view") === "map" ? "map" : "list",
  );
  const [lat, setLat] = useState<number | null>(null);
  const [lng, setLng] = useState<number | null>(null);
  const [rows, setRows] = useState<ServicesBusiness[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [showFilters, setShowFilters] = useState(false);
  const featuredOnly = qs.get("featured") === "1";

  useEffect(() => {
    const id = window.setTimeout(() => setDebouncedQ(q.trim()), 250);
    return () => window.clearTimeout(id);
  }, [q]);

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
    const effectiveSort =
      lat != null && lng != null && sortBy === "distance"
        ? "distance"
        : sortBy === "distance"
          ? "rating"
          : sortBy;
    const maxPriceMinor = maxPrice.trim()
      ? Math.round(Number(maxPrice) * 100)
      : undefined;
    const effectiveDomain =
      delivery === "remote" ? "digital" : delivery === "on_site" ? "local" : domain;
    const isRemoteBrowse = effectiveDomain === "digital";
    fetchServicesBusinesses({
      q: debouncedQ || undefined,
      country: country || undefined,
      commune: !isRemoteBrowse && commune.trim() ? commune.trim() : undefined,
      businessType: categorySlug
        ? undefined
        : businessType === "all"
          ? undefined
          : businessType,
      categorySlug: categorySlug || undefined,
      domain: effectiveDomain,
      openNow: openNow || undefined,
      homeService: homeService || undefined,
      featured: featuredOnly || undefined,
      minRating: minRating > 0 ? minRating : undefined,
      maxPriceMinor: maxPriceMinor != null && Number.isFinite(maxPriceMinor) ? maxPriceMinor : undefined,
      nearby: isRemoteBrowse ? false : (lat != null && lng != null),
      radiusKm: isRemoteBrowse ? undefined : (lat != null && lng != null ? radiusKm : undefined),
      lat: isRemoteBrowse ? undefined : (lat ?? undefined),
      lng: isRemoteBrowse ? undefined : (lng ?? undefined),
      sortBy: isRemoteBrowse ? (sortBy === "distance" ? "rating" : effectiveSort) : effectiveSort,
      limit: 48,
    })
      .then((res) => {
        if (!cancelled) {
          setRows(res.businesses);
          setError(null);
        }
      })
      .catch((err: Error & { code?: string; status?: number }) => {
        if (!cancelled) {
          setRows([]);
          const raw = String(err?.message || "");
          const code = String(err?.code || "");
          if (/401|unauthorized/i.test(raw) || err.status === 401) setError("auth");
          else if (
            err.status === 403
            || /COUNTRY_|CATEGORY_|restricted|preview|not available|regulatory|approval/i.test(`${code} ${raw}`)
          ) {
            setError("restricted");
          } else setError("load");
        }
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [
    debouncedQ,
    country,
    businessType,
    categorySlug,
    domain,
    openNow,
    homeService,
    delivery,
    commune,
    minRating,
    maxPrice,
    radiusKm,
    sortBy,
    lat,
    lng,
    featuredOnly,
  ]);

  const friendlyError =
    error === "auth"
      ? t("services.authRequired")
      : error === "restricted"
        ? t("services.accessRestricted")
        : error
          ? t("services.loadError")
          : null;

  const mapCenterLat = rows[0]?.latitude ?? lat ?? 18.5392;
  const mapCenterLng = rows[0]?.longitude ?? lng ?? -72.335;
  const bbox = `${mapCenterLng - 0.08},${mapCenterLat - 0.06},${mapCenterLng + 0.08},${mapCenterLat + 0.06}`;
  const osmSrc = `https://www.openstreetmap.org/export/embed.html?bbox=${encodeURIComponent(bbox)}&layer=mapnik&marker=${mapCenterLat}%2C${mapCenterLng}`;

  return (
    <div className="space-y-4">
      <div className="space-y-3">
        <label className="flex items-center gap-2 rounded-xl border border-[hsl(152,20%,88%)] bg-white px-3 py-2.5 shadow-sm">
          <Search className="h-4 w-4 text-muted-foreground" />
          <input
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder={t("services.searchPlaceholder")}
            className="min-w-0 flex-1 bg-transparent text-sm outline-none"
          />
        </label>

        <div className="flex flex-wrap gap-2">
          <label className="flex items-center gap-1.5 rounded-xl border border-[hsl(152,20%,88%)] bg-white px-2.5 py-2 text-xs shadow-sm">
            <MapPin className="h-3.5 w-3.5 text-[hsl(152,40%,42%)]" />
            <select
              value={country}
              onChange={(e) => setCountry(e.target.value)}
              className="bg-transparent outline-none"
            >
              <option value="">{t("services.country")}</option>
              {SUPPORTED_COUNTRIES.map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
            </select>
          </label>
          <select
            value={delivery}
            onChange={(e) => setDelivery(e.target.value as typeof delivery)}
            className="rounded-xl border border-[hsl(152,20%,88%)] bg-white px-2.5 py-2 text-xs font-semibold shadow-sm outline-none"
            data-testid="services-delivery-filter"
          >
            <option value="all">{t("services.deliveryAll", { defaultValue: "All delivery" })}</option>
            <option value="on_site">{t("services.onSite", { defaultValue: "On-site" })}</option>
            <option value="remote">{t("services.remote", { defaultValue: "Remote" })}</option>
          </select>
          <Link
            href="/services/center"
            className="inline-flex items-center rounded-xl bg-[hsl(152,45%,38%)] px-2.5 py-2 text-xs font-bold text-white shadow-sm"
            data-testid="services-add-service"
          >
            {t("services.addService", { defaultValue: "Add service" })}
          </Link>
          <button
            type="button"
            onClick={() => setShowFilters((v) => !v)}
            className={cn(
              "inline-flex items-center gap-1.5 rounded-xl border px-2.5 py-2 text-xs font-semibold shadow-sm",
              showFilters
                ? "border-[hsl(152,40%,70%)] bg-[hsl(152,40%,95%)] text-[hsl(152,40%,32%)]"
                : "border-[hsl(152,20%,88%)] bg-white",
            )}
          >
            <Filter className="h-3.5 w-3.5" />
            {t("services.filters")}
          </button>
          <div className="ml-auto flex overflow-hidden rounded-xl border border-[hsl(152,20%,88%)] bg-white text-xs font-semibold shadow-sm">
            <button
              type="button"
              className={cn("px-3 py-2", view === "list" && "bg-[hsl(152,40%,95%)] text-[hsl(152,40%,32%)]")}
              onClick={() => setView("list")}
            >
              {t("services.viewList")}
            </button>
            <button
              type="button"
              className={cn("px-3 py-2", view === "map" && "bg-[hsl(152,40%,95%)] text-[hsl(152,40%,32%)]")}
              onClick={() => setView("map")}
            >
              {t("services.viewMap")}
            </button>
          </div>
        </div>

        {showFilters && (
          <div className="grid gap-2 rounded-2xl border border-[hsl(152,20%,88%)] bg-white p-3 text-xs sm:grid-cols-2">
            <label className="flex items-center gap-2">
              <input type="checkbox" checked={openNow} onChange={(e) => setOpenNow(e.target.checked)} />
              {t("services.openNow")}
            </label>
            <label className="flex items-center gap-2">
              <input type="checkbox" checked={homeService} onChange={(e) => setHomeService(e.target.checked)} />
              {t("services.homeService")}
            </label>
            {delivery !== "remote" ? (
              <label className="flex flex-col gap-1">
                <span>{t("services.commune", { defaultValue: "Commune" })}</span>
                <input
                  value={commune}
                  onChange={(e) => setCommune(e.target.value)}
                  placeholder="Delmas…"
                  className="rounded-lg border border-[hsl(152,20%,88%)] px-2 py-1.5"
                  data-testid="services-commune-filter"
                />
              </label>
            ) : (
              <p className="rounded-lg bg-[hsl(152,35%,96%)] px-2 py-1.5 text-[hsl(152,30%,30%)] sm:col-span-2">
                {t("services.remoteCountryOnly", {
                  defaultValue: "Remote services use your Flexa country — no commune required.",
                })}
              </p>
            )}
            <label className="flex flex-col gap-1">
              <span>{t("services.minRating")}</span>
              <select
                value={minRating}
                onChange={(e) => setMinRating(Number(e.target.value))}
                className="rounded-lg border border-[hsl(152,20%,88%)] px-2 py-1.5"
              >
                <option value={0}>—</option>
                <option value={3}>3+</option>
                <option value={4}>4+</option>
                <option value={4.5}>4.5+</option>
              </select>
            </label>
            <label className="flex flex-col gap-1">
              <span>{t("services.maxPrice")}</span>
              <input
                type="number"
                min={0}
                value={maxPrice}
                onChange={(e) => setMaxPrice(e.target.value)}
                className="rounded-lg border border-[hsl(152,20%,88%)] px-2 py-1.5"
              />
            </label>
            <label className="flex flex-col gap-1">
              <span>{t("services.radius")} (km)</span>
              <input
                type="number"
                min={1}
                max={200}
                value={radiusKm}
                onChange={(e) => setRadiusKm(Number(e.target.value) || 40)}
                className="rounded-lg border border-[hsl(152,20%,88%)] px-2 py-1.5"
              />
            </label>
            <label className="flex flex-col gap-1">
              <span>Sort</span>
              <select
                value={sortBy}
                onChange={(e) => setSortBy(e.target.value as typeof sortBy)}
                className="rounded-lg border border-[hsl(152,20%,88%)] px-2 py-1.5"
              >
                <option value="distance">{t("services.sortDistance")}</option>
                <option value="rating">{t("services.sortRating")}</option>
                <option value="name">{t("services.sortName")}</option>
                <option value="price">{t("services.sortPrice")}</option>
              </select>
            </label>
            {initialType === "all" && (
              <label className="flex flex-col gap-1 sm:col-span-2">
                <span>{t("services.businessType", { defaultValue: "Category" })}</span>
                <select
                  value={businessType}
                  onChange={(e) => setBusinessType(e.target.value)}
                  className="rounded-lg border border-[hsl(152,20%,88%)] px-2 py-1.5"
                >
                  <option value="all">All</option>
                  <option value="independent">{t("services.catIndependent", { defaultValue: "Independent" })}</option>
                  <option value="company">{t("services.catCompany", { defaultValue: "Company" })}</option>
                  <option value="franchise">{t("services.catFranchise", { defaultValue: "Franchise" })}</option>
                  <option value="mobile">{t("services.catMobile", { defaultValue: "Mobile" })}</option>
                </select>
              </label>
            )}
          </div>
        )}
      </div>

      {friendlyError && error === "load" && (
        <div className="rounded-2xl border border-destructive/15 bg-white p-4 text-sm font-semibold text-[hsl(0,55%,40%)]">
          {friendlyError}
          <button
            type="button"
            className="mt-3 block rounded-full bg-[hsl(152,45%,40%)] px-4 py-2 text-xs font-bold text-white"
            onClick={() => {
              setError(null);
              setLoading(true);
              setRadiusKm((r) => r);
            }}
          >
            {t("common.retry", { defaultValue: "Retry" })}
          </button>
        </div>
      )}

      {view === "map" && (
        <div className="space-y-2">
          <div className="overflow-hidden rounded-2xl border border-[hsl(152,20%,88%)] bg-white shadow-sm">
            <iframe
              title={t("services.mapTitle")}
              src={osmSrc}
              className="h-[280px] w-full border-0 sm:h-[360px]"
              loading="lazy"
              referrerPolicy="no-referrer-when-downgrade"
            />
          </div>
          <Link
            href="/services/map"
            className="inline-flex text-xs font-bold text-[hsl(152,45%,35%)]"
          >
            {t("services.openFullMap", { defaultValue: "Open full map" })}
          </Link>
        </div>
      )}

      {loading ? (
        <div className="space-y-3">
          <ServicesCardSkeleton />
          <ServicesCardSkeleton />
          <ServicesCardSkeleton />
        </div>
      ) : error === "load" ? null : rows.length === 0 || error === "restricted" || error === "auth" ? (
        <ServicesEmpty
          title={
            error === "restricted" || error === "auth"
              ? friendlyError!
              : t("services.emptyNearbyTitle", { defaultValue: "No service providers available near you yet." })
          }
          body={t("services.emptyBody")}
          action={
            <div className="flex flex-wrap justify-center gap-2">
              <button
                type="button"
                className="rounded-full border border-[hsl(152,30%,75%)] px-4 py-2 text-sm font-bold text-[hsl(152,45%,40%)]"
                onClick={() => setShowFilters(true)}
              >
                {t("services.changeLocation", { defaultValue: "Change location" })}
              </button>
              <button
                type="button"
                className="rounded-full border border-[hsl(152,30%,75%)] px-4 py-2 text-sm font-bold text-[hsl(152,45%,40%)]"
                onClick={() => setRadiusKm((r) => Math.min(200, r + 20))}
              >
                {t("services.expandRadius", { defaultValue: "Expand search radius" })}
              </button>
              <button
                type="button"
                className="rounded-full border border-[hsl(152,30%,75%)] px-4 py-2 text-sm font-bold text-[hsl(152,45%,40%)]"
                onClick={() => {
                  if (!navigator.geolocation) return;
                  navigator.geolocation.getCurrentPosition(
                    (pos) => {
                      setLat(pos.coords.latitude);
                      setLng(pos.coords.longitude);
                    },
                    () => undefined,
                    { enableHighAccuracy: false, timeout: 8000 },
                  );
                }}
              >
                {t("services.useMyLocation", { defaultValue: "Use my current location" })}
              </button>
              <Link href="/services" className="rounded-full bg-[hsl(152,45%,40%)] px-4 py-2 text-sm font-bold text-white">
                {t("services.browseAvailable", { defaultValue: "Browse available businesses" })}
              </Link>
            </div>
          }
        />
      ) : (
        <div className="space-y-3">
          {rows.map((b) => (
            <ServicesCard key={b.id} business={b} />
          ))}
        </div>
      )}
    </div>
  );
}
