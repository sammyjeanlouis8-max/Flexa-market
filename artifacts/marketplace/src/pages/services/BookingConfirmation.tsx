import { useEffect, useState } from "react";
import { Link, useParams } from "wouter";
import { useTranslation } from "react-i18next";
import { CheckCircle2 } from "lucide-react";
import { ServicesPageGate } from "@/components/services/ServicesPageGate";
import { ServicesEmpty, ServicesShell } from "@/components/services/ServicesShell";
import {
  fetchServicesBooking,
  formatServicesPrice,
  type ServicesBooking,
} from "@/lib/servicesApi";

export default function ServicesBookingConfirmation() {
  const { id } = useParams<{ id: string }>();
  return (
    <ServicesPageGate requireAuth>
      <ServicesShell>
        <Body id={Number(id)} />
      </ServicesShell>
    </ServicesPageGate>
  );
}

function Body({ id }: { id: number }) {
  const { t } = useTranslation();
  const [appt, setAppt] = useState<ServicesBooking | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(false);

  useEffect(() => {
    if (!Number.isFinite(id)) return;
    let cancelled = false;
    setLoading(true);
    fetchServicesBooking(id)
      .then((a) => {
        if (!cancelled) {
          setAppt(a);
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

  if (loading) return <p className="text-sm text-muted-foreground">{t("services.loading")}</p>;
  if (error || !appt) {
    return <ServicesEmpty title={t("services.loadError")} body={t("services.emptyBody")} />;
  }

  const confirmed = !["pending_confirmation", "pending_payment"].includes(appt.status);

  return (
    <div className="space-y-4 text-center">
      <CheckCircle2 className="mx-auto h-12 w-12 text-[hsl(152,45%,42%)]" />
      <h1 className="text-xl font-extrabold tracking-tight">
        {confirmed ? t("services.bookingConfirmed") : t("services.bookingPending")}
      </h1>
      <p className="text-sm text-muted-foreground">{t("services.bookingConfirmationBody")}</p>

      <div className="rounded-2xl border border-[hsl(152,20%,88%)] bg-white p-4 text-left text-sm space-y-2">
        <p><strong>{appt.serviceNameSnapshot}</strong></p>
        <p className="text-muted-foreground">{new Date(appt.startsAt).toLocaleString()}</p>
        <p className="font-extrabold text-[hsl(152,45%,35%)]">
          {formatServicesPrice(appt.total, appt.currency)}
        </p>
        <p className="text-xs uppercase tracking-wide text-muted-foreground">{appt.status}</p>
      </div>

      <div className="flex flex-wrap items-center justify-center gap-2">
        <Link
          href="/services/my-bookings"
          className="inline-flex rounded-xl bg-[hsl(152,45%,38%)] px-4 py-2.5 text-sm font-bold text-white"
        >
          {t("services.viewBookings")}
        </Link>
        <Link
          href={`/services/bookings/${appt.id}/pins`}
          className="inline-flex rounded-xl bg-[hsl(25,95%,48%)] px-4 py-2.5 text-sm font-bold text-white"
        >
          {t("services.safetyEnterPins", { defaultValue: "Enter PINs" })}
        </Link>
        <Link
          href="/services/safety"
          className="inline-flex rounded-xl border border-[hsl(152,20%,88%)] bg-white px-4 py-2.5 text-sm font-bold text-[hsl(152,40%,30%)]"
        >
          {t("services.safetyCenter", { defaultValue: "Safety Center" })}
        </Link>
      </div>
    </div>
  );
}
