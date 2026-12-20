import { Link } from "wouter";
import { useTranslation } from "react-i18next";
import { BadgeCheck, Heart, MapPin, Wrench, Star } from "lucide-react";
import { servicesBusinessTypeLabelKey, type ServicesBusiness } from "@/lib/servicesApi";
import { cn } from "@/lib/utils";

export function ServicesCard({
  business: b,
  compact, favorite, onFavorite,
}: {
  business: ServicesBusiness;
  compact?: boolean;favorite?:boolean;onFavorite?:()=>void;
}) {
  const { t } = useTranslation();
  const typeKey = servicesBusinessTypeLabelKey(b.businessType);
  const typeLabel = t(`services.${typeKey}`, { defaultValue: b.businessType });
  const cityLine = [b.city, b.region].filter(Boolean).join(", ") || b.country;
  const open = !!b.openNow && !b.temporarilyClosed && !b.vacationMode;
  const distanceLabel =
    b.distanceKm != null
      ? t("services.distanceAway", {
          defaultValue: "{{km}} km away",
          km: b.distanceKm.toFixed(1),
        })
      : null;
  const service=b.services?.[0];
  const thumb = service?.imageUrl || b.coverUrl || b.logoUrl || null;

  return (
    <article
      className={cn(
        "relative overflow-hidden rounded-2xl border border-[hsl(152,20%,90%)] bg-white shadow-[0_6px_18px_rgba(15,40,30,0.06)] transition hover:shadow-[0_10px_24px_rgba(15,40,30,0.1)]",
        compact && "shadow-sm",
      )}
      data-testid={`services-card-${b.id}`}
    >
      <Link href={service?`/services/service/${service.id}?country=${encodeURIComponent(b.country)}`:`/services/${b.id}?country=${encodeURIComponent(b.country)}`} className="block">
        <div className="flex flex-col gap-2 p-3">
          <div className="relative aspect-video w-full overflow-hidden rounded-xl bg-emerald-50">
            {thumb ? (
              <img src={thumb} alt="" className="h-full w-full object-cover" loading="lazy" />
            ) : (
              <div className="flex h-full w-full items-center justify-center text-[hsl(152,40%,45%)]">
                <Wrench className="h-7 w-7 opacity-50" />
              </div>
            )}
            <span
              className={cn(
                "absolute left-1.5 top-1.5 rounded-full px-2 py-0.5 text-[10px] font-bold uppercase tracking-wide shadow-sm",
                open ? "bg-[hsl(152,45%,40%)] text-white" : "bg-neutral-600/90 text-white",
              )}
            >
              {open
                ? t("services.openNow", { defaultValue: "Open now" })
                : t("services.closed", { defaultValue: "Closed" })}
            </span>
          </div>

          <div className="min-w-0 flex-1 py-0.5">
            <div className="flex items-start gap-1.5">
              <h3 className="truncate text-[15px] font-extrabold leading-tight text-[hsl(152,20%,14%)] sm:text-[16px]">
                {service?.name||b.name}
              </h3>
              {b.identityVerifiedBadge || b.identityStatus === "verified" ? (
                <BadgeCheck
                  className="h-4 w-4 shrink-0 text-sky-500"
                  aria-label={t("services.identityVerified", { defaultValue: "Verified" })}
                />
              ) : null}
            </div>
            <p className="mt-0.5">
              <span className="inline-flex rounded-md bg-[hsl(152,35%,95%)] px-1.5 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-[hsl(152,40%,38%)]">
                {service?b.name:typeLabel}
              </span>
            </p>
            <p className="mt-1.5 flex items-center gap-1 text-[11px] text-muted-foreground sm:text-xs">
              <MapPin className="h-3 w-3 shrink-0 text-[hsl(152,40%,42%)]" />
              <span className="truncate">{[distanceLabel, cityLine].filter(Boolean).join(" · ")}</span>
            </p>
            {service&&<p className="mt-2 font-bold text-green-800">{service.priceLabel}</p>}
            {(b.avgRating > 0 || b.ratingCount > 0) && (
              <p className="mt-1.5 inline-flex items-center gap-1 text-[11px] font-semibold text-[hsl(152,20%,22%)] sm:text-xs">
                <Star className="h-3.5 w-3.5 fill-amber-400 text-amber-400" />
                {b.avgRating.toFixed(1)}
                <span className="font-normal text-muted-foreground">({b.ratingCount})</span>
              </p>
            )}
          </div>
        </div>
      </Link>
      {onFavorite&&<button aria-pressed={favorite} type="button" aria-label={t(favorite?"services.unfavorite":"services.favorite")} className="absolute right-5 top-5 grid size-11 place-items-center rounded-full bg-white text-green-800 shadow" onClick={onFavorite}><Heart size={21} fill={favorite?"currentColor":"none"}/></button>}
    </article>
  );
}

export function ServicesCardSkeleton() {
  return (
    <div className="flex gap-3 rounded-2xl border border-[hsl(152,20%,90%)] bg-white p-3 shadow-sm animate-pulse">
      <div className="h-[88px] w-[88px] shrink-0 rounded-xl bg-[hsl(152,20%,92%)]" />
      <div className="flex-1 space-y-2 py-1">
        <div className="h-4 w-2/3 rounded bg-[hsl(152,20%,92%)]" />
        <div className="h-3 w-1/3 rounded bg-[hsl(152,20%,94%)]" />
        <div className="h-3 w-3/4 rounded bg-[hsl(152,20%,94%)]" />
        <div className="h-3 w-1/4 rounded bg-[hsl(152,20%,94%)]" />
      </div>
    </div>
  );
}

export default ServicesCard;
