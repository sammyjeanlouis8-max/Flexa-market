import { useWholesaleVisit } from "@/lib/wholesaleHistory";
import { useEffect, useMemo, useState } from "react";
import { useInfiniteQuery } from "@tanstack/react-query";
import { Link, useLocation } from "wouter";
import { useTranslation } from "react-i18next";
import {
  Package,
  Grid2X2,
  Coffee,
  Sun,
  Shirt,
  Droplet,
  Smartphone,
  House,
  Hammer,
  Truck,
  Settings,
  Box,
  Book,
  Heart,
  Utensils,
  SlidersHorizontal,
} from "lucide-react";
import { useAuth } from "@/contexts/auth";
import { useShoppingLocation } from "@/contexts/shopping-location";
import { WholesaleProductCard } from "@/components/wholesale/WholesaleProductCard";
import { FavoriteButton } from "@/components/wholesale/WholesaleProductActions";
import { WholesalePageGate } from "@/components/wholesale/WholesalePageGate";
import { WholesaleEmpty, WholesaleShell } from "@/components/wholesale/WholesaleShell";
import { AlibabaManufacturerCard, AlibabaTopMakers, AlibabaSearchBar, AlibabaModeTabs } from "@/components/wholesale/alibaba/AlibabaChrome";
import { partitionWholesaleHomeFeed } from "@/lib/wholesaleHomeFeed";
import { WHOLESALE_CATEGORIES } from "@/lib/wholesaleCategories";
import { canAccessWholesaleAdmin } from "@/lib/wholesaleAccess";
import { SUPPORTED_COUNTRIES } from "@/lib/countries";
import { catalogText } from "../../../../lib/wholesale/catalog";

const categoryIcons: Record<string, typeof Box> = {
  all: Grid2X2,
  "food-beverages": Coffee,
  "agriculture-fresh": Sun,
  "clothing-footwear": Shirt,
  "beauty-personal-care": Droplet,
  "electronics-accessories": Smartphone,
  "household-cleaning": House,
  "construction-hardware": Hammer,
  "automotive-parts": Truck,
  "industrial-equipment": Settings,
  "packaging-supplies": Box,
  "office-school": Book,
  "health-medical": Heart,
  "restaurant-supplies": Utensils,
};
import { ALIBABA } from "@/lib/alibabaWholesaleTheme";
import { fetchVisibleWholesaleProductsPage } from "@/lib/wholesaleApi";
import {
  readWholesaleNavContext,
  restoreWholesaleScroll,
  wholesaleScrollOffset,
  saveWholesaleNavContext,
} from "@/lib/wholesaleNavContext";

