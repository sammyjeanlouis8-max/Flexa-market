import { useEffect, useState } from "react";
import { Link } from "wouter";
import { useTranslation } from "react-i18next";
import { useAuth } from "@/contexts/auth";
import { ServicesPageGate } from "@/components/services/ServicesPageGate";
import { ServicesNotice, ServicesShell } from "@/components/services/ServicesShell";
import { WasabiPhotoField } from "@/components/media/WasabiPhotoField";
import {
  createServicesBusiness,
  createServicesProfessional,
  createServicesOffering,
  fetchMyServicesBusinesses,
  updateServicesHours,
  updateMyServicesBusiness,
  type ServicesBusiness,
} from "@/lib/servicesApi";
import { SERVICES_PRIMARY_CATEGORIES, domainFromCategorySlugs } from "@/lib/servicesCategoriesCatalog";
import { ServicesDynamicForm } from "@/components/services/ServicesDynamicForm";
import { SUPPORTED_COUNTRIES } from "@/lib/countries";
import { cn } from "@/lib/utils";

const DRAFT_KEY = "flexa_services_onboarding_draft";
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
  serviceRadiusKm: string;
  logoUrl: string;
  categorySlugs: string[];
  categoryQuery: string;
  providerAttributes: Record<string, unknown>;
  publishAttributes: Record<string, unknown>;
  termsAccepted: boolean;
  serviceName: string;
  servicePrice: string;
  serviceDuration: string;
  serviceImageUrl: string;
  staffName: string;
};

const emptyDraft = (country = ""): Draft => ({
  step: 1,
  name: "",
  businessType: "independent_professional",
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
  serviceRadiusKm: "25",
  logoUrl: "",
  categorySlugs: [],
  categoryQuery: "",
  providerAttributes: {},
  publishAttributes: {},
  termsAccepted: false,
  serviceName: "",
  servicePrice: "",
  serviceDuration: "60",
  serviceImageUrl: "",
  staffName: "",
});

export default function ServicesOnboarding() {
  return (
    <ServicesPageGate requireAuth>
      <ServicesShell
        title="Become a Service Provider"
        subtitle="Create your professional profile, showcase your expertise, and connect with customers."
      >
        <OnboardingBody />
      </ServicesShell>
    </ServicesPageGate>
  );
}

