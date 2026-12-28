import { useEffect, useMemo, useState } from "react";
import { Link, useLocation, useSearch } from "wouter";
import { useTranslation } from "react-i18next";
import { useAuth } from "@/contexts/auth";
import { useShoppingLocation } from "@/contexts/shopping-location";
import { AutopartsPageGate } from "@/components/autoparts/AutopartsPageGate";
import { AutopartsEmpty, AutopartsShell } from "@/components/autoparts/AutopartsShell";
import {
  fetchAutopartsCategories,
  fetchAutopartsSearch,
  fetchAutopartsVehicleMakes,
  fetchAutopartsVehicleModels,
  fetchAutopartsVehicleYears,
  formatAutopartsPrice,
  type AutopartsCategory,
  type AutopartsListing,
} from "@/lib/autopartsApi";
import { AUTOPARTS_PRIMARY_CATEGORIES } from "@/lib/autopartsCategoriesCatalog";
import "@/components/autoparts/autoparts-desktop.css";

export default function AutopartsCategoriesPage() {
  const { t, i18n } = useTranslation();
  const { user } = useAuth();
  const { country: shopCountry } = useShoppingLocation();
  const browseCountry = user?.country || shopCountry || undefined;
  const [, setLocation] = useLocation();
  const search = useSearch();
  const params = useMemo(() => new URLSearchParams(search), [search]);
  const q = params.get("q") || "";
  const c = params.get("c") || "";
  const make = params.get("make") || params.get("vehicleMake") || "";
  const model = params.get("model") || params.get("vehicleModel") || "";
  const year = params.get("year") || params.get("vehicleYear") || "";
  const engine = params.get("engine") || params.get("vehicleEngine") || "";
  const trim = params.get("trim") || params.get("vehicleTrim") || "";
  const searching = params.get("search") === "1" || Boolean(q || c || make || model || year || engine || trim);
  const [vehicle, setVehicle] = useState({ make, model, year, engine });
  const [makes, setMakes] = useState<string[]>([]);
  const [models, setModels] = useState<string[]>([]);
  const [years, setYears] = useState<string[]>([]);
  useEffect(() => { setVehicle({ make, model, year, engine }); }, [q, c, make, model, year, engine]);

  useEffect(() => {
    if (!searching) return;
    let active = true;
    fetchAutopartsVehicleMakes().then((items) => { if (active) setMakes(items.map((item) => item.name)); }).catch(() => undefined);
    fetchAutopartsVehicleYears().then((items) => { if (active) setYears(items.map(String)); }).catch(() => undefined);
    return () => { active = false; };
  }, [searching]);

  useEffect(() => {
    setModels([]);
    if (!searching || !vehicle.make.trim()) return;
    let active = true;
    // Debounce typed input; stale dependent model results are ignored.
    const timer = setTimeout(() => {
      fetchAutopartsVehicleModels(vehicle.make.trim()).then((items) => {
        if (active) setModels(items.map((item) => item.name));
      }).catch(() => undefined);
    }, 250);
    return () => { active = false; clearTimeout(timer); };
  }, [searching, vehicle.make]);

  function updateVehicle(field: keyof typeof vehicle, value: string) {
    setVehicle((previous) => ({
      ...previous, [field]: value,
      ...(field === "make" ? { model: "", year: "", engine: "" } : field === "model" ? { year: "", engine: "" } : {}),
    }));
  }
  const validYear = !vehicle.year.trim() || (/^\d{4}$/.test(vehicle.year.trim()) && Number(vehicle.year) >= 1886 && Number(vehicle.year) <= new Date().getFullYear() + 1);

  function applyVehicle(clear = false) {
    if (!clear && (!vehicle.make.trim() || !vehicle.model.trim() || !validYear)) return;
    const next = new URLSearchParams({ search: "1" });
    if (q) next.set("q", q);
    if (c) next.set("c", c);
    if (!clear) {
      next.set("vehicleMake", vehicle.make.trim());
      next.set("vehicleModel", vehicle.model.trim());
      if (vehicle.year.trim()) next.set("vehicleYear", vehicle.year.trim());
      if (vehicle.engine.trim()) next.set("vehicleEngine", vehicle.engine.trim());
      if (trim && vehicle.make === make && vehicle.model === model && vehicle.year === year && vehicle.engine === engine) next.set("vehicleTrim", trim);
    } else setVehicle({ make: "", model: "", year: "", engine: "" });
    setLocation(`/autoparts/categories?${next.toString()}`, { replace: true });
  }

  const [categories, setCategories] = useState<AutopartsCategory[]>([]);
  const [listings, setListings] = useState<AutopartsListing[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    const hasFilter = Boolean(q || c || make || model || year || engine || trim);
    Promise.all([
      fetchAutopartsCategories(),
      hasFilter
        ? fetchAutopartsSearch({
            q: q || undefined,
            category: c || undefined,
            vehicleMake: make || undefined,
            vehicleModel: model || undefined,
            vehicleEngine: engine || undefined,
          vehicleTrim: trim || undefined,
          vehicleYear: year ? Number(year) : undefined,
            country: browseCountry,
            limit: 48,
          })
        : fetchAutopartsSearch({ country: browseCountry, limit: 24 }),
    ])
      .then(([cats, searchRes]) => {
        if (cancelled) return;
        setCategories(cats);
        setListings(searchRes.listings);
        setError(null);
      })
      .catch((e: Error) => {
        if (!cancelled) {
          setError(e.message || "Error");
          setListings([]);
        }
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [q, c, make, model, year, engine, trim, browseCountry]);

  const lang = (i18n.language || "en").slice(0, 2).toLowerCase();
  const tiles =
    categories.length > 0
      ? categories.map((cat) => ({
          slug: cat.slug,
          label:
            (lang === "fr" && cat.nameFr)
            || (lang === "ht" && cat.nameHt)
            || (lang === "es" && cat.nameEs)
            || cat.nameEn
            || cat.nameFr
            || cat.slug,
          href: `/autoparts/categories?c=${encodeURIComponent(cat.slug)}`,
          photo: cat.imageUrl,
        }))
      : AUTOPARTS_PRIMARY_CATEGORIES.map((cat) => ({
          slug: cat.slug,
          label: t(cat.labelKey, { defaultValue: cat.fallback }),
          href: cat.href,
          photo: cat.photo,
        }));

  const filtered = searching;

  return (
    <AutopartsPageGate>
      <AutopartsShell
        title={t("autoparts.productsTitle", { defaultValue: "Products" })}
        subtitle={
          filtered
            ? t("autoparts.productsFiltered", { defaultValue: "Search results" })
            : t("autoparts.productsSubtitle", { defaultValue: "Browse categories and parts." })
        }
      >
        {searching ? (
          <form className="ap-garage ap-search-vehicle" data-testid="autoparts-search-vehicle-filter" onSubmit={(event) => { event.preventDefault(); applyVehicle(); }}>
            <h3>{t("autoparts.garageFindParts", { defaultValue: "Find compatible parts" })}</h3>
            <div className="ap-search-vehicle-fields">
              {([
                { field: "make", choices: makes, label: t("autoparts.vehicleMake", { defaultValue: "Make" }) },
                { field: "model", choices: models, label: t("autoparts.vehicleModel", { defaultValue: "Model" }) },
                { field: "year", choices: years, label: t("autoparts.vehicleYear", { defaultValue: "Year" }) },
                { field: "engine", choices: [], label: t("autoparts.vehicleEngineOptional", { defaultValue: "Engine (optional)" }) },
              ] as const).map(({ field, choices, label }) => (
                <label key={field}>
                  <span>{label}</span>
                  <input value={vehicle[field]} onChange={(event) => updateVehicle(field, event.target.value)} list={choices.length ? `ap-vehicle-${field}-options` : undefined} inputMode={field === "year" ? "numeric" : "text"} maxLength={field === "year" ? 4 : 80} data-testid={`autoparts-vehicle-${field}`} />
                  {choices.length ? <datalist id={`ap-vehicle-${field}-options`}>{[...new Set(choices)].map((value) => <option key={value} value={value} />)}</datalist> : null}
                </label>
              ))}
              <button className="ap-btn ap-primary" data-testid="autoparts-find-parts" type="submit" disabled={!vehicle.make.trim() || !vehicle.model.trim() || !validYear}>{t("autoparts.findParts", { defaultValue: "Find Parts" })}</button>
              {vehicle.make || vehicle.model || vehicle.year || vehicle.engine || make ? <button className="ap-btn ap-outline" type="button" data-testid="autoparts-vehicle-clear" onClick={() => applyVehicle(true)}>{t("autoparts.clearVehicleFilter", { defaultValue: "Clear vehicle filter" })}</button> : null}
              <Link className="ap-btn ap-outline" href="/autoparts/garage">{t("autoparts.tabGarage", { defaultValue: "My Garage" })}</Link>
            </div>
          </form>
        ) : null}
        <div className="ap-category-grid" data-testid="autoparts-category-grid">
          {tiles.slice(0, 10).map((tile) => (
            <Link
              key={tile.slug}
              href={tile.href}
              className={`ap-category-card ${c === tile.slug ? "ring-1 ring-[var(--ap-green)]" : ""}`}
            >
              {tile.photo ? (
                <img src={tile.photo} alt={tile.label} loading="lazy" />
              ) : (
                <span className="block h-[65px] w-full bg-[var(--ap-light)]" />
              )}
              <span>{tile.label}</span>
            </Link>
          ))}
        </div>

        <section className="ap-section">
          <div className="ap-section-heading">
            <h2>
              {filtered
                ? t("autoparts.productsFiltered", { defaultValue: "Search results" })
                : t("autoparts.featuredParts", { defaultValue: "Featured Auto Parts" })}
            </h2>
          </div>

          {loading ? (
            <div className="ap-empty">{t("common.loading", { defaultValue: "Loading…" })}</div>
          ) : error ? (
            <AutopartsEmpty
              title={t("autoparts.loadError", { defaultValue: "Could not load" })}
              body={error}
            />
          ) : listings.length === 0 ? (
            <AutopartsEmpty
              title={t("autoparts.emptyProductsTitle", { defaultValue: "No products" })}
              body={t("autoparts.emptyProductsBody", {
                defaultValue: "Parts published by stores will appear here.",
              })}
            />
          ) : (
            <div className="ap-product-grid" data-testid="autoparts-product-grid">
              {listings.map((item) => {
                const img = item.imageUrl || item.imageUrls?.[0];
                return (
                  <article className="ap-product-card" key={item.id}>
                    <Link className="ap-product-image" href={`/autoparts/product/${item.id}`}>
                      {img ? (
                        <img src={img} alt={item.title} loading="lazy" />
                      ) : (
                        <span className="block h-[145px] bg-[var(--ap-light)]" />
                      )}
                    </Link>
                    <div className="ap-product-info">
                      <small>{item.store?.name || item.brand || "—"}</small>
                      <h3>{item.title}</h3>
                      <strong>{formatAutopartsPrice(item.price, item.currency)}</strong>
                      <span className="ap-stock">
                        {(item.stockQuantity ?? 0) > 0
                          ? t("autoparts.inStock", { defaultValue: "In stock" })
                          : t("autoparts.outOfStock", { defaultValue: "Out of stock" })}
                      </span>
                      <Link className="ap-btn ap-outline" href={`/autoparts/product/${item.id}`}>
                        {t("autoparts.viewDetails", { defaultValue: "View Details" })}
                      </Link>
                    </div>
                  </article>
                );
              })}
            </div>
          )}
        </section>
      </AutopartsShell>
    </AutopartsPageGate>
  );
}
