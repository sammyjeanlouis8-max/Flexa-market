import { useEffect, useState } from "react";
import { Link } from "wouter";
import { useTranslation } from "react-i18next";
import { ServicesPageGate } from "@/components/services/ServicesPageGate";
import { ServicesEmpty, ServicesShell } from "@/components/services/ServicesShell";
import {
  cancelServicesBooking,
  fetchMyServicesBookings,
  formatServicesPrice,
  type ServicesBooking,
} from "@/lib/servicesApi";
import { cn } from "@/lib/utils";

export default function ServicesMyBookings() {
  return (
    <ServicesPageGate requireAuth>
      <ServicesShell
        title="My bookings"
      >
        <Body />
      </ServicesShell>
    </ServicesPageGate>
  );
}

function Body() {
  const { t } = useTranslation();
  const [rows, setRows] = useState<ServicesBooking[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(false);
  const [busy, setBusy] = useState<number | null>(null);

  function load() {
    setLoading(true);
    fetchMyServicesBookings()
      .then((list) => {
        setRows(list);
        setError(false);
      })
      .catch(() => {
        setRows([]);
        setError(true);
      })
      .finally(() => setLoading(false));
  }

  useEffect(() => {
    load();
  }, []);

  async function onCancel(id: number) {
    if (!window.confirm(t("services.cancelBooking"))) return;
    setBusy(id);
    try {
      await cancelServicesBooking(id);
      load();
    } catch {
      /* ignore */
    } finally {
      setBusy(null);
    }
  }

  if (loading) return <p className="text-sm text-muted-foreground">{t("services.loading")}</p>;
  if (error) return <ServicesEmpty title={t("services.loadError")} body="" />;
  if (rows.length === 0) {
    return (
      <ServicesEmpty
        title={t("services.emptyBookingsTitle")}
        body={t("services.emptyBookingsBody")}
        action={
          <Link href="/services/discover" className="text-sm font-semibold text-[hsl(152,45%,40%)]">
            {t("services.discoverTitle")}
          </Link>
        }
      />
    );
  }

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-sm text-muted-foreground">{t("services.myBookingsSubtitle")}</p>
        <div className="flex flex-wrap gap-3">
          <Link
            href="/services/my-quotes"
            className="text-xs font-bold text-[hsl(24,95%,42%)]"
          >
            {t("services.myQuotes", { defaultValue: "My quotes" })}
          </Link>
          <Link
            href="/services/safety"
            className="text-xs font-bold text-[hsl(152,45%,35%)]"
          >
            {t("services.safetyCenter", { defaultValue: "Safety Center" })}
          </Link>
        </div>
      </div>
      {rows.map((a) => {
        const cancellable = !["cancelled", "completed", "no_show", "disputed"].includes(a.status);
        const pinStatuses = ["confirmed", "on_the_way", "arrived", "in_progress"];
        return (
          <article
            key={a.id}
            className="rounded-2xl border border-[hsl(152,20%,88%)] bg-white p-4 shadow-sm"
          >
            <div className="flex items-start justify-between gap-2">
              <div>
                <h3 className="text-sm font-extrabold">{a.serviceNameSnapshot}</h3>
                <p className="mt-0.5 text-xs text-muted-foreground">
                  {new Date(a.startsAt).toLocaleString()}
                </p>
              </div>
              <span
                className={cn(
                  "rounded-full px-2 py-0.5 text-[10px] font-bold uppercase",
                  a.status === "confirmed" || a.status === "completed" || a.status === "in_progress"
                    ? "bg-[hsl(152,40%,94%)] text-[hsl(152,45%,35%)]"
                    : "bg-neutral-100 text-neutral-600",
                )}
              >
                {a.status.replace(/_/g, " ")}
              </span>
            </div>
            <p className="mt-2 text-sm font-bold text-[hsl(152,45%,35%)]">
              {formatServicesPrice(a.total, a.currency)}
            </p>
            <div className="mt-3 flex flex-wrap gap-2">
              <Link
                href={`/services/booking/${a.id}`}
                className="rounded-lg border border-[hsl(152,20%,88%)] px-2.5 py-1.5 text-xs font-semibold"
              >
                Details
              </Link>
              {pinStatuses.includes(a.status) && (
                <Link
                  href={`/services/bookings/${a.id}/pins`}
                  className="rounded-lg bg-[hsl(25,95%,48%)] px-2.5 py-1.5 text-xs font-semibold text-white"
                >
                  {t("services.safetyEnterPins", { defaultValue: "Enter PINs" })}
                </Link>
              )}
              {cancellable && (
                <button
                  type="button"
                  disabled={busy === a.id}
                  onClick={() => void onCancel(a.id)}
                  className="rounded-lg border border-[hsl(0,40%,80%)] px-2.5 py-1.5 text-xs font-semibold text-[hsl(0,50%,40%)]"
                >
                  {t("services.cancelBooking")}
                </button>
              )}
              {a.status === "completed" && (
                <Link
                  href={`/services/booking/${a.id}?review=1`}
                  className="rounded-lg bg-[hsl(152,40%,95%)] px-2.5 py-1.5 text-xs font-semibold text-[hsl(152,45%,35%)]"
                >
                  {t("services.leaveReview")}
                </Link>
              )}
            </div>
          </article>
        );
      })}
    </div>
  );
}
