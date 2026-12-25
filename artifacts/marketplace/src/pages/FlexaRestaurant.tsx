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
import { buildRestaurantHeroSlides } from "@/lib/restaurantHomepageCatalog";
import {
  browseCategoryLabel,
  fallbackBrowseCategories,
  type BrowseCuisineCategory,
} from "@/lib/restaurantCountryCuisines";
import { formatDishAvailabilityLine } from "@/lib/restaurantAvailability";
import {
  dishCanonicalId,
  restaurantCanonicalId,
  uniqueByCanonicalId,
} from "@/lib/restaurantHomeDedupe";
import {
  fetchRestaurantBrowseCategories,
  fetchRestaurantHomeFeed,
  formatMoney,
  type HomeFeedDish,
  type Restaurant,
} from "@/lib/restaurantApi";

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
      className="flex h-full min-h-[240px] flex-col rounded-xl border border-border bg-white p-4 shadow-sm"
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
          t("restaurant.listStep1", { defaultValue: "Create your restaurant page" }),
          t("restaurant.listStep2", { defaultValue: "Add your menu and dishes" }),
          t("restaurant.listStep3", { defaultValue: "Receive orders and customers" }),
          t("restaurant.listStep4", { defaultValue: "Grow your business online" }),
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

function DishCard({ dish }: { dish: HomeFeedDish }) {
  const { i18n } = useTranslation();
  const lang = (i18n.language || "fr").slice(0, 2);
  const photo = dish.photos?.[0];
  return (
    <Link
      href={`/restaurant/${dish.restaurantId}?dishId=${dish.id}`}
      className="group overflow-hidden rounded-2xl border border-border bg-white shadow-sm"
      data-testid={`restaurant-home-dish-${dish.id}`}
    >
      <div className="aspect-[4/3] overflow-hidden bg-[#F5F7F6]">
        {photo ? (
          <img
            src={photo}
            alt=""
            className="h-full w-full object-cover transition group-hover:scale-[1.02]"
            loading="lazy"
          />
        ) : null}
      </div>
      <div className="space-y-1 p-3">
        <p className="line-clamp-2 text-sm font-extrabold text-[#111827]">{dish.name}</p>
        <p className="text-sm font-black text-[#008A36]">
          {formatMoney(Number(dish.price) || 0, dish.currency || "USD")}
        </p>
        {dish.restaurantName ? (
          <p className="truncate text-xs font-semibold text-[#667085]">{dish.restaurantName}</p>
        ) : null}
        <p className="text-[11px] font-semibold text-[#475569]">{formatDishAvailabilityLine(dish, lang)}</p>
      </div>
    </Link>
  );
}

function RestaurantHomeCatalog() {
  const { t, i18n } = useTranslation();
  const lang = (i18n.language || "fr").slice(0, 2);
  const { user } = useAuth();
  const shopping = useShoppingLocation();
  const [, setLocation] = useLocation();
  const [q, setQ] = useState("");
  const [debouncedQ, setDebouncedQ] = useState("");
  const [country, setCountry] = useState(user?.country || shopping.country || "Haiti");
  const [browseCategories, setBrowseCategories] = useState<BrowseCuisineCategory[]>(
    fallbackBrowseCategories(user?.country || shopping.country || "Haiti"),
  );
  const [rows, setRows] = useState<Restaurant[]>([]);
  const [dailyMenu, setDailyMenu] = useState<HomeFeedDish[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<"auth" | "restricted" | "load" | "empty" | null>(null);

  useEffect(() => {
    if (user?.country) setCountry(user.country);
    else if (shopping.country) setCountry(shopping.country);
  }, [user?.country, shopping.country]);

  useEffect(() => {
    let cancelled = false;
    setBrowseCategories(fallbackBrowseCategories(country));
    fetchRestaurantBrowseCategories(country)
      .then((rows) => {
        if (!cancelled && rows.length) setBrowseCategories(rows);
      })
      .catch(() => {
        if (!cancelled) setBrowseCategories(fallbackBrowseCategories(country));
      });
    return () => {
      cancelled = true;
    };
  }, [country]);

  useEffect(() => {
    const id = window.setTimeout(() => setDebouncedQ(q.trim()), 300);
    return () => window.clearTimeout(id);
  }, [q]);

  useEffect(() => {
    let cancelled = false;
    const ac = new AbortController();
    setLoading(true);
    setRows([]);
    setDailyMenu([]);
    fetchRestaurantHomeFeed({
      q: debouncedQ || undefined,
      country: country || undefined,
      restaurantLimit: 20,
      dishLimit: 20,
    })
      .then((feed) => {
        if (cancelled) return;
        const restaurants = uniqueByCanonicalId(feed.restaurants, (r) => restaurantCanonicalId(r));
        const dishes = uniqueByCanonicalId(feed.dailyMenu, (d) => dishCanonicalId(d));
        setRows(restaurants);
        setDailyMenu(dishes);
        setError(restaurants.length === 0 && dishes.length === 0 ? "empty" : null);
      })
      .catch((err: Error & { status?: number; code?: string }) => {
        if (cancelled) return;
        setRows([]);
        setDailyMenu([]);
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
      ac.abort();
    };
  }, [debouncedQ, country]);

  // Single nearby collection — never duplicate the same restaurant across sections.
  const nearby = useMemo(
    () => uniqueByCanonicalId(rows, (r) => restaurantCanonicalId(r)),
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
          {browseCategories.filter((c) => c.slug !== "all").map((c) => (
            <Link
              key={c.slug}
              href={c.query ? `/restaurant/discover?cuisine=${encodeURIComponent(c.query)}` : "/restaurant/discover"}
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
                {browseCategoryLabel(c, lang)}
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
              {t("restaurant.moreCuisines", { defaultValue: "More Cuisines" })}
            </span>
          </Link>
        </div>
      </section>

      <RestaurantSection
        title={t("restaurant.nearYouRestaurants", { defaultValue: "Restaurants near you" })}
        href="/restaurant/discover"
        loading={loading}
        error={friendlyError}
        empty={error === "empty"}
        restaurants={nearby}
        country={country}
        onChangeLocation={() => {
          const next = window.prompt("Change location country", country || "Haiti");
          if (next?.trim()) {
            setCountry(next.trim());
            shopping.setGuestCountry(next.trim());
          }
        }}
      />

      {!loading && dailyMenu.length > 0 ? (
        <section className="mb-8" data-testid="restaurant-section-menu-du-jour">
          <div className="mb-3 flex items-end justify-between gap-3">
            <h2 className="text-[18px] font-extrabold tracking-tight text-[#0F172A] sm:text-[20px]">
              {t("restaurant.menuOfTheDay", { defaultValue: "Daily menu" })}
            </h2>
            <Link href="/restaurant/discover" className="text-[13px] font-bold text-[#105D33] hover:underline">
              {t("restaurant.viewAll", { defaultValue: "View all" })} →
            </Link>
          </div>
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5 xl:grid-cols-6">
            {dailyMenu.map((d) => (
              <DishCard key={dishCanonicalId(d)} dish={d} />
            ))}
          </div>
        </section>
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
          {t("restaurant.viewAll", { defaultValue: "View all" })} →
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
            <RestaurantCard key={restaurantCanonicalId(r)} restaurant={r} desktop />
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