function FlexaWholesaleCatalog() {
  const { t, i18n } = useTranslation();
  const copy = catalogText(i18n.language);
  const [category, setCategory] = useState("all");
  const { user, isLoading: authLoading } = useAuth();
  const shopping = useShoppingLocation();
  const [, setLocation] = useLocation();
  const restored = typeof window !== "undefined" ? readWholesaleNavContext() : null;
  const [q, setQ] = useState(restored?.q ?? "");
  const staff = canAccessWholesaleAdmin(user) || user?.role === "moderator";
  const [market, setCountry] = useState(restored?.country || shopping.country || "");
  const country = (!staff && user?.country) || market || shopping.country || user?.country || "Haiti";
  const [query, setQuery] = useState(q.trim());
  useEffect(() => {
    const timer = window.setTimeout(() => setQuery(q.trim()), 250);
    return () => window.clearTimeout(timer);
  }, [q]);
  const catalog = useInfiniteQuery({
    queryKey: ["wholesale-home", user?.id, country, category, query],
    enabled: !authLoading,
    initialPageParam: 0,
    queryFn: ({ pageParam, signal }) => fetchVisibleWholesaleProductsPage({
      q: query || undefined, category: category === "all" ? undefined : category,
      country, limit: 24, offset: pageParam,
    }, signal),
    getNextPageParam: (last, _pages, previous) => {
      const next = last.pagination.offset + last.pagination.limit;
      return last.pagination.hasMore && Number.isSafeInteger(next) && next > previous ? next : undefined;
    },
    retry: false,
  });
  const products = useMemo(() => Array.from(new Map(
    (catalog.data?.pages.flatMap(page => page.products) ?? []).map(p => [p.id, p])
  ).values()), [catalog.data]);
  const loading = authLoading || catalog.isPending || query !== q.trim();
  const error = catalog.error?.message;
  const visit = useWholesaleVisit(`home:${user?.id}:${country}`, !loading);
  const filterHref = (queryText: string) => {
    const params = new URLSearchParams();
    if (queryText.trim()) params.set("q", queryText.trim());
    if (category !== "all") params.set("category", category);
    if (staff && country) params.set("country", country);
    return `/wholesale/search${params.size ? "?" + params.toString() : ""}`;
  };

  useEffect(() => {
    const ctx = readWholesaleNavContext();
    if (visit.saved.y == null && ctx && (ctx.path === "/wholesale" || ctx.path.startsWith("/wholesale?"))) {
      restoreWholesaleScroll(ctx);
    }
  }, [loading, visit]);

  useEffect(() => {
    saveWholesaleNavContext({
      path: `/wholesale${
        q || country
          ? `?${new URLSearchParams({
              ...(q ? { q } : {}),
              ...(country ? { country } : {}),
            }).toString()}`
          : ""
      }`,
      q,
      country,
      scrollY: wholesaleScrollOffset(),
    });
  }, [q, country]);

  const { featured, topMakers, feedMakers } = useMemo(
    () => partitionWholesaleHomeFeed(products, { featuredLimit: products.length }),
    [products],
  );

  return (
    <WholesaleShell
      hideChips
      homeCatalog
      dense
      alibabaBrowse
      searchValue={q}
      onSearchChange={setQ}
      onSearchSubmit={(next) => {
        setQ(next);
        setLocation(filterHref(next));
      }}
      country={country}
      onCountryChange={(c) => {
        setCountry(c);
        shopping.setGuestCountry(c);
      }}
    >
      <section className="px-3 pt-3 lg:rounded-xl lg:px-0">
        {staff && (
          <select
            aria-label={copy("country")}
            value={country}
            onChange={(e) => {
              setCountry(e.target.value);
              shopping.setGuestCountry(e.target.value);
            }}
            className="mb-3 min-h-11 max-w-full rounded-lg border px-3 text-sm lg:hidden"
          >
            {SUPPORTED_COUNTRIES.map((name) => (
              <option key={name}>{name}</option>
            ))}
          </select>
        )}
        <div
            data-testid="wholesale-alibaba-hero"
            className="flex items-center justify-between gap-4 rounded-2xl bg-[#005C40] p-4 text-white lg:px-7"
          >
            <div>
              <h2 className="text-lg font-semibold leading-tight lg:text-2xl">{copy("homeHeadline")}</h2>
              <p className="mt-1 text-sm text-emerald-50">{copy("intro")}</p>
            </div>
            <Package aria-hidden className="size-12 shrink-0 text-emerald-200" strokeWidth={1.4} />
          </div>
        <div data-testid="alibaba-page-frame" className="mt-3 lg:hidden">
          <AlibabaSearchBar value={q} onChange={setQ} placeholder={copy("search")}
            onSubmit={next => setLocation(filterHref(next))} className="min-h-11 !rounded-2xl" />
          <AlibabaModeTabs className="!px-0" />
        </div>
        <div className="flex gap-2 overflow-x-auto py-3">
          {["all", ...WHOLESALE_CATEGORIES.map((c) => c.slug)].map((slug) => {
            const Icon = categoryIcons[slug] || Box;
            return (
              <button
                key={slug}
                aria-pressed={category === slug}
                onClick={() => setCategory(slug)}
                className="flex min-h-11 shrink-0 items-center gap-2 rounded-full border border-slate-200 bg-white px-3 text-sm font-semibold text-[#005C40] aria-pressed:bg-[#005C40] aria-pressed:text-white"
              >
                <Icon size={17} />
                {copy(slug)}
              </button>
            );
          })}
          <Link href="/wholesale/categories" className="inline-flex min-h-11 shrink-0 items-center gap-2 rounded-full border border-slate-200 bg-white px-3 text-sm font-semibold text-[#005C40]">{copy("categories")}</Link>
        </div>
      </section>
      {error ? (
        <p role="alert" className="mx-3 mb-3 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700 lg:mx-0">
          {navigator.onLine ? copy("failed") : copy("offline")}{" "}
          <button className="min-h-11 underline" onClick={() => void catalog.refetch()}>
            {copy("retry")}
          </button>
        </p>
      ) : null}

      {/* Featured product grid (Alibaba top row) */}
      <section
        className="px-3 pb-4 pt-1 lg:px-0 lg:rounded-xl"
        aria-busy={loading}
        data-testid="wholesale-featured-products"
      >
        <div className="mb-3 flex items-end justify-between gap-3">
          <h2 className="text-lg font-extrabold text-slate-900 lg:text-xl">
            {copy("offers")}
          </h2>
          <Link
            href={filterHref(q)}
            className="inline-flex min-h-11 items-center gap-2 rounded-full bg-emerald-50 px-3 text-sm font-bold text-[#005C40]"
          >
            <SlidersHorizontal size={16} /> {copy("filters")}
          </Link>
        </div>
        {loading ? (
          <div className="fw-product-grid">
            {Array.from({ length: 8 }).map((_, i) => (
              <div
                key={i}
                className="aspect-square animate-pulse rounded-md bg-[#F0F0F0] md:rounded-[10px]"
              />
            ))}
          </div>
        ) : error ? null : featured.length === 0 ? (
          <WholesaleEmpty
            title={t("wholesale.noProducts", { defaultValue: "No wholesale products yet" })}
            body={t("wholesale.noProductsBody", {
              defaultValue: "Sellers can list bulk inventory from Seller tools.",
            })}
            action={
              <Link
                href="/wholesale/seller/onboarding"
                className="inline-flex rounded-full px-4 py-2.5 text-sm font-bold text-white"
                style={{ background: ALIBABA.orange }}
              >
                {t("wholesale.startSelling", { defaultValue: "Start selling" })}
              </Link>
            }
          />
        ) : (
          <div className="fw-product-grid">
            {featured.map((p) => (
              <div key={p.id} className="relative flex min-w-0 flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white">
                <WholesaleProductCard product={p} compact home className="flex-1 !border-0 !shadow-none" />
                <Link href={`/wholesale/stores/${p.sellerId}`} className="mx-3 flex min-h-11 items-center gap-2 border-t border-slate-200 text-xs font-semibold text-[#005C40]" aria-label={copy("store") + ": " + (p.sellerName || "")}>
                  <Package size={15} className="shrink-0" />
                  <span className="flex-1 truncate">{p.sellerName || copy("suppliers")}{p.warehouse?.verificationStatus === "verified" ? " ✓" : ""}</span>
                  <span aria-hidden>›</span>
                </Link>
                <div className="absolute right-2 top-2">
                  <FavoriteButton product={p} compact />
                </div>
              </div>
            ))}
          </div>
        )}
        {catalog.hasNextPage && !loading && !error ? (
          <button type="button" disabled={catalog.isFetchingNextPage} onClick={() => void catalog.fetchNextPage()} className="mx-auto mt-4 block min-h-11 rounded-full border border-emerald-200 bg-white px-5 text-sm font-semibold text-[#005C40]">
            {catalog.isFetchingNextPage ? "…" : copy("more")}
          </button>
        ) : null}
      </section>

      <AlibabaTopMakers items={topMakers} />

      {/* Manufacturer feed — sellers/products not already shown above */}
      {loading || feedMakers.length > 0 ? (
        <section data-testid="wholesale-manufacturer-feed">
          <div className="flex items-center justify-between bg-white px-3 py-3 lg:rounded-t-xl">
            <h2 className="text-[15px] font-semibold text-[#222]">
              {t("wholesale.manufacturersNearYou", {
                defaultValue: "Manufacturers for you",
              })}
            </h2>
            <Link
              href="/wholesale/warehouses"
              className="text-[12px] font-bold"
              style={{ color: ALIBABA.orange }}
            >
              {t("common.seeAll", { defaultValue: "See all" })}
            </Link>
          </div>
          {loading ? (
            <div className="space-y-2 bg-white px-3 pb-4">
              {Array.from({ length: 3 }).map((_, i) => (
                <div key={i} className="h-40 animate-pulse rounded-lg bg-[#F3F3F3]" />
              ))}
            </div>
          ) : (
            <div className="overflow-hidden bg-white lg:rounded-b-xl lg:border lg:border-t-0 lg:border-[#F0F0F0]">
              {feedMakers.map((m) => (
                <AlibabaManufacturerCard key={m.sellerId} item={m} />
              ))}
            </div>
          )}
        </section>
      ) : null}
    </WholesaleShell>
  );
}

export default function FlexaWholesale() {
  return (
    <WholesalePageGate>
      <FlexaWholesaleCatalog />
    </WholesalePageGate>
  );
}
