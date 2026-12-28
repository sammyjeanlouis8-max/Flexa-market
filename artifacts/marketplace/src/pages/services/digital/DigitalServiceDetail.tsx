import { useEffect, useMemo, useRef, useState } from "react";
import { Link, useLocation, useParams } from "wouter";
import { useTranslation } from "react-i18next";
import {
  ArrowLeft,
  Check,
  ChevronLeft,
  ChevronRight,
  Heart,
  Laptop,
  Loader2,
  MessageCircle,
  MoreVertical,
  Share2,
  Star,
} from "lucide-react";
import { useAuth } from "@/contexts/auth";
import { digitalCategorySlug } from "@/lib/digitalCategorySlug";
import {
  formatMarketPrice,
  listingIsVerified,
  readGigFavorites,
  relativeReviewDate,
  writeGigFavorites,
} from "@/components/services/digitalMarketUi";

type Pkg = {
  id: number;
  tier?: string;
  title?: string;
  description?: string;
  price_cents?: number;
  priceCents?: number;
  currency?: string;
  delivery_days?: number;
  deliveryDays?: number;
  revisions?: number;
};

type Review = {
  id: number;
  rating: number;
  comment?: string | null;
  createdAt?: string;
  reviewerName?: string | null;
};

function initials(name: string) {
  return name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0]?.toUpperCase() || "")
    .join("") || "FS";
}

