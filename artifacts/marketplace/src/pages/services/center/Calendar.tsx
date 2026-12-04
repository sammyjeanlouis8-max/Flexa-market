import { useEffect, useState } from "react";
import { useParams } from "wouter";
import { useTranslation } from "react-i18next";
import { ServicesPageGate } from "@/components/services/ServicesPageGate";
import { ServicesEmpty, ServicesShell } from "@/components/services/ServicesShell";
import {
  fetchServicesCenterCalendar,
  updateServicesBookingStatus,
  type ServicesBooking,
} from "@/lib/servicesApi";
import { CenterNav } from "./CenterNav";

export default function ServicesCenterCalendar() {
  const { businessId } = useParams<{ businessId: string }>();
  return (
    <ServicesPageGate requireAuth>
      <ServicesShell title="Calendar">
        <Body id={Number(businessId)} />
      </ServicesShell>
    </ServicesPageGate>
  );
}

function Body({ id }: { id: number }) {
  const { t } = useTranslation();
  const [bookings, setBookings] = useState<ServicesBooking[]>([]);
  const [loading, setLoading] = useState(true);

  function range() {
    const from = new Date();
    from.setDate(from.getDate() - 1);
    const to = new Date();
    to.setDate(to.getDate() + 14);
    return { from: from.toISOString(), to: to.toISOString() };
  }

  function load() {
    setLoading(true);
    const { from, to } = range();
    fetchServicesCenterCalendar(id, { from, to })
      .then((d) => setBookings(d.bookings ?? []))
      .catch(() => setBookings([]))
      .finally(() => setLoading(false));
  }

  useEffect(() => {
    load();
  }, [id]);

  async function confirm(apptId: number) {
    await updateServicesBookingStatus(apptId, { status: "confirmed" });
    load();
  }

  return (
    <div>
      <CenterNav businessId={id} />
      {loading ? (
        <p className="text-sm text-muted-foreground">{t("services.loading")}</p>
      ) : bookings.length === 0 ? (
        <ServicesEmpty title={t("services.emptyBookingsTitle")} body={t("services.emptyBookingsBody")} />
      ) : (
        <div className="space-y-2">
          {bookings.map((a) => (
            <div key={a.id} className="rounded-xl border border-[hsl(152,20%,88%)] bg-white px-3 py-3">
              <div className="flex items-start justify-between gap-2">
                <div>
                  <p className="text-sm font-bold">{a.serviceNameSnapshot}</p>
                  <p className="text-xs text-muted-foreground">
                    {new Date(a.startsAt).toLocaleString()} · {a.customerName || "—"}
                  </p>
                </div>
                <span className="text-[10px] font-bold uppercase text-muted-foreground">{a.status}</span>
              </div>
              {a.status === "pending_confirmation" && (
                <button
                  type="button"
                  onClick={() => void confirm(a.id)}
                  className="mt-2 rounded-lg bg-[hsl(152,40%,95%)] px-2.5 py-1.5 text-xs font-semibold text-[hsl(152,45%,35%)]"
                >
                  {t("services.statusConfirmed")}
                </button>
              )}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
