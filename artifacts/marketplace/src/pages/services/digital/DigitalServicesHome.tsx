import { useEffect, useState } from "react";
import { Link, useSearch } from "wouter";
import { useTranslation } from "react-i18next";
import { ArrowLeft, Globe, ImageOff, Loader2, Plus, Search, Sparkles, Star } from "lucide-react";
import { apiFetch } from "@/lib/api";
import { useAuth } from "@/contexts/auth";
import { ServicesShell } from "@/components/services/ServicesShell";

type Listing = {
  id: number;
  title: string;
  description?: string;
  category?: string | null;
  coverImage?: string | null;
  sellerName?: string | null;
  country?: string | null;
  status?: string;
  startingPriceCents?: number | null;
  startingCurrency?: string | null;
  avgRating?: number;
  reviewCount?: number;
};

function startingPrice(item: Listing, locale: string) {
  const amount = Number(item.startingPriceCents);
  const currency = String(item.startingCurrency || "").toUpperCase();
  if (!Number.isFinite(amount) || amount <= 0 || !/^[A-Z]{3}$/.test(currency)) return null;
  try {
    return new Intl.NumberFormat(locale, { style: "currency", currency }).format(amount / 100);
  } catch {
    return `${(amount / 100).toFixed(2)} ${currency}`;
  }
}

