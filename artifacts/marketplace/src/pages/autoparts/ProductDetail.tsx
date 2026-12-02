import { useEffect, useMemo, useState } from "react";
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
  const [activeImage, setActiveImage] = useState(0);

  useEffect(() => {
    if (!id) return;
    let cancelled = false;
    setLoading(true);
    fetchAutopartsListing(id)
      .then((row) => {
        if (!cancelled) {
          setListing(row);
          setActiveImage(0);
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

  const gallery = useMemo(() => {
    if (!listing) return [] as string[];
    const urls = [
      ...(listing.imageUrls || []),
      listing.imageUrl || "",
    ].filter(Boolean);
    return [...new Set(urls)];
  }, [listing]);

  const image = gallery[activeImage] || gallery[0];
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
      <AutopartsShell
        title={listing?.title || t("autoparts.productDetail", { defaultValue: "Product" })}
      >
        {loading ? (
          <p className="text-sm text-muted-foreground">
            {t("common.loading", { defaultValue: "Loading…" })}
          </p>
        ) : error && !listing ? (
          <AutopartsEmpty
            title={t("autoparts.productNotFound", { defaultValue: "Product not found" })}
            body={error || ""}
          />
        ) : !listing ? (
          <AutopartsEmpty
            title={t("autoparts.productNotFound", { defaultValue: "Product not found" })}
            body=""
          />
        ) : (
          <div className="space-y-4">
            <div className="overflow-hidden rounded-2xl border border-[rgba(11,57,41,0.12)] bg-white shadow-sm">
              <div className="aspect-[16/10] bg-[#E8F3EC]">
                {image ? (
                  <img src={image} alt="" className="h-full w-full object-cover" />
                ) : null}
              </div>
              {gallery.length > 1 ? (
                <div className="flex gap-2 overflow-x-auto px-3 py-2">
                  {gallery.map((src, idx) => (
                    <button
                      key={`${src}-${idx}`}
                      type="button"
                      onClick={() => setActiveImage(idx)}
                      className={`h-14 w-14 shrink-0 overflow-hidden rounded-lg border ${
                        activeImage === idx
                          ? "border-[#287A55] ring-2 ring-[#287A55]/25"
                          : "border-[rgba(11,57,41,0.12)]"
                      }`}
                    >
                      <img src={src} alt="" className="h-full w-full object-cover" />
                    </button>
                  ))}
                </div>
              ) : null}
              <div className="space-y-2 p-4">
                <p className="inline-flex rounded-full bg-[#E8F3EC] px-2.5 py-1 text-[10px] font-bold uppercase tracking-wide text-[#287A55]">
                  {t("autoparts.fromAutoParts", { defaultValue: "From Auto Parts" })}
                </p>
                <h2 className="text-xl font-black text-[#0F172A]">{listing.title}</h2>
                <p className="text-lg font-extrabold text-[#287A55]">
                  {formatAutopartsPrice(listing.price, listing.currency)}
                </p>
                <dl className="grid grid-cols-2 gap-2 text-xs">
                  {listing.brand && (
                    <>
                      <dt className="text-muted-foreground">
                        {t("autoparts.brand", { defaultValue: "Brand" })}
                      </dt>
                      <dd className="font-semibold">{listing.brand}</dd>
                    </>
                  )}
                  {listing.oemNumber && (
                    <>
                      <dt className="text-muted-foreground">
                        {t("autoparts.oem", { defaultValue: "OEM number" })}
                      </dt>
                      <dd className="font-semibold">{listing.oemNumber}</dd>
                    </>
                  )}
                  {listing.barcode && (
                    <>
                      <dt className="text-muted-foreground">
                        {t("autoparts.barcode", { defaultValue: "Barcode" })}
                      </dt>
                      <dd className="font-semibold">{listing.barcode}</dd>
                    </>
                  )}
                  {listing.condition && (
                    <>
                      <dt className="text-muted-foreground">
                        {t("autoparts.condition", { defaultValue: "Condition" })}
                      </dt>
                      <dd className="font-semibold">{listing.condition}</dd>
                    </>
                  )}
                  {listing.store?.name && (
                    <>
                      <dt className="text-muted-foreground">
                        {t("autoparts.storeDetail", { defaultValue: "Store" })}
                      </dt>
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
                    className="inline-flex text-xs font-bold text-[#287A55]"
                  >
                    {t("autoparts.viewStore", { defaultValue: "View Store" })} →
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
              className="flex w-full items-center justify-center gap-2 rounded-xl bg-[#0B3929] px-4 py-3.5 text-sm font-bold text-white disabled:opacity-60"
            >
              <MessageCircle className="h-4 w-4" />
              {chatting
                ? t("common.loading", { defaultValue: "Loading…" })
                : t("autoparts.messageSeller", { defaultValue: "Message Seller" })}
            </button>

            <Link
              href={`/autoparts/compatibility?listingId=${listing.id}`}
              className="block rounded-xl border border-[rgba(11,57,41,0.12)] bg-white px-4 py-3 text-sm font-bold text-[#0F172A]"
            >
              {t("autoparts.checkCompatibility", { defaultValue: "Check compatibility" })}
            </Link>
          </div>
        )}
      </AutopartsShell>
    </AutopartsPageGate>
  );
}
