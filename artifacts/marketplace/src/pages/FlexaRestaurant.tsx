import { useEffect, useMemo, useState } from "react";
import { Link, useLocation } from "wouter";
import { useTranslation } from "react-i18next";
import { Clock, LayoutGrid, Store } from "lucide-react";
import { useAuth } from "@/contexts/auth";
import { useShoppingLocation } from "@/contexts/shopping-location";
import { RestaurantPageGate } from "@/components/restaurant/RestaurantPageGate";
import { RestaurantEmpty, RestaurantShell } from "@/components/restaurant/RestaurantShell";
import {
  browseCategoryLabel,
  fallbackBrowseCategories,
  type BrowseCuisineCategory,
} from "@/lib/restaurantCountryCuisines";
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

function homePrice(amount: number, currency: string) {
  if (String(currency || "").toUpperCase() === "HTG") {
    const value = Number(amount) || 0;
    const text = Number.isInteger(value)
      ? value.toLocaleString("en-US")
      : value.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
    return `HTG ${text}`;
  }
  return formatMoney(amount, currency);
}

function DishCard({ dish }: { dish: HomeFeedDish }) {
  const photo = dish.photos?.[0];
  return (
    <Link
      href={`/restaurant/${dish.restaurantId}/dish/${dish.id}`}
      className="overflow-hidden rounded-2xl bg-white shadow-sm"
      data-testid={`restaurant-home-dish-${dish.id}`}
    >
      <div className="aspect-[4/3] overflow-hidden bg-[#F5F7F6]">
        {photo ? <img src={photo} alt="" className="h-full w-full object-cover" loading="lazy" /> : null}
      </div>
      <div className="space-y-1 p-3">
        <p className="line-clamp-2 min-h-[2.5rem] text-[15px] font-extrabold leading-tight text-[#111827]">{dish.name}</p>
        <p className="text-[15px] font-black text-[#008A36]">{homePrice(Number(dish.price) || 0, dish.currency || "USD")}</p>
        {dish.restaurantName ? (
          <p className="flex items-center gap-1 truncate text-xs font-semibold text-[#667085]">
            <Store className="h-3.5 w-3.5 shrink-0" />
            {dish.restaurantName}
          </p>
        ) : null}
      </div>
    </Link>
  );
}

