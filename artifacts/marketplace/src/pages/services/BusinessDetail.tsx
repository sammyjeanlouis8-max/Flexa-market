import { useEffect, useMemo, useRef, useState, type MutableRefObject, type RefObject } from "react";
import { Link, useParams } from "wouter";
import { useTranslation } from "react-i18next";
import {
  BadgeCheck,
  Clock,
  Flag,
  Heart,
  MapPin,
  MessageCircle,
  Phone,
  Wrench,
  Share2,
  Star,
} from "lucide-react";
import { CustomerHomeIdentityGate } from "@/components/CustomerHomeIdentityGate";
import { ServicesPageGate } from "@/components/services/ServicesPageGate";
import { ServicesEmpty, ServicesShell } from "@/components/services/ServicesShell";
import {
  hasMarketplaceAuthToken,
  isCustomerIdentityRequiredError,
  isUnauthorizedError,
  redirectToMarketplaceLogin,
  saveHomeServiceResume,
} from "@/lib/customerHomeServiceAccess";
import {
  addServicesFavorite,
  servicesBusinessTypeLabelKey,
  fetchServicesBusiness,
  fetchServicesPortfolio,
  fetchServicesReviews,
  formatServicesOfferPrice,
  primaryServicesCta,
  removeServicesFavorite,
  reportServicesEntity,
  startServicesConversation,
  trackServicesRecentlyViewed,
  type ServicesBusiness,
  type ServicesPortfolioItem,
  type ServicesReview,
} from "@/lib/servicesApi";
import { stashServicesChatReturn } from "@/lib/servicesNavContext";
import { cn } from "@/lib/utils";

const WEEKDAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];

export default function ServicesBusinessDetail() {
  const { id } = useParams<{ id: string }>();
  return (
    <ServicesPageGate>
      <ServicesShell>
        <BusinessDetailBody id={Number(id)} />
      </ServicesShell>
    </ServicesPageGate>
  );
}

