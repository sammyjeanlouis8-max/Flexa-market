import { useEffect, useMemo, useState } from "react";
import { Link, useSearch } from "wouter";
import { useTranslation } from "react-i18next";
import { Plus, Search, Star } from "lucide-react";
import { useAuth } from "@/contexts/auth";
import { BeautyPageGate } from "@/components/beauty/BeautyPageGate";
import { BeautyEmpty, BeautyShell } from "@/components/beauty/BeautyShell";
import { BeautyCountryChips } from "@/components/beauty/BeautyCountryChips";
import { BeautyListingCard, BeautyListingCardSkeleton } from "@/components/beauty/BeautyListingCard";
import { canBrowseAllBeautyCountries, defaultBeautyCountry } from "@/lib/beautyBrowseCountry";
import { fetchBeautyBusinesses, fetchBeautyFavorites, type BeautyBusiness } from "@/lib/beautyApi";
import { cn } from "@/lib/utils";

export default function BeautyDiscover({
  embedded,
  initialType = "all",
  initialCategorySlug,
  title,
  subtitle,
}: {
  embedded?: boolean;
  initialType?: string;
  initialCategorySlug?: string;
  title?: string;
  subtitle?: string;
} = {}) {
  const body = (
    <DiscoverBody initialType={initialType} initialCategorySlug={initialCategorySlug} />
  );
  if (embedded) return body;
  return (
    <BeautyPageGate>
      <BeautyShell title={title} subtitle={subtitle}>
        {body}
      </BeautyShell>
    </BeautyPageGate>
  );
}

/** Route entry for `/beauty/discover` (no custom props from wouter). */
export function BeautyDiscoverPage() {
  return <BeautyDiscover />;
}

