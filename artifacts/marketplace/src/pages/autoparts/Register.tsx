import { useEffect, useState, type FormEvent } from "react";
import { Link, useLocation } from "wouter";
import { useTranslation } from "react-i18next";
import { AutopartsPageGate } from "@/components/autoparts/AutopartsPageGate";
import { AutopartsShell } from "@/components/autoparts/AutopartsShell";
import { WasabiPhotoField } from "@/components/media/WasabiPhotoField";
import {
  fetchMyAutopartsStores,
  registerAutopartsStore,
  submitMyAutopartsStore,
  updateMyAutopartsStore,
} from "@/lib/autopartsApi";
import { SUPPORTED_COUNTRIES } from "@/lib/countries";
import { useUpload } from "@workspace/object-storage-web";

const DRAFT_KEY = "flexa_autoparts_store_registration_draft_v1";

const WEEKDAYS = [
  { id: "mon", labelKey: "dayMon", fallback: "Mon" },
  { id: "tue", labelKey: "dayTue", fallback: "Tue" },
  { id: "wed", labelKey: "dayWed", fallback: "Wed" },
  { id: "thu", labelKey: "dayThu", fallback: "Thu" },
  { id: "fri", labelKey: "dayFri", fallback: "Fri" },
  { id: "sat", labelKey: "daySat", fallback: "Sat" },
  { id: "sun", labelKey: "daySun", fallback: "Sun" },
] as const;

type DayHours = { open: string; close: string; closed: boolean };

type FormState = {
  storeId: number | null;
  name: string;
  description: string;
  phone: string;
  email: string;
  country: string;
  region: string;
  city: string;
  streetAddress: string;
  latitude: string;
  longitude: string;
  logoUrl: string;
  coverUrl: string;
  photos: string[];
  hours: Record<string, DayHours>;
  docsPrivateKeys: string[];
  termsAccepted: boolean;
};

function defaultHours(): Record<string, DayHours> {
  const hours: Record<string, DayHours> = {};
  for (const d of WEEKDAYS) {
    hours[d.id] = {
      open: "08:00",
      close: "18:00",
      closed: d.id === "sun",
    };
  }
  return hours;
}

function emptyForm(country = "Haiti"): FormState {
  return {
    storeId: null,
    name: "",
    description: "",
    phone: "",
    email: "",
    country,
    region: "",
    city: "",
    streetAddress: "",
    latitude: "",
    longitude: "",
    logoUrl: "",
    coverUrl: "",
    photos: [],
    hours: defaultHours(),
    docsPrivateKeys: [],
    termsAccepted: false,
  };
}

function storageUrl(objectPath: string, fallbackUrl?: string): string {
  if (fallbackUrl) return fallbackUrl;
  const raw = (objectPath || "").trim();
  if (!raw) return "";
  if (raw.startsWith("http://") || raw.startsWith("https://") || raw.startsWith("/")) return raw;
  return `/api/storage/objects/${raw}`;
}

