import { useEffect, useState } from "react";
import { Link, useLocation, useRoute } from "wouter";
import { useTranslation } from "react-i18next";
import { MessageCircle } from "lucide-react";
import { AutopartsPageGate } from "@/components/autoparts/AutopartsPageGate";
import { AutopartsEmpty, AutopartsShell } from "@/components/autoparts/AutopartsShell";
import { useAuth } from "@/contexts/auth";
import {
  fetchAutopartsListing,
  formatAutopartsPrice,
  startAutopartsChat,
  type AutopartsListing,
} from "@/lib/autopartsApi";
import { captureAutopartsPageForChat } from "@/lib/autopartsNavContext";

export default function AutopartsProductDetailPage() {
  const { t } = useTranslation();
  const { user, token } = useAuth();
  const [, setLocation] = useLocation();
  const [, params] = useRoute("/autoparts/product/:id");
  const id = params?.id;
  const [listing, setListing] = useState<AutopartsListing | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [chatting, setChatting] = useState(false);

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
  const sellerId = listing?.store?.ownerId;

  const onMessageSeller = async () => {
    if (!listing || chatting) return;
    if (!token || !user) {
      setLocation(`/login?next=${encodeURIComponent(`/autoparts/product/${listing.id}`)}`);
      return;
    }
    if (sellerId && user.id === sellerId) {
      setError(
        t("autoparts.ownListing", {
          defaultValue: "That's your listing — open Autoparts Center to edit it.",
        }),
      );
      return;
    }
    setChatting(true);
    setError(null);
    try {
      captureAutopartsPageForChat({ listingId: listing.id });
      const conv = await startAutopartsChat({
        listingId: listing.id,
        sellerId: sellerId || undefined,
      });
      setLocation(`/messages/${conv.id}`);
    } catch (err: any) {
      setError(
        err?.message ||
          t("autoparts.chatFailed", { defaultValue: "Could not start chat" }),
      );
    } finally {
      setChatting(false);
    }
  };

  return (
    <AutopartsPageGate>
      <AutopartsShell title={listing?.title || t("autoparts.productDetail", { defaultValue: "Produit" })}>
        {loading ? (
          <p className="text-sm text-muted-foreground">{t("common.loading", { defaultValue: "Loading…" })}</p>
        ) : error && !listing ? (
          <AutopartsEmpty
            title={t("autoparts.productNotFound", { defaultValue: "Produit introuvable" })}
            body={error || ""}
          />
        ) : !listing ? (
          <AutopartsEmpty
            title={t("autoparts.productNotFound", { defaultValue: "Produit introuvable" })}
            body=""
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
                  {listing.store?.name && (
                    <>
                      <dt className="text-muted-foreground">{t("autoparts.storeDetail", { defaultValue: "Boutique" })}</dt>
                      <dd className="font-semibold">{listing.store.name}</dd>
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

            {error ? (
              <p className="text-sm font-medium text-destructive" role="alert">
                {error}
              </p>
            ) : null}

            <button
              type="button"
              onClick={onMessageSeller}
              disabled={chatting}
              data-testid="autoparts-message-seller"
              className="flex w-full items-center justify-center gap-2 rounded-xl bg-[hsl(152,45%,28%)] px-4 py-3.5 text-sm font-bold text-white disabled:opacity-60"
            >
              <MessageCircle className="h-4 w-4" />
              {chatting
                ? t("common.loading", { defaultValue: "Loading…" })
                : t("listing.messageSeller", { defaultValue: "Message Seller" })}
            </button>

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
