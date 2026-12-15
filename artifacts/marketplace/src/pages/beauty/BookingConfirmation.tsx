import { useCallback, useEffect, useMemo, useState } from "react";
import { Link, useParams, useSearch } from "wouter";
import { useTranslation } from "react-i18next";
import { CheckCircle2, RefreshCw, Star } from "lucide-react";
import { BeautyPageGate } from "@/components/beauty/BeautyPageGate";
import { BeautyEmpty, BeautyShell } from "@/components/beauty/BeautyShell";
import { BeautyStripePay } from "@/components/beauty/BeautyStripePay";
import {
  fetchBeautyAppointment,
  formatBeautyPrice,
  payBeautyAppointment,
  submitBeautyReview,
  verifyBeautyAppointmentPayment,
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
  const qs = useMemo(
    () => new URLSearchParams(search.startsWith("?") ? search.slice(1) : search),
    [search],
  );
  // Only pay=1 opens payment UI — never treat paid=1 as proof of payment.
  const wantsPay = qs.get("pay") === "1";
  const wantsReview = qs.get("review") === "1";

  const [appt, setAppt] = useState<BeautyAppointment | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(false);
  const [payError, setPayError] = useState<string | null>(null);
  const [clientSecret, setClientSecret] = useState<string | null>(null);
  const [publishableKey, setPublishableKey] = useState<string | null>(null);
  const [paying, setPaying] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [rating, setRating] = useState(5);
  const [comment, setComment] = useState("");
  const [reviewBusy, setReviewBusy] = useState(false);
  const [reviewDone, setReviewDone] = useState(false);
  const [reviewError, setReviewError] = useState<string | null>(null);

  const loadAppointment = useCallback(async () => {
    if (!Number.isFinite(id)) return;
    const a = await fetchBeautyAppointment(id);
    setAppt(a);
    setError(false);
    return a;
  }, [id]);

  useEffect(() => {
    if (!Number.isFinite(id)) return;
    let cancelled = false;
    setLoading(true);
    loadAppointment()
      .catch(() => {
        if (!cancelled) setError(true);
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [id, loadAppointment]);

  async function refreshStatus() {
    setRefreshing(true);
    setPayError(null);
    try {
      const verified = await verifyBeautyAppointmentPayment(id);
      if (verified.appointment) {
        setAppt(verified.appointment);
      } else {
        await loadAppointment();
      }
    } catch (e) {
      try {
        await loadAppointment();
      } catch {
        setPayError(e instanceof Error ? e.message : t("beauty.loadError"));
      }
    } finally {
      setRefreshing(false);
    }
  }

  async function startRetryPay() {
    if (!appt) return;
    setPaying(true);
    setPayError(null);
    try {
      const paid = await payBeautyAppointment(appt.id, { mode: appt.paymentMode === "deposit" ? "deposit" : "full" });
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
  const total = Number(appt.total) || 0;
  const totalMinor = Number(appt.totalMinor) || 0;
  const depositMinor = Number(appt.depositMinorSnapshot) || 0;
  const depositMajor = totalMinor > 0 ? (depositMinor / totalMinor) * total : 0;
  const remaining =
    String(appt.paymentStatus) === "paid"
      ? 0
      : String(appt.paymentStatus) === "deposit_paid"
        ? Math.max(0, total - depositMajor)
        : total;
  const locationLabel =
    appt.serviceLocation === "at_customer"
      ? (appt.customerAddress || t("beauty.homeService", { defaultValue: "At customer" }))
      : t("beauty.atBusiness", { defaultValue: "At business" });

  return (
    <div className="space-y-4 text-center">
      <CheckCircle2 className="mx-auto h-12 w-12 text-[hsl(350,45%,42%)]" />
      <h1 className="text-xl font-extrabold tracking-tight">
        {paid || confirmed ? t("beauty.bookingConfirmed") : t("beauty.bookingPending")}
      </h1>
      <p className="text-sm text-muted-foreground">{t("beauty.bookingConfirmationBody")}</p>

      <div className="rounded-2xl border border-[hsl(350,20%,88%)] bg-white p-4 text-left text-sm space-y-2">
        <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
          {t("beauty.appointmentId", { defaultValue: "Appointment" })} #{appt.id}
        </p>
        <p><strong>{appt.serviceNameSnapshot}</strong></p>
        <p className="text-muted-foreground">{new Date(appt.startsAt).toLocaleString()}</p>
        <p className="text-muted-foreground">
          {t("beauty.durationMin", { min: appt.durationMinutesSnapshot })}
        </p>
        <p className="text-muted-foreground">{locationLabel}</p>
        <p className="font-extrabold text-[hsl(350,45%,35%)]">
          {formatBeautyPrice(appt.total, appt.currency)}
        </p>
        <p className="text-xs uppercase tracking-wide text-muted-foreground">
          {t("beauty.paymentStatus", { defaultValue: "Payment" })}: {appt.paymentStatus}
        </p>
        <p className="text-xs uppercase tracking-wide text-muted-foreground">
          {t("beauty.status", { defaultValue: "Status" })}: {appt.status}
        </p>
        <p className="text-sm">
          {t("beauty.remainingBalance", { defaultValue: "Remaining balance" })}:{" "}
          <strong>{formatBeautyPrice(remaining, appt.currency)}</strong>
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
              void refreshStatus();
            }}
          />
        </div>
      ) : null}

      {wantsReview || reviewDone ? (
        <div
          className="rounded-2xl border border-[hsl(350,20%,88%)] bg-white p-4 text-left space-y-3"
          data-testid="beauty-review-form"
        >
          <h2 className="flex items-center gap-2 text-base font-extrabold">
            <Star className="h-4 w-4 text-amber-500" />
            {t("beauty.leaveReview", { defaultValue: "Leave a review" })}
          </h2>
          {reviewDone ? (
            <p className="text-sm font-semibold text-emerald-700">
              {t("beauty.reviewThanks", { defaultValue: "Thanks for your review!" })}
            </p>
          ) : (
            <>
              <div className="flex gap-1">
                {[1, 2, 3, 4, 5].map((n) => (
                  <button
                    key={n}
                    type="button"
                    className={`h-9 w-9 rounded-full text-sm font-bold ${
                      n <= rating ? "bg-amber-400 text-white" : "bg-muted text-muted-foreground"
                    }`}
                    onClick={() => setRating(n)}
                  >
                    {n}
                  </button>
                ))}
              </div>
              <textarea
                value={comment}
                onChange={(e) => setComment(e.target.value)}
                rows={3}
                className="w-full rounded-xl border border-[hsl(350,20%,88%)] px-3 py-2 text-sm"
                placeholder={t("beauty.reviewPlaceholder", { defaultValue: "How was your visit?" })}
              />
              {reviewError ? <p className="text-sm text-destructive">{reviewError}</p> : null}
              <button
                type="button"
                disabled={reviewBusy}
                className="w-full rounded-2xl bg-[hsl(350,45%,38%)] py-2.5 text-sm font-extrabold text-white disabled:opacity-60"
                onClick={() => {
                  setReviewBusy(true);
                  setReviewError(null);
                  void submitBeautyReview(id, {
                    overallRating: rating,
                    comment: comment.trim() || undefined,
                  })
                    .then(() => setReviewDone(true))
                    .catch((e: any) => setReviewError(e?.message || "Could not submit review"))
                    .finally(() => setReviewBusy(false));
                }}
              >
                {t("beauty.submitReview", { defaultValue: "Submit review" })}
              </button>
            </>
          )}
        </div>
      ) : null}

      <div className="flex flex-wrap items-center justify-center gap-2">
        <button
          type="button"
          disabled={refreshing}
          onClick={() => void refreshStatus()}
          className="inline-flex items-center gap-1.5 rounded-xl border border-[hsl(350,20%,88%)] px-4 py-2.5 text-sm font-bold"
        >
          <RefreshCw className={`h-3.5 w-3.5 ${refreshing ? "animate-spin" : ""}`} />
          {t("beauty.refreshStatus", { defaultValue: "Refresh status" })}
        </button>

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

        {!wantsReview && appt.status === "completed" ? (
          <Link
            href={`/beauty/booking/${appt.id}?review=1`}
            className="inline-flex rounded-xl border border-amber-300 bg-amber-50 px-4 py-2.5 text-sm font-bold text-amber-900"
          >
            {t("beauty.leaveReview", { defaultValue: "Leave a review" })}
          </Link>
        ) : null}
      </div>

      <Link
        href="/beauty/my-appointments"
        className="inline-flex rounded-xl bg-[hsl(350,45%,38%)] px-4 py-2.5 text-sm font-bold text-white"
      >
        {t("beauty.viewAppointments")}
      </Link>
    </div>
  );
}
