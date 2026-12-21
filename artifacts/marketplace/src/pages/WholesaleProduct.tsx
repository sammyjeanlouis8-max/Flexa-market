import { findWholesaleCategory } from "@/lib/wholesaleCategories";
import { catalogText, discountBands } from "../../../../lib/wholesale/catalog";
import { useEffect, useMemo, useRef, useState } from "react";
import { Link, useLocation, useRoute } from "wouter";
import { useTranslation } from "react-i18next";
import { Maximize2, MapPin, MessageCircle, Package, Warehouse } from "lucide-react";
import { useAuth } from "@/contexts/auth";
import { WholesaleProductActions } from "@/components/wholesale/WholesaleProductActions";
import { WholesaleProductCard } from "@/components/wholesale/WholesaleProductCard";
import { WholesaleShell } from "@/components/wholesale/WholesaleShell";
import { canAccessWholesale } from "@/lib/wholesaleAccess";
import {
  fetchWholesaleProduct,
  fetchWholesaleProducts,
  formatMoney,
  priceForQty,
  requestWholesaleQuote,
  startWholesaleChat,
  updateWholesaleProduct,
  type WholesaleProduct,
} from "@/lib/wholesaleApi";
import { captureWholesalePageForChat, restoreWholesaleScroll, readWholesaleNavContext } from "@/lib/wholesaleNavContext";
import { wholesaleDeliveryLocationExample } from "@/lib/wholesaleDeliveryExamples";
import {
  detectMobilePlatform,
  openWholesaleInNativeApp,
  storeUrlForPlatform,
  wholesaleShareUrl,
} from "@/lib/openNativeApp";
import { cn } from "@/lib/utils";
import { clampWholesaleQty } from "@/lib/wholesalePackaging";

