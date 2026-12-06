import { useEffect, useMemo, useState } from "react";
import { Link, useLocation } from "wouter";
import { useTranslation } from "react-i18next";
import {
  ArrowRight,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  ClipboardList,
  LayoutGrid,
  Plus,
  Store,
  Tag,
  Warehouse,
} from "lucide-react";
import { useAuth } from "@/contexts/auth";
import { useShoppingLocation } from "@/contexts/shopping-location";
import { WholesalePageGate } from "@/components/wholesale/WholesalePageGate";
import { WholesaleProductCard } from "@/components/wholesale/WholesaleProductCard";
import { WholesaleEmpty, WholesaleShell } from "@/components/wholesale/WholesaleShell";
import {
  WHOLESALE_HERO_SLIDES,
  WHOLESALE_HOME_CATEGORIES,
} from "@/lib/wholesaleHomepageCatalog";
import {
  fetchWholesaleProducts,
  type WholesaleProduct,
} from "@/lib/wholesaleApi";
import {
  readWholesaleNavContext,
  restoreWholesaleScroll,
  saveWholesaleNavContext,
} from "@/lib/wholesaleNavContext";
import { cn } from "@/lib/utils";

function HeroCarousel() {
  const { t } = useTranslation();
  const [idx, setIdx] = useState(0);
  const slide = WHOLESALE_HERO_SLIDES[idx] ?? WHOLESALE_HERO_SLIDES[0];

  useEffect(() => {
    const id = window.setInterval(() => {
      setIdx((i) => (i + 1) % WHOLESALE_HERO_SLIDES.length);
    }, 7000);
    return () => window.clearInterval(id);
  }, []);

  return (
    <section
      className="relative overflow-hidden rounded-xl"
      data-testid="wholesale-hero-carousel"
      style={{ minHeight: 280, maxHeight: 320 }}
    >
      <img
        src={slide.image}
        alt=""
        className="absolute inset-0 h-full w-full object-cover"
        loading="eager"
        decoding="async"
      />
      <div
        className="absolute inset-0 bg-gradient-to-r from-[#0A3D22]/92 via-[#105D33]/72 to-[#105D33]/25"
        aria-hidden
      />
      <div className="relative z-[1] flex h-full min-h-[280px] max-h-[320px] flex-col justify-center px-6 py-8 sm:px-10 lg:px-12">
        <h2 className="max-w-xl text-[28px] font-extrabold leading-tight tracking-tight text-white sm:text-[34px]">
          {slide.headline}{" "}
          <span className="text-[#FFCC00]">{slide.accent}</span>
        </h2>
        <p className="mt-2 max-w-lg text-[14px] font-medium text-white/90 sm:text-[15px]">{slide.body}</p>
        <ul className="mt-4 flex flex-wrap gap-x-5 gap-y-2 text-[12px] font-semibold text-white">
          {[
            t("wholesale.heroWholesaleOnly", { defaultValue: "Wholesale Only" }),
            t("wholesale.heroVerified", { defaultValue: "Verified Suppliers" }),
            t("wholesale.heroMultiWh", { defaultValue: "Multiple Warehouses" }),
          ].map((label) => (
            <li key={label} className="inline-flex items-center gap-1.5">
              <CheckCircle2 className="h-4 w-4 text-[#7CFFB2]" />
              {label}
            </li>
          ))}
        </ul>
        <Link
          href={slide.href}
          className="mt-5 inline-flex w-fit items-center gap-2 rounded-full bg-[#FFCC00] px-5 py-2.5 text-[14px] font-extrabold text-[#111827] hover:bg-[#F5C400]"
          data-testid="wholesale-hero-cta"
        >
          {slide.cta}
          <ArrowRight className="h-4 w-4" />
        </Link>
      </div>

      <button
        type="button"
        aria-label="Previous slide"
        className="absolute left-3 top-1/2 z-[2] flex h-9 w-9 -translate-y-1/2 items-center justify-center rounded-full bg-white/90 text-[#105D33] shadow hover:bg-white"
        onClick={() => setIdx((i) => (i - 1 + WHOLESALE_HERO_SLIDES.length) % WHOLESALE_HERO_SLIDES.length)}
      >
        <ChevronLeft className="h-5 w-5" />
      </button>
      <button
        type="button"
        aria-label="Next slide"
        className="absolute right-3 top-1/2 z-[2] flex h-9 w-9 -translate-y-1/2 items-center justify-center rounded-full bg-white/90 text-[#105D33] shadow hover:bg-white"
        onClick={() => setIdx((i) => (i + 1) % WHOLESALE_HERO_SLIDES.length)}
      >
        <ChevronRight className="h-5 w-5" />
      </button>
      <div className="absolute bottom-3 left-1/2 z-[2] flex -translate-x-1/2 gap-1.5">
        {WHOLESALE_HERO_SLIDES.map((s, i) => (
          <button
            key={s.id}
            type="button"
            aria-label={`Slide ${i + 1}`}
            className={cn(
              "h-2 rounded-full transition-all",
              i === idx ? "w-5 bg-white" : "w-2 bg-white/50",
            )}
            onClick={() => setIdx(i)}
          />
        ))}
      </div>
    </section>
  );
}

