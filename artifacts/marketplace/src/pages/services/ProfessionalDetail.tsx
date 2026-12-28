import { useEffect, useState } from "react";
import { Link, useParams } from "wouter";
import { useTranslation } from "react-i18next";
import { BadgeCheck, MessageCircle, Star } from "lucide-react";
import { ServicesPageGate } from "@/components/services/ServicesPageGate";
import { ServicesEmpty, ServicesShell } from "@/components/services/ServicesShell";
import {
  fetchServicesProfessional,
  formatServicesPrice,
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

export default function ServicesProfessionalDetail() {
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
  const { t } = useTranslation();
  const [pro, setPro] = useState<ServicesProfessional | null>(null);
  const [business, setBusiness] = useState<ServicesBusiness | null>(null);
  const [services, setServices] = useState<ServicesOffering[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(false);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!Number.isFinite(id)) return;
    let cancelled = false;
    setLoading(true);
    fetchServicesProfessional(id)
      .then((data) => {
        if (cancelled) return;
        setPro(data.professional);
        setBusiness(data.business);
        setServices(data.services);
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
  if (error || !pro || !business) {
    return <ServicesEmpty title={t("services.loadError")} body={t("services.emptyBody")} />;
  }

  return (
    <div className="space-y-4">
      <div className="flex items-center gap-4 rounded-2xl border border-[hsl(152,20%,88%)] bg-white p-4">
        <div className="h-20 w-20 overflow-hidden rounded-2xl bg-[hsl(152,30%,94%)]">
          {pro.photoUrl ? <img src={pro.photoUrl} alt="" className="h-full w-full object-cover" /> : null}
        </div>
        <div className="min-w-0">
          <div className="flex items-center gap-1.5">
            <h1 className="truncate text-xl font-extrabold tracking-tight">{pro.fullName}</h1>
            {(business.identityVerifiedBadge || business.identityStatus === "verified") && (
              <BadgeCheck
                className="h-5 w-5 shrink-0 text-sky-500"
                aria-label={t("services.identityVerified")}
              />
            )}
          </div>
          <p className="text-sm text-muted-foreground">{pro.role}</p>
          {(pro.avgRating > 0 || pro.ratingCount > 0) && (
            <p className="mt-1 inline-flex items-center gap-1 text-sm font-semibold">
              <Star className="h-3.5 w-3.5 fill-amber-400 text-amber-400" />
              {pro.avgRating.toFixed(1)} ({pro.ratingCount})
            </p>
          )}
          <Link href={`/services/${business.id}`} className="mt-1 block text-xs font-semibold text-[hsl(152,45%,40%)]">
            {business.name}
          </Link>
        </div>
      </div>

      {pro.biography && (
        <p className="text-sm leading-relaxed text-[hsl(152,15%,30%)]">{pro.biography}</p>
      )}

      {(pro.specializations?.length ?? 0) > 0 && (
        <div className="flex flex-wrap gap-1.5">
          {pro.specializations!.map((s) => (
            <span key={s} className="rounded-md bg-[hsl(152,35%,95%)] px-2 py-1 text-[11px] font-semibold text-[hsl(152,40%,35%)]">
              {s}
            </span>
          ))}
        </div>
      )}

      <button
        type="button"
        disabled={busy}
        onClick={() => {
          const returnPath = `/services/pro/${pro.id}`;
          if (!hasMarketplaceAuthToken()) {
            redirectToMarketplaceLogin(returnPath);
            return;
          }
          setBusy(true);
          stashServicesChatReturn({
            href: returnPath,
            scrollY: window.scrollY || 0,
          });
          void startServicesConversation({ businessId: business.id })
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

      <section className="space-y-2">
        <h2 className="text-sm font-extrabold">{t("services.services")}</h2>
        {services.length === 0 ? (
          <ServicesEmpty title={t("services.emptyServicesTitle")} body="" />
        ) : (
          services.map((s) => (
            <Link
              key={s.id}
              href={`/services/book/${business.id}?serviceId=${s.id}&professionalId=${pro.id}`}
              className="flex items-center justify-between rounded-xl border border-[hsl(152,20%,88%)] bg-white px-3 py-3"
            >
              <div>
                <p className="text-sm font-bold">{s.name}</p>
                <p className="text-xs text-muted-foreground">
                  {t("services.durationMin", { min: s.durationMinutes })}
                </p>
              </div>
              <span className="text-sm font-extrabold text-[hsl(152,45%,35%)]">
                {formatServicesPrice(s.price, s.currency)}
              </span>
            </Link>
          ))
        )}
      </section>
    </div>
  );
}
