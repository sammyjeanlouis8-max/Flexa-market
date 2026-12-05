import { useEffect, useMemo, useState } from "react";
import { Link, useLocation } from "wouter";
import { useTranslation } from "react-i18next";
import {
  Building2,
  HelpCircle,
  Info,
  Plus,
  Search,
  Tag,
} from "lucide-react";
import { useAuth } from "@/contexts/auth";
import { WholesaleHeroBanner } from "@/components/wholesale/WholesaleHeroBanner";
import { WholesalePageGate } from "@/components/wholesale/WholesalePageGate";
import { WholesaleProductCard } from "@/components/wholesale/WholesaleProductCard";
import { WholesaleEmpty, WholesaleShell } from "@/components/wholesale/WholesaleShell";
import { SUPPORTED_COUNTRIES, COUNTRY_FLAGS } from "@/lib/countries";
import { WHOLESALE_CATEGORIES } from "@/lib/wholesaleCategories";
import {
  fetchWholesaleProducts,
  type WholesaleProduct,
} from "@/lib/wholesaleApi";
import {
  readWholesaleNavContext,
  restoreWholesaleScroll,
  saveWholesaleNavContext,
} from "@/lib/wholesaleNavContext";

function FlexaWholesaleCatalog() {
  const { t } = useTranslation();
  const { user } = useAuth();
  const [, setLocation] = useLocation();
  const restored = typeof window !== "undefined" ? readWholesaleNavContext() : null;
  const [q, setQ] = useState(restored?.q ?? "");
  const [country, setCountry] = useState(restored?.country ?? user?.country ?? "");
  const [category, setCategory] = useState(restored?.category ?? "");
  const [minPrice, setMinPrice] = useState("");
  const [maxPrice, setMaxPrice] = useState("");
  const [minMoq, setMinMoq] = useState("");
  const [inStockOnly, setInStockOnly] = useState(false);
  const [filtersOpen, setFiltersOpen] = useState(false);
  const [products, setProducts] = useState<WholesaleProduct[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (user?.country && !country) setCountry(user.country);
  }, [user?.country, country]);

  useEffect(() => {
    const ctx = readWholesaleNavContext();
    if (ctx && (ctx.path === "/wholesale" || ctx.path.startsWith("/wholesale?"))) {
      restoreWholesaleScroll(ctx);
    }
  }, [loading]);

  useEffect(() => {
    saveWholesaleNavContext({
      path: `/wholesale${q || country || category ? `?${new URLSearchParams({
        ...(q ? { q } : {}),
        ...(country ? { country } : {}),
        ...(category ? { category } : {}),
      }).toString()}` : ""}`,
      q,
      country,
      category,
      scrollY: typeof window !== "undefined" ? window.scrollY : 0,
    });
  }, [q, country, category]);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    fetchWholesaleProducts({
      q: q.trim() || undefined,
      country: country || undefined,
      category: category || undefined,
      limit: 60,
    })
      .then((list) => {
        if (!cancelled) {
          setProducts(list);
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
  }, [q, country, category]);

  const filtered = useMemo(() => {
    return products.filter((p) => {
      const minP = minPrice.trim() ? Number(minPrice) : null;
      const maxP = maxPrice.trim() ? Number(maxPrice) : null;
      const moq = minMoq.trim() ? Number(minMoq) : null;
      if (minP != null && Number.isFinite(minP) && p.unitPrice < minP) return false;
      if (maxP != null && Number.isFinite(maxP) && p.unitPrice > maxP) return false;
      if (moq != null && Number.isFinite(moq) && p.minOrderQty > moq) return false;
      if (inStockOnly) {
        if (p.stockVisible === false || p.stockQuantity == null || p.stockQuantity <= 0) return false;
      }
      return true;
    });
  }, [products, minPrice, maxPrice, minMoq, inStockOnly]);

  const leadText = country
    ? t("wholesale.countryLead", {
        defaultValue: "Wholesale only — chat with verified vendors in {{country}} who stock a warehouse.",
        country,
      })
    : t("wholesale.tagline", {
        defaultValue: "Wholesale only — chat with verified vendors in your country who stock a warehouse.",
      });

  return (
    <WholesaleShell
      actions={
        <Link
          href="/wholesale/seller"
          className="inline-flex items-center gap-1.5 rounded-full bg-white px-3 py-2 text-[12px] font-bold text-[hsl(152,65%,18%)]"
          data-testid="wholesale-add-cta"
        >
          <Plus className="h-3.5 w-3.5" />
          {t("wholesale.sellCta", { defaultValue: "Sell Wholesale" })}
        </Link>
      }
    >
      <WholesaleHeroBanner />

      <p className="mb-3 text-center text-[12px] text-muted-foreground">{leadText}</p>

      <div className="mb-3 flex gap-2 overflow-x-auto pb-1">
        {[
          { href: "/wholesale/categories", label: t("wholesale.categoriesTitle", { defaultValue: "Categories" }), icon: Tag },
          { href: "/wholesale/warehouses", label: t("wholesale.depotsTitle", { defaultValue: "Warehouses & Depots" }), icon: Building2 },
          { href: "/wholesale/search", label: t("wholesale.searchTitle", { defaultValue: "Search" }), icon: Search },
          { href: "/wholesale/help", label: t("wholesale.helpTitle", { defaultValue: "How it works" }), icon: HelpCircle },
          {
            href: country ? `/wholesale/country/${encodeURIComponent(country)}` : "/wholesale/country/Haiti",
            label: country
              ? `${COUNTRY_FLAGS[country] ? `${COUNTRY_FLAGS[country]} ` : ""}${country}`
              : "🇭🇹 Haiti",
            icon: Info,
          },
        ].map((l) => {
          const Icon = l.icon;
          return (
            <Link
              key={l.href + l.label}
              href={l.href}
              className="inline-flex shrink-0 items-center gap-1.5 rounded-full border border-border/70 bg-white px-3 py-1.5 text-[12px] font-semibold dark:bg-[hsl(152,16%,12%)]"
            >
              <Icon className="h-3.5 w-3.5 text-[hsl(152,45%,32%)]" />
              {l.label}
            </Link>
          );
        })}
      </div>

      <div className="mb-3 relative">
        <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
        <input
          value={q}
          onChange={(e) => setQ(e.target.value)}
          placeholder={t("wholesale.searchPlaceholder", {
            defaultValue: "Search wholesale products…",
          })}
          className="h-12 w-full rounded-full border border-border bg-white pl-9 pr-3 text-sm outline-none ring-[hsl(152,55%,35%)] focus:ring-2 dark:bg-[hsl(152,16%,12%)]"
          data-testid="wholesale-search"
        />
      </div>

      <div className="mb-4 flex flex-wrap items-center gap-2">
        <select
          value={country}
          onChange={(e) => setCountry(e.target.value)}
          className="h-10 rounded-full border border-border bg-white px-3 text-sm dark:bg-[hsl(152,16%,12%)]"
          data-testid="wholesale-country-filter"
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
          value={category}
          onChange={(e) => setCategory(e.target.value)}
          className="h-10 rounded-full border border-border bg-white px-3 text-sm dark:bg-[hsl(152,16%,12%)]"
          data-testid="wholesale-category-filter"
        >
          <option value="">{t("wholesale.allCategories", { defaultValue: "All categories" })}</option>
          {WHOLESALE_CATEGORIES.map((c) => (
            <option key={c.slug} value={c.slug}>
              {c.name}
            </option>
          ))}
        </select>
        <button
          type="button"
          onClick={() => setFiltersOpen((v) => !v)}
          className="h-10 rounded-full border border-border bg-white px-3 text-sm font-semibold dark:bg-[hsl(152,16%,12%)]"
          data-testid="wholesale-more-filters"
        >
          {filtersOpen
            ? t("wholesale.hideFilters", { defaultValue: "Hide filters" })
            : t("wholesale.moreFilters", { defaultValue: "Price · MOQ · Stock" })}
        </button>
      </div>

      {filtersOpen ? (
        <div className="mb-4 grid gap-2 rounded-2xl border border-border/70 bg-white p-3 sm:grid-cols-4 dark:bg-[hsl(152,16%,12%)]">
          <label className="text-xs font-semibold text-muted-foreground">
            {t("wholesale.minPrice", { defaultValue: "Min price" })}
            <input
              value={minPrice}
              onChange={(e) => setMinPrice(e.target.value)}
              inputMode="decimal"
              className="mt-1 h-10 w-full rounded-xl border border-border bg-background px-3 text-sm"
            />
          </label>
          <label className="text-xs font-semibold text-muted-foreground">
            {t("wholesale.maxPrice", { defaultValue: "Max price" })}
            <input
              value={maxPrice}
              onChange={(e) => setMaxPrice(e.target.value)}
              inputMode="decimal"
              className="mt-1 h-10 w-full rounded-xl border border-border bg-background px-3 text-sm"
            />
          </label>
          <label className="text-xs font-semibold text-muted-foreground">
            {t("wholesale.maxMoq", { defaultValue: "Max MOQ" })}
            <input
              value={minMoq}
              onChange={(e) => setMinMoq(e.target.value)}
              inputMode="numeric"
              className="mt-1 h-10 w-full rounded-xl border border-border bg-background px-3 text-sm"
            />
          </label>
          <label className="flex items-end gap-2 pb-2 text-sm font-semibold">
            <input
              type="checkbox"
              checked={inStockOnly}
              onChange={(e) => setInStockOnly(e.target.checked)}
              className="h-4 w-4"
            />
            {t("wholesale.inStockOnly", { defaultValue: "In stock only" })}
          </label>
        </div>
      ) : null}

      {error && (
        <p className="mb-3 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700 dark:border-red-900/40 dark:bg-red-950/30 dark:text-red-300">
          {error}
        </p>
      )}

      {loading ? (
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
          {Array.from({ length: 6 }).map((_, i) => (
            <div key={i} className="h-56 animate-pulse rounded-2xl bg-muted/70" />
          ))}
        </div>
      ) : filtered.length === 0 ? (
        <WholesaleEmpty
          title={t("wholesale.emptyTitle", { defaultValue: "No wholesale products available yet." })}
          body={t("wholesale.emptyBody", {
            defaultValue: "Live depot stock will appear here. Demo catalogs are never shown.",
          })}
          action={
            <Link
              href="/wholesale/seller"
              className="inline-flex items-center gap-1.5 rounded-xl bg-[hsl(152,55%,28%)] px-4 py-2.5 text-sm font-semibold text-white"
            >
              <Plus className="h-4 w-4" />
              {t("wholesale.createFirst", { defaultValue: "Create wholesale product" })}
            </Link>
          }
        />
      ) : (
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
          {filtered.map((p) => (
            <WholesaleProductCard
              key={p.id}
              product={p}
              onOpen={() => {
                saveWholesaleNavContext({
                  path: `/wholesale/products/${p.id}`,
                  productId: p.id,
                  q,
                  country,
                  category,
                  scrollY: typeof window !== "undefined" ? window.scrollY : 0,
                });
                setLocation(`/wholesale/products/${p.id}`);
              }}
            />
          ))}
        </div>
      )}

      <p className="mt-6 text-center text-[11px] text-muted-foreground">
        {t("wholesale.nativeNote", {
          defaultValue: "Native on Flexa Market · chat-only wholesale · country warehouses",
        })}
      </p>
    </WholesaleShell>
  );
}

/** Public wholesale home — menu entry links here (/wholesale). */
export default function FlexaWholesale() {
  return (
    <WholesalePageGate>
      <FlexaWholesaleCatalog />
    </WholesalePageGate>
  );
}
