import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { useAdminCountry } from "@/contexts/admin-country";
import {
  fetchModuleReviewCounters,
  type ModulePublicationKey,
  type ModuleReviewCounters,
} from "@/lib/modulePublicationReviewApi";

type Props = {
  module: ModulePublicationKey;
  country?: string;
};

/**
 * Four-card summary for the 5-minute module publication review queue.
 */
export default function ModulePublicationReviewCounters({ module, country }: Props) {
  const { t } = useTranslation();
  const { effectiveCountry } = useAdminCountry();
  const scope = effectiveCountry || country;
  const [counters, setCounters] = useState<ModuleReviewCounters | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    setError(null);
    setCounters(null);
    void fetchModuleReviewCounters({ module, country: scope })
      .then((rows) => {
        if (!cancelled) setCounters(rows.find((r) => r.module === module) ?? rows[0] ?? null);
      })
      .catch((e: Error) => {
        if (!cancelled) {
          setCounters(null);
          setError(e.message);
        }
      });
    return () => {
      cancelled = true;
    };
  }, [module, scope]);

  if (error) {
    return (
      <p className="mt-3 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-900">
        Publication review stats unavailable ({error})
      </p>
    );
  }

  if (!counters) {
    return (
      <div className="mt-3 grid grid-cols-2 gap-2 sm:grid-cols-4">
        {Array.from({ length: 4 }).map((_, i) => (
          <div key={i} className="h-16 animate-pulse rounded-xl bg-muted/60" />
        ))}
      </div>
    );
  }

  const cards = [
    {
      label: t("moduleReview.totalSubmitted", { defaultValue: "Total submitted" }),
      value: counters.totalSubmitted,
      tone: "text-foreground",
    },
    {
      label: t("moduleReview.underReview", { defaultValue: "Under review" }),
      value: counters.underReview,
      tone: "text-[hsl(28,90%,40%)]",
    },
    {
      label: t("moduleReview.approved", { defaultValue: "Approved" }),
      value: counters.approved,
      tone: "text-[hsl(152,55%,28%)]",
    },
    {
      label: t("moduleReview.rejected", { defaultValue: "Rejected" }),
      value: counters.rejected,
      tone: "text-[hsl(0,55%,42%)]",
    },
  ];

  return (
    <div className="mt-3 grid grid-cols-2 gap-2 sm:grid-cols-4" data-testid={`module-review-counters-${module}`}>
      {cards.map((card) => (
        <div key={card.label} className="rounded-xl border border-border bg-card px-3 py-2.5">
          <p className="text-[10px] font-semibold uppercase tracking-wide text-muted-foreground">{card.label}</p>
          <p className={`mt-0.5 text-xl font-black tabular-nums ${card.tone}`}>{card.value}</p>
        </div>
      ))}
    </div>
  );
}