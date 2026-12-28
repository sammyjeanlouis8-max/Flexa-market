import { useEffect, useMemo, useState } from "react";
import { Link, useParams, useSearch } from "wouter";
import { useTranslation } from "react-i18next";
import { useAuth } from "@/contexts/auth";
import { ServicesPageGate } from "@/components/services/ServicesPageGate";
import { ServicesEmpty, ServicesShell } from "@/components/services/ServicesShell";
import {
  createServicesBooking,
  fetchServicesAvailability,
  fetchServicesBusiness,
  formatServicesPrice,
  payServicesBooking,
  type ServicesBusiness,
  type ServicesProfessional,
  type ServicesOffering,
  type ServicesSlot,
} from "@/lib/servicesApi";
import {
  fetchServicesSafetyEligibility,
  type ServicesSafetyEligibility,
} from "@/lib/servicesSafetyApi";
import { ServicesStripePay } from "@/components/services/ServicesStripePay";
import { fetchStripeConfig } from "@/lib/stripeBrowser";
import { cn } from "@/lib/utils";

const STEPS = [
  "service",
  "professional",
  "location",
  "date",
  "time",
  "info",
  "review",
  "pay",
] as const;

type Step = (typeof STEPS)[number];

export default function ServicesBook() {
  const { id } = useParams<{ id: string }>();
  return (
    <ServicesPageGate requireAuth>
      <ServicesShell title="Book">
        <BookBody businessId={Number(id)} />
      </ServicesShell>
    </ServicesPageGate>
  );
}

