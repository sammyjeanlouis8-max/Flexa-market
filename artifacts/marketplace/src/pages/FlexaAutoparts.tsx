import { useEffect, useMemo, useState } from "react";
import { Link } from "wouter";
import { useTranslation } from "react-i18next";
import {
  BadgeCheck,
  Barcode,
  Camera,
  Car,
  MapPin,
  QrCode,
  Search,
  Star,
} from "lucide-react";
import { useAuth } from "@/contexts/auth";
import { AutopartsPageGate } from "@/components/autoparts/AutopartsPageGate";
import { AutopartsEmpty, AutopartsShell } from "@/components/autoparts/AutopartsShell";
import {
  distanceKmBetween,
  fetchAutopartsCategories,
  fetchAutopartsGarage,
  fetchAutopartsStores,
  fetchAutopartsVehicleMakes,
  fetchAutopartsVehicleModels,
  fetchAutopartsVehicleYears,
  type AutopartsCategory,
  type AutopartsGarageVehicle,
  type AutopartsStore,
} from "@/lib/autopartsApi";
import {
  AUTOPARTS_HERO_BANNER,
  AUTOPARTS_PRIMARY_CATEGORIES,
  AUTOPARTS_VEHICLE_PHOTO,
  autopartsCategoryImagePath,
} from "@/lib/autopartsCategoriesCatalog";

function localizedCategoryName(cat: AutopartsCategory, lang: string): string {
  const l = (lang || "en").slice(0, 2).toLowerCase();
  if (l === "fr" && cat.nameFr) return cat.nameFr;
  if (l === "ht" && cat.nameHt) return cat.nameHt;
  if (l === "es" && cat.nameEs) return cat.nameEs;
  return cat.nameEn || cat.nameFr || cat.slug;
}

function StoreCard({
  store,
}: {
  store: AutopartsStore & { distanceKm?: number | null };
}) {
  const { t } = useTranslation();
  const locationLabel = [store.streetAddress, store.city, store.region || store.country]
    .filter(Boolean)
    .join(", ");
  const hasRating = store.ratingCount > 0 && store.avgRating > 0;

  return (
    <article
      className="min-w-[240px] max-w-[280px] shrink-0 overflow-hidden rounded-2xl border border-[rgba(11,57,41,0.12)] bg-white shadow-[0_4px_16px_rgba(15,23,42,0.06)]"
      data-testid={`autoparts-store-${store.id}`}
    >
      <div className="relative h-28 bg-[#E8F3EC]">
        {store.coverUrl || store.logoUrl ? (
          <img
            src={(store.coverUrl || store.logoUrl) as string}
            alt=""
            className="h-full w-full object-cover"
          />
        ) : (
          <div className="flex h-full items-center justify-center text-3xl font-black text-[#287A55]/70">
            {store.name.slice(0, 1).toUpperCase()}
          </div>
        )}
      </div>
      <div className="space-y-1.5 p-3">
        <div className="flex items-center gap-1.5">
          <h3 className="truncate text-sm font-extrabold text-[#0F172A]">{store.name}</h3>
          {store.identityVerifiedBadge && (
            <BadgeCheck className="h-4 w-4 shrink-0 text-[#287A55]" aria-label="Verified" />
          )}
        </div>
        {hasRating ? (
          <p className="flex items-center gap-1 text-[12px] font-semibold text-[#0F172A]">
            <Star className="h-3.5 w-3.5 fill-[#FF7518] text-[#FF7518]" />
            {store.avgRating.toFixed(1)}
            <span className="font-normal text-muted-foreground">({store.ratingCount})</span>
          </p>
        ) : null}
        {store.distanceKm != null ? (
          <p className="text-[11px] font-semibold text-[#287A55]">{store.distanceKm} km</p>
        ) : null}
        {locationLabel && (
          <p className="flex items-center gap-1 text-[11px] text-muted-foreground">
            <MapPin className="h-3 w-3 shrink-0 text-[#287A55]" />
            <span className="truncate">{locationLabel}</span>
          </p>
        )}
        <Link
          href={`/autoparts/store/${store.id}`}
          className="mt-1 inline-flex text-xs font-bold text-[#287A55]"
        >
          {t("autoparts.viewStore", { defaultValue: "View Store" })} →
        </Link>
      </div>
    </article>
  );
}

