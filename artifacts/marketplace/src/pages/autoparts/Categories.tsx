import { useEffect, useMemo, useState } from "react";
import { Link, useSearch } from "wouter";
import { useTranslation } from "react-i18next";
import { useAuth } from "@/contexts/auth";
import { useShoppingLocation } from "@/contexts/shopping-location";
import { AutopartsPageGate } from "@/components/autoparts/AutopartsPageGate";
import { AutopartsEmpty, AutopartsShell } from "@/components/autoparts/AutopartsShell";
import {
  fetchAutopartsCategories,
  fetchAutopartsSearch,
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
  const search = useSearch();
  const params = useMemo(() => new URLSearchParams(search), [search]);
  const q = params.get("q") || "";
  const c = params.get("c") || "";
  const make = params.get("make") || params.get("vehicleMake") || "";
  const model = params.get("model") || params.get("vehicleModel") || "";
  const year = params.get("year") || params.get("vehicleYear") || "";
  const engine = params.get("engine") || params.get("vehicleEngine") || "";
  const trim = params.get("trim") || params.get("vehicleTrim") || "";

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

  const filtered = Boolean(q || c || make || model || year || engine || trim);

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
