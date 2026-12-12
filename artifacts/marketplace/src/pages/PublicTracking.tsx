import { useCallback, useEffect, useState } from "react";
import { useRoute, useLocation } from "wouter";
import { useTranslation } from "react-i18next";
import {
  Package,
  Search,
  Truck,
  Check,
  Copy,
  CalendarDays,
  Headphones,
  X,
  AlertCircle,
  Loader2,
} from "lucide-react";
import {
  TRACKING_STEPS,
  TrackingRequestError,
  adaptPublicDeliveryToShipment,
  formatTrackingDate,
  statusHint,
  statusLabel,
  trackingProgress,
  type TrackingLookup,
  type TrackingShipment,
} from "@/lib/shipmentTrackingModel";
import { useShipmentTracking } from "@/lib/useShipmentTracking";

async function publicLookup(number: string, signal: AbortSignal): Promise<TrackingShipment> {
  const r = await fetch(`/api/track/${encodeURIComponent(number)}`, { signal });
  if (!r.ok) {
    throw new TrackingRequestError(r.status);
  }
  const data = await r.json();
  if (data.shipment?.trackingNumber) {
    return {
      ...data.shipment,
      deliveryId: null,
      productName: null,
      productImage: null,
    } as TrackingShipment;
  }
  if (data.delivery) {
    return adaptPublicDeliveryToShipment(data.delivery, { includeDeliveryId: false });
  }
  throw new TrackingRequestError(404);
}

