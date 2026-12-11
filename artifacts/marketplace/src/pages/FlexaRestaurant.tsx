import { useEffect, useMemo, useState } from "react";
import { Link, useLocation } from "wouter";
import { useTranslation } from "react-i18next";
import {
  CheckCircle2,
  LayoutGrid,
  Plus,
  Store,
} from "lucide-react";
import { useAuth } from "@/contexts/auth";
import { useShoppingLocation } from "@/contexts/shopping-location";
import { RestaurantPageGate } from "@/components/restaurant/RestaurantPageGate";
import { RestaurantCard, RestaurantCardSkeleton } from "@/components/restaurant/RestaurantCard";
import RestaurantHeroCarousel from "@/components/restaurant/RestaurantHeroCarousel";
import { RestaurantEmpty, RestaurantShell } from "@/components/restaurant/RestaurantShell";
import {
  buildRestaurantHeroSlides,
  RESTAURANT_HOME_CUISINES,
} from "@/lib/restaurantHomepageCatalog";
import { fetchRestaurants, type Restaurant } from "@/lib/restaurantApi";

function HeroCarousel({ country }: { country?: string | null }) {
  const { t } = useTranslation();
  const [, setLocation] = useLocation();
  const slides = useMemo(() => buildRestaurantHeroSlides(t, country), [t, country]);

  return (
    <RestaurantHeroCarousel
      slides={slides}
      onNavigate={(route) => setLocation(route)}
      t={t}
    />
  );
}

