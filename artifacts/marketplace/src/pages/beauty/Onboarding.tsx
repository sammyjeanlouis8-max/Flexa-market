import { useEffect, useState } from "react";
import { Link } from "wouter";
import { useTranslation } from "react-i18next";
import { useAuth } from "@/contexts/auth";
import { BeautyPageGate } from "@/components/beauty/BeautyPageGate";
import { BeautyNotice, BeautyShell } from "@/components/beauty/BeautyShell";
import { WasabiPhotoField } from "@/components/media/WasabiPhotoField";
import {
  createBeautyBusiness,
  createBeautyPortfolioItem,
  createBeautyProfessional,
  createBeautyService,
  fetchMyBeautyBusinesses,
  updateBeautyHours,
  updateMyBeautyBusiness,
  type BeautyBusiness,
} from "@/lib/beautyApi";
import { BEAUTY_PRIMARY_CATEGORIES } from "@/lib/beautyCategoriesCatalog";
import { SUPPORTED_COUNTRIES } from "@/lib/countries";
import { cn } from "@/lib/utils";

const DRAFT_KEY = "seduire_beauty_onboarding_draft";
const TOTAL_STEPS = 6;

type Draft = {
  businessId?: number;
  step: number;
  name: string;
  businessType: string;
  description: string;
  phone: string;
  whatsapp: string;
  email: string;
  country: string;
  region: string;
  city: string;
  streetAddress: string;
  showPublicAddress: boolean;
  homeServiceAvailable: boolean;
  /** at_business | at_customer | both */
  deliveryMode: string;
  categorySlugs: string[];
  termsAccepted: boolean;
  serviceName: string;
  servicePrice: string;
  serviceDuration: string;
  professionalName: string;
  logoUrl: string;
  coverUrl: string;
  galleryUrls: string[];
  latitude: string;
  longitude: string;
};

const emptyDraft = (country = ""): Draft => ({
  step: 1,
  name: "",
  businessType: "beauty_studio",
  description: "",
  phone: "",
  whatsapp: "",
  email: "",
  country,
  region: "",
  city: "",
  streetAddress: "",
  showPublicAddress: true,
  homeServiceAvailable: false,
  deliveryMode: "at_business",
  categorySlugs: ["beauty-studio"],
  termsAccepted: false,
  serviceName: "",
  servicePrice: "",
  serviceDuration: "60",
  professionalName: "",
  logoUrl: "",
  coverUrl: "",
  galleryUrls: [],
  latitude: "",
  longitude: "",
});

export default function BeautyOnboarding() {
  return (
    <BeautyPageGate requireAuth>
      <BeautyShell
        title="Register"
        subtitle="6-step setup"
      >
        <OnboardingBody />
      </BeautyShell>
    </BeautyPageGate>
  );
}

