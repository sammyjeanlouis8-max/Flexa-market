import { useEffect, useMemo, useRef, useState } from "react";
import { Link, useParams } from "wouter";
import { useTranslation } from "react-i18next";
import { BeautyPageGate } from "@/components/beauty/BeautyPageGate";
import { BeautyEmpty, BeautyShell } from "@/components/beauty/BeautyShell";
import { WasabiPhotoField } from "@/components/media/WasabiPhotoField";
import {
  resolveBeautyPrimarySlug,
  stylesForPrimaryCategory,
} from "@/lib/beautyServiceStylesCatalog";
import {
  createBeautyService,
  fetchMyBeautyBusiness,
  formatBeautyPrice,
  updateBeautyService,
  type BeautyService,
} from "@/lib/beautyApi";
import { CenterNav } from "./CenterNav";

const DRAFT_KEY = (id: number) => `flexa_beauty_service_draft_${id}_v3`;

export default function BeautyCenterServices() {
  const { businessId } = useParams<{ businessId: string }>();
  return (
    <BeautyPageGate requireAuth>
      <BeautyShell title="Services">
        <Body id={Number(businessId)} />
      </BeautyShell>
    </BeautyPageGate>
  );
}

function Body({ id }: { id: number }) {
  const { t } = useTranslation();
  const formRef = useRef<HTMLDivElement | null>(null);
  const [services, setServices] = useState<BeautyService[]>([]);
  const [currency, setCurrency] = useState("USD");
  const [primarySlug, setPrimarySlug] = useState("beauty-studio");
  const [loading, setLoading] = useState(true);
  const [mode, setMode] = useState<"service" | "model">("service");
  const [editingId, setEditingId] = useState<number | null>(null);
  const [baseServiceId, setBaseServiceId] = useState<number | null>(null);
  const [name, setName] = useState("");
  const [price, setPrice] = useState("");
  const [duration, setDuration] = useState("60");
  const [description, setDescription] = useState("");
  const [categoryId, setCategoryId] = useState("");
  const [subcategoryId, setSubcategoryId] = useState("");
  const [serviceLocation, setServiceLocation] = useState<"at_business" | "at_customer" | "both">(
    "at_business",
  );
  const [photos, setPhotos] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [okMsg, setOkMsg] = useState<string | null>(null);

  const styleCategories = useMemo(
    () => stylesForPrimaryCategory(primarySlug),
    [primarySlug],
  );
  const category = useMemo(
    () => styleCategories.find((c) => c.id === categoryId),
    [styleCategories, categoryId],
  );

  function clearForm() {
    setEditingId(null);
    setBaseServiceId(null);
    setName("");
    setPrice("");
    setDuration("60");
    setDescription("");
    setCategoryId("");
    setSubcategoryId("");
    setServiceLocation("at_business");
    setPhotos([]);
    localStorage.removeItem(DRAFT_KEY(id));
  }

  function load() {
    setLoading(true);
    fetchMyBeautyBusiness(id)
      .then((d) => {
        setServices(d.services ?? []);
        setCurrency(d.business?.currency || "USD");
        const slugs = (d.business?.categories || [])
          .map((c) => c.slug)
          .filter(Boolean);
        setPrimarySlug(
          resolveBeautyPrimarySlug(d.business?.businessType, slugs),
        );
      })
      .catch(() => setServices([]))
      .finally(() => setLoading(false));
  }

  useEffect(() => {
    load();
  }, [id]);

  useEffect(() => {
    const hash = typeof window !== "undefined" ? window.location.hash : "";
    if (hash === "#add-model" || hash === "#add-service") {
      setMode(hash === "#add-model" ? "model" : "service");
      window.setTimeout(() => {
        formRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });
      }, 80);
    }
  }, []);

  useEffect(() => {
    try {
      const raw = localStorage.getItem(DRAFT_KEY(id));
      if (!raw) return;
      const parsed = JSON.parse(raw) as {
        name?: string;
        price?: string;
        duration?: string;
        description?: string;
        photos?: string[];
        categoryId?: string;
        subcategoryId?: string;
        serviceLocation?: "at_business" | "at_customer" | "both";
        mode?: "service" | "model";
        baseServiceId?: number | null;
        editingId?: number | null;
      };
      if (parsed.name) setName(parsed.name);
      if (parsed.price) setPrice(parsed.price);
      if (parsed.duration) setDuration(parsed.duration);
      if (parsed.description) setDescription(parsed.description);
      if (parsed.photos?.length) setPhotos(parsed.photos);
      if (parsed.categoryId) setCategoryId(parsed.categoryId);
      if (parsed.subcategoryId) setSubcategoryId(parsed.subcategoryId);
      if (parsed.serviceLocation) setServiceLocation(parsed.serviceLocation);
      if (parsed.mode) setMode(parsed.mode);
      if (parsed.baseServiceId != null) setBaseServiceId(parsed.baseServiceId);
      if (parsed.editingId != null) setEditingId(parsed.editingId);
    } catch {
      /* ignore */
    }
  }, [id]);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      try {
        localStorage.setItem(
          DRAFT_KEY(id),
          JSON.stringify({
            name,
            price,
            duration,
            description,
            photos,
            categoryId,
            subcategoryId,
            serviceLocation,
            mode,
            baseServiceId,
            editingId,
          }),
        );
      } catch {
        /* ignore */
      }
    }, 400);
    return () => window.clearTimeout(timer);
  }, [
    id,
    name,
    price,
    duration,
    description,
    photos,
    categoryId,
    subcategoryId,
    serviceLocation,
    mode,
    baseServiceId,
    editingId,
  ]);

  function startEdit(s: BeautyService) {
    setMode(s.imageUrl && s.categorySlug ? "model" : "service");
    setEditingId(s.id);
    setBaseServiceId(null);
    setName(s.name || "");
    setPrice(s.price != null ? String(s.price) : "");
    setDuration(String(s.durationMinutes || 60));
    setDescription(s.description || "");
    setCategoryId(s.categorySlug || "");
    setSubcategoryId(s.subcategorySlug || "");
    setServiceLocation(
      s.serviceLocation === "at_customer" || s.serviceLocation === "both"
        ? s.serviceLocation
        : "at_business",
    );
    const imgs = [
      ...(s.imageUrl ? [s.imageUrl] : []),
      ...((s.imageUrls || []).filter((u) => u && u !== s.imageUrl) as string[]),
    ].slice(0, 6);
    setPhotos(imgs);
    setError(null);
    setOkMsg(null);
    window.setTimeout(() => {
      formRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });
    }, 40);
  }

  function applyBaseService(svc: BeautyService) {
    setBaseServiceId(svc.id);
    setEditingId(null);
    if (!name.trim()) setName(svc.name || "");
    if (!price.trim() && svc.price != null) setPrice(String(svc.price));
    if (svc.durationMinutes) setDuration(String(svc.durationMinutes));
    if (svc.categorySlug) setCategoryId(String(svc.categorySlug));
    if (svc.subcategorySlug) setSubcategoryId(String(svc.subcategorySlug));
    if (
      svc.serviceLocation === "at_customer"
      || svc.serviceLocation === "both"
      || svc.serviceLocation === "at_business"
    ) {
      setServiceLocation(svc.serviceLocation);
    }
    if (svc.description && !description.trim()) setDescription(svc.description);
    if (!photos.length && svc.imageUrl) setPhotos([svc.imageUrl]);
  }

  async function onSave() {
    if (!name.trim()) {
      setError(t("beauty.nameRequired", { defaultValue: "Service name is required." }));
      return;
    }
    const imageUrl = photos[0];
    // Models and new publishes require a photo; existing services can edit price/duration without one.
    if (!imageUrl && (mode === "model" || editingId == null)) {
      setError(
        t("beauty.serviceImageRequired", {
          defaultValue: "A service / model photo is required before publishing.",
        }),
      );
      return;
    }
    if (mode === "model" && (!categoryId || !subcategoryId)) {
      setError(
        t("beauty.categoryRequired", {
          defaultValue: "Choose a service category and style for this model.",
        }),
      );
      return;
    }
    const dollars = Number(price);
    if (!Number.isFinite(dollars) || dollars <= 0) {
      setError(t("beauty.invalidPrice", { defaultValue: "Enter a valid price." }));
      return;
    }
    setBusy(true);
    setError(null);
    setOkMsg(null);
    const payload: Record<string, unknown> = {
      name: name.trim(),
      priceMinor: Math.round(dollars * 100),
      durationMinutes: Number(duration) || 60,
      currency,
      description: description.trim(),
      categorySlug: categoryId || undefined,
      subcategorySlug: subcategoryId || undefined,
      serviceLocation,
      acceptedPaymentModes: ["full", "deposit", "pay_at_location"] as string[],
      depositRequired: true,
      depositType: "percent",
      depositMinor: 20,
      status: "active" as const,
    };
    if (imageUrl) {
      payload.imageUrl = imageUrl;
      payload.imageUrls = photos.slice(0, 6);
    }
    try {
      if (editingId != null) {
        await updateBeautyService(id, editingId, payload);
        setOkMsg(
          t("beauty.serviceUpdated", { defaultValue: "Service updated." }),
        );
        clearForm();
      } else if (baseServiceId != null && mode === "model") {
        await updateBeautyService(id, baseServiceId, payload);
        setOkMsg(
          t("beauty.modelLinked", {
            defaultValue: "Model published on existing service.",
          }),
        );
        clearForm();
      } else {
        const created = await createBeautyService(id, payload);
        const wasFirstService = linkableServices.length === 0;
        if (mode === "service" && wasFirstService) {
          // First service created — return to model form with draft fields + new link.
          setOkMsg(
            t("beauty.firstServiceCreatedReturn", {
              defaultValue:
                "First service created. Continue as a model — name, photo, price and duration kept.",
            }),
          );
          setMode("model");
          setEditingId(null);
          setBaseServiceId(created.id);
          if (created.imageUrl && photos.length === 0) {
            setPhotos([created.imageUrl]);
          }
        } else {
          setOkMsg(
            t("beauty.serviceCreated", { defaultValue: "Published successfully." }),
          );
          clearForm();
        }
      }
      load();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not save service");
    } finally {
      setBusy(false);
    }
  }

  async function toggleStatus(s: BeautyService) {
    try {
      setError(null);
      await updateBeautyService(id, s.id, {
        status: s.status === "active" ? "inactive" : "active",
      });
      load();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not update service");
    }
  }

  const linkableServices = services.filter((s) => s.status !== "deleted");

  return (
    <div>
      <CenterNav businessId={id} />
      <div className="mb-3 flex flex-wrap items-center gap-2">
        <Link
          href={`/beauty/center/${id}/calendar`}
          className="rounded-lg border border-[hsl(350,20%,88%)] bg-white px-3 py-1.5 text-xs font-bold text-[hsl(350,45%,30%)]"
          data-testid="beauty-owner-availability"
        >
          {t("beauty.editAvailability", { defaultValue: "Edit availability" })}
        </Link>
        <span className="text-[11px] text-muted-foreground">
          {t("beauty.primaryCategory", { defaultValue: "Category" })}: {primarySlug}
        </span>
      </div>
      {loading ? (
        <p className="text-sm text-muted-foreground">{t("beauty.loading")}</p>
      ) : services.length === 0 ? (
        <BeautyEmpty title={t("beauty.emptyServicesTitle")} body="" />
      ) : (
        <div className="space-y-2">
          {services.map((s) => (
            <div
              key={s.id}
              className="flex items-center justify-between gap-3 rounded-xl border border-[hsl(350,20%,88%)] bg-white px-3 py-3"
              data-testid={`beauty-owner-service-${s.id}`}
            >
              <div className="flex min-w-0 items-center gap-3">
                {s.imageUrl ? (
                  <img
                    src={s.imageUrl}
                    alt=""
                    className="h-12 w-12 shrink-0 rounded-lg object-cover"
                  />
                ) : null}
                <div className="min-w-0">
                  <p className="truncate text-sm font-bold">{s.name}</p>
                  <p className="text-xs text-muted-foreground">
                    {formatBeautyPrice(s.price, s.currency)} · {s.durationMinutes} min · {s.status}
                    {s.categorySlug ? ` · ${s.categorySlug}` : ""}
                  </p>
                  {(() => {
                    const review = String(s.reviewStatus || "").toLowerCase();
                    if (!review || review === "approved") return null;
                    const label =
                      review === "under_review"
                        ? t("beauty.underReview", { defaultValue: "Under Review" })
                        : review === "rejected"
                          ? t("beauty.rejected", { defaultValue: "Rejected" })
                          : review;
                    const tone =
                      review === "rejected"
                        ? "bg-red-50 text-red-700 border-red-200"
                        : "bg-amber-50 text-amber-800 border-amber-200";
                    return (
                      <p
                        className={`mt-1 inline-flex rounded-md border px-1.5 py-0.5 text-[10px] font-bold ${tone}`}
                        data-testid={`beauty-service-review-${s.id}`}
                      >
                        {label}
                        {review === "under_review" && s.autoApproveAt
                          ? ` · auto ${new Date(s.autoApproveAt).toLocaleString()}`
                          : ""}
                        {review === "rejected" && s.rejectionReason
                          ? ` · ${s.rejectionReason}`
                          : ""}
                      </p>
                    );
                  })()}
                </div>
              </div>
              <div className="flex shrink-0 items-center gap-2">
                <button
                  type="button"
                  onClick={() => startEdit(s)}
                  className="text-xs font-semibold text-[#087A36]"
                  data-testid={`beauty-edit-service-${s.id}`}
                >
                  {t("buttons.edit", { defaultValue: "Edit" })}
                </button>
                <button
                  type="button"
                  onClick={() => void toggleStatus(s)}
                  className="text-xs font-semibold text-[hsl(350,45%,40%)]"
                >
                  {s.status === "active" ? "Deactivate" : "Activate"}
                </button>
              </div>
            </div>
          ))}
        </div>
      )}

      <div
        ref={formRef}
        id={mode === "model" ? "add-model" : "add-service"}
        className="mt-4 space-y-2 rounded-2xl border border-[hsl(350,20%,88%)] bg-white p-3"
      >
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={() => {
              setMode("model");
              setEditingId(null);
            }}
            className={`rounded-lg px-3 py-1.5 text-xs font-bold ${
              mode === "model"
                ? "bg-[#087A36] text-white"
                : "border border-[hsl(350,20%,88%)] text-[hsl(350,25%,30%)]"
            }`}
            data-testid="beauty-mode-model"
          >
            {editingId != null && mode === "model"
              ? t("beauty.editModel", { defaultValue: "Edit Model" })
              : t("beauty.addModel", { defaultValue: "Add Model" })}
          </button>
          <button
            type="button"
            onClick={() => {
              setMode("service");
              setBaseServiceId(null);
            }}
            className={`rounded-lg px-3 py-1.5 text-xs font-bold ${
              mode === "service"
                ? "bg-[#087A36] text-white"
                : "border border-[hsl(350,20%,88%)] text-[hsl(350,25%,30%)]"
            }`}
            data-testid="beauty-mode-service"
          >
            {editingId != null && mode === "service"
              ? t("beauty.editService", { defaultValue: "Edit Service" })
              : t("beauty.addService", { defaultValue: "Add Service" })}
          </button>
          {(editingId != null || baseServiceId != null) && (
            <button
              type="button"
              onClick={clearForm}
              className="rounded-lg border border-[hsl(350,20%,88%)] px-3 py-1.5 text-xs font-bold text-muted-foreground"
            >
              {t("common.cancel", { defaultValue: "Cancel" })}
            </button>
          )}
        </div>
        <p className="text-sm font-extrabold">
          {editingId != null
            ? t("beauty.editingService", { defaultValue: "Editing service" })
            : mode === "model"
              ? t("beauty.addModel", { defaultValue: "Add Model" })
              : t("beauty.addService")}
        </p>
        <p className="text-xs text-muted-foreground">
          {mode === "model"
            ? t("beauty.addModelHint", {
                defaultValue:
                  "Publish a style with photo, price and duration. Link an existing service or create the first one.",
              })
            : t("beauty.addServiceHint", {
                defaultValue: "Add a bookable service with photo, price and duration.",
              })}
        </p>

        {mode === "model" && editingId == null && linkableServices.length > 0 ? (
          <label className="block text-xs font-bold text-muted-foreground">
            {t("beauty.linkExistingService", {
              defaultValue: "Use existing service (no duplicate)",
            })}
            <select
              value={baseServiceId ?? ""}
              onChange={(e) => {
                const next = e.target.value ? Number(e.target.value) : null;
                if (!next) {
                  setBaseServiceId(null);
                  return;
                }
                const svc = linkableServices.find((s) => s.id === next);
                if (svc) applyBaseService(svc);
              }}
              className="mt-1 w-full rounded-lg border border-[hsl(350,20%,88%)] px-3 py-2 text-sm font-medium text-foreground"
              data-testid="beauty-link-existing-service"
            >
              <option value="">
                {t("beauty.createNewService", { defaultValue: "Create new service" })}
              </option>
              {linkableServices.map((s) => (
                <option key={s.id} value={s.id}>
                  #{s.id} · {s.name}
                </option>
              ))}
            </select>
          </label>
        ) : null}

        {mode === "model" && editingId == null && linkableServices.length === 0 ? (
          <p className="rounded-lg bg-[hsl(152,45%,94%)] px-3 py-2 text-xs font-semibold text-[#065F46]">
            {t("beauty.firstServiceHint", {
              defaultValue:
                "No services yet — this will create your first service and keep name, photo, price and duration.",
            })}
          </p>
        ) : null}

        <WasabiPhotoField
          value={photos}
          onChange={setPhotos}
          max={mode === "model" ? 4 : 1}
          required
          label={
            mode === "model"
              ? t("beauty.modelPhoto", { defaultValue: "Model photo" })
              : t("beauty.servicePhoto", { defaultValue: "Service photo" })
          }
          primaryClassName="bg-[hsl(350,45%,38%)] text-white"
          outlineClassName="border border-[hsl(350,20%,88%)] bg-white text-[hsl(350,45%,30%)]"
        />
        <input
          value={name}
          onChange={(e) => setName(e.target.value)}
          placeholder={
            mode === "model"
              ? t("beauty.modelName", { defaultValue: "Model name (e.g. Mid fade)" })
              : t("beauty.serviceName", { defaultValue: "Service name" })
          }
          className="w-full rounded-lg border border-[hsl(350,20%,88%)] px-3 py-2 text-sm"
          data-testid="beauty-service-name"
        />
        {mode === "model" ? (
          <div className="grid gap-2 sm:grid-cols-2">
            <label className="text-xs font-bold text-muted-foreground">
              {t("beauty.serviceCategory", { defaultValue: "Service category" })}
              <select
                value={categoryId}
                onChange={(e) => {
                  setCategoryId(e.target.value);
                  setSubcategoryId("");
                }}
                className="mt-1 w-full rounded-lg border border-[hsl(350,20%,88%)] px-3 py-2 text-sm font-medium text-foreground"
                data-testid="beauty-model-category"
              >
                <option value="">—</option>
                {styleCategories.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.label || c.id}
                  </option>
                ))}
              </select>
            </label>
            <label className="text-xs font-bold text-muted-foreground">
              {t("beauty.style", { defaultValue: "Style" })}
              <select
                value={subcategoryId}
                onChange={(e) => setSubcategoryId(e.target.value)}
                disabled={!category}
                className="mt-1 w-full rounded-lg border border-[hsl(350,20%,88%)] px-3 py-2 text-sm font-medium text-foreground disabled:opacity-50"
                data-testid="beauty-model-style"
              >
                <option value="">—</option>
                {(category?.subcategories || []).map((s) => (
                  <option key={s} value={s}>
                    {s}
                  </option>
                ))}
              </select>
            </label>
          </div>
        ) : null}
        <label className="block text-xs font-bold text-muted-foreground">
          {t("beauty.location", { defaultValue: "Where it’s done" })}
          <select
            value={serviceLocation}
            onChange={(e) => setServiceLocation(e.target.value as typeof serviceLocation)}
            className="mt-1 w-full rounded-lg border border-[hsl(350,20%,88%)] px-3 py-2 text-sm font-medium text-foreground"
          >
            <option value="at_business">{t("beauty.atBusiness", { defaultValue: "At salon" })}</option>
            <option value="at_customer">{t("beauty.atCustomer", { defaultValue: "At customer" })}</option>
            <option value="both">{t("beauty.locationBoth", { defaultValue: "Both" })}</option>
          </select>
        </label>
        <div className="flex gap-2">
          <input
            value={price}
            onChange={(e) => setPrice(e.target.value)}
            placeholder={t("beauty.price", { defaultValue: "Price" })}
            type="number"
            min="0"
            step="0.01"
            className="w-full rounded-lg border border-[hsl(350,20%,88%)] px-3 py-2 text-sm"
            data-testid="beauty-service-price"
          />
          <input
            value={duration}
            onChange={(e) => setDuration(e.target.value)}
            placeholder="Min"
            type="number"
            min="5"
            className="w-24 rounded-lg border border-[hsl(350,20%,88%)] px-3 py-2 text-sm"
            data-testid="beauty-service-duration"
          />
        </div>
        <textarea
          value={description}
          onChange={(e) => setDescription(e.target.value)}
          placeholder={t("beauty.descriptionOptional", {
            defaultValue: "Description (optional)",
          })}
          rows={2}
          className="w-full rounded-lg border border-[hsl(350,20%,88%)] px-3 py-2 text-sm"
        />
        {error && (
          <p className="text-xs font-semibold text-red-600" role="alert">
            {error}
          </p>
        )}
        {okMsg && (
          <p className="text-xs font-semibold text-[#065F46]" role="status">
            {okMsg}
          </p>
        )}
        <button
          type="button"
          disabled={busy}
          onClick={() => void onSave()}
          className="rounded-xl bg-[hsl(350,45%,38%)] px-4 py-2.5 text-sm font-bold text-white disabled:opacity-60"
          data-testid="beauty-save-service"
        >
          {busy
            ? t("common.loading", { defaultValue: "Saving…" })
            : editingId != null
              ? t("beauty.saveChanges", { defaultValue: "Save changes" })
              : t("beauty.save")}
        </button>
      </div>
    </div>
  );
}
