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
import {
  AUTOPARTS_PRIMARY_CATEGORIES,
  autopartsCategoryImagePath,
} from "@/lib/autopartsCategoriesCatalog";

function localizedCategoryName(cat: AutopartsCategory, lang: string): string {
  const l = (lang || "en").slice(0, 2).toLowerCase();
  if (l === "fr" && cat.nameFr) return cat.nameFr;
  if (l === "ht" && cat.nameHt) return cat.nameHt;
  if (l === "es" && cat.nameEs) return cat.nameEs;
  return cat.nameEn || cat.nameFr || cat.slug;
}

export default function AutopartsCategoriesPage() {
  const { t, i18n } = useTranslation();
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
          label: localizedCategoryName(cat, i18n.language),
          href: `/autoparts/categories?c=${encodeURIComponent(cat.slug)}`,
          photo: cat.imageUrl || autopartsCategoryImagePath(cat.slug),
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
        title={t("autoparts.productsTitle", { defaultValue: "Products" })}
        subtitle={
          q || c
            ? t("autoparts.productsFiltered", { defaultValue: "Search results" })
            : t("autoparts.productsSubtitle", { defaultValue: "Browse categories and parts." })
        }
      >
        <div
          className="grid grid-cols-4 gap-2 sm:gap-3"
          data-testid="autoparts-all-categories"
        >
          {tiles.map((tile) => (
            <Link
              key={tile.slug}
              href={tile.href}
              className={`overflow-hidden rounded-xl border bg-white shadow-sm ${
                c === tile.slug
                  ? "border-[#287A55] ring-2 ring-[#287A55]/25"
                  : "border-[rgba(11,57,41,0.1)]"
              }`}
              data-testid={`autoparts-all-cat-${tile.slug}`}
            >
              <div className="aspect-square overflow-hidden bg-[#E8F3EC]">
                {tile.photo ? (
                  <img
                    src={tile.photo}
                    alt=""
                    className="h-full w-full object-cover"
                    loading="lazy"
                  />
                ) : null}
              </div>
              <p
                className={`truncate px-1 py-1.5 text-center text-[10px] font-bold leading-tight sm:text-[11px] ${
                  c === tile.slug ? "text-[#0B3929]" : "text-[#0B3929]"
                }`}
              >
                {tile.label}
              </p>
            </Link>
          ))}
        </div>

        <div className="mt-5 space-y-3">
          {loading ? (
            <p className="text-sm text-muted-foreground">
              {t("common.loading", { defaultValue: "Loading…" })}
            </p>
          ) : error ? (
            <AutopartsEmpty
              title={t("autoparts.loadError", { defaultValue: "Could not load" })}
              body={error}
            />
          ) : listings.length === 0 && (q || c) ? (
            <AutopartsEmpty
              title={t("autoparts.emptyProductsTitle", { defaultValue: "No products" })}
              body={t("autoparts.emptyProductsBody", {
                defaultValue: "Parts published by stores will appear here.",
              })}
            />
          ) : listings.length === 0 ? null : (
            listings.map((item) => (
              <Link
                key={item.id}
                href={`/autoparts/product/${item.id}`}
                className="flex gap-3 rounded-xl border border-[rgba(11,57,41,0.12)] bg-white p-3 shadow-sm"
              >
                <div className="h-16 w-16 shrink-0 overflow-hidden rounded-lg bg-[#E8F3EC]">
                  {(item.imageUrl || item.imageUrls?.[0]) && (
                    <img
                      src={item.imageUrl || item.imageUrls![0]}
                      alt=""
                      className="h-full w-full object-cover"
                    />
                  )}
                </div>
                <div className="min-w-0">
                  <p className="truncate text-sm font-bold text-[#0F172A]">{item.title}</p>
                  <p className="text-xs text-muted-foreground">
                    {item.brand || item.oemNumber || item.condition || "—"}
                  </p>
                  <p className="mt-1 text-sm font-extrabold text-[#287A55]">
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
