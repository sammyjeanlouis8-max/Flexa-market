/**
 * Crash / error reporting (Sentry).
 *
 * - Does nothing unless EXPO_PUBLIC_SENTRY_DSN is set (the DSN is a public ingest key).
 * - @sentry/react-native is loaded lazily so a binary built without the native
 *   module (older builds receiving an OTA) can never crash on import.
 * - No PII: no default PII, Authorization/Cookie headers and request bodies removed.
 */
type SentryLike = {
  init: (opts: Record<string, unknown>) => void;
  captureException: (e: unknown, ctx?: Record<string, unknown>) => void;
  setUser: (u: { id: string } | null) => void;
};

let sentry: SentryLike | null = null;
let started = false;

export function initCrashReporting(): void {
  if (started || process.env.EXPO_PUBLIC_DEVICE_QA === "1") return;
  started = true;
  const dsn = process.env.EXPO_PUBLIC_SENTRY_DSN;
  if (!dsn || typeof __DEV__ !== "undefined" && __DEV__) return;
  try {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const mod = require("@sentry/react-native") as SentryLike;
    if (typeof mod?.init !== "function") return;
    mod.init({
      dsn,
      environment: process.env.EXPO_PUBLIC_OTA_CHANNEL || "production",
      sendDefaultPii: false,
      tracesSampleRate: 0,
      enableNativeCrashHandling: true,
      beforeSend(event: { request?: { headers?: Record<string, unknown>; data?: unknown; cookies?: unknown } }) {
        if (event.request) {
          delete event.request.cookies;
          delete event.request.data;
          if (event.request.headers) {
            for (const k of Object.keys(event.request.headers)) {
              if (/^(authorization|cookie|x-auth)/i.test(k)) delete event.request.headers[k];
            }
          }
        }
        return event;
      },
    });
    sentry = mod;
  } catch {
    sentry = null; // module missing in this binary — reporting stays off
  }
}

export function reportError(error: unknown, context?: Record<string, unknown>): void {
  try {
    sentry?.captureException(error, context ? { extra: context } : undefined);
  } catch {
    /* reporting must never throw */
  }
}

/** Anonymous numeric user id only (no email/phone/name). */
export function setCrashUser(id: number | string | null | undefined): void {
  try {
    sentry?.setUser(id == null ? null : { id: String(id) });
  } catch {
    /* ignore */
  }
}