function OnboardingBody() {
  const { t } = useTranslation();
  const { user } = useAuth();
  const [draft, setDraft] = useState<Draft>(() => {
    try {
      const raw = localStorage.getItem(DRAFT_KEY);
      if (raw) return { ...emptyDraft(user?.country || ""), ...JSON.parse(raw) };
    } catch {
      /* ignore */
    }
    return emptyDraft(user?.country || "");
  });
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [existing, setExisting] = useState<ServicesBusiness[]>([]);

  useEffect(() => {
    fetchMyServicesBusinesses()
      .then((list) => {
        setExisting(list);
        // Continue an existing draft (e.g. Nova Code) instead of starting over.
        if (!draft.businessId && list.length) {
          const cont =
            list.find((b) => ["draft", "additional_info_required", "rejected"].includes(String(b.status)))
            || list[0];
          if (cont?.id) {
            window.location.replace(`/services/center/${cont.id}`);
          }
        }
      })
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

  async function saveDraftRemote() {
    setSaving(true);
    setError(null);
    try {
      let businessId = draft.businessId;
      if (!businessId) {
        const serviceDomain = domainFromCategorySlugs(draft.categorySlugs);
        const isDigitalOnly = serviceDomain === "digital";
        if (draft.name.trim().length < 2 || !draft.country || (!isDigitalOnly && !draft.city)) {
          throw new Error(t("services.completeRequiredFields", { defaultValue: "Please complete required fields." }));
        }
        const offersMobile =
          !isDigitalOnly &&
          (draft.homeServiceAvailable || draft.businessType === "mobile_service_provider");
        if (!draft.categorySlugs.length) {
          throw new Error(t("services.categoryRequired", { defaultValue: "Select at least one official category." }));
        }
        const created = await createServicesBusiness({
          name: draft.name.trim(),
          businessType: draft.businessType,
          description: draft.description,
          phone: draft.phone || null,
          whatsapp: draft.whatsapp || null,
          email: draft.email || null,
          country: draft.country,
          region: isDigitalOnly ? null : draft.region || null,
          city: isDigitalOnly ? "" : draft.city,
          streetAddress: isDigitalOnly ? "" : draft.streetAddress,
          showPublicAddress: isDigitalOnly ? false : draft.showPublicAddress,
          homeServiceAvailable: offersMobile,
          serviceLocationMode: isDigitalOnly ? "remote" : offersMobile ? "both" : "at_business",
          serviceDomain,
          domain: serviceDomain,
          serviceRadiusKm: Math.max(1, Math.min(200, Math.floor(Number(draft.serviceRadiusKm) || 25))),
          logoUrl: draft.logoUrl || null,
          categorySlugs: draft.categorySlugs,
          categoryAttributes: draft.providerAttributes,
          requireCategoryForm: Object.keys(draft.providerAttributes).length > 0,
          onboardingStep: draft.step,
          termsAccepted: draft.termsAccepted,
        });
        businessId = created.id;
        patch({ businessId });
      } else {
        const serviceDomain = domainFromCategorySlugs(draft.categorySlugs);
        const isDigitalOnly = serviceDomain === "digital";
        const offersMobile =
          !isDigitalOnly &&
          (draft.homeServiceAvailable || draft.businessType === "mobile_service_provider");
        await updateMyServicesBusiness(businessId, {
          name: draft.name.trim(),
          businessType: draft.businessType,
          description: draft.description,
          phone: draft.phone || null,
          whatsapp: draft.whatsapp || null,
          email: draft.email || null,
          country: draft.country,
          region: isDigitalOnly ? null : draft.region || null,
          city: isDigitalOnly ? "" : draft.city,
          streetAddress: isDigitalOnly ? "" : draft.streetAddress,
          showPublicAddress: isDigitalOnly ? false : draft.showPublicAddress,
          homeServiceAvailable: offersMobile,
          serviceLocationMode: isDigitalOnly ? "remote" : offersMobile ? "both" : "at_business",
          serviceDomain,
          domain: serviceDomain,
          serviceRadiusKm: Math.max(1, Math.min(200, Math.floor(Number(draft.serviceRadiusKm) || 25))),
          logoUrl: draft.logoUrl || null,
          categorySlugs: draft.categorySlugs,
          onboardingStep: draft.step,
          termsAccepted: draft.termsAccepted,
        });
      }
      setMessage(t("services.draftSaved"));
    } catch (e) {
      setError(e instanceof Error ? e.message : t("services.loadError"));
    } finally {
      setSaving(false);
    }
  }

  async function goNext() {
    setError(null);
    if (draft.step === 1) {
      if (draft.name.trim().length < 2) {
        setError(t("services.fieldRequired"));
        return;
      }
      if (!draft.categorySlugs.length) {
        setError(t("services.categoryRequired", { defaultValue: "Select at least one official category." }));
        return;
      }
    }
    if (draft.step === 2) {
      const domain = domainFromCategorySlugs(draft.categorySlugs);
      if (!draft.country || (domain !== "digital" && !draft.city)) {
        setError(t("services.fieldRequired"));
        return;
      }
    }
    await saveDraftRemote();
    if (draft.step < TOTAL_STEPS) patch({ step: draft.step + 1 });
  }

  async function submitForReview() {
    if (!draft.termsAccepted) {
      setError(t("services.fieldRequired"));
      return;
    }
    setSaving(true);
    setError(null);
    try {
      await saveDraftRemote();
      let businessId = draft.businessId;
      if (!businessId) throw new Error(t("services.fieldRequired"));

      if (draft.step >= 3 && businessId) {
        await updateServicesHours(businessId, Array.from({ length: 7 }, (_, weekday) => ({
          weekday,
          isClosed: weekday === 0,
          openTime: "09:00",
          closeTime: "18:00",
        })));
      }
      if (draft.serviceName.trim() && businessId) {
        if (!draft.serviceImageUrl) {
          throw new Error(
            t("services.serviceImageRequired", {
              defaultValue: "A service image is required before publishing.",
            }),
          );
        }
        const price = Number(draft.servicePrice) || 0;
        const primarySlug = draft.categorySlugs[0] || "";
        const publishAttrs = {
          ...draft.publishAttributes,
          title: draft.serviceName.trim(),
          ...(draft.publishAttributes.pricingModel
            ? {}
            : { pricingModel: "fixed", currency: draft.publishAttributes.currency || "USD", priceMinor: Math.round(price * 100) }),
        };
        await createServicesOffering(businessId, {
          name: draft.serviceName.trim(),
          priceMinor: Math.round(price * 100),
          durationMinutes: Number(draft.serviceDuration) || 60,
          currency: String(publishAttrs.currency || "USD"),
          imageUrl: draft.serviceImageUrl,
          serviceLocation: draft.homeServiceAvailable ? "both" : "at_business",
          status: "active",
          categorySlug: primarySlug || undefined,
          categoryAttributes: publishAttrs,
          requireCategoryForm: Boolean(primarySlug),
        });
      }
      if (draft.staffName.trim() && businessId) {
        await createServicesProfessional(businessId, {
          fullName: draft.staffName.trim(),
          role: "professional",
        });
      }

      await updateMyServicesBusiness(businessId, {
        submit: true,
        onboardingStep: TOTAL_STEPS,
        termsAccepted: true,
        phone: draft.phone || undefined,
        name: draft.name.trim(),
        city: draft.city,
        country: draft.country,
      });
      localStorage.removeItem(DRAFT_KEY);
      window.location.assign(`/services/center/${businessId}`);
    } catch (e) {
      setError(e instanceof Error ? e.message : t("services.loadError"));
    } finally {
      setSaving(false);
    }
  }

  const stepTitles = [
    t("services.stepBasics"),
    t("services.stepLocation"),
    t("services.stepHours"),
    t("services.stepServices"),
    t("services.stepStaff"),
    t("services.stepReview"),
  ];

  return (
    <div className="space-y-4">
      <ServicesNotice>{t("services.privacyNotice")}</ServicesNotice>

      {existing.length > 0 && (
        <div className="rounded-xl border border-[hsl(152,20%,88%)] bg-white p-3 text-sm">
          <p className="font-semibold">{t("services.centerTitle")}</p>
          <ul className="mt-2 space-y-1">
            {existing.map((b) => (
              <li key={b.id}>
                <Link href={`/services/center/${b.id}`} className="text-[hsl(152,45%,40%)] font-semibold">
                  {b.name} · {b.status}
                </Link>
              </li>
            ))}
          </ul>
        </div>
      )}

      <div>
        <p className="text-xs font-semibold text-[hsl(152,30%,40%)]">
          {t("services.stepOf", { current: draft.step, total: TOTAL_STEPS })} · {stepTitles[draft.step - 1]}
        </p>
        <div className="mt-2 flex gap-1">
          {Array.from({ length: TOTAL_STEPS }, (_, i) => (
            <div
              key={i}
              className={cn(
                "h-1 flex-1 rounded-full",
                i < draft.step ? "bg-[hsl(152,45%,42%)]" : "bg-[hsl(152,20%,88%)]",
              )}
            />
          ))}
        </div>
      </div>

      {draft.step === 1 && (
        <div className="space-y-3">
          <Field label={t("services.businessName")} value={draft.name} onChange={(v) => patch({ name: v })} required />
          <label className="block space-y-1 text-sm">
            <span className="font-semibold">{t("services.businessType")}</span>
            <select
              value={draft.businessType}
              onChange={(e) => patch({ businessType: e.target.value })}
              className="w-full rounded-xl border border-[hsl(152,20%,88%)] px-3 py-2.5"
            >
              <option value="service_company">{t("services.typeServiceCompany", { defaultValue: "Service Company" })}</option>
              <option value="independent_professional">{t("services.typeIndependentProfessional", { defaultValue: "Independent Professional" })}</option>
              <option value="mobile_service_provider">{t("services.typeMobileServiceProvider", { defaultValue: "Mobile Service Provider" })}</option>
              <option value="repair_maintenance_shop">{t("services.typeRepairMaintenanceShop", { defaultValue: "Repair & Maintenance Shop" })}</option>
              <option value="digital_agency">{t("services.typeDigitalAgency", { defaultValue: "Digital Agency" })}</option>
              <option value="freelancer">{t("services.typeFreelancer", { defaultValue: "Freelancer" })}</option>
            </select>
          </label>
          <div className="space-y-2">
            <p className="text-sm font-semibold">
              {t("services.categoriesSelect", { defaultValue: "Categories (select all that apply)" })} *
            </p>
            <input
              type="search"
              value={draft.categoryQuery || ""}
              onChange={(e) => patch({ categoryQuery: e.target.value })}
              placeholder={t("services.searchCategory", { defaultValue: "Search category…" })}
              className="w-full rounded-xl border border-[hsl(152,20%,88%)] px-3 py-2.5 text-sm"
              data-testid="services-onboarding-category-search"
            />
            <div className="flex flex-wrap gap-2">
              {SERVICES_PRIMARY_CATEGORIES.filter((cat) => {
                const q = (draft.categoryQuery || "").trim().toLowerCase();
                if (!q) return true;
                const label = t(cat.labelKey, { defaultValue: cat.slug }).toLowerCase();
                return label.includes(q) || cat.slug.includes(q);
              }).map((cat) => {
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
                        categorySlugs: next.slice(0, 12),
                        providerAttributes: next[0] === draft.categorySlugs[0] ? draft.providerAttributes : {},
                      });
                    }}
                    className={cn(
                      "rounded-full border px-3 py-1.5 text-xs font-bold",
                      active
                        ? "border-[hsl(152,45%,38%)] bg-[hsl(152,45%,38%)] text-white"
                        : "border-[hsl(152,20%,88%)] bg-white text-[hsl(152,20%,20%)]",
                    )}
                  >
                    {t(cat.labelKey, { defaultValue: cat.slug })}
                  </button>
                );
              })}
            </div>
            {draft.categorySlugs[0] ? (
              <ServicesDynamicForm
                categorySlug={draft.categorySlugs[0]}
                purpose="provider"
                values={draft.providerAttributes}
                onChange={(providerAttributes) => patch({ providerAttributes })}
              />
            ) : null}
          </div>
          <WasabiPhotoField
            value={draft.logoUrl ? [draft.logoUrl] : []}
            onChange={(urls) => patch({ logoUrl: urls[0] || "" })}
            max={1}
            label={t("services.businessLogo", { defaultValue: "Business / profile photo" })}
            primaryClassName="bg-[hsl(152,45%,38%)] text-white"
            outlineClassName="border border-[hsl(152,20%,88%)] bg-white text-[hsl(152,45%,28%)]"
          />
          <Field label={t("services.description")} value={draft.description} onChange={(v) => patch({ description: v })} multiline />
          <Field label={t("services.phone")} value={draft.phone} onChange={(v) => patch({ phone: v })} />
          <Field label={t("services.whatsapp")} value={draft.whatsapp} onChange={(v) => patch({ whatsapp: v })} />
          <Field label={t("services.email")} value={draft.email} onChange={(v) => patch({ email: v })} />
        </div>
      )}

      {draft.step === 2 && (
        <div className="space-y-3">
          <label className="block space-y-1 text-sm">
            <span className="font-semibold">{t("services.country")} *</span>
            <select
              value={draft.country}
              onChange={(e) => patch({ country: e.target.value })}
              className="w-full rounded-xl border border-[hsl(152,20%,88%)] px-3 py-2.5"
            >
              <option value="">—</option>
              {SUPPORTED_COUNTRIES.map((c) => (
                <option key={c} value={c}>{c}</option>
              ))}
            </select>
          </label>
          {domainFromCategorySlugs(draft.categorySlugs) === "digital" ? (
            <p className="text-xs text-muted-foreground" data-testid="services-onboarding-digital-location-hint">
              {t("services.digitalNoPhysicalAddress", {
                defaultValue:
                  "Digital services: only your country of residence is required. No shop address or GPS.",
              })}
            </p>
          ) : (
            <>
          <Field label={t("services.city")} value={draft.city} onChange={(v) => patch({ city: v })} required />
          <Field label={t("services.region")} value={draft.region} onChange={(v) => patch({ region: v })} />
          <Field label={t("services.streetAddress")} value={draft.streetAddress} onChange={(v) => patch({ streetAddress: v })} />
          <Field
            label={t("services.serviceRadiusKm", { defaultValue: "Service area radius (km)" })}
            value={draft.serviceRadiusKm}
            onChange={(v) => patch({ serviceRadiusKm: v })}
          />
          <label className="flex items-center gap-2 text-sm">
            <input
              type="checkbox"
              checked={draft.showPublicAddress}
              onChange={(e) => patch({ showPublicAddress: e.target.checked })}
            />
            {t("services.showPublicAddress")}
          </label>
          <label className="flex items-center gap-2 text-sm">
            <input
              type="checkbox"
              checked={draft.homeServiceAvailable}
              onChange={(e) => patch({ homeServiceAvailable: e.target.checked })}
            />
            {t("services.homeServiceAvailable")}
          </label>
            </>
          )}
        </div>
      )}

      {draft.step === 3 && (
        <div className="rounded-xl border border-[hsl(152,20%,88%)] bg-white p-4 text-sm text-muted-foreground">
          {t("services.stepHoursBody")}
          <p className="mt-2 font-medium text-foreground">Default: Mon–Sat 09:00–18:00 · Sun closed</p>
          <p className="mt-1 text-xs">{t("services.centerSettings")} — editable after submit.</p>
        </div>
      )}

      {draft.step === 4 && (
        <div className="space-y-3">
          <Field label={t("services.services")} value={draft.serviceName} onChange={(v) => patch({ serviceName: v })} />
          <Field
            label={t("services.priceAmount", { defaultValue: "Price (major units)" })}
            value={draft.servicePrice}
            onChange={(v) => patch({ servicePrice: v })}
          />
          <Field label={t("services.durationMin", { min: "…" })} value={draft.serviceDuration} onChange={(v) => patch({ serviceDuration: v })} />
          {draft.categorySlugs[0] ? (
            <ServicesDynamicForm
              categorySlug={draft.categorySlugs[0]}
              purpose="publish"
              values={{
                title: draft.serviceName,
                ...draft.publishAttributes,
              }}
              onChange={(publishAttributes) => {
                patch({
                  publishAttributes,
                  serviceName: String(publishAttributes.title || draft.serviceName),
                });
              }}
            />
          ) : (
            <p className="text-sm text-muted-foreground">
              {t("services.categoryRequired", { defaultValue: "Select at least one official category." })}
            </p>
          )}
          <WasabiPhotoField
            value={draft.serviceImageUrl ? [draft.serviceImageUrl] : []}
            onChange={(urls) => patch({ serviceImageUrl: urls[0] || "" })}
            max={1}
            required={Boolean(draft.serviceName.trim())}
            label={t("services.servicePhoto", { defaultValue: "Service photo" })}
            primaryClassName="bg-[hsl(152,45%,38%)] text-white"
            outlineClassName="border border-[hsl(152,20%,88%)] bg-white text-[hsl(152,45%,28%)]"
          />
        </div>
      )}

      {draft.step === 5 && (
        <div className="space-y-3">
          <Field label={t("services.professionals")} value={draft.staffName} onChange={(v) => patch({ staffName: v })} />
          <p className="text-xs text-muted-foreground">{t("services.stepStaffBody")}</p>
        </div>
      )}

      {draft.step === 6 && (
        <div className="space-y-3 rounded-2xl border border-[hsl(152,20%,88%)] bg-white p-4 text-sm">
          <p><strong>{draft.name}</strong> · {draft.businessType}</p>
          <p className="text-muted-foreground">
            {domainFromCategorySlugs(draft.categorySlugs).toUpperCase()} ·{" "}
            {[draft.city, draft.country].filter(Boolean).join(", ") || draft.country}
          </p>
          <p className="text-muted-foreground">{draft.description}</p>
          <p className="text-xs text-muted-foreground">
            {t("services.verificationNextHint", {
              defaultValue: "After saving, complete identity verification if needed (skipped when already verified).",
            })}{" "}
            <Link href="/services/verification" className="font-semibold text-[hsl(152,45%,40%)]">
              {t("services.openVerification", { defaultValue: "Open verification" })}
            </Link>
          </p>
          <label className="flex items-start gap-2 pt-2">
            <input
              type="checkbox"
              checked={draft.termsAccepted}
              onChange={(e) => patch({ termsAccepted: e.target.checked })}
              className="mt-0.5"
            />
            <span>{t("services.termsAccept")}</span>
          </label>
        </div>
      )}

      {message && <p className="text-xs font-semibold text-[hsl(152,45%,35%)]">{message}</p>}
      {error && <p className="text-xs font-semibold text-[hsl(0,55%,40%)]">{error}</p>}

      <div className="flex flex-wrap gap-2">
        {draft.step > 1 && (
          <button
            type="button"
            onClick={() => patch({ step: draft.step - 1 })}
            className="rounded-xl border border-[hsl(152,20%,88%)] bg-white px-4 py-3 text-sm font-bold"
          >
            {t("services.back")}
          </button>
        )}
        <button
          type="button"
          onClick={() => void saveDraftRemote()}
          disabled={saving}
          className="rounded-xl border border-[hsl(152,20%,88%)] bg-white px-4 py-3 text-sm font-bold"
        >
          {t("services.saveDraft")}
        </button>
        {draft.step < TOTAL_STEPS ? (
          <button
            type="button"
            onClick={() => void goNext()}
            disabled={saving}
            className="flex-1 rounded-xl bg-[hsl(152,45%,38%)] px-4 py-3 text-sm font-extrabold text-white"
          >
            {t("services.continue")}
          </button>
        ) : (
          <button
            type="button"
            onClick={() => void submitForReview()}
            disabled={saving}
            className="flex-1 rounded-xl bg-[hsl(152,45%,38%)] px-4 py-3 text-sm font-extrabold text-white"
          >
            {t("services.submitForReview")}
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
          className="w-full rounded-xl border border-[hsl(152,20%,88%)] px-3 py-2.5"
          rows={3}
        />
      ) : (
        <input
          value={value}
          onChange={(e) => onChange(e.target.value)}
          className="w-full rounded-xl border border-[hsl(152,20%,88%)] px-3 py-2.5"
        />
      )}
    </label>
  );
}
