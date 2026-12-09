import { useEffect, useMemo, useRef, useState } from "react";
import { useParams } from "wouter";
import { useTranslation } from "react-i18next";
import { BeautyPageGate } from "@/components/beauty/BeautyPageGate";
import { BeautyEmpty, BeautyShell } from "@/components/beauty/BeautyShell";
import { WasabiPhotoField } from "@/components/media/WasabiPhotoField";
import { BARBERSHOP_CATEGORIES } from "@/lib/barbershopCategories";
import {
  createBeautyService,
  fetchMyBeautyBusiness,
  formatBeautyPrice,
  updateBeautyService,
  type BeautyService,
} from "@/lib/beautyApi";
import { CenterNav } from "./CenterNav";

const DRAFT_KEY = (id: number) => `flexa_beauty_service_draft_${id}_v2`;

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
  const [loading, setLoading] = useState(true);
  const [mode, setMode] = useState<"service" | "model">("service");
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

  const category = useMemo(
    () => BARBERSHOP_CATEGORIES.find((c) => c.id === categoryId),
    [categoryId],
  );

  function load() {
    setLoading(true);
    fetchMyBeautyBusiness(id)
      .then((d) => {
        setServices(d.services ?? []);
        setCurrency(d.business?.currency || "USD");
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
          }),
        );
      } catch {
        /* ignore */
      }
    }, 400);
    return () => window.clearTimeout(timer);
  }, [id, name, price, duration, description, photos, categoryId, subcategoryId, serviceLocation, mode]);

  async function onAdd() {
    if (!name.trim()) {
      setError(t("beauty.nameRequired", { defaultValue: "Service name is required." }));
      return;
    }
    const imageUrl = photos[0];
    if (!imageUrl) {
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
    try {
      await createBeautyService(id, {
        name: name.trim(),
        priceMinor: Math.round(dollars * 100),
        durationMinutes: Number(duration) || 60,
        currency,
        description: description.trim(),
        imageUrl,
        imageUrls: photos.slice(0, 6),
        categorySlug: categoryId || undefined,
        subcategorySlug: subcategoryId || undefined,
        serviceLocation,
        acceptedPaymentModes: ["full", "deposit", "pay_at_location"],
        depositRequired: true,
        depositType: "percent",
        depositMinor: 20,
        status: "active",
      });
      setName("");
      setPrice("");
      setDuration("60");
      setDescription("");
      setCategoryId("");
      setSubcategoryId("");
      setServiceLocation("at_business");
      setPhotos([]);
      localStorage.removeItem(DRAFT_KEY(id));
      load();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not create service");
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

  return (
    <div>
      <CenterNav businessId={id} />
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
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => void toggleStatus(s)}
                className="shrink-0 text-xs font-semibold text-[hsl(350,45%,40%)]"
              >
                {s.status === "active" ? "Deactivate" : "Activate"}
              </button>
            </div>
          ))}
        </div>
      )}

      <div
        ref={formRef}
        id="add-model"
        className="mt-4 space-y-2 rounded-2xl border border-[hsl(350,20%,88%)] bg-white p-3"
      >
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={() => setMode("model")}
            className={`rounded-lg px-3 py-1.5 text-xs font-bold ${
              mode === "model"
                ? "bg-[#087A36] text-white"
                : "border border-[hsl(350,20%,88%)] text-[hsl(350,25%,30%)]"
            }`}
            data-testid="beauty-mode-model"
          >
            {t("beauty.addModel", { defaultValue: "Add Model" })}
          </button>
          <button
            type="button"
            onClick={() => setMode("service")}
            className={`rounded-lg px-3 py-1.5 text-xs font-bold ${
              mode === "service"
                ? "bg-[#087A36] text-white"
                : "border border-[hsl(350,20%,88%)] text-[hsl(350,25%,30%)]"
            }`}
            data-testid="beauty-mode-service"
          >
            {t("beauty.addService", { defaultValue: "Add Service" })}
          </button>
        </div>
        <p className="text-sm font-extrabold">
          {mode === "model"
            ? t("beauty.addModel", { defaultValue: "Add Model" })
            : t("beauty.addService")}
        </p>
        <p className="text-xs text-muted-foreground">
          {mode === "model"
            ? t("beauty.addModelHint", {
                defaultValue:
                  "Publish a style (fade, braids…) with photo, price and duration. Clients can book from the photo.",
              })
            : t("beauty.addServiceHint", {
                defaultValue: "Add a bookable service with photo, price and duration.",
              })}
        </p>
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
                {BARBERSHOP_CATEGORIES.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.id}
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
          />
          <input
            value={duration}
            onChange={(e) => setDuration(e.target.value)}
            placeholder="Min"
            type="number"
            min="5"
            className="w-24 rounded-lg border border-[hsl(350,20%,88%)] px-3 py-2 text-sm"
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
        <button
          type="button"
          disabled={busy}
          onClick={() => void onAdd()}
          className="rounded-xl bg-[hsl(350,45%,38%)] px-4 py-2.5 text-sm font-bold text-white disabled:opacity-60"
          data-testid="beauty-save-service"
        >
          {busy
            ? t("common.loading", { defaultValue: "Saving…" })
            : t("beauty.save")}
        </button>
      </div>
    </div>
  );
}
