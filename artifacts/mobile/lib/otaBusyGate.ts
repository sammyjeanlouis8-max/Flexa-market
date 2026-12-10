/**
 * Tracks in-app activities that must not be interrupted by OTA prompts/reloads.
 * Screens and libraries call begin/end; OTA bootstrap waits until idle.
 */

export type OtaBusyReason =
  | "checkout"
  | "payment"
  | "voice_recording"
  | "voice_upload"
  | "product_edit"
  | "media_upload"
  | "call"
  | "identity_verification"
  | "restaurant_order"
  | "booking"
  | "unsaved_form"
  | "media_playback"
  | string;

type Listener = (busy: boolean, reasons: string[]) => void;

const active = new Map<string, number>();
const listeners = new Set<Listener>();

function snapshot(): string[] {
  return [...active.keys()];
}

function emit() {
  const reasons = snapshot();
  const busy = reasons.length > 0;
  for (const l of listeners) {
    try {
      l(busy, reasons);
    } catch {
      /* ignore listener errors */
    }
  }
}

/** Mark a critical activity as started (ref-counted per reason). */
export function beginOtaBusy(reason: OtaBusyReason): void {
  const key = String(reason || "unknown");
  active.set(key, (active.get(key) || 0) + 1);
  emit();
}

/** Mark a critical activity as finished. */
export function endOtaBusy(reason: OtaBusyReason): void {
  const key = String(reason || "unknown");
  const n = (active.get(key) || 0) - 1;
  if (n <= 0) active.delete(key);
  else active.set(key, n);
  emit();
}

export function isOtaBusy(): boolean {
  return active.size > 0;
}

export function getOtaBusyReasons(): string[] {
  return snapshot();
}

export function subscribeOtaBusy(listener: Listener): () => void {
  listeners.add(listener);
  listener(isOtaBusy(), snapshot());
  return () => {
    listeners.delete(listener);
  };
}

/** Route heuristics when callers forget to register busy gates. */
export function isOtaUnsafePathname(pathname: string | null | undefined): boolean {
  const p = String(pathname || "").toLowerCase();
  if (!p) return false;
  // Prefer exact / prefix matches — avoid substring traps that block Home forever.
  const prefixes = [
    "/checkout",
    "/stripe-checkout",
    "/sell",
    "/sell-edit",
    "/verification",
    "/kyc",
    "/restaurant/owner/identity",
    "/restaurant/cart",
    "/restaurant/checkout",
    "/restaurant/order",
    "/beauty/book",
    "/services/book",
    "/services/onboarding",
    "/beauty/onboarding",
    "/boost-video",
  ];
  return prefixes.some((n) => p === n || p.startsWith(`${n}/`) || p.endsWith(n));
}
