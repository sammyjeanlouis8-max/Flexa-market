import { useEffect, useMemo, useState } from "react";
import { Link, useLocation, useSearch } from "wouter";
import { useTranslation } from "react-i18next";
import {
  Check,
  ChevronRight,
  Code2,
  Heart,
  Home,
  Laptop,
  Loader2,
  MapPin,
  Megaphone,
  Monitor,
  PenLine,
  Plus,
  Search,
  Spline,
  SlidersHorizontal,
  Star,
} from "lucide-react";
import { useAuth } from "@/contexts/auth";
import { useShoppingLocation } from "@/contexts/shopping-location";
import { ServicesPageGate } from "@/components/services/ServicesPageGate";
import { DigitalMarketShell } from "@/components/services/DigitalMarketShell";
import {
  DIGITAL_HUB_CATEGORIES,
  DIGITAL_MARKET_GREEN,
  listingIsVerified,
  readGigFavorites,
  writeGigFavorites,
  type DigitalMarketListing,
} from "@/components/services/digitalMarketUi";
import { digitalCategorySlug } from "@/lib/digitalCategorySlug";
import {
  fetchServicesBusinesses,
  type ServicesBusiness,
} from "@/lib/servicesApi";

type Mode = "local" | "digital";

function CategoryIcon({ name, active }: { name: (typeof DIGITAL_HUB_CATEGORIES)[number]["icon"]; active: boolean }) {
  const className = `h-6 w-6 ${active ? "text-white" : "text-slate-800"}`;
  if (name === "home") return <Home className={className} />;
  if (name === "code") return <Code2 className={className} />;
  if (name === "pen") return <PenLine className={className} />;
  if (name === "logo") return <Spline className={className} />;
  return <Megaphone className={className} />;
}

function DigitalCard({
  listing,
  favorited,
  onToggleFavorite,
}: {
  listing: DigitalMarketListing;
  favorited: boolean;
  onToggleFavorite: () => void;
}) {
  const { t } = useTranslation();
  const verified = listingIsVerified(listing);
  const reviews = Number(listing.reviewCount) || 0;
  const rating = Number(listing.avgRating) || 0;

  return (
    <article className="overflow-hidden rounded-2xl border border-slate-100 bg-white shadow-[0_8px_24px_rgba(15,23,42,0.06)]">
      <div className="relative aspect-[16/10] bg-slate-100">
        <Link href={`/services/digital/${listing.id}`} className="absolute inset-0" data-testid={`digital-listing-${listing.id}`}>
          {listing.coverImage ? (
            <img src={listing.coverImage} alt="" className="h-full w-full object-cover" loading="lazy" />
          ) : (
            <span className="flex h-full items-center justify-center text-slate-400">
              <Laptop className="h-8 w-8" />
            </span>
          )}
        </Link>
        <button
          type="button"
          onClick={onToggleFavorite}
          aria-pressed={favorited}
          aria-label={t("services.favorite", { defaultValue: "Favorite" })}
          className="absolute right-2 top-2 flex h-8 w-8 items-center justify-center rounded-full bg-white shadow"
          data-testid={`digital-fav-${listing.id}`}
        >
          <Heart className={`h-4 w-4 ${favorited ? "fill-[#00A86B] text-[#00A86B]" : "text-[#00A86B]"}`} />
        </button>
      </div>
      <Link href={`/services/digital/${listing.id}`} className="block space-y-1.5 p-3">
        <p className="flex items-center gap-1 text-[13px] font-bold text-slate-900">
          <span className="truncate">{listing.sellerName || listing.title}</span>
          {verified ? (
            <span className="inline-flex h-4 w-4 items-center justify-center rounded-full bg-[#00A86B] text-white">
              <Check className="h-3 w-3" strokeWidth={3} />
            </span>
          ) : null}
        </p>
        <h3 className="line-clamp-2 text-[15px] font-extrabold leading-snug text-slate-950">{listing.title}</h3>
        <p className="flex items-center gap-1 text-xs font-semibold text-slate-700">
          <Star className="h-3.5 w-3.5 fill-amber-400 text-amber-400" />
          <span>{rating.toFixed(1)}</span>
          <span className="text-slate-500">· ({reviews})</span>
        </p>
      </Link>
    </article>
  );
}