function DiscoverBody({
  initialType = "all",
  initialCategorySlug,
}: {
  initialType?: string;
  initialCategorySlug?: string;
}) {
  const { t } = useTranslation();
  const { user } = useAuth();
  const search = useSearch();
  const qs = useMemo(
    () => new URLSearchParams(search.startsWith("?") ? search.slice(1) : search),
    [search],
  );

  const canAllCountries = canBrowseAllBeautyCountries(user as any);
  const [q, setQ] = useState(qs.get("q") || "");
  const [debouncedQ, setDebouncedQ] = useState(q);
  const [country, setCountry] = useState(() => {
    if (qs.get("allCountries") === "1" && canBrowseAllBeautyCountries(user as any)) return "__ALL__";
    return defaultBeautyCountry(user as any, qs.get("country"));
  });
  const [categorySlug] = useState(initialCategorySlug || qs.get("categorySlug") || "");
  const [businessType] = useState(initialType);
  const [openNow, setOpenNow] = useState(false);
  const [homeService, setHomeService] = useState(
    !!initialCategorySlug && initialCategorySlug === "mobile-beauty",
  );
  const [minRating, setMinRating] = useState(qs.get("minRating") ? Number(qs.get("minRating")) : 0);
  const [rows, setRows] = useState<BeautyBusiness[]>([]);
  const [favoriteIds, setFavoriteIds] = useState<Set<number>>(new Set());
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const id = window.setTimeout(() => setDebouncedQ(q.trim()), 250);
    return () => window.clearTimeout(id);
  }, [q]);

  useEffect(() => {
    if (!user) return;
    setCountry((current) => {
      if (canBrowseAllBeautyCountries(user as any)) {
        return current || "__ALL__";
      }
      return defaultBeautyCountry(user as any, qs.get("country"));
    });
  }, [user, qs]);

  useEffect(() => {
    if (!user) {
      setFavoriteIds(new Set());
      return;
    }
    let cancelled = false;
    fetchBeautyFavorites()
      .then((list) => {
        if (!cancelled) setFavoriteIds(new Set(list.map((row) => row.id)));
      })
      .catch(() => {
        if (!cancelled) setFavoriteIds(new Set());
      });
    return () => {
      cancelled = true;
    };
  }, [user]);

  const allCountries = canAllCountries && country === "__ALL__";

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    fetchBeautyBusinesses({
      q: debouncedQ || undefined,
      country: allCountries ? undefined : (country || undefined),
      allCountries: allCountries || undefined,
      businessType: categorySlug
        ? undefined
        : businessType === "all"
          ? undefined
          : businessType,
      categorySlug: categorySlug || undefined,
      openNow: openNow || undefined,
      homeService: homeService || undefined,
      minRating: minRating > 0 ? minRating : undefined,
      sortBy: "rating",
      limit: 48,
    })
      .then((res) => {
        if (!cancelled) {
          setRows(res.businesses);
          setError(null);
        }
      })
      .catch((err: Error & { code?: string; status?: number }) => {
        if (!cancelled) {
          setRows([]);
          const raw = String(err?.message || "");
          if (/401|unauthorized/i.test(raw) || err.status === 401) setError("auth");
          else if (
            err.status === 403
            || /COUNTRY_|CATEGORY_|restricted|preview|not available|regulatory|approval/i.test(`${raw} ${err.code || ""}`)
          ) {
            setError("restricted");
          } else setError("load");
        }
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [debouncedQ, country, allCountries, businessType, categorySlug, openNow, homeService, minRating]);

  const friendlyError =
    error === "auth"
      ? t("beauty.authRequired")
      : error === "restricted"
        ? t("beauty.accessRestricted")
        : error
          ? t("beauty.loadError")
          : null;

  const addHref = categorySlug
    ? `/beauty/onboarding?categorySlug=${encodeURIComponent(categorySlug)}`
    : "/beauty/onboarding";

  return (
    <div className="relative space-y-3 pb-16">
      <label className="flex min-h-12 items-center gap-2 rounded-full bg-white px-4 shadow-sm">
        <Search className="h-4 w-4 text-[#98A2B3]" />
        <input
          value={q}
          onChange={(e) => setQ(e.target.value)}
          placeholder={t("beauty.searchPlaceholder", { defaultValue: "Rechercher salons, barbiers, services..." })}
          className="min-w-0 flex-1 bg-transparent text-sm font-medium outline-none placeholder:text-[#98A2B3]"
          data-testid="beauty-discover-search"
        />
      </label>

      <BeautyCountryChips user={user as any} value={country} onChange={setCountry} />

      <div className="flex flex-wrap gap-2">
        <FilterChip
          active={openNow}
          onClick={() => setOpenNow((v) => !v)}
          testId="beauty-filter-open"
        >
          {t("beauty.openNowLong", { defaultValue: "Ouvert maintenant" })}
        </FilterChip>
        <FilterChip
          active={homeService}
          onClick={() => setHomeService((v) => !v)}
          testId="beauty-filter-mobile"
        >
          {t("beauty.homeMobile", { defaultValue: "À domicile / mobile" })}
        </FilterChip>
        <FilterChip active={minRating === 0} onClick={() => setMinRating(0)} testId="beauty-filter-rating-all">
          {t("beauty.anyRating", { defaultValue: "Toutes" })}
          <Star className="h-3.5 w-3.5 fill-current" />
        </FilterChip>
        <FilterChip active={minRating === 3} onClick={() => setMinRating(3)} testId="beauty-filter-rating-3">
          3+
          <Star className="h-3.5 w-3.5 fill-current" />
        </FilterChip>
        <FilterChip active={minRating === 4} onClick={() => setMinRating(4)} testId="beauty-filter-rating-4">
          4+
          <Star className="h-3.5 w-3.5 fill-current" />
        </FilterChip>
      </div>

      {friendlyError ? (
        <p className="rounded-2xl bg-white px-4 py-3 text-sm font-semibold text-[#B42318]">{friendlyError}</p>
      ) : null}

      {loading ? (
        <div className="grid grid-cols-2 gap-3 md:grid-cols-3 lg:grid-cols-4">
          <BeautyListingCardSkeleton />
          <BeautyListingCardSkeleton />
        </div>
      ) : rows.length === 0 ? (
        <BeautyEmpty
          title={t("beauty.emptyNearbyTitle", { defaultValue: "No beauty businesses available near you yet." })}
          body={t("beauty.emptyBody")}
        />
      ) : (
        <div className="grid grid-cols-2 gap-3 md:grid-cols-3 lg:grid-cols-4" data-testid="beauty-listing-grid">
          {rows.map((business) => (
            <BeautyListingCard
              key={business.id}
              business={business}
              favorited={favoriteIds.has(business.id)}
              onFavoriteChange={(id, next) => {
                setFavoriteIds((prev) => {
                  const copy = new Set(prev);
                  if (next) copy.add(id);
                  else copy.delete(id);
                  return copy;
                });
              }}
            />
          ))}
        </div>
      )}

      <Link
        href={addHref}
        className="fixed bottom-[5.4rem] right-4 z-30 inline-flex min-h-12 items-center gap-1.5 rounded-full bg-[#00583B] px-4 text-sm font-extrabold text-white shadow-lg lg:bottom-8"
        data-testid="beauty-category-add"
      >
        <Plus className="h-4 w-4" />
        {t("beauty.add", { defaultValue: "Ajouter" })}
      </Link>
    </div>
  );
}

function FilterChip({
  active,
  onClick,
  testId,
  children,
}: {
  active: boolean;
  onClick: () => void;
  testId: string;
  children: React.ReactNode;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      data-testid={testId}
      className={cn(
        "inline-flex shrink-0 items-center gap-1 rounded-full px-3 py-2 text-[13px] font-bold shadow-sm",
        active ? "bg-[#00583B] text-white" : "bg-white text-[#171717]",
      )}
    >
      {children}
    </button>
  );
}
