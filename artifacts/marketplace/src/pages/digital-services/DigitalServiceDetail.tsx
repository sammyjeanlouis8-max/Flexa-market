import { useEffect, useState } from "react";
import { Link, useParams } from "wouter";
import { useTranslation } from "react-i18next";
import { ServicesPageGate } from "@/components/services/ServicesPageGate";
import { ServicesNotice, ServicesShell } from "@/components/services/ServicesShell";
import { DIGITAL_SERVICES_CHECKOUT_ENABLED } from "@/lib/digitalServicesAccess";
import {
  fetchDigitalServiceListing,
  fetchDigitalServicesLaunch,
  formatDigitalPrice,
  type DigitalServiceListing,
} from "@/lib/digitalServicesApi";

function DetailBody({ listingId }: { listingId: number }) {
  const { t } = useTranslation();
  const [listing, setListing] = useState<DigitalServiceListing | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [checkoutEnabled, setCheckoutEnabled] = useState(DIGITAL_SERVICES_CHECKOUT_ENABLED);

  useEffect(() => {
    fetchDigitalServicesLaunch()
      .then((l) => setCheckoutEnabled(l.checkoutEnabled))
      .catch(() => undefined);
  }, []);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    fetchDigitalServiceListing(listingId)
      .then((res) => {
        if (cancelled) return;
        setListing(res.listing);
        setError(null);
      })
      .catch((err: Error) => {
        if (cancelled) return;
        setListing(null);
        setError(err.message || "load");
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [listingId]);

  if (loading) {
    return <p className="text-sm text-muted-foreground">{t("common.loading", { defaultValue: "Loading…" })}</p>;
  }

  if (error || !listing) {
    return (
      <div className="rounded-2xl border border-destructive/15 bg-white p-4 text-sm font-semibold text-[hsl(0,55%,40%)]">
        {t("digitalServices.listingNotFound", { defaultValue: "This digital service was not found." })}
        <div className="mt-3">
          <Link href="/services/digital/browse" className="text-[hsl(152,45%,38%)] underline">
            {t("digitalServices.backToBrowse", { defaultValue: "Back to browse" })}
          </Link>
        </div>
      </div>
    );
  }

  const packages = listing.packages ?? [];

  return (
    <div className="space-y-5">
      <ServicesNotice>
        {t("digitalServices.detailNotice", {
          defaultValue: "Digital delivery only — no physical shipping address is collected.",
        })}
      </ServicesNotice>

      {!checkoutEnabled && (
        <div
          className="rounded-2xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900"
          data-testid="digital-checkout-disabled-detail"
        >
          {t("digitalServices.checkoutDisabled", {
            defaultValue:
              "Browsing is open. Purchases are temporarily disabled pending compliance review.",
          })}
        </div>
      )}

      {listing.coverImageUrl && (
        <div className="overflow-hidden rounded-2xl border border-[hsl(152,20%,88%)] bg-white">
          <img src={listing.coverImageUrl} alt="" className="max-h-64 w-full object-cover" />
        </div>
      )}

      <div>
        <h2 className="text-xl font-extrabold tracking-tight text-[hsl(152,20%,14%)] sm:text-2xl">
          {listing.title}
        </h2>
        <p className="mt-1 text-sm text-muted-foreground">
          {listing.freelancer?.displayName || t("digitalServices.freelancer", { defaultValue: "Freelancer" })}
          {listing.freelancer?.country ? ` · ${listing.freelancer.country}` : ""}
        </p>
        {(listing.avgRating != null && Number(listing.ratingCount) > 0) && (
          <p className="mt-1 text-xs font-semibold text-[hsl(152,40%,35%)]">
            ★ {Number(listing.avgRating).toFixed(1)} ({listing.ratingCount})
          </p>
        )}
      </div>

      <div className="rounded-2xl border border-[hsl(152,20%,88%)] bg-white p-4">
        <h3 className="text-sm font-extrabold text-[hsl(152,20%,14%)]">
          {t("digitalServices.about", { defaultValue: "About this service" })}
        </h3>
        <p className="mt-2 whitespace-pre-wrap text-sm text-[hsl(152,15%,28%)]">{listing.description}</p>
        {!!listing.tags?.length && (
          <div className="mt-3 flex flex-wrap gap-1.5">
            {listing.tags.map((tag) => (
              <span
                key={tag}
                className="rounded-full bg-[hsl(152,35%,94%)] px-2.5 py-0.5 text-[11px] font-semibold text-[hsl(152,35%,30%)]"
              >
                {tag}
              </span>
            ))}
          </div>
        )}
      </div>

      <div className="space-y-3">
        <h3 className="text-sm font-extrabold text-[hsl(152,20%,14%)]">
          {t("digitalServices.packages", { defaultValue: "Packages" })}
        </h3>
        {packages.length === 0 ? (
          <p className="text-sm text-muted-foreground">
            {t("digitalServices.noPackages", { defaultValue: "No packages published yet." })}
          </p>
        ) : (
          packages.map((pkg) => (
            <div
              key={pkg.id}
              className="rounded-2xl border border-[hsl(152,20%,88%)] bg-white p-4 space-y-2"
            >
              <div className="flex items-center justify-between gap-2">
                <p className="text-sm font-bold capitalize">{pkg.tier}</p>
                <p className="text-sm font-extrabold text-[hsl(152,45%,32%)]">
                  {formatDigitalPrice(pkg.priceMinor, listing.currency)}
                </p>
              </div>
              {pkg.description && (
                <p className="text-xs text-muted-foreground whitespace-pre-wrap">{pkg.description}</p>
              )}
              <p className="text-[11px] text-muted-foreground">
                {[
                  pkg.deliveryDays != null
                    ? t("digitalServices.deliveryDays", {
                        defaultValue: "{{count}} day delivery",
                        count: pkg.deliveryDays,
                      })
                    : null,
                  pkg.revisions != null
                    ? t("digitalServices.revisions", {
                        defaultValue: "{{count}} revisions",
                        count: pkg.revisions,
                      })
                    : null,
                ]
                  .filter(Boolean)
                  .join(" · ")}
              </p>
              <button
                type="button"
                disabled={!checkoutEnabled}
                className={`w-full rounded-xl px-4 py-2.5 text-sm font-bold ${
                  checkoutEnabled
                    ? "bg-[hsl(152,45%,38%)] text-white"
                    : "cursor-not-allowed bg-[hsl(152,10%,88%)] text-[hsl(152,10%,45%)]"
                }`}
                data-testid={`digital-purchase-${pkg.id}`}
                title={
                  checkoutEnabled
                    ? undefined
                    : t("digitalServices.checkoutDisabledShort", {
                        defaultValue: "Purchases temporarily disabled",
                      })
                }
                onClick={() => {
                  if (!checkoutEnabled) return;
                  // Checkout wiring lands when DIGITAL_SERVICES_CHECKOUT_ENABLED flips on.
                }}
              >
                {checkoutEnabled
                  ? t("digitalServices.orderCta", { defaultValue: "Continue to order" })
                  : t("digitalServices.orderDisabledCta", {
                      defaultValue: "Purchase unavailable",
                    })}
              </button>
              {!checkoutEnabled && (
                <p className="text-[11px] text-amber-800">
                  {t("digitalServices.checkoutDisabledHint", {
                    defaultValue: "Profile & packages are viewable; checkout opens after Phase 10 compliance.",
                  })}
                </p>
              )}
            </div>
          ))
        )}
      </div>
    </div>
  );
}

export default function DigitalServiceDetail() {
  const { t } = useTranslation();
  const params = useParams<{ id: string }>();
  const listingId = Number(params.id);

  return (
    <ServicesPageGate>
      <ServicesShell
        title={t("digitalServices.detailTitle", { defaultValue: "Digital service" })}
      >
        {Number.isFinite(listingId) && listingId > 0 ? (
          <DetailBody listingId={listingId} />
        ) : (
          <p className="text-sm text-destructive">
            {t("digitalServices.listingNotFound", { defaultValue: "This digital service was not found." })}
          </p>
        )}
      </ServicesShell>
    </ServicesPageGate>
  );
}
