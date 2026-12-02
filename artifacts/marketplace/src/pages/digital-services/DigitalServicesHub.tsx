import { useEffect, useState } from "react";
import { Link } from "wouter";
import { useTranslation } from "react-i18next";
import { Laptop, Sparkles, UserPlus } from "lucide-react";
import { ServicesPageGate } from "@/components/services/ServicesPageGate";
import { ServicesEmpty, ServicesNotice, ServicesShell } from "@/components/services/ServicesShell";
import {
  DIGITAL_SERVICES_CHECKOUT_ENABLED,
} from "@/lib/digitalServicesAccess";
import {
  fetchDigitalServiceCategories,
  fetchDigitalServiceListings,
  fetchDigitalServicesLaunch,
  formatDigitalPrice,
  type DigitalServiceCategory,
  type DigitalServiceListing,
  type DigitalServicesLaunchInfo,
} from "@/lib/digitalServicesApi";

function categoryLabel(cat: DigitalServiceCategory, lang: string): string {
  const base = lang.toLowerCase().split("-")[0];
  if (base === "fr" && cat.nameFr) return cat.nameFr;
  if (base === "ht" && cat.nameHt) return cat.nameHt;
  if (base === "es" && cat.nameEs) return cat.nameEs;
  return cat.nameEn;
}

