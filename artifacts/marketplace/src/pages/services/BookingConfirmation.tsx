import { useEffect, useMemo, useState } from "react";
import { Link, useParams, useSearch } from "wouter";
import { useTranslation } from "react-i18next";
import { CheckCircle2, Star } from "lucide-react";
import { ServicesPageGate } from "@/components/services/ServicesPageGate";
import { ServicesEmpty, ServicesShell } from "@/components/services/ServicesShell";
import { ServicesStripePay } from "@/components/services/ServicesStripePay";
import {
  fetchServicesBooking,
  formatServicesPrice,
  payServicesBooking,
  submitServicesReview,
  type ServicesBooking,
} from "@/lib/servicesApi";
import { fetchStripeConfig } from "@/lib/stripeBrowser";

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
  const search = useSearch();
  const qs = useMemo(
    () => new URLSearchParams(search.startsWith("?") ? search.slice(1) : search),
    [search],
  );
  const wantsPay = qs.get("pay") === "1";
  const wantsReview = qs.get("review") === "1";

  const [appt, setAppt] = useState<ServicesBooking | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(false);
  const [clientSecret, setClientSecret] = useState<string | null>(null);
  const [publishableKey, setPublishableKey] = useState<string | null>(null);
  const [payBusy, setPayBusy] = useState(false);
  const [payError, setPayError] = useState<string | null>(null);
  const [rating, setRating] = useState(5);
  const [comment, setComment] = useState("");
  const [reviewBusy, setReviewBusy] = useState(false);
  const [reviewDone, setReviewDone] = useState(false);
  const [reviewError, setReviewError] = useState<string | null>(null);

  const reload = async () => {
    const a = await fetchServicesBooking(id);
    setAppt(a);
  };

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

  useEffect(() => {
    if (!wantsPay || !appt || !Number.isFinite(id)) return;
    if (!["pending_payment", "pending_confirmation"].includes(appt.status) && appt.paymentStatus === "paid") {
      return;
    }
    let cancelled = false;
    setPayBusy(true);
    setPayError(null);
    void (async () => {
      try {
        const paid = await payServicesBooking(id, { mode: "full" });
        const secret = paid.payment?.clientSecret ?? null;
        if (!secret) throw new Error("Payment unavailable");
        const token = localStorage.getItem("flexamarket_token") ?? localStorage.getItem("token");
        const cfg = await fetchStripeConfig({ token });
        if (cancelled) return;
        setPublishableKey(cfg.publishableKey);
        setClientSecret(secret);
      } catch (e: any) {
        if (!cancelled) setPayError(e?.message || "Payment unavailable");
      } finally {
        if (!cancelled) setPayBusy(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [wantsPay, appt?.id, appt?.status, appt?.paymentStatus, id]);

  if (loading) return <p className="text-sm text-muted-foreground">{t("services.loading")}</p>;
  if (error || !appt) {
    return <ServicesEmpty title={t("services.loadError")} body={t("services.emptyBody")} />;
  }

  const confirmed = !["pending_confirmation", "pending_payment"].includes(appt.status);

  return (
    <div className="space-y-4 text-center" data-testid="services-booking-confirmation">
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

      {wantsPay || clientSecret ? (
        <div className="text-left space-y-3">
          <h2 className="text-base font-extrabold">
            {t("services.completePayment", { defaultValue: "Complete payment" })}
          </h2>
          {payBusy ? <p className="text-sm text-muted-foreground">{t("services.loading")}</p> : null}
          {payError ? <p className="text-sm text-destructive">{payError}</p> : null}
          {clientSecret && publishableKey ? (
            <ServicesStripePay
              clientSecret={clientSecret}
              publishableKey={publishableKey}
              returnPath={`/services/booking/${id}?paid=1`}
              onPaid={() => {
                setClientSecret(null);
                void reload();
              }}
              onCancel={() => setClientSecret(null)}
            />
          ) : null}
        </div>
      ) : null}

      {wantsReview || reviewDone ? (
        <div className="rounded-2xl border border-[hsl(152,20%,88%)] bg-white p-4 text-left space-y-3" data-testid="services-review-form">
          <h2 className="flex items-center gap-2 text-base font-extrabold">
            <Star className="h-4 w-4 text-amber-500" />
            {t("services.leaveReview", { defaultValue: "Leave a review" })}
          </h2>
          {reviewDone ? (
            <p className="text-sm text-emerald-700 font-semibold">
              {t("services.reviewThanks", { defaultValue: "Thanks for your review!" })}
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
                className="w-full rounded-xl border border-[hsl(152,20%,88%)] px-3 py-2 text-sm"
                placeholder={t("services.reviewPlaceholder", { defaultValue: "How was the service?" })}
              />
              {reviewError ? <p className="text-sm text-destructive">{reviewError}</p> : null}
              <button
                type="button"
                disabled={reviewBusy}
                className="w-full rounded-2xl bg-[hsl(152,45%,28%)] py-2.5 text-sm font-extrabold text-white disabled:opacity-60"
                onClick={() => {
                  setReviewBusy(true);
                  setReviewError(null);
                  void submitServicesReview(id, {
                    overallRating: rating,
                    comment: comment.trim() || undefined,
                  })
                    .then(() => setReviewDone(true))
                    .catch((e: any) => setReviewError(e?.message || "Could not submit review"))
                    .finally(() => setReviewBusy(false));
                }}
              >
                {t("services.submitReview", { defaultValue: "Submit review" })}
              </button>
            </>
          )}
        </div>
      ) : null}

      <div className="flex flex-wrap items-center justify-center gap-2">
        {!wantsPay && ["pending_payment", "pending_confirmation"].includes(appt.status) ? (
          <Link
            href={`/services/booking/${appt.id}?pay=1`}
            className="inline-flex rounded-xl bg-[hsl(152,45%,38%)] px-4 py-2.5 text-sm font-bold text-white"
          >
            {t("services.payNow", { defaultValue: "Pay now" })}
          </Link>
        ) : null}
        {!wantsReview && confirmed ? (
          <Link
            href={`/services/booking/${appt.id}?review=1`}
            className="inline-flex rounded-xl border border-amber-300 bg-amber-50 px-4 py-2.5 text-sm font-bold text-amber-900"
          >
            {t("services.leaveReview", { defaultValue: "Leave a review" })}
          </Link>
        ) : null}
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