export default function DigitalServiceDetail() {
  const { t, i18n } = useTranslation();
  const language = i18n.language?.split("-")[0] || "fr";
  const { token, user } = useAuth();
  const [, setLocation] = useLocation();
  const params = useParams<{ id: string }>();
  const review = useRef<HTMLDialogElement>(null);
  const request = useRef<{ payload: string; key: string } | null>(null);
  const submitting = useRef(false);
  const requirementsRef = useRef<HTMLTextAreaElement>(null);

  const [data, setData] = useState<{ listing: any; packages: Pkg[]; reviews: Review[] } | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [packageId, setPackageId] = useState<number | null>(null);
  const [requirements, setRequirements] = useState("");
  const [busy, setBusy] = useState(false);
  const [messaging, setMessaging] = useState(false);
  const [orderMsg, setOrderMsg] = useState<string | null>(null);
  const [expanded, setExpanded] = useState(false);
  const [favorited, setFavorited] = useState(false);
  const [comment, setComment] = useState("");
  const [shareNote, setShareNote] = useState<string | null>(null);
  const [galleryIndex, setGalleryIndex] = useState(0);
  const galleryRef = useRef<HTMLDivElement>(null);
  const galleryDragRef = useRef<{ x: number; left: number } | null>(null);

  const sellerId = Number(data?.listing?.sellerId ?? data?.listing?.seller_id);
  const isOwner = !!token && Number.isFinite(sellerId) && sellerId > 0 && sellerId === Number(user?.id);

  useEffect(() => {
    setFavorited(!!readGigFavorites()[Number(params.id)]);
  }, [params.id]);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setError(null);
    setOrderMsg(null);
    setPackageId(null);
    setRequirements("");
    setExpanded(false);
    fetch(`/api/services/digital/listings/${params.id}`, {
      headers: token ? { Authorization: `Bearer ${token}` } : {},
    })
      .then(async (r) => {
        const json = await r.json();
        if (!r.ok) throw new Error(json.error || "Not found");
        return json;
      })
      .then((json) => {
        if (cancelled) return;
        const listing = json.listing ?? json;
        const packages = Array.isArray(json.packages) ? json.packages : listing.packages || [];
        const reviews = Array.isArray(json.reviews) ? json.reviews : [];
        setData({ listing, packages, reviews });
        if (packages[0]?.id) setPackageId(Number(packages[0].id));
      })
      .catch((err: Error) => {
        if (!cancelled) setError(err.message);
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [params.id, token]);

  useEffect(() => {
    setGalleryIndex(0);
    galleryRef.current?.scrollTo({ left: 0 });
  }, [params.id]);

  const listing = data?.listing;
  const packages = data?.packages || [];
  const reviews = data?.reviews || [];
  const selected = packages.find((pkg) => Number(pkg.id) === packageId) || packages[0];
  const photos = useMemo(() => {
    const raw = [listing?.coverImage || listing?.cover_image, ...(Array.isArray(listing?.gallery) ? listing.gallery : [])]
      .map((item) => String(item || "").trim())
      .filter(Boolean);
    return [...new Set(raw)];
  }, [listing]);
  const showPhoto = (index: number) => {
    const next = Math.max(0, Math.min(Math.max(photos.length - 1, 0), index));
    setGalleryIndex(next);
    const node = galleryRef.current;
    if (!node) return;
    node.scrollTo({ left: next * node.clientWidth, behavior: "smooth" });
  };
  const categorySlug = digitalCategorySlug(String(listing?.categorySlug || listing?.category || ""));
  const categoryLabel = String(listing?.category || "").trim();
  const basicPackage = packages.find((pkg) => String(pkg.tier || "").toLowerCase() === "basic") || packages[0];
  const deliveryDays = Number(basicPackage?.delivery_days ?? basicPackage?.deliveryDays ?? 0) || 0;
  const revisions = Number(basicPackage?.revisions ?? 0) || 0;
  const sellerUsername = String(listing?.sellerUsername || listing?.seller_username || "").replace(/^@/, "");
  const sellerName = listing?.sellerName || listing?.seller_name || t("services.digitalServices", { defaultValue: "Flexa Services" });
  const sellerAvatar = listing?.sellerAvatar || listing?.seller_avatar;
  const description = String(listing?.description || "");
  const includes = useMemo(() => {
    const lines = description
      .split(/\n+/)
      .map((line) => line.replace(/^[-•✓]\s*/, "").trim())
      .filter(Boolean);
    const start = lines.findIndex((line) => /comprennent|includes|incluyen|gen ladan/i.test(line));
    const body = (start >= 0 ? lines.slice(start + 1) : lines.slice(1))
      .filter((line) => line.length >= 8 && line.length <= 140);
    if (body.length) return body.slice(0, 8);
    const features = Array.isArray((basicPackage as { features?: string[] } | undefined)?.features)
      ? ((basicPackage as { features?: string[] }).features || [])
      : [];
    return features.filter(Boolean).slice(0, 8);
  }, [description, basicPackage]);
  const aboutPreview = description.length > 180 && !expanded ? `${description.slice(0, 180).trim()}…` : description;
  const verified = listing ? listingIsVerified({
    sellerLevel: listing.sellerLevel || listing.seller_level,
    sellerCompletedOrders: listing.sellerCompletedOrders || listing.seller_completed_orders,
  }) : false;
  const reviewCount = Number(listing?.reviewCount ?? listing?.review_count ?? reviews.length) || 0;
  const avgRating = Number(listing?.avgRating ?? listing?.avg_rating ?? 0) || 0;
  const starting = formatMarketPrice(
    listing?.startingPriceCents ?? listing?.starting_price_cents ?? selected?.price_cents ?? selected?.priceCents,
    listing?.startingCurrency ?? listing?.starting_currency ?? selected?.currency,
    i18n.language,
  );

  function toggleFavorite() {
    const id = Number(params.id);
    const next = readGigFavorites();
    if (next[id]) delete next[id];
    else next[id] = true;
    writeGigFavorites(next);
    setFavorited(!!next[id]);
  }

  async function shareListing() {
    const url = window.location.href;
    try {
      if (navigator.share) {
        await navigator.share({ title: listing?.title || sellerName, url });
        return;
      }
    } catch {
      /* fall through to copy */
    }
    try {
      await navigator.clipboard.writeText(url);
      setShareNote(t("services.shareCopied", { defaultValue: "Link copied" }));
    } catch {
      setShareNote(url);
    }
  }

  async function startChat(prefill?: string) {
    if (!token) {
      setLocation(`/auth/login?next=/services/digital/${params.id}`);
      return;
    }
    if (!Number.isFinite(sellerId) || sellerId <= 0) {
      setOrderMsg(t("services.sellerUnavailable", { defaultValue: "Seller unavailable." }));
      return;
    }
    setMessaging(true);
    setOrderMsg(null);
    try {
      const res = await fetch("/api/services/digital/conversations", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          sellerId,
          listingId: Number(params.id),
        }),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(json.error || "Chat failed");
      const draft = (prefill || "").trim();
      setLocation(draft ? `/messages/${json.id}?draft=${encodeURIComponent(draft)}` : `/messages/${json.id}`);
    } catch (e) {
      setOrderMsg(e instanceof Error ? e.message : "Chat failed");
    } finally {
      setMessaging(false);
    }
  }

  async function placeOrder() {
    if (isOwner || submitting.current || !requirements.trim()) return;
    if (!token) {
      setLocation(`/auth/login?next=/services/digital/${params.id}`);
      return;
    }
    if (!packageId || !selected) {
      setOrderMsg(t("services.selectPackage", { defaultValue: "Select a package." }));
      return;
    }
    submitting.current = true;
    setBusy(true);
    setOrderMsg(null);
    try {
      const payload = JSON.stringify({
        listingId: Number(params.id),
        packageId,
        requirements: requirements.trim(),
        expectedAmountCents: Number(selected.price_cents ?? selected.priceCents),
        expectedCurrency: selected.currency || "USD",
      });
      if (request.current?.payload !== payload) {
        request.current = { payload, key: crypto.randomUUID() };
      }
      const res = await fetch("/api/services/digital/orders", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${token}`,
          "Idempotency-Key": request.current.key,
        },
        body: payload,
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok || !json.id) throw new Error(json.error || "Order failed");
      setLocation(`/services/digital/orders/${json.id}`);
    } catch (e) {
      review.current?.close();
      setOrderMsg(e instanceof Error ? e.message : "Order failed");
    } finally {
      submitting.current = false;
      setBusy(false);
    }
  }

  function openOrder() {
    if (!token) {
      setLocation(`/auth/login?next=/services/digital/${params.id}`);
      return;
    }
    setOrderMsg(null);
    review.current?.showModal();
  }

  if (loading) {
    return (
      <div className="flex min-h-dvh items-center justify-center bg-white">
        <Loader2 className="h-6 w-6 animate-spin text-[#00A86B]" />
      </div>
    );
  }
  if (error || !listing) {
    return (
      <div className="mx-auto max-w-lg px-4 py-10 text-center">
        <p className="text-sm text-slate-500">{error || "Not found"}</p>
        <Link href="/services/digital" className="mt-3 inline-block text-sm font-semibold text-[#00A86B]">
          {t("services.back", { defaultValue: "Back" })}
        </Link>
      </div>
    );
  }

  return (
    <div className="min-h-dvh bg-[#F4F7F5] pb-28 text-slate-900" data-testid="digital-service-detail">
      <header className="sticky top-0 z-20 bg-[#008F5B] text-white">
        <div className="mx-auto flex w-full items-center gap-2 px-3 py-3" style={{ maxWidth: 960 }}>
        <button type="button" onClick={() => setLocation(isOwner ? `/services/provider/${sellerId}` : "/services/digital")} className="flex h-10 w-10 items-center justify-center" aria-label={t("services.back", { defaultValue: "Back" })}>
          <ArrowLeft className="h-5 w-5" />
        </button>
        <div className="min-w-0 flex-1 text-center">
          <h1 className="truncate text-base font-extrabold">{t("services.serviceDetail", { defaultValue: "Détail du service" })}</h1>
          {isOwner ? <p className="text-[11px] font-semibold text-white/80">{t("services.navMyServices", { defaultValue: "Mes services" })}</p> : null}
        </div>
        {isOwner ? (
          <Link href="/" className="inline-flex items-center rounded-full bg-white px-3 py-1.5 text-xs font-bold text-[#008F5B]">
            Market
          </Link>
        ) : (
          <>
            <button type="button" onClick={toggleFavorite} className="flex h-10 w-10 items-center justify-center" aria-pressed={favorited} aria-label={t("services.favorite", { defaultValue: "Favorite" })} data-testid="digital-detail-fav">
              <Heart className={`h-5 w-5 ${favorited ? "fill-white text-white" : ""}`} />
            </button>
            <button type="button" onClick={() => void shareListing()} className="flex h-10 w-10 items-center justify-center" aria-label={t("services.share", { defaultValue: "Share" })}>
              <Share2 className="h-5 w-5" />
            </button>
          </>
        )}
        </div>
      </header>

      <div className="mx-auto w-full" style={{ maxWidth: 960 }}>
        <div className="px-4 pt-3">
          <div className="relative aspect-[16/10] overflow-hidden rounded-2xl bg-slate-900 shadow-sm" data-testid="digital-service-gallery">
            {photos.length ? (
              <div
                ref={galleryRef}
                className="flex h-full w-full cursor-grab snap-x snap-mandatory overflow-x-auto active:cursor-grabbing [-ms-overflow-style:none] [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
                onScroll={(event) => {
                  const node = event.currentTarget;
                  if (!node.clientWidth) return;
                  const next = Math.round(node.scrollLeft / node.clientWidth);
                  if (next !== galleryIndex && next >= 0 && next < photos.length) setGalleryIndex(next);
                }}
                onPointerDown={(event) => {
                  if (event.pointerType !== "mouse" || event.button !== 0) return;
                  galleryDragRef.current = { x: event.clientX, left: event.currentTarget.scrollLeft };
                  event.currentTarget.classList.add("snap-none");
                  event.currentTarget.classList.remove("snap-x", "snap-mandatory");
                  event.currentTarget.setPointerCapture(event.pointerId);
                }}
                onPointerMove={(event) => {
                  const drag = galleryDragRef.current;
                  if (!drag) return;
                  event.preventDefault();
                  event.currentTarget.scrollLeft = drag.left - (event.clientX - drag.x);
                }}
                onPointerUp={(event) => {
                  if (!galleryDragRef.current) return;
                  galleryDragRef.current = null;
                  const node = event.currentTarget;
                  node.classList.remove("snap-none");
                  node.classList.add("snap-x", "snap-mandatory");
                  if (!node.clientWidth) return;
                  showPhoto(Math.round(node.scrollLeft / node.clientWidth));
                }}
                onPointerCancel={(event) => {
                  galleryDragRef.current = null;
                  event.currentTarget.classList.remove("snap-none");
                  event.currentTarget.classList.add("snap-x", "snap-mandatory");
                }}
              >
                {photos.map((photo, index) => (
                  <img
                    key={`${photo}-${index}`}
                    src={photo}
                    alt={listing.title}
                    draggable={false}
                    className="h-full w-full min-w-full shrink-0 snap-center object-cover"
                  />
                ))}
              </div>
            ) : (
              <div className="flex h-full items-center justify-center text-white/70">
                <Laptop className="h-10 w-10" />
              </div>
            )}
            {listing.status === "published" ? (
              <span className="absolute left-3 top-3 rounded-full bg-[#008F5B] px-2.5 py-1 text-[11px] font-bold text-white">
                {t("services.available", { defaultValue: "Disponible" })}
              </span>
            ) : null}
            {photos.length > 1 ? (
              <>
                <button
                  type="button"
                  aria-label={t("search.previous", { defaultValue: "Previous" })}
                  disabled={galleryIndex <= 0}
                  onClick={() => showPhoto(galleryIndex - 1)}
                  className="absolute left-2 top-1/2 z-10 -translate-y-1/2 rounded-full bg-white/95 p-2 shadow disabled:opacity-40"
                >
                  <ChevronLeft className="h-5 w-5" />
                </button>
                <button
                  type="button"
                  aria-label={t("search.next", { defaultValue: "Next" })}
                  disabled={galleryIndex >= photos.length - 1}
                  onClick={() => showPhoto(galleryIndex + 1)}
                  className="absolute right-2 top-1/2 z-10 -translate-y-1/2 rounded-full bg-white/95 p-2 shadow disabled:opacity-40"
                >
                  <ChevronRight className="h-5 w-5" />
                </button>
                <div className="absolute inset-x-0 bottom-3 flex justify-center gap-1.5">
                  {photos.map((photo, index) => (
                    <button key={photo} type="button" aria-label={`${index + 1}`} onClick={() => showPhoto(index)} className={`h-2 w-2 rounded-full ${index === galleryIndex ? "bg-white" : "bg-white/50"}`} />
                  ))}
                </div>
                <span className="absolute bottom-3 right-3 rounded-full bg-black/55 px-2 py-0.5 text-[11px] font-bold text-white">
                  {galleryIndex + 1} / {photos.length}
                </span>
              </>
            ) : null}
          </div>
        </div>

        <div className="space-y-3 px-4 py-4">
          {isOwner && listing.status === "rejected" ? (
            <div role="status" className="rounded-xl bg-red-50 p-3 text-sm text-red-800">
              <p className="font-bold">{t("common.rejected", { defaultValue: "Rejected" })}</p>
              {listing.rejectionReason ? <p>{listing.rejectionReason}</p> : null}
            </div>
          ) : null}

          <section className="rounded-2xl bg-white p-4 shadow-sm">
            <div className="flex items-start justify-between gap-3">
              {categoryLabel ? (
                <Link
                  href={categorySlug ? `/services?category=${encodeURIComponent(categorySlug)}` : "/services"}
                  className="text-[11px] font-extrabold uppercase tracking-wide text-[#667085]"
                  data-testid="digital-detail-category"
                >
                  {categoryLabel}
                </Link>
              ) : <span />}
              {reviewCount > 0 ? (
                <p className="flex items-center gap-1 text-sm font-bold text-slate-700">
                  <Star className="h-3.5 w-3.5 fill-[#F5B942] text-[#F5B942]" />
                  {avgRating.toFixed(1)} ({reviewCount} {t("services.reviewsLower", { defaultValue: "avis" })})
                </p>
              ) : null}
            </div>
            <h2 className="mt-2 text-[22px] font-extrabold leading-7">{listing.title}</h2>
            {starting ? (
              <p className="mt-2 text-lg font-extrabold text-[#008F5B]">
                {t("services.startingFrom", { price: starting, defaultValue: "À partir de {{price}}" })}
              </p>
            ) : null}
            <div className="mt-3 flex flex-wrap gap-2">
              {deliveryDays > 0 ? (
                <span className="rounded-full border border-slate-200 px-3 py-1 text-xs font-bold text-slate-600">
                  {deliveryDays} {deliveryDays === 1 ? t("services.day", { defaultValue: "day" }) : t("services.days", { defaultValue: "days" })}
                </span>
              ) : null}
              {revisions > 0 ? (
                <span className="rounded-full border border-slate-200 px-3 py-1 text-xs font-bold text-slate-600">
                  {revisions} {revisions > 1 ? t("services.revisions", { defaultValue: "révisions" }) : t("services.revision", { defaultValue: "révision" })}
                </span>
              ) : null}
              {isOwner ? (
                <span className="rounded-full border border-slate-200 px-3 py-1 text-xs font-bold text-slate-600">
                  {listing.status === "published" ? t("services.active", { defaultValue: "Actif" }) : listing.status}
                </span>
              ) : null}
            </div>
          </section>

          {!isOwner ? (
            <div className="hidden">
              <button type="button" data-testid="digital-chat" onClick={() => void startChat()}>
                {t("services.contactCta", { defaultValue: "Contacter" })}
              </button>
              <button type="button" data-testid="digital-place-order" onClick={openOrder}>
                {t("services.reserveCta", { defaultValue: "Réserver" })}
              </button>
            </div>
          ) : null}

          {orderMsg ? <p className="text-sm font-semibold text-red-700">{orderMsg}</p> : null}
          {shareNote ? <p className="text-sm font-semibold text-[#008F5B]">{shareNote}</p> : null}

          <section className="rounded-2xl bg-white p-4 shadow-sm">
            <h2 className="text-lg font-extrabold">
              {isOwner
                ? t("services.description", { defaultValue: "Description" })
                : t("services.includedInService", { defaultValue: "Inclus dans le service" })}
            </h2>
            {includes.length ? (
              <ul className="mt-3 space-y-2">
                {includes.map((line) => (
                  <li key={line} className="flex gap-2 text-sm leading-5 text-slate-700">
                    <Check className="mt-0.5 h-4 w-4 shrink-0 text-[#008F5B]" />
                    <span>{line}</span>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="mt-3 whitespace-pre-wrap text-[15px] leading-7 text-slate-700">
                {aboutPreview || t("services.noDescription", { defaultValue: "No description provided." })}
              </p>
            )}
          </section>

          <Link href={`/services/provider/${sellerId}`} className="flex items-center gap-3 rounded-2xl bg-white p-3 shadow-sm" data-testid="digital-detail-provider">
            {sellerAvatar ? (
              <img src={sellerAvatar} alt="" className="h-12 w-12 rounded-xl object-cover" />
            ) : (
              <span className="flex h-12 w-12 items-center justify-center rounded-xl bg-[#008F5B] text-sm font-black text-white">
                {initials(sellerName)}
              </span>
            )}
            <span className="min-w-0 flex-1">
              <span className="flex items-center gap-1.5 text-base font-extrabold">
                <span className="truncate">{sellerName}</span>
                {verified ? (
                  <span className="inline-flex h-5 w-5 items-center justify-center rounded-full bg-[#008F5B] text-white">
                    <Check className="h-3.5 w-3.5" strokeWidth={3} />
                  </span>
                ) : null}
              </span>
              <span className="block truncate text-sm text-slate-500">
                {sellerUsername ? `@${sellerUsername}` : t("services.provider", { defaultValue: "Prestataire" })}
              </span>
            </span>
          </Link>

          <section className="border-t border-slate-100 pt-4">
            <div className="flex items-center justify-between gap-3">
              <h2 className="text-lg font-extrabold">{t("services.clientReviews", { defaultValue: "Commentaires clients" })}</h2>
              <span className="rounded-full bg-slate-100 px-2.5 py-1 text-xs font-bold text-slate-600">
                {reviewCount} {t("services.reviewsLower", { defaultValue: "avis" })}
              </span>
            </div>
            <div className="mt-3 space-y-4">
              {reviews.length === 0 ? (
                <p className="text-sm text-slate-500" data-testid="digital-no-reviews">
                  {t("services.noReviews", { defaultValue: "Pas encore d'avis" })}
                </p>
              ) : (
                reviews.map((item) => {
                  const name = item.reviewerName || t("services.buyer", { defaultValue: "Client" });
                  return (
                    <article key={item.id} className="flex gap-3" data-testid={`digital-review-${item.id}`}>
                      <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-[#E8F8F1] text-xs font-black text-[#008F5B]">
                        {initials(name)}
                      </span>
                      <div className="w-[92px] shrink-0">
                        <p className="truncate text-sm font-bold">{name}</p>
                        <p className="text-[11px] text-slate-500">{relativeReviewDate(item.createdAt, language)}</p>
                        <p className="mt-0.5 flex gap-0.5">
                          {Array.from({ length: 5 }).map((_, index) => (
                            <Star key={index} className={`h-3 w-3 ${index < Math.round(item.rating) ? "fill-[#00A86B] text-[#00A86B]" : "text-slate-300"}`} />
                          ))}
                        </p>
                      </div>
                      <p className="min-w-0 flex-1 text-sm leading-5 text-slate-700">{item.comment}</p>
                      <MoreVertical className="h-4 w-4 shrink-0 text-slate-400" />
                    </article>
                  );
                })
              )}
            </div>

            {!isOwner ? (
              <form
                className="mt-4 flex items-center gap-2"
                onSubmit={(e) => {
                  e.preventDefault();
                  void startChat(comment);
                }}
              >
                <input
                  value={comment}
                  onChange={(e) => setComment(e.target.value)}
                  placeholder={t("services.writeComment", { defaultValue: "Écrire un commentaire" })}
                  className="min-h-11 min-w-0 flex-1 rounded-full border border-slate-200 px-4 text-sm outline-none"
                />
                <button type="submit" disabled={messaging} className="min-h-11 rounded-full bg-[#00A86B] px-4 text-sm font-bold text-white disabled:opacity-60">
                  {t("services.publishComment", { defaultValue: "Publier" })}
                </button>
              </form>
            ) : null}
          </section>
        </div>
      </div>

      {!isOwner ? (
        <div className="fixed inset-x-0 bottom-0 z-20 border-t border-slate-200 bg-white px-3 py-3 pb-[max(12px,env(safe-area-inset-bottom))]" data-testid="digital-sticky-order">
          <div className="mx-auto grid w-full grid-cols-[0.9fr_1.1fr] gap-2" style={{ maxWidth: 960 }}>
            <button type="button" onClick={() => void startChat()} className="inline-flex min-h-12 items-center justify-center gap-2 rounded-2xl border border-slate-200 text-sm font-bold text-[#008F5B]" data-testid="digital-sticky-cta">
              <MessageCircle className="h-4 w-4" />
              {t("services.contactCta", { defaultValue: "Contacter" })}
            </button>
            <button type="button" onClick={openOrder} className="inline-flex min-h-12 items-center justify-center gap-2 rounded-2xl bg-[#008F5B] text-sm font-bold text-white">
              {t("services.reserveCta", { defaultValue: "Réserver" })}{starting ? ` · ${starting}` : ""}
            </button>
          </div>
        </div>
      ) : (
        <div className="fixed inset-x-0 bottom-0 z-20 border-t border-slate-200 bg-white px-3 py-3 pb-[max(12px,env(safe-area-inset-bottom))]" data-testid="digital-owner-actions">
          <div className="mx-auto grid w-full grid-cols-2 gap-2" style={{ maxWidth: 960 }}>
            <Link href={`/services/digital/sell?id=${params.id}`} className="inline-flex min-h-12 items-center justify-center rounded-full bg-[#008F5B] text-sm font-bold text-white" data-testid="digital-owner-edit">
              {t("services.editService", { defaultValue: "Modifier" })}
            </Link>
            <button
              type="button"
              disabled={busy}
              className="inline-flex min-h-12 items-center justify-center rounded-full border border-red-200 bg-red-50 text-sm font-bold text-red-700 disabled:opacity-50"
              data-testid="digital-owner-delete"
              onClick={async () => {
                if (!token) return;
                if (!window.confirm(t("services.confirmDeleteGig", { defaultValue: "Delete this gig? It will be hidden from the marketplace." }))) return;
                setBusy(true);
                try {
                  const res = await fetch(`/api/services/digital/listings/${params.id}`, {
                    method: "PATCH",
                    headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
                    body: JSON.stringify({ status: "deleted" }),
                  });
                  const json = await res.json().catch(() => ({}));
                  if (!res.ok) throw new Error(json.error || "Delete failed");
                  setLocation(`/services/provider/${sellerId}`);
                } catch (e) {
                  setOrderMsg(e instanceof Error ? e.message : "Delete failed");
                } finally {
                  setBusy(false);
                }
              }}
            >
              {t("services.deleteService", { defaultValue: "Supprimer" })}
            </button>
          </div>
        </div>
      )}

      {!isOwner && selected ? (
        <dialog ref={review} onCancel={(e) => { if (busy) e.preventDefault(); }} className="m-auto w-[92%] max-w-md space-y-4 rounded-2xl bg-white p-6 text-slate-900 backdrop:bg-black/45">
          <h2 className="text-xl font-bold">{t("services.confirmOrder", { defaultValue: "Confirmer la commande" })}</h2>
          <div className="flex gap-2 overflow-x-auto" data-testid="digital-package-tiers">
            {packages.map((pkg) => {
              const active = Number(pkg.id) === Number(packageId);
              const price = formatMarketPrice(pkg.price_cents ?? pkg.priceCents, pkg.currency, i18n.language);
              return (
                <button
                  key={pkg.id}
                  type="button"
                  onClick={() => setPackageId(Number(pkg.id))}
                  className={`shrink-0 rounded-full px-3 py-2 text-xs font-bold ${active ? "bg-[#00A86B] text-white" : "bg-slate-100 text-slate-700"}`}
                >
                  {(pkg.tier || "Package").toString()} {price ? `· ${price}` : ""}
                </button>
              );
            })}
          </div>
          <label className="block space-y-1.5">
            <span className="text-xs font-bold text-slate-500">{t("services.orderRequirements", { defaultValue: "Project details" })}</span>
            <textarea
              ref={requirementsRef}
              value={requirements}
              onChange={(e) => setRequirements(e.target.value)}
              maxLength={4000}
              rows={3}
              placeholder={t("services.orderRequirementsHint", { defaultValue: "Describe what you need (no address required)." })}
              className="w-full rounded-2xl border border-slate-200 px-3 py-2.5 text-sm outline-none"
            />
          </label>
          <p className="text-sm">{t("services.orderStartsWithoutPayment", { defaultValue: "The order starts without an in-app payment." })}</p>
          <button type="button" className="w-full rounded-xl bg-[#00A86B] p-3 font-bold text-white" disabled={busy || !requirements.trim()} onClick={() => void placeOrder()}>
            {busy ? "…" : t("services.confirmOrder", { defaultValue: "Confirmer la commande" })}
          </button>
          <button type="button" className="w-full p-2 font-semibold" disabled={busy} onClick={() => review.current?.close()}>
            {t("common.cancel", { defaultValue: "Cancel" })}
          </button>
        </dialog>
      ) : null}
    </div>
  );
}