function OnboardingBody() {
  const { t } = useTranslation();
  const { user } = useAuth();
  const [draft, setDraft] = useState<Draft>(() => {
    try {
      const raw = localStorage.getItem(DRAFT_KEY);
      if (raw) {
        const parsed = JSON.parse(raw) as Partial<Draft> & { staffName?: string };
        const merged = { ...emptyDraft(user?.country || ""), ...parsed };
        if (!merged.professionalName && parsed.staffName) {
          merged.professionalName = parsed.staffName;
        }
        if (!merged.country) merged.country = user?.country || "";
        if (!merged.deliveryMode) {
          merged.deliveryMode = merged.homeServiceAvailable ? "both" : "at_business";
        }
        // Map legacy mobile business types onto public types + delivery mode
        if (merged.businessType === "mobile_beauty" || merged.businessType === "mobile_barber") {
          merged.deliveryMode = merged.deliveryMode === "at_business" ? "both" : merged.deliveryMode;
          merged.homeServiceAvailable = true;
          merged.businessType = merged.businessType === "mobile_barber" ? "barbershop" : "beauty_studio";
        }
        if (merged.businessType === "independent_barber") merged.businessType = "independent_beauty";
        merged.categorySlugs = (merged.categorySlugs || []).filter((s) => s !== "mobile-beauty");
        if (!merged.categorySlugs.length) merged.categorySlugs = ["beauty-studio"];
        return merged;
      }
    } catch {
      /* ignore */
    }
    return emptyDraft(user?.country || "");
  });
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [existing, setExisting] = useState<BeautyBusiness[]>([]);
  const [geoBusy, setGeoBusy] = useState(false);

  useEffect(() => {
    fetchMyBeautyBusinesses()
      .then(setExisting)
      .catch(() => setExisting([]));
  }, []);

  useEffect(() => {
    try {
      localStorage.setItem(DRAFT_KEY, JSON.stringify(draft));
    } catch {
      /* ignore */
    }
  }, [draft]);

  function patch(partial: Partial<Draft>) {
    setDraft((d) => ({ ...d, ...partial }));
  }

  function useCurrentLocation() {
    if (!navigator.geolocation) {
      setError(t("beauty.geoUnavailable", { defaultValue: "Location is not available on this device. Enter your address manually." }));
      return;
    }
    setGeoBusy(true);
    setError(null);
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        // Coordinates are stored internally only — never shown as editable fields.
        patch({
          latitude: pos.coords.latitude.toFixed(6),
          longitude: pos.coords.longitude.toFixed(6),
        });
        setGeoBusy(false);
      },
      () => {
        setGeoBusy(false);
        setError(
          t("beauty.geoDenied", {
            defaultValue: "Could not detect location. Enter your address manually.",
          }),
        );
      },
      { enableHighAccuracy: true, timeout: 12000 },
    );
  }

  function parseOptionalCoord(raw: string, label: string): number | null {
    const trimmed = raw.trim();
    if (!trimmed) return null;
    const n = Number(trimmed);
    if (!Number.isFinite(n)) {
      throw new Error(
        t("beauty.invalidCoordinate", { defaultValue: `Invalid ${label}.` }),
      );
    }
    return n;
  }

  async function saveDraftRemote(): Promise<number> {
    setSaving(true);
    setError(null);
    try {
      if (draft.name.trim().length < 2 || !draft.country || !draft.city) {
        throw new Error(t("beauty.completeRequiredFields", { defaultValue: "Please complete required fields." }));
      }
      const latitude = parseOptionalCoord(draft.latitude, "latitude");
      const longitude = parseOptionalCoord(draft.longitude, "longitude");
      const deliveryMode =
        draft.deliveryMode === "at_customer" || draft.deliveryMode === "both"
          ? draft.deliveryMode
          : draft.homeServiceAvailable
            ? "both"
            : "at_business";
      const offersMobile = deliveryMode === "at_customer" || deliveryMode === "both";
      const payload = {
        name: draft.name.trim(),
        businessType: draft.businessType,
        description: draft.description,
        phone: draft.phone || null,
        whatsapp: draft.whatsapp || null,
        email: draft.email || null,
        country: draft.country,
        region: draft.region || null,
        city: draft.city,
        streetAddress: draft.streetAddress,
        showPublicAddress: draft.showPublicAddress,
        homeServiceAvailable: offersMobile,
        serviceLocationMode: deliveryMode,
        categorySlugs: draft.categorySlugs.filter((s) => s !== "mobile-beauty"),
        onboardingStep: draft.step,
        termsAccepted: draft.termsAccepted,
        logoUrl: draft.logoUrl || null,
        coverUrl: draft.coverUrl || null,
        latitude,
        longitude,
        ownerName: draft.professionalName.trim() || undefined,
        professionalName: draft.professionalName.trim() || undefined,
      };

      let businessId = draft.businessId;
      if (!businessId) {
        const created = await createBeautyBusiness(payload);
        businessId = created.id;
        patch({ businessId });
      } else {
        await updateMyBeautyBusiness(businessId, payload);
      }
      setMessage(t("beauty.draftSaved"));
      return businessId;
    } catch (e) {
      const msg = e instanceof Error ? e.message : t("beauty.loadError");
      setError(msg);
      throw e instanceof Error ? e : new Error(msg);
    } finally {
      setSaving(false);
    }
  }

  async function goNext() {
    setError(null);
    if (draft.step === 1) {
      if (draft.name.trim().length < 2) {
        setError(t("beauty.fieldRequired"));
        return;
      }
    }
    if (draft.step === 2) {
      if (!draft.country || !draft.city) {
        setError(t("beauty.fieldRequired"));
        return;
      }
    }
    try {
      await saveDraftRemote();
      if (draft.step < TOTAL_STEPS) patch({ step: draft.step + 1 });
    } catch {
      /* error already set */
    }
  }

  async function submitForReview() {
    if (!draft.termsAccepted) {
      setError(t("beauty.fieldRequired"));
      return;
    }
    setSaving(true);
    setError(null);
    try {
      const businessId = await saveDraftRemote();
      if (!businessId) throw new Error(t("beauty.fieldRequired"));

      if (draft.step >= 3) {
        await updateBeautyHours(businessId, Array.from({ length: 7 }, (_, weekday) => ({
          weekday,
          isClosed: weekday === 0,
          openTime: "09:00",
          closeTime: "18:00",
        })));
      }
      if (draft.serviceName.trim()) {
        const price = Number(draft.servicePrice);
        if (!Number.isFinite(price) || price < 0) {
          throw new Error("invalidPrice");
        }
        await createBeautyService(businessId, {
          name: draft.serviceName.trim(),
          priceMinor: Math.round(price * 100),
          durationMinutes: Number(draft.serviceDuration) || 60,
          currency: "USD",
          serviceLocation: draft.homeServiceAvailable ? "both" : "at_business",
        });
      }
      if (draft.professionalName.trim()) {
        await createBeautyProfessional(businessId, {
          fullName: draft.professionalName.trim(),
          role: "stylist",
        });
      }
      for (const url of draft.galleryUrls.slice(0, 12)) {
        if (!url) continue;
        await createBeautyPortfolioItem(businessId, {
          mediaUrl: url,
          imageUrl: url,
          status: "published",
        }).catch(() => undefined);
      }

      await updateMyBeautyBusiness(businessId, {
        submit: true,
        onboardingStep: TOTAL_STEPS,
        termsAccepted: true,
        phone: draft.phone || undefined,
        name: draft.name.trim(),
        city: draft.city,
        country: draft.country,
        logoUrl: draft.logoUrl || undefined,
        coverUrl: draft.coverUrl || undefined,
        latitude: draft.latitude.trim() ? Number(draft.latitude) : undefined,
        longitude: draft.longitude.trim() ? Number(draft.longitude) : undefined,
      });
      localStorage.removeItem(DRAFT_KEY);
      window.location.assign(`/beauty/center/${businessId}`);
    } catch (e) {
      const msg = e instanceof Error ? e.message : t("beauty.loadError");
      setError(
        msg === "invalidPrice"
          ? t("beauty.invalidPrice", { defaultValue: "Enter a valid non-negative price." })
          : msg,
      );
    } finally {
      setSaving(false);
    }
  }

  const stepTitles = [
    t("beauty.stepBasics"),
    t("beauty.stepLocation"),
    t("beauty.stepHours"),
    t("beauty.stepServices"),
    t("beauty.stepStaff"),
    t("beauty.stepReview"),
  ];

  const photoBtnPrimary = "bg-[hsl(350,45%,38%)] text-white";
  const photoBtnOutline = "border border-[hsl(350,20%,88%)] bg-white text-[hsl(350,45%,30%)]";

  return (
    <div className="space-y-4">
      <BeautyNotice>{t("beauty.privacyNotice")}</BeautyNotice>

      {existing.length > 0 && (
        <div className="rounded-xl border border-[hsl(350,20%,88%)] bg-white p-3 text-sm">
          <p className="font-semibold">{t("beauty.centerTitle")}</p>
          <ul className="mt-2 space-y-1">
            {existing.map((b) => (
              <li key={b.id}>
                <Link href={`/beauty/center/${b.id}`} className="text-[hsl(350,45%,40%)] font-semibold">
                  {b.name} · {b.status}
                </Link>
              </li>
            ))}
          </ul>
        </div>
      )}

      <div>
        <p className="text-xs font-semibold text-[hsl(350,30%,40%)]">
          {t("beauty.stepOf", { current: draft.step, total: TOTAL_STEPS })} · {stepTitles[draft.step - 1]}
        </p>
        <div className="mt-2 flex gap-1">
          {Array.from({ length: TOTAL_STEPS }, (_, i) => (
            <div
              key={i}
              className={cn(
                "h-1 flex-1 rounded-full",
                i < draft.step ? "bg-[hsl(350,45%,42%)]" : "bg-[hsl(350,20%,88%)]",
              )}
            />
          ))}
        </div>
      </div>

      {draft.step === 1 && (
        <div className="space-y-3">
          <Field label={t("beauty.businessName")} value={draft.name} onChange={(v) => patch({ name: v })} required />
          <label className="block space-y-1 text-sm">
            <span className="font-semibold">{t("beauty.businessType")}</span>
            <select
              value={draft.businessType}
              onChange={(e) => patch({ businessType: e.target.value })}
              className="w-full rounded-xl border border-[hsl(350,20%,88%)] px-3 py-2.5"
            >
              <option value="beauty_studio">{t("beauty.typeSalon", { defaultValue: "Beauty salon" })}</option>
              <option value="barbershop">{t("beauty.typeBarbershop", { defaultValue: "Barbershop" })}</option>
              <option value="independent_beauty">{t("beauty.typeIndependent", { defaultValue: "Independent professional" })}</option>
            </select>
          </label>
          <div className="space-y-2">
            <p className="text-sm font-semibold">
              {t("beauty.categoriesSelect", { defaultValue: "Categories (select all that apply)" })}
            </p>
            <div className="flex flex-wrap gap-2">
              {BEAUTY_PRIMARY_CATEGORIES.filter((cat) => !cat.mobileDelivery).map((cat) => {
                const active = draft.categorySlugs.includes(cat.slug);
                return (
                  <button
                    key={cat.slug}
                    type="button"
                    onClick={() => {
                      const next = active
                        ? draft.categorySlugs.filter((s) => s !== cat.slug)
                        : [...draft.categorySlugs, cat.slug];
                      patch({
                        categorySlugs: next.length ? next.slice(0, 12) : draft.categorySlugs,
                      });
                    }}
                    className={cn(
                      "rounded-full border px-3 py-1.5 text-xs font-bold",
                      active
                        ? "border-[hsl(350,45%,38%)] bg-[hsl(350,45%,38%)] text-white"
                        : "border-[hsl(350,20%,88%)] bg-white text-[hsl(350,20%,20%)]",
                    )}
                  >
                    {t(cat.labelKey, { defaultValue: cat.slug })}
                  </button>
                );
              })}
            </div>
          </div>
          <label className="block space-y-1 text-sm">
            <span className="font-semibold">{t("beauty.deliveryMode", { defaultValue: "Service delivery" })}</span>
            <select
              value={draft.deliveryMode}
              onChange={(e) => {
                const deliveryMode = e.target.value;
                patch({
                  deliveryMode,
                  homeServiceAvailable: deliveryMode === "at_customer" || deliveryMode === "both",
                });
              }}
              className="w-full rounded-xl border border-[hsl(350,20%,88%)] px-3 py-2.5"
            >
              <option value="at_business">{t("beauty.deliveryAtBusiness", { defaultValue: "At the establishment" })}</option>
              <option value="at_customer">{t("beauty.deliveryAtCustomer", { defaultValue: "At the customer’s location" })}</option>
              <option value="both">{t("beauty.deliveryBoth", { defaultValue: "Both" })}</option>
            </select>
          </label>
          <Field label={t("beauty.description")} value={draft.description} onChange={(v) => patch({ description: v })} multiline />
          <Field label={t("beauty.phone")} value={draft.phone} onChange={(v) => patch({ phone: v })} />
          <Field label={t("beauty.whatsapp")} value={draft.whatsapp} onChange={(v) => patch({ whatsapp: v })} />
          <Field label={t("beauty.email")} value={draft.email} onChange={(v) => patch({ email: v })} />
          <WasabiPhotoField
            value={draft.logoUrl ? [draft.logoUrl] : []}
            onChange={(urls) => patch({ logoUrl: urls[0] || "" })}
            max={1}
            label={t("beauty.logo", { defaultValue: "Logo" })}
            primaryClassName={photoBtnPrimary}
            outlineClassName={photoBtnOutline}
          />
          <WasabiPhotoField
            value={draft.coverUrl ? [draft.coverUrl] : []}
            onChange={(urls) => patch({ coverUrl: urls[0] || "" })}
            max={1}
            label={t("beauty.cover", { defaultValue: "Cover photo" })}
            primaryClassName={photoBtnPrimary}
            outlineClassName={photoBtnOutline}
          />
          <WasabiPhotoField
            value={draft.galleryUrls}
            onChange={(urls) => patch({ galleryUrls: urls })}
            max={8}
            label={t("beauty.gallery", { defaultValue: "Gallery / portfolio photos" })}
            primaryClassName={photoBtnPrimary}
            outlineClassName={photoBtnOutline}
          />
        </div>
      )}

      {draft.step === 2 && (
        <div className="space-y-3">
          <label className="block space-y-1 text-sm">
            <span className="font-semibold">{t("beauty.country")} *</span>
            <select
              value={draft.country}
              onChange={(e) => patch({ country: e.target.value })}
              className="w-full rounded-xl border border-[hsl(350,20%,88%)] px-3 py-2.5"
            >
              <option value="">—</option>
              {SUPPORTED_COUNTRIES.map((c) => (
                <option key={c} value={c}>{c}</option>
              ))}
            </select>
          </label>
          <Field label={t("beauty.city")} value={draft.city} onChange={(v) => patch({ city: v })} required />
          <Field label={t("beauty.region")} value={draft.region} onChange={(v) => patch({ region: v })} />
          <Field label={t("beauty.streetAddress")} value={draft.streetAddress} onChange={(v) => patch({ streetAddress: v })} />
          <button
            type="button"
            onClick={useCurrentLocation}
            disabled={geoBusy}
            className="rounded-xl border border-[hsl(350,20%,88%)] bg-white px-3 py-2 text-xs font-bold"
          >
            {geoBusy
              ? t("common.loading", { defaultValue: "Loading…" })
              : t("beauty.useCurrentLocation", { defaultValue: "Use current location" })}
          </button>
          {(draft.latitude && draft.longitude) ? (
            <p className="text-xs font-semibold text-[hsl(350,45%,35%)]">
              {t("beauty.addressConfirmed", { defaultValue: "Address saved" })}
            </p>
          ) : (
            <p className="text-xs text-muted-foreground">
              {t("beauty.locationHint", {
                defaultValue: "We use your address to place your business on the map. Coordinates stay private.",
              })}
            </p>
          )}
          <label className="flex items-center gap-2 text-sm">
            <input
              type="checkbox"
              checked={draft.showPublicAddress}
              onChange={(e) => patch({ showPublicAddress: e.target.checked })}
            />
            {t("beauty.showPublicAddress")}
          </label>
        </div>
      )}

      {draft.step === 3 && (
        <div className="rounded-xl border border-[hsl(350,20%,88%)] bg-white p-4 text-sm text-muted-foreground">
          {t("beauty.stepHoursBody")}
          <p className="mt-2 font-medium text-foreground">Default: Mon–Sat 09:00–18:00 · Sun closed</p>
          <p className="mt-1 text-xs">{t("beauty.centerSettings")} — editable after submit.</p>
        </div>
      )}

      {draft.step === 4 && (
        <div className="space-y-3">
          <Field label={t("beauty.services")} value={draft.serviceName} onChange={(v) => patch({ serviceName: v })} />
          <Field label="Price (USD)" value={draft.servicePrice} onChange={(v) => patch({ servicePrice: v })} />
          <Field label={t("beauty.durationMin", { min: "…" })} value={draft.serviceDuration} onChange={(v) => patch({ serviceDuration: v })} />
        </div>
      )}

      {draft.step === 5 && (
        <div className="space-y-3">
          <Field
            label={t("beauty.professionalName", { defaultValue: t("beauty.professionals") })}
            value={draft.professionalName}
            onChange={(v) => patch({ professionalName: v })}
          />
          <p className="text-xs text-muted-foreground">{t("beauty.stepStaffBody")}</p>
        </div>
      )}

      {draft.step === 6 && (
        <div className="space-y-3 rounded-2xl border border-[hsl(350,20%,88%)] bg-white p-4 text-sm">
          <p><strong>{draft.name}</strong> · {draft.businessType} · {draft.deliveryMode}</p>
          <p className="text-muted-foreground">{[draft.city, draft.country].filter(Boolean).join(", ")}</p>
          <p className="text-muted-foreground">{draft.description}</p>
          {(draft.logoUrl || draft.coverUrl || draft.galleryUrls.length > 0) && (
            <p className="text-xs text-muted-foreground">
              {[
                draft.logoUrl ? "logo" : null,
                draft.coverUrl ? "cover" : null,
                draft.galleryUrls.length ? `${draft.galleryUrls.length} gallery` : null,
              ].filter(Boolean).join(" · ")}
            </p>
          )}
          <label className="flex items-start gap-2 pt-2">
            <input
              type="checkbox"
              checked={draft.termsAccepted}
              onChange={(e) => patch({ termsAccepted: e.target.checked })}
              className="mt-0.5"
            />
            <span>{t("beauty.termsAccept")}</span>
          </label>
        </div>
      )}

      {message && <p className="text-xs font-semibold text-[hsl(350,45%,35%)]">{message}</p>}
      {error && <p className="text-xs font-semibold text-[hsl(0,55%,40%)]">{error}</p>}

      <div className="flex flex-wrap gap-2">
        {draft.step > 1 && (
          <button
            type="button"
            onClick={() => patch({ step: draft.step - 1 })}
            className="rounded-xl border border-[hsl(350,20%,88%)] bg-white px-4 py-3 text-sm font-bold"
          >
            {t("beauty.back")}
          </button>
        )}
        <button
          type="button"
          onClick={() => void saveDraftRemote().catch(() => undefined)}
          disabled={saving}
          className="rounded-xl border border-[hsl(350,20%,88%)] bg-white px-4 py-3 text-sm font-bold"
        >
          {t("beauty.saveDraft")}
        </button>
        {draft.step < TOTAL_STEPS ? (
          <button
            type="button"
            onClick={() => void goNext()}
            disabled={saving}
            className="flex-1 rounded-xl bg-[hsl(350,45%,38%)] px-4 py-3 text-sm font-extrabold text-white"
          >
            {t("beauty.continue")}
          </button>
        ) : (
          <button
            type="button"
            onClick={() => void submitForReview()}
            disabled={saving}
            className="flex-1 rounded-xl bg-[hsl(350,45%,38%)] px-4 py-3 text-sm font-extrabold text-white"
          >
            {t("beauty.submitForReview")}
          </button>
        )}
      </div>
    </div>
  );
}

function Field({
  label,
  value,
  onChange,
  required,
  multiline,
}: {
  label: string;
  value: string;
  onChange: (v: string) => void;
  required?: boolean;
  multiline?: boolean;
}) {
  return (
    <label className="block space-y-1 text-sm">
      <span className="font-semibold">
        {label}
        {required ? " *" : ""}
      </span>
      {multiline ? (
        <textarea
          value={value}
          onChange={(e) => onChange(e.target.value)}
          className="w-full rounded-xl border border-[hsl(350,20%,88%)] px-3 py-2.5"
          rows={3}
        />
      ) : (
        <input
          value={value}
          onChange={(e) => onChange(e.target.value)}
          className="w-full rounded-xl border border-[hsl(350,20%,88%)] px-3 py-2.5"
        />
      )}
    </label>
  );
}
