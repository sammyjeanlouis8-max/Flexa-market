import { ServicesShell } from "@/components/services/ServicesShell";
import { ServiceFacts,ServiceGallery,serviceCopy,phase } from "@/components/services/ServiceGallery";
import { useEffect, useRef, useState } from "react";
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
  features?: string[];
};

export default function DigitalServiceDetail() {
  const { t, i18n } = useTranslation();
  const language = i18n.language?.split("-")[0];
  const copy = {
    fr: ["Commander maintenant", "Envoyer un message", "Confirmer la commande", "La commande démarre sans paiement dans l’application.", "À propos du service", "Annuler"],
    ht: ["Kòmande kounye a", "Voye yon mesaj", "Konfime kòmand lan", "Kòmand lan kòmanse san peman nan aplikasyon an.", "Sou sèvis la", "Anile"],
    es: ["Pedir ahora", "Enviar mensaje", "Confirmar pedido", "El pedido comienza sin pago en la aplicación.", "Sobre el servicio", "Cancelar"],
    en: ["Order now", "Send message", "Confirm order", "The order starts without an in-app payment.", "About this service", "Cancel"],
  }[language === "fr" || language === "ht" || language === "es" ? language : "en"];
  const review = useRef<HTMLDialogElement>(null);
  const request = useRef<{ payload: string; key: string } | null>(null);
  const submitting = useRef(false);
  const labels=serviceCopy(language);
  const [reviews,setReviews]=useState<Array<{id:number;rating:number;comment:string;reviewer_name:string}>>([]);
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
  const isOwner = data?.listing?.isOwner===true ||
    !!token && Number.isFinite(sellerId) && sellerId > 0 && sellerId === Number(user?.id);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setReviews([]);
    setError(null);
    setOrderMsg(null);
    setPackageId(null);
    setRequirements("");
    fetch(`/api/services/digital/listings/${params.id}`, { headers: token ? { Authorization: `Bearer ${token}` } : {} })
      .then(async (r) => {
        const json = await r.json();
        if (!r.ok) throw new Error(json.error || "Not found");
        return json;
      })
      .then((json) => {
        if (cancelled) return;
        const listing = json.listing ?? json;
        const packages = Array.isArray(json.packages) ? json.packages : listing.packages || [];
        setReviews((json.reviews??[]).map((r:{reviewerName?:string})=>({...r,reviewer_name:r.reviewerName})));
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
  }, [params.id, token]);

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
        listingId: Number(params.id), packageId, requirements: requirements.trim(),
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
  const images = Array.from(new Set<string>([listing.coverImage || listing.cover_image, ...gallery]
    .filter((url): url is string => typeof url === "string" && !!url.trim())));
  const selected = packages.find((pkg) => Number(pkg.id) === packageId);

  return (
    <ServicesShell><div className="mx-auto max-w-4xl space-y-4 rounded-3xl bg-white p-3 text-zinc-950 sm:p-6" data-testid="digital-service-detail">
      <Link href="/services/digital" className="text-sm text-muted-foreground">
        ← {t("services.digitalServices", { defaultValue: "Digital Services" })}
      </Link>

      <ServiceGallery key={params.id} items={images} title={listing.title}/>
      <div className="space-y-2">
        <p className="text-xs font-bold uppercase tracking-wide text-emerald-800">{listing.category}</p>
        <h1 className="break-words text-2xl font-black leading-tight tracking-tight">{listing.title}</h1>
        <Link href={`/services/provider/${sellerId}`} className="flex flex-wrap items-center gap-3 border-y py-3 font-semibold">
        {listing.sellerAvatar&&<img src={listing.sellerAvatar} alt="" className="size-14 rounded-full object-cover"/>}
        {listing.sellerName} {listing.sellerVerified===true&&<span className="text-green-700">✓ {t("services.identityVerified",{defaultValue:"Verified"})}</span>} {listing.reviewCount>0&&<span>⭐ {listing.avgRating} ({listing.reviewCount})</span>}
        {isOwner&&<span className="rounded-full bg-green-50 px-3 py-1 text-green-900">{labels[phase(listing)]}</span>}</Link>
      </div>
      <section className="space-y-2 border-t pt-5">
        <h2 className="text-lg font-bold">{copy[4]}</h2>
        <p className="whitespace-pre-wrap break-words text-[15px] leading-7">
          {listing.description || t("services.noDescription", { defaultValue: "No description provided." })}
        </p>
      </section>

              <ServiceFacts slug={listing.category} values={listing.categoryAttributes}/>
      {selected?.features?.length?<ul className="grid gap-2 rounded-xl bg-green-50 p-4 text-sm text-green-950 sm:grid-cols-2">{selected.features.map((feature,index)=><li key={index}>✓ {feature}</li>)}</ul>:null}
      <section className="grid gap-3 sm:grid-cols-3">
        <h2 className="col-span-full text-sm font-bold">{t("services.packages", { defaultValue: "Packages" })}</h2>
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
                <div className="flex flex-col gap-2 break-words">
                  <h3 className="font-bold capitalize">{heading}</h3>
                  <span className="text-xl font-extrabold tabular-nums text-green-800">
                    {new Intl.NumberFormat(i18n.language,{style:"currency",currency:/^[a-z]{3}$/i.test(pkg.currency||"")?pkg.currency:"USD"}).format(cents/100)}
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

      {!isOwner && selected && <label className="block space-y-1.5">
        <span className="text-xs font-bold text-muted-foreground">
          {t("services.orderRequirements", { defaultValue: "Project details" })}
        </span>
        <textarea
          value={requirements}
          onChange={(e) => setRequirements(e.target.value)}
          maxLength={4000}
          rows={3}
          placeholder={t("services.orderRequirementsHint", {
            defaultValue: "Describe what you need (no address required).",
          })}
          className="w-full rounded-xl border border-border bg-card px-3 py-2.5 text-sm outline-none"
        />
      </label>}

      {reviews.map(r=><article key={r.id} className="rounded-xl border p-3 text-sm"><strong>{r.reviewer_name} ⭐ {r.rating}</strong><p>{r.comment}</p></article>)}
      {orderMsg ? <p className="text-sm font-semibold text-[hsl(0,55%,40%)]">{orderMsg}</p> : null}

      {isOwner ? (
        <div className="fixed inset-x-0 bottom-0 mx-auto max-w-4xl border-t px-3 shadow-lg pb-[max(12px,env(safe-area-inset-bottom))] z-10 flex flex-wrap gap-2 bg-white py-3" data-testid="digital-owner-actions">
          {["published","draft","paused"].includes(listing.status)&&<button disabled={busy} className="flex-1 rounded-xl border border-orange-600 bg-orange-50 p-2 text-sm font-bold text-orange-800"
          onClick={async()=>{
            const status=listing.status==="published"?"paused":"published";
            setBusy(true);
            try{
              const result=await fetch(`/api/services/digital/listings/${params.id}`,{method:"PATCH",headers:{"Content-Type":"application/json",Authorization:`Bearer ${token}`},body:JSON.stringify({status})});
              if(!result.ok)throw Error(t("services.loadError"));
              setData({listing:{...listing,status},packages});
            }catch(e){setOrderMsg(String(e))}finally{setBusy(false)}
          }}>{listing.status==="published"?labels.pause:listing.status==="draft"?labels.publish:labels.reopen}</button>}
          <Link
            href={`/services/digital/sell?id=${params.id}`}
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
        <div className="fixed inset-x-0 bottom-0 mx-auto max-w-4xl border-t px-3 shadow-lg pb-[max(12px,env(safe-area-inset-bottom))] z-10 grid grid-cols-2 gap-2 bg-white py-3">
          <button
            type="button"
            disabled={busy || !selected}
            onClick={() => {
              if (!token) return setLocation(`/auth/login?next=/services/digital/${params.id}`);
              if (!requirements.trim()) {
                setOrderMsg(t("services.orderRequirementsHint", { defaultValue: "Describe what you need." }));
                return;
              }
              setOrderMsg(null);
              review.current?.showModal();
            }}
            className="flex-1 rounded-xl bg-[hsl(152,45%,38%)] px-4 py-3 text-sm font-bold text-white disabled:opacity-50"
            data-testid="digital-place-order"
          >
            {busy
              ? t("common.loading", { defaultValue: "…" })
              : copy[0]}
          </button>
          <button
            type="button"
            disabled={messaging}
            onClick={() => void startChat()}
            className="inline-flex items-center justify-center gap-2 rounded-xl border border-[hsl(152,45%,38%)] px-4 py-3 text-sm font-bold text-[hsl(152,45%,36%)] disabled:opacity-50"
            data-testid="digital-chat"
          >
            <MessageCircle className="h-4 w-4" />
            {copy[1]}
          </button>
        </div>
      )}

      {!isOwner && selected && (
        <dialog ref={review} onCancel={(e) => { if (busy) e.preventDefault(); }}
          className="m-auto w-[92%] max-w-md space-y-4 rounded-2xl bg-card p-6 text-foreground backdrop:bg-black/45">
          <h2 className="text-xl font-bold">{copy[2]}</h2>
          <div className="rounded-xl bg-emerald-50 p-4 text-emerald-950">
            <p className="break-words font-semibold">{selected.title || listing.title}</p>
            <strong>{(Number(selected.price_cents ?? selected.priceCents ?? 0) / 100).toFixed(2)} {selected.currency || "USD"}</strong>
          </div>
          <p className="max-h-40 overflow-auto whitespace-pre-wrap break-words text-sm">{requirements}</p>
          <p className="text-sm">{copy[3]}</p>
          <button type="button" className="w-full rounded-xl bg-emerald-800 p-3 font-bold text-white" disabled={busy}
            onClick={() => void placeOrder()}>{busy ? "…" : copy[2]}</button>
          <button type="button" className="w-full p-2 font-semibold" disabled={busy} onClick={() => review.current?.close()}>{copy[5]}</button>
        </dialog>
      )}
      <Link href="/services/digital/orders" className="block text-center text-xs font-bold text-[hsl(152,45%,36%)]">
        {t("services.myDigitalOrders", { defaultValue: "My digital orders" })}
      </Link>
    </div></ServicesShell>
  );
}
