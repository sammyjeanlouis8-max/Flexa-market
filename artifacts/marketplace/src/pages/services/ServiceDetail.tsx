import { ServiceFacts,ServiceGallery, serviceCopy, phase } from "@/components/services/ServiceGallery";
import { useEffect, useState } from "react";
import { Link, useParams } from "wouter";
import { useTranslation } from "react-i18next";
import { ServicesPageGate } from "@/components/services/ServicesPageGate";
import { ServicesEmpty, ServicesShell } from "@/components/services/ServicesShell";
import { MessageCircle } from "lucide-react";
import {
  fetchServicesOffering, fetchServicesReviews, type ServicesReview, updateServicesOffering, deleteServicesOffering,
  formatServicesOfferPrice,
  primaryServicesCta,
  startServicesConversation,
  type ServicesBusiness,
  type ServicesProfessional,
  type ServicesOffering,
} from "@/lib/servicesApi";
import { stashServicesChatReturn } from "@/lib/servicesNavContext";
import {
  hasMarketplaceAuthToken,
  isUnauthorizedError,
  redirectToMarketplaceLogin,
} from "@/lib/customerHomeServiceAccess";

export default function ServicesOfferingDetail() {
  const { id } = useParams<{ id: string }>();
  return (
    <ServicesPageGate>
      <ServicesShell>
        <Body id={Number(id)} />
      </ServicesShell>
    </ServicesPageGate>
  );
}

