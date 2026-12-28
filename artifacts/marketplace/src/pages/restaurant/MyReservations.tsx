import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { RestaurantPageGate } from "@/components/restaurant/RestaurantPageGate";
import { RestaurantEmpty, RestaurantShell } from "@/components/restaurant/RestaurantShell";
import { fetchReservations, patchReservationStatus, statusLabelKey, type Reservation } from "@/lib/restaurantApi";

export default function MyReservations() {
  const { t } = useTranslation();
  const [rows, setRows] = useState<Reservation[]>([]);
  const [loading, setLoading] = useState(true);

  const [busy, setBusy] = useState<number | null>(null);
  const [error, setError] = useState("");

  async function cancel(row: Reservation) {
    if (busy !== null || row.status !== "pending") return;
    setBusy(row.id);
    setError("");
    try {
      const updated = await patchReservationStatus(row.id, "cancelled");
      setRows((current) => current.map((r) => (r.id === row.id ? { ...r, status: updated.status } : r)));
    } catch {
      setError("restaurant.cancelReservationError");
    } finally {
      try {
        setRows(await fetchReservations({ mine: true }));
      } catch {
        setError("restaurant.loadError");
      }
      setBusy(null);
    }
  }

  useEffect(() => {
    fetchReservations({ mine: true })
      .then(setRows)
      .catch(() => setError("restaurant.loadError"))
      .finally(() => setLoading(false));
  }, []);

  return (
    <RestaurantPageGate requireAuth>
      <RestaurantShell
        title={t("restaurant.myReservationsTitle")}
        subtitle={t("restaurant.myReservationsSubtitle")}
      >
        {error && (
          <p role="alert" className="text-sm text-red-700">
            {t(error)}
          </p>
        )}
        {loading ? (
          <p className="text-sm text-muted-foreground">{t("common.loading")}</p>
        ) : error && rows.length === 0 ? null : rows.length === 0 ? (
          <RestaurantEmpty title={t("restaurant.noReservations")} body={t("restaurant.emptyBody")} />
        ) : (
          <ul className="space-y-2">
            {rows.map((r) => (
              <li key={r.id} className="rounded-xl border bg-white p-3 dark:bg-[hsl(152,16%,12%)]">
                <p className="font-semibold">{r.dishName}</p>
                <p className="text-xs text-muted-foreground">
                  {r.reservationDate} {r.reservationTime}
                </p>
                <p className="text-xs font-bold uppercase">
                  {t(`restaurant.${statusLabelKey("reservation", r.status)}`)}
                </p>
                {r.paymentStatus && ["refund_pending", "refunded", "canceled"].includes(r.paymentStatus) && (
                  <p className="text-xs text-muted-foreground">
                    {t(r.paymentStatus === "refund_pending" ? "restaurant.reservationPaymentPending" :
                      r.paymentStatus === "refunded" ? "restaurant.reservationPaymentRefunded" : "restaurant.reservationPaymentCanceled")}
                  </p>
                )}
                {r.status === "pending" && (
                  <button
                    type="button"
                    disabled={busy !== null}
                    onClick={() => void cancel(r)}
                    className="mt-2 rounded-lg border px-3 py-2 text-sm font-semibold disabled:opacity-50"
                  >
                    {t("restaurant.cancelReservation")}
                  </button>
                )}
              </li>
            ))}
          </ul>
        )}
      </RestaurantShell>
    </RestaurantPageGate>
  );
}
