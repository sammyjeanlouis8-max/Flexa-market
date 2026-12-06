import { useEffect, useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import { Search } from "lucide-react";
import { WholesalePageGate } from "@/components/wholesale/WholesalePageGate";
import { WholesaleProductCard } from "@/components/wholesale/WholesaleProductCard";
import {
  WholesaleEmpty,
  WholesaleShell,
} from "@/components/wholesale/WholesaleShell";
import { SUPPORTED_COUNTRIES, COUNTRY_FLAGS, citiesFor } from "@/lib/countries";
import { WHOLESALE_CATEGORIES } from "@/lib/wholesaleCategories";
import {
  fetchWholesaleProducts,
  type WholesaleProduct,
} from "@/lib/wholesaleApi";

function readInitialQuery(): string {
  if (typeof window === "undefined") return "";
  return new URLSearchParams(window.location.search).get("q")?.trim() || "";
}

export default function WholesaleSearch() {
  const { t } = useTranslation();
  const initialQ = readInitialQuery();
  const [q, setQ] = useState(initialQ);
  const [submitted, setSubmitted] = useState(initialQ);
  const [country, setCountry] = useState("");
  const [city, setCity] = useState("");
  const [category, setCategory] = useState("");
  const [supplier, setSupplier] = useState("");
  const [warehouse, setWarehouse] = useState("");
  const [minPrice, setMinPrice] = useState("");
  const [maxPrice, setMaxPrice] = useState("");
  const [maxMoq, setMaxMoq] = useState("");
  const [inStockOnly, setInStockOnly] = useState(false);
  const [products, setProducts] = useState<WholesaleProduct[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const cities = country ? citiesFor(country) : [];

  useEffect(() => {
    // Auto-run when arriving with ?q= from desktop chrome search.
    if (initialQ) setSubmitted(initialQ);
  }, [initialQ]);

  useEffect(() => {
    if (!submitted && !country && !category) {
      setProducts([]);
      return;
    }
    let cancelled = false;
    setLoading(true);
    fetchWholesaleProducts({
      q: submitted || undefined,
      country: country || undefined,
      category: category || undefined,
      limit: 80,
    })
      .then((rows) => {
        if (!cancelled) {
          // Deduplicate by product id (API join safety).
          const seen = new Set<number>();
          const unique = rows.filter((p) => {
            if (seen.has(p.id)) return false;
            seen.add(p.id);
            return true;
          });
          setProducts(unique);
          setError(null);
        }
      })
      .catch((err: Error) => {
        if (!cancelled) {
          setProducts([]);
          setError(err.message);
        }
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [submitted, country, category]);

  const filtered = useMemo(() => {
    const supplierQ = supplier.trim().toLowerCase();
    const warehouseQ = warehouse.trim().toLowerCase();
    const cityQ = city.trim().toLowerCase();
    return products.filter((p) => {
      const minP = minPrice.trim() ? Number(minPrice) : null;
      const maxP = maxPrice.trim() ? Number(maxPrice) : null;
      const moq = maxMoq.trim() ? Number(maxMoq) : null;
      if (minP != null && Number.isFinite(minP) && p.unitPrice < minP) return false;
      if (maxP != null && Number.isFinite(maxP) && p.unitPrice > maxP) return false;
      if (moq != null && Number.isFinite(moq) && p.minOrderQty > moq) return false;
      if (inStockOnly) {
        if (p.stockVisible === false || p.stockQuantity == null || p.stockQuantity <= 0) return false;
      }
      if (cityQ) {
        const place = `${p.warehouseCity || ""} ${p.city || ""}`.toLowerCase();
        if (!place.includes(cityQ)) return false;
      }
      if (supplierQ) {
        const name = (p.sellerName || "").toLowerCase();
        if (!name.includes(supplierQ)) return false;
      }
      if (warehouseQ) {
        const wh = `${p.warehouseName || ""} ${p.warehouse?.name || ""}`.toLowerCase();
        if (!wh.includes(warehouseQ)) return false;
      }
      return true;
    });
  }, [products, minPrice, maxPrice, maxMoq, inStockOnly, city, supplier, warehouse]);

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
        onCountryChange={(c) => {
          setCountry(c);
          setCity("");
        }}
      >
        <form
          className="relative mb-3"
          onSubmit={(e) => {
            e.preventDefault();
            setSubmitted(q.trim());
          }}
        >
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
          <input
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder={t("wholesale.searchPlaceholder", {
              defaultValue: "Search products, suppliers, or warehouses…",
            })}
            className="h-11 w-full rounded-full border border-border bg-white pl-9 pr-3 text-sm dark:bg-[hsl(152,16%,12%)]"
            data-testid="wholesale-search-page"
          />
        </form>

        <div className="mb-4 grid gap-2 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
          <select
            value={country}
            onChange={(e) => {
              setCountry(e.target.value);
              setCity("");
            }}
            className="h-10 rounded-xl border border-border bg-white px-3 text-sm dark:bg-[hsl(152,16%,12%)]"
            data-testid="wholesale-filter-country"
          >
            <option value="">{t("wholesale.allCountries", { defaultValue: "All countries" })}</option>
            {SUPPORTED_COUNTRIES.map((c) => (
              <option key={c} value={c}>
                {COUNTRY_FLAGS[c] ? `${COUNTRY_FLAGS[c]} ` : ""}
                {c}
              </option>
            ))}
          </select>
          <select
            value={city}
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
                {c.name}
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
        </div>

        {error ? (
          <p className="mb-3 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700">{error}</p>
        ) : null}
        {loading ? (
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-6 xl:grid-cols-8">
            {Array.from({ length: 8 }).map((_, i) => (
              <div key={i} className="h-48 animate-pulse rounded-xl bg-muted/70" />
            ))}
          </div>
        ) : !submitted && !country && !category ? (
          <WholesaleEmpty
            title={t("wholesale.searchHintTitle", { defaultValue: "Search verified depot stock" })}
            body={t("wholesale.searchHintBody", {
              defaultValue: "Search by product, supplier, or warehouse. Results are live — never demo catalogs.",
            })}
          />
        ) : filtered.length === 0 ? (
          <WholesaleEmpty
            title={t("wholesale.noSearchResults", { defaultValue: "No matching products" })}
            body={t("wholesale.noSearchResultsBody", {
              defaultValue: "Try another keyword or browse categories.",
            })}
          />
        ) : (
          <>
            <p className="mb-2 text-xs text-muted-foreground">
              {filtered.length} results · chat only · country-isolated catalog
            </p>
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-6 xl:grid-cols-8">
              {filtered.map((p) => (
                <WholesaleProductCard key={p.id} product={p} compact />
              ))}
            </div>
          </>
        )}
      </WholesaleShell>
    </WholesalePageGate>
  );
}
