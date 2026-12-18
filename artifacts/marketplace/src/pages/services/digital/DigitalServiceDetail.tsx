import { useEffect, useState } from "react";
import { Link, useLocation, useParams } from "wouter";
import { useTranslation } from "react-i18next";
import { Loader2, MessageCircle } from "lucide-react";
import { useAuth } from "@/contexts/auth";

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

export default function DigitalServiceDetail() {
  const { t } = useTranslation();
  const { token, user } = useAuth();
  const [, setLocation] = useLocation();
  const params = useParams<{ id: string }>();
  const [data, setData] = useState<{ listing: any; packages: Pkg[] } | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [packageId, setPackageId] = useState<number | null>(null);
  const [requirements, setRequirements] = useState("");
  const [busy, setBusy] = useState(false);
  const [messaging, setMessaging] = useState(false);
  const [orderMsg, setOrderMsg] = useState<string | null>(null);
  const sellerId = Number(data?.listing?.sellerId ?? data?.listing?.seller_id);
  const isOwner =
    !!token && Number.isFinite(sellerId) && sellerId > 0 && sellerId === Number(user?.id);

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
        if (cancelled) return;
        const listing = json.listing ?? json;
        const packages = Array.isArray(json.packages) ? json.packages : listing.packages || [];
        setData({ listing, packages });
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
  }, [params.id]);

  async function startChat() {
    if (!token) {
      setLocation(`/auth/login?next=/services/digital/${params.id}`);
      return;
    }
    const sellerId = Number(data?.listing?.sellerId ?? data?.listing?.seller_id);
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
      setLocation(`/messages/${json.id}`);
    } catch (e) {
      setOrderMsg(e instanceof Error ? e.message : "Chat failed");
    } finally {
      setMessaging(false);
    }
  }

  async function placeOrder() {
    if (!token) {
      setLocation(`/auth/login?next=/services/digital/${params.id}`);
      return;
    }
    if (!packageId) {
      setOrderMsg(t("services.selectPackage", { defaultValue: "Select a package." }));
      return;
    }
    setBusy(true);
    setOrderMsg(null);
    try {
      const res = await fetch("/api/services/digital/orders", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          listingId: Number(params.id),
          packageId,
          requirements: requirements.trim() || undefined,
        }),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(json.error || "Order failed");
      setLocation(`/services/digital/orders/${json.id}`);
    } catch (e) {
      setOrderMsg(e instanceof Error ? e.message : "Order failed");
    } finally {
      setBusy(false);
    }
  }

  if (loading) {
    return (
      <div className="flex justify-center py-16">
        <Loader2 className="h-6 w-6 animate-spin" />
      </div>
    );
  }
  if (error || !data?.listing) {
    return (
      <div className="mx-auto max-w-lg px-4 py-10 text-center">
        <p className="text-sm text-muted-foreground">{error || "Not found"}</p>
        <Link href="/services/digital" className="mt-3 inline-block text-sm font-semibold text-primary">
          Back
        </Link>
      </div>
    );
  }

  const listing = data.listing;
  const packages = data.packages;
  const gallery: string[] = Array.isArray(listing.gallery)
    ? listing.gallery
    : Array.isArray(listing.galleryUrls)
      ? listing.galleryUrls
      : [];
  const cover = listing.coverImage || listing.cover_image || gallery[0];

  return (
    <div className="mx-auto max-w-2xl space-y-5 px-4 py-6" data-testid="digital-service-detail">
      <Link href="/services/digital" className="text-sm text-muted-foreground">
        ← {t("services.digitalServices", { defaultValue: "Digital Services" })}
      </Link>

      {cover ? (
        <img src={cover} alt="" className="h-48 w-full rounded-2xl object-cover" />
      ) : null}

      <div>
        <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
          {listing.category}
        </p>
        <h1 className="mt-1 text-2xl font-black tracking-tight">{listing.title}</h1>
        <p className="mt-3 whitespace-pre-wrap text-sm leading-relaxed text-foreground/90">
          {listing.description ||
            t("services.noDescription", { defaultValue: "No description provided." })}
        </p>
      </div>

      {gallery.length > 1 ? (
        <div className="grid grid-cols-3 gap-2">
          {gallery.slice(0, 6).map((url) => (
            <img key={url} src={url} alt="" className="aspect-square rounded-lg object-cover" />
          ))}
        </div>
      ) : null}

      <section className="space-y-3">
        <h2 className="text-sm font-bold">{t("services.packages", { defaultValue: "Packages" })}</h2>
        {!packages.length ? (
          <p className="text-sm text-muted-foreground">No packages yet.</p>
        ) : (
          packages.map((pkg) => {
            const cents = Number(pkg.price_cents ?? pkg.priceCents ?? 0);
            const days = Number(pkg.delivery_days ?? pkg.deliveryDays ?? 0);
            const revisions = Number(pkg.revisions ?? 0);
            const selected = packageId === Number(pkg.id);
            const tierLabel = String(pkg.tier || "").trim();
            const rawTitle = String(pkg.title || "").trim();
            // Default packages store title as "Basic · Listing title" — don't prefix tier again.
            const titleStartsWithTier =
              !!tierLabel &&
              !!rawTitle &&
              new RegExp(`^${tierLabel.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}\\b`, "i").test(
                rawTitle,
              );
            const heading = titleStartsWithTier
              ? tierLabel
              : rawTitle
                ? tierLabel
                  ? `${tierLabel}: ${rawTitle}`
                  : rawTitle
                : tierLabel || "Package";
            return (
              <button
                key={pkg.id}
                type="button"
                onClick={() => setPackageId(Number(pkg.id))}
                className={`w-full rounded-2xl border p-4 text-left ${
                  selected
                    ? "border-[hsl(152,45%,38%)] bg-[hsl(152,40%,97%)]"
                    : "border-border bg-card"
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <h3 className="font-bold capitalize">{heading}</h3>
                  <span className="text-sm font-semibold tabular-nums">
                    {(cents / 100).toFixed(2)} {pkg.currency || "USD"}
                  </span>
                </div>
                <p className="mt-1 text-sm text-muted-foreground">{pkg.description}</p>
                <p className="mt-2 text-xs text-muted-foreground">
                  {days}{" "}
                  {days === 1
                    ? t("services.day", { defaultValue: "day" })
                    : t("services.days", { defaultValue: "days" })}{" "}
                  · {revisions}{" "}
                  {revisions === 1
                    ? t("services.revision", { defaultValue: "revision" })
                    : t("services.revisions", { defaultValue: "revisions" })}
                </p>
              </button>
            );
          })
        )}
      </section>

      <label className="block space-y-1.5">
        <span className="text-xs font-bold text-muted-foreground">
          {t("services.orderRequirements", { defaultValue: "Project details" })}
        </span>
        <textarea
          value={requirements}
          onChange={(e) => setRequirements(e.target.value)}
          rows={3}
          placeholder={t("services.orderRequirementsHint", {
            defaultValue: "Describe what you need (no address required).",
          })}
          className="w-full rounded-xl border border-border bg-card px-3 py-2.5 text-sm outline-none"
        />
      </label>

      {orderMsg ? <p className="text-sm font-semibold text-[hsl(0,55%,40%)]">{orderMsg}</p> : null}

      {isOwner ? (
        <div className="flex gap-2" data-testid="digital-owner-actions">
          <Link
            href={`/services/digital/sell`}
            className="flex flex-1 items-center justify-center rounded-xl bg-[hsl(152,45%,38%)] px-4 py-3 text-sm font-bold text-white"
            data-testid="digital-owner-edit"
          >
            {t("common.edit", { defaultValue: "Edit" })}
          </Link>
          <button
            type="button"
            disabled={busy}
            className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm font-bold text-red-700 disabled:opacity-50"
            data-testid="digital-owner-delete"
            onClick={async () => {
              if (!token) return;
              if (
                !window.confirm(
                  t("services.confirmDeleteGig", {
                    defaultValue: "Delete this gig? It will be hidden from the marketplace.",
                  }),
                )
              ) {
                return;
              }
              setBusy(true);
              try {
                const res = await fetch(`/api/services/digital/listings/${params.id}`, {
                  method: "PATCH",
                  headers: {
                    "Content-Type": "application/json",
                    Authorization: `Bearer ${token}`,
                  },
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
      ) : (
        <div className="flex gap-2">
          <button
            type="button"
            disabled={busy || !packages.length}
            onClick={() => void placeOrder()}
            className="flex-1 rounded-xl bg-[hsl(152,45%,38%)] px-4 py-3 text-sm font-bold text-white disabled:opacity-50"
            data-testid="digital-place-order"
          >
            {busy
              ? t("common.loading", { defaultValue: "…" })
              : t("services.placeOrder", { defaultValue: "Place order" })}
          </button>
          <button
            type="button"
            disabled={messaging}
            onClick={() => void startChat()}
            className="inline-flex items-center justify-center gap-2 rounded-xl border border-[hsl(152,45%,38%)] px-4 py-3 text-sm font-bold text-[hsl(152,45%,36%)] disabled:opacity-50"
            data-testid="digital-chat"
          >
            <MessageCircle className="h-4 w-4" />
            {t("services.chat", { defaultValue: "Chat" })}
          </button>
        </div>
      )}

      <p className="text-[11px] text-muted-foreground">
        {t("services.checkoutDeferredNote", {
          defaultValue:
            "In-app checkout is deferred for store policy. Your order starts so the pro can deliver files.",
        })}
      </p>

      <Link href="/services/digital/orders" className="block text-center text-xs font-bold text-[hsl(152,45%,36%)]">
        {t("services.myDigitalOrders", { defaultValue: "My digital orders" })}
      </Link>
    </div>
  );
}