function LocalCard({ business }: { business: ServicesBusiness }) {
  const { t } = useTranslation();
  const image = business.coverUrl || business.logoUrl;
  const reviews = Number((business as { ratingCount?: number }).ratingCount) || 0;
  const rating = Number((business as { avgRating?: number }).avgRating) || 0;
  return (
    <Link
      href={`/services/${business.id}`}
      className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm"
      data-testid={`local-listing-${business.id}`}
    >
      <div className="aspect-[16/10] bg-slate-100">
        {image ? (
          <img src={image} alt="" className="h-full w-full object-cover" loading="lazy" />
        ) : (
          <span className="flex h-full items-center justify-center text-slate-400">
            <MapPin className="h-8 w-8" />
          </span>
        )}
      </div>
      <div className="space-y-1.5 p-3">
        <p className="truncate text-[13px] font-bold">{business.name}</p>
        <h3 className="line-clamp-2 text-[15px] font-extrabold leading-snug">{business.description || business.name}</h3>
        <p className="text-xs text-slate-500">{[business.city, business.country].filter(Boolean).join(", ")}</p>
        <p className="flex items-center gap-1 text-xs font-semibold text-slate-600">
          <Star className="h-3.5 w-3.5 fill-amber-400 text-amber-400" />
          {reviews > 0 ? `${rating.toFixed(1)} · (${reviews})` : t("services.newSeller", { defaultValue: "New" })}
        </p>
      </div>
    </Link>
  );
}