function BookBody({ businessId }: { businessId: number }) {
  const { t } = useTranslation();
  const { user } = useAuth();
  const search = useSearch();
  const qs = useMemo(
    () => new URLSearchParams(search.startsWith("?") ? search.slice(1) : search),
    [search],
  );

  const [biz, setBiz] = useState<ServicesBusiness | null>(null);
  const [loading, setLoading] = useState(true);
  const [step, setStep] = useState<Step>("service");
  const [serviceId, setServiceId] = useState<number | null>(
    qs.get("serviceId") ? Number(qs.get("serviceId")) : null,
  );
  const [professionalId, setProfessionalId] = useState<number | null>(
    qs.get("professionalId") ? Number(qs.get("professionalId")) : null,
  );
  const [serviceLocation, setServiceLocation] = useState<"at_business" | "at_customer" | "remote">("at_business");
  const [date, setDate] = useState("");
  const [slot, setSlot] = useState<ServicesSlot | null>(null);
  const [slots, setSlots] = useState<ServicesSlot[]>([]);
  const [slotsLoading, setSlotsLoading] = useState(false);
  const [customerName, setCustomerName] = useState((user as { name?: string } | null)?.name || "");
  const [customerPhone, setCustomerPhone] = useState((user as { phone?: string } | null)?.phone || "");
  const [customerNotes, setCustomerNotes] = useState("");
  const [customerAddress, setCustomerAddress] = useState("");
  const [paymentMode, setPaymentMode] = useState<"full" | "deposit" | "pay_at_location">("pay_at_location");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [doneId, setDoneId] = useState<number | null>(null);
  const [clientSecret, setClientSecret] = useState<string | null>(null);
  const [publishableKey, setPublishableKey] = useState<string | null>(null);
  const [paymentConfirmed, setPaymentConfirmed] = useState(false);
  const [eligibility, setEligibility] = useState<ServicesSafetyEligibility | null>(null);

  useEffect(() => {
    if (!Number.isFinite(businessId)) return;
    let cancelled = false;
    setLoading(true);
    fetchServicesBusiness(businessId)
      .then((b) => {
        if (cancelled) return;
        setBiz(b);
        if (serviceId == null && (b.services?.length ?? 0) === 1) {
          setServiceId(b.services![0].id);
        }
      })
      .catch(() => {
        if (!cancelled) setBiz(null);
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [businessId, serviceId]);

  useEffect(() => {
    let cancelled = false;
    fetchServicesSafetyEligibility()
      .then((e) => {
        if (!cancelled) setEligibility(e);
      })
      .catch(() => {
        if (!cancelled) setEligibility(null);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  const services: ServicesOffering[] = biz?.services ?? [];
  const professionals: ServicesProfessional[] = biz?.professionals ?? [];
  const selectedService = services.find((s) => s.id === serviceId) || null;
  const selectedPro = professionals.find((p) => p.id === professionalId) || null;

  useEffect(() => {
    if (!selectedService) return;
    if (selectedService.serviceLocation === "remote") {
      setServiceLocation("remote");
    } else if (
      selectedService.serviceLocation === "at_customer"
      || selectedService.serviceLocation === "at_business"
    ) {
      setServiceLocation(selectedService.serviceLocation);
    }
  }, [selectedService?.id, selectedService?.serviceLocation]);

  useEffect(() => {
    if (!selectedService || !date || !biz) return;
    let cancelled = false;
    setSlotsLoading(true);
    setSlot(null);
    fetchServicesAvailability({
      businessId: biz.id,
      serviceId: selectedService.id,
      date,
      professionalId,
      serviceLocation,
    })
      .then((res) => {
        if (!cancelled) setSlots(res.slots ?? []);
      })
      .catch(() => {
        if (!cancelled) setSlots([]);
      })
      .finally(() => {
        if (!cancelled) setSlotsLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [biz, selectedService, date, professionalId, serviceLocation]);

  function next() {
    const idx = STEPS.indexOf(step);
    if (idx < STEPS.length - 1) setStep(STEPS[idx + 1]);
  }
  function back() {
    const idx = STEPS.indexOf(step);
    if (idx > 0) setStep(STEPS[idx - 1]);
  }

  async function submitBooking() {
    if (!biz || !selectedService || !slot) return;
    setSubmitting(true);
    setError(null);
    try {
      const result = await createServicesBooking({
        businessId: biz.id,
        serviceId: selectedService.id,
        professionalId,
        serviceLocation,
        startsAt: slot.startsAt,
        customerName: customerName.trim() || null,
        customerPhone: customerPhone.trim() || null,
        customerNotes,
        customerAddress: serviceLocation === "at_customer" ? customerAddress : null,
        paymentMode,
      });
      setDoneId(result.booking.id);

      if (paymentMode === "pay_at_location") {
        window.location.assign(`/services/booking/${result.booking.id}`);
        return;
      }

      let secret =
        (result.payment as { clientSecret?: string | null } | null | undefined)?.clientSecret ?? null;
      if (!secret) {
        const paid = await payServicesBooking(result.booking.id, { mode: paymentMode });
        secret = paid.payment?.clientSecret ?? null;
      }
      if (!secret) {
        setError(
          t("services.paymentUnavailable", {
            defaultValue: "Booking held. Complete payment to confirm.",
          }),
        );
        return;
      }

      const token = localStorage.getItem("flexamarket_token") ?? localStorage.getItem("token");
      const cfg = await fetchStripeConfig({ country: (biz as any).country, token });
      setPublishableKey(cfg.publishableKey);
      setClientSecret(secret);
    } catch (e) {
      setError(e instanceof Error ? e.message : t("services.loadError"));
    } finally {
      setSubmitting(false);
    }
  }

  if (loading) return <p className="text-sm text-muted-foreground">{t("services.loading")}</p>;
  if (!biz) return <ServicesEmpty title={t("services.loadError")} body={t("services.emptyBody")} />;
  if (doneId && clientSecret && publishableKey && !paymentConfirmed) {
    return (
      <div className="space-y-4" data-testid="services-book-stripe">
        <h2 className="text-lg font-extrabold tracking-tight">
          {t("services.completePayment", { defaultValue: "Complete payment" })}
        </h2>
        <p className="text-sm text-muted-foreground">
          {t("services.paymentBeforeConfirm", {
            defaultValue: "Your booking is reserved briefly. Confirm payment to finish.",
          })}
        </p>
        {error ? <p className="text-sm text-destructive">{error}</p> : null}
        <ServicesStripePay
          clientSecret={clientSecret}
          publishableKey={publishableKey}
          returnPath={`/services/booking/${doneId}?paid=1`}
          onPaid={() => {
            setPaymentConfirmed(true);
            setClientSecret(null);
            window.location.assign(`/services/booking/${doneId}`);
          }}
          onCancel={() => {
            window.location.assign(`/services/booking/${doneId}?pay=1`);
          }}
        />
      </div>
    );
  }
  if (doneId) {
    return (
      <ServicesEmpty
        title={
          paymentConfirmed
            ? t("services.bookingConfirmed")
            : t("services.bookingPending", { defaultValue: t("services.bookingConfirmed") })
        }
        body={t("services.bookingConfirmationBody")}
        action={
          <Link href={`/services/booking/${doneId}`} className="text-sm font-semibold text-[hsl(152,45%,40%)]">
            {t("services.viewBookings")}
          </Link>
        }
      />
    );
  }

  const stepKeys: Record<Step, string> = {
    service: "services.stepService",
    professional: "services.stepProfessional",
    location: "services.stepLocation",
    date: "services.stepDate",
    time: "services.stepTime",
    info: "services.stepInfo",
    review: "services.stepReview",
    pay: "services.stepPay",
  };
  const stepLabel = t(stepKeys[step], { defaultValue: step });

  const eligibilityBlocked = eligibility != null && eligibility.eligible === false;

  return (
    <div className="space-y-4">
      {eligibilityBlocked && (
        <div
          className="rounded-2xl border border-orange-200 bg-orange-50 px-3 py-3 text-sm text-orange-950"
          data-testid="services-eligibility-gate"
        >
          <p className="font-semibold">
            {eligibility?.message
              || t("services.safetyEligibilityGate", {
                defaultValue: "Complete identity and phone verification to book services.",
              })}
          </p>
          <p className="mt-1 text-xs opacity-90">
            {t("services.safetyVerifiedBadgeNote", {
              defaultValue: "Verified badges show identity status only — documents stay private.",
            })}
          </p>
          <div className="mt-2 flex flex-wrap gap-2">
            <Link
              href="/kyc"
              className="rounded-lg bg-[hsl(152,45%,38%)] px-3 py-1.5 text-xs font-bold text-white"
            >
              {t("services.safetyGoKyc", { defaultValue: "Verify identity (KYC)" })}
            </Link>
            <Link
              href="/settings/identity"
              className="rounded-lg border border-orange-300 bg-white px-3 py-1.5 text-xs font-bold text-orange-950"
            >
              {t("services.safetyGoPhone", { defaultValue: "Verify phone" })}
            </Link>
            <Link
              href="/services/safety"
              className="rounded-lg border border-orange-300 bg-white px-3 py-1.5 text-xs font-bold text-orange-950"
            >
              {t("services.safetyCenter", { defaultValue: "Safety Center" })}
            </Link>
          </div>
        </div>
      )}

      <div className="flex items-center justify-between text-xs">
        <p className="font-semibold text-[hsl(152,30%,35%)]">
          {t("services.stepOf", { current: STEPS.indexOf(step) + 1, total: STEPS.length })} · {stepLabel}
        </p>
        <p className="truncate text-muted-foreground">{biz.name}</p>
      </div>

      <div className="flex gap-1">
        {STEPS.map((s, i) => (
          <div
            key={s}
            className={cn(
              "h-1 flex-1 rounded-full",
              i <= STEPS.indexOf(step) ? "bg-[hsl(152,45%,42%)]" : "bg-[hsl(152,20%,88%)]",
            )}
          />
        ))}
      </div>

      {step === "service" && (
        <div className="space-y-2">
          {services.length === 0 ? (
            <ServicesEmpty title={t("services.emptyServicesTitle")} body="" />
          ) : (
            services.map((s) => (
              <button
                key={s.id}
                type="button"
                onClick={() => setServiceId(s.id)}
                className={cn(
                  "flex w-full items-center justify-between rounded-xl border px-3 py-3 text-left",
                  serviceId === s.id
                    ? "border-[hsl(152,45%,55%)] bg-[hsl(152,40%,96%)]"
                    : "border-[hsl(152,20%,88%)] bg-white",
                )}
              >
                <div>
                  <p className="text-sm font-bold">{s.name}</p>
                  <p className="text-xs text-muted-foreground">
                    {t("services.durationMin", { min: s.durationMinutes })}
                  </p>
                </div>
                <span className="text-sm font-extrabold">{formatServicesPrice(s.price, s.currency)}</span>
              </button>
            ))
          )}
        </div>
      )}

      {step === "professional" && (
        <div className="space-y-2">
          <button
            type="button"
            onClick={() => setProfessionalId(null)}
            className={cn(
              "w-full rounded-xl border px-3 py-3 text-left text-sm font-bold",
              professionalId == null
                ? "border-[hsl(152,45%,55%)] bg-[hsl(152,40%,96%)]"
                : "border-[hsl(152,20%,88%)] bg-white",
            )}
          >
            {t("services.anyProfessional")}
          </button>
          {professionals.map((p) => (
            <button
              key={p.id}
              type="button"
              onClick={() => setProfessionalId(p.id)}
              className={cn(
                "flex w-full items-center gap-3 rounded-xl border px-3 py-3 text-left",
                professionalId === p.id
                  ? "border-[hsl(152,45%,55%)] bg-[hsl(152,40%,96%)]"
                  : "border-[hsl(152,20%,88%)] bg-white",
              )}
            >
              <div className="h-10 w-10 overflow-hidden rounded-full bg-[hsl(152,30%,94%)]">
                {p.photoUrl ? <img src={p.photoUrl} alt="" className="h-full w-full object-cover" /> : null}
              </div>
              <div>
                <p className="text-sm font-bold">{p.fullName}</p>
                <p className="text-xs text-muted-foreground">{p.role}</p>
              </div>
            </button>
          ))}
        </div>
      )}

      {step === "location" && (
        <div className="space-y-2">
          {selectedService?.serviceLocation === "remote" ? (
            <div className="rounded-xl border border-[hsl(152,30%,80%)] bg-[hsl(152,40%,96%)] px-3 py-3 text-sm font-bold">
              {t("services.remote", { defaultValue: "Remote" })}
              <p className="mt-1 text-xs font-medium text-muted-foreground">
                {t("services.remoteNoAddress", {
                  defaultValue: "Remote service — no commune/address required.",
                })}
              </p>
            </div>
          ) : (
            (["at_business", "at_customer"] as const).map((loc) => {
              const allowed =
                !selectedService
                || selectedService.serviceLocation === "both"
                || selectedService.serviceLocation === loc
                || (loc === "at_customer" && biz.homeServiceAvailable);
              if (!allowed && loc === "at_customer") return null;
              return (
                <button
                  key={loc}
                  type="button"
                  onClick={() => setServiceLocation(loc)}
                  className={cn(
                    "w-full rounded-xl border px-3 py-3 text-left text-sm font-bold",
                    serviceLocation === loc
                      ? "border-[hsl(152,45%,55%)] bg-[hsl(152,40%,96%)]"
                      : "border-[hsl(152,20%,88%)] bg-white",
                  )}
                >
                  {loc === "at_business" ? t("services.atBusiness") : t("services.atCustomer")}
                </button>
              );
            })
          )}
        </div>
      )}

      {step === "date" && (
        <label className="block space-y-2">
          <span className="text-sm font-semibold">{t("services.selectDate")}</span>
          <input
            type="date"
            value={date}
            min={new Date().toISOString().slice(0, 10)}
            onChange={(e) => setDate(e.target.value)}
            className="w-full rounded-xl border border-[hsl(152,20%,88%)] bg-white px-3 py-3 text-sm"
          />
        </label>
      )}

      {step === "time" && (
        <div className="space-y-2">
          {slotsLoading ? (
            <p className="text-sm text-muted-foreground">{t("services.loading")}</p>
          ) : slots.length === 0 ? (
            <ServicesEmpty title={t("services.noSlots")} body="" />
          ) : (
            <div className="grid grid-cols-3 gap-2 sm:grid-cols-4">
              {slots.map((s) => {
                const label = new Date(s.startsAt).toLocaleTimeString(undefined, {
                  hour: "2-digit",
                  minute: "2-digit",
                });
                const active = slot?.startsAt === s.startsAt;
                return (
                  <button
                    key={s.startsAt}
                    type="button"
                    onClick={() => setSlot(s)}
                    className={cn(
                      "rounded-xl border px-2 py-2.5 text-xs font-bold",
                      active
                        ? "border-[hsl(152,45%,55%)] bg-[hsl(152,40%,96%)]"
                        : "border-[hsl(152,20%,88%)] bg-white",
                    )}
                  >
                    {label}
                  </button>
                );
              })}
            </div>
          )}
        </div>
      )}

      {step === "info" && (
        <div className="space-y-3">
          <label className="block space-y-1 text-sm">
            <span className="font-semibold">{t("services.yourName")}</span>
            <input
              value={customerName}
              onChange={(e) => setCustomerName(e.target.value)}
              className="w-full rounded-xl border border-[hsl(152,20%,88%)] px-3 py-2.5"
            />
          </label>
          <label className="block space-y-1 text-sm">
            <span className="font-semibold">{t("services.yourPhone")}</span>
            <input
              value={customerPhone}
              onChange={(e) => setCustomerPhone(e.target.value)}
              className="w-full rounded-xl border border-[hsl(152,20%,88%)] px-3 py-2.5"
            />
          </label>
          {serviceLocation === "at_customer" && (
            <label className="block space-y-1 text-sm">
              <span className="font-semibold">{t("services.customerAddress")}</span>
              <textarea
                value={customerAddress}
                onChange={(e) => setCustomerAddress(e.target.value)}
                className="w-full rounded-xl border border-[hsl(152,20%,88%)] px-3 py-2.5"
                rows={2}
              />
            </label>
          )}
          <label className="block space-y-1 text-sm">
            <span className="font-semibold">{t("services.notes")}</span>
            <textarea
              value={customerNotes}
              onChange={(e) => setCustomerNotes(e.target.value)}
              className="w-full rounded-xl border border-[hsl(152,20%,88%)] px-3 py-2.5"
              rows={2}
            />
          </label>
        </div>
      )}

      {step === "review" && selectedService && slot && (
        <div className="space-y-2 rounded-2xl border border-[hsl(152,20%,88%)] bg-white p-4 text-sm">
          <p><span className="text-muted-foreground">{t("services.services")}:</span> <strong>{selectedService.name}</strong></p>
          <p><span className="text-muted-foreground">{t("services.professionals")}:</span> <strong>{selectedPro?.fullName || t("services.anyProfessional")}</strong></p>
          <p><span className="text-muted-foreground">{t("services.stepLocation")}:</span> <strong>{serviceLocation === "remote" ? t("services.remote", { defaultValue: "Remote" }) : serviceLocation === "at_business" ? t("services.atBusiness") : t("services.atCustomer")}</strong></p>
          <p><span className="text-muted-foreground">{t("services.stepDate")}:</span> <strong>{new Date(slot.startsAt).toLocaleString()}</strong></p>
          <p className="text-lg font-black text-[hsl(152,45%,35%)]">
            {formatServicesPrice(selectedService.price, selectedService.currency)}
          </p>
        </div>
      )}

      {step === "pay" && (
        <div className="space-y-2">
          {(["pay_at_location", "deposit", "full"] as const).map((mode) => (
            <button
              key={mode}
              type="button"
              onClick={() => setPaymentMode(mode)}
              className={cn(
                "w-full rounded-xl border px-3 py-3 text-left text-sm font-bold",
                paymentMode === mode
                  ? "border-[hsl(152,45%,55%)] bg-[hsl(152,40%,96%)]"
                  : "border-[hsl(152,20%,88%)] bg-white",
              )}
            >
              {mode === "pay_at_location"
                ? t("services.payAtLocation")
                : mode === "deposit"
                  ? t("services.payDeposit")
                  : t("services.payFull")}
            </button>
          ))}
          {error && <p className="text-sm font-semibold text-[hsl(0,55%,40%)]">{error}</p>}
        </div>
      )}

      <div className="flex gap-2">
        {STEPS.indexOf(step) > 0 && (
          <button
            type="button"
            onClick={back}
            className="rounded-xl border border-[hsl(152,20%,88%)] bg-white px-4 py-3 text-sm font-bold"
          >
            {t("services.back")}
          </button>
        )}
        {step !== "pay" ? (
          <button
            type="button"
            onClick={next}
            disabled={
              (step === "service" && !serviceId)
              || (step === "date" && !date)
              || (step === "time" && !slot)
              || (step === "info" && serviceLocation === "at_customer" && !customerAddress.trim())
            }
            className="flex-1 rounded-xl bg-[hsl(152,45%,38%)] px-4 py-3 text-sm font-extrabold text-white disabled:opacity-50"
          >
            {t("services.continue")}
          </button>
        ) : (
          <button
            type="button"
            onClick={() => void submitBooking()}
            disabled={submitting}
            className="flex-1 rounded-xl bg-[hsl(152,45%,38%)] px-4 py-3 text-sm font-extrabold text-white disabled:opacity-50"
          >
            {submitting ? t("services.loading") : t("services.confirmBooking")}
          </button>
        )}
      </div>
    </div>
  );
}