function HubBody() {
  const { t, i18n } = useTranslation();
  const [launch, setLaunch] = useState<DigitalServicesLaunchInfo | null>(null);
  const [categories, setCategories] = useState<DigitalServiceCategory[]>([]);
  const [listings, setListings] = useState<DigitalServiceListing[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    Promise.all([
      fetchDigitalServicesLaunch(),
      fetchDigitalServiceCategories().catch(() => []),
      fetchDigitalServiceListings({ limit: 8 }).catch(() => ({ listings: [], total: 0 })),
    ])
      .then(([launchInfo, cats, listRes]) => {
        if (cancelled) return;
        setLaunch(launchInfo);
        setCategories(cats);
        setListings(listRes.listings);
        setError(null);
      })
      .catch(() => {
        if (!cancelled) setError("load");
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  const checkoutEnabled = launch?.checkoutEnabled ?? DIGITAL_SERVICES_CHECKOUT_ENABLED;

  return (
    <div className="space-y-6">
      <ServicesNotice>
        {t("digitalServices.hubNotice", {
          defaultValue: "Remote freelance services — delivery is digital (files & revisions). No shipping addresses.",
        })}
      </ServicesNotice>

      {!checkoutEnabled && (
        <div
          className="rounded-2xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900"
          data-testid="digital-checkout-disabled-banner"
        >
          {t("digitalServices.checkoutDisabled", {
            defaultValue:
              "Browsing is open. Purchases are temporarily disabled pending compliance review.",
          })}
        </div>
      )}

      <div className="relative overflow-hidden rounded-2xl bg-[#0F5C3A] px-5 py-6 text-white shadow-[0_10px_28px_rgba(15,92,58,0.25)]">
        <span className="pointer-events-none absolute -right-10 -top-10 h-40 w-40 rounded-full bg-[#F97316] opacity-30" />
        <p className="text-[11px] font-bold uppercase tracking-wide text-white/75">
          {t("digitalServices.sectionLabel", { defaultValue: "Digital Services" })}
        </p>
        <h2 className="mt-1 text-2xl font-black tracking-tight">
          {t("digitalServices.hubTitle", { defaultValue: "Hire remote freelancers" })}
        </h2>
        <p className="mt-2 max-w-md text-sm text-white/85">
          {t("digitalServices.hubSubtitle", {
            defaultValue: "Design, code, marketing, and more — delivered online.",
          })}
        </p>
        <div className="mt-4 flex flex-wrap gap-2">
          <Link
            href="/services/digital/browse"
            className="inline-flex items-center gap-2 rounded-full bg-[#F97316] px-4 py-2 text-sm font-bold"
            data-testid="digital-hub-browse"
          >
            <Laptop className="h-4 w-4" />
            {t("digitalServices.browseCta", { defaultValue: "Browse gigs" })}
          </Link>
          <Link
            href="/services/digital/onboarding"
            className="inline-flex items-center gap-2 rounded-full bg-white/15 px-4 py-2 text-sm font-bold hover:bg-white/20"
            data-testid="digital-hub-onboard"
          >
            <UserPlus className="h-4 w-4" />
            {t("digitalServices.sellCta", { defaultValue: "Become a freelancer" })}
          </Link>
        </div>
      </div>

      {error && (
        <div className="rounded-2xl border border-destructive/15 bg-white p-4 text-sm font-semibold text-[hsl(0,55%,40%)]">
          {t("digitalServices.loadError", { defaultValue: "Could not load digital services." })}
        </div>
      )}

      {categories.length > 0 && (
        <section className="space-y-3">
          <div className="flex items-end justify-between gap-2">
            <h2 className="text-base font-extrabold tracking-tight text-[hsl(152,20%,14%)]">
              {t("digitalServices.categoriesTitle", { defaultValue: "Categories" })}
            </h2>
            <Link href="/services/digital/browse" className="text-xs font-semibold text-[hsl(152,45%,40%)]">
              {t("services.seeAll", { defaultValue: "See all" })}
            </Link>
          </div>
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
            {categories.slice(0, 6).map((cat) => (
              <Link
                key={cat.id}
                href={`/services/digital/browse?categorySlug=${encodeURIComponent(cat.slug)}`}
                className="rounded-xl border border-[hsl(152,20%,88%)] bg-white px-3 py-3 text-sm font-semibold text-[hsl(152,25%,22%)] shadow-sm hover:border-[hsl(152,40%,70%)]"
              >
                {categoryLabel(cat, i18n.language)}
              </Link>
            ))}
          </div>
        </section>
      )}

      <section className="space-y-3">
        <div className="flex items-end justify-between gap-2">
          <h2 className="text-base font-extrabold tracking-tight text-[hsl(152,20%,14%)]">
            {t("digitalServices.featuredTitle", { defaultValue: "Featured gigs" })}
          </h2>
          <Link href="/services/digital/browse" className="text-xs font-semibold text-[hsl(152,45%,40%)]">
            {t("services.seeAll", { defaultValue: "See all" })}
          </Link>
        </div>
        {loading ? (
          <p className="text-sm text-muted-foreground">{t("common.loading", { defaultValue: "Loading…" })}</p>
        ) : listings.length === 0 ? (
          <ServicesEmpty
            title={t("digitalServices.emptyTitle", { defaultValue: "No gigs yet" })}
            body={t("digitalServices.emptyBody", {
              defaultValue: "Freelancers can publish services after onboarding.",
            })}
            action={
              <Link
                href="/services/digital/onboarding"
                className="inline-flex rounded-xl bg-[hsl(152,45%,38%)] px-4 py-2.5 text-sm font-bold text-white"
              >
                {t("digitalServices.sellCta", { defaultValue: "Become a freelancer" })}
              </Link>
            }
          />
        ) : (
          <div className="space-y-3">
            {listings.map((listing) => {
              const lowest = listing.packages?.length
                ? Math.min(...listing.packages.map((p) => p.priceMinor))
                : null;
              return (
                <Link
                  key={listing.id}
                  href={`/services/digital/${listing.id}`}
                  className="flex gap-3 rounded-2xl border border-[hsl(152,20%,88%)] bg-white p-3 shadow-sm hover:border-[hsl(152,40%,70%)]"
                >
                  <div className="h-16 w-16 shrink-0 overflow-hidden rounded-xl bg-[hsl(152,30%,94%)] flex items-center justify-center">
                    {listing.coverImageUrl ? (
                      <img src={listing.coverImageUrl} alt="" className="h-full w-full object-cover" />
                    ) : (
                      <Sparkles className="h-5 w-5 text-[hsl(152,40%,42%)]" />
                    )}
                  </div>
                  <div className="min-w-0 flex-1">
                    <p className="text-sm font-bold text-[hsl(152,20%,14%)] line-clamp-2">{listing.title}</p>
                    <p className="mt-0.5 text-xs text-muted-foreground truncate">
                      {listing.freelancer?.displayName || t("digitalServices.freelancer", { defaultValue: "Freelancer" })}
                    </p>
                    {lowest != null && (
                      <p className="mt-1 text-sm font-extrabold text-[hsl(152,45%,32%)]">
                        {t("digitalServices.fromPrice", {
                          defaultValue: "From {{price}}",
                          price: formatDigitalPrice(lowest, listing.currency),
                        })}
                      </p>
                    )}
                  </div>
                </Link>
              );
            })}
          </div>
        )}
      </section>
    </div>
  );
}

export default function DigitalServicesHub() {
  return (
    <ServicesPageGate>
      <ServicesShell
        title={undefined}
        subtitle={undefined}
      >
        <HubBody />
      </ServicesShell>
    </ServicesPageGate>
  );
}
