import { useEffect, useMemo, useState, type ReactNode } from "react";
import { Link } from "wouter";
import { useTranslation } from "react-i18next";
import { Laptop, MapPin, Search, Wrench } from "lucide-react";
import { useShoppingLocation } from "@/contexts/shopping-location";
import { useAuth } from "@/contexts/auth";
import { ServicesPageGate } from "@/components/services/ServicesPageGate";
import { ServicesEmpty, ServicesNotice, ServicesShell } from "@/components/services/ServicesShell";
import { ServicesCard, ServicesCardSkeleton } from "@/components/services/ServicesCard";
import { ServicesCategoryCard } from "@/components/services/ServicesCategoryCard";
import {
  fetchServicesBusinesses,
  fetchServicesFavorites,addServicesFavorite,removeServicesFavorite,
  fetchServicesRecentlyViewed,
  type ServicesBusiness,
} from "@/lib/servicesApi";
import {
  SERVICES_DIGITAL_CATEGORIES,
  SERVICES_HOME_CATEGORIES,
  SERVICES_HOME_DIGITAL_CATEGORIES,
  SERVICES_LOCAL_CATEGORIES,
  SERVICES_PRIMARY_CATEGORIES,
} from "@/lib/servicesCategoriesCatalog";
import { SUPPORTED_COUNTRIES } from "@/lib/countries";

type Mode = "local" | "digital";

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

function ModeChip({
  active,
  onClick,
  icon,
  title,
  subtitle,
  testId,
}: {
  active: boolean;
  onClick: () => void;
  icon: ReactNode;
  title: string;
  subtitle: string;
  testId: string;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      data-testid={testId}
      className={`flex min-w-0 flex-1 items-start gap-2 rounded-xl px-2.5 py-2 text-left transition ${
        active
          ? "bg-[hsl(152,45%,38%)] text-white shadow-md"
          : "border border-[hsl(152,20%,88%)] bg-white text-[hsl(152,25%,18%)]"
      }`}
    >
      <span
        className={`mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-lg ${
          active ? "bg-white/20" : "bg-[hsl(152,40%,94%)] text-[hsl(152,45%,32%)]"
        }`}
      >
        {icon}
      </span>
      <span className="min-w-0">
        <span className="block text-[12px] font-extrabold leading-tight">{title}</span>
        <span className={`mt-0.5 block text-[10px] leading-snug ${active ? "text-white/85" : "text-muted-foreground"}`}>
          {subtitle}
        </span>
      </span>
    </button>
  );
}

