import { useEffect, useState } from "react";
import { Link } from "wouter";
import { useTranslation } from "react-i18next";
import { AutopartsPageGate } from "@/components/autoparts/AutopartsPageGate";
import { AutopartsEmpty, AutopartsShell } from "@/components/autoparts/AutopartsShell";
import { fetchAutopartsRequests, type AutopartsPartRequest } from "@/lib/autopartsApi";

export default function AutopartsRequestsPage() {
  const { t } = useTranslation();
  const [rows, setRows] = useState<AutopartsPartRequest[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    fetchAutopartsRequests()
      .then((data) => {
        if (!cancelled) {
          setRows(data);
          setError(null);
        }
      })
      .catch((e: Error) => {
        if (!cancelled) {
          setRows([]);
          setError(e.message || "Error");
        }
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  return (
    <AutopartsPageGate requireAuth>
      <AutopartsShell
        title={t("autoparts.myRequests", { defaultValue: "Mes demandes" })}
        actions={
          <Link
            href="/autoparts/request"
            className="rounded-full bg-white px-3 py-1.5 text-[11px] font-bold text-[hsl(152,45%,28%)]"
          >
            + {t("autoparts.requestPart", { defaultValue: "Demande" })}
          </Link>
        }
      >
        {loading ? (
          <p className="text-sm text-muted-foreground">{t("common.loading", { defaultValue: "Loading…" })}</p>
        ) : error ? (
          <AutopartsEmpty title={t("autoparts.loadError", { defaultValue: "Could not load" })} body={error} />
        ) : rows.length === 0 ? (
          <AutopartsEmpty
            title={t("autoparts.emptyRequestsTitle", { defaultValue: "Aucune demande" })}
            body={t("autoparts.emptyRequestsBody", {
              defaultValue: "Créez une demande de pièce pour recevoir des offres.",
            })}
            action={
              <Link
                href="/autoparts/request"
                className="rounded-full bg-[hsl(152,45%,32%)] px-4 py-2 text-xs font-bold text-white"
              >
                {t("autoparts.requestPart", { defaultValue: "Demande de pièce" })}
              </Link>
            }
          />
        ) : (
          <div className="space-y-2">
            {rows.map((row) => (
              <article key={row.id} className="rounded-xl border border-[hsl(152,20%,88%)] bg-white p-3">
                <p className="text-sm font-bold">{row.title}</p>
                <p className="mt-1 text-xs text-muted-foreground">
                  {[row.vehicleMake, row.vehicleModel, row.vehicleYear].filter(Boolean).join(" ") || "—"}
                  {row.oemNumber ? ` · OEM ${row.oemNumber}` : ""}
                </p>
                <p className="mt-2 text-[11px] font-bold uppercase text-[hsl(152,45%,32%)]">
                  {row.status}
                  {row.offerCount != null ? ` · ${row.offerCount} offers` : ""}
                </p>
              </article>
            ))}
          </div>
        )}
      </AutopartsShell>
    </AutopartsPageGate>
  );
}