function BusinessDetailBody({ id }: { id: number }) {
  const { t } = useTranslation();
  const [biz, setBiz] = useState<ServicesBusiness | null>(null);
  const [portfolio, setPortfolio] = useState<ServicesPortfolioItem[]>([]);
  const [reviews, setReviews] = useState<ServicesReview[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(false);
  const [favorited, setFavorited] = useState(false);
  const [tab, setTab] = useState<"services" | "pros" | "portfolio" | "reviews" | "hours">("services");
  const [galleryIndex, setGalleryIndex] = useState(0);
  const galleryRef = useRef<HTMLDivElement>(null);
  const galleryDragRef = useRef<{ x: number; left: number } | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [showIdvGate, setShowIdvGate] = useState(false);

  useEffect(() => {
    if (!Number.isFinite(id)) return;
    let cancelled = false;
    setLoading(true);
    Promise.all([
      fetchServicesBusiness(id),
      fetchServicesPortfolio(id).catch(() => []),
      fetchServicesReviews(id).catch(() => ({ reviews: [], avgRating: 0, ratingCount: 0 })),
    ])
      .then(([business, items, rev]) => {
        if (cancelled) return;
        setBiz(business);
        setPortfolio(items);
        setReviews(rev.reviews);
        setError(false);
        void trackServicesRecentlyViewed(id);
      })
      .catch(() => {
        if (!cancelled) {
          setBiz(null);
          setError(true);
        }
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [id]);

  const galleryPhotos = useMemo(() => {
    if (!biz) return [] as string[];
    const urls = [
      biz.coverUrl,
      biz.logoUrl,
      ...(biz.services || []).map((svc) => svc.imageUrl),
      ...portfolio.flatMap((item) => [item.mediaUrl, item.imageUrl, item.thumbnailUrl]),
    ]
      .map((uri) => String(uri || "").trim())
      .filter(Boolean);
    return [...new Set(urls)];
  }, [biz, portfolio]);

  useEffect(() => {
    setGalleryIndex(0);
    galleryRef.current?.scrollTo({ left: 0 });
  }, [id]);

  if (loading) {
    return <p className="text-sm text-muted-foreground">{t("services.loading")}</p>;
  }
  if (error || !biz) {
    return <ServicesEmpty title={t("services.loadError")} body={t("services.emptyBody")} />;
  }

  const typeLabel = t(`services.${servicesBusinessTypeLabelKey(biz.businessType)}`);
  const open = !!biz.openNow && !biz.temporarilyClosed && !biz.vacationMode;
  const services = biz.services ?? [];
  const pros = biz.professionals ?? [];

  async function toggleFavorite() {
    setBusy("fav");
    try {
      if (favorited) {
        await removeServicesFavorite(biz!.id);
        setFavorited(false);
      } else {
        await addServicesFavorite(biz!.id);
        setFavorited(true);
      }
    } catch {
      /* ignore */
    } finally {
      setBusy(null);
    }
  }

  async function onMessage() {
    const returnPath = `/services/${biz!.id}`;
    if (!hasMarketplaceAuthToken()) {
      redirectToMarketplaceLogin(returnPath);
      return;
    }
    setBusy("msg");
    try {
      stashServicesChatReturn({
        href: returnPath,
        scrollY: window.scrollY || 0,
      });
      const conv = await startServicesConversation({
        businessId: biz!.id,
        serviceLocation: biz!.serviceLocationMode,
      });
      window.location.assign(`/messages/${conv.id}`);
    } catch (e) {
      if (isCustomerIdentityRequiredError(e)) {
        saveHomeServiceResume({
          module: "services",
          businessId: biz!.id,
          serviceLocation: "at_customer",
          returnPath,
        });
        setShowIdvGate(true);
        return;
      }
      if (isUnauthorizedError(e)) {
        redirectToMarketplaceLogin(returnPath);
        return;
      }
      window.alert(
        e instanceof Error ? e.message : t("services.messageFailed", { defaultValue: "Could not start conversation" }),
      );
    } finally {
      setBusy(null);
    }
  }

  async function onShare() {
    const url = `${window.location.origin}/api/og/services/${biz!.id}`;
    try {
      if (navigator.share) await navigator.share({ title: biz!.name, url });
      else {
        await navigator.clipboard.writeText(url);
        window.alert(t("services.shareCopied"));
      }
    } catch {
      /* ignore */
    }
  }

  async function onReport() {
    const reason = window.prompt("Reason:")?.trim();
    if (!reason) return;
    try {
      await reportServicesEntity({ businessId: biz!.id, reason, entityType: "business" });
      window.alert(t("services.reportSubmitted"));
    } catch {
      /* ignore */
    }
  }

  return (
    <div className="space-y-4">
      <CustomerHomeIdentityGate
        open={showIdvGate}
        onCancel={() => setShowIdvGate(false)}
        onVerify={() => {
          setShowIdvGate(false);
          saveHomeServiceResume({
            module: "services",
            businessId: biz.id,
            serviceLocation: "at_customer",
            returnPath: `/services/${biz.id}`,
          });
          window.location.assign("/kyc?resume=home-service");
        }}
      />
      <div className="overflow-hidden rounded-2xl border border-[hsl(152,20%,88%)] bg-white shadow-sm">
        <LocalServiceGallery
          photos={galleryPhotos}
          galleryIndex={galleryIndex}
          setGalleryIndex={setGalleryIndex}
          galleryRef={galleryRef}
          galleryDragRef={galleryDragRef}
        />
        <div className="relative px-4 pb-4 pt-4">
          <div className="flex items-end gap-3">
            <div className="h-16 w-16 overflow-hidden rounded-2xl border-2 border-white bg-[hsl(152,30%,94%)] shadow">
              {biz.logoUrl ? (
                <img src={biz.logoUrl} alt="" className="h-full w-full object-cover" />
              ) : (
                <div className="flex h-full items-center justify-center">
                  <Wrench className="h-6 w-6 text-[hsl(152,40%,45%)]" />
                </div>
              )}
            </div>
            <div className="min-w-0 flex-1 pb-1">
              <div className="flex items-center gap-1.5">
                <h1 className="truncate text-xl font-extrabold tracking-tight text-[hsl(152,20%,14%)]">
                  {biz.name}
                </h1>
                {(biz.identityVerifiedBadge || biz.identityStatus === "verified") && (
                  <BadgeCheck className="h-5 w-5 shrink-0 text-sky-500" aria-label={t("services.identityVerified")} />
                )}
              </div>
              <p className="text-xs text-muted-foreground">
                {typeLabel}
                {(biz.avgRating > 0 || biz.ratingCount > 0) && (
                  <>
                    {" · "}
                    <Star className="inline h-3 w-3 fill-amber-400 text-amber-400" />{" "}
                    {biz.avgRating.toFixed(1)} ({biz.ratingCount})
                  </>
                )}
              </p>
            </div>
            <span
              className={cn(
                "shrink-0 rounded-full px-2.5 py-1 text-[10px] font-bold uppercase",
                open ? "bg-[hsl(152,45%,40%)] text-white" : "bg-neutral-600 text-white",
              )}
            >
              {open ? t("services.openNow") : t("services.closed")}
            </span>
          </div>

          <p className="mt-3 flex items-center gap-1.5 text-xs text-muted-foreground">
            <MapPin className="h-3.5 w-3.5 text-[hsl(152,40%,42%)]" />
            {[biz.distanceKm != null ? `${biz.distanceKm.toFixed(1)} km` : null, biz.city, biz.region, biz.country]
              .filter(Boolean)
              .join(" · ")}
          </p>
          {biz.description && (
            <p className="mt-2 text-sm leading-relaxed text-[hsl(152,15%,28%)]">{biz.description}</p>
          )}

          <div className="mt-4 flex flex-wrap gap-2">
            {biz.phone && (
              <a
                href={`tel:${biz.phone}`}
                className="inline-flex items-center gap-1.5 rounded-xl border border-[hsl(152,20%,88%)] bg-[hsl(152,40%,97%)] px-3 py-2 text-xs font-bold"
              >
                <Phone className="h-3.5 w-3.5" /> {t("services.call")}
              </a>
            )}
            <button
              type="button"
              onClick={() => void onMessage()}
              disabled={busy === "msg"}
              className="inline-flex items-center gap-1.5 rounded-xl border border-[hsl(152,20%,88%)] px-3 py-2 text-xs font-bold"
            >
              <MessageCircle className="h-3.5 w-3.5" /> {t("services.message")}
            </button>
            <button
              type="button"
              onClick={() => void toggleFavorite()}
              disabled={busy === "fav"}
              className="inline-flex items-center gap-1.5 rounded-xl border border-[hsl(152,20%,88%)] px-3 py-2 text-xs font-bold"
            >
              <Heart className={cn("h-3.5 w-3.5", favorited && "fill-[hsl(152,55%,45%)] text-[hsl(152,55%,45%)]")} />
              {favorited ? t("services.unfavorite") : t("services.favorite")}
            </button>
            <button
              type="button"
              onClick={() => void onShare()}
              className="inline-flex items-center gap-1.5 rounded-xl border border-[hsl(152,20%,88%)] px-3 py-2 text-xs font-bold"
            >
              <Share2 className="h-3.5 w-3.5" /> {t("services.share")}
            </button>
            <button
              type="button"
              onClick={() => void onReport()}
              className="inline-flex items-center gap-1.5 rounded-xl border border-[hsl(152,20%,88%)] px-3 py-2 text-xs font-bold text-muted-foreground"
            >
              <Flag className="h-3.5 w-3.5" /> {t("services.report")}
            </button>
          </div>
        </div>
      </div>

      <div className="flex gap-1 overflow-x-auto">
        {(["services", "pros", "portfolio", "reviews", "hours"] as const).map((key) => (
          <button
            key={key}
            type="button"
            onClick={() => setTab(key)}
            className={cn(
              "shrink-0 rounded-lg px-3 py-1.5 text-xs font-semibold",
              tab === key
                ? "bg-[hsl(152,45%,38%)] text-white"
                : "bg-white text-[hsl(152,20%,30%)] border border-[hsl(152,20%,88%)]",
            )}
          >
            {key === "pros"
              ? t("services.professionals")
              : key === "hours"
                ? t("services.hours")
                : t(`services.${key}`)}
          </button>
        ))}
      </div>

      {tab === "services" && (
        <div className="space-y-2">
          {services.length === 0 ? (
            <ServicesEmpty title={t("services.emptyServicesTitle")} body="" />
          ) : (
            services.map((s) => (
              <Link
                key={s.id}
                href={`/services/service/${s.id}`}
                className="flex items-center justify-between gap-3 rounded-xl border border-[hsl(152,20%,88%)] bg-white px-3 py-3"
                data-testid={`services-offer-card-${s.id}`}
              >
                <div className="flex min-w-0 items-center gap-3">
                  {s.imageUrl ? (
                    <img
                      src={s.imageUrl}
                      alt=""
                      className="h-12 w-12 shrink-0 rounded-lg object-cover"
                    />
                  ) : (
                    <div className="h-12 w-12 shrink-0 rounded-lg bg-[hsl(152,30%,94%)]" />
                  )}
                  <div className="min-w-0">
                    <p className="truncate text-sm font-bold">{s.name}</p>
                    <p className="text-xs text-muted-foreground">
                      {t("services.durationMin", { min: s.durationMinutes })}
                      {" · "}
                      {s.serviceLocation === "remote"
                        ? t("services.remote", { defaultValue: "Remote" })
                        : t("services.onSite", { defaultValue: "On-site" })}
                    </p>
                  </div>
                </div>
                <div className="shrink-0 text-right">
                  <p className="text-sm font-extrabold text-[hsl(152,45%,35%)]">
                    {formatServicesOfferPrice(s)}
                  </p>
                  <p className="text-[10px] font-semibold uppercase text-muted-foreground">
                    {primaryServicesCta(s) === "quote"
                      ? t("services.requestQuote", { defaultValue: "Request a quote" })
                      : t("services.chooseService", { defaultValue: "Choose this service" })}
                  </p>
                </div>
              </Link>
            ))
          )}
        </div>
      )}

      {tab === "pros" && (
        <div className="space-y-2">
          {pros.length === 0 ? (
            <ServicesEmpty title={t("services.emptyStaffTitle")} body="" />
          ) : (
            pros.map((p) => (
              <Link
                key={p.id}
                href={`/services/pro/${p.id}`}
                className="flex items-center gap-3 rounded-xl border border-[hsl(152,20%,88%)] bg-white px-3 py-3"
              >
                <div className="h-12 w-12 overflow-hidden rounded-full bg-[hsl(152,30%,94%)]">
                  {p.photoUrl ? (
                    <img src={p.photoUrl} alt="" className="h-full w-full object-cover" />
                  ) : null}
                </div>
                <div className="min-w-0">
                  <p className="truncate text-sm font-bold">{p.fullName}</p>
                  <p className="text-xs text-muted-foreground">{p.role}</p>
                </div>
              </Link>
            ))
          )}
        </div>
      )}

      {tab === "portfolio" && (
        portfolio.length === 0 ? (
          <ServicesEmpty title={t("services.emptyPortfolioTitle")} body="" />
        ) : (
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
            {portfolio.map((item) => (
              <div key={item.id} className="aspect-square overflow-hidden rounded-xl bg-[hsl(152,25%,92%)]">
                <img src={item.mediaUrl || item.imageUrl || ""} alt={item.title || item.caption || ""} className="h-full w-full object-cover" loading="lazy" />
              </div>
            ))}
          </div>
        )
      )}

      {tab === "reviews" && (
        reviews.length === 0 ? (
          <ServicesEmpty title={t("services.emptyReviewsTitle")} body="" />
        ) : (
          <div className="space-y-2">
            {reviews.map((r) => (
              <div key={r.id} className="rounded-xl border border-[hsl(152,20%,88%)] bg-white px-3 py-3">
                <p className="inline-flex items-center gap-1 text-sm font-bold">
                  <Star className="h-3.5 w-3.5 fill-amber-400 text-amber-400" />
                  {r.overallRating}
                </p>
                {r.comment && <p className="mt-1 text-sm text-[hsl(152,15%,30%)]">{r.comment}</p>}
                {r.ownerReply && (
                  <p className="mt-2 rounded-lg bg-[hsl(152,35%,96%)] px-2 py-1.5 text-xs text-muted-foreground">
                    {r.ownerReply}
                  </p>
                )}
              </div>
            ))}
          </div>
        )
      )}

      {tab === "hours" && (
        <div className="rounded-xl border border-[hsl(152,20%,88%)] bg-white px-3 py-2">
          {(biz.hours ?? []).length === 0 ? (
            <p className="py-3 text-sm text-muted-foreground">{t("services.hours")}</p>
          ) : (
            (biz.hours ?? []).map((h) => (
              <div key={h.weekday} className="flex items-center justify-between border-b border-[hsl(152,20%,94%)] py-2 text-sm last:border-0">
                <span className="font-medium">{WEEKDAYS[h.weekday] ?? h.weekday}</span>
                <span className="inline-flex items-center gap-1 text-muted-foreground">
                  <Clock className="h-3.5 w-3.5" />
                  {h.isClosed ? t("services.closed") : `${h.openTime} – ${h.closeTime}`}
                </span>
              </div>
            ))
          )}
        </div>
      )}

      <div className="sticky bottom-4 z-20">
        {(() => {
          const first = services[0];
          if (!first) {
            return (
              <Link
                href={`/services/quote?businessId=${biz.id}`}
                className="flex w-full items-center justify-center rounded-2xl bg-[hsl(152,45%,38%)] py-3.5 text-sm font-extrabold text-white shadow-lg"
                data-testid="services-request-quote-cta"
              >
                {t("services.requestQuote", { defaultValue: "Request a quote" })}
              </Link>
            );
          }
          const cta = primaryServicesCta(first);
          return (
            <Link
              href={
                cta === "quote"
                  ? `/services/quote?businessId=${biz.id}&serviceId=${first.id}`
                  : `/services/book/${biz.id}?serviceId=${first.id}`
              }
              className="flex w-full items-center justify-center rounded-2xl bg-[hsl(152,45%,38%)] py-3.5 text-sm font-extrabold text-white shadow-lg"
              data-testid={cta === "quote" ? "services-request-quote-cta" : "services-book-cta"}
            >
              {cta === "quote"
                ? t("services.requestQuote", { defaultValue: "Request a quote" })
                : t("services.chooseService", { defaultValue: "Choose this service" })}
            </Link>
          );
        })()}
      </div>
    </div>
  );
}

function LocalServiceGallery({
  photos,
  galleryIndex,
  setGalleryIndex,
  galleryRef,
  galleryDragRef,
}: {
  photos: string[];
  galleryIndex: number;
  setGalleryIndex: (index: number) => void;
  galleryRef: RefObject<HTMLDivElement | null>;
  galleryDragRef: MutableRefObject<{ x: number; left: number } | null>;
}) {
  const showPhoto = (index: number) => {
    const next = Math.max(0, Math.min(Math.max(photos.length - 1, 0), index));
    setGalleryIndex(next);
    const node = galleryRef.current;
    if (!node) return;
    node.scrollTo({ left: next * node.clientWidth, behavior: "smooth" });
  };

  return (
    <div className="relative aspect-[16/10] overflow-hidden bg-[hsl(152,25%,92%)]" data-testid="local-service-gallery">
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
              alt=""
              draggable={false}
              className="h-full w-full min-w-full shrink-0 snap-center object-cover"
            />
          ))}
        </div>
      ) : (
        <div className="flex h-full items-center justify-center text-[hsl(152,35%,50%)]">
          <Wrench className="h-10 w-10 opacity-40" />
        </div>
      )}
      {photos.length > 1 ? (
        <>
          <button
            type="button"
            aria-label="Previous"
            disabled={galleryIndex <= 0}
            onClick={() => showPhoto(galleryIndex - 1)}
            className="absolute left-2 top-1/2 z-10 -translate-y-1/2 rounded-full bg-white/95 px-2 py-1 text-sm font-bold shadow disabled:opacity-40"
          >
            ‹
          </button>
          <button
            type="button"
            aria-label="Next"
            disabled={galleryIndex >= photos.length - 1}
            onClick={() => showPhoto(galleryIndex + 1)}
            className="absolute right-2 top-1/2 z-10 -translate-y-1/2 rounded-full bg-white/95 px-2 py-1 text-sm font-bold shadow disabled:opacity-40"
          >
            ›
          </button>
          <span className="absolute bottom-3 right-3 rounded-full bg-black/55 px-2 py-0.5 text-[11px] font-bold text-white">
            {galleryIndex + 1} / {photos.length}
          </span>
        </>
      ) : null}
    </div>
  );
}
