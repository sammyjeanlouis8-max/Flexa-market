import { useEffect, useMemo, useState } from "react";
import { Link, useSearch } from "wouter";
import { useTranslation } from "react-i18next";
import { Search, Sparkles } from "lucide-react";
import { ServicesPageGate } from "@/components/services/ServicesPageGate";
import { ServicesEmpty, ServicesNotice, ServicesShell } from "@/components/services/ServicesShell";
import { DIGITAL_SERVICES_CHECKOUT_ENABLED } from "@/lib/digitalServicesAccess";
import {
  fetchDigitalServiceCategories,
  fetchDigitalServiceListings,
  fetchDigitalServicesLaunch,
  formatDigitalPrice,
  type DigitalServiceCategory,
  type DigitalServiceListing,
} from "@/lib/digitalServicesApi";

function categoryLabel(cat: DigitalServiceCategory, lang: string): string {
  const base = lang.toLowerCase().split("-")[0];
  if (base === "fr" && cat.nameFr) return cat.nameFr;
  if (base === "ht" && cat.nameHt) return cat.nameHt;
  if (base === "es" && cat.nameEs) return cat.nameEs;
  return cat.nameEn;
}

function BrowseBody() {
  const { t, i18n } = useTranslation();
  const searchString = useSearch();
  const initialSlug = useMemo(() => {
    try {
      const raw = searchString.startsWith("?") ? searchString.slice(1) : searchString;
      return new URLSearchParams(raw).get("categorySlug") || "";
    } catch {
      return "";
    }
  }, [searchString]);

  const [q, setQ] = useState("");
  const [categorySlug, setCategorySlug] = useState(initialSlug);
  const [categories, setCategories] = useState<DigitalServiceCategory[]>([]);
  const [listings, setListings] = useState<DigitalServiceListing[]>([]);
  const [total, setTotal] = useState(0);
  const [loading, setLoading] = useState(true);
  const [checkoutEnabled, setCheckoutEnabled] = useState(DIGITAL_SERVICES_CHECKOUT_ENABLED);

  useEffect(() => {
    setCategorySlug(initialSlug);
  }, [initialSlug]);

  useEffect(() => {
    fetchDigitalServicesLaunch()
      .then((l) => setCheckoutEnabled(l.checkoutEnabled))
      .catch(() => undefined);
    fetchDigitalServiceCategories()
      .then(setCategories)
      .catch(() => setCategories([]));
  }, []);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    const handle = window.setTimeout(() => {
      fetchDigitalServiceListings({
        q: q.trim() || undefined,
        categorySlug: categorySlug || undefined,
        limit: 24,
      })
        .then((res) => {
          if (cancelled) return;
          setListings(res.listings);
          setTotal(res.total);
        })
        .catch(() => {
          if (!cancelled) {
            setListings([]);
            setTotal(0);
          }
        })
        .finally(() => {
          if (!cancelled) setLoading(false);
        });
    }, 250);
    return () => {
      cancelled = true;
      window.clearTimeout(handle);
    };
  }, [q, categorySlug]);

  return (
    <div className="space-y-5">
      <ServicesNotice>
        {t("digitalServices.browseNotice", {
          defaultValue: "Browse digital gigs. Checkout may be unavailable while compliance review is in progress.",
        })}
      </ServicesNotice>

      {!checkoutEnabled && (
        <div className="rounded-2xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900">
          {t("digitalServices.checkoutDisabled", {
            defaultValue:
              "Browsing is open. Purchases are temporarily disabled pending compliance review.",
          })}
        </div>
      )}

      <label className="flex items-center gap-2 rounded-xl border border-[hsl(152,20%,88%)] bg-white px-3 py-2.5 shadow-sm">
        <Search className="h-4 w-4 shrink-0 text-muted-foreground" />
        <input
          value={q}
          onChange={(e) => setQ(e.target.value)}
          placeholder={t("digitalServices.searchPlaceholder", { defaultValue: "Search digital services…" })}
          className="min-w-0 flex-1 bg-transparent text-sm outline-none"
          data-testid="digital-browse-search"
        />
      </label>

      {categories.length > 0 && (
        <div className="flex gap-2 overflow-x-auto pb-1">
          <button
            type="button"
            onClick={() => setCategorySlug("")}
            className={`shrink-0 rounded-full px-3 py-1.5 text-xs font-bold ${
              !categorySlug
                ? "bg-[hsl(152,45%,38%)] text-white"
                : "border border-[hsl(152,20%,88%)] bg-white text-[hsl(152,25%,28%)]"
            }`}
          >
            {t("digitalServices.allCategories", { defaultValue: "All" })}
          </button>
          {categories.map((cat) => (
            <button
              key={cat.id}
              type="button"
              onClick={() => setCategorySlug(cat.slug)}
              className={`shrink-0 rounded-full px-3 py-1.5 text-xs font-bold ${
                categorySlug === cat.slug
                  ? "bg-[hsl(152,45%,38%)] text-white"
                  : "border border-[hsl(152,20%,88%)] bg-white text-[hsl(152,25%,28%)]"
              }`}
            >
              {categoryLabel(cat, i18n.language)}
            </button>
          ))}
        </div>
      )}

      <p className="text-xs text-muted-foreground">
        {loading
          ? t("common.loading", { defaultValue: "Loading…" })
          : t("digitalServices.resultsCount", {
              defaultValue: "{{count}} services",
              count: total,
            })}
      </p>

      {loading ? (
        <p className="text-sm text-muted-foreground">{t("common.loading", { defaultValue: "Loading…" })}</p>
      ) : listings.length === 0 ? (
        <ServicesEmpty
          title={t("digitalServices.emptyTitle", { defaultValue: "No gigs yet" })}
          body={t("digitalServices.emptySearchBody", {
            defaultValue: "Try another search or category.",
          })}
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
                className="flex gap-3 rounded-2xl border border-[hsl(152,20%,88%)] bg-white p-3 shadow-sm"
                data-testid={`digital-listing-${listing.id}`}
              >
                <div className="h-16 w-16 shrink-0 overflow-hidden rounded-xl bg-[hsl(152,30%,94%)] flex items-center justify-center">
                  {listing.coverImageUrl ? (
                    <img src={listing.coverImageUrl} alt="" className="h-full w-full object-cover" />
                  ) : (
                    <Sparkles className="h-5 w-5 text-[hsl(152,40%,42%)]" />
                  )}
                </div>
                <div className="min-w-0 flex-1">
                  <p className="text-sm font-bold line-clamp-2">{listing.title}</p>
                  <p className="mt-0.5 text-xs text-muted-foreground truncate">
                    {listing.freelancer?.displayName || "—"}
                  </p>
                  {lowest != null && (
                    <p className="mt-1 text-sm font-extrabold text-[hsl(152,45%,32%)]">
                      {formatDigitalPrice(lowest, listing.currency)}
                    </p>
                  )}
                </div>
              </Link>
            );
          })}
        </div>
      )}
    </div>
  );
}

export default function DigitalServicesBrowse() {
  const { t } = useTranslation();
  return (
    <ServicesPageGate>
      <ServicesShell
        title={t("digitalServices.browseTitle", { defaultValue: "Browse Digital Services" })}
        subtitle={t("digitalServices.browseSubtitle", { defaultValue: "Remote freelance gigs" })}
      >
        <BrowseBody />
      </ServicesShell>
    </ServicesPageGate>
  );
}
