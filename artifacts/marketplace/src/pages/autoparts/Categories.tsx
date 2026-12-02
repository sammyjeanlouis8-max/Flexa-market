import { useEffect, useMemo, useState } from "react";
import { Link, useSearch } from "wouter";
import { useTranslation } from "react-i18next";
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

export default function AutopartsCategoriesPage() {
  const { t } = useTranslation();
  const search = useSearch();
  const params = useMemo(() => new URLSearchParams(search), [search]);
  const q = params.get("q") || "";
  const c = params.get("c") || "";

  const [categories, setCategories] = useState<AutopartsCategory[]>([]);
  const [listings, setListings] = useState<AutopartsListing[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    Promise.all([
      fetchAutopartsCategories().catch(() => [] as AutopartsCategory[]),
      q || c
        ? fetchAutopartsSearch({ q: q || undefined, category: c || undefined, limit: 40 }).catch(
            () => ({ listings: [] as AutopartsListing[] }),
          )
        : Promise.resolve({ listings: [] as AutopartsListing[] }),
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
  }, [q, c]);

  const tiles =
    categories.length > 0
      ? categories.map((cat) => ({
          slug: cat.slug,
          label: cat.nameFr || cat.nameEn,
          href: `/autoparts/categories?c=${encodeURIComponent(cat.slug)}`,
          photo: cat.imageUrl,
        }))
      : AUTOPARTS_PRIMARY_CATEGORIES.map((cat) => ({
          slug: cat.slug,
          label: t(cat.labelKey, { defaultValue: cat.fallback }),
          href: cat.href,
          photo: cat.photo,
        }));

  return (
    <AutopartsPageGate>
      <AutopartsShell
        title={t("autoparts.productsTitle", { defaultValue: "Produits" })}
        subtitle={
          q || c
            ? t("autoparts.productsFiltered", { defaultValue: "Résultats de recherche" })
            : t("autoparts.productsSubtitle", { defaultValue: "Parcourez les catégories et pièces." })
        }
      >
        <div className="grid grid-cols-3 gap-2 sm:grid-cols-4">
          {tiles.map((tile) => (
            <Link
              key={tile.slug}
              href={tile.href}
              className={`overflow-hidden rounded-xl border text-center text-[11px] font-semibold ${
                c === tile.slug
                  ? "border-[hsl(152,45%,40%)] bg-[hsl(152,40%,95%)] text-[hsl(152,45%,28%)]"
                  : "border-[hsl(152,20%,88%)] bg-white text-foreground"
              }`}
            >
              {tile.photo ? (
                <img
                  src={tile.photo}
                  alt=""
                  className="aspect-[4/3] w-full object-cover"
                  loading="lazy"
                />
              ) : null}
              <span className="block px-2 py-2">{tile.label}</span>
            </Link>
          ))}
        </div>

        <div className="mt-5 space-y-3">
          {loading ? (
            <p className="text-sm text-muted-foreground">{t("common.loading", { defaultValue: "Loading…" })}</p>
          ) : error ? (
            <AutopartsEmpty
              title={t("autoparts.loadError", { defaultValue: "Could not load" })}
              body={error}
            />
          ) : listings.length === 0 ? (
            <AutopartsEmpty
              title={t("autoparts.emptyProductsTitle", { defaultValue: "Aucun produit" })}
              body={t("autoparts.emptyProductsBody", {
                defaultValue: "Les pièces publiées par les boutiques apparaîtront ici.",
              })}
            />
          ) : (
            listings.map((item) => (
              <Link
                key={item.id}
                href={`/autoparts/product/${item.id}`}
                className="flex gap-3 rounded-xl border border-[hsl(152,20%,88%)] bg-white p-3"
              >
                <div className="h-16 w-16 shrink-0 overflow-hidden rounded-lg bg-muted">
                  {(item.imageUrl || item.imageUrls?.[0]) && (
                    <img
                      src={item.imageUrl || item.imageUrls![0]}
                      alt=""
                      className="h-full w-full object-cover"
                    />
                  )}
                </div>
                <div className="min-w-0">
                  <p className="truncate text-sm font-bold">{item.title}</p>
                  <p className="text-xs text-muted-foreground">
                    {item.brand || item.oemNumber || item.condition || "—"}
                  </p>
                  <p className="mt-1 text-sm font-extrabold text-[hsl(152,45%,30%)]">
                    {formatAutopartsPrice(item.price, item.currency)}
                  </p>
                </div>
              </Link>
            ))
          )}
        </div>
      </AutopartsShell>
    </AutopartsPageGate>
  );
}
