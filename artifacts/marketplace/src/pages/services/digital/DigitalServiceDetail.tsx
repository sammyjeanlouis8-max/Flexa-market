import { useEffect, useMemo, useRef, useState } from "react";
import { Link, useLocation, useParams } from "wouter";
import { useTranslation } from "react-i18next";
import {
  ArrowLeft,
  Check,
  DollarSign,
  Heart,
  Laptop,
  Loader2,
  MessageCircle,
  MoreVertical,
  Share2,
  ShoppingBag,
  Smartphone,
  Star,
  Store,
} from "lucide-react";
import { useAuth } from "@/contexts/auth";
import {
  formatMarketPrice,
  listingIsVerified,
  listingTags,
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

function tagIcon(tag: string) {
  const value = tag.toLowerCase();
  if (/mobile|app/.test(value)) return Smartphone;
  if (/e-?commerce|shop|boutique/.test(value)) return Store;
  return Laptop;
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

  const listing = data?.listing;
  const packages = data?.packages || [];
  const reviews = data?.reviews || [];
  const selected = packages.find((pkg) => Number(pkg.id) === packageId) || packages[0];
  const cover = listing?.coverImage || listing?.cover_image || listing?.gallery?.[0] || null;
  const sellerName = listing?.sellerName || listing?.seller_name || t("services.digitalServices", { defaultValue: "Flexa Services" });
  const sellerAvatar = listing?.sellerAvatar || listing?.seller_avatar;
  const description = String(listing?.description || "");
  const aboutPreview = description.length > 180 && !expanded ? `${description.slice(0, 180).trim()}…` : description;
  const tags = useMemo(() => (listing ? listingTags(listing) : []), [listing]);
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
    if (!requirements.trim()) {
      setOrderMsg(t("services.orderRequirementsHint", { defaultValue: "Describe what you need." }));
      requirementsRef.current?.scrollIntoView({ behavior: "smooth", block: "center" });
      requirementsRef.current?.focus();
      return;
    }
    setOrderMsg(null);
    review.current?.showModal();
  }

  if (loading) {
    return (
      <div className="flex min-h-dvh items-center justify-center bg-white">
        <Loader2 className="h-6 w-6 animate-spin text-[#16A34A]" />
      </div>
    );
  }
  if (error || !listing) {
    return (
      <div className="mx-auto max-w-lg px-4 py-10 text-center">
        <p className="text-sm text-slate-500">{error || "Not found"}</p>
        <Link href="/services/digital" className="mt-3 inline-block text-sm font-semibold text-[#16A34A]">
          {t("services.back", { defaultValue: "Back" })}
        </Link>
      </div>
    );
  }

  return (
    <div className="min-h-dvh bg-white pb-28 text-slate-900" data-testid="digital-service-detail">
      <header className="sticky top-0 z-20 border-b border-slate-100 bg-white">
        <div className="mx-auto flex w-full items-center gap-2 px-3 py-3" style={{ maxWidth: 960 }}>
        <button type="button" onClick={() => setLocation("/services/digital")} className="flex h-10 w-10 items-center justify-center" aria-label={t("services.back", { defaultValue: "Back" })}>
          <ArrowLeft className="h-5 w-5" />
        </button>
        <h1 className="min-w-0 flex-1 truncate text-center text-base font-extrabold">{sellerName}</h1>
        <button type="button" onClick={toggleFavorite} className="flex h-10 w-10 items-center justify-center" aria-pressed={favorited} aria-label={t("services.favorite", { defaultValue: "Favorite" })} data-testid="digital-detail-fav">
          <Heart className={`h-5 w-5 ${favorited ? "fill-[#16A34A] text-[#16A34A]" : ""}`} />
        </button>
        <button type="button" onClick={() => void shareListing()} className="flex h-10 w-10 items-center justify-center" aria-label={t("services.share", { defaultValue: "Share" })}>
          <Share2 className="h-5 w-5" />
        </button>
        </div>
      </header>

      <div className="mx-auto w-full" style={{ maxWidth: 960 }}>
        <div className="relative aspect-[16/10] overflow-hidden bg-slate-900">
          {cover ? (
            <img src={cover} alt={listing.title} className="h-full w-full object-cover" />
          ) : (
            <div className="flex h-full items-center justify-center text-white/70">
              <Laptop className="h-10 w-10" />
            </div>
          )}
        </div>

        <div className="space-y-4 px-4 py-4">
          {isOwner && listing.status === "rejected" ? (
            <div role="status" className="rounded-xl bg-red-50 p-3 text-sm text-red-800">
              <p className="font-bold">{t("common.rejected", { defaultValue: "Rejected" })}</p>
              {listing.rejectionReason ? <p>{listing.rejectionReason}</p> : null}
            </div>
          ) : null}

          <div className="flex items-start gap-3">
            {sellerAvatar ? (
              <img src={sellerAvatar} alt="" className="h-12 w-12 rounded-xl object-cover" />
            ) : (
              <span className="flex h-12 w-12 items-center justify-center rounded-xl bg-[#16A34A] text-sm font-black text-white">
                {initials(sellerName)}
              </span>
            )}
            <div className="min-w-0 flex-1">
              <p className="flex items-center gap-1.5 text-lg font-extrabold">
                <span className="truncate">{sellerName}</span>
                {verified ? (
                  <span className="inline-flex h-5 w-5 items-center justify-center rounded-full bg-[#16A34A] text-white">
                    <Check className="h-3.5 w-3.5" strokeWidth={3} />
                  </span>
                ) : null}
              </p>
              <p className="mt-0.5 flex items-center gap-1 text-sm font-semibold text-slate-600">
                <Star className="h-4 w-4 fill-amber-400 text-amber-400" />
                {reviewCount > 0
                  ? `${avgRating.toFixed(1)} (${reviewCount} ${t("services.reviews", { defaultValue: "avis" })})`
                  : t("services.noReviews", { defaultValue: "Pas encore d'avis" })}
              </p>
            </div>
          </div>

          <p className="text-[15px] leading-6 text-slate-700">{listing.title}</p>

          {starting ? (
            <p className="flex items-center gap-2 text-lg font-extrabold text-[#15803D]">
              <span className="flex h-7 w-7 items-center justify-center rounded-full bg-[#DCFCE7]">
                <DollarSign className="h-4 w-4" />
              </span>
              {t("services.startingFrom", { price: starting, defaultValue: "À partir de {{price}}" })}
            </p>
          ) : null}

          {tags.length > 0 ? (
            <div className="flex flex-wrap gap-2">
              {tags.map((tag) => {
                const Icon = tagIcon(tag);
                return (
                  <span key={tag} className="inline-flex items-center gap-1.5 rounded-full bg-slate-100 px-3 py-1.5 text-xs font-bold text-slate-700">
                    <Icon className="h-3.5 w-3.5" />
                    {tag}
                  </span>
                );
              })}
            </div>
          ) : null}

          {!isOwner ? (
            <div className="grid grid-cols-2 gap-3">
              <button
                type="button"
                disabled={messaging}
                onClick={() => void startChat()}
                className="inline-flex min-h-12 items-center justify-center gap-2 rounded-2xl bg-[#16A34A] text-sm font-bold text-white disabled:opacity-60"
                data-testid="digital-chat"
              >
                <MessageCircle className="h-4 w-4" />
                {t("services.contactCta", { defaultValue: "Contacter" })}
              </button>
              <button
                type="button"
                disabled={busy || !selected}
                onClick={openOrder}
                className="inline-flex min-h-12 items-center justify-center gap-2 rounded-2xl border border-[#16A34A] text-sm font-bold text-[#15803D] disabled:opacity-60"
                data-testid="digital-place-order"
              >
                <ShoppingBag className="h-4 w-4" />
                {t("services.orderCta", { defaultValue: "Commander" })}
              </button>
            </div>
          ) : (
            <div className="flex gap-2" data-testid="digital-owner-actions">
              <Link href={`/services/digital/sell?id=${params.id}`} className="flex flex-1 items-center justify-center rounded-2xl bg-[#16A34A] px-4 py-3 text-sm font-bold text-white" data-testid="digital-owner-edit">
                {t("common.edit", { defaultValue: "Edit" })}
              </Link>
              <button
                type="button"
                disabled={busy}
                className="rounded-2xl border border-red-200 bg-red-50 px-4 py-3 text-sm font-bold text-red-700 disabled:opacity-50"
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
                {t("common.delete", { defaultValue: "Delete" })}
              </button>
            </div>
          )}

          {packages.length > 0 ? (
            <div className="flex gap-2 overflow-x-auto" data-testid="digital-package-tiers">
              {packages.map((pkg) => {
                const active = Number(pkg.id) === Number(packageId);
                const price = formatMarketPrice(pkg.price_cents ?? pkg.priceCents, pkg.currency, i18n.language);
                return (
                  <button
                    key={pkg.id}
                    type="button"
                    onClick={() => setPackageId(Number(pkg.id))}
                    className={`shrink-0 rounded-full px-3 py-2 text-xs font-bold ${active ? "bg-[#16A34A] text-white" : "bg-slate-100 text-slate-700"}`}
                  >
                    {(pkg.tier || "Package").toString()} {price ? `· ${price}` : ""}
                  </button>
                );
              })}
            </div>
          ) : null}

          {!isOwner ? (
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
          ) : null}

          {orderMsg ? <p className="text-sm font-semibold text-red-700">{orderMsg}</p> : null}
          {shareNote ? <p className="text-sm font-semibold text-[#15803D]">{shareNote}</p> : null}

          <section className="border-t border-slate-100 pt-4">
            <h2 className="text-lg font-extrabold">{t("services.about", { defaultValue: "À propos" })}</h2>
            <span className="mt-1 block h-1 w-10 rounded-full bg-[#16A34A]" />
            <p className="mt-3 whitespace-pre-wrap text-[15px] leading-7 text-slate-700">
              {aboutPreview || t("services.noDescription", { defaultValue: "No description provided." })}
            </p>
            {description.length > 180 ? (
              <button type="button" onClick={() => setExpanded((v) => !v)} className="mt-1 text-sm font-bold text-[#16A34A]">
                {expanded ? t("services.seeLess", { defaultValue: "Voir moins" }) : t("services.seeMore", { defaultValue: "Voir plus" })}
              </button>
            ) : null}
          </section>

          <section className="border-t border-slate-100 pt-4">
            <div className="flex items-center justify-between gap-3">
              <h2 className="text-lg font-extrabold">{t("services.clientReviews", { defaultValue: "Commentaires clients" })}</h2>
              <span className="rounded-full bg-slate-100 px-2.5 py-1 text-xs font-bold text-slate-600">
                {reviewCount} {t("services.reviews", { defaultValue: "avis" })}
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
                      <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-slate-200 text-xs font-black text-slate-700">
                        {initials(name)}
                      </span>
                      <div className="min-w-0 flex-1">
                        <div className="flex items-start justify-between gap-2">
                          <div>
                            <p className="text-sm font-bold">{name}</p>
                            <p className="text-xs text-slate-500">{relativeReviewDate(item.createdAt, language)}</p>
                            <p className="mt-0.5 flex gap-0.5">
                              {Array.from({ length: 5 }).map((_, index) => (
                                <Star key={index} className={`h-3.5 w-3.5 ${index < Math.round(item.rating) ? "fill-amber-400 text-amber-400" : "text-slate-300"}`} />
                              ))}
                            </p>
                          </div>
                          <MoreVertical className="h-4 w-4 text-slate-400" />
                        </div>
                        {item.comment ? <p className="mt-2 text-sm leading-6 text-slate-700">{item.comment}</p> : null}
                      </div>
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
                <button type="submit" disabled={messaging} className="min-h-11 rounded-full bg-[#16A34A] px-4 text-sm font-bold text-white disabled:opacity-60">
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
            <button type="button" onClick={() => void startChat()} className="inline-flex min-h-12 items-center justify-center gap-2 rounded-2xl border border-slate-200 text-sm font-bold text-[#15803D]" data-testid="digital-sticky-cta">
              <MessageCircle className="h-4 w-4" />
              {t("services.chatCta", { defaultValue: "Chat" })}
            </button>
            <button type="button" onClick={openOrder} className="inline-flex min-h-12 items-center justify-center gap-2 rounded-2xl bg-[#16A34A] text-sm font-bold text-white">
              <ShoppingBag className="h-4 w-4" />
              {t("services.orderCta", { defaultValue: "Commander" })}
            </button>
          </div>
        </div>
      ) : null}

      {!isOwner && selected ? (
        <dialog ref={review} onCancel={(e) => { if (busy) e.preventDefault(); }} className="m-auto w-[92%] max-w-md space-y-4 rounded-2xl bg-white p-6 text-slate-900 backdrop:bg-black/45">
          <h2 className="text-xl font-bold">{t("services.confirmOrder", { defaultValue: "Confirmer la commande" })}</h2>
          <div className="rounded-xl bg-emerald-50 p-4 text-emerald-950">
            <p className="break-words font-semibold">{selected.title || listing.title}</p>
            <strong>
              {formatMarketPrice(selected.price_cents ?? selected.priceCents, selected.currency, i18n.language)}
            </strong>
          </div>
          <p className="max-h-40 overflow-auto whitespace-pre-wrap break-words text-sm">{requirements}</p>
          <p className="text-sm">{t("services.orderStartsWithoutPayment", { defaultValue: "The order starts without an in-app payment." })}</p>
          <button type="button" className="w-full rounded-xl bg-[#16A34A] p-3 font-bold text-white" disabled={busy} onClick={() => void placeOrder()}>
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