export default function AutopartsRegisterPage() {
  const { t } = useTranslation();
  const [, setLocation] = useLocation();
  const { uploadFile } = useUpload({ basePath: "/api/storage", throwOnError: true });
  const [busy, setBusy] = useState(false);
  const [uploading, setUploading] = useState<"logo" | "cover" | "license" | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [draftNote, setDraftNote] = useState<string | null>(null);
  const [form, setForm] = useState<FormState>(() => {
    try {
      const raw = localStorage.getItem(DRAFT_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        return {
          ...emptyForm(),
          ...parsed,
          hours: { ...defaultHours(), ...(parsed.hours || {}) },
          photos: Array.isArray(parsed.photos) ? parsed.photos : [],
          docsPrivateKeys: Array.isArray(parsed.docsPrivateKeys) ? parsed.docsPrivateKeys : [],
        };
      }
    } catch {
      /* ignore */
    }
    return emptyForm();
  });

  useEffect(() => {
    let cancelled = false;
    fetchMyAutopartsStores()
      .then((rows) => {
        if (cancelled || !rows[0]) return;
        const s = rows[0];
        setForm((f) => ({
          ...f,
          storeId: s.id,
          name: s.name || f.name,
          description: s.description || f.description,
          phone: s.phone || f.phone,
          email: s.email || f.email,
          country: s.country || f.country,
          region: s.region || f.region,
          city: s.city || f.city,
          streetAddress: s.streetAddress || f.streetAddress,
          latitude: s.latitude != null ? String(s.latitude) : f.latitude,
          longitude: s.longitude != null ? String(s.longitude) : f.longitude,
          logoUrl: s.logoUrl || f.logoUrl,
          coverUrl: s.coverUrl || f.coverUrl,
          photos: Array.isArray(s.photos) && s.photos.length ? s.photos : f.photos,
          hours: s.hours && typeof s.hours === "object" ? { ...defaultHours(), ...(s.hours as Record<string, DayHours>) } : f.hours,
        }));
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    const id = window.setTimeout(() => {
      try {
        localStorage.setItem(DRAFT_KEY, JSON.stringify(form));
      } catch {
        /* ignore */
      }
    }, 350);
    return () => window.clearTimeout(id);
  }, [form]);

  async function uploadSingle(
    kind: "logo" | "cover" | "license",
    file: File | null,
  ): Promise<string | null> {
    if (!file) return null;
    if (!file.type.startsWith("image/") && kind !== "license") {
      setError(t("autoparts.invalidImageType", { defaultValue: "Please choose an image file." }));
      return null;
    }
    if (file.size > 8 * 1024 * 1024) {
      setError(t("autoparts.imageTooLarge", { defaultValue: "Image must be under 8 MB." }));
      return null;
    }
    setUploading(kind);
    setError(null);
    try {
      const result = (await uploadFile(file)) as { objectPath?: string; url?: string } | null;
      const url = storageUrl(result?.objectPath || "", result?.url);
      if (!url) throw new Error("Upload returned no URL");
      return url;
    } catch (e) {
      setError(e instanceof Error ? e.message : "Upload failed");
      return null;
    } finally {
      setUploading(null);
    }
  }

  function useCurrentLocation() {
    if (!navigator.geolocation) {
      setError(t("autoparts.geoUnavailable", { defaultValue: "Location is not available on this device." }));
      return;
    }
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setForm((f) => ({
          ...f,
          latitude: pos.coords.latitude.toFixed(6),
          longitude: pos.coords.longitude.toFixed(6),
        }));
        setError(null);
      },
      () => {
        setError(
          t("autoparts.geoDenied", {
            defaultValue: "Could not detect location. Enter coordinates manually.",
          }),
        );
      },
      { enableHighAccuracy: true, timeout: 12000 },
    );
  }

  async function persist(submitAfter = false) {
    setBusy(true);
    setError(null);
    try {
      if (form.name.trim().length < 2 || !form.country.trim() || !form.city.trim()) {
        throw new Error(
          t("autoparts.requiredBasics", {
            defaultValue: "Store name, country, and city are required.",
          }),
        );
      }
      if (!form.phone.trim()) {
        throw new Error(t("autoparts.phoneRequired", { defaultValue: "Phone is required." }));
      }
      if (!form.streetAddress.trim()) {
        throw new Error(t("autoparts.addressRequired", { defaultValue: "Street address is required." }));
      }
      if (submitAfter && !form.termsAccepted) {
        throw new Error(t("autoparts.termsRequired", { defaultValue: "Accept the terms to submit." }));
      }

      const payload = {
        name: form.name.trim(),
        description: form.description.trim(),
        phone: form.phone.trim(),
        email: form.email.trim() || undefined,
        country: form.country,
        region: form.region.trim() || undefined,
        city: form.city.trim(),
        streetAddress: form.streetAddress.trim(),
        latitude: form.latitude ? Number(form.latitude) : undefined,
        longitude: form.longitude ? Number(form.longitude) : undefined,
        logoUrl: form.logoUrl || undefined,
        coverUrl: form.coverUrl || undefined,
        photos: form.photos,
        hours: form.hours,
        docsPrivateKeys: form.docsPrivateKeys,
        termsAccepted: form.termsAccepted,
      };

      let storeId = form.storeId;
      if (storeId) {
        await updateMyAutopartsStore(payload);
      } else {
        try {
          const created = await registerAutopartsStore(payload);
          storeId = created.id;
          setForm((f) => ({ ...f, storeId }));
        } catch (createErr: any) {
          // Already registered — update instead of failing the draft save.
          if (createErr?.status === 409 || /already have/i.test(String(createErr?.message || ""))) {
            const updated = await updateMyAutopartsStore(payload);
            storeId = updated.id;
            setForm((f) => ({ ...f, storeId }));
          } else {
            throw createErr;
          }
        }
      }

      if (submitAfter && storeId) {
        await submitMyAutopartsStore(storeId);
        try {
          localStorage.removeItem(DRAFT_KEY);
        } catch {
          /* ignore */
        }
        setLocation("/autoparts/register/status");
        return;
      }

      setDraftNote(
        t("autoparts.draftSavedServer", {
          defaultValue: "Draft saved. You can continue later or submit for review.",
        }),
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : "Error");
    } finally {
      setBusy(false);
    }
  }

  async function submit(e: FormEvent) {
    e.preventDefault();
    await persist(true);
  }

  return (
    <AutopartsPageGate requireAuth>
      <AutopartsShell
        title={
          form.storeId
            ? t("autoparts.editStoreTitle", { defaultValue: "Edit store profile" })
            : t("autoparts.registerTitle", { defaultValue: "Register your Autoparts store" })
        }
        subtitle={t("autoparts.registerSubtitle", {
          defaultValue: "Add cover, logo, gallery, and location — then submit for Flexa review.",
        })}
      >
        <form onSubmit={submit} className="mx-auto grid w-full max-w-[1100px] gap-4 rounded-2xl border border-[hsl(152,20%,88%)] bg-white p-4 md:grid-cols-2" data-testid="autoparts-register-form">
          <ImageUploadCard
            label={t("autoparts.coverPhoto", { defaultValue: "Cover photo" })}
            hint={t("autoparts.coverHint", { defaultValue: "Landscape 16:9 recommended" })}
            url={form.coverUrl}
            uploading={uploading === "cover"}
            aspect="wide"
            onPick={async (file) => {
              const url = await uploadSingle("cover", file);
              if (url) setForm((f) => ({ ...f, coverUrl: url }));
            }}
            onRemove={() => setForm((f) => ({ ...f, coverUrl: "" }))}
            testId="autoparts-cover-upload"
          />
          <ImageUploadCard
            label={t("autoparts.storeLogo", { defaultValue: "Store logo" })}
            hint={t("autoparts.logoHint", { defaultValue: "Square 1:1 — shown as a circular badge" })}
            url={form.logoUrl}
            uploading={uploading === "logo"}
            aspect="circle"
            onPick={async (file) => {
              const url = await uploadSingle("logo", file);
              if (url) setForm((f) => ({ ...f, logoUrl: url }));
            }}
            onRemove={() => setForm((f) => ({ ...f, logoUrl: "" }))}
            testId="autoparts-logo-upload"
          />
          <WasabiPhotoField
            label={t("autoparts.storeGallery", { defaultValue: "Store photo gallery" })}
            value={form.photos}
            onChange={(photos) => setForm((f) => ({ ...f, photos }))}
            max={12}
            primaryClassName="bg-[hsl(152,45%,32%)] text-white"
          />

          {(
            [
              ["name", t("autoparts.storeName", { defaultValue: "Store name" }), true],
              ["phone", t("autoparts.phone", { defaultValue: "Phone" }), true],
              ["email", t("autoparts.email", { defaultValue: "Email" }), false],
              ["region", t("autoparts.department", { defaultValue: "Department / region" }), false],
              ["city", t("autoparts.city", { defaultValue: "City" }), true],
              ["streetAddress", t("autoparts.address", { defaultValue: "Street address" }), true],
            ] as const
          ).map(([key, label, required]) => (
            <label key={key} className="block space-y-1">
              <span className="text-xs font-semibold text-muted-foreground">
                {label}
                {required ? " *" : ""}
              </span>
              <input
                required={required}
                value={form[key]}
                onChange={(e) => setForm((f) => ({ ...f, [key]: e.target.value }))}
                className="h-[42px] w-full rounded-xl border border-[hsl(152,20%,88%)] px-3 text-sm outline-none focus:ring-2 focus:ring-[hsl(152,45%,40%)]/40"
              />
            </label>
          ))}

          <label className="block space-y-1">
            <span className="text-xs font-semibold text-muted-foreground">
              {t("autoparts.country", { defaultValue: "Country" })} *
            </span>
            <select
              value={form.country}
              disabled
              onChange={(e) => setForm((f) => ({ ...f, country: e.target.value }))}
              className="w-full rounded-xl border border-[hsl(152,20%,88%)] px-3 py-2.5 text-sm"
            >
              {SUPPORTED_COUNTRIES.map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
            </select>
          </label>

          <div className="space-y-2 rounded-xl border border-dashed border-[hsl(152,30%,70%)] bg-[hsl(152,25%,97%)] p-3">
            <p className="text-xs font-semibold text-muted-foreground">
              {t("autoparts.gps", { defaultValue: "GPS coordinates" })}
            </p>
            <div className="grid gap-2 sm:grid-cols-2">
              <input
                value={form.latitude}
                onChange={(e) => setForm((f) => ({ ...f, latitude: e.target.value }))}
                placeholder={t("autoparts.latitude", { defaultValue: "Latitude" })}
                className="w-full rounded-xl border border-[hsl(152,20%,88%)] px-3 py-2 text-sm"
              />
              <input
                value={form.longitude}
                onChange={(e) => setForm((f) => ({ ...f, longitude: e.target.value }))}
                placeholder={t("autoparts.longitude", { defaultValue: "Longitude" })}
                className="w-full rounded-xl border border-[hsl(152,20%,88%)] px-3 py-2 text-sm"
              />
            </div>
            <button
              type="button"
              onClick={useCurrentLocation}
              className="rounded-full bg-[hsl(152,45%,32%)] px-3 py-1.5 text-[11px] font-bold text-white"
              data-testid="autoparts-use-location"
            >
              {t("autoparts.useCurrentLocation", { defaultValue: "Use current location" })}
            </button>
          </div>

          <label className="block space-y-1">
            <span className="text-xs font-semibold text-muted-foreground">
              {t("autoparts.description", { defaultValue: "Description" })}
            </span>
            <textarea
              value={form.description}
              onChange={(e) => setForm((f) => ({ ...f, description: e.target.value }))}
              rows={3}
              className="w-full rounded-xl border border-[hsl(152,20%,88%)] px-3 py-2.5 text-sm outline-none"
            />
          </label>

          <div className="space-y-2">
            <p className="text-xs font-semibold text-muted-foreground">
              {t("autoparts.businessHours", { defaultValue: "Business hours" })}
            </p>
            {WEEKDAYS.map((d) => {
              const day = form.hours[d.id] || { open: "08:00", close: "18:00", closed: false };
              return (
                <div key={d.id} className="flex flex-wrap items-center gap-2 rounded-xl border border-[hsl(152,20%,88%)] px-3 py-2">
                  <span className="w-12 text-xs font-bold">
                    {t(`autoparts.${d.labelKey}`, { defaultValue: d.fallback })}
                  </span>
                  <label className="flex items-center gap-1 text-[11px]">
                    <input
                      type="checkbox"
                      checked={day.closed}
                      onChange={(e) =>
                        setForm((f) => ({
                          ...f,
                          hours: { ...f.hours, [d.id]: { ...day, closed: e.target.checked } },
                        }))
                      }
                    />
                    {t("autoparts.closed", { defaultValue: "Closed" })}
                  </label>
                  {!day.closed && (
                    <>
                      <input
                        type="time"
                        value={day.open}
                        onChange={(e) =>
                          setForm((f) => ({
                            ...f,
                            hours: { ...f.hours, [d.id]: { ...day, open: e.target.value } },
                          }))
                        }
                        className="rounded-lg border px-2 py-1 text-xs"
                      />
                      <span className="text-xs text-muted-foreground">–</span>
                      <input
                        type="time"
                        value={day.close}
                        onChange={(e) =>
                          setForm((f) => ({
                            ...f,
                            hours: { ...f.hours, [d.id]: { ...day, close: e.target.value } },
                          }))
                        }
                        className="rounded-lg border px-2 py-1 text-xs"
                      />
                    </>
                  )}
                </div>
              );
            })}
          </div>

          <div className="rounded-xl border border-dashed border-[hsl(152,30%,70%)] p-3">
            <p className="text-xs font-semibold">
              {t("autoparts.businessLicenseOptional", {
                defaultValue: "Business license (optional)",
              })}
            </p>
            <p className="mt-1 text-[11px] text-muted-foreground">
              {t("autoparts.businessLicenseHint", {
                defaultValue: "Private document for Flexa review — never shown on your public store.",
              })}
            </p>
            <label className="mt-2 inline-flex cursor-pointer rounded-full bg-[hsl(152,45%,32%)] px-3 py-1.5 text-[11px] font-bold text-white">
              {uploading === "license"
                ? t("common.loading", { defaultValue: "Loading…" })
                : form.docsPrivateKeys.length
                  ? t("autoparts.replaceLicense", { defaultValue: "Replace license" })
                  : t("autoparts.uploadLicense", { defaultValue: "Upload license" })}
              <input
                type="file"
                accept="image/*,.pdf"
                className="hidden"
                disabled={uploading === "license"}
                onChange={async (e) => {
                  const url = await uploadSingle("license", e.target.files?.[0] ?? null);
                  if (url) setForm((f) => ({ ...f, docsPrivateKeys: [url] }));
                  e.target.value = "";
                }}
              />
            </label>
            {form.docsPrivateKeys.length > 0 && (
              <button
                type="button"
                className="ml-2 text-[11px] font-semibold text-red-600"
                onClick={() => setForm((f) => ({ ...f, docsPrivateKeys: [] }))}
              >
                {t("autoparts.remove", { defaultValue: "Remove" })}
              </button>
            )}
          </div>

          <label className="flex items-start gap-2 text-sm">
            <input
              type="checkbox"
              checked={form.termsAccepted}
              onChange={(e) => setForm((f) => ({ ...f, termsAccepted: e.target.checked }))}
              className="mt-1"
            />
            <span>
              {t("autoparts.acceptTerms", {
                defaultValue: "I confirm this store information is accurate and accept Flexa terms.",
              })}
            </span>
          </label>

          {draftNote && <p className="text-sm font-semibold text-emerald-700 md:col-span-2">{draftNote}</p>}
          {error && <p className="text-sm font-semibold text-red-600">{error}</p>}

          <div className="flex flex-col gap-2 sm:flex-row">
            <button
              type="button"
              disabled={busy}
              onClick={() => void persist(false)}
              className="flex-1 rounded-xl border border-[hsl(152,30%,70%)] py-3 text-sm font-bold disabled:opacity-60"
            >
              {t("autoparts.saveDraft", { defaultValue: "Save draft" })}
            </button>
            <button
              type="submit"
              disabled={busy}
              className="flex-1 rounded-xl bg-[hsl(152,45%,32%)] py-3 text-sm font-bold text-white disabled:opacity-60"
              data-testid="autoparts-submit-registration"
            >
              {busy
                ? t("common.loading", { defaultValue: "Loading…" })
                : t("autoparts.submitRegistration", { defaultValue: "Submit for review" })}
            </button>
          </div>
          <Link href="/autoparts/verification" className="block text-center text-xs font-semibold text-[hsl(152,45%,35%)]">
            {t("sellerVerification.autopartsTitle", { defaultValue: "Seller identity verification" })}
          </Link>
          <Link href="/autoparts/register/status" className="block text-center text-xs font-semibold text-[hsl(152,45%,35%)]">
            {t("autoparts.viewStatus", { defaultValue: "View status" })}
          </Link>
        </form>
      </AutopartsShell>
    </AutopartsPageGate>
  );
}

function ImageUploadCard({
  label,
  hint,
  url,
  uploading,
  onPick,
  onRemove,
  aspect,
  testId,
}: {
  label: string;
  hint: string;
  url: string;
  uploading: boolean;
  onPick: (file: File | null) => void;
  onRemove: () => void;
  aspect: "circle" | "wide";
  testId?: string;
}) {
  return (
    <div className="rounded-2xl border border-dashed border-[hsl(152,30%,55%)] bg-[hsl(152,25%,97%)] p-3" data-testid={testId}>
      <p className="text-sm font-semibold">{label}</p>
      <p className="text-[11px] text-muted-foreground">{hint}</p>
      <div
        className={`mt-2 overflow-hidden bg-[hsl(152,20%,22%)] ${
          aspect === "circle"
            ? "h-24 w-24 rounded-full"
            : "h-[180px] w-full max-h-[220px] rounded-xl sm:h-[200px]"
        }`}
      >
        {url ? (
          <img src={url} alt="" className="h-full w-full object-cover" />
        ) : (
          <div className="flex h-full items-center justify-center text-[11px] text-white/70">
            {uploading ? "Uploading…" : "No image"}
          </div>
        )}
      </div>
      <div className="mt-2 flex flex-wrap gap-2">
        <label className="inline-flex h-8 cursor-pointer items-center rounded-full bg-[hsl(152,55%,28%)] px-3 text-[11px] font-semibold text-white">
          {url ? "Replace" : "Choose files"}
          <input
            type="file"
            accept="image/jpeg,image/png,image/webp,image/avif"
            className="hidden"
            disabled={uploading}
            onChange={(e) => {
              const file = e.currentTarget.files?.[0] ?? null;
              // Reset the input so choosing the same file after removal or a failed upload works.
              e.currentTarget.value = "";
              if (file) onPick(file);
            }}
          />
        </label>
        {url ? (
          <button
            type="button"
            onClick={onRemove}
            className="rounded-full border px-3 py-1.5 text-[11px] font-semibold"
          >
            Remove
          </button>
        ) : null}
      </div>
    </div>
  );
}
