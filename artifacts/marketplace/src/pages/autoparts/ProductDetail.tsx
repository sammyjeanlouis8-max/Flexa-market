import { useEffect, useMemo, useRef, useState } from "react";
import { Link, useLocation, useRoute } from "wouter";
import { useTranslation } from "react-i18next";
import { MessageCircle, ShoppingBag } from "lucide-react";
import { AutopartsPageGate } from "@/components/autoparts/AutopartsPageGate";
import { AutopartsEmpty, AutopartsShell } from "@/components/autoparts/AutopartsShell";
import { useAuth } from "@/contexts/auth";
import {
  createAutopartsOrder,
  fetchAutopartsListing,
  formatAutopartsPrice,
  startAutopartsChat,
  type AutopartsListing,
} from "@/lib/autopartsApi";
import { captureAutopartsPageForChat } from "@/lib/autopartsNavContext";
import { addAutopartsCartItem } from "@/lib/autopartsCart";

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
  const attempt = useRef<{ details: string; key: string; confirmedKey?: string } | null>(null);
  const [buying, setBuying] = useState(false);
  const [fulfillmentMode, setFulfillmentMode] = useState<"pickup" | "delivery">("pickup");
  const [activeImage, setActiveImage] = useState(0);
  const [quantity, setQuantity] = useState(1);
  const [cartNote, setCartNote] = useState<string | null>(null);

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

  const onBuy = async () => {
    if (!listing || buying) return;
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
    setBuying(true);
    setError(null);
    try {
      const body: Record<string, unknown> = {
        listingId: listing.id,
        quantity,
        fulfillmentMode,
      };
      if (fulfillmentMode === "delivery") {
        const shippingAddress = window.prompt(
          t("autoparts.shippingAddressPrompt", { defaultValue: "Delivery address:" }),
        )?.trim();
        const shippingCity = window.prompt(
          t("autoparts.shippingCityPrompt", { defaultValue: "City:" }),
        )?.trim();
        if (!shippingAddress || !shippingCity) {
          setError(t("autoparts.shippingRequired", { defaultValue: "Address and city are required for delivery." }));
          return;
        }
        body.shippingAddress = shippingAddress;
        body.shippingCity = shippingCity;
        body.shippingName = user.name || undefined;
        body.shippingPhone = (user as any).phone || undefined;
      }
      const details = JSON.stringify([user?.id, body]);
      const previous = attempt.current;
      const checkoutKey = previous?.details === details ? previous.key : crypto.randomUUID();
      const confirmedKey = previous?.confirmedKey;
      attempt.current = { details, key: checkoutKey, confirmedKey };
      body.checkoutKey = checkoutKey;
      body.replacesCheckoutKey = confirmedKey === checkoutKey ? undefined : confirmedKey;
      const order = await createAutopartsOrder(body);
      attempt.current = { details, key: checkoutKey, confirmedKey: checkoutKey };
      setLocation(`/autoparts/orders/${order.id}?pay=1`);
    } catch (err: any) {
      setError(err?.message || t("autoparts.checkoutFailed", { defaultValue: "Checkout failed" }));
    } finally {
      setBuying(false);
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
              <div className="h-[200px] max-h-[240px] bg-[#E8F3EC] sm:h-[220px]">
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

            <div className="flex gap-2">
              <button
                type="button"
                onClick={() => setFulfillmentMode("pickup")}
                className={`flex-1 rounded-xl border px-3 py-2 text-xs font-bold ${
                  fulfillmentMode === "pickup"
                    ? "border-[#287A55] bg-[#E8F3EC] text-[#0B3929]"
                    : "border-[rgba(11,57,41,0.12)] bg-white"
                }`}
              >
                {t("autoparts.pickup", { defaultValue: "Pickup" })}
              </button>
              <button
                type="button"
                onClick={() => setFulfillmentMode("delivery")}
                className={`flex-1 rounded-xl border px-3 py-2 text-xs font-bold ${
                  fulfillmentMode === "delivery"
                    ? "border-[#287A55] bg-[#E8F3EC] text-[#0B3929]"
                    : "border-[rgba(11,57,41,0.12)] bg-white"
                }`}
              >
                {t("autoparts.delivery", { defaultValue: "Delivery" })}
              </button>
            </div>

            <div className="flex items-center gap-2">
              <button type="button" className="h-9 w-9 rounded-lg border" onClick={() => setQuantity((n) => Math.max(1, n - 1))}>
                −
              </button>
              <span className="min-w-6 text-center text-sm font-bold">{quantity}</span>
              <button
                type="button"
                className="h-9 w-9 rounded-lg border"
                onClick={() => setQuantity((n) => Math.min(listing.stockQuantity && listing.stockQuantity > 0 ? listing.stockQuantity : 99, n + 1))}
              >
                +
              </button>
            </div>

            <button
              type="button"
              data-testid="autoparts-add-cart"
              onClick={() => {
                addAutopartsCartItem({
                  listingId: listing.id,
                  title: listing.title,
                  price: listing.price,
                  currency: listing.currency,
                  quantity,
                  imageUrl: listing.imageUrl,
                  storeId: listing.storeId,
                });
                setCartNote(t("autoparts.addedToCart", { defaultValue: "Added to cart" }));
              }}
              className="flex w-full items-center justify-center rounded-xl border border-[#287A55] px-4 py-3 text-sm font-bold text-[#287A55]"
            >
              {t("autoparts.addToCart", { defaultValue: "Add to cart" })}
            </button>
            {cartNote ? <p className="text-xs font-semibold text-[#287A55]">{cartNote}</p> : null}

            <button
              type="button"
              onClick={() => void onBuy()}
              disabled={buying}
              data-testid="autoparts-buy-now"
              className="flex w-full items-center justify-center gap-2 rounded-xl bg-[#287A55] px-4 py-3.5 text-sm font-bold text-white disabled:opacity-60"
            >
              <ShoppingBag className="h-4 w-4" />
              {buying
                ? t("common.loading", { defaultValue: "Loading…" })
                : t("autoparts.buyNow", { defaultValue: "Buy / Checkout" })}
            </button>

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