export default function WholesaleProductPage() {
  const { t, i18n } = useTranslation();
  const { user, isLoading: authLoading } = useAuth();
  const [, setLocation] = useLocation();
  const [, params] = useRoute("/wholesale/products/:id");
  const id = Number(params?.id);
  const allowed = canAccessWholesale(user);
  const [product, setProduct] = useState<WholesaleProduct | null>(null);
  const [related, setRelated] = useState<WholesaleProduct[]>([]);
  const [imgIndex, setImgIndex] = useState(0);
  const preview = useRef<HTMLDialogElement>(null);
  const [qty, setQty] = useState(1);
  const [error, setError] = useState<string | null>(null);
  /** Chat/quote failures must not blank the PDP (Alibaba keeps the listing visible). */
  const [actionError, setActionError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [chatting, setChatting] = useState(false);
  const [quoting, setQuoting] = useState(false);
  const [ownerBusy, setOwnerBusy] = useState(false);
  const [deliveryLocation, setDeliveryLocation] = useState("");
  const [preferredDeliveryDate, setPreferredDeliveryDate] = useState("");
  const [additionalRequirements, setAdditionalRequirements] = useState("");
  const [showQuoteForm, setShowQuoteForm] = useState(false);
  const platform = detectMobilePlatform();
  const isMobile = platform === "ios" || platform === "android";
  const storeUrl = storeUrlForPlatform(platform);

  useEffect(() => {
    if (authLoading) return;
    if (!allowed) setLocation("/");
  }, [authLoading, allowed, setLocation]);

  // Mobile share landing: try native app once (no store hijack). CTA handles download.
  useEffect(() => {
    if (!product || !isMobile || !Number.isFinite(id) || id <= 0) return;
    return openWholesaleInNativeApp(id, { storeFallback: false });
  }, [product, isMobile, id]);

  useEffect(() => {
    if (!allowed) return;
    if (!Number.isFinite(id) || id <= 0) {
      setProduct(null);
      setError(t("wholesale.notFound", { defaultValue: "Product not found" }));
      setLoading(false);
      return;
    }
    let cancelled = false;
    setLoading(true);
    setActionError(null);
    fetchWholesaleProduct(id)
      .then(async (p) => {
        if (cancelled) return;
        setProduct(p);
        setImgIndex(0);
        setQty(Math.max(2, p.minOrderQty || 2));
        setError(null);
        setActionError(null);
        try {
          const list = await fetchWholesaleProducts({
            country: p.country || undefined,
            category: p.category || undefined,
            limit: 12,
          });
          if (!cancelled) {
            setRelated(list.filter((x) => x.id !== p.id).slice(0, 8));
          }
        } catch {
          if (!cancelled) setRelated([]);
        }
      })
      .catch((err: Error) => {
        if (!cancelled) {
          setProduct(null);
          setRelated([]);
          // Preserve country-mismatch / auth errors — never camouflage as generic missing product.
          setError(err.message || t("wholesale.notFound", { defaultValue: "Product not found" }));
        }
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [allowed, id, t, user?.id]);

  useEffect(() => {
    if (!allowed || loading) return;
    const ctx = readWholesaleNavContext();
    if (ctx?.productId === id || (ctx?.path || "").includes(`/wholesale/products/${id}`)) {
      restoreWholesaleScroll(ctx);
    }
  }, [allowed, loading, id]);

  const unit = useMemo(() => (product ? priceForQty(product, qty) : 0), [product, qty]);
  const copy = catalogText(i18n.language);
  const [expanded,setExpanded] = useState(false);
  const bands = product ? discountBands(product) : [];
  const unavailable = product?.stockVisible !== false && product?.stockQuantity != null && product.stockQuantity < Math.max(2,product.minOrderQty);
  const fulfillment = [product?.warehouse?.addressVisibility === "public" && product.warehouse.address,
    product?.offersWarehousePickup && copy("pickup"), product?.offersLocalDelivery && copy("delivery")].filter(Boolean).join(" · ");
  const total = unit * qty;
  const place = product
    ? [product.city, product.country].filter(Boolean).join(" · ")
    : "";
  const depot =
    product?.warehouseName ||
    (product?.offersWarehousePickup
      ? t("wholesale.pickup", { defaultValue: "Warehouse pickup available" })
      : null);

  const packagingReady = product?.wholesaleConfigComplete !== false;
  const viewerId = Number(user?.id ?? 0);
  const productSellerId = Number(product?.sellerId ?? 0);
  const warehouseSellerId = Number((product as { warehouse?: { sellerId?: number } } | null)?.warehouse?.sellerId ?? 0);
  const managedSellerId = Number(user?.managedSellerId ?? 0);
  const isOwner =
    !!product
    && (
      (product as { viewerIsOwner?: boolean }).viewerIsOwner === true
      || (
        viewerId > 0
        && (
          (productSellerId > 0 && viewerId === productSellerId)
          || (warehouseSellerId > 0 && viewerId === warehouseSellerId)
          || (managedSellerId > 0
            && (managedSellerId === productSellerId || managedSellerId === warehouseSellerId))
        )
      )
    );

  const onChatSeller = async () => {
    if (!product || chatting || unavailable) return;
    if (!user) return setLocation("/auth/login");
    if (isOwner) {
      setActionError(t("wholesale.ownListing", { defaultValue: "That's your listing — open Seller Center to edit it." }));
      return;
    }
    if (!packagingReady) {
      setActionError(
        t("wholesale.packagingIncompleteBuyer", {
          defaultValue:
            "This listing is missing wholesale packaging configuration. The seller must complete it before chat quotes.",
        }),
      );
      return;
    }
    setChatting(true);
    setActionError(null);
    try {
      captureWholesalePageForChat({ productId: product.id });
      const conv = await startWholesaleChat({
        sellerId: product.sellerId,
        productId: product.id,
        productTitle: product.title,
        qty,
      });
      setLocation(`/messages/${conv.id}`);
    } catch (err: any) {
      setActionError(err?.message || t("wholesale.chatFailed", { defaultValue: "Could not start chat" }));
    } finally {
      setChatting(false);
    }
  };

  const onRequestQuote = async () => {
    if (!product || quoting || unavailable) return;
    if (!user) return setLocation("/auth/login");
    if (isOwner) {
      setActionError(t("wholesale.ownListing", { defaultValue: "That's your listing — open Seller Center to edit it." }));
      return;
    }
    if (!packagingReady) {
      setActionError(
        t("wholesale.packagingIncompleteBuyer", {
          defaultValue:
            "This listing is missing wholesale packaging configuration. The seller must complete it before chat quotes.",
        }),
      );
      return;
    }
    setQuoting(true);
    setActionError(null);
    try {
      captureWholesalePageForChat({ productId: product.id });
      const result = await requestWholesaleQuote({
        sellerId: product.sellerId,
        productId: product.id,
        qty,
        deliveryLocation,
        preferredDeliveryDate,
        additionalRequirements,
      });
      setLocation(`/messages/${result.conversationId}`);
    } catch (err: any) {
      setActionError(err?.message || "Could not send quotation request");
    } finally {
      setQuoting(false);
    }
  };

  const onToggleVisibility = async () => {
    if (!product || !isOwner || ownerBusy) return;
    setOwnerBusy(true);
    setActionError(null);
    try {
      const nextStatus = product.status === "active" ? "hidden" : "active";
      const updated = await updateWholesaleProduct(product.id, { status: nextStatus });
      setProduct(updated);
    } catch (err: any) {
      setActionError(err?.message || "Could not update listing status");
    } finally {
      setOwnerBusy(false);
    }
  };

  const onDeleteListing = async () => {
    if (!product || !isOwner || ownerBusy) return;
    const ok = window.confirm(
      t("wholesale.deleteConfirm", {
        defaultValue: "Archive and remove this listing from public search?",
      }),
    );
    if (!ok) return;
    setOwnerBusy(true);
    setActionError(null);
    try {
      await updateWholesaleProduct(product.id, { status: "archived" });
      setLocation("/wholesale/seller");
    } catch (err: any) {
      setActionError(err?.message || "Could not remove listing");
    } finally {
      setOwnerBusy(false);
    }
  };

  if (authLoading || !allowed) {
    return (
      <div className="mx-auto max-w-lg px-4 py-10 text-sm text-muted-foreground">
        {t("common.loading", { defaultValue: "Loading…" })}
      </div>
    );
  }

  return (
    <WholesaleShell
      title={product?.title}
      subtitle={
        product
          ? t("wholesale.productSubtitle", {
              defaultValue: "Wholesale listing · chat seller · depot pickup",
            })
          : undefined
      }
    >
      {loading ? (
        <div className="h-72 animate-pulse rounded-2xl bg-muted/70" />
      ) : error || !product ? (
        <div className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">
          {error || t("wholesale.notFound", { defaultValue: "Product not found" })}
          <div className="mt-3">
            <Link href="/wholesale" className="font-semibold underline">
              {t("wholesale.backCatalog", { defaultValue: "Back to catalog" })}
            </Link>
          </div>
        </div>
      ) : (
        <div className="space-y-8">
        {actionError ? (
          <div
            className="rounded-xl border border-amber-300 bg-amber-50 px-4 py-3 text-sm text-amber-950 dark:border-amber-800 dark:bg-amber-950/40 dark:text-amber-100"
            data-testid="wholesale-pdp-action-error"
            role="alert"
          >
            {actionError}
            {user?.id === product.sellerId ? (
              <div className="mt-2">
                <Link
                  href={`/wholesale/seller/products/${product.id}/edit`}
                  className="font-semibold underline"
                  data-testid="wholesale-pdp-fix-packaging"
                >
                  {t("wholesale.completePackaging", {
                    defaultValue: "Complete packaging — Edit listing",
                  })}
                </Link>
              </div>
            ) : null}
          </div>
        ) : null}
        {!packagingReady ? (
          <div
            className="rounded-xl border border-amber-300 bg-amber-50 px-4 py-3 text-sm text-amber-950 dark:border-amber-800 dark:bg-amber-950/40 dark:text-amber-100"
            data-testid="wholesale-pdp-packaging-banner"
          >
            {t("wholesale.packagingIncompleteBanner", {
              defaultValue:
                "Wholesale packaging (carton/dozen/…) is incomplete — chat quotes stay locked until the seller finishes B2B setup.",
            })}
          </div>
        ) : null}
        <div className="grid items-start gap-3 px-3 py-3 lg:gap-5 lg:px-0 lg:grid-cols-[minmax(0,1.2fr)_minmax(300px,0.9fr)]">
          <div className="overflow-hidden rounded-xl border border-border/80 bg-white dark:bg-[hsl(152,16%,12%)]" data-testid="wholesale-pdp-gallery">
            <dialog ref={preview} aria-label={product.title} className="fixed inset-0 m-auto h-dvh max-h-none w-screen max-w-none bg-black p-3 text-white backdrop:bg-black">
              <button type="button" className="absolute right-4 top-4 min-h-11 rounded-full bg-white px-4 text-slate-900" onClick={()=>preview.current?.close()}>{copy("close")} ×</button>
              {product.images?.[imgIndex] && <img alt={product.title} src={product.images[imgIndex]} className="h-full w-full object-contain"/>}
            </dialog>
            <div className="flex gap-2 p-2">
              {(product.images?.length ?? 0) > 1 ? (
                <div className="hidden max-h-[480px] flex-col gap-2 overflow-y-auto sm:flex">
                  {product.images.map((src, i) => (
                    <button
                      key={src + i}
                      type="button"
                      onClick={() => setImgIndex(i)}
                      className={cn(
                        "h-16 w-16 shrink-0 overflow-hidden rounded-lg border-2",
                        i === imgIndex ? "border-[#005C40]" : "border-transparent",
                      )}
                    >
                      <img src={src} loading="lazy" alt={product.title+" "+(i+1)} className="h-full w-full object-cover" />
                    </button>
                  ))}
                </div>
              ) : null}
              <div className="relative h-[clamp(10rem,27dvh,18rem)] min-w-0 flex-1 overflow-hidden rounded-lg bg-slate-50 lg:h-[360px] lg:max-h-[55dvh] xl:h-[min(55dvh,28rem)]">
                {product.images?.[imgIndex] ? (
                  <button type="button" className="h-full w-full cursor-zoom-in" onClick={() => preview.current?.showModal()}>
                    <img
                    src={product.images[imgIndex]}
                    alt={product.title}
                    className="h-full w-full cursor-zoom-in object-contain"
                  />
                  </button>
                ) : (
                  <div className="flex h-full items-center justify-center text-[hsl(152,35%,40%)]">
                    <Package className="h-12 w-12" />
                  </div>
                )}
                {product.images?.[imgIndex] ? (
                  <button
                    type="button"
                    className="absolute bottom-3 right-3 inline-flex items-center gap-1 rounded-full bg-white/95 px-3 py-1.5 text-[11px] font-bold text-[#005C40] shadow"
                    onClick={() => preview.current?.showModal()}
                  >
                    <Maximize2 className="h-3.5 w-3.5" />
                    {copy("zoom")}
                  </button>
                ) : null}
              </div>
            </div>
            {(product.images?.length ?? 0) > 1 ? (
              <div className="flex gap-2 overflow-x-auto px-3 pb-3 sm:hidden">
                {(product.images ?? []).map((src, i) => (
                  <button key={src + i} type="button" onClick={() => setImgIndex(i)}>
                    <img
                      src={src}
                      loading="lazy" alt={product.title+" "+(i+1)}
                      className={cn(
                        "h-14 w-14 shrink-0 rounded-lg object-cover border-2",
                        i === imgIndex ? "border-[#005C40]" : "border-transparent",
                      )}
                    />
                  </button>
                ))}
              </div>
            ) : null}
          </div>

          <div className="min-w-0 space-y-3">
            <div>
              <p className="text-[11px] font-bold uppercase tracking-[0.1em] text-[hsl(152,45%,32%)]">
                {copy(findWholesaleCategory(product.category?.split(">")[0])?.slug || product.category || "") || t("wholesale.bulkBadge", { defaultValue: "Bulk" })} ·{" "}
                {t("wholesale.wholesaleOnly", { defaultValue: "Wholesale only" })}
              </p>
              <h2 className="mt-1 break-words text-lg font-semibold lg:text-2xl tracking-tight text-foreground">{product.title}</h2>
              <p className="mt-1 text-sm text-slate-600 dark:text-slate-300">
                <Link href={`/wholesale/stores/${product.sellerId}`} className="font-semibold text-emerald-700 underline">
                  {product.sellerName} · {isOwner ? t("wholesale.myStore", { defaultValue: "My store" }) : t("wholesale.visitSupplier")}
                </Link>
                {place ? ` · ${place}` : ""}
              </p>
            </div>

            {isMobile ? (
              <div className="flex flex-wrap items-center gap-3 text-xs font-medium text-emerald-900" data-testid="wholesale-open-native-cta">
                <button type="button" onClick={() => openWholesaleInNativeApp(product.id, { fallbackMs:1400, storeFallback:true })}>{copy("app")}</button>
                {storeUrl && <a href={storeUrl}>{platform==="ios"?"App Store":"Google Play"}</a>}
                <button type="button" onClick={()=>void navigator.clipboard?.writeText(wholesaleShareUrl(product.id,window.location.origin))}>{copy("copyLink")}</button>
              </div>
            ) : null}

            <div className="rounded-xl border border-border/70 bg-white p-3 dark:bg-[hsl(152,16%,12%)]">
              <p className="text-xl font-semibold text-[#005C40]">
                {formatMoney(unit, product.currency)}
                <span className="ml-1 text-sm font-medium text-muted-foreground">/ {copy(product.wholesaleUnitType)}</span>
              </p>
              {bands.length > 0 && (
                <ul className="mt-3 space-y-1.5">
                  {bands.map((tier) => (
                    <li key={`${tier.minQuantity}-${tier.unitPrice}`} className="flex justify-between text-sm">
                      <span className="text-muted-foreground">
                        {tier.minQuantity}
                        {tier.maxQuantity != null ? `–${tier.maxQuantity}` : "+"} {copy(product.wholesaleUnitType)}
                      </span>
                      <span className="font-semibold">{formatMoney(tier.unitPrice, product.currency)}</span>
                    </li>
                  ))}
                </ul>
              )}
            </div>

            {!isOwner && !unavailable && (
            <div className="rounded-xl border border-border/70 bg-white p-3 dark:bg-[hsl(152,16%,12%)]">
              <label htmlFor="wholesale-quantity" className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                {t("wholesale.quantity", { defaultValue: "Quantity" })}
              </label>
              <div className="mt-2 flex items-center gap-2">
                <button
                  type="button"
                  className="h-10 w-10 rounded-lg border border-border text-lg font-bold"
                  disabled={qty <= product.minOrderQty}
                  onClick={() =>
                    setQty((v) =>
                      clampWholesaleQty(v - Math.max(1, product.quantityIncrement || 1), {
                        minOrderQty: product.minOrderQty,
                        quantityIncrement: product.quantityIncrement || 1,
                        stockQuantity: product.stockQuantity,
                      }),
                    )
                  }
                >
                  −
                </button>
                <input id="wholesale-quantity"
                  type="number"
                  aria-label={t("wholesale.quantity")}
                  max={product.stockQuantity ?? 2147483647}
                  min={product.minOrderQty}
                  step={Math.max(1, product.quantityIncrement || 1)}
                  value={qty}
                  onChange={(e) =>
                    setQty(
                      clampWholesaleQty(Number(e.target.value) || product.minOrderQty, {
                        minOrderQty: product.minOrderQty,
                        quantityIncrement: product.quantityIncrement || 1,
                        stockQuantity: product.stockQuantity,
                      }),
                    )
                  }
                  className="h-10 w-24 rounded-lg border border-border bg-background px-3 text-center text-sm font-semibold"
                />
                <button
                  type="button"
                  className="h-10 w-10 rounded-lg border border-border text-lg font-bold"
                  disabled={qty + (product.quantityIncrement || 1) > (product.stockQuantity ?? 2147483647)}
                  onClick={() =>
                    setQty((v) =>
                      clampWholesaleQty(v + Math.max(1, product.quantityIncrement || 1), {
                        minOrderQty: product.minOrderQty,
                        quantityIncrement: product.quantityIncrement || 1,
                        stockQuantity: product.stockQuantity,
                      }),
                    )
                  }
                >
                  +
                </button>
              </div>
            </div>)}
            <div className="rounded-xl bg-emerald-50 p-3">
              {unavailable && <p role="status" className="text-sm text-red-800">{copy("unavailable")}</p>}
              <p className="mt-2 text-sm text-slate-600 dark:text-slate-300">
                {t("wholesale.minOrder", { defaultValue: "Min" })} {product.minOrderQty}
                {product.stockVisible !== false && product.stockQuantity != null
                  ? ` · ${t("wholesale.stock", { defaultValue: "Stock" })} ${product.stockQuantity}`
                  : ` · ${t("wholesale.availabilityAsk", { defaultValue: "Ask seller for availability" })}`}
              </p>
              {!isOwner && !unavailable && <p aria-live="polite" className="mt-2 text-lg font-semibold text-emerald-900">
                {t("wholesale.quoteTotal", { defaultValue: "Estimated total" })}: {formatMoney(total, product.currency)}
              </p>}
            </div>

            {showQuoteForm && !isOwner && (
              <div className="space-y-2 rounded-xl border border-border/70 bg-white p-3 dark:bg-[hsl(152,16%,12%)]">
                <label className="block text-xs font-semibold uppercase text-muted-foreground">
                  {t("wholesale.deliveryLocation", { defaultValue: "Delivery location" })}
                  <span className="mt-1 block text-[11px] font-medium normal-case leading-snug text-muted-foreground">
                    {t("wholesale.deliveryLocationHint", {
                      defaultValue: "Type your delivery address or area in the box below (city, street, landmark).",
                    })}
                  </span>
                  <span className="mt-1 block text-[11px] font-bold normal-case text-[#005C40]">
                    {t("wholesale.deliveryLocationTypeHere", { defaultValue: "Type your address here" })}
                  </span>
                  <input
                    className="mt-1.5 h-12 w-full rounded-lg border-2 border-[#005C40]/55 bg-[#F7FAF8] px-3 text-sm outline-none focus:border-[#005C40]"
                    value={deliveryLocation}
                    onChange={(e) => setDeliveryLocation(e.target.value)}
                    placeholder={wholesaleDeliveryLocationExample({
                      country: product.warehouse?.country || product.country,
                      city: product.warehouse?.city || product.warehouseCity || null,
                      lang: i18n.language,
                    })}
                    aria-label={t("wholesale.deliveryLocationTypeHere", { defaultValue: "Type your address here" })}
                    data-testid="wholesale-quote-location"
                  />
                </label>
                <label className="block text-xs font-semibold uppercase text-muted-foreground">
                  {t("wholesale.preferredDate", { defaultValue: "Preferred delivery date" })}
                  <input
                    type="date"
                    className="mt-1 h-10 w-full rounded-lg border border-border bg-background px-3 text-sm"
                    value={preferredDeliveryDate}
                    onChange={(e) => setPreferredDeliveryDate(e.target.value)}
                  />
                </label>
                <label className="block text-xs font-semibold uppercase text-muted-foreground">
                  {t("wholesale.additionalRequirements", { defaultValue: "Additional requirements" })}
                  <textarea
                    className="mt-1 min-h-20 w-full rounded-lg border border-border bg-background px-3 py-2 text-sm"
                    value={additionalRequirements}
                    onChange={(e) => setAdditionalRequirements(e.target.value)}
                    placeholder={t("wholesale.additionalRequirementsHint", { defaultValue: "Packaging, labeling, documents…" })}
                  />
                </label>
                <button
                  type="button"
                  onClick={() => void onRequestQuote()}
                  disabled={quoting || unavailable}
                  className="inline-flex h-11 w-fit items-center justify-center rounded-lg bg-[#005C40] px-4 text-sm font-bold text-white disabled:opacity-70 hover:bg-[#004832]"
                  data-testid="wholesale-submit-quote-request"
                >
                  {quoting
                    ? t("common.loading", { defaultValue: "Sending…" })
                    : t("wholesale.sendQuoteRequest", { defaultValue: "Send quotation request" })}
                </button>
              </div>
            )}

            <div className="flex flex-col gap-2">
              {isOwner ? (
                <div className="flex flex-wrap gap-2" data-testid="wholesale-owner-actions">
                  <Link
                    href={`/wholesale/seller/products/${product.id}/edit`}
                    className="inline-flex min-h-11 w-full items-center justify-center gap-2 rounded-lg bg-[#005C40] px-4 text-sm font-bold text-white hover:bg-[#004832] sm:w-fit"
                    data-testid="wholesale-pdp-edit"
                  >
                    {t("common.edit", { defaultValue: "Edit" })}{" "}
                    {t("wholesale.listing", { defaultValue: "listing" })}
                  </Link>
                  <Link
                    href="/wholesale/seller"
                    className="inline-flex min-h-11 w-full items-center justify-center rounded-lg border border-border px-4 text-sm font-bold sm:w-fit"
                    data-testid="wholesale-pdp-seller-center"
                  >
                    {t("wholesale.sellerTitle", { defaultValue: "My wholesale" })}
                  </Link>
                  <Link
                    href="/wholesale/seller/inventory"
                    className="inline-flex min-h-11 w-full items-center justify-center rounded-lg border border-border px-4 text-sm font-bold sm:w-fit"
                    data-testid="wholesale-pdp-inventory"
                  >
                    {t("wholesale.inventory", { defaultValue: "Inventory" })}
                  </Link>
                  <button
                    type="button"
                    disabled={ownerBusy}
                    onClick={() => void onToggleVisibility()}
                    className="inline-flex min-h-11 w-full items-center justify-center rounded-lg border border-border px-4 text-sm font-bold disabled:opacity-60 sm:w-fit"
                    data-testid="wholesale-pdp-toggle-visibility"
                  >
                    {product.status === "active"
                      ? t("wholesale.hideListing", { defaultValue: "Hide listing" })
                      : t("wholesale.republishListing", { defaultValue: "Republish listing" })}
                  </button>
                  <button
                    type="button"
                    disabled={ownerBusy}
                    onClick={() => void onDeleteListing()}
                    className="inline-flex min-h-11 w-full items-center justify-center rounded-lg border border-red-300 px-4 text-sm font-bold text-red-700 hover:bg-red-50 disabled:opacity-60 sm:w-fit"
                    data-testid="wholesale-pdp-delete"
                  >
                    {t("wholesale.deleteListing", { defaultValue: "Delete listing" })}
                  </button>
                </div>
              ) : (
                <>
                  <button
                    type="button"
                    onClick={() => void onChatSeller()}
                    disabled={chatting || !packagingReady || unavailable}
                    className="inline-flex min-h-11 w-full items-center justify-center gap-2 rounded-lg bg-[#005C40] px-4 text-sm font-semibold text-white disabled:opacity-50 hover:bg-[#004832]"
                    data-testid="wholesale-chat-seller"
                  >
                    <MessageCircle className="h-4 w-4" />
                    {chatting
                      ? t("common.loading", { defaultValue: "Loading…" })
                      : copy("quote")}
                  </button>
                  <button
                    type="button"
                    onClick={() => setShowQuoteForm((v) => !v)}
                    disabled={!packagingReady || unavailable}
                    className="inline-flex min-h-11 w-full items-center justify-center gap-2 rounded-lg border border-emerald-800 px-4 text-sm font-medium text-emerald-900 hover:bg-emerald-50 disabled:opacity-50 sm:w-fit"
                    data-testid="wholesale-request-quote"
                  >
                    {showQuoteForm?copy("close"):copy("formal")}
                  </button>
                  <button
                    type="button"
                    data-testid="wholesale-add-compare"
                    onClick={() => {
                      const key = "flexa_wholesale_compare_v1";
                      const current = (() => {
                        try {
                          const parsed = JSON.parse(localStorage.getItem(key) || "[]");
                          return Array.isArray(parsed)
                            ? parsed.map(Number).filter((n) => n > 0)
                            : [];
                        } catch {
                          return [];
                        }
                      })();
                      if (!current.includes(product.id) && current.length < 4) {
                        current.push(product.id);
                      }
                      localStorage.setItem(key, JSON.stringify(current));
                      setLocation("/wholesale/compare");
                    }}
                    className="inline-flex min-h-11 w-full items-center justify-center rounded-lg border border-border px-4 text-sm font-bold sm:w-fit"
                  >
                    {t("wholesale.wholesale_compare")}
                  </button>

                </>
              )}
              {fulfillment && <p className="text-sm text-slate-700">{fulfillment}</p>}
              {(depot || place) && (
                <div className="space-y-1 rounded-xl border border-[hsl(152,30%,80%)] bg-[hsl(152,35%,96%)] px-3 py-2.5 text-xs text-[hsl(152,40%,28%)] dark:border-[hsl(152,20%,28%)] dark:bg-[hsl(152,18%,14%)] dark:text-[hsl(152,30%,78%)]">
                  {depot && (
                    <p className="flex items-center gap-1.5 font-semibold">
                      <Warehouse className="h-3.5 w-3.5" />
                      {product.warehouseName || depot}
                      {product.warehouseCity ? ` · ${product.warehouseCity}` : ""}
                    </p>
                  )}
                  {place && (
                    <p className="flex items-center gap-1.5">
                      <MapPin className="h-3.5 w-3.5" />
                      {t("wholesale.sellsInCountry", { defaultValue: "Sells in" })} {place}
                    </p>
                  )}
                </div>
              )}
            </div>

            <WholesaleProductActions key={`${product.id}-${user?.id ?? "guest"}`} product={product} isOwner={isOwner} />

            {product.description && (
              <div className="rounded-xl border border-border/80 bg-white p-4 dark:bg-[hsl(152,16%,12%)]">
                <h3 className="text-sm font-bold">{t("wholesale.productDescription", { defaultValue: "Product description" })}</h3>
                <p className="mt-2 whitespace-pre-wrap text-sm leading-relaxed text-muted-foreground">
                  {expanded ? product.description : product.description.slice(0,240)}
                </p>
                {product.description.length>240 && <button type="button" className="min-h-11 text-sm font-semibold text-emerald-800" aria-expanded={expanded} onClick={()=>setExpanded(v=>!v)}>{copy(expanded?"less":"more")}</button>}
              </div>
            )}
          </div>
        </div>

        {related.length > 0 ? (
          <section data-testid="wholesale-related-products">
            <div className="mb-3 flex items-end justify-between">
              <h3 className="text-[16px] font-semibold text-[#0F172A]">
                {t("wholesale.relatedProducts", { defaultValue: "Related wholesale products" })}
              </h3>
              <Link href="/wholesale/search" className="text-[13px] font-bold text-[#005C40]">
                {t("wholesale.viewAllLink", { defaultValue: "View all" })} →
              </Link>
            </div>
            <div className="fw-product-grid">
              {related.map((p) => (
                <WholesaleProductCard key={p.id} product={p} compact className="h-full w-full" />
              ))}
            </div>
          </section>
        ) : null}
        </div>
      )}
    </WholesaleShell>
  );
}