function OnboardingCard() {
  const { t } = useTranslation();
  return (
    <aside
      className="flex h-full min-h-[220px] max-h-[240px] flex-col rounded-xl border border-border bg-white p-4 shadow-sm"
      data-testid="restaurant-onboarding-card"
    >
      <div className="flex items-start justify-between gap-2">
        <div>
          <h3 className="text-[16px] font-extrabold text-[#0F172A]">
            {t("restaurant.listCardTitle", { defaultValue: "List Your Restaurant on Flexa Restaurant" })}
          </h3>
          <p className="mt-1 text-[12px] text-muted-foreground">
            {t("restaurant.listCardBody", {
              defaultValue: "Reach hungry customers and grow your kitchen online.",
            })}
          </p>
        </div>
        <span className="flex h-9 w-9 items-center justify-center rounded-lg bg-[#ECFDF5] text-[#105D33]">
          <Store className="h-4 w-4" />
        </span>
      </div>
      <ul className="mt-4 flex-1 space-y-2.5 text-[13px] font-semibold text-[#334155]">
        {[
          "Create your restaurant page",
          "Add your menu and dishes",
          "Receive orders and customers",
          "Grow your business online",
        ].map((line) => (
          <li key={line} className="flex items-start gap-2">
            <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-[#105D33]" />
            {line}
          </li>
        ))}
      </ul>
      <Link
        href="/restaurant/add"
        className="mt-3 inline-flex h-8 w-full items-center justify-center gap-2 rounded-lg bg-[#105D33] px-4 text-[12px] font-bold text-white hover:bg-[#0d4c29]"
        data-testid="restaurant-start-listing"
      >
        <Plus className="h-4 w-4" />
        {t("restaurant.addRestaurant", { defaultValue: "Add Restaurant" })}
      </Link>
    </aside>
  );
}

function RestaurantHomeCatalog() {
  const { t } = useTranslation();
  const { user } = useAuth();
  const shopping = useShoppingLocation();
  const [, setLocation] = useLocation();
  const [q, setQ] = useState("");
  const [country, setCountry] = useState(user?.country || shopping.country || "Haiti");
  const [rows, setRows] = useState<Restaurant[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<"auth" | "restricted" | "load" | "empty" | null>(null);

  useEffect(() => {
    if (user?.country) setCountry(user.country);
    else if (shopping.country) setCountry(shopping.country);
  }, [user?.country, shopping.country]);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    fetchRestaurants({
      q: q.trim() || undefined,
      country: country || undefined,
      menuPreview: true,
      status: "published",
      sortBy: "rating",
      limit: 20,
    })
      .then((list) => {
        if (cancelled) return;
        setRows(list);
        setError(list.length === 0 ? "empty" : null);
      })
      .catch((err: Error & { status?: number; code?: string }) => {
        if (cancelled) return;
        setRows([]);
        const raw = String(err?.message || "");
        const code = String(err?.code || "");
        if (/401|unauthorized/i.test(raw) || err.status === 401) setError("auth");
        else if (
          err.status === 403
          || /COUNTRY_|restricted|disabled|not available/i.test(`${code} ${raw}`)
        ) {
          setError("restricted");
        } else setError("load");
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [q, country]);

  const featured = useMemo(() => rows.slice(0, 8), [rows]);
  const openNow = useMemo(
    () => rows.filter((r) => r.openNow || r.isOpenNow || r.availabilityStatus === "open").slice(0, 8),
    [rows],
  );
  const newest = useMemo(
    () => [...rows].sort((a, b) => String(b.createdAt).localeCompare(String(a.createdAt))).slice(0, 8),
    [rows],
  );

  const friendlyError =
    error === "auth"
      ? t("restaurant.authRequired", { defaultValue: "Sign in to browse Flexa Restaurant." })
      : error === "restricted"
        ? t("restaurant.accessRestricted", {
            defaultValue: "Flexa Restaurant is not available for this location or account.",
          })
        : error === "load"
          ? t("restaurant.loadErrorNearby", {
              defaultValue: "Unable to load restaurants. Please try again.",
            })
          : null;

  return (
    <RestaurantShell
      dense
      searchValue={q}
      onSearchChange={setQ}
      onSearchSubmit={(next) => {
        setQ(next);
        if (next.trim()) setLocation(`/restaurant/discover?q=${encodeURIComponent(next.trim())}`);
      }}
      country={country}
      onCountryChange={(c) => {
        setCountry(c);
        shopping.setGuestCountry(c);
      }}
    >
      <div className="mb-6 grid gap-4 lg:grid-cols-[minmax(0,3fr)_minmax(220px,1fr)] lg:items-stretch">
        <HeroCarousel country={country} />
        <OnboardingCard />
      </div>

      <section className="mb-7" data-testid="restaurant-cuisine-grid">
        <div className="grid grid-cols-3 gap-3 sm:grid-cols-4 md:grid-cols-5 lg:grid-cols-9">
          {RESTAURANT_HOME_CUISINES.map((c) => (
            <Link
              key={c.slug}
              href={c.href}
              className="group flex flex-col items-center gap-2 text-center"
              data-testid={`restaurant-home-cuisine-${c.slug}`}
            >
              <span className="aspect-square w-full overflow-hidden rounded-full border border-border bg-white shadow-sm transition group-hover:border-[#105D33]/40">
                <img
                  src={c.image}
                  alt=""
                  className="h-full w-full object-cover"
                  loading="lazy"
                  onError={(e) => {
                    (e.currentTarget as HTMLImageElement).style.display = "none";
                  }}
                />
              </span>
              <span className="text-[11px] font-semibold leading-tight text-[#334155] sm:text-[12px]">
                {c.label}
              </span>
            </Link>
          ))}
          <Link
            href="/restaurant/discover"
            className="group flex flex-col items-center gap-2 text-center"
            data-testid="restaurant-home-cuisine-more"
          >
            <span className="flex aspect-square w-full items-center justify-center rounded-full border border-border bg-white shadow-sm transition group-hover:border-[#105D33]/40">
              <LayoutGrid className="h-7 w-7 text-[#105D33]" />
            </span>
            <span className="text-[11px] font-semibold leading-tight text-[#334155] sm:text-[12px]">
              More Cuisines
            </span>
          </Link>
        </div>
      </section>

      <RestaurantSection
        title="Featured Restaurants"
        href="/restaurant/discover"
        loading={loading}
        error={friendlyError}
        empty={error === "empty"}
        restaurants={featured}
        country={country}
        onChangeLocation={() => {
          const next = window.prompt("Change location country", country || "Haiti");
          if (next?.trim()) {
            setCountry(next.trim());
            shopping.setGuestCountry(next.trim());
          }
        }}
      />

      {!loading && openNow.length > 0 ? (
        <RestaurantSection
          title="Open Now"
          href="/restaurant/discover?openNow=1"
          restaurants={openNow}
        />
      ) : null}

      {!loading && newest.length > 0 ? (
        <RestaurantSection
          title="New Restaurants"
          href="/restaurant/discover?sort=new"
          restaurants={newest}
        />
      ) : null}
    </RestaurantShell>
  );
}

function RestaurantSection({
  title,
  href,
  restaurants = [],
  loading,
  error,
  empty,
  country,
  onChangeLocation,
}: {
  title: string;
  href: string;
  restaurants?: Restaurant[];
  loading?: boolean;
  error?: string | null;
  empty?: boolean;
  country?: string;
  onChangeLocation?: () => void;
}) {
  const { t } = useTranslation();
  return (
    <section className="mb-8" data-testid={`restaurant-section-${title.toLowerCase().replace(/\s+/g, "-")}`}>
      <div className="mb-3 flex items-end justify-between gap-3">
        <h2 className="text-[18px] font-extrabold tracking-tight text-[#0F172A] sm:text-[20px]">{title}</h2>
        <Link href={href} className="text-[13px] font-bold text-[#105D33] hover:underline">
          View All →
        </Link>
      </div>
      {error ? (
        <p className="mb-3 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700">{error}</p>
      ) : null}
      {loading ? (
        <div className="fm-desktop-uniform-grid grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4 xl:grid-cols-5">
          {Array.from({ length: 4 }).map((_, i) => (
            <RestaurantCardSkeleton key={i} />
          ))}
        </div>
      ) : empty || restaurants.length === 0 ? (
        <RestaurantEmpty
          title={t("restaurant.emptyAreaTitle", { defaultValue: "No restaurants available in your area" })}
          body={t("restaurant.emptyAreaBody", {
            defaultValue: country
              ? `No published restaurants found for ${country} yet. Change location or list your kitchen.`
              : "Choose a location or list your restaurant to get started.",
          })}
          action={
            <div className="flex flex-wrap gap-2">
              {onChangeLocation ? (
                <button
                  type="button"
                  className="inline-flex h-11 w-fit items-center rounded-lg border border-[#105D33]/30 bg-white px-4 text-sm font-bold text-[#105D33]"
                  onClick={onChangeLocation}
                  data-testid="restaurant-empty-change-location"
                >
                  Change Location
                </button>
              ) : null}
              <Link
                href="/restaurant/discover"
                className="inline-flex h-11 w-fit items-center rounded-lg border border-[#105D33]/30 bg-white px-4 text-sm font-bold text-[#105D33]"
              >
                Explore Other Cuisines
              </Link>
              <Link
                href="/restaurant/add"
                className="inline-flex h-11 w-fit items-center gap-2 rounded-lg bg-[#105D33] px-4 text-sm font-bold text-white"
              >
                <Plus className="h-4 w-4" />
                Add Restaurant
              </Link>
            </div>
          }
        />
      ) : (
        <div className="fm-desktop-uniform-grid grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4 xl:grid-cols-5">
          {restaurants.map((r) => (
            <RestaurantCard key={r.id} restaurant={r} desktop />
          ))}
        </div>
      )}
    </section>
  );
}

export default function FlexaRestaurant() {
  return (
    <RestaurantPageGate>
      <RestaurantHomeCatalog />
    </RestaurantPageGate>
  );
}
