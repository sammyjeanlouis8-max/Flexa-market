import { useWholesaleVisit } from "@/lib/wholesaleHistory";
import { useEffect, useMemo, useState } from "react";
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
} from "lucide-react";
import { useAuth } from "@/contexts/auth";
import { useShoppingLocation } from "@/contexts/shopping-location";
import { WholesaleProductCard } from "@/components/wholesale/WholesaleProductCard";
import { FavoriteButton } from "@/components/wholesale/WholesaleProductActions";
import { WholesalePageGate } from "@/components/wholesale/WholesalePageGate";
import { WholesaleEmpty, WholesaleShell } from "@/components/wholesale/WholesaleShell";
import { AlibabaManufacturerCard, AlibabaTopMakers } from "@/components/wholesale/alibaba/AlibabaChrome";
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
import { fetchWholesaleProducts, type WholesaleProduct } from "@/lib/wholesaleApi";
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
  const [retry, setRetry] = useState(0);
  const { user } = useAuth();
  const shopping = useShoppingLocation();
  const [, setLocation] = useLocation();
  const restored = typeof window !== "undefined" ? readWholesaleNavContext() : null;
  const [q, setQ] = useState(restored?.q ?? "");
  const staff = canAccessWholesaleAdmin(user) || user?.role === "moderator";
  const [market, setCountry] = useState(restored?.country || shopping.country || "");
  const country = (!staff && user?.country) || market || shopping.country || user?.country || "Haiti";
  const [products, setProducts] = useState<WholesaleProduct[]>([]);
  const [loading, setLoading] = useState(true);
  const visit = useWholesaleVisit(`home:${user?.id}:${country}`, !loading);
  const [error, setError] = useState<string | null>(null);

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

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setProducts([]);
    setError(null);
    const timer = window.setTimeout(
      () => {
        fetchWholesaleProducts({
          category: category === "all" ? undefined : category,
          q: q.trim() || undefined,
          country: country || undefined,
          limit: 48,
        })
          .then((list) => {
            if (!cancelled) {
              const seen = new Set<number>();
              const unique = list.filter((p) => {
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
      },
      q.trim() ? 250 : 0,
    );
    return () => {
      window.clearTimeout(timer);
      cancelled = true;
    };
  }, [q, country, category, retry, user?.id]);

  const { featured, topMakers, feedMakers } = useMemo(
    () => partitionWholesaleHomeFeed(products, { featuredLimit: products.length }),
    [products],
  );

  return (
    <WholesaleShell
      hideChips
      dense
      alibabaBrowse
      searchValue={q}
      onSearchChange={setQ}
      onSearchSubmit={(next) => {
        setQ(next);
        if (next.trim()) setLocation(`/wholesale/search?q=${encodeURIComponent(next.trim())}`);
      }}
      country={country}
      onCountryChange={(c) => {
        setCountry(c);
        shopping.setGuestCountry(c);
      }}
    >
      <section className="bg-white px-3 pt-3 lg:rounded-xl">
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
        {!q && category === "all" && (
          <div
            data-testid="wholesale-alibaba-hero"
            className="flex items-center justify-between gap-4 rounded-2xl bg-gradient-to-r from-[#004833] to-[#09784F] p-4 text-white lg:px-7"
          >
            <div>
              <h2 className="text-lg font-semibold leading-tight lg:text-2xl">{copy("headline")}</h2>
              <p className="mt-1 text-sm text-emerald-50">{copy("intro")}</p>
            </div>
            <Package aria-hidden className="size-12 shrink-0 text-emerald-200" strokeWidth={1.4} />
          </div>
        )}
        <div className="flex gap-2 overflow-x-auto py-3">
          {["all", ...WHOLESALE_CATEGORIES.map((c) => c.slug)].map((slug) => {
            const Icon = categoryIcons[slug] || Box;
            return (
              <button
                key={slug}
                aria-pressed={category === slug}
                onClick={() => setCategory(slug)}
                className="flex min-h-11 shrink-0 items-center gap-2 rounded-full border border-emerald-100 px-3 text-sm font-medium text-[#005C40] aria-pressed:bg-[#005C40] aria-pressed:text-white"
              >
                <Icon size={17} />
                {copy(slug)}
              </button>
            );
          })}
        </div>
      </section>
      {error ? (
        <p role="alert" className="mx-3 mb-3 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700 lg:mx-0">
          {navigator.onLine ? copy("failed") : copy("offline")}{" "}
          <button className="min-h-11 underline" onClick={() => setRetry((n) => n + 1)}>
            {copy("retry")}
          </button>
        </p>
      ) : null}

      {/* Featured product grid (Alibaba top row) */}
      <section
        className="border-b border-[#F0F0F0] bg-white px-3 py-4 lg:rounded-xl lg:border"
        aria-busy={loading}
        data-testid="wholesale-featured-products"
      >
        <div className="mb-3 flex items-end justify-between gap-3">
          <h2 className="text-[15px] font-semibold text-[#222]">
            {t("wholesale.featuredProducts", { defaultValue: "Featured wholesale products" })}
          </h2>
          <Link
            href="/wholesale/search"
            className="rounded-full border border-[#005C40] px-3 py-1.5 text-sm font-bold text-[#005C40]"
          >
            {t("wholesale.catalogFilters")}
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
              <div key={p.id} className="relative flex flex-col rounded-2xl border bg-white">
                <WholesaleProductCard product={p} compact store className="flex-1 !border-0 !shadow-none" />
                <div className="absolute right-2 top-2">
                  <FavoriteButton product={p} compact />
                </div>
                <Link
                  href={`/wholesale/stores/${p.sellerId}`}
                  className="block px-2 pb-3 text-xs font-semibold text-[#005C40]"
                >
                  <span className="block truncate text-slate-600">{p.sellerName}</span>
                </Link>
              </div>
            ))}
          </div>
        )}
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