function MarketplaceBody({ initialMode }: { initialMode: Mode }) {
  const { t, i18n } = useTranslation();
  const { user, token } = useAuth();
  const { country: shoppingCountry } = useShoppingLocation();
  const [, setLocation] = useLocation();
  const search = useSearch();
  const incoming = new URLSearchParams(search.startsWith("?") ? search.slice(1) : search);
  const [mode, setMode] = useState<Mode>(initialMode);
  const [query, setQuery] = useState(incoming.get("q") || "");
  const [categoryId, setCategoryId] = useState(() => {
    const slug = incoming.get("category") || "";
    return DIGITAL_HUB_CATEGORIES.find((item) => item.slug === slug)?.id || "all";
  });
  const [digital, setDigital] = useState<DigitalMarketListing[]>([]);
  const [local, setLocal] = useState<ServicesBusiness[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(false);
  const [retry, setRetry] = useState(0);
  const [favorites, setFavorites] = useState<Record<number, boolean>>({});
  const country = user?.country?.trim() || shoppingCountry?.trim() || "";

  useEffect(() => {
    setFavorites(readGigFavorites());
  }, []);

  useEffect(() => {
    const next = incoming.get("q") || "";
    setQuery(next);
  }, [search]);

  const selectedCategory = DIGITAL_HUB_CATEGORIES.find((item) => item.id === categoryId) || DIGITAL_HUB_CATEGORIES[0];

  useEffect(() => {
    const controller = new AbortController();
    setLoading(true);
    setError(false);
    const timer = window.setTimeout(async () => {
      try {
        if (mode === "digital") {
          const params = new URLSearchParams({ limit: "40" });
          if (query.trim()) params.set("q", query.trim());
          if (selectedCategory.slug) params.set("category", selectedCategory.slug);
          const headers: HeadersInit = token ? { Authorization: `Bearer ${token}` } : {};
          const res = await fetch(`/api/services/digital/listings?${params}`, {
            signal: controller.signal,
            headers,
          });
          const data = await res.json();
          if (!res.ok || !Array.isArray(data?.listings)) throw new Error("load");
          let listings = data.listings as DigitalMarketListing[];
          if (selectedCategory.slug && listings.length === 0) {
            const fallback = new URLSearchParams({ limit: "40" });
            if (query.trim()) fallback.set("q", query.trim());
            const retry = await fetch(`/api/services/digital/listings?${fallback}`, {
              signal: controller.signal,
              headers,
            });
            const retryData = await retry.json();
            if (retry.ok && Array.isArray(retryData?.listings)) listings = retryData.listings;
          }
          if (selectedCategory.slug) {
            const wanted = selectedCategory.slug === "website-development"
              ? ["website-development", "mobile-app-development", "software-development"]
              : [selectedCategory.slug];
            listings = listings.filter((item) => wanted.includes(digitalCategorySlug(item.category)));
          }
          if (!controller.signal.aborted) setDigital(listings);
        } else {
          const rows = await fetchServicesBusinesses({
            country: country || undefined,
            domain: "local",
            sortBy: "newest",
            limit: 24,
            ...(query.trim() ? { q: query.trim() } : {}),
          });
          if (!controller.signal.aborted) setLocal(rows.businesses || []);
        }
      } catch {
        if (!controller.signal.aborted) setError(true);
      } finally {
        if (!controller.signal.aborted) setLoading(false);
      }
    }, 250);
    return () => {
      window.clearTimeout(timer);
      controller.abort();
    };
  }, [mode, query, selectedCategory.slug, selectedCategory.query, country, token, retry]);

  const sellHref = token
    ? mode === "digital"
      ? "/services/digital/sell"
      : "/services/onboarding"
    : `/auth/login?next=${encodeURIComponent(mode === "digital" ? "/services/digital/sell" : "/services/onboarding")}`;

  const recommendedTitle = mode === "digital"
    ? t("services.recommendedServices", { defaultValue: "Services recommandés" })
    : t("services.nearYou", { defaultValue: "Near you" });

  const seeAllHref = mode === "digital" ? "/services/digital" : "/services/discover?domain=local";

  const empty = mode === "digital" ? digital.length === 0 : local.length === 0;

  const toggleFavorite = (id: number) => {
    setFavorites((prev) => {
      const next = { ...prev, [id]: !prev[id] };
      if (!next[id]) delete next[id];
      writeGigFavorites(next);
      return next;
    });
  };

  const localCategories = useMemo(
    () => [
      { id: "all", label: t("services.allDomains", { defaultValue: "Tous" }) },
    ],
    [t],
  );

  return (
    <DigitalMarketShell title={mode === "digital" ? t("services.digitalServices", { defaultValue: "Services numériques" }) : t("services.localServices", { defaultValue: "Services locaux" })}>
      <div className="space-y-4" data-testid="digital-services-home">
        <div className="grid grid-cols-2 gap-2 rounded-2xl bg-slate-100 p-1" data-testid="services-mode-toggle">
          <button
            type="button"
            data-testid="services-mode-local"
            onClick={() => {
              setMode("local");
              setCategoryId("all");
            }}
            className={`inline-flex min-h-11 items-center justify-center gap-2 rounded-xl text-sm font-bold ${
              mode === "local" ? "bg-[#00A86B] text-white shadow" : "text-slate-700"
            }`}
          >
            <MapPin className="h-4 w-4" />
            {t("services.modeLocal", { defaultValue: "Local" })}
          </button>
          <button
            type="button"
            data-testid="services-mode-digital"
            onClick={() => {
              setMode("digital");
              setCategoryId("all");
            }}
            className={`inline-flex min-h-11 items-center justify-center gap-2 rounded-xl text-sm font-bold ${
              mode === "digital" ? "bg-[#00A86B] text-white shadow" : "text-slate-700"
            }`}
          >
            <Monitor className="h-4 w-4" />
            {t("services.modeDigital", { defaultValue: "Numérique" })}
          </button>
        </div>

        <div className="grid grid-cols-2 gap-3">
          <Link
            href={sellHref}
            data-testid="digital-create-gig"
            className="inline-flex min-h-12 items-center justify-center gap-2 rounded-2xl border border-slate-200 bg-white text-sm font-bold text-[#008F5B]"
          >
            <Plus className="h-4 w-4" />
            {t("services.createServiceCta", { defaultValue: "Créer un service" })}
          </Link>
          <button
            type="button"
            data-testid="services-home-discover"
            onClick={() => setLocation(mode === "digital" ? "/services/digital" : "/services/discover?domain=local")}
            className="inline-flex min-h-12 items-center justify-center gap-2 rounded-2xl text-sm font-bold text-white"
            style={{ background: DIGITAL_MARKET_GREEN }}
          >
            <Search className="h-4 w-4" />
            {t("services.exploreCta", { defaultValue: "Explorer" })}
          </button>
        </div>

        <label className="flex min-h-12 items-center gap-2 rounded-2xl border border-slate-200 bg-white px-3 shadow-sm">
          <Search className="h-4 w-4 text-slate-400" />
          <input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder={t("services.searchServiceShort", { defaultValue: "Rechercher un service…" })}
            aria-label={t("services.searchServiceShort", { defaultValue: "Rechercher un service…" })}
            className="min-w-0 flex-1 bg-transparent text-sm outline-none"
            data-testid="digital-services-search"
          />
          <SlidersHorizontal className="h-4 w-4 text-slate-500" />
        </label>

        {mode === "digital" ? (
          <div className="grid grid-cols-5 gap-1" data-testid="services-digital-icon-cats">
            {DIGITAL_HUB_CATEGORIES.map((cat) => {
              const active = categoryId === cat.id;
              return (
                <button
                  key={cat.id}
                  type="button"
                  onClick={() => setCategoryId(cat.id)}
                  className="flex min-w-0 flex-col items-center gap-1.5"
                  data-testid={cat.id === "all" ? "services-digital-icon-all" : `services-digital-icon-${cat.slug}`}
                >
                  <span
                    className={`flex h-14 w-14 items-center justify-center rounded-full ${
                      active ? "bg-[#00A86B]" : "bg-slate-100"
                    }`}
                  >
                    <CategoryIcon name={cat.icon} active={active} />
                  </span>
                  <span className={`w-full text-center text-[11px] font-bold leading-tight ${active ? "text-[#008F5B]" : "text-slate-700"}`}>
                    {t(cat.labelKey, { defaultValue: cat.fallback })}
                  </span>
                </button>
              );
            })}
          </div>
        ) : (
          <div className="flex gap-2 overflow-x-auto" data-testid="services-category-chips">
            {localCategories.map((chip) => (
              <span key={chip.id} className="rounded-full bg-[#00A86B] px-4 py-2 text-xs font-bold text-white">
                {chip.label}
              </span>
            ))}
            <Link href="/services/categories?domain=local" className="rounded-full border border-slate-200 px-4 py-2 text-xs font-bold text-slate-700">
              {t("services.viewAll", { defaultValue: "Voir tout" })}
            </Link>
          </div>
        )}

        <div className="flex items-center justify-between">
          <h2 className="text-lg font-extrabold tracking-tight">{recommendedTitle}</h2>
          <Link href={seeAllHref} className="inline-flex items-center gap-0.5 text-sm font-bold text-[#00A86B]">
            {t("services.viewAll", { defaultValue: "Voir tout" })}
            <ChevronRight className="h-4 w-4" />
          </Link>
        </div>

        {loading ? (
          <div className="flex justify-center py-12" role="status">
            <Loader2 className="h-6 w-6 animate-spin text-[#00A86B]" />
          </div>
        ) : error ? (
          <div role="alert" className="rounded-2xl border border-slate-200 p-6 text-center">
            <p className="font-semibold">{t("services.loadError", { defaultValue: "Could not load listings." })}</p>
            <button type="button" onClick={() => setRetry((n) => n + 1)} className="mt-3 rounded-full bg-[#00A86B] px-4 py-2 text-sm font-bold text-white">
              {t("common.retry", { defaultValue: "Retry" })}
            </button>
          </div>
        ) : empty ? (
          <div className="rounded-2xl border border-dashed border-slate-200 px-4 py-10 text-center text-sm text-slate-600">
            {mode === "digital"
              ? t("services.noDigitalListings", { defaultValue: "Aucun service numérique publié pour le moment." })
              : t("services.emptyNearbyTitle", { defaultValue: "No local pros yet." })}
          </div>
        ) : mode === "digital" ? (
          <ul className="grid grid-cols-2 gap-3 md:grid-cols-3" data-testid="digital-listings-grid">
            {digital.map((listing) => (
              <li key={listing.id}>
                <DigitalCard
                  listing={listing}
                  favorited={!!favorites[listing.id]}
                  onToggleFavorite={() => toggleFavorite(listing.id)}
                />
              </li>
            ))}
          </ul>
        ) : (
          <ul className="grid grid-cols-2 gap-3">
            {local.map((business) => (
              <li key={business.id}>
                <LocalCard business={business} />
              </li>
            ))}
          </ul>
        )}
        <p className="sr-only">{i18n.language}</p>
      </div>
    </DigitalMarketShell>
  );
}

export default function DigitalMarketplacePage({ initialMode = "digital" }: { initialMode?: Mode }) {
  return (
    <ServicesPageGate>
      <MarketplaceBody initialMode={initialMode} />
    </ServicesPageGate>
  );
}