function SellerOnboardingCard() {
  const { t } = useTranslation();
  return (
    <aside
      className="flex h-full min-h-[280px] max-h-[320px] flex-col rounded-xl border border-border bg-white p-5 shadow-sm"
      data-testid="wholesale-seller-onboarding-card"
    >
      <div className="flex items-start justify-between gap-2">
        <div>
          <h3 className="text-[16px] font-extrabold text-[#0F172A]">
            {t("wholesale.sellCardTitle", { defaultValue: "Sell on Flexa Wholesale" })}
          </h3>
          <p className="mt-1 text-[12px] text-muted-foreground">
            {t("wholesale.sellCardBody", {
              defaultValue: "Reach bulk buyers and grow your business.",
            })}
          </p>
        </div>
        <span className="flex h-9 w-9 items-center justify-center rounded-lg bg-[#ECFDF5] text-[#105D33]">
          <Store className="h-4 w-4" />
        </span>
      </div>
      <ul className="mt-4 flex-1 space-y-2.5 text-[13px] font-semibold text-[#334155]">
        {[
          "List your wholesale products",
          "Add your warehouses",
          "Manage your inventory",
          "Receive buyer inquiries",
        ].map((line) => (
          <li key={line} className="flex items-start gap-2">
            <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-[#105D33]" />
            {line}
          </li>
        ))}
      </ul>
      <Link
        href="/wholesale/seller/onboarding"
        className="mt-4 inline-flex w-full items-center justify-center gap-2 rounded-lg bg-[#105D33] px-4 py-2.5 text-[13px] font-bold text-white hover:bg-[#0d4c29]"
        data-testid="wholesale-start-selling"
      >
        Start Selling Now
        <ArrowRight className="h-4 w-4" />
      </Link>
    </aside>
  );
}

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
      path: `/wholesale${q || country ? `?${new URLSearchParams({
        ...(q ? { q } : {}),
        ...(country ? { country } : {}),
      }).toString()}` : ""}`,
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
          // Dedupe by id — never show join duplicates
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

  const featured = useMemo(() => products.slice(0, 16), [products]);

  return (
    <WholesaleShell
      dense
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
      {/* Hero 75 / 25 */}
      <div className="mb-6 grid gap-4 lg:grid-cols-[minmax(0,3fr)_minmax(240px,1fr)] lg:items-stretch">
        <HeroCarousel />
        <SellerOnboardingCard />
      </div>

      {/* Category strip */}
      <section className="mb-7" data-testid="wholesale-category-grid">
        <div className="grid grid-cols-5 gap-3 sm:grid-cols-5 md:grid-cols-5 lg:grid-cols-10">
          {WHOLESALE_HOME_CATEGORIES.map((cat) => (
            <Link
              key={cat.slug}
              href={cat.href}
              className="group flex flex-col items-center gap-2 text-center"
              data-testid={`wholesale-home-cat-${cat.slug}`}
            >
              <span className="flex aspect-square w-full items-center justify-center overflow-hidden rounded-xl border border-border bg-white shadow-sm transition group-hover:border-[#105D33]/40">
                <img
                  src={cat.image}
                  alt=""
                  className="h-full w-full object-cover"
                  loading="lazy"
                  onError={(e) => {
                    (e.currentTarget as HTMLImageElement).style.display = "none";
                  }}
                />
              </span>
              <span className="text-[11px] font-semibold leading-tight text-[#334155] sm:text-[12px]">
                {cat.label}
              </span>
            </Link>
          ))}
          <Link
            href="/wholesale/categories"
            className="group flex flex-col items-center gap-2 text-center"
            data-testid="wholesale-home-cat-more"
          >
            <span className="flex aspect-square w-full items-center justify-center rounded-xl border border-border bg-white shadow-sm transition group-hover:border-[#105D33]/40">
              <LayoutGrid className="h-8 w-8 text-[#105D33]" />
            </span>
            <span className="text-[11px] font-semibold leading-tight text-[#334155] sm:text-[12px]">
              More Categories
            </span>
          </Link>
        </div>
      </section>

      {/* Promo cards */}
      <section className="mb-8 grid gap-3 md:grid-cols-3" data-testid="wholesale-promo-cards">
        <Link
          href="/wholesale/deals"
          className="overflow-hidden rounded-xl bg-[#105D33] text-white shadow-sm"
        >
          <div className="flex h-full min-h-[140px] items-stretch">
            <div className="flex flex-1 flex-col justify-center p-5">
              <p className="inline-flex items-center gap-1.5 text-[15px] font-extrabold">
                <Tag className="h-4 w-4 text-[#FFCC00]" />
                Wholesale Deals
              </p>
              <p className="mt-1 text-[12px] text-white/85">Special prices for bulk orders.</p>
              <span className="mt-4 inline-flex w-fit items-center gap-1 rounded-full bg-white px-3 py-1.5 text-[12px] font-bold text-[#105D33]">
                Shop Deals <ArrowRight className="h-3.5 w-3.5" />
              </span>
            </div>
            <img
              src="/wholesale/hero-warehouse.jpg"
              alt=""
              className="hidden w-[42%] object-cover sm:block"
            />
          </div>
        </Link>
        <Link
          href="/wholesale/warehouses"
          className="overflow-hidden rounded-xl border border-border bg-[#F1F5F9] shadow-sm"
        >
          <div className="flex h-full min-h-[140px] items-stretch">
            <div className="flex flex-1 flex-col justify-center p-5">
              <p className="inline-flex items-center gap-1.5 text-[15px] font-extrabold text-[#0F172A]">
                <Warehouse className="h-4 w-4 text-[#105D33]" />
                Find Suppliers & Warehouses
              </p>
              <p className="mt-1 text-[12px] text-muted-foreground">
                Verified businesses, real inventory.
              </p>
              <span className="mt-4 inline-flex w-fit items-center gap-1 rounded-full bg-white px-3 py-1.5 text-[12px] font-bold text-[#105D33] shadow-sm">
                Browse Suppliers <ArrowRight className="h-3.5 w-3.5" />
              </span>
            </div>
            <img
              src="https://images.unsplash.com/photo-1586528116311-ad8dd3c8310d?auto=format&fit=crop&w=400&h=280&q=80"
              alt=""
              className="hidden w-[42%] object-cover sm:block"
              loading="lazy"
            />
          </div>
        </Link>
        <Link
          href="/wholesale/deals?mode=quote"
          className="overflow-hidden rounded-xl border border-border bg-[#FAF7F2] shadow-sm"
        >
          <div className="flex h-full min-h-[140px] items-stretch">
            <div className="flex flex-1 flex-col justify-center p-5">
              <p className="inline-flex items-center gap-1.5 text-[15px] font-extrabold text-[#0F172A]">
                <ClipboardList className="h-4 w-4 text-[#105D33]" />
                Request a Bulk Quote
              </p>
              <p className="mt-1 text-[12px] text-muted-foreground">
                Get a custom price for large orders.
              </p>
              <span className="mt-4 inline-flex w-fit items-center gap-1 rounded-full bg-white px-3 py-1.5 text-[12px] font-bold text-[#105D33] shadow-sm">
                Request Quote <ArrowRight className="h-3.5 w-3.5" />
              </span>
            </div>
            <img
              src="https://images.unsplash.com/photo-1566576721346-d4a3b4eaeb55?auto=format&fit=crop&w=400&h=280&q=80"
              alt=""
              className="hidden w-[42%] object-cover sm:block"
              loading="lazy"
            />
          </div>
        </Link>
      </section>

      {/* Featured products */}
      <section data-testid="wholesale-featured-products">
        <div className="mb-3 flex items-end justify-between gap-3">
          <h2 className="text-[18px] font-extrabold tracking-tight text-[#0F172A] sm:text-[20px]">
            Featured Wholesale Products
          </h2>
          <Link
            href="/wholesale/search"
            className="text-[13px] font-bold text-[#105D33] hover:underline"
          >
            View All →
          </Link>
        </div>

        {error && (
          <p className="mb-3 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700">
            {error}
          </p>
        )}

        {loading ? (
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-6 xl:grid-cols-8">
            {Array.from({ length: 8 }).map((_, i) => (
              <div key={i} className="h-52 animate-pulse rounded-xl bg-muted/70" />
            ))}
          </div>
        ) : featured.length === 0 ? (
          <WholesaleEmpty
            title={t("wholesale.emptyTitle", { defaultValue: "No wholesale products available yet." })}
            body={t("wholesale.emptyBody", {
              defaultValue: "Live depot stock will appear here. Demo catalogs are never shown.",
            })}
            action={
              <Link
                href="/wholesale/seller"
                className="inline-flex h-11 w-fit items-center gap-2 rounded-lg bg-[#105D33] px-4 text-sm font-bold text-white hover:bg-[#0d4c29]"
              >
                <Plus className="h-4 w-4" />
                {t("wholesale.createFirst", { defaultValue: "Create wholesale product" })}
              </Link>
            }
          />
        ) : (
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-6 xl:grid-cols-8">
            {featured.map((p) => (
              <WholesaleProductCard
                key={p.id}
                product={p}
                compact
                onOpen={() => {
                  saveWholesaleNavContext({
                    path: `/wholesale/products/${p.id}`,
                    productId: p.id,
                    q,
                    country,
                    scrollY: typeof window !== "undefined" ? window.scrollY : 0,
                  });
                  setLocation(`/wholesale/products/${p.id}`);
                }}
              />
            ))}
          </div>
        )}
      </section>

      <p className="mt-8 text-center text-[11px] text-muted-foreground">
        {t("wholesale.nativeNote", {
          defaultValue: "Flexa Wholesale · chat-only B2B · verified warehouses · country isolated",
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
