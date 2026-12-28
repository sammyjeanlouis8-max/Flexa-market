import { useEffect, useState } from "react";
import { useSearch } from "wouter";
import { useTranslation } from "react-i18next";
import { RestaurantPageGate } from "@/components/restaurant/RestaurantPageGate";
import { RestaurantEmpty, RestaurantShell } from "@/components/restaurant/RestaurantShell";
import { fetchReservations, patchReservationStatus, statusLabelKey, type Reservation } from "@/lib/restaurantApi";

const reservationActions: Record<string, string[]> = {
  pending: ["confirmed", "rejected"],
  confirmed: ["completed", "cancelled"],
  preparing: ["ready", "cancelled"],
  ready: ["completed", "cancelled"],
};

export default function RestaurantReservations() {
  const { t } = useTranslation();
  const search = useSearch();
  const restaurantId = Number(new URLSearchParams(search).get("rid"));
  const [rows, setRows] = useState<Reservation[]>([]);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    fetchReservations({ restaurantId: restaurantId || undefined })
      .then(setRows)
      .catch(e => setError(e.message))
      .finally(() => setLoading(false));
  }, [restaurantId]);

  async function setStatus(id: number, status: string) {
    if (busy) return;
    setBusy(true); setError("");
    try {
    const updated = await patchReservationStatus(id, status);
    setRows((prev) => prev.map((r) => (r.id === id ? updated : r)));
    } catch (e) { setError(e instanceof Error ? e.message : "Update failed"); } finally { setBusy(false); }
  }

  return (
    <RestaurantPageGate requireAuth>
      <RestaurantShell title={t("restaurant.reservations")} subtitle={t("restaurant.myReservationsSubtitle")}>
        {error && <p role="alert" className="text-destructive">{error}</p>}
        {loading ? (
          <p className="text-sm text-muted-foreground">{t("common.loading")}</p>
        ) : rows.length === 0 ? (
          <RestaurantEmpty title={t("restaurant.noReservations")} body={t("restaurant.emptyBody")} />
        ) : (
          <ul className="space-y-2">
            {rows.map((r) => (
              <li key={r.id} className="rounded-xl border bg-white p-3 dark:bg-[hsl(152,16%,12%)]">
                <p className="font-semibold">{r.dishName} × {r.quantity}</p>
                <p className="text-xs text-muted-foreground">{r.reservationDate} {r.reservationTime}</p>
                <p className="text-xs font-bold uppercase">{t(`restaurant.${statusLabelKey("reservation", r.status)}`)}</p>
                {r.paymentStatus && ["refund_pending", "refunded", "canceled"].includes(r.paymentStatus) && (
                  <p className="text-xs text-muted-foreground">
                    {t(r.paymentStatus === "refund_pending" ? "restaurant.reservationPaymentPending" :
                      r.paymentStatus === "refunded" ? "restaurant.reservationPaymentRefunded" : "restaurant.reservationPaymentCanceled")}
                  </p>
                )}
                <div className="mt-2 flex flex-wrap gap-2">
                  {(reservationActions[r.status] ?? []).map(next => (
                    <button key={next} type="button" disabled={busy} onClick={() => void setStatus(r.id, next)}
                      className="min-h-11 rounded-lg border px-3 text-sm font-bold disabled:opacity-50">
                      {t("restaurant.action_" + next, { defaultValue: next })}
                    </button>
                  ))}
                </div>
              </li>
            ))}
          </ul>
        )}
      </RestaurantShell>
    </RestaurantPageGate>
  );
}