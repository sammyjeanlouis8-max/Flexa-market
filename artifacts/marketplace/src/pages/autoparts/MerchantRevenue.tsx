import { useEffect, useState } from "react";
import { useRoute } from "wouter";
import { useTranslation } from "react-i18next";
import { AutopartsPageGate } from "@/components/autoparts/AutopartsPageGate";
import { AutopartsEmpty, AutopartsShell } from "@/components/autoparts/AutopartsShell";
import { fetchAutopartsCenterRevenue, formatAutopartsPrice } from "@/lib/autopartsApi";

export default function AutopartsMerchantRevenuePage() {
  const [, params] = useRoute("/autoparts/merchant/:storeId/revenue");
  const storeId = Number(params?.storeId);
  return (
    <AutopartsPageGate requireAuth>
      <AutopartsShell title="Revenue">
        <Body id={storeId} />
      </AutopartsShell>
    </AutopartsPageGate>
  );
}

function Body({ id }: { id: number }) {
  const { t } = useTranslation();
  const [report, setData] = useState<Awaited<ReturnType<typeof fetchAutopartsCenterRevenue>> | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(false);

  useEffect(() => {
    if (!Number.isFinite(id)) {
      setError(true);
      setLoading(false);
      return;
    }
    setLoading(true);
    let cancelled = false;
    fetchAutopartsCenterRevenue(id)
      .then((d) => {
        if (!cancelled) {
          setData(d);
          setError(false);
        }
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

  if (loading) {
    return <p className="text-sm text-muted-foreground">{t("common.loading", { defaultValue: "Loading…" })}</p>;
  }
  if (error || !report) {
    return <AutopartsEmpty title={t("autoparts.loadError", { defaultValue: "Could not load" })} body="" />;
  }

  return (
    <div className="space-y-4">
      {(report.byCurrency ?? [report]).map((data) => (
      <section key={data.currency} className="space-y-2">
      <div className="rounded-2xl border border-[hsl(152,20%,88%)] bg-white p-4">
        <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
          {t("autoparts.collectedRevenue", { defaultValue: "Collected revenue" })} · {data.currency}
        </p>
        <p className="mt-1 text-2xl font-black text-[hsl(152,45%,32%)]">
          {formatAutopartsPrice(data.breakdown?.collected ?? data.total, data.currency)}
        </p>
      </div>
      <div className="space-y-1">
        {data.series.map((row) => (
          <div key={row.day} className="flex justify-between rounded-lg border border-[hsl(152,20%,92%)] bg-white px-3 py-2 text-sm">
            <span>{row.day}</span>
            <span className="font-bold">
              {formatAutopartsPrice(row.total, data.currency)} · {row.count}
            </span>
          </div>
        ))}
      </div>
      </section>
      ))}
    </div>
  );
}