function NearbyCard({ restaurant }: { restaurant: Restaurant }) {
  const { t, i18n } = useTranslation();
  const open = !!(restaurant.openNow || restaurant.isOpenNow) && !restaurant.temporarilyClosed;
  const cover = restaurant.coverUrl || restaurant.menuPreview?.[0]?.photos?.[0] || restaurant.logoUrl || null;
  const lang = (i18n.language || "fr").slice(0, 2);
  const cuisine = (restaurant.cuisineTags || []).slice(0, 2).map((tag) => {
    if (/haitian|haïtien|ayisyen/i.test(tag)) {
      return lang === "ht" ? "Manje Ayisyen" : lang === "en" ? "Haitian cuisine" : lang === "es" ? "Comida haitiana" : "Cuisine haïtienne";
    }
    return tag;
  }).join(" · ");
  const minutes = restaurant.estimatedPrepMinutes;
  const freeDelivery = restaurant.deliveryFee != null && Number(restaurant.deliveryFee) === 0 && restaurant.fulfillment !== "pickup";
  const prep = minutes != null && Number.isFinite(minutes) ? `${minutes} min` : null;

  return (
    <Link
      href={`/restaurant/${restaurant.id}`}
      className="flex min-h-[132px] overflow-hidden rounded-[18px] bg-white shadow-sm"
      data-testid={`restaurant-card-${restaurant.id}`}
    >
      <div className="w-[46%] shrink-0 bg-[#F5F7F6]">
        {cover ? <img src={cover} alt="" className="h-full w-full object-cover" loading="lazy" /> : null}
      </div>
      <div className="flex min-w-0 flex-1 flex-col justify-center px-3 py-3">
        <span className={`mb-1 self-end rounded-full px-2.5 py-1 text-[11px] font-extrabold ${open ? "bg-[#008A36] text-white" : "bg-[#F2F4F7] text-[#667085]"}`}>
          {open ? t("restaurant.openBadge", { defaultValue: "Open" }) : t("restaurant.closed", { defaultValue: "Closed" })}
        </span>
        <p className="text-[18px] font-black leading-tight text-[#111827]">{restaurant.name}</p>
        {cuisine ? <p className="mt-1 truncate text-[13px] font-semibold text-[#667085]">{cuisine}</p> : null}
        {prep || freeDelivery ? (
          <p className="mt-1 flex items-start gap-1 text-[13px] font-semibold text-[#667085]">
            <Clock className="mt-0.5 h-3.5 w-3.5 shrink-0" />
            <span>
              {prep}
              {prep && freeDelivery ? " · " : ""}
              {freeDelivery ? <span className="text-[#008A36]">{t("restaurant.freeDelivery", { defaultValue: "Free delivery" })}</span> : null}
            </span>
          </p>
        ) : null}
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
  const [cuisine, setCuisine] = useState("");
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
      .then((next) => {
        if (!cancelled && next.length) setBrowseCategories(next.filter((category) => !String(category.slug).startsWith("dish-")));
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
    setLoading(true);
    setRows([]);
    setDailyMenu([]);
    fetchRestaurantHomeFeed({
      q: debouncedQ || undefined,
      country: country || undefined,
      cuisine: cuisine || undefined,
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
    };
  }, [debouncedQ, country, cuisine]);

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
      home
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
      <section className="mb-5" data-testid="restaurant-cuisine-grid">
        <div className="flex gap-2 overflow-x-auto pb-1">
          {browseCategories.map((category) => {
            const selected = (category.query || "") === cuisine;
            const all = category.slug === "all" || !category.query;
            return (
              <button
                key={category.slug}
                type="button"
                onClick={() => setCuisine(category.query || "")}
                className={`flex shrink-0 items-center gap-2 rounded-full py-1.5 pl-1.5 pr-3 text-left ${selected ? "bg-[#008A36] text-white" : "bg-white text-[#111827]"}`}
                data-testid={`restaurant-home-cuisine-${category.slug}`}
              >
                {all ? (
                  <span className={`flex h-8 w-8 items-center justify-center rounded-full ${selected ? "text-white" : "text-[#008A36]"}`}>
                    <LayoutGrid className="h-4 w-4" />
                  </span>
                ) : (
                  <img src={category.image} alt="" className="h-10 w-10 rounded-full object-cover" loading="lazy" />
                )}
                <span className="max-w-[84px] text-[12px] font-bold leading-tight">{browseCategoryLabel(category, lang)}</span>
              </button>
            );
          })}
        </div>
      </section>

      {friendlyError ? <p className="mb-3 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700">{friendlyError}</p> : null}

      <section className="mb-6" data-testid="restaurant-nearby-rail">
        <div className="mb-3 flex items-end justify-between gap-3">
          <h2 className="text-[20px] font-black tracking-tight text-[#111827]">
            {t("restaurant.nearYouRestaurants", { defaultValue: "Restaurants near you" })}
          </h2>
          <Link href="/restaurant/discover" className="text-[13px] font-extrabold text-[#008A36]" data-testid="restaurant-home-nearby-all">
            {t("restaurant.viewAll", { defaultValue: "View all" })} ›
          </Link>
        </div>
        {loading ? <p className="text-sm text-muted-foreground">{t("common.loading", { defaultValue: "Loading…" })}</p> : null}
        {!loading && (error === "empty" || nearby.length === 0) ? (
          <RestaurantEmpty
            title={t("restaurant.emptyAreaTitle", { defaultValue: "No restaurants available in your area" })}
            body={t("restaurant.emptyAreaBody", { defaultValue: "Change location or list your kitchen from your profile." })}
          />
        ) : (
          <div className="space-y-3">
            {nearby.map((restaurant) => (
              <NearbyCard key={restaurantCanonicalId(restaurant)} restaurant={restaurant} />
            ))}
          </div>
        )}
      </section>

      {!loading && dailyMenu.length > 0 ? (
        <section className="mb-8" data-testid="restaurant-daily-menu-rail">
          <div className="mb-3 flex items-end justify-between gap-3">
            <h2 className="text-[20px] font-black tracking-tight text-[#111827]">
              {t("restaurant.menuOfTheDay", { defaultValue: "Daily menu" })}
            </h2>
            <Link href="/restaurant/discover" className="text-[13px] font-extrabold text-[#008A36]" data-testid="restaurant-home-menu-all">
              {t("restaurant.viewAll", { defaultValue: "View all" })} ›
            </Link>
          </div>
          <div className="grid grid-cols-2 gap-3">
            {dailyMenu.map((dish) => (
              <DishCard key={dishCanonicalId(dish)} dish={dish} />
            ))}
          </div>
        </section>
      ) : null}
    </RestaurantShell>
  );
}

export default function FlexaRestaurant() {
  return (
    <RestaurantPageGate>
      <RestaurantHomeCatalog />
    </RestaurantPageGate>
  );
}