export default function PublicTracking() {
  const [, params] = useRoute("/track/:trackingNumber");
  const [, setLocation] = useLocation();
  const { t, i18n } = useTranslation();
  const locale = i18n.language || "en-US";

  const lookup = useCallback<TrackingLookup>((n, signal) => publicLookup(n, signal), []);
  const vm = useShipmentTracking(lookup, params?.trackingNumber ?? null);
  const shipment = vm.shipment;
  const progress = shipment ? trackingProgress(shipment.status) : -1;
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    if (shipment?.trackingNumber) {
      setLocation(`/track/${shipment.trackingNumber}`, { replace: true });
    }
  }, [shipment?.trackingNumber, setLocation]);

  async function copyNumber() {
    if (!shipment) return;
    try {
      await navigator.clipboard.writeText(shipment.trackingNumber);
      setCopied(true);
    } catch {
      setCopied(false);
    }
  }

  return (
    <main className="min-h-screen bg-[#F5F7F9] pb-8">
      <section className="bg-[#146C43] text-white">
        <div className="mx-auto flex max-w-5xl items-center justify-between gap-4 px-5 py-7">
          <div>
            <h1 className="text-2xl font-bold md:text-3xl">
              {t("publicTracking.title", { defaultValue: "Track Shipment" })}
            </h1>
            <p className="mt-2 text-sm text-white/85">
              {t("publicTracking.subtitle", {
                defaultValue: "Track your package in real time.",
              })}
            </p>
          </div>
          <Package size={64} strokeWidth={1.3} className="shrink-0 text-white/90" aria-hidden />
        </div>
      </section>

      <div className="mx-auto max-w-5xl space-y-4 p-4">
        <form
          className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm"
          onSubmit={(e) => {
            e.preventDefault();
            setCopied(false);
            void vm.search();
          }}
        >
          <label htmlFor="tracking-number" className="mb-2 block text-sm font-semibold text-slate-900">
            {t("publicTracking.trackingNumber", { defaultValue: "Tracking Number" })}
          </label>
          <div className="flex min-h-12 items-center gap-3 rounded-xl border border-slate-200 bg-slate-50 px-3">
            <Package size={20} className="text-[#146C43]" aria-hidden />
            <input
              id="tracking-number"
              value={vm.number}
              onChange={(e) => vm.setNumber(e.target.value)}
              placeholder="FM-XXXXXXXXX"
              autoComplete="off"
              autoCapitalize="characters"
              spellCheck={false}
              maxLength={67}
              className="min-w-0 flex-1 bg-transparent py-3 font-semibold text-slate-900 outline-none"
            />
            <button
              type="button"
              aria-label={t("publicTracking.clear", { defaultValue: "Clear tracking number" })}
              onClick={vm.clear}
              className="text-slate-500"
            >
              <X size={20} />
            </button>
          </div>
          <button
            type="submit"
            disabled={vm.loading}
            className="mt-3 flex min-h-12 w-full items-center justify-center gap-2 rounded-xl bg-[#146C43] font-semibold text-white disabled:opacity-60"
          >
            {vm.loading ? <Loader2 className="animate-spin" size={20} /> : <Search size={20} />}
            {vm.loading
              ? t("publicTracking.tracking", { defaultValue: "Tracking..." })
              : t("publicTracking.trackCta", { defaultValue: "Track Shipment" })}
          </button>
        </form>

        {vm.error ? (
          <section role="alert" className="rounded-2xl border border-red-200 bg-white p-5 text-center">
            <AlertCircle className="mx-auto mb-3 text-red-600" size={36} />
            <h2 className="font-bold text-slate-900">
              {t("publicTracking.errorTitle", { defaultValue: "Unable to track shipment" })}
            </h2>
            <p className="mt-2 text-sm text-slate-600">{vm.error}</p>
            <div className="mt-4 flex justify-center gap-3">
              <button
                type="button"
                className="rounded-lg bg-[#146C43] px-4 py-3 text-white"
                onClick={() => void vm.search()}
              >
                {t("publicTracking.tryAgain", { defaultValue: "Try again" })}
              </button>
              <button type="button" className="rounded-lg border px-4 py-3" onClick={vm.clear}>
                {t("publicTracking.anotherNumber", { defaultValue: "Another number" })}
              </button>
            </div>
          </section>
        ) : null}

        {shipment ? (
          <section className="space-y-5 rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
            <div className="flex items-center gap-3">
              <div className="flex h-16 w-16 items-center justify-center rounded-xl bg-[#E8F7EE]">
                <Package size={32} className="text-[#146C43]" />
              </div>
              <div className="min-w-0 flex-1">
                <h2 className="break-all font-bold text-slate-900">{shipment.trackingNumber}</h2>
                {(shipment.pickupCity || shipment.deliveryCity) && (
                  <p className="text-sm text-slate-600">
                    {[shipment.pickupCity, shipment.deliveryCity].filter(Boolean).join(" → ")}
                  </p>
                )}
              </div>
              <button
                type="button"
                onClick={() => void copyNumber()}
                className="flex items-center gap-1 text-sm font-semibold text-[#146C43]"
              >
                <Copy size={17} />
                {copied
                  ? t("publicTracking.copied", { defaultValue: "Copied" })
                  : t("publicTracking.copy", { defaultValue: "Copy" })}
              </button>
            </div>

            <div className="flex flex-wrap items-center gap-3 rounded-xl bg-[#E8F7EE] p-4">
              <div className="flex h-12 w-12 items-center justify-center rounded-full bg-[#07883D] text-white">
                <Truck size={24} />
              </div>
              <div className="min-w-0 flex-1">
                <h3 className="text-xl font-bold text-[#146C43]">{statusLabel(shipment.status)}</h3>
                <p className="text-sm text-slate-600">{statusHint(shipment.status)}</p>
                {shipment.updatedAt ? (
                  <p className="text-xs text-slate-600">
                    {t("publicTracking.updated", {
                      defaultValue: "Updated {{when}}",
                      when: formatTrackingDate(shipment.updatedAt, locale),
                    })}
                  </p>
                ) : null}
              </div>
              <div className="rounded-lg border border-green-200 bg-white/70 p-3">
                <p className="text-xs text-slate-600">
                  {t("publicTracking.estimatedDelivery", { defaultValue: "Estimated Delivery" })}
                </p>
                <p className="flex items-center gap-2 font-bold text-[#146C43]">
                  <CalendarDays size={16} />
                  {formatTrackingDate(shipment.estimatedDelivery, locale) ??
                    (shipment.estimatedMinutes != null
                      ? t("publicTracking.etaMinutes", {
                          defaultValue: "About {{min}} min",
                          min: shipment.estimatedMinutes,
                        })
                      : t("publicTracking.etaUnavailable", { defaultValue: "Not available yet" }))}
                </p>
              </div>
            </div>

            <div className="relative grid grid-cols-5 gap-1 py-3">
              {TRACKING_STEPS.map((step, index) => (
                <div key={step.key} className="relative flex flex-col items-center text-center">
                  {index < 4 ? (
                    <div
                      className="absolute left-1/2 top-4 h-1 w-full"
                      style={{ background: progress > index ? "#07883D" : "#D1D5DB" }}
                    />
                  ) : null}
                  <div
                    className="relative z-10 flex h-8 w-8 items-center justify-center rounded-full border-2"
                    style={{
                      background: index <= progress ? "#07883D" : "#FFFFFF",
                      borderColor: index <= progress ? "#07883D" : "#CBD5E1",
                      color: "#FFFFFF",
                    }}
                  >
                    {index < progress ? <Check size={17} /> : null}
                    {index === progress ? <Truck size={17} /> : null}
                  </div>
                  <span className="mt-2 text-[10px] font-medium text-slate-600 md:text-sm">
                    {t(`publicTracking.steps.${step.key}`, { defaultValue: step.label })}
                  </span>
                </div>
              ))}
            </div>

            <div className="border-t border-slate-200 pt-4">
              <h3 className="mb-4 font-bold text-slate-900">
                {t("publicTracking.history", { defaultValue: "Tracking History" })}
              </h3>
              {shipment.events.length === 0 ? (
                <p className="text-sm text-slate-500">
                  {t("publicTracking.noEvents", {
                    defaultValue: "No tracking events available yet.",
                  })}
                </p>
              ) : (
                shipment.events.map((event) => (
                  <div key={event.id} className="relative ml-3 border-l-2 border-green-200 pb-5 pl-6">
                    <span className="absolute -left-[11px] flex h-5 w-5 items-center justify-center rounded-full bg-[#146C43] text-white">
                      <Check size={12} />
                    </span>
                    <h4 className="text-sm font-semibold text-slate-900">{event.title}</h4>
                    <p className="text-xs text-slate-500">{formatTrackingDate(event.timestamp, locale)}</p>
                    {event.description ? (
                      <p className="mt-1 text-sm text-slate-600">{event.description}</p>
                    ) : null}
                  </div>
                ))
              )}
            </div>
          </section>
        ) : null}

        <div className="grid grid-cols-2 gap-3">
          <button
            type="button"
            onClick={() => setLocation("/orders")}
            className="flex min-h-12 items-center justify-center gap-2 rounded-xl border border-[#146C43] bg-white font-semibold text-[#146C43]"
          >
            <Package size={19} />
            {t("publicTracking.myOrders", { defaultValue: "My Orders" })}
          </button>
          <button
            type="button"
            onClick={() => setLocation("/help-center")}
            className="flex min-h-12 items-center justify-center gap-2 rounded-xl bg-[#E8F7EE] font-semibold text-[#146C43]"
          >
            <Headphones size={19} />
            {t("publicTracking.contactSupport", { defaultValue: "Contact Support" })}
          </button>
        </div>
      </div>
    </main>
  );
}
