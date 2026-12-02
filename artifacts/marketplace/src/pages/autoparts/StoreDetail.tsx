import { useEffect, useState } from "react";
import { Link, useRoute } from "wouter";
import { useTranslation } from "react-i18next";
import { BadgeCheck, MapPin, Phone, Star } from "lucide-react";
import { AutopartsPageGate } from "@/components/autoparts/AutopartsPageGate";
import { AutopartsEmpty, AutopartsShell } from "@/components/autoparts/AutopartsShell";
import {
  fetchAutopartsListings,
  fetchAutopartsStore,
  formatAutopartsPrice,
  type AutopartsListing,
  type AutopartsStore,
} from "@/lib/autopartsApi";

export default function AutopartsStoreDetailPage() {
  const { t } = useTranslation();
  const [, params] = useRoute("/autoparts/store/:id");
  const id = params?.id;
  const [store, setStore] = useState<AutopartsStore | null>(null);
  const [listings, setListings] = useState<AutopartsListing[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!id) return;
    let cancelled = false;
    setLoading(true);
    Promise.all([
      fetchAutopartsStore(id),
      fetchAutopartsListings({ storeId: Number(id), limit: 40 }).catch(() => []),
    ])
      .then(([s, items]) => {
        if (cancelled) return;
        setStore(s);
        setListings(items);
        setError(null);
      })
      .catch((e: Error) => {
        if (!cancelled) {
          setStore(null);
          setError(e.message || "Error");
        }
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [id]);

  return (
    <AutopartsPageGate>
      <AutopartsShell title={store?.name || t("autoparts.storeDetail", { defaultValue: "Boutique" })}>
        {loading ? (
          <p className="text-sm text-muted-foreground">{t("common.loading", { defaultValue: "Loading…" })}</p>
        ) : error || !store ? (
          <AutopartsEmpty
            title={t("autoparts.storeNotFound", { defaultValue: "Boutique introuvable" })}
            body={error || t("autoparts.storeNotFoundBody", { defaultValue: "Cette boutique n'existe pas ou n'est pas encore publiée." })}
          />
        ) : (
          <div className="space-y-5">
            <div className="rounded-2xl border border-[hsl(152,20%,88%)] bg-white p-4">
              <div className="flex gap-3">
                <div className="flex h-16 w-16 shrink-0 items-center justify-center overflow-hidden rounded-xl bg-[hsl(152,30%,94%)]">
                  {store.logoUrl ? (
                    <img src={store.logoUrl} alt="" className="h-full w-full object-cover" />
                  ) : (
                    <span className="text-xl font-black text-[hsl(152,45%,30%)]">
                      {store.name.slice(0, 1).toUpperCase()}
                    </span>
                  )}
                </div>
                <div className="min-w-0">
                  <div className="flex items-center gap-1.5">
                    <h2 className="text-lg font-black">{store.name}</h2>
                    {store.identityVerifiedBadge && (
                      <BadgeCheck className="h-5 w-5 text-[hsl(152,55%,35%)]" />
                    )}
                  </div>
                  <p className="mt-1 flex items-center gap-1 text-xs text-muted-foreground">
                    <MapPin className="h-3.5 w-3.5" />
                    {[store.city, store.region, store.country].filter(Boolean).join(", ")}
                  </p>
                  {store.ratingCount > 0 && store.avgRating > 0 && (
                    <p className="mt-1 flex items-center gap-1 text-sm font-semibold">
                      <Star className="h-4 w-4 fill-amber-400 text-amber-400" />
                      {store.avgRating.toFixed(1)} ({store.ratingCount})
                    </p>
                  )}
                  {store.phone && (
                    <a href={`tel:${store.phone}`} className="mt-2 inline-flex items-center gap-1 text-xs font-bold text-[hsl(152,45%,35%)]">
                      <Phone className="h-3.5 w-3.5" /> {store.phone}
                    </a>
                  )}
                </div>
              </div>
              {store.description && (
                <p className="mt-3 text-sm text-muted-foreground">{store.description}</p>
              )}
            </div>

            <section className="space-y-3">
              <h3 className="text-base font-extrabold">
                {t("autoparts.storeProducts", { defaultValue: "Produits" })}
              </h3>
              {listings.length === 0 ? (
                <AutopartsEmpty
                  title={t("autoparts.emptyProductsTitle", { defaultValue: "Aucun produit" })}
                  body={t("autoparts.emptyProductsBody", {
                    defaultValue: "Cette boutique n'a pas encore de pièces publiées.",
                  })}
                />
              ) : (
                listings.map((item) => (
                  <Link
                    key={item.id}
                    href={`/autoparts/product/${item.id}`}
                    className="flex gap-3 rounded-xl border border-[hsl(152,20%,88%)] bg-white p-3"
                  >
                    <div className="h-14 w-14 shrink-0 overflow-hidden rounded-lg bg-muted">
                      {(item.imageUrl || item.imageUrls?.[0]) && (
                        <img
                          src={item.imageUrl || item.imageUrls![0]}
                          alt=""
                          className="h-full w-full object-cover"
                        />
                      )}
                    </div>
                    <div>
                      <p className="text-sm font-bold">{item.title}</p>
                      <p className="text-sm font-extrabold text-[hsl(152,45%,30%)]">
                        {formatAutopartsPrice(item.price, item.currency)}
                      </p>
                    </div>
                  </Link>
                ))
              )}
            </section>
          </div>
        )}
      </AutopartsShell>
    </AutopartsPageGate>
  );
}
