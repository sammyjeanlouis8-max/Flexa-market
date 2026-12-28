import { useEffect, useState } from "react";
import { Link, useParams } from "wouter";
import { useTranslation } from "react-i18next";
import { ServicesPageGate } from "@/components/services/ServicesPageGate";
import { ServicesEmpty, ServicesShell } from "@/components/services/ServicesShell";
import { MessageCircle } from "lucide-react";
import {
  fetchServicesOffering,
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
  const { t } = useTranslation();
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
    <div className="space-y-4">
      <div className="overflow-hidden rounded-2xl border border-[hsl(152,20%,88%)] bg-white">
        {service.imageUrl && (
          <img src={service.imageUrl} alt="" className="h-44 w-full object-cover" />
        )}
        <div className="p-4">
          <h1 className="text-xl font-extrabold tracking-tight">{service.name}</h1>
          <Link href={`/services/${business.id}`} className="mt-1 text-xs font-semibold text-[hsl(152,45%,40%)]">
            {business.name}
          </Link>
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
                <p className="text-xs text-muted-foreground">{p.role}</p>
              </div>
            </Link>
          ))}
        </section>
      )}

      <div className="flex flex-col gap-2 sm:flex-row">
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
      </div>
    </div>
  );
}
