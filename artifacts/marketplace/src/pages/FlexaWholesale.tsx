import { useEffect, useMemo, useState } from "react";
import { Link, useLocation } from "wouter";
import { useTranslation } from "react-i18next";
import { ArrowRight, Store } from "lucide-react";
import { useAuth } from "@/contexts/auth";
import { useShoppingLocation } from "@/contexts/shopping-location";
import { WholesaleProductCard } from "@/components/wholesale/WholesaleProductCard";
import { FavoriteButton } from "@/components/wholesale/WholesaleProductActions";
import { WholesalePageGate } from "@/components/wholesale/WholesalePageGate";
import { WholesaleEmpty, WholesaleShell } from "@/components/wholesale/WholesaleShell";
import {
  AlibabaFilterPills,
  AlibabaManufacturerCard,
  AlibabaTopMakers,
} from "@/components/wholesale/alibaba/AlibabaChrome";
import { partitionWholesaleHomeFeed } from "@/lib/wholesaleHomeFeed";
import { WHOLESALE_HOME_CATEGORIES } from "@/lib/wholesaleHomepageCatalog";
import { ALIBABA } from "@/lib/alibabaWholesaleTheme";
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
  const shopping = useShoppingLocation();
  const [, setLocation] = useLocation();
  const restored = typeof window !== "undefined" ? readWholesaleNavContext() : null;
  const [q, setQ] = useState(restored?.q ?? "");
  const [country, setCountry] = useState(
    restored?.country ?? user?.country ?? shopping.country ?? "Haiti",
  );
  const [products, setProducts] = useState<WholesaleProduct[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (user?.country && country !== user.country && !restored?.country) {
      setCountry(user.country);
    } else if (!country) {
      setCountry(shopping.country || "Haiti");
    }
  }, [user?.country, country, shopping.country, restored?.country]);

  useEffect(() => {
    const ctx = readWholesaleNavContext();
    if (ctx && (ctx.path === "/wholesale" || ctx.path.startsWith("/wholesale?"))) {
      restoreWholesaleScroll(ctx);
    }
  }, [loading]);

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
      scrollY: typeof window !== "undefined" ? window.scrollY : 0,
    });
  }, [q, country]);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    fetchWholesaleProducts({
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
    return () => {
      cancelled = true;
    };
  }, [q, country]);

  const { featured, topMakers, feedMakers } = useMemo(
    () => partitionWholesaleHomeFeed(products),
    [products],
  );

  return (
    <WholesaleShell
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
      {/* Desktop supplier banner */}
      <section
        className="mb-4 hidden overflow-hidden rounded-xl lg:block"
        data-testid="wholesale-alibaba-hero"
        style={{
          background: `linear-gradient(120deg, ${ALIBABA.orange} 0%, #006948 55%, #107457 100%)`,
        }}
      >
        <div className="flex items-center justify-between gap-6 px-8 py-7 text-white">
          <div>
            <p className="text-[13px] font-semibold uppercase tracking-[0.14em] text-white/85">
              Flexa Wholesale
            </p>
            <h2 className="mt-1 max-w-xl text-[28px] font-extrabold leading-tight">
              {t("wholesale.aliHeroTitle", {
                defaultValue: "Find manufacturers. Buy in bulk. Ship from verified depots.",
              })}
            </h2>
            <p className="mt-2 max-w-lg text-[14px] text-white/90">
              {t("wholesale.aliHeroBody", {
                defaultValue: "Browse suppliers, compare prices and request a quote.",
              })}
            </p>
            <div className="mt-4 flex flex-wrap gap-2">
              <Link
                href="/wholesale/warehouses"
                className="inline-flex items-center gap-2 rounded-full bg-white px-4 py-2 text-[13px] font-extrabold text-[#222]"
              >
                {t("wholesale.browseMakers", { defaultValue: "Browse manufacturers" })}
                <ArrowRight className="h-4 w-4" />
              </Link>
              <Link
                href="/wholesale/seller/onboarding"
                className="inline-flex items-center gap-2 rounded-full border border-white/50 bg-white/15 px-4 py-2 text-[13px] font-bold text-white"
              >
                <Store className="h-4 w-4" />
                {t("wholesale.startSelling", { defaultValue: "Start selling" })}
              </Link>
            </div>
          </div>
          <div className="hidden grid-cols-3 gap-3 xl:grid">
            {WHOLESALE_HOME_CATEGORIES.slice(0, 3).map((cat) => (
              <Link
                key={cat.slug}
                href={cat.href}
                className="w-36 overflow-hidden rounded-lg border border-white/25 bg-white/15"
              >
                <img src={cat.image} alt="" className="aspect-square w-full object-cover" />
                <p className="truncate px-2 py-1.5 text-[11px] font-semibold">{t(`wholesale.category-${cat.slug}`, { defaultValue: cat.label })}</p>
              </Link>
            ))}
          </div>
        </div>
      </section>

      {error ? (
        <p className="mx-3 mb-3 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700 lg:mx-0">
          {error}
        </p>
      ) : null}

      {/* Featured product grid (Alibaba top row) */}
      <section className="border-b border-[#F0F0F0] bg-white px-3 py-4 lg:rounded-xl lg:border" data-testid="wholesale-featured-products">
        <div className="mb-3 flex items-end justify-between gap-3">
          <h2 className="text-[15px] font-extrabold text-[#222]">
            {t("wholesale.featuredProducts", { defaultValue: "Featured wholesale products" })}
          </h2>
          <Link href="/wholesale/search" className="rounded-full border border-[#005C40] px-3 py-1.5 text-sm font-bold text-[#005C40]">
            {t("wholesale.catalogFilters")}
          </Link>
        </div>
        {loading ? (
          <div className="fw-product-grid">
            {Array.from({ length: 8 }).map((_, i) => (
              <div key={i} className="aspect-square animate-pulse rounded-md bg-[#F0F0F0] md:rounded-[10px]" />
            ))}
          </div>
        ) : featured.length === 0 ? (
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
                <div className="absolute right-2 top-2"><FavoriteButton product={p} compact /></div>
                <Link href={`/wholesale/stores/${p.sellerId}`} className="block px-2 pb-3 text-xs font-semibold text-[#005C40]">
                  <span className="block truncate text-slate-600">{p.sellerName}</span>
                  {t("wholesale.visitSupplier")} →
                </Link>
              </div>
            ))}
          </div>
        )}
      </section>

      <AlibabaTopMakers items={topMakers} />
      <AlibabaFilterPills />

      {/* Manufacturer feed — sellers/products not already shown above */}
      {loading || feedMakers.length > 0 ? (
        <section data-testid="wholesale-manufacturer-feed">
          <div className="flex items-center justify-between bg-white px-3 py-3 lg:rounded-t-xl">
            <h2 className="text-[15px] font-extrabold text-[#222]">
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
