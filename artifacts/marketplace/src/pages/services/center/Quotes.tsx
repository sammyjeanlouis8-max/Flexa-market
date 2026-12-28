import { useEffect, useState } from "react";
import { useParams } from "wouter";
import { useTranslation } from "react-i18next";
import { ServicesPageGate } from "@/components/services/ServicesPageGate";
import { ServicesEmpty, ServicesShell } from "@/components/services/ServicesShell";
import {
  fetchServicesCenterQuotes,
  formatServicesPrice,
  respondServicesQuote,
  type ServicesQuote,
} from "@/lib/servicesApi";
import { CenterNav } from "./CenterNav";

export default function ServicesCenterQuotes() {
  const { businessId } = useParams<{ businessId: string }>();
  return (
    <ServicesPageGate requireAuth>
      <ServicesShell title="Quotes">
        <Body id={Number(businessId)} />
      </ServicesShell>
    </ServicesPageGate>
  );
}

function Body({ id }: { id: number }) {
  const { t } = useTranslation();
  const [rows, setRows] = useState<ServicesQuote[]>([]);
  const [loading, setLoading] = useState(true);
  const [priceMap, setPriceMap] = useState<Record<number, string>>({});
  const [notesMap, setNotesMap] = useState<Record<number, string>>({});
  const [busyId, setBusyId] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);

  function load() {
    setLoading(true);
    fetchServicesCenterQuotes(id)
      .then(setRows)
      .catch(() => setRows([]))
      .finally(() => setLoading(false));
  }

  useEffect(() => {
    load();
  }, [id]);

  async function respond(quote: ServicesQuote) {
    const dollars = Number(priceMap[quote.id]);
    if (!Number.isFinite(dollars) || dollars < 0) {
      setError(t("services.quotePriceRequired", { defaultValue: "Enter a proposed price" }));
      return;
    }
    setBusyId(quote.id);
    setError(null);
    try {
      await respondServicesQuote(quote.id, {
        proposedPriceMinor: Math.round(dollars * 100),
        businessNotes: notesMap[quote.id]?.trim() || undefined,
      });
      setPriceMap((m) => ({ ...m, [quote.id]: "" }));
      setNotesMap((m) => ({ ...m, [quote.id]: "" }));
      load();
    } catch (e) {
      setError(e instanceof Error ? e.message : t("services.loadError"));
    } finally {
      setBusyId(null);
    }
  }

  return (
    <div>
      <CenterNav businessId={id} />
      {error ? <p className="mb-3 text-sm text-destructive">{error}</p> : null}
      {loading ? (
        <p className="text-sm text-muted-foreground">{t("services.loading")}</p>
      ) : rows.length === 0 ? (
        <ServicesEmpty
          title={t("services.emptyCenterQuotesTitle", { defaultValue: "No quote requests" })}
          body={t("services.emptyCenterQuotesBody", {
            defaultValue: "Customer quote requests will show up here.",
          })}
        />
      ) : (
        <div className="space-y-3">
          {rows.map((q) => (
            <div
              key={q.id}
              className="rounded-xl border border-[hsl(152,20%,88%)] bg-white p-3"
              data-testid={`center-quote-${q.id}`}
            >
              <div className="flex items-start justify-between gap-2">
                <div>
                  <p className="text-sm font-extrabold">
                    {q.title || t("services.quoteRequest", { defaultValue: "Quote request" })} #{q.id}
                  </p>
                  <p className="text-xs font-semibold uppercase text-[hsl(152,45%,38%)]">
                    {q.status.replace(/_/g, " ")}
                  </p>
                </div>
                {q.proposedPrice != null ? (
                  <p className="text-sm font-bold">
                    {formatServicesPrice(q.proposedPrice, q.currency)}
                  </p>
                ) : null}
              </div>
              {q.description ? <p className="mt-2 text-sm">{q.description}</p> : null}
              {q.customerNotes ? (
                <p className="mt-1 text-xs text-muted-foreground">{q.customerNotes}</p>
              ) : null}
              {q.status === "requested" ? (
                <div className="mt-3 space-y-2">
                  <input
                    type="number"
                    min="0"
                    step="0.01"
                    value={priceMap[q.id] || ""}
                    onChange={(e) => setPriceMap((m) => ({ ...m, [q.id]: e.target.value }))}
                    placeholder={t("services.proposedPrice", { defaultValue: "Proposed price" })}
                    className="w-full rounded-lg border border-[hsl(152,20%,88%)] px-2.5 py-2 text-sm"
                  />
                  <input
                    value={notesMap[q.id] || ""}
                    onChange={(e) => setNotesMap((m) => ({ ...m, [q.id]: e.target.value }))}
                    placeholder={t("services.businessNotes", { defaultValue: "Notes for customer" })}
                    className="w-full rounded-lg border border-[hsl(152,20%,88%)] px-2.5 py-2 text-sm"
                  />
                  <button
                    type="button"
                    disabled={busyId === q.id}
                    onClick={() => void respond(q)}
                    className="rounded-lg bg-[hsl(152,45%,38%)] px-3 py-2 text-xs font-bold text-white disabled:opacity-60"
                  >
                    {t("services.sendQuote", { defaultValue: "Send quote" })}
                  </button>
                </div>
              ) : null}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