function Body({ id }: { id: number }) {
  const { t,i18n } = useTranslation();
  const copy=serviceCopy(i18n.language);
  const [reviews,setReviews]=useState<ServicesReview[]>([]);
  const [service, setService] = useState<ServicesOffering | null>(null);
  const [business, setBusiness] = useState<ServicesBusiness | null>(null);
  const [professionals, setProfessionals] = useState<ServicesProfessional[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(false);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!Number.isFinite(id)) return;
    let cancelled = false;
    setLoading(true);
    fetchServicesOffering(id)
      .then((data) => {
        if (cancelled) return;
        setService(data.service);
        setBusiness(data.business);
        setReviews([]);
        void fetchServicesReviews(data.business.id,{limit:3}).then(r=>{if(!cancelled)setReviews(r.reviews)}).catch(()=>{});
        setProfessionals(data.professionals);
        setError(false);
      })
      .catch(() => {
        if (!cancelled) setError(true);
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [id]);

  if (loading) return <p className="text-sm text-muted-foreground">{t("services.loading")}</p>;
  if (error || !service || !business) {
    return <ServicesEmpty title={t("services.loadError")} body={t("services.emptyBody")} />;
  }

  const manage=async(remove=false)=>{
    if(!service.isOwner || busy || (remove && !window.confirm(copy.confirm)))return;
    setBusy(true);
    try {
      if(remove){
        await deleteServicesOffering(business.id,service.id);
        window.location.assign(`/services/center/${business.id}/services`);
      } else {
        const next=await updateServicesOffering(business.id,service.id,{status:service.status==="active"?"inactive":"active"});
        setService({...next,isOwner:true});
      }
    }catch(e){window.alert(e instanceof Error?e.message:t("services.loadError"))}
    finally{setBusy(false)}
  };
  const locationLabel =
    service.serviceLocation === "remote"
      ? t("services.remote", { defaultValue: "Remote" })
      : service.serviceLocation === "at_customer"
        ? t("services.atCustomer")
        : service.serviceLocation === "both"
          ? t("services.bothLocations")
          : t("services.atBusiness");
  const cta = primaryServicesCta(service);
  const primaryHref =
    cta === "quote"
      ? `/services/quote?businessId=${business.id}&serviceId=${service.id}`
      : `/services/book/${business.id}?serviceId=${service.id}`;
  const primaryLabel =
    cta === "quote"
      ? t("services.requestQuote", { defaultValue: "Request a quote" })
      : t("services.chooseService", { defaultValue: "Choose this service" });

  return (
    <div className="mx-auto max-w-4xl space-y-4 break-words rounded-3xl bg-white p-3 text-zinc-950 sm:p-6">
      {service.isOwner && <section className="space-y-3">
        <h2 className="rounded-xl bg-emerald-50 p-4 font-bold text-green-900">{copy.mine} · {copy[phase(service)]}</h2>
        <div className="grid grid-cols-3 gap-2 text-center text-sm font-bold">
        <Link className="rounded-xl border border-green-700 bg-green-50 px-1 py-3 text-green-800" href={`/services/center/${business.id}/services?edit=${service.id}`}>{copy.edit}</Link>
        <button disabled={busy} className="rounded-xl border border-orange-600 bg-orange-50 px-1 py-3 text-orange-800" onClick={()=>void manage()}>{service.status==="active"?copy.pause:service.status==="draft"?copy.publish:copy.reopen}</button>
        <button disabled={busy} className="rounded-xl border border-red-600 bg-red-50 px-1 py-3 text-red-700" onClick={()=>void manage(true)}>{copy.remove}</button>
        </div></section>}
      <ServiceGallery key={service.id} title={service.name} items={[service.imageUrl,...service.gallery??[]]}/>
      <div>
        <div>
          <p className="text-sm font-bold capitalize text-green-800">{service.categorySlug?.replaceAll("-"," ")}</p>
          <h1 className="text-xl font-extrabold tracking-tight">{service.name}</h1>
          <div className="my-3 flex flex-wrap items-center gap-3 border-y py-3 text-sm">
            {business.logoUrl&&<img src={business.logoUrl} alt="" className="size-14 rounded-full object-cover"/>}
            <Link href={`/services/${business.id}?country=${encodeURIComponent(business.country)}`} className="mt-1 text-xs font-semibold text-[hsl(152,45%,40%)]">
            {business.name}
          </Link>
          {business.identityVerifiedBadge&&<span className="rounded-full bg-green-50 px-2 py-1 font-bold text-green-800">✓ {t("services.verified")}</span>}
          {business.ratingCount>0&&<span>⭐ {business.avgRating} ({business.ratingCount})</span>}
          <span>{[business.city,business.region,business.serviceRadiusKm?business.serviceRadiusKm+" km":null].filter(Boolean).join(" · ")}</span></div>
          <p className="mt-2 text-2xl font-black text-[hsl(152,45%,35%)]">
            {formatServicesOfferPrice(service)}
          </p>
          <p className="mt-1 text-sm text-muted-foreground">
            {t("services.durationMin", { min: service.durationMinutes })} · {locationLabel}
          </p>
          {service.description && (
            <p className="mt-3 text-sm leading-relaxed text-[hsl(152,15%,30%)]">{service.description}</p>
          )}
          {service.preparationInstructions && (
            <p className="mt-2 rounded-lg bg-[hsl(152,35%,96%)] px-3 py-2 text-xs text-[hsl(152,30%,30%)]">
              {service.preparationInstructions}
            </p>
          )}
        </div>
      </div>

              <ServiceFacts slug={service.categorySlug} values={service.categoryAttributes}/>
      {professionals.length > 0 && (
        <section className="space-y-2">
          <h2 className="text-sm font-extrabold">{t("services.professionals")}</h2>
          {professionals.map((p) => (
            <Link
              key={p.id}
              href={`/services/pro/${p.id}`}
              className="flex items-center gap-3 rounded-xl border border-[hsl(152,20%,88%)] bg-white px-3 py-3"
            >
              <div className="h-10 w-10 overflow-hidden rounded-full bg-[hsl(152,30%,94%)]">
                {p.photoUrl ? <img src={p.photoUrl} alt="" className="h-full w-full object-cover" /> : null}
              </div>
              <div>
                <p className="text-sm font-bold">{p.fullName}</p>
                <p className="text-xs text-muted-foreground">{[p.role,p.yearsExperience!=null?t("services.yearsExperience",{count:p.yearsExperience,defaultValue:"{{count}} yrs"}):null].filter(Boolean).join(" · ")}</p>
              </div>
            </Link>
          ))}
        </section>
      )}

      {reviews.length>0&&<section><h2 className="font-bold">{copy.reviews}</h2>{reviews.map(r=><p className="border-b py-3 text-sm" key={r.id}>⭐ {r.overallRating} · {r.comment}</p>)}</section>}
      {!service.isOwner && <div className="fixed inset-x-0 bottom-0 mx-auto max-w-4xl border-t px-3 shadow-lg pb-[max(12px,env(safe-area-inset-bottom))] z-20 flex items-stretch gap-2 border-t bg-white py-3">
        <button
          type="button"
          disabled={busy}
          onClick={() => {
            const returnPath = `/services/service/${service.id}`;
            if (!hasMarketplaceAuthToken()) {
              redirectToMarketplaceLogin(returnPath);
              return;
            }
            setBusy(true);
            stashServicesChatReturn({
              href: returnPath,
              scrollY: window.scrollY || 0,
            });
            void startServicesConversation({
              businessId: business.id,
              offeringId: service.id,
            })
              .then((conv) => {
                window.location.assign(`/messages/${conv.id}`);
              })
              .catch((e) => {
                if (isUnauthorizedError(e)) {
                  redirectToMarketplaceLogin(returnPath);
                  return;
                }
                window.alert(
                  e instanceof Error
                    ? e.message
                    : t("services.messageFailed", { defaultValue: "Could not start conversation" }),
                );
              })
              .finally(() => setBusy(false));
          }}
          className="inline-flex w-full items-center justify-center gap-2 rounded-2xl border-2 border-[hsl(152,45%,38%)] bg-white py-3.5 text-sm font-extrabold text-[hsl(152,45%,32%)]"
        >
          <MessageCircle className="h-4 w-4" />
          {t("services.message", { defaultValue: "Message" })}
        </button>
        <Link
          href={primaryHref}
          className="flex w-full items-center justify-center rounded-2xl bg-[hsl(152,45%,38%)] py-3.5 text-sm font-extrabold text-white"
          data-testid={cta === "quote" ? "services-request-quote-cta" : "services-choose-cta"}
        >
          {primaryLabel}
        </Link>
      </div>}
    </div>
  );
}
