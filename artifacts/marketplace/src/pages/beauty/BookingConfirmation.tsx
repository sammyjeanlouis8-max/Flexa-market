import { useEffect, useState } from "react";
import { Link, useParams, useSearch } from "wouter";
import { useTranslation } from "react-i18next";
import { CheckCircle2 } from "lucide-react";
import { BeautyPageGate } from "@/components/beauty/BeautyPageGate";
import { BeautyEmpty, BeautyShell } from "@/components/beauty/BeautyShell";
import { BeautyStripePay } from "@/components/beauty/BeautyStripePay";
import {
  fetchBeautyAppointment,
  formatBeautyPrice,
  payBeautyAppointment,
  type BeautyAppointment,
} from "@/lib/beautyApi";
import { fetchStripeConfig } from "@/lib/stripeBrowser";
import { useAuth } from "@/contexts/auth";

export default function BeautyBookingConfirmation() {
  const { id } = useParams<{ id: string }>();
  return (
    <BeautyPageGate requireAuth>
      <BeautyShell>
        <Body id={Number(id)} />
      </BeautyShell>
    </BeautyPageGate>
  );
}

function Body({ id }: { id: number }) {
  const { t } = useTranslation();
  const { user } = useAuth();
  const search = useSearch();
  const qs = new URLSearchParams(search.startsWith("?") ? search.slice(1) : search);
  const wantsPay = qs.get("pay") === "1" || qs.get("paid") === "1";

  const [appt, setAppt] = useState<BeautyAppointment | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(false);
  const [payError, setPayError] = useState<string | null>(null);
  const [clientSecret, setClientSecret] = useState<string | null>(null);
  const [publishableKey, setPublishableKey] = useState<string | null>(null);
  const [paying, setPaying] = useState(false);

  useEffect(() => {
    if (!Number.isFinite(id)) return;
    let cancelled = false;
    setLoading(true);
    fetchBeautyAppointment(id)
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

  async function startRetryPay() {
    if (!appt) return;
    setPaying(true);
    setPayError(null);
    try {
      const paid = await payBeautyAppointment(appt.id, { mode: "full" });
      const secret = (paid.payment as { clientSecret?: string | null } | undefined)?.clientSecret ?? null;
      if (!secret) {
        setPayError(t("beauty.paymentUnavailable", { defaultValue: "Payment unavailable right now." }));
        return;
      }
      const token = localStorage.getItem("flexamarket_token") ?? localStorage.getItem("token");
      const cfg = await fetchStripeConfig({
        country: (user as { country?: string } | null)?.country,
        token,
      });
      setPublishableKey(cfg.publishableKey);
      setClientSecret(secret);
    } catch (e) {
      setPayError(e instanceof Error ? e.message : t("beauty.loadError"));
    } finally {
      setPaying(false);
    }
  }

  useEffect(() => {
    if (!appt || !wantsPay) return;
    if (["paid", "deposit_paid", "pay_at_location"].includes(String(appt.paymentStatus))) return;
    if (clientSecret) return;
    void startRetryPay();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [appt?.id, wantsPay]);

  if (loading) return <p className="text-sm text-muted-foreground">{t("beauty.loading")}</p>;
  if (error || !appt) {
    return <BeautyEmpty title={t("beauty.loadError")} body={t("beauty.emptyBody")} />;
  }

  const paid = ["paid", "deposit_paid"].includes(String(appt.paymentStatus));
  const confirmed = !["pending_confirmation", "pending_payment"].includes(appt.status) || paid;

  return (
    <div className="space-y-4 text-center">
      <CheckCircle2 className="mx-auto h-12 w-12 text-[hsl(350,45%,42%)]" />
      <h1 className="text-xl font-extrabold tracking-tight">
        {paid || confirmed ? t("beauty.bookingConfirmed") : t("beauty.bookingPending")}
      </h1>
      <p className="text-sm text-muted-foreground">{t("beauty.bookingConfirmationBody")}</p>

      <div className="rounded-2xl border border-[hsl(350,20%,88%)] bg-white p-4 text-left text-sm space-y-2">
        <p><strong>{appt.serviceNameSnapshot}</strong></p>
        <p className="text-muted-foreground">{new Date(appt.startsAt).toLocaleString()}</p>
        <p className="font-extrabold text-[hsl(350,45%,35%)]">
          {formatBeautyPrice(appt.total, appt.currency)}
        </p>
        <p className="text-xs uppercase tracking-wide text-muted-foreground">
          {appt.status} · {appt.paymentStatus}
        </p>
      </div>

      {payError && <p className="text-sm text-destructive">{payError}</p>}

      {clientSecret && publishableKey && !paid ? (
        <div className="text-left">
          <BeautyStripePay
            clientSecret={clientSecret}
            publishableKey={publishableKey}
            onPaid={() => {
              setClientSecret(null);
              window.location.assign(`/beauty/booking/${appt.id}?paid=1`);
            }}
          />
        </div>
      ) : null}

      {!paid && appt.paymentStatus !== "pay_at_location" ? (
        <button
          type="button"
          disabled={paying}
          onClick={() => void startRetryPay()}
          className="inline-flex rounded-xl border border-[hsl(350,20%,88%)] px-4 py-2.5 text-sm font-bold"
        >
          {paying
            ? t("common.loading", { defaultValue: "Loading…" })
            : t("beauty.retryPayment", { defaultValue: "Retry payment" })}
        </button>
      ) : null}

      <Link
        href="/beauty/my-appointments"
        className="inline-flex rounded-xl bg-[hsl(350,45%,38%)] px-4 py-2.5 text-sm font-bold text-white"
      >
        {t("beauty.viewAppointments")}
      </Link>
    </div>
  );
}
