import { useEffect, useMemo, useRef, useState, type FormEvent } from "react";
import { Link, useParams } from "wouter";
import { useTranslation } from "react-i18next";
import { KeyRound, MapPin, Shield } from "lucide-react";
import { ServicesPageGate } from "@/components/services/ServicesPageGate";
import { ServicesShell } from "@/components/services/ServicesShell";
import {
  endServicesLiveLocation,
  recoverServicesBookingPin,
  upsertServicesLiveLocation,
  verifyServicesEndPin,
  verifyServicesStartPin,
} from "@/lib/servicesSafetyApi";
import { cn } from "@/lib/utils";

type PinMode = "start" | "end";

export default function ServicesBookingPins() {
  const { id } = useParams<{ id: string }>();
  return (
    <ServicesPageGate requireAuth>
      <ServicesShell
        title="Booking PINs"
        subtitle="Confirm start and end of the job with the shared PIN."
      >
        <PinsBody bookingId={Number(id)} />
      </ServicesShell>
    </ServicesPageGate>
  );
}

function PinsBody({ bookingId }: { bookingId: number }) {
  const { t } = useTranslation();
  const validId = useMemo(() => Number.isFinite(bookingId) && bookingId > 0, [bookingId]);
  const [mode, setMode] = useState<PinMode>("start");
  const [pin, setPin] = useState("");
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [liveSharing, setLiveSharing] = useState(false);
  const watchRef = useRef<number | null>(null);

  useEffect(() => {
    return () => {
      if (watchRef.current != null && navigator.geolocation?.clearWatch) {
        navigator.geolocation.clearWatch(watchRef.current);
      }
    };
  }, []);

  async function startLiveShare() {
    if (!validId || !navigator.geolocation) {
      setErr(t("services.liveGpsUnavailable", { defaultValue: "GPS is not available in this browser." }));
      return;
    }
    setBusy(true);
    setErr(null);
    setMsg(null);
    try {
      await new Promise<void>((resolve, reject) => {
        navigator.geolocation.getCurrentPosition(
          (pos) => {
            void upsertServicesLiveLocation(bookingId, {
              lat: pos.coords.latitude,
              lng: pos.coords.longitude,
            })
              .then(() => resolve())
              .catch(reject);
          },
          (geoErr) => reject(geoErr),
          { enableHighAccuracy: true, timeout: 12000 },
        );
      });
      if (watchRef.current != null) navigator.geolocation.clearWatch(watchRef.current);
      watchRef.current = navigator.geolocation.watchPosition(
        (pos) => {
          void upsertServicesLiveLocation(bookingId, {
            lat: pos.coords.latitude,
            lng: pos.coords.longitude,
          }).catch(() => undefined);
        },
        () => undefined,
        { enableHighAccuracy: true, maximumAge: 15000 },
      );
      setLiveSharing(true);
      setMsg(t("services.liveGpsOn", { defaultValue: "Live location sharing is on for this booking." }));
    } catch (e2) {
      setErr(e2 instanceof Error ? e2.message : t("services.loadError"));
    } finally {
      setBusy(false);
    }
  }

  async function stopLiveShare() {
    setBusy(true);
    setErr(null);
    try {
      if (watchRef.current != null) {
        navigator.geolocation.clearWatch(watchRef.current);
        watchRef.current = null;
      }
      await endServicesLiveLocation(bookingId);
      setLiveSharing(false);
      setMsg(t("services.liveGpsOff", { defaultValue: "Live location sharing stopped." }));
    } catch (e2) {
      setErr(e2 instanceof Error ? e2.message : t("services.loadError"));
    } finally {
      setBusy(false);
    }
  }

  async function submit(e: FormEvent) {
    e.preventDefault();
    if (!validId || pin.trim().length < 4) return;
    setBusy(true);
    setMsg(null);
    setErr(null);
    try {
      if (mode === "start") {
        await verifyServicesStartPin(bookingId, pin.trim());
        setMsg(t("services.safetyStartPinOk", { defaultValue: "Start PIN verified. Job can begin." }));
      } else {
        await verifyServicesEndPin(bookingId, pin.trim());
        setMsg(t("services.safetyEndPinOk", { defaultValue: "End PIN verified. Job marked complete." }));
      }
      setPin("");
    } catch (e2) {
      setErr(e2 instanceof Error ? e2.message : t("services.loadError"));
    } finally {
      setBusy(false);
    }
  }

  async function recover() {
    if (!validId) return;
    setBusy(true);
    setMsg(null);
    setErr(null);
    try {
      const res = await recoverServicesBookingPin(bookingId, { reason: "user_request" });
      setMsg(
        res.message
          || t("services.safetyPinRecoveryOk", {
            defaultValue: "PIN recovery requested. Check your messages or email.",
          }),
      );
    } catch (e2) {
      setErr(e2 instanceof Error ? e2.message : t("services.loadError"));
    } finally {
      setBusy(false);
    }
  }

  if (!validId) {
    return (
      <p className="text-sm text-muted-foreground">
        {t("services.loadError")}
      </p>
    );
  }

  return (
    <div className="mx-auto max-w-md space-y-4" data-testid="services-booking-pins">
      <div className="flex items-start gap-3 rounded-2xl border border-[hsl(152,25%,85%)] bg-white p-4 shadow-sm">
        <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[hsl(152,45%,38%)] text-white">
          <KeyRound className="h-5 w-5" />
        </span>
        <div>
          <p className="text-sm font-extrabold">
            {t("services.safetyPinsTitle", { defaultValue: "Start / End PIN" })}
          </p>
          <p className="mt-1 text-xs text-muted-foreground">
            {t("services.safetyPinsBody", {
              defaultValue: "Share the PIN only with the other party for this booking. Never post it publicly.",
            })}
          </p>
          <p className="mt-1 text-xs font-semibold text-[hsl(152,40%,35%)]">
            Booking #{bookingId}
          </p>
        </div>
      </div>

      <div className="flex gap-1 rounded-xl border border-[hsl(152,20%,88%)] bg-white p-1">
        {(["start", "end"] as const).map((m) => (
          <button
            key={m}
            type="button"
            onClick={() => setMode(m)}
            className={cn(
              "flex-1 rounded-lg py-2 text-sm font-bold capitalize",
              mode === m
                ? "bg-[hsl(152,45%,38%)] text-white"
                : "text-muted-foreground hover:bg-muted/40",
            )}
          >
            {m === "start"
              ? t("services.safetyStartPin", { defaultValue: "Start PIN" })
              : t("services.safetyEndPin", { defaultValue: "End PIN" })}
          </button>
        ))}
      </div>

      <form onSubmit={(e) => void submit(e)} className="space-y-3 rounded-2xl border border-[hsl(152,20%,88%)] bg-white p-4 shadow-sm">
        <label className="block text-xs font-bold uppercase tracking-wide text-muted-foreground">
          {mode === "start"
            ? t("services.safetyStartPin", { defaultValue: "Start PIN" })
            : t("services.safetyEndPin", { defaultValue: "End PIN" })}
        </label>
        <input
          inputMode="numeric"
          autoComplete="one-time-code"
          value={pin}
          onChange={(e) => setPin(e.target.value.replace(/\D/g, "").slice(0, 8))}
          placeholder="••••"
          className="w-full rounded-xl border border-[hsl(152,20%,88%)] px-3 py-3 text-center text-2xl font-black tracking-[0.35em] outline-none focus:border-[hsl(152,45%,40%)]"
        />
        <button
          type="submit"
          disabled={busy || pin.trim().length < 4}
          className="w-full rounded-xl bg-[hsl(25,95%,48%)] px-4 py-3 text-sm font-bold text-white disabled:opacity-50"
        >
          {busy ? t("services.loading") : t("services.safetyVerifyPin", { defaultValue: "Verify PIN" })}
        </button>
      </form>

      <div className="rounded-2xl border border-[hsl(152,20%,88%)] bg-white p-4 shadow-sm space-y-2">
        <p className="inline-flex items-center gap-1.5 text-sm font-extrabold">
          <MapPin className="h-4 w-4 text-[hsl(152,45%,38%)]" />
          {t("services.liveGpsTitle", { defaultValue: "Live location" })}
        </p>
        <p className="text-xs text-muted-foreground">
          {t("services.liveGpsBody", {
            defaultValue: "Share GPS during an active job so Safety / admin can monitor the visit.",
          })}
        </p>
        <button
          type="button"
          disabled={busy}
          onClick={() => void (liveSharing ? stopLiveShare() : startLiveShare())}
          className={cn(
            "w-full rounded-xl px-4 py-2.5 text-sm font-bold text-white disabled:opacity-50",
            liveSharing ? "bg-[hsl(0,55%,45%)]" : "bg-[hsl(152,45%,38%)]",
          )}
          data-testid="services-live-gps-toggle"
        >
          {liveSharing
            ? t("services.liveGpsStop", { defaultValue: "Stop sharing" })
            : t("services.liveGpsStart", { defaultValue: "Share live GPS" })}
        </button>
      </div>

      <button
        type="button"
        disabled={busy}
        onClick={() => void recover()}
        className="w-full rounded-xl border border-[hsl(152,20%,88%)] bg-white px-4 py-2.5 text-sm font-semibold text-[hsl(152,40%,30%)]"
      >
        {t("services.safetyPinRecovery", { defaultValue: "I forgot the PIN — request recovery" })}
      </button>

      {msg && (
        <p className="rounded-xl border border-emerald-200 bg-emerald-50 px-3 py-2 text-xs font-medium text-emerald-900">
          {msg}
        </p>
      )}
      {err && (
        <p className="rounded-xl border border-destructive/20 bg-destructive/5 px-3 py-2 text-xs text-destructive">
          {err}
        </p>
      )}

      <div className="flex flex-wrap gap-2 text-xs">
        <Link href="/services/safety" className="inline-flex items-center gap-1 font-semibold text-[hsl(152,45%,35%)]">
          <Shield className="h-3.5 w-3.5" />
          {t("services.safetyCenter", { defaultValue: "Safety Center" })}
        </Link>
        <Link href={`/services/booking/${bookingId}`} className="font-semibold text-muted-foreground">
          {t("services.viewBookings", { defaultValue: "Booking details" })}
        </Link>
      </div>
    </div>
  );
}
