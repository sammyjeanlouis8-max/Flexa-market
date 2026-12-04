import { useEffect, useState } from "react";
import { Link, useParams } from "wouter";
import { useTranslation } from "react-i18next";
import { Loader2 } from "lucide-react";

export default function DigitalServiceDetail() {
  const { t } = useTranslation();
  const params = useParams<{ id: string }>();
  const [data, setData] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    fetch(`/api/services/digital/listings/${params.id}`)
      .then(async (r) => {
        const json = await r.json();
        if (!r.ok) throw new Error(json.error || "Not found");
        return json;
      })
      .then((json) => {
        if (!cancelled) setData(json.listing ? json : { listing: json, packages: json.packages || [] });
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
  }, [params.id]);

  if (loading) {
    return <div className="flex justify-center py-16"><Loader2 className="h-6 w-6 animate-spin" /></div>;
  }
  if (error || !data?.listing) {
    return (
      <div className="mx-auto max-w-lg px-4 py-10 text-center">
        <p className="text-sm text-muted-foreground">{error || "Not found"}</p>
        <Link href="/services/digital" className="mt-3 inline-block text-sm font-semibold text-primary">Back</Link>
      </div>
    );
  }

  const listing = data.listing;
  const packages = Array.isArray(data.packages) ? data.packages : [];

  return (
    <div className="mx-auto max-w-2xl space-y-5 px-4 py-6" data-testid="digital-service-detail">
      <Link href="/services/digital" className="text-sm text-muted-foreground">← Digital Services</Link>
      <div>
        <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">{listing.category}</p>
        <h1 className="mt-1 text-2xl font-black tracking-tight">{listing.title}</h1>
        <p className="mt-3 whitespace-pre-wrap text-sm leading-relaxed text-foreground/90">
          {listing.description || t("services.noDescription", { defaultValue: "No description provided." })}
        </p>
      </div>

      <section className="space-y-3">
        <h2 className="text-sm font-bold">{t("services.packages", { defaultValue: "Packages" })}</h2>
        {!packages.length ? (
          <p className="text-sm text-muted-foreground">No packages yet.</p>
        ) : (
          packages.map((pkg: any) => (
            <div key={pkg.id} className="rounded-2xl border border-border bg-card p-4">
              <div className="flex items-center justify-between gap-2">
                <h3 className="font-bold capitalize">{pkg.tier}: {pkg.title}</h3>
                <span className="text-sm font-semibold tabular-nums">
                  {(Number(pkg.price_cents || 0) / 100).toFixed(2)} {pkg.currency}
                </span>
              </div>
              <p className="mt-1 text-sm text-muted-foreground">{pkg.description}</p>
              <p className="mt-2 text-xs text-muted-foreground">
                {pkg.delivery_days} days · {pkg.revisions} revisions
              </p>
            </div>
          ))
        )}
      </section>

      <div className="rounded-2xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-950">
        {t("services.checkoutDisabledBanner", {
          defaultValue: "Checkout is disabled until App Store and Google Play payment requirements are verified.",
        })}
      </div>
    </div>
  );
}