function HubBody() {
  const { t, i18n } = useTranslation();
  const { user } = useAuth();
  const [q, setQ] = useState("");
  const [stores, setStores] = useState<Array<AutopartsStore & { distanceKm?: number | null }>>([]);
  const [apiCategories, setApiCategories] = useState<AutopartsCategory[]>([]);
  const [garage, setGarage] = useState<AutopartsGarageVehicle[]>([]);
  const [make, setMake] = useState("");
  const [model, setModel] = useState("");
  const [year, setYear] = useState("");
  const [makes, setMakes] = useState<string[]>([]);
  const [models, setModels] = useState<string[]>([]);
  const [years, setYears] = useState<string[]>([]);
  const [vehicleError, setVehicleError] = useState(false);
  const [coords, setCoords] = useState<{ latitude: number; longitude: number } | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!navigator.geolocation) return;
    navigator.geolocation.getCurrentPosition(
      (pos) => setCoords({ latitude: pos.coords.latitude, longitude: pos.coords.longitude }),
      () => undefined,
      { enableHighAccuracy: false, timeout: 8000 },
    );
  }, []);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    Promise.all([
      fetchAutopartsStores({
        country: user?.country || undefined,
        limit: 12,
      }).catch(() => ({ stores: [] as AutopartsStore[] })),
      fetchAutopartsCategories().catch(() => [] as AutopartsCategory[]),
      fetchAutopartsGarage().catch(() => [] as AutopartsGarageVehicle[]),
    ])
      .then(([storeRes, cats, vehicles]) => {
        if (cancelled) return;
        const approved = storeRes.stores.filter(
          (s) => s.status === "approved" || !s.status || s.status === "active",
        );
        const withDistance = approved
          .map((s) => ({
            ...s,
            distanceKm: coords
              ? distanceKmBetween(coords, { latitude: s.latitude, longitude: s.longitude })
              : null,
          }))
          .sort((a, b) => {
            if (a.distanceKm != null && b.distanceKm != null) return a.distanceKm - b.distanceKm;
            if (a.distanceKm != null) return -1;
            if (b.distanceKm != null) return 1;
            return 0;
          });
        setStores(withDistance);
        setApiCategories(cats);
        setGarage(vehicles);
        setError(null);
      })
      .catch((err: Error) => {
        if (cancelled) return;
        setStores([]);
        const raw = String(err?.message || "");
        if (/401|unauthorized/i.test(raw)) setError("auth");
        else if (/403|restricted|preview/i.test(raw)) setError("restricted");
        else setError("load");
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [user?.country, coords]);

  useEffect(() => {
    let cancelled = false;
    setVehicleError(false);
    Promise.all([fetchAutopartsVehicleMakes(), fetchAutopartsVehicleYears()])
      .then(([m, y]) => {
        if (cancelled) return;
        const garageMakes = garage.map((v) => v.make).filter(Boolean);
        setMakes([...new Set([...m.map((v) => v.name), ...garageMakes])].filter(Boolean).sort());
        setYears(y.map(String));
      })
      .catch(() => {
        if (!cancelled) setVehicleError(true);
      });
    return () => {
      cancelled = true;
    };
  }, [garage]);

  useEffect(() => {
    setModels([]);
    if (!make) return;
    let cancelled = false;
    fetchAutopartsVehicleModels(make)
      .then((m) => {
        if (cancelled) return;
        const fromGarage = garage.filter((v) => v.make === make).map((v) => v.model).filter(Boolean);
        setModels([...new Set([...m.map((v) => v.name), ...fromGarage])].filter(Boolean).sort());
      })
      .catch(() => {
        if (!cancelled) setVehicleError(true);
      });
    return () => {
      cancelled = true;
    };
  }, [make, garage]);

  const searchHref = q.trim()
    ? `/autoparts/categories?q=${encodeURIComponent(q.trim())}`
    : "/autoparts/categories";

  const vehicleHref = (() => {
    const params = new URLSearchParams();
    if (make) params.set("make", make);
    if (model) params.set("model", model);
    if (year) params.set("year", year);
    const qs = params.toString();
    return qs ? `/autoparts/categories?${qs}` : "/autoparts/garage";
  })();

  const preferred = useMemo(
    () => [
      "braking",
      "suspension",
      "batteries",
      "lubricants",
      "tires",
      "filters",
      "lighting",
      "electrical",
      "engine",
      "accessories",
    ],
    [],
  );

  const categoryTiles =
    apiCategories.length > 0
      ? (() => {
          const bySlug = new Map(apiCategories.map((c) => [c.slug, c]));
          const ordered = preferred.map((slug) => bySlug.get(slug)).filter(Boolean) as AutopartsCategory[];
          const rest = apiCategories.filter((c) => !preferred.includes(c.slug));
          return [...ordered, ...rest].map((c) => ({
            slug: c.slug,
            label: localizedCategoryName(c, i18n.language),
            href: `/autoparts/categories?c=${encodeURIComponent(c.slug)}`,
            photo: c.imageUrl || autopartsCategoryImagePath(c.slug),
          }));
        })()
      : AUTOPARTS_PRIMARY_CATEGORIES.map((c) => ({
          slug: c.slug,
          label: t(c.labelKey, { defaultValue: c.fallback }),
          href: c.href,
          photo: c.photo,
        }));

  const popularTiles = categoryTiles.slice(0, 10);
  const categoryCount = Math.max(categoryTiles.length, AUTOPARTS_PRIMARY_CATEGORIES.length, 20);

  return (
    <div className="space-y-5">
      {/* Hero */}
      <section
        className="relative overflow-hidden rounded-2xl shadow-[0_10px_28px_rgba(11,57,41,0.22)]"
        data-testid="autoparts-hero"
      >
        <div className="relative min-h-[168px] sm:min-h-[200px]">
          <img
            src={AUTOPARTS_HERO_BANNER}
            alt=""
            className="absolute inset-0 h-full w-full object-cover"
          />
          <div className="absolute inset-0 bg-gradient-to-r from-[#0B3929]/92 via-[#0B3929]/70 to-[#0B3929]/35" />
          <div className="relative z-10 flex h-full flex-col justify-center px-5 py-7 sm:px-7">
            <h2 className="max-w-md text-2xl font-black tracking-tight text-white sm:text-3xl">
              {t("autoparts.heroTitle", { defaultValue: "Find the Right Part" })}{" "}
              <span className="text-[#A7F3D0]">
                {t("autoparts.heroTitleAccent", { defaultValue: "for Your Vehicle" })}
              </span>
            </h2>
            <p className="mt-2 max-w-sm text-sm text-white/85">
              {t("autoparts.heroSubtitle", {
                defaultValue: "Quality auto parts for your vehicle.",
              })}
            </p>
            <Link
              href="/autoparts/categories"
              className="mt-4 inline-flex w-fit items-center rounded-full bg-[#FF7518] px-4 py-2.5 text-sm font-extrabold text-white shadow-md"
              data-testid="autoparts-explore-parts"
            >
              {t("autoparts.exploreParts", { defaultValue: "Explore Parts" })} →
            </Link>
          </div>
        </div>
      </section>

      {/* Search */}
      <form
        className="flex gap-2"
        onSubmit={(e) => {
          e.preventDefault();
          window.location.assign(searchHref);
        }}
      >
        <label className="flex min-w-0 flex-1 items-center gap-2 rounded-xl border border-[rgba(11,57,41,0.14)] bg-white px-3 py-2.5 shadow-sm">
          <Search className="h-4 w-4 shrink-0 text-[#64748B]" />
          <input
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder={t("autoparts.searchPlaceholder", {
              defaultValue: "Search parts, OEM, brand…",
            })}
            className="min-w-0 flex-1 bg-transparent text-sm outline-none"
            data-testid="autoparts-search-input"
          />
          <Link
            href="/smart-scan?mode=barcode"
            aria-label={t("autoparts.scanBarcode", { defaultValue: "Scan Barcode" })}
            className="inline-flex h-8 w-8 items-center justify-center rounded-lg bg-[#E8F3EC] text-[#0B3929]"
          >
            <Barcode className="h-4 w-4" />
          </Link>
        </label>
        <Link
          href={searchHref}
          className="inline-flex items-center rounded-xl bg-[#087445] px-4 py-2.5 text-sm font-bold text-white"
        >
          {t("buttons.search", { defaultValue: "Search" })}
        </Link>
      </form>

      {/* Scan actions */}
      <div className="grid grid-cols-3 gap-2" data-testid="autoparts-scan-actions">
        <Link
          href="/smart-scan?mode=photo"
          className="rounded-xl border border-[rgba(11,57,41,0.1)] bg-[#E8F5EE] px-2.5 py-3 text-center shadow-sm"
        >
          <Camera className="mx-auto h-5 w-5 text-[#287A55]" />
          <p className="mt-1.5 text-[11px] font-extrabold leading-tight text-[#0B3929]">
            {t("autoparts.searchByPhoto", { defaultValue: "Search by Photo" })}
          </p>
          <p className="mt-0.5 text-[10px] leading-snug text-[#64748B]">
            {t("autoparts.searchByPhotoSub", { defaultValue: "Take or upload a part photo." })}
          </p>
        </Link>
        <Link
          href="/smart-scan?mode=barcode"
          className="rounded-xl border border-[rgba(11,57,41,0.1)] bg-[#FFF3E8] px-2.5 py-3 text-center shadow-sm"
        >
          <Barcode className="mx-auto h-5 w-5 text-[#FF7518]" />
          <p className="mt-1.5 text-[11px] font-extrabold leading-tight text-[#0B3929]">
            {t("autoparts.scanBarcode", { defaultValue: "Scan Barcode" })}
          </p>
          <p className="mt-0.5 text-[10px] leading-snug text-[#64748B]">
            {t("autoparts.scanBarcodeSub", { defaultValue: "Find by product barcode." })}
          </p>
        </Link>
        <Link
          href="/smart-scan?mode=qr"
          className="rounded-xl border border-[rgba(11,57,41,0.1)] bg-[#EEF0FF] px-2.5 py-3 text-center shadow-sm"
        >
          <QrCode className="mx-auto h-5 w-5 text-[#4F46E5]" />
          <p className="mt-1.5 text-[11px] font-extrabold leading-tight text-[#0B3929]">
            {t("autoparts.scanQr", { defaultValue: "Scan QR Code" })}
          </p>
          <p className="mt-0.5 text-[10px] leading-snug text-[#64748B]">
            {t("autoparts.scanQrSub", { defaultValue: "Quick product search." })}
          </p>
        </Link>
      </div>

      {/* Shop by vehicle */}
      <section
        className="overflow-hidden rounded-2xl border border-[rgba(11,57,41,0.12)] bg-white shadow-sm"
        data-testid="autoparts-shop-by-vehicle"
      >
        <div className="flex items-start justify-between gap-3 px-4 pt-4">
          <div>
            <h2 className="flex items-center gap-1.5 text-base font-extrabold text-[#0F172A]">
              <Car className="h-4 w-4 text-[#287A55]" />
              {t("autoparts.shopByVehicle", { defaultValue: "Shop by Vehicle" })}
            </h2>
            <p className="mt-0.5 text-xs text-muted-foreground">
              {t("autoparts.shopByVehicleSub", {
                defaultValue: "Find compatible parts for your car.",
              })}
            </p>
          </div>
          <img
            src={AUTOPARTS_VEHICLE_PHOTO}
            alt=""
            className="hidden h-16 w-24 rounded-xl object-cover sm:block"
          />
        </div>
        <div className="grid grid-cols-2 gap-2 p-4 sm:grid-cols-4">
          <select
            value={make}
            onChange={(e) => {
              setMake(e.target.value);
              setModel("");
              setYear("");
            }}
            className="rounded-xl border border-[rgba(11,57,41,0.14)] bg-[#F7FAF8] px-3 py-2.5 text-sm"
            aria-label={t("autoparts.make", { defaultValue: "Make" })}
          >
            <option value="">{t("autoparts.make", { defaultValue: "Make" })}</option>
            {makes.map((m) => (
              <option key={m} value={m}>
                {m}
              </option>
            ))}
          </select>
          <select
            value={model}
            onChange={(e) => {
              setModel(e.target.value);
              setYear("");
            }}
            className="rounded-xl border border-[rgba(11,57,41,0.14)] bg-[#F7FAF8] px-3 py-2.5 text-sm"
            aria-label={t("autoparts.model", { defaultValue: "Model" })}
          >
            <option value="">{t("autoparts.model", { defaultValue: "Model" })}</option>
            {models.map((m) => (
              <option key={m} value={m}>
                {m}
              </option>
            ))}
          </select>
          <select
            value={year}
            onChange={(e) => setYear(e.target.value)}
            className="rounded-xl border border-[rgba(11,57,41,0.14)] bg-[#F7FAF8] px-3 py-2.5 text-sm"
            aria-label={t("autoparts.year", { defaultValue: "Year" })}
          >
            <option value="">{t("autoparts.year", { defaultValue: "Year" })}</option>
            {years.map((y) => (
              <option key={y} value={y}>
                {y}
              </option>
            ))}
          </select>
          <Link
            href={vehicleHref}
            className={`inline-flex items-center justify-center rounded-xl bg-[#087445] px-3 py-2.5 text-sm font-bold text-white ${
              !make || !model || !year ? "pointer-events-none opacity-50" : ""
            }`}
          >
            {t("autoparts.findParts", { defaultValue: "Find Parts" })}
          </Link>
        </div>
        {vehicleError ? (
          <p className="px-4 pb-2 text-[11px] text-red-600">
            {t("autoparts.vehicleCatalogUnavailable", {
              defaultValue: "Vehicle catalog unavailable",
            })}
          </p>
        ) : null}
        <p className="border-t border-[rgba(11,57,41,0.08)] px-4 py-2.5 text-[11px] text-muted-foreground">
          <Link href="/autoparts/garage" className="font-semibold text-[#287A55]">
            {t("autoparts.myGarage", { defaultValue: "My Garage" })}
            {garage.length ? ` (${garage.length})` : ""}
          </Link>
          {" — "}
          {t("autoparts.emptyGarageBody", {
            defaultValue: "Add a vehicle to filter compatible parts.",
          })}
        </p>
      </section>

      {/* Categories — exactly two rows of five on phone+ */}
      <section className="space-y-3">
        <div className="flex items-end justify-between gap-2">
          <h2 className="text-base font-extrabold tracking-tight text-[#0F172A]">
            {t("autoparts.categoriesTitle", { defaultValue: "Popular Categories" })}
          </h2>
          <Link href="/autoparts/categories" className="text-xs font-semibold text-[#FF7518]">
            {t("autoparts.seeAllCount", {
              defaultValue: "See All ({{count}})",
              count: categoryCount,
            })}
          </Link>
        </div>
        <div className="grid grid-cols-5 gap-2" data-testid="autoparts-category-grid">
          {popularTiles.map((tile) => (
            <Link
              key={tile.slug}
              href={tile.href}
              className="overflow-hidden rounded-xl border border-[rgba(11,57,41,0.1)] bg-white shadow-sm"
              data-testid={`autoparts-cat-${tile.slug}`}
            >
              <div className="aspect-square overflow-hidden bg-[#E8F3EC]">
                {tile.photo ? (
                  <img
                    src={tile.photo}
                    alt=""
                    className="h-full w-full object-contain"
                    loading="lazy"
                  />
                ) : null}
              </div>
              <p className="truncate px-1.5 py-1.5 text-center text-[10px] font-bold leading-tight text-[#0B3929] sm:text-[11px]">
                {tile.label}
              </p>
            </Link>
          ))}
        </div>
      </section>

      {/* Nearby stores */}
      <section className="space-y-3">
        <div className="flex items-end justify-between gap-2">
          <div>
            <h2 className="flex items-center gap-1.5 text-base font-extrabold tracking-tight text-[#0F172A]">
              <MapPin className="h-4 w-4 text-[#287A55]" />
              {t("autoparts.storesDirectory", { defaultValue: "Nearby Auto Parts Stores" })}
            </h2>
            <p className="text-xs text-muted-foreground">
              {t("autoparts.storesSubtitle", { defaultValue: "Stores near your location." })}
            </p>
          </div>
          <Link href="/autoparts/stores" className="text-xs font-semibold text-[#FF7518]">
            {t("autoparts.seeAll", { defaultValue: "See all" })}
          </Link>
        </div>

        {loading ? (
          <p className="text-sm text-muted-foreground">
            {t("common.loading", { defaultValue: "Loading…" })}
          </p>
        ) : error === "auth" ? (
          <AutopartsEmpty
            title={t("autoparts.authRequired", { defaultValue: "Sign in required" })}
            body={t("autoparts.authRequiredBody", { defaultValue: "Sign in to continue." })}
            action={
              <Link href="/auth/login" className="text-sm font-bold text-[#287A55]">
                {t("auth.login", { defaultValue: "Login" })}
              </Link>
            }
          />
        ) : error ? (
          <AutopartsEmpty
            title={t("autoparts.loadError", { defaultValue: "Could not load stores" })}
            body={t("autoparts.loadErrorBody", {
              defaultValue: "Stores will appear here once the API is available.",
            })}
          />
        ) : stores.length === 0 ? (
          <AutopartsEmpty
            title={t("autoparts.emptyStoresTitle", {
              defaultValue: "No stores available in your area yet.",
            })}
            body={t("autoparts.emptyStoresBody", {
              defaultValue: "Approved Auto Parts stores will appear here when available.",
            })}
          />
        ) : (
          <div className="flex gap-3 overflow-x-auto pb-1">
            {stores.map((store) => (
              <StoreCard key={store.id} store={store} />
            ))}
          </div>
        )}
      </section>

      {/* Seller invite — below customer discovery */}
      <Link
        href="/autoparts/register"
        className="flex items-center justify-between gap-3 rounded-2xl border border-[rgba(11,57,41,0.14)] bg-white px-4 py-3.5 shadow-sm"
        data-testid="autoparts-register-cta"
      >
        <span>
          <span className="block text-sm font-extrabold text-[#0B3929]">
            {t("autoparts.registerCta", { defaultValue: "Become an Auto Parts Seller" })}
          </span>
          <span className="block text-xs text-muted-foreground">
            {t("autoparts.registerHint", {
              defaultValue: "Reach customers looking for automotive parts and accessories.",
            })}
          </span>
        </span>
        <span className="shrink-0 rounded-full bg-[#FF7518] px-3 py-1.5 text-[11px] font-bold text-white">
          {t("autoparts.register", { defaultValue: "Register Store" })}
        </span>
      </Link>
    </div>
  );
}

export default function FlexaAutoparts() {
  return (
    <AutopartsPageGate>
      <AutopartsShell>
        <HubBody />
      </AutopartsShell>
    </AutopartsPageGate>
  );
}
