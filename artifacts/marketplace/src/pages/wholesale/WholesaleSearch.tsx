import { catalogText } from "../../../../../lib/wholesale/catalog";
import { useEffect, useState } from "react";
import { useSearch } from "wouter";
import { useWholesaleVisitState, useWholesaleVisitScroll } from "@/lib/wholesaleHistory";
import { useInfiniteQuery } from "@tanstack/react-query";
import { useAuth } from "@/contexts/auth";
import { useShoppingLocation } from "@/contexts/shopping-location";
import { canAccessWholesaleAdmin } from "@/lib/wholesaleAccess";
import { useTranslation } from "react-i18next";
import { WholesalePageGate } from "@/components/wholesale/WholesalePageGate";
import { WholesaleProductCard } from "@/components/wholesale/WholesaleProductCard";
import {
  WholesaleEmpty,
  WholesaleShell,
} from "@/components/wholesale/WholesaleShell";
import { SUPPORTED_COUNTRIES, COUNTRY_FLAGS, citiesFor } from "@/lib/countries";
import { WHOLESALE_CATEGORIES } from "@/lib/wholesaleCategories";
import {
  fetchVisibleWholesaleProductsPage,
} from "@/lib/wholesaleApi";

export default function WholesaleSearch() {
  const { user } = useAuth();
  const params = new URLSearchParams(useSearch());
  const initialQ = params.get("q")?.trim() || "";
  const rawCategory = params.get("category") || "";
  const initialCategory = WHOLESALE_CATEGORIES.some(c => c.slug === rawCategory) ? rawCategory : "";
  const rawCountry = params.get("country") || "";
  const initialCountry = SUPPORTED_COUNTRIES.some(c => c === rawCountry) ? rawCountry : "";
  const scope = JSON.stringify(["search", user?.id, user?.role, user?.country, initialQ, initialCategory, initialCountry]);
  const visit = useWholesaleVisitState(scope);
  return <SearchResults key={scope + visit.id} initialQ={initialQ} initialCategory={initialCategory} initialCountry={initialCountry} visit={visit} />;
}

