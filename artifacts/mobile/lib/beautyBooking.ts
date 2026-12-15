import type { BeautyService } from "./beautyApi";

type Mode = "full" | "deposit" | "pay_at_location";
type Option = BeautyService & { variationId: string | null };

export function bookingOptions(service?: BeautyService): Option[] {
  if (!service) return [];
  const options: Option[] = [{ ...service, variationId: null }];
  for (const v of service.variations ?? []) {
    // Older API builds ignore variationId. Only present options from compatible servers.
    if (v.depositDueMinor == null || !v.id || v.priceMinor <= 0 || v.durationMinutes < 5) continue;
    options.push({ ...service, variationId: v.id, name: service.name + " · " + v.name,
      priceMinor: v.priceMinor, price: v.priceMinor / 100, durationMinutes: v.durationMinutes,
      depositDueMinor: v.depositDueMinor });
  }
  return options;
}

export function offeredPayments(service?: BeautyService): Mode[] {
  if (!service) return [];
  const allowed = service.acceptedPaymentModes;
  return (["pay_at_location", "deposit", "full"] as Mode[]).filter(mode =>
    (!allowed || allowed.includes(mode)) &&
    (mode !== "deposit" || bookingAmounts(service, mode, 0).onlinePaymentMinor > 0));
}

export function bookingAmounts(service: BeautyService, mode: Mode, travelMinor: number) {
  const price = service.priceMinor;
  const configured = service.depositRequired ? service.depositMinor ?? 0 : 0;
  const deposit = service.depositDueMinor ?? (configured <= 0 ? Math.round(price * 20 / 100)
    : service.depositType === "percent" ? Math.round(price * Math.min(100, configured) / 100)
    : Math.min(price, configured));
  const totalMinor = price + travelMinor;
  const onlineMinor = mode === "deposit" ? deposit : mode === "full" ? totalMinor : 0;
  return {
    onlinePaymentMinor: onlineMinor,
    balanceAtLocationMinor: totalMinor - onlineMinor,
    expectedQuote: { totalMinor, onlineMinor, currency: service.currency, durationMinutes: service.durationMinutes },
  };
}
