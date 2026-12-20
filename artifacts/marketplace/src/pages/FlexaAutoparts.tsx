import { useEffect, useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import { AutopartsPageGate } from "@/components/autoparts/AutopartsPageGate";
import { AutoPartsDesktopHome } from "@/components/autoparts/AutoPartsDesktopHome";
import { useAuth } from "@/contexts/auth";
import { useShoppingLocation } from "@/contexts/shopping-location";
import {
  fetchAutopartsCategories,
  fetchAutopartsGarage,
  fetchAutopartsSearch,
  fetchAutopartsVehicleMakes,
  fetchAutopartsVehicleModels,
  fetchAutopartsVehicleYears,
  formatAutopartsPrice,
  type AutopartsCategory,
  type AutopartsGarageVehicle,
  type AutopartsListing,
} from "@/lib/autopartsApi";
import {
  AUTOPARTS_HERO_BANNER,
  AUTOPARTS_PRIMARY_CATEGORIES,
  autopartsCategoryImagePath,
} from "@/lib/autopartsCategoriesCatalog";

const FAV_KEY = "flexa_autoparts_favorite_ids";

const PREFERRED_SLUGS = [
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
] as const;

function localizedCategoryName(cat: AutopartsCategory, lang: string): string {
  const l = (lang || "en").slice(0, 2).toLowerCase();
  if (l === "fr" && cat.nameFr) return cat.nameFr;
  if (l === "ht" && cat.nameHt) return cat.nameHt;
  if (l === "es" && cat.nameEs) return cat.nameEs;
  return cat.nameEn || cat.nameFr || cat.slug;
}

function HubBody() {
  const { t, i18n } = useTranslation();
  const { user } = useAuth();
  const { country: shopCountry } = useShoppingLocation();
  const browseCountry = user?.country || shopCountry || undefined;
  const [apiCategories, setApiCategories] = useState<AutopartsCategory[]>([]);
  const [garage, setGarage] = useState<AutopartsGarageVehicle[]>([]);
  const [products, setProducts] = useState<AutopartsListing[]>([]);
  const [productsFailed, setProductsFailed] = useState(false);
  const [retry, setRetry] = useState(0);
  const [loadingProducts, setLoadingProducts] = useState(true);
  const [selectedMake, setSelectedMake] = useState("");
  const [makes, setMakes] = useState<string[]>([]);
  const [models, setModels] = useState<string[]>([]);
  const [years, setYears] = useState<string[]>([]);
  const [engines, setEngines] = useState<string[]>([]);
  const [favoriteIds, setFavoriteIds] = useState<number[]>([]);

  useEffect(() => {
    try {
      const raw = localStorage.getItem(FAV_KEY);
      if (raw) setFavoriteIds(JSON.parse(raw).map(Number).filter(Boolean));
    } catch {
      /* ignore */
    }
  }, []);

  useEffect(() => {
    let cancelled = false;
    Promise.all([
      fetchAutopartsCategories().catch(() => [] as AutopartsCategory[]),
      fetchAutopartsGarage().catch(() => [] as AutopartsGarageVehicle[]),
    ]).then(([cats, vehicles]) => {
      if (cancelled) return;
      setApiCategories(cats);
      setGarage(vehicles);
    });
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    let cancelled = false;
    setProductsFailed(false);
    setLoadingProducts(true);
    fetchAutopartsSearch({ country: browseCountry, limit: 18 })
      .then((res) => {
        if (!cancelled) setProducts(res.listings || []);
      })
      .catch(() => {
        if (!cancelled) setProductsFailed(true);
      })
      .finally(() => {
        if (!cancelled) setLoadingProducts(false);
      });
    return () => {
      cancelled = true;
    };
  }, [browseCountry, retry]);

  useEffect(() => {
    let cancelled = false;
    Promise.all([fetchAutopartsVehicleMakes(), fetchAutopartsVehicleYears()])
      .then(([m, y]) => {
        if (cancelled) return;
        const garageMakes = garage.map((v) => v.make).filter(Boolean);
        setMakes([...new Set([...m.map((v) => v.name), ...garageMakes])].filter(Boolean).sort());
        setYears(y.map(String).sort((a, b) => Number(b) - Number(a)));
        setEngines([...new Set(garage.map((v) => v.engine).filter(Boolean) as string[])].sort());
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, [garage]);

  useEffect(() => {
    setModels([]);
    if (!selectedMake) return;
    let cancelled = false;
    fetchAutopartsVehicleModels(selectedMake)
      .then((m) => {
        if (cancelled) return;
        const fromGarage = garage
          .filter((v) => v.make === selectedMake)
          .map((v) => v.model)
          .filter(Boolean);
        setModels([...new Set([...m.map((v) => v.name), ...fromGarage])].filter(Boolean).sort());
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, [selectedMake, garage]);

  const categories = useMemo(() => {
    if (apiCategories.length > 0) {
      const bySlug = new Map(apiCategories.map((c) => [c.slug, c]));
      const ordered = PREFERRED_SLUGS.map((slug) => bySlug.get(slug)).filter(
        Boolean,
      ) as AutopartsCategory[];
      const rest = apiCategories.filter((c) => !(PREFERRED_SLUGS as readonly string[]).includes(c.slug));
      return [...ordered, ...rest].map((c) => ({
        id: c.slug,
        name: localizedCategoryName(c, i18n.language),
        imageUrl: c.imageUrl || autopartsCategoryImagePath(c.slug),
        href: `/autoparts/categories?c=${encodeURIComponent(c.slug)}`,
      }));
    }
    return AUTOPARTS_PRIMARY_CATEGORIES.map((c) => ({
      id: c.slug,
      name: t(c.labelKey, { defaultValue: c.fallback }),
      imageUrl: c.photo,
      href: c.href,
    }));
  }, [apiCategories, i18n.language, t]);

  const vehicleOptions = useMemo(
    () => ({
      year: years,
      make: makes,
      model: models,
      engine: engines.length ? engines : ["I4", "V6", "V8", "Electric", "Hybrid"],
    }),
    [years, makes, models, engines],
  );

  return (
    <AutoPartsDesktopHome
      bannerUrl={AUTOPARTS_HERO_BANNER}
      categories={categories}
      products={products}
      vehicleOptions={vehicleOptions}
      favoriteIds={favoriteIds}
      onFavorite={(id) => {
        setFavoriteIds((prev) => {
          const next = prev.includes(id) ? prev.filter((x) => x !== id) : [id, ...prev];
          try {
            localStorage.setItem(FAV_KEY, JSON.stringify(next));
          } catch {
            /* ignore */
          }
          return next;
        });
      }}
      formatPrice={(listing) => formatAutopartsPrice(Number(listing.price ?? 0), listing.currency || "USD")}
      loadingProducts={loadingProducts}
      retryProducts={productsFailed ? () => setRetry((n) => n + 1) : undefined}
      onVehicleMakeChange={setSelectedMake}
    />
  );
}

export default function FlexaAutoparts() {
  return (
    <AutopartsPageGate>
      <HubBody />
    </AutopartsPageGate>
  );
}