function SearchResults({ initialQ, initialCategory, initialCountry, visit }: {
  initialQ: string;
  initialCategory: string;
  initialCountry: string;
  visit: ReturnType<typeof useWholesaleVisitState>;
}) {
  const { t, i18n } = useTranslation();
  const copy = catalogText(i18n.language);
  const saved = visit.saved.search;
  const [q, setQ] = useState(saved?.q ?? initialQ);
  const [submitted, setSubmitted] = useState(saved?.submitted ?? initialQ);
  const { user, isLoading: authLoading } = useAuth();
  const shopping = useShoppingLocation();
  const staff = canAccessWholesaleAdmin(user) || user?.role === "moderator";
  const lockedCountry = !staff && user?.country ? user.country : "";
  const [selectedCountry, setCountry] = useState(saved?.selectedCountry ?? (staff ? initialCountry : ""));
  const country = lockedCountry || selectedCountry || shopping.country || user?.country || "Haiti";
  const [city, setCity] = useState(saved?.city ?? "");
  const [category, setCategory] = useState(saved?.category ?? initialCategory);
  const [supplier, setSupplier] = useState(saved?.supplier ?? "");
  const [warehouse, setWarehouse] = useState(saved?.warehouse ?? "");
  const [minPrice, setMinPrice] = useState(saved?.minPrice ?? "");
  const [maxPrice, setMaxPrice] = useState(saved?.maxPrice ?? "");
  const [maxMoq, setMaxMoq] = useState(saved?.maxMoq ?? "");
  const [inStockOnly, setInStockOnly] = useState(saved?.inStockOnly ?? false);
  const cities = citiesFor(country);

  useEffect(() => {
    visit.save({ search: {
      q, submitted, selectedCountry, city, category, supplier, warehouse,
      minPrice, maxPrice, maxMoq, inStockOnly,
    } });
  }, [visit, q, submitted, selectedCountry, city, category, supplier, warehouse,
    minPrice, maxPrice, maxMoq, inStockOnly]);

  const filters = {
    q: submitted.trim() || undefined,
    country,
    city: cities.includes(city) ? city : undefined,
    category: category || undefined,
    supplier: supplier.trim() || undefined,
    warehouse: warehouse.trim() || undefined,
    minPrice: minPrice.trim() ? Number(minPrice.replace(",", ".")) : undefined,
    maxPrice: maxPrice.trim() ? Number(maxPrice.replace(",", ".")) : undefined,
    maxMoq: maxMoq.trim() ? Number(maxMoq) : undefined,
    inStockOnly,
    limit: 40,
  };
  // Include the raw numeric input in the key: JSON serializes NaN as null.
  const search = useInfiniteQuery({
    queryKey: ["wholesale-search", user?.id, filters, minPrice, maxPrice, maxMoq],
    enabled: !authLoading,
    initialPageParam: 0,
    queryFn: ({ pageParam, signal }) =>
      fetchVisibleWholesaleProductsPage({ ...filters, offset: pageParam }, signal),
    getNextPageParam: (last, _pages, lastPageParam) => {
      const next = last.pagination.offset + last.pagination.limit;
      return last.pagination.hasMore && next > lastPageParam && last.pagination.limit > 0 && Number.isSafeInteger(next)
        ? next : undefined;
    },
    retry: false,
  });
  const filtered = Array.from(new Map(
    (search.data?.pages.flatMap((page) => page.products) ?? []).map((p) => [p.id, p]),
  ).values());
  const loading = search.isPending;
  const error = search.error?.message;
  useWholesaleVisitScroll(visit, !loading);

  function changeCountry(next: string) {
    if (lockedCountry) return;
    setCountry(next);
    setCity("");
    shopping.setGuestCountry(next);
  }

  return (
    <WholesalePageGate>
      <WholesaleShell
        title={t("wholesale.searchTitle", { defaultValue: "Search wholesale" })}
        dense
        searchValue={q}
        onSearchChange={setQ}
        onSearchSubmit={(next) => {
          setQ(next);
          setSubmitted(next.trim());
        }}
        country={country || undefined}
        onCountryChange={changeCountry}
      >
        <div className="grid items-start gap-4 lg:grid-cols-[224px_minmax(0,1fr)]">
        <aside className="grid min-w-0 gap-2 rounded-2xl border bg-white p-3 sm:grid-cols-2 lg:grid-cols-1 [&>*]:min-w-0">
          <h2 className="col-span-full font-bold text-[#005C40]">{t("wholesale.catalogFilters")}</h2>
          <select
            value={country}
            disabled={Boolean(lockedCountry)}
            onChange={(e) => changeCountry(e.target.value)}
            className="h-10 rounded-xl border border-border bg-white px-3 text-sm dark:bg-[hsl(152,16%,12%)]"
            data-testid="wholesale-filter-country"
          >
            {SUPPORTED_COUNTRIES.map((c) => (
              <option key={c} value={c}>
                {COUNTRY_FLAGS[c] ? `${COUNTRY_FLAGS[c]} ` : ""}
                {c}
              </option>
            ))}
          </select>
          <select
            value={cities.includes(city) ? city : ""}
            onChange={(e) => setCity(e.target.value)}
            disabled={!country}
            className="h-10 rounded-xl border border-border bg-white px-3 text-sm disabled:opacity-50 dark:bg-[hsl(152,16%,12%)]"
            data-testid="wholesale-filter-city"
          >
            <option value="">{t("wholesale.allCities", { defaultValue: "All cities" })}</option>
            {cities.map((c) => (
              <option key={c} value={c}>
                {c}
              </option>
            ))}
          </select>
          <select
            value={category}
            onChange={(e) => setCategory(e.target.value)}
            className="h-10 rounded-xl border border-border bg-white px-3 text-sm dark:bg-[hsl(152,16%,12%)]"
            data-testid="wholesale-filter-category"
          >
            <option value="">{t("wholesale.allCategories", { defaultValue: "All categories" })}</option>
            {WHOLESALE_CATEGORIES.map((c) => (
              <option key={c.slug} value={c.slug}>
                {copy(c.slug)}
              </option>
            ))}
          </select>
          <label className="flex items-center gap-2 rounded-xl border border-border bg-white px-3 text-sm font-semibold dark:bg-[hsl(152,16%,12%)]">
            <input
              type="checkbox"
              checked={inStockOnly}
              onChange={(e) => setInStockOnly(e.target.checked)}
            />
            {t("wholesale.inStockOnly", { defaultValue: "In stock only" })}
          </label>
          <input
            value={supplier}
            onChange={(e) => setSupplier(e.target.value)}
            placeholder={t("wholesale.filterSupplier", { defaultValue: "Supplier name" })}
            className="h-10 rounded-xl border border-border bg-white px-3 text-sm dark:bg-[hsl(152,16%,12%)]"
            data-testid="wholesale-filter-supplier"
          />
          <input
            value={warehouse}
            onChange={(e) => setWarehouse(e.target.value)}
            placeholder={t("wholesale.filterWarehouse", { defaultValue: "Warehouse name" })}
            className="h-10 rounded-xl border border-border bg-white px-3 text-sm dark:bg-[hsl(152,16%,12%)]"
            data-testid="wholesale-filter-warehouse"
          />
          <input
            value={minPrice}
            onChange={(e) => setMinPrice(e.target.value)}
            placeholder={t("wholesale.minPrice", { defaultValue: "Min price" })}
            inputMode="decimal"
            className="h-10 rounded-xl border border-border bg-white px-3 text-sm dark:bg-[hsl(152,16%,12%)]"
          />
          <input
            value={maxPrice}
            onChange={(e) => setMaxPrice(e.target.value)}
            placeholder={t("wholesale.maxPrice", { defaultValue: "Max price" })}
            inputMode="decimal"
            className="h-10 rounded-xl border border-border bg-white px-3 text-sm dark:bg-[hsl(152,16%,12%)]"
          />
          <input
            value={maxMoq}
            onChange={(e) => setMaxMoq(e.target.value)}
            placeholder={t("wholesale.maxMoq", { defaultValue: "Max MOQ" })}
            inputMode="numeric"
            className="h-10 rounded-xl border border-border bg-white px-3 text-sm dark:bg-[hsl(152,16%,12%)]"
          />
        </aside>
        <div className="min-w-0">
        {error ? (
          <div role="alert" className="mb-3 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700">
            {error}
            <button type="button" className="ml-2 font-semibold underline" onClick={() => void search.refetch()}>
              {t("wholesale.wholesale_retry", { defaultValue: "Retry" })}
            </button>
          </div>
        ) : null}
        {loading ? (
          <div className="fw-product-grid">
            {Array.from({ length: 8 }).map((_, i) => (
              <div key={i} className="h-48 animate-pulse rounded-xl bg-muted/70" />
            ))}
          </div>
        ) : error && !filtered.length ? null : filtered.length === 0 && !search.hasNextPage ? (
          <WholesaleEmpty
            title={t("wholesale.noSearchResults", { defaultValue: "No matching products" })}
            body={t("wholesale.noSearchResultsBody", {
              defaultValue: "Try another keyword or browse categories.",
            })}
          />
        ) : (
          <>
            <p className="mb-2 text-xs text-muted-foreground">
              {t("wholesale.products")} · {filtered.length}
            </p>
            <div className="fw-product-grid">
              {filtered.map((p) => (
                <WholesaleProductCard key={p.id} product={p} compact className="h-full w-full" />
              ))}
            </div>
          </>
        )}
        {search.hasNextPage && (
          <button type="button" data-testid="wholesale-search-load-more"
            disabled={search.isFetching}
            onClick={() => void search.fetchNextPage()}
            className="mt-4 min-h-11 w-full rounded-xl border border-[#005C40] bg-white px-4 font-bold text-[#005C40] disabled:opacity-50">
            {search.isFetchingNextPage ? "…" : t("wholesale.moreProducts")}
          </button>
        )}
        </div>
        </div>
      </WholesaleShell>
    </WholesalePageGate>
  );
}
