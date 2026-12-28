import { useEffect, useState } from "react";
import { useParams } from "wouter";
import { useTranslation } from "react-i18next";
import { ServicesPageGate } from "@/components/services/ServicesPageGate";
import { ServicesEmpty, ServicesShell } from "@/components/services/ServicesShell";
import { StripeConnectPanel } from "@/components/payments/SellerPayoutPanels";
import {
  createServicesLicense,
  fetchMyServicesBusiness,
  fetchServicesLicenses,
  updateServicesHours,
  updateMyServicesBusiness,
  type ServicesBusiness,
  type ServicesHour,
} from "@/lib/servicesApi";
import { CenterNav } from "./CenterNav";

const WEEKDAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];

export default function ServicesCenterSettings() {
  const { businessId } = useParams<{ businessId: string }>();
  return (
    <ServicesPageGate requireAuth>
      <ServicesShell title="Settings">
        <Body id={Number(businessId)} />
      </ServicesShell>
    </ServicesPageGate>
  );
}

function Body({ id }: { id: number }) {
  const { t } = useTranslation();
  const [biz, setBiz] = useState<ServicesBusiness | null>(null);
  const [hours, setHours] = useState<ServicesHour[]>([]);
  const [licenses, setLicenses] = useState<Array<Record<string, unknown>>>([]);
  const [licenseNumber, setLicenseNumber] = useState("");
  const [licenseAuthority, setLicenseAuthority] = useState("");
  const [licenseType, setLicenseType] = useState("general");
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    Promise.all([
      fetchMyServicesBusiness(id),
      fetchServicesLicenses(id).catch(() => []),
    ])
      .then(([d, lic]) => {
        if (cancelled) return;
        setBiz(d.business);
        setHours(d.hours ?? []);
        setLicenses(lic);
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
  }, [id]);

  async function submitLicense() {
    if (!licenseNumber.trim()) {
      setMessage(t("services.licenseNumberRequired", { defaultValue: "License number is required" }));
      return;
    }
    setSaving(true);
    setMessage(null);
    try {
      const created = await createServicesLicense(id, {
        licenseNumber: licenseNumber.trim(),
        licenseType: licenseType.trim() || "general",
        issuingAuthority: licenseAuthority.trim() || undefined,
      });
      setLicenses((prev) => [created, ...prev]);
      setLicenseNumber("");
      setLicenseAuthority("");
      setMessage(t("services.licenseSubmitted", { defaultValue: "License submitted for review" }));
    } catch (e) {
      setMessage(e instanceof Error ? e.message : t("services.loadError"));
    } finally {
      setSaving(false);
    }
  }

  async function save() {
    if (!biz) return;
    setSaving(true);
    setMessage(null);
    try {
      const updated = await updateMyServicesBusiness(id, {
        name: biz.name,
        description: biz.description,
        phone: biz.phone,
        whatsapp: biz.whatsapp,
        email: biz.email,
        vacationMode: biz.vacationMode,
        temporarilyClosed: biz.temporarilyClosed,
        homeServiceAvailable: biz.homeServiceAvailable,
        showPublicAddress: biz.showPublicAddress,
        serviceRadiusKm:
          biz.serviceRadiusKm != null && Number.isFinite(Number(biz.serviceRadiusKm))
            ? Math.max(1, Math.min(200, Math.floor(Number(biz.serviceRadiusKm))))
            : undefined,
      });
      setBiz(updated);
      if (hours.length) {
        await updateServicesHours(id, hours.map((h) => ({
          weekday: h.weekday,
          isClosed: h.isClosed,
          openTime: h.openTime,
          closeTime: h.closeTime,
          breakStart: h.breakStart,
          breakEnd: h.breakEnd,
        })));
      }
      setMessage(t("services.draftSaved"));
    } catch (e) {
      setMessage(e instanceof Error ? e.message : t("services.loadError"));
    } finally {
      setSaving(false);
    }
  }

  if (loading) return <p className="text-sm text-muted-foreground">{t("services.loading")}</p>;
  if (!biz) return <ServicesEmpty title={t("services.loadError")} body="" />;

  return (
    <div>
      <CenterNav businessId={id} />
      <div className="space-y-3">
        <label className="block space-y-1 text-sm">
          <span className="font-semibold">{t("services.businessName")}</span>
          <input
            value={biz.name}
            onChange={(e) => setBiz({ ...biz, name: e.target.value })}
            className="w-full rounded-xl border border-[hsl(152,20%,88%)] px-3 py-2.5"
          />
        </label>
        <label className="block space-y-1 text-sm">
          <span className="font-semibold">{t("services.description")}</span>
          <textarea
            value={biz.description}
            onChange={(e) => setBiz({ ...biz, description: e.target.value })}
            className="w-full rounded-xl border border-[hsl(152,20%,88%)] px-3 py-2.5"
            rows={3}
          />
        </label>
        <label className="flex items-center gap-2 text-sm">
          <input
            type="checkbox"
            checked={!!biz.vacationMode}
            onChange={(e) => setBiz({ ...biz, vacationMode: e.target.checked })}
          />
          {t("services.vacationMode")}
        </label>
        <label className="flex items-center gap-2 text-sm">
          <input
            type="checkbox"
            checked={!!biz.temporarilyClosed}
            onChange={(e) => setBiz({ ...biz, temporarilyClosed: e.target.checked })}
          />
          {t("services.temporarilyClosed")}
        </label>
        <label className="flex items-center gap-2 text-sm">
          <input
            type="checkbox"
            checked={!!biz.homeServiceAvailable}
            onChange={(e) => setBiz({ ...biz, homeServiceAvailable: e.target.checked })}
          />
          {t("services.homeServiceAvailable")}
        </label>
        <label className="block space-y-1 text-sm">
          <span className="font-semibold">
            {t("services.serviceRadiusKm", { defaultValue: "Service area radius (km)" })}
          </span>
          <input
            type="number"
            min={1}
            max={200}
            value={biz.serviceRadiusKm ?? 25}
            onChange={(e) =>
              setBiz({
                ...biz,
                serviceRadiusKm: Math.max(1, Math.min(200, Math.floor(Number(e.target.value) || 25))),
              })
            }
            className="w-full rounded-xl border border-[hsl(152,20%,88%)] px-3 py-2.5"
            data-testid="services-service-radius"
          />
          <span className="text-[11px] text-muted-foreground">
            {t("services.serviceRadiusHint", {
              defaultValue: "Local clients outside this radius won’t see you in nearby results.",
            })}
          </span>
        </label>

        <div className="rounded-xl border border-[hsl(152,20%,88%)] bg-white p-3">
          <p className="mb-2 text-sm font-extrabold">{t("services.hours")}</p>
          {hours.map((h, idx) => (
            <div key={h.weekday} className="flex flex-wrap items-center gap-2 border-b border-[hsl(152,20%,94%)] py-2 text-xs last:border-0">
              <span className="w-10 font-semibold">{WEEKDAYS[h.weekday]}</span>
              <label className="flex items-center gap-1">
                <input
                  type="checkbox"
                  checked={h.isClosed}
                  onChange={(e) => {
                    const next = [...hours];
                    next[idx] = { ...h, isClosed: e.target.checked };
                    setHours(next);
                  }}
                />
                Closed
              </label>
              {!h.isClosed && (
                <>
                  <input
                    type="time"
                    value={h.openTime || "09:00"}
                    onChange={(e) => {
                      const next = [...hours];
                      next[idx] = { ...h, openTime: e.target.value };
                      setHours(next);
                    }}
                    className="rounded border border-[hsl(152,20%,88%)] px-1 py-1"
                  />
                  <input
                    type="time"
                    value={h.closeTime || "18:00"}
                    onChange={(e) => {
                      const next = [...hours];
                      next[idx] = { ...h, closeTime: e.target.value };
                      setHours(next);
                    }}
                    className="rounded border border-[hsl(152,20%,88%)] px-1 py-1"
                  />
                </>
              )}
            </div>
          ))}
        </div>

        <div className="rounded-xl border border-[hsl(152,20%,88%)] bg-white p-3 space-y-2">
          <p className="text-sm font-extrabold">
            {t("services.licensesTitle", { defaultValue: "Licenses & credentials" })}
          </p>
          <p className="text-xs text-muted-foreground">
            {t("services.licensesBody", {
              defaultValue: "Submit trade licenses for Super Admin verification before in-person jobs.",
            })}
          </p>
          {licenses.length > 0 ? (
            <ul className="space-y-1.5">
              {licenses.map((lic) => (
                <li
                  key={String(lic.id ?? lic.licenseNumber)}
                  className="rounded-lg bg-[hsl(152,35%,96%)] px-2.5 py-1.5 text-xs"
                >
                  <span className="font-bold">{String(lic.licenseNumber || "—")}</span>
                  {" · "}
                  {String(lic.licenseType || "general")}
                  {" · "}
                  <span className="uppercase">{String(lic.status || "pending")}</span>
                </li>
              ))}
            </ul>
          ) : null}
          <input
            value={licenseNumber}
            onChange={(e) => setLicenseNumber(e.target.value)}
            placeholder={t("services.licenseNumber", { defaultValue: "License number" })}
            className="w-full rounded-lg border border-[hsl(152,20%,88%)] px-2.5 py-2 text-sm"
          />
          <input
            value={licenseAuthority}
            onChange={(e) => setLicenseAuthority(e.target.value)}
            placeholder={t("services.licenseAuthority", { defaultValue: "Issuing authority" })}
            className="w-full rounded-lg border border-[hsl(152,20%,88%)] px-2.5 py-2 text-sm"
          />
          <input
            value={licenseType}
            onChange={(e) => setLicenseType(e.target.value)}
            placeholder={t("services.licenseType", { defaultValue: "License type" })}
            className="w-full rounded-lg border border-[hsl(152,20%,88%)] px-2.5 py-2 text-sm"
          />
          <button
            type="button"
            disabled={saving}
            onClick={() => void submitLicense()}
            className="rounded-lg bg-[hsl(24,95%,48%)] px-3 py-2 text-xs font-bold text-white disabled:opacity-60"
          >
            {t("services.submitLicense", { defaultValue: "Submit license" })}
          </button>
        </div>

        <div className="rounded-xl border border-[hsl(152,20%,88%)] bg-white p-3 space-y-2">
          <p className="text-sm font-extrabold">
            {t("services.payoutsTitle", { defaultValue: "Payouts" })}
          </p>
          <p className="text-xs text-muted-foreground">
            {t("services.payoutsBody", {
              defaultValue: "Connect Stripe to receive card payments for bookings and deposits.",
            })}
          </p>
          <StripeConnectPanel />
        </div>

        {message && <p className="text-xs font-semibold text-[hsl(152,45%,35%)]">{message}</p>}
        <button
          type="button"
          disabled={saving}
          onClick={() => void save()}
          className="rounded-xl bg-[hsl(152,45%,38%)] px-4 py-2.5 text-sm font-bold text-white"
        >
          {t("services.save")}
        </button>
      </div>
    </div>
  );
}
