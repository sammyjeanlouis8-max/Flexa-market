import { useEffect, useState } from "react";
import { Link } from "wouter";
import { useTranslation } from "react-i18next";
import { FileText } from "lucide-react";
import { ServicesPageGate } from "@/components/services/ServicesPageGate";
import { ServicesEmpty, ServicesShell } from "@/components/services/ServicesShell";
import {
  acceptServicesQuote,
  convertServicesQuoteToBooking,
  fetchMyServicesQuotes,
  formatServicesPrice,
  rejectServicesQuote,
  type ServicesQuote,
} from "@/lib/servicesApi";

export default function ServicesMyQuotes() {
  return (
    <ServicesPageGate requireAuth>
      <ServicesShell
        title="My quotes"
        subtitle="Track quote requests and accept proposals."
      >
        <Body />
      </ServicesShell>
    </ServicesPageGate>
  );
}

function Body() {
  const { t } = useTranslation();
  const [rows, setRows] = useState<ServicesQuote[]>([]);
  const [loading, setLoading] = useState(true);
  const [busyId, setBusyId] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);

  function load() {
    setLoading(true);
    fetchMyServicesQuotes()
      .then(setRows)
      .catch((e) => {
        setRows([]);
        setError(e instanceof Error ? e.message : t("services.loadError"));
      })
      .finally(() => setLoading(false));
  }

  useEffect(() => {
    load();
  }, []);

  async function accept(id: number) {
    setBusyId(id);
    setError(null);
    try {
      await acceptServicesQuote(id);
      load();
    } catch (e) {
      setError(e instanceof Error ? e.message : t("services.loadError"));
    } finally {
      setBusyId(null);
    }
  }

  async function reject(id: number) {
    setBusyId(id);
    setError(null);
    try {
      await rejectServicesQuote(id, { reason: "declined_by_customer" });
      load();
    } catch (e) {
      setError(e instanceof Error ? e.message : t("services.loadError"));
    } finally {
      setBusyId(null);
    }
  }

  async function convert(id: number) {
    setBusyId(id);
    setError(null);
    try {
      const result = await convertServicesQuoteToBooking(id);
      window.location.assign(`/services/booking/${result.booking.id}?pay=1`);
    } catch (e) {
      setError(e instanceof Error ? e.message : t("services.loadError"));
      setBusyId(null);
    }
  }

  if (loading) {
    return <p className="text-sm text-muted-foreground">{t("services.loading")}</p>;
  }

  if (rows.length === 0) {
    return (
      <ServicesEmpty
        title={t("services.emptyQuotesTitle", { defaultValue: "No quotes yet" })}
        body={t("services.emptyQuotesBody", {
          defaultValue: "Request a quote from a pro when the job needs a custom price.",
        })}
      />
    );
  }

  return (
    <div className="space-y-3">
      {error ? <p className="text-sm text-destructive">{error}</p> : null}
      {rows.map((q) => (
        <article
          key={q.id}
          className="rounded-2xl border border-[hsl(152,20%,88%)] bg-white p-4"
          data-testid={`services-quote-${q.id}`}
        >
          <div className="flex items-start justify-between gap-3">
            <div className="min-w-0">
              <p className="inline-flex items-center gap-1.5 text-sm font-extrabold text-[hsl(152,30%,22%)]">
                <FileText className="h-4 w-4 text-[hsl(152,45%,38%)]" />
                {q.title || t("services.quoteRequest", { defaultValue: "Quote request" })} #{q.id}
              </p>
              <p className="mt-1 text-xs font-semibold uppercase tracking-wide text-[hsl(152,45%,38%)]">
                {q.status.replace(/_/g, " ")}
              </p>
            </div>
            {q.proposedPrice != null ? (
              <p className="shrink-0 text-sm font-extrabold text-[hsl(152,45%,28%)]">
                {formatServicesPrice(q.proposedPrice, q.currency)}
              </p>
            ) : null}
          </div>
          {q.description ? (
            <p className="mt-2 text-sm text-[hsl(152,15%,35%)]">{q.description}</p>
          ) : null}
          {q.businessNotes ? (
            <p className="mt-2 rounded-xl bg-[hsl(152,35%,96%)] px-3 py-2 text-xs text-[hsl(152,30%,28%)]">
              {q.businessNotes}
            </p>
          ) : null}
          <div className="mt-3 flex flex-wrap gap-2">
            {q.status === "quoted" ? (
              <>
                <button
                  type="button"
                  disabled={busyId === q.id}
                  onClick={() => void accept(q.id)}
                  className="rounded-xl bg-[hsl(152,45%,38%)] px-3 py-2 text-xs font-bold text-white disabled:opacity-60"
                >
                  {t("services.acceptQuote", { defaultValue: "Accept quote" })}
                </button>
                <button
                  type="button"
                  disabled={busyId === q.id}
                  onClick={() => void reject(q.id)}
                  className="rounded-xl border border-[hsl(152,20%,88%)] px-3 py-2 text-xs font-bold text-[hsl(0,55%,40%)] disabled:opacity-60"
                >
                  {t("services.rejectQuote", { defaultValue: "Decline" })}
                </button>
              </>
            ) : null}
            {q.status === "accepted" && !q.bookingId ? (
              <button
                type="button"
                disabled={busyId === q.id}
                onClick={() => void convert(q.id)}
                className="rounded-xl bg-[hsl(24,95%,48%)] px-3 py-2 text-xs font-bold text-white disabled:opacity-60"
              >
                {t("services.bookFromQuote", { defaultValue: "Book from quote" })}
              </button>
            ) : null}
            {q.bookingId ? (
              <Link
                href={`/services/booking/${q.bookingId}`}
                className="rounded-xl border border-[hsl(152,20%,88%)] px-3 py-2 text-xs font-bold text-[hsl(152,45%,35%)]"
              >
                {t("services.viewBooking", { defaultValue: "View booking" })}
              </Link>
            ) : null}
            <Link
              href={`/services/${q.businessId}`}
              className="rounded-xl border border-[hsl(152,20%,88%)] px-3 py-2 text-xs font-bold text-[hsl(152,20%,30%)]"
            >
              {t("services.viewBusiness", { defaultValue: "View pro" })}
            </Link>
          </div>
        </article>
      ))}
    </div>
  );
}
