import { useEffect, useState } from "react";
import { Link, useRoute } from "wouter";
import { useTranslation } from "react-i18next";
import { AutopartsPageGate } from "@/components/autoparts/AutopartsPageGate";
import { AutopartsEmpty, AutopartsShell } from "@/components/autoparts/AutopartsShell";
import {
  fetchAutopartsListing,
  formatAutopartsPrice,
  type AutopartsListing,
} from "@/lib/autopartsApi";

export default function AutopartsProductDetailPage() {
  const { t } = useTranslation();
  const [, params] = useRoute("/autoparts/product/:id");
  const id = params?.id;
  const [listing, setListing] = useState<AutopartsListing | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!id) return;
    let cancelled = false;
    setLoading(true);
    fetchAutopartsListing(id)
      .then((row) => {
        if (!cancelled) {
          setListing(row);
          setError(null);
        }
      })
      .catch((e: Error) => {
        if (!cancelled) {
          setListing(null);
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

  const image = listing?.imageUrl || listing?.imageUrls?.[0];

  return (
    <AutopartsPageGate>
      <AutopartsShell title={listing?.title || t("autoparts.productDetail", { defaultValue: "Produit" })}>
        {loading ? (
          <p className="text-sm text-muted-foreground">{t("common.loading", { defaultValue: "Loading…" })}</p>
        ) : error || !listing ? (
          <AutopartsEmpty
            title={t("autoparts.productNotFound", { defaultValue: "Produit introuvable" })}
            body={error || ""}
          />
        ) : (
          <div className="space-y-4">
            <div className="overflow-hidden rounded-2xl border border-[hsl(152,20%,88%)] bg-white">
              <div className="aspect-[16/10] bg-muted">
                {image ? <img src={image} alt="" className="h-full w-full object-cover" /> : null}
              </div>
              <div className="space-y-2 p-4">
                <h2 className="text-xl font-black">{listing.title}</h2>
                <p className="text-lg font-extrabold text-[hsl(152,45%,30%)]">
                  {formatAutopartsPrice(listing.price, listing.currency)}
                </p>
                <dl className="grid grid-cols-2 gap-2 text-xs">
                  {listing.brand && (
                    <>
                      <dt className="text-muted-foreground">{t("autoparts.brand", { defaultValue: "Marque" })}</dt>
                      <dd className="font-semibold">{listing.brand}</dd>
                    </>
                  )}
                  {listing.oemNumber && (
                    <>
                      <dt className="text-muted-foreground">{t("autoparts.oem", { defaultValue: "N° OEM" })}</dt>
                      <dd className="font-semibold">{listing.oemNumber}</dd>
                    </>
                  )}
                  {listing.barcode && (
                    <>
                      <dt className="text-muted-foreground">{t("autoparts.barcode", { defaultValue: "Code-barres" })}</dt>
                      <dd className="font-semibold">{listing.barcode}</dd>
                    </>
                  )}
                  {listing.condition && (
                    <>
                      <dt className="text-muted-foreground">{t("autoparts.condition", { defaultValue: "État" })}</dt>
                      <dd className="font-semibold">{listing.condition}</dd>
                    </>
                  )}
                </dl>
                {listing.description && (
                  <p className="text-sm text-muted-foreground">{listing.description}</p>
                )}
                {listing.storeId && (
                  <Link
                    href={`/autoparts/store/${listing.storeId}`}
                    className="inline-flex text-xs font-bold text-[hsl(152,45%,35%)]"
                  >
                    {t("autoparts.viewStore", { defaultValue: "Voir la boutique" })} →
                  </Link>
                )}
              </div>
            </div>
            <Link
              href={`/autoparts/compatibility?listingId=${listing.id}`}
              className="block rounded-xl border border-[hsl(152,20%,88%)] bg-white px-4 py-3 text-sm font-bold"
            >
              {t("autoparts.checkCompatibility", { defaultValue: "Vérifier la compatibilité" })}
            </Link>
          </div>
        )}
      </AutopartsShell>
    </AutopartsPageGate>
  );
}
