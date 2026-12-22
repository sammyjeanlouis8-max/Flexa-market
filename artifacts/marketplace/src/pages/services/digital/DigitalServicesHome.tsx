import { useEffect, useState } from "react";
import { Link, useSearch } from "wouter";
import { useTranslation } from "react-i18next";
import { Loader2, Sparkles } from "lucide-react";
import { apiFetch } from "@/lib/api";
import { useAuth } from "@/contexts/auth";

type Listing = {
  id: number;
  title: string;
  description?: string;
  category?: string;
  cover_image?: string;
  country?: string;
};

export default function DigitalServicesHome() {
  const { t } = useTranslation();
  const { token } = useAuth();
  const [listings, setListings] = useState<Listing[]>([]);
  const [loading, setLoading] = useState(true);
  const [q, setQ] = useState("");
  const category = new URLSearchParams(useSearch()).get("category") || "";

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    const params = new URLSearchParams();
    if (q.trim()) params.set("q", q.trim());
    if (category) params.set("category", category);
    const qs = params.size ? `?${params}` : "";
    fetch(`/api/services/digital/listings${qs}`)
      .then((r) => r.json())
      .then((data) => {
        const list = Array.isArray(data.listings) ? data.listings : Array.isArray(data) ? data : [];
        if (!cancelled) setListings(list);
      })
      .catch(() => {
        if (!cancelled) setListings([]);
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [q, category]);

  return (
    <div className="mx-auto max-w-3xl space-y-5 px-4 py-6" data-testid="digital-services-home">
      <div className="flex items-start justify-between gap-3">
        <div>
          <p className="text-[11px] font-bold uppercase tracking-wide text-[hsl(220,45%,42%)]">
            {t("services.digitalServices", { defaultValue: "Digital Services" })}
          </p>
          <h1 className="mt-1 text-2xl font-black tracking-tight">
            {t("services.digitalMarketplace", { defaultValue: "Freelance marketplace" })}
          </h1>
          <p className="mt-1 text-sm text-muted-foreground">
            {t("services.checkoutDisabledBanner", {
              defaultValue: "Browsing and listing are available. Paid checkout stays disabled until Apple App Store and Google Play payment requirements are verified.",
            })}
          </p>
        </div>
        {token && (
          <Link
            href="/services/digital/sell"
            className="shrink-0 rounded-full bg-[hsl(220,45%,42%)] px-3 py-2 text-xs font-bold text-white"
          >
            {t("services.createGig", { defaultValue: "Create gig" })}
          </Link>
        )}
      </div>

      <input
        value={q}
        onChange={(e) => setQ(e.target.value)}
        placeholder={t("services.searchDigital", { defaultValue: "Search digital services…" })}
        className="w-full rounded-xl border border-border bg-card px-3 py-2.5 text-sm outline-none focus:ring-2 focus:ring-[hsl(220,45%,70%)]"
      />

      <Link href="/services" className="text-xs font-semibold text-[hsl(152,45%,36%)]">
        ← {t("services.localServices", { defaultValue: "Local Services" })}
      </Link>

      {loading ? (
        <div className="flex justify-center py-10"><Loader2 className="h-6 w-6 animate-spin text-muted-foreground" /></div>
      ) : !listings.length ? (
        <div className="rounded-2xl border border-dashed border-border px-4 py-10 text-center">
          <Sparkles className="mx-auto h-6 w-6 text-muted-foreground" />
          <p className="mt-2 text-sm text-muted-foreground">
            {t("services.noDigitalListings", { defaultValue: "No digital services published yet." })}
          </p>
        </div>
      ) : (
        <ul className="space-y-3">
          {listings.map((item) => (
            <li key={item.id}>
              <Link
                href={`/services/digital/${item.id}`}
                className="block rounded-2xl border border-border bg-card p-4 transition hover:border-[hsl(220,40%,75%)]"
              >
                <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                  {item.category || t("services.digitalServices", { defaultValue: "Digital" })}
                </p>
                <h2 className="mt-1 text-base font-bold">{item.title}</h2>
                {item.description && (
                  <p className="mt-1 line-clamp-2 text-sm text-muted-foreground">{item.description}</p>
                )}
              </Link>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