export default function DigitalServicesHome() {
  const { t, i18n } = useTranslation();
  const { token } = useAuth();
  const incoming = new URLSearchParams(useSearch()).get("q") || "";
  const [mode, setMode] = useState<"browse" | "mine">("browse");
  const [listings, setListings] = useState<Listing[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(false);
  const [retry, setRetry] = useState(0);
  const [q, setQ] = useState(incoming);
  const mine = !!token && mode === "mine";
  const sellHref = token ? "/services/digital/sell" : `/auth/login?next=${encodeURIComponent("/services/digital/sell")}`;

  useEffect(() => {
    setQ(incoming);
  }, [incoming]);

  useEffect(() => {
    const controller = new AbortController();
    setLoading(true);
    setError(false);
    setListings([]);
    const timer = setTimeout(async () => {
      try {
        const params = new URLSearchParams({ limit: "40" });
        if (q.trim()) params.set("q", q.trim());
        if (mine) params.set("mine", "1");
        const data = await apiFetch<{ listings: Listing[] }>(`/api/services/digital/listings?${params}`, { signal: controller.signal });
        if (!Array.isArray(data?.listings)) throw new Error("Invalid digital listings response");
        if (!controller.signal.aborted) setListings(data.listings);
      } catch {
        if (!controller.signal.aborted) setError(true);
      } finally {
        if (!controller.signal.aborted) setLoading(false);
      }
    }, 300);
    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [q, token, mine, retry]);

  return (
    <ServicesShell title={t("services.digitalServices", { defaultValue: "Digital Services" })}>
      <div className="space-y-5" data-testid="digital-services-home">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <Link href="/services" className="inline-flex items-center gap-2 text-sm font-semibold text-[var(--services-charcoal)]">
            <ArrowLeft className="h-4 w-4" />{t("services.localServices", { defaultValue: "Local Services" })}
          </Link>
          <Link href={sellHref} data-testid="digital-create-gig" className="inline-flex min-h-11 items-center gap-2 rounded-full bg-[var(--services-charcoal)] px-4 py-2 text-sm font-bold text-white hover:opacity-90">
            <Plus className="h-4 w-4" />{t("services.createGig", { defaultValue: "Create gig" })}
          </Link>
        </div>

        <section className="rounded-2xl bg-[var(--services-charcoal)] p-5 text-white sm:p-7">
          <h2 className="text-2xl font-extrabold tracking-tight sm:text-3xl">
            {t("services.digitalMarketplace", { defaultValue: "Freelance marketplace" })}
          </h2>
          <p className="mt-2 flex items-center gap-2 text-sm text-white/85">
            <Globe className="h-4 w-4 shrink-0" />
            {t("services.digitalWorldwideHint", { defaultValue: "Discover digital services from professionals worldwide." })}
          </p>
          <label className="mt-5 flex items-center gap-3 rounded-xl bg-white px-3 py-3 text-slate-900">
            <Search className="h-5 w-5 shrink-0 text-slate-500" />
            <input value={q} onChange={(e) => setQ(e.target.value)}
              placeholder={t("services.searchDigital", { defaultValue: "Search digital services…" })}
              aria-label={t("services.searchDigital", { defaultValue: "Search digital services…" })}
              className="min-w-0 flex-1 bg-transparent text-sm outline-none"
              data-testid="digital-services-search" />
          </label>
        </section>

        <p role="status" className="rounded-xl border border-[var(--services-border)] bg-white px-3 py-2 text-xs text-slate-600">
          {t("services.checkoutDisabledBanner", { defaultValue: "Browsing and listing are available. Paid checkout stays disabled until Apple App Store and Google Play payment requirements are verified." })}
        </p>

        {token && (
          <div className="flex flex-wrap gap-2">
            {(["browse", "mine"] as const).map(value => (
              <button type="button" key={value} aria-pressed={mode === value}
                onClick={() => { setMode(value); setQ(""); }}
                data-testid={`digital-mode-${value}`}
                className={`rounded-full border px-4 py-2 text-sm font-semibold ${mode === value ? "border-[var(--services-charcoal)] bg-[var(--services-charcoal)] text-white" : "border-[var(--services-border)] bg-white text-slate-700"}`}>
                {value === "browse" ? t("services.digitalMarketplace", { defaultValue: "Freelance marketplace" }) : t("services.myDigitalGigs", { defaultValue: "My gigs" })}
              </button>
            ))}
          </div>
        )}

        {loading ? (
          <div role="status" className="flex justify-center py-10"><Loader2 className="h-6 w-6 animate-spin text-[var(--services-charcoal)]" /></div>
        ) : error ? (
          <div role="alert" className="rounded-2xl border border-[var(--services-border)] bg-white p-6 text-center">
            <p className="font-semibold text-slate-800">{t("services.loadError", { defaultValue: "Could not load listings." })}</p>
            <button type="button" onClick={() => setRetry(n => n + 1)} className="mt-3 rounded-full border border-[var(--services-charcoal)] px-4 py-2 text-sm font-bold text-[var(--services-charcoal)]">
              {t("common.retry", { defaultValue: "Retry" })}
            </button>
          </div>
        ) : !listings.length ? (
          <div className="rounded-2xl border border-dashed border-[var(--services-border)] bg-white px-4 py-10 text-center">
            <Sparkles className="mx-auto h-8 w-8 text-[var(--services-charcoal)]" />
            <p className="mt-3 text-sm font-semibold text-slate-700">
              {t("services.noDigitalListings", { defaultValue: "No digital services published yet." })}
            </p>
            {mine && <Link href={sellHref} className="mt-3 inline-block rounded-full bg-[var(--services-charcoal)] px-4 py-2 text-sm font-bold text-white">{t("services.createGig", { defaultValue: "Create gig" })}</Link>}
          </div>
        ) : (
          <ul className="grid grid-cols-1 gap-3 min-[480px]:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4" data-testid="digital-listings-grid">
            {listings.map((item) => {
              const price = startingPrice(item, i18n.language);
              return (
                <li key={item.id} className="min-w-0">
                  <Link href={`/services/digital/${item.id}`} data-testid={`digital-listing-${item.id}`}
                    className="group block h-full overflow-hidden rounded-2xl border border-[var(--services-border)] bg-white shadow-sm transition hover:shadow-md">
                    <div className="relative flex aspect-[16/10] items-center justify-center overflow-hidden bg-[#E6F4EC]">
                      <ImageOff className="h-8 w-8 text-[#478765]" aria-hidden />
                      {item.coverImage && <img src={item.coverImage} alt="" loading="lazy"
                        className="absolute inset-0 h-full w-full object-cover"
                        onError={(e) => { e.currentTarget.style.visibility = "hidden"; }}
                        onLoad={(e) => { e.currentTarget.style.visibility = "visible"; }} />}
                    </div>
                    <div className="space-y-2 p-4">
                      <p className="truncate text-xs font-semibold text-[var(--services-charcoal)]">{item.sellerName || item.category || t("services.digitalServices", { defaultValue: "Digital Services" })}</p>
                      <h3 className="line-clamp-2 break-words text-base font-bold text-slate-900">{item.title}</h3>
                      {item.description && <p className="line-clamp-2 break-words text-sm text-slate-600">{item.description}</p>}
                      {mine && item.status && <p className="text-xs font-semibold capitalize text-slate-600">{item.status.replaceAll("_"," ")}</p>}
                      <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 pt-2">
                        {(item.reviewCount || 0) > 0 && <span className="flex items-center gap-1 text-xs text-slate-700"><Star className="h-4 w-4 fill-amber-500 text-amber-500" />{Number(item.avgRating || 0).toFixed(1)} ({item.reviewCount})</span>}
                        {price && <span className="ml-auto text-sm font-bold text-[var(--services-charcoal)]">{t("services.fromPrice", { price, defaultValue: "From {{price}}" })}</span>}
                      </div>
                    </div>
                  </Link>
                </li>
              );
            })}
          </ul>
        )}
      </div>
    </ServicesShell>
  );
}
