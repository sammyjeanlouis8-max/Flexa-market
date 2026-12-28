import { useEffect, useState } from "react";
import { useParams } from "wouter";
import { useTranslation } from "react-i18next";
import { BeautyPageGate } from "@/components/beauty/BeautyPageGate";
import { BeautyEmpty, BeautyShell } from "@/components/beauty/BeautyShell";
import { StripeConnectPanel } from "@/components/payments/SellerPayoutPanels";
import {
  fetchBeautyBusinessIdentity,
  fetchMyBeautyBusiness,
  submitBeautyBusinessIdentity,
  updateBeautyHours,
  updateMyBeautyBusiness,
  type BeautyBusiness,
  type BeautyHour,
  type BeautyIdentityStatus,
} from "@/lib/beautyApi";
import { CenterNav } from "./CenterNav";

const WEEKDAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];

export default function BeautyCenterSettings() {
  const { businessId } = useParams<{ businessId: string }>();
  return (
    <BeautyPageGate requireAuth>
      <BeautyShell title="Settings">
        <Body id={Number(businessId)} />
      </BeautyShell>
    </BeautyPageGate>
  );
}

function Body({ id }: { id: number }) {
  const { t } = useTranslation();
  const [biz, setBiz] = useState<BeautyBusiness | null>(null);
  const [hours, setHours] = useState<BeautyHour[]>([]);
  const [identity, setIdentity] = useState<BeautyIdentityStatus | null>(null);
  const [legalName, setLegalName] = useState("");
  const [documentType, setDocumentType] = useState("national_id");
  const [privacyAccepted, setPrivacyAccepted] = useState(false);
  const [docFront, setDocFront] = useState<File | null>(null);
  const [selfie, setSelfie] = useState<File | null>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    Promise.all([
      fetchMyBeautyBusiness(id),
      fetchBeautyBusinessIdentity(id).catch(() => null),
    ])
      .then(([d, idv]) => {
        if (cancelled) return;
        setBiz(d.business);
        setHours(d.hours ?? []);
        setIdentity(idv);
        if (idv?.identity && typeof (idv.identity as any).legalName === "string") {
          setLegalName(String((idv.identity as any).legalName));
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
  }, [id]);

  async function submitIdentity() {
    if (!privacyAccepted) {
      setMessage(t("beauty.privacyRequired", { defaultValue: "Accept the privacy notice to continue" }));
      return;
    }
    if (!legalName.trim() || !docFront || !selfie) {
      setMessage(t("beauty.identityFieldsRequired", {
        defaultValue: "Legal name, ID front, and selfie are required",
      }));
      return;
    }
    setSaving(true);
    setMessage(null);
    try {
      const form = new FormData();
      form.set("privacyAccepted", "true");
      form.set("legalName", legalName.trim());
      form.set("documentType", documentType);
      form.set("countryOfResidence", biz?.country || "");
      form.set("documentIssuingCountry", biz?.country || "");
      form.append("documentFront", docFront);
      form.append("selfie", selfie);
      const next = await submitBeautyBusinessIdentity(id, form);
      setIdentity(next);
      setDocFront(null);
      setSelfie(null);
      setMessage(t("beauty.identitySubmitted", { defaultValue: "Identity submitted for review" }));
    } catch (e) {
      setMessage(e instanceof Error ? e.message : t("beauty.loadError"));
    } finally {
      setSaving(false);
    }
  }

  async function save() {
    if (!biz) return;
    setSaving(true);
    setMessage(null);
    try {
      const updated = await updateMyBeautyBusiness(id, {
        name: biz.name,
        description: biz.description,
        phone: biz.phone,
        whatsapp: biz.whatsapp,
        email: biz.email,
        vacationMode: biz.vacationMode,
        temporarilyClosed: biz.temporarilyClosed,
        homeServiceAvailable: biz.homeServiceAvailable,
        showPublicAddress: biz.showPublicAddress,
      });
      setBiz(updated);
      if (hours.length) {
        await updateBeautyHours(id, hours.map((h) => ({
          weekday: h.weekday,
          isClosed: h.isClosed,
          openTime: h.openTime,
          closeTime: h.closeTime,
          breakStart: h.breakStart,
          breakEnd: h.breakEnd,
        })));
      }
      setMessage(t("beauty.draftSaved"));
    } catch (e) {
      setMessage(e instanceof Error ? e.message : t("beauty.loadError"));
    } finally {
      setSaving(false);
    }
  }

  if (loading) return <p className="text-sm text-muted-foreground">{t("beauty.loading")}</p>;
  if (!biz) return <BeautyEmpty title={t("beauty.loadError")} body="" />;

  return (
    <div>
      <CenterNav businessId={id} />
      <div className="space-y-3">
        <label className="block space-y-1 text-sm">
          <span className="font-semibold">{t("beauty.businessName")}</span>
          <input
            value={biz.name}
            onChange={(e) => setBiz({ ...biz, name: e.target.value })}
            className="w-full rounded-xl border border-[hsl(350,20%,88%)] px-3 py-2.5"
          />
        </label>
        <label className="block space-y-1 text-sm">
          <span className="font-semibold">{t("beauty.description")}</span>
          <textarea
            value={biz.description}
            onChange={(e) => setBiz({ ...biz, description: e.target.value })}
            className="w-full rounded-xl border border-[hsl(350,20%,88%)] px-3 py-2.5"
            rows={3}
          />
        </label>
        <label className="flex items-center gap-2 text-sm">
          <input
            type="checkbox"
            checked={!!biz.vacationMode}
            onChange={(e) => setBiz({ ...biz, vacationMode: e.target.checked })}
          />
          {t("beauty.vacationMode")}
        </label>
        <label className="flex items-center gap-2 text-sm">
          <input
            type="checkbox"
            checked={!!biz.temporarilyClosed}
            onChange={(e) => setBiz({ ...biz, temporarilyClosed: e.target.checked })}
          />
          {t("beauty.temporarilyClosed")}
        </label>
        <label className="flex items-center gap-2 text-sm">
          <input
            type="checkbox"
            checked={!!biz.homeServiceAvailable}
            onChange={(e) => setBiz({ ...biz, homeServiceAvailable: e.target.checked })}
          />
          {t("beauty.homeServiceAvailable")}
        </label>

        <div className="rounded-xl border border-[hsl(350,20%,88%)] bg-white p-3">
          <p className="mb-2 text-sm font-extrabold">{t("beauty.hours")}</p>
          {hours.map((h, idx) => (
            <div key={h.weekday} className="flex flex-wrap items-center gap-2 border-b border-[hsl(350,20%,94%)] py-2 text-xs last:border-0">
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
                    className="rounded border border-[hsl(350,20%,88%)] px-1 py-1"
                  />
                  <input
                    type="time"
                    value={h.closeTime || "18:00"}
                    onChange={(e) => {
                      const next = [...hours];
                      next[idx] = { ...h, closeTime: e.target.value };
                      setHours(next);
                    }}
                    className="rounded border border-[hsl(350,20%,88%)] px-1 py-1"
                  />
                </>
              )}
            </div>
          ))}
        </div>

        <div className="rounded-xl border border-[hsl(350,20%,88%)] bg-white p-3 space-y-2">
          <p className="text-sm font-extrabold">
            {t("beauty.identityTitle", { defaultValue: "Identity verification" })}
          </p>
          <p className="text-xs text-muted-foreground">
            {identity?.notice
              || t("beauty.identityBody", {
                defaultValue: "Submit government ID + selfie for Super Admin review before publishing.",
              })}
          </p>
          <p className="text-xs font-semibold uppercase text-[hsl(350,45%,38%)]">
            {identity?.identityStatus || biz.identityStatus || "unverified"}
          </p>
          {identity?.identityRejectionReason ? (
            <p className="text-xs text-destructive">{identity.identityRejectionReason}</p>
          ) : null}
          <input
            value={legalName}
            onChange={(e) => setLegalName(e.target.value)}
            placeholder={t("beauty.legalName", { defaultValue: "Legal name" })}
            className="w-full rounded-lg border border-[hsl(350,20%,88%)] px-2.5 py-2 text-sm"
          />
          <select
            value={documentType}
            onChange={(e) => setDocumentType(e.target.value)}
            className="w-full rounded-lg border border-[hsl(350,20%,88%)] px-2.5 py-2 text-sm"
          >
            <option value="national_id">National ID</option>
            <option value="passport">Passport</option>
            <option value="driving_license">Driving license</option>
            <option value="other">Other</option>
          </select>
          <label className="block text-xs font-semibold">
            {t("beauty.documentFront", { defaultValue: "ID front" })}
            <input
              type="file"
              accept="image/*,application/pdf"
              className="mt-1 block w-full text-xs"
              onChange={(e) => setDocFront(e.target.files?.[0] || null)}
            />
          </label>
          <label className="block text-xs font-semibold">
            {t("beauty.selfie", { defaultValue: "Selfie" })}
            <input
              type="file"
              accept="image/*"
              className="mt-1 block w-full text-xs"
              onChange={(e) => setSelfie(e.target.files?.[0] || null)}
            />
          </label>
          <label className="flex items-center gap-2 text-xs">
            <input
              type="checkbox"
              checked={privacyAccepted}
              onChange={(e) => setPrivacyAccepted(e.target.checked)}
            />
            {t("beauty.acceptPrivacy", { defaultValue: "I accept the identity privacy notice" })}
          </label>
          <button
            type="button"
            disabled={saving}
            onClick={() => void submitIdentity()}
            className="rounded-lg bg-[hsl(24,95%,48%)] px-3 py-2 text-xs font-bold text-white disabled:opacity-60"
          >
            {t("beauty.submitIdentity", { defaultValue: "Submit identity" })}
          </button>
        </div>

        <div className="rounded-xl border border-[hsl(350,20%,88%)] bg-white p-3 space-y-2">
          <p className="text-sm font-extrabold">
            {t("beauty.payoutsTitle", { defaultValue: "Payouts" })}
          </p>
          <p className="text-xs text-muted-foreground">
            {t("beauty.payoutsBody", {
              defaultValue: "Connect Stripe to receive card payments for appointments and deposits.",
            })}
          </p>
          <StripeConnectPanel />
        </div>

        {message && <p className="text-xs font-semibold text-[hsl(350,45%,35%)]">{message}</p>}
        <button
          type="button"
          disabled={saving}
          onClick={() => void save()}
          className="rounded-xl bg-[hsl(350,45%,38%)] px-4 py-2.5 text-sm font-bold text-white"
        >
          {t("beauty.save")}
        </button>
      </div>
    </div>
  );
}
