import { useEffect, useState } from "react";
import { Link } from "wouter";
import { useTranslation } from "react-i18next";
import { BadgeCheck, MapPin, Star } from "lucide-react";
import { useAuth } from "@/contexts/auth";
import { useShoppingLocation } from "@/contexts/shopping-location";
import { AutopartsPageGate } from "@/components/autoparts/AutopartsPageGate";
import { AutopartsEmpty, AutopartsShell } from "@/components/autoparts/AutopartsShell";
import { fetchAutopartsStores, type AutopartsStore } from "@/lib/autopartsApi";

export default function AutopartsStoresPage() {
  const { t } = useTranslation();
  const { user } = useAuth();
  const { country: shopCountry } = useShoppingLocation();
  const browseCountry = user?.country || shopCountry || undefined;
  const [stores, setStores] = useState<AutopartsStore[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    fetchAutopartsStores({ country: browseCountry, limit: 40 })
      .then((res) => {
        if (cancelled) return;
        setStores(res.stores);
        setError(null);
      })
      .catch((e: Error) => {
        if (!cancelled) {
          setStores([]);
          setError(e.message || "Error");
        }
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [browseCountry]);

  return (
    <AutopartsPageGate>
      <AutopartsShell
        title={t("autoparts.storesDirectory", { defaultValue: "Boutiques Autoparts" })}
        subtitle={t("autoparts.storesSubtitle", {
          defaultValue: "Annuaire des boutiques approuvées.",
        })}
      >
        {loading ? (
          <p className="text-sm text-muted-foreground">{t("common.loading", { defaultValue: "Loading…" })}</p>
        ) : error ? (
          <AutopartsEmpty
            title={t("autoparts.loadError", { defaultValue: "Could not load stores" })}
            body={error}
          />
        ) : stores.length === 0 ? (
          <AutopartsEmpty
            title={t("autoparts.emptyStoresTitle", { defaultValue: "Aucune boutique pour le moment" })}
            body={t("autoparts.emptyStoresBody", {
              defaultValue: "Les boutiques Autoparts approuvées apparaîtront ici.",
            })}
          />
        ) : (
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-3">
            {stores.map((store) => {
              const hasRating = store.ratingCount > 0 && store.avgRating > 0;
              return (
                <Link
                  key={store.id}
                  href={`/autoparts/store/${store.id}`}
                  className="flex gap-3 rounded-lg border border-[var(--ap-border,#e3e8e5)] bg-white p-3 transition-colors hover:border-[var(--ap-green,#008c4b)]"
                >
                  <div className="flex h-14 w-14 shrink-0 items-center justify-center overflow-hidden rounded-full bg-[hsl(152,30%,94%)]">
                    {store.logoUrl ? (
                      <img src={store.logoUrl} alt="" className="h-full w-full object-cover" data-testid="autoparts-store-card-logo" />
                    ) : (
                      <span className="font-black text-[hsl(152,45%,30%)]">
                        {store.name.slice(0, 1).toUpperCase()}
                      </span>
                    )}
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-1">
                      <p className="truncate text-sm font-bold">{store.name}</p>
                      {store.identityVerifiedBadge && (
                        <BadgeCheck className="h-4 w-4 text-[hsl(152,55%,35%)]" />
                      )}
                    </div>
                    <p className="mt-0.5 flex items-center gap-1 text-[11px] text-muted-foreground">
                      <MapPin className="h-3 w-3" />
                      {[store.city, store.country].filter(Boolean).join(", ")}
                    </p>
                    {hasRating && (
                      <p className="mt-1 flex items-center gap-1 text-xs font-semibold">
                        <Star className="h-3.5 w-3.5 fill-amber-400 text-amber-400" />
                        {store.avgRating.toFixed(1)} ({store.ratingCount})
                      </p>
                    )}
                  </div>
                </Link>
              );
            })}
          </div>
        )}
      </AutopartsShell>
    </AutopartsPageGate>
  );
}