function HubBody() {
  const { t } = useTranslation();
  const { user } = useAuth();
  const { country: shoppingCountry, setGuestCountry } = useShoppingLocation();
  const country = user?.country?.trim() || shoppingCountry?.trim() || "";
  const [mode, setMode] = useState<Mode>("local");
  const [q, setQ] = useState("");
  const [lat, setLat] = useState<number | null>(null);
  const [lng, setLng] = useState<number | null>(null);
  const [geoDenied, setGeoDenied] = useState(false);
  const [nearby, setNearby] = useState<ServicesBusiness[]>([]);
  const [featured, setFeatured] = useState<ServicesBusiness[]>([]);
  const [digitalListings, setDigitalListings] = useState<
    Array<{ id: number; title: string; category?: string; coverImage?: string; sellerName?:string; avgRating?:number; reviewCount?:number; deliveryDays?:number; startingPriceCents?:number; startingCurrency?:string; country?: string }>
  >([]);
  const [recent, setRecent] = useState<ServicesBusiness[]>([]);
  const [favorites, setFavorites] = useState<ServicesBusiness[]>([]);
  function favoriteProps(b:ServicesBusiness){
    const favorite=favorites.some(row=>row.id===b.id);
    return {favorite,onFavorite: user&&user.id!==b.ownerId?async()=>{
      try{
        await (favorite?removeServicesFavorite:addServicesFavorite)(b.id);
        setFavorites(prev=>[...prev.filter(row=>row.id!==b.id),...favorite?[]:[b]]);
      }catch{window.alert(t("services.loadError"))}
    }:undefined};
  }
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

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
    requestLocation();
  }, []);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setError(null);

    async function load() {
      try {
        if (mode === "digital") {
          const qs = q.trim() ? `?q=${encodeURIComponent(q.trim())}&limit=12` : "?limit=12";
          const res = await fetch(`/api/services/digital/listings${qs}`);
          const data = await res.json().catch(() => ({}));
          if (cancelled) return;
          if(!res.ok)throw Error(String(res.status));
          setDigitalListings(Array.isArray(data.listings) ? data.listings : []);
          setNearby([]);
          setFeatured([]);
        } else {
          if (!country) {
            setNearby([]);
            setFeatured([]);
            setLoading(false);
            return;
          }
          const base = {
            country: country || undefined,
            lat: lat ?? undefined,
            lng: lng ?? undefined,
            nearby: lat != null && lng != null,
            radiusKm: lat != null && lng != null ? 40 : undefined,
            limit: 8,
            domain: "local" as const,
          };
          const [nearRes, featRes, recentRows, favRows] = await Promise.all([
            fetchServicesBusinesses({
              ...base,
              sortBy: lat != null ? "distance" : "rating",
              ...(q.trim() ? { q: q.trim() } : {}),
            }),
            fetchServicesBusinesses({ ...base, featured: true, sortBy: "rating" }),
            user ? fetchServicesRecentlyViewed().catch(() => []) : Promise.resolve([]),
            user ? fetchServicesFavorites().catch(() => []) : Promise.resolve([]),
          ]);
          if (cancelled) return;
          setNearby(nearRes.businesses);
          setFeatured(featRes.businesses);
          setRecent(recentRows);
          setFavorites(favRows);
          setDigitalListings([]);
        }
        setError(null);
      } catch (err: unknown) {
        if (cancelled) return;
        const raw = String((err as Error)?.message || "");
        if (/401|unauthorized/i.test(raw)) setError("auth");
        else if (/403|restricted|preview|country/i.test(raw)) setError("restricted");
        else setError("load");
      } finally {
        if (!cancelled) setLoading(false);
      }
    }

    void load();
    return () => {
      cancelled = true;
    };
  }, [mode, country, lat, lng, user, q]);

  const friendlyError =
    error === "auth"
      ? t("services.authRequired")
      : error === "restricted"
        ? t("services.accessRestricted")
        : error
          ? t("services.loadError")
          : null;

  const searchHref = useMemo(() => {
    if (mode === "digital") {
      const qs = q.trim() ? `?q=${encodeURIComponent(q.trim())}` : "";
      return `/services/digital${qs}`;
    }
    const params = new URLSearchParams();
    params.set("domain", "local");
    if (q.trim()) params.set("q", q.trim());
    if (country) params.set("country", country);
    return `/services/discover?${params.toString()}`;
  }, [mode, q, country]);

  const categoryTiles = mode === "digital" ? SERVICES_HOME_DIGITAL_CATEGORIES : SERVICES_HOME_CATEGORIES;

  return (
    <div className="space-y-4">
      <ServicesNotice>{t("services.privacyNotice")}</ServicesNotice>
      <p className="text-[11px] leading-relaxed text-muted-foreground">
        {t("services.illustrativePhotosNotice", {
          defaultValue:
            "Category photographs are illustrative and do not depict registered providers.",
        })}
      </p>

      {/* Dual mode — above the fold, before hero */}
      <div className="flex gap-2" data-testid="services-mode-toggle">
        <ModeChip
          active={mode === "local"}
          onClick={() => setMode("local")}
          icon={<Wrench className="h-3.5 w-3.5" aria-hidden />}
          title={t("services.localServices", { defaultValue: "Local services" })}
          subtitle={t("services.localModeHint", {
            defaultValue: "Find a pro nearby and request a quote.",
          })}
          testId="services-mode-local"
        />
        <ModeChip
          active={mode === "digital"}
          onClick={() => setMode("digital")}
          icon={<Laptop className="h-3.5 w-3.5" aria-hidden />}
          title={t("services.digitalServices", { defaultValue: "Digital services" })}
          subtitle={t("services.digitalModeHint", {
            defaultValue: "Fixed-price offers. Order online, get files.",
          })}
          testId="services-mode-digital"
        />
      </div>

      <div className="space-y-2">
        {mode === "local" && (
          <div className="flex flex-wrap items-center gap-2">
            <label className="flex min-w-0 flex-1 items-center gap-2 rounded-xl border border-[hsl(152,20%,88%)] bg-white px-3 py-2 text-sm shadow-sm">
              <MapPin className="h-4 w-4 shrink-0 text-[hsl(152,40%,42%)]" />
              <select
                className="min-w-0 flex-1 bg-transparent text-sm font-medium outline-none"
                value={country}
                disabled={Boolean(user?.country)}
                onChange={(e) => {
                  if (e.target.value) setGuestCountry(e.target.value);
                }}
                aria-label={t("services.chooseLocation")}
              >
                <option disabled value="">
                  {t("services.chooseLocation")}
                </option>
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
              className="rounded-xl border border-[hsl(152,20%,88%)] bg-white px-2.5 py-2 text-[11px] font-bold text-[hsl(152,40%,35%)] shadow-sm"
            >
              {t("services.useMyLocation", { defaultValue: "Use my location" })}
            </button>
            <Link
              href={`/services/map${country ? `?country=${encodeURIComponent(country)}` : ""}`}
              className="rounded-xl border border-[hsl(152,20%,88%)] bg-white px-2.5 py-2 text-[11px] font-bold text-[hsl(152,40%,35%)] shadow-sm"
            >
              {t("services.viewMap")}
            </Link>
          </div>
        )}
        {mode === "local" && geoDenied && (
          <p className="text-[11px] text-muted-foreground">
            {t("services.locationPermissionHint", {
              defaultValue: "Location is optional. Choose a country above or enable location to find local pros nearby.",
            })}
          </p>
        )}
        {mode === "digital" && (
          <p className="text-[11px] text-muted-foreground">
            {t("services.digitalWorldwideHint", {
              defaultValue: "Digital offers are available worldwide — no address or GPS required.",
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
          <label className="flex min-w-0 flex-1 items-center gap-2 rounded-xl border border-[hsl(152,20%,88%)] bg-white px-3 py-2 shadow-sm">
            <Search className="h-4 w-4 shrink-0 text-muted-foreground" />
            <input
              value={q}
              onChange={(e) => setQ(e.target.value)}
              placeholder={
                mode === "digital"
                  ? t("services.searchDigital", { defaultValue: "Search logo, video, writing…" })
                  : t("services.searchPlaceholder")
              }
              className="min-w-0 flex-1 bg-transparent text-sm outline-none"
            />
          </label>
          <Link
            href={searchHref}
            className="inline-flex items-center rounded-xl bg-[hsl(152,45%,38%)] px-3.5 py-2 text-sm font-bold text-white"
          >
            {t("services.discoverTitle", { defaultValue: "Discover" })}
          </Link>
        </form>
      </div>

      <div className="flex flex-wrap gap-2" data-testid="services-hub-add-service">
        <Link
          href={
            mode === "digital"
              ? "/services/digital/sell"
              : user
                ? "/services/center"
                : "/services/onboarding"
          }
          className="inline-flex items-center rounded-xl bg-[hsl(152,45%,38%)] px-3 py-2 text-xs font-extrabold text-white shadow-sm"
        >
          {t("services.addService", { defaultValue: "Add service" })}
        </Link>
        <Link
          href="/services/onboarding"
          className="inline-flex items-center rounded-xl border border-[hsl(152,20%,88%)] bg-white px-3 py-2 text-xs font-bold text-[hsl(152,40%,32%)]"
        >
          {t("services.registerBusiness", { defaultValue: "Register as a pro" })}
        </Link>
      </div>

      <Section
        title={
          mode === "digital"
            ? t("services.popularDigitalServices", { defaultValue: "Popular Digital Services" })
            : t("services.popularLocalServices", { defaultValue: "Popular Local Services" })
        }
        href={mode === "digital" ? "/services/digital" : "/services/categories?domain=local"}
        seeAllLabel={t("services.seeAllCount", {
          defaultValue: "See all ({{count}})",
          count: mode === "digital" ? SERVICES_DIGITAL_CATEGORIES.length : SERVICES_LOCAL_CATEGORIES.length,
        })}
      >
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 sm:gap-3 lg:grid-cols-5">
          {categoryTiles.map((tile) => (
            <ServicesCategoryCard
              key={tile.slug}
              href={
                mode === "digital"
                  ? `/services/digital?q=${encodeURIComponent(tile.slug.replace(/-/g, " "))}`
                  : tile.href
              }
              labelKey={tile.labelKey}
              fallback={tile.slug}
              photo={tile.photo}
              icon={tile.icon}
              color={tile.color}
            />
          ))}
        </div>
      </Section>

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
      ) : mode === "digital" ? (
        <Section title={t("services.digitalMarketplace", { defaultValue: "Freelance marketplace" })} href="/services/digital">
          {digitalListings.length === 0 ? (
            <ServicesEmpty
              title={t("services.noDigitalListings", { defaultValue: "No digital services published yet." })}
              body={t("services.digitalEmptyHint", {
                defaultValue: "Pros can publish fixed-price offers from Services Center or Create gig.",
              })}
            />
          ) : (
            <ul className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
              {digitalListings.map((item) => (
                <li key={item.id}>
                  <Link
                    href={`/services/digital/${item.id}`}
                    className="flex h-full flex-col gap-2 rounded-2xl border bg-white p-3 shadow-sm"
                    data-testid={`digital-listing-${item.id}`}
                  >
                    {item.coverImage ? (
                      <img src={item.coverImage} alt="" loading="lazy" className="aspect-video w-full rounded-xl object-cover" />
                    ) : (
                      <span className="flex h-14 w-14 shrink-0 items-center justify-center rounded-lg bg-[hsl(152,30%,94%)]">
                        <Laptop className="h-5 w-5 text-[hsl(152,40%,40%)]" />
                      </span>
                    )}
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-sm font-bold">{item.title}</span>
                      <span className="text-[11px] text-muted-foreground">
                        {item.category || "Digital"}
                         · {item.sellerName} {item.reviewCount? "★ "+item.avgRating+" ("+item.reviewCount+")":""}
                        {item.deliveryDays? " · "+item.deliveryDays+" "+t("services.days",{defaultValue:"days"}):null}
                      </span>
                    </span>
                    {item.startingPriceCents!=null&&<strong className="text-green-800">{new Intl.NumberFormat(undefined,{style:"currency",currency:/^[a-z]{3}$/i.test(item.startingCurrency||"")?item.startingCurrency:"USD"}).format(item.startingPriceCents/100)}</strong>}
                  </Link>
                </li>
              ))}
            </ul>
          )}
          <Link
            href="/services/digital/sell"
            className="mt-2 inline-flex text-xs font-bold text-[hsl(152,45%,36%)]"
          >
            {t("services.createGig", { defaultValue: "Create gig" })} →
          </Link>
        </Section>
      ) : (
        <>
          <Section title={t("services.nearYou")} href="/services/discover?domain=local">
            {nearby.length === 0 ? (
              <ServicesEmpty title={t("services.emptyNearbyTitle")} body={t("services.emptyNearbyBody")} />
            ) : (
              <div className="space-y-3">
                {nearby.map((b) => (
                  <ServicesCard key={b.id} business={b} {...favoriteProps(b)} />
                ))}
              </div>
            )}
          </Section>

          {featured.length > 0 && (
            <Section title={t("services.featured")} href="/services/discover?featured=1&domain=local">
              <div className="space-y-3">
                {featured.map((b) => (
                  <ServicesCard key={b.id} business={b} {...favoriteProps(b)} />
                ))}
              </div>
            </Section>
          )}

          {recent.length > 0 && (
            <Section title={t("services.recentlyViewed")}>
              <div className="space-y-3">
                {recent.map((b) => (
                  <ServicesCard key={b.id} business={b} {...favoriteProps(b)} compact />
                ))}
              </div>
            </Section>
          )}

          {favorites.length > 0 && (
            <Section title={t("services.favorites")} href="/services/favorites">
              <div className="space-y-3">
                {favorites.map((b) => (
                  <ServicesCard key={b.id} business={b} {...favoriteProps(b)} compact />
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

      <p className="sr-only">{SERVICES_PRIMARY_CATEGORIES.length} categories available</p>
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
