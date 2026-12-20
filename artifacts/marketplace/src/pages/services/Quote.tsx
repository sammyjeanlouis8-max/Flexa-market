import { useEffect, useMemo, useState } from "react";
import { Link, useLocation } from "wouter";
import { useTranslation } from "react-i18next";
import { ServicesPageGate } from "@/components/services/ServicesPageGate";
import { ServicesShell } from "@/components/services/ServicesShell";
import { WasabiPhotoField } from "@/components/media/WasabiPhotoField";
import {
  createServicesQuote,
  fetchServicesBusiness,
  fetchServicesOffering,
  formatServicesOfferPrice,
  type ServicesBusiness,
  type ServicesOffering,
} from "@/lib/servicesApi";
import { ServicesDynamicForm } from "@/components/services/ServicesDynamicForm";
import { SERVICES_PRIMARY_CATEGORIES } from "@/lib/servicesCategoriesCatalog";

function readParams(): { businessId: number; serviceId: number | null } {
  if (typeof window === "undefined") return { businessId: NaN, serviceId: null };
  const qs = new URLSearchParams(window.location.search);
  const businessId = Number(qs.get("businessId") || "");
  const serviceIdRaw = qs.get("serviceId") || qs.get("offeringId");
  const serviceId = serviceIdRaw ? Number(serviceIdRaw) : null;
  return {
    businessId,
    serviceId: serviceId != null && Number.isFinite(serviceId) ? serviceId : null,
  };
}

function newIdempotencyKey(): string {
  if (typeof crypto !== "undefined" && "randomUUID" in crypto) return crypto.randomUUID();
  return `quote-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
}

export default function ServicesQuotePage() {
  return (
    <ServicesPageGate>
      <ServicesShell
        title="Request a quote"
        subtitle="Describe the job. The pro replies with price and timing."
      >
        <Body />
      </ServicesShell>
    </ServicesPageGate>
  );
}

function Body() {
  const { t } = useTranslation();
  const [, setLocation] = useLocation();
  const params = useMemo(() => readParams(), []);
  const [business, setBusiness] = useState<ServicesBusiness | null>(null);
  const [service, setService] = useState<ServicesOffering | null>(null);
  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [address, setAddress] = useState("");
  const [photos, setPhotos] = useState<string[]>([]);
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [doneId, setDoneId] = useState<number | null>(null);
  const [idemKey] = useState(() => newIdempotencyKey());
  const [categorySlug, setCategorySlug] = useState("");
  const [requestAttributes, setRequestAttributes] = useState<Record<string, unknown>>({});

  useEffect(() => {
    if (!Number.isFinite(params.businessId)) return;
    let cancelled = false;
    fetchServicesBusiness(params.businessId)
      .then((biz) => {
        if (!cancelled) setBusiness(biz);
      })
      .catch(() => undefined);
    if (params.serviceId) {
      fetchServicesOffering(params.serviceId)
        .then((data) => {
          if (!cancelled) {
            setService(data.service);
            if (!title) setTitle(data.service.name);
            const slug = String((data.service as any).categorySlug || "").trim();
            if (slug) setCategorySlug(slug);
          }
        })
        .catch(() => undefined);
    }
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [params.businessId, params.serviceId]);

  const isRemote = service?.serviceLocation === "remote";
  const allowedSlugs = (params.serviceId && !service ? [] : business?.categories ?? [])
    .filter(c => c.kind === (isRemote ? "digital" : "local") &&
      (!service?.categorySlug || c.slug === service.categorySlug) &&
      (service?.categoryId == null || c.id === service.categoryId)).map(c => c.slug);
  useEffect(() => {
    setCategorySlug(prev => allowedSlugs.includes(prev) ? prev : allowedSlugs.length === 1 ? allowedSlugs[0]! : "");
    setRequestAttributes({});
  }, [allowedSlugs.join("|")]);

  async function submit() {
    if (!allowedSlugs.includes(categorySlug)) {
      setError(t("services.category", { defaultValue: "Choose a service category" })); return;
    }
    if (!description.trim()) {
      setError(t("services.quoteRequired", { defaultValue: "Please describe what you need." }));
      return;
    }
    if (!Number.isFinite(params.businessId)) {
      setError(t("services.loadError", { defaultValue: "Missing business" }));
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const notes = [
        description.trim(),
        photos.length ? `Photos: ${photos.join(" ")}` : "",
      ]
        .filter(Boolean)
        .join("\n\n");
      const quote = await createServicesQuote({
        businessId: params.businessId,
        serviceId: params.serviceId,
        offeringId: params.serviceId,
        title: title.trim() || service?.name || "Quote request",
        description: notes,
        customerNotes: notes,
        serviceLocation: service?.serviceLocation || "at_customer",
        customerAddress: isRemote ? undefined : address.trim() || undefined,
        idempotencyKey: idemKey,
        categorySlug: categorySlug || undefined,
        requestAttributes,
        requireCategoryForm: Boolean(categorySlug && Object.keys(requestAttributes).length),
      });
      setDoneId(quote.id);
      setConfirmOpen(false);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not request quote");
    } finally {
      setBusy(false);
    }
  }

  if (doneId) {
    return (
      <div className="mx-auto max-w-lg space-y-4 rounded-2xl border border-[hsl(152,20%,88%)] bg-white p-5">
        <h2 className="text-lg font-extrabold text-[hsl(152,45%,28%)]">
          {t("services.quoteSentTitle", { defaultValue: "Quote requested" })}
        </h2>
        <p className="text-sm text-muted-foreground">
          {t("services.quoteSentBody", {
            defaultValue: "The pro will reply with a quote. You can track it in My quotes.",
          })}
        </p>
        <div className="flex flex-wrap gap-2">
          <Link
            href="/services/my-quotes"
            className="inline-flex rounded-xl bg-[hsl(152,45%,38%)] px-4 py-2.5 text-sm font-bold text-white"
          >
            {t("services.myQuotes", { defaultValue: "My quotes" })}
          </Link>
          <button
            type="button"
            className="inline-flex rounded-xl border border-[hsl(152,30%,80%)] px-4 py-2.5 text-sm font-bold"
            onClick={() => setLocation("/services/discover")}
          >
            {t("services.backDiscover", { defaultValue: "Back to Services" })}
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-lg space-y-4">
      {(business || service) && (
        <div className="rounded-xl border border-[hsl(152,20%,88%)] bg-white p-4">
          {service ? (
            <>
              <p className="text-sm font-extrabold">{service.name}</p>
              <p className="text-xs text-muted-foreground">
                {business?.name} · {formatServicesOfferPrice(service)}
              </p>
            </>
          ) : (
            <p className="text-sm font-extrabold">{business?.name}</p>
          )}
        </div>
      )}

      <div className="space-y-3 rounded-2xl border border-[hsl(152,20%,88%)] bg-white p-4">
        <label className="block text-xs font-bold uppercase tracking-wide text-muted-foreground">
          {t("services.category", { defaultValue: "Category" })}
        </label>
        <select
          value={categorySlug}
          onChange={(e) => {
            setCategorySlug(e.target.value);
            setRequestAttributes({});
          }}
          className="h-11 w-full rounded-xl border border-[hsl(152,20%,88%)] px-3 text-sm"
          data-testid="services-quote-category"
        >
          <option value="">—</option>
          {SERVICES_PRIMARY_CATEGORIES.filter(c => allowedSlugs.includes(c.slug)).map((c) => (
            <option key={c.slug} value={c.slug}>
              {t(c.labelKey, { defaultValue: c.slug })}
            </option>
          ))}
        </select>
        {categorySlug ? (
          <ServicesDynamicForm
            categorySlug={categorySlug}
            purpose="request"
            values={requestAttributes}
            onChange={setRequestAttributes}
          />
        ) : null}

        <label className="block text-xs font-bold uppercase tracking-wide text-muted-foreground">
          {t("services.quoteTitle", { defaultValue: "Title (optional)" })}
        </label>
        <input
          value={title}
          onChange={(e) => setTitle(e.target.value)}
          className="h-11 w-full rounded-xl border border-[hsl(152,20%,88%)] px-3 text-sm"
          placeholder={t("services.quoteTitlePlaceholder", {
            defaultValue: "e.g. Kitchen faucet install",
          })}
        />

        <label className="block text-xs font-bold uppercase tracking-wide text-muted-foreground">
          {t("services.quoteDescribe", { defaultValue: "Describe the job" })}
        </label>
        <textarea
          value={description}
          onChange={(e) => setDescription(e.target.value)}
          rows={5}
          className="w-full rounded-xl border border-[hsl(152,20%,88%)] px-3 py-2 text-sm"
          placeholder={t("services.quotePlaceholder", {
            defaultValue: "What do you need done?",
          })}
        />

        {!isRemote ? (
          <>
            <label className="block text-xs font-bold uppercase tracking-wide text-muted-foreground">
              {t("services.quoteAddress", { defaultValue: "Location / commune (optional)" })}
            </label>
            <input
              value={address}
              onChange={(e) => setAddress(e.target.value)}
              className="h-11 w-full rounded-xl border border-[hsl(152,20%,88%)] px-3 text-sm"
              placeholder="Delmas, Port-au-Prince…"
            />
          </>
        ) : (
          <p className="rounded-lg bg-[hsl(152,35%,96%)] px-3 py-2 text-xs text-[hsl(152,30%,30%)]">
            {t("services.remoteNoAddress", {
              defaultValue: "Remote service — no commune/address required.",
            })}
          </p>
        )}

        <div>
          <p className="mb-2 text-xs font-bold uppercase tracking-wide text-muted-foreground">
            {t("services.quotePhotos", { defaultValue: "Photos (optional)" })}
          </p>
          <WasabiPhotoField value={photos} onChange={setPhotos} max={4} />
        </div>

        {error ? (
          <p className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700">
            {error}
          </p>
        ) : null}

        {!confirmOpen ? (
          <button
            type="button"
            disabled={busy}
            onClick={() => {
              if (!description.trim()) {
                setError(
                  t("services.quoteRequired", { defaultValue: "Please describe what you need." }),
                );
                return;
              }
              setError(null);
              setConfirmOpen(true);
            }}
            className="inline-flex h-11 w-full items-center justify-center rounded-xl bg-[hsl(152,45%,38%)] text-sm font-extrabold text-white disabled:opacity-60"
            data-testid="services-quote-review"
          >
            {t("services.reviewQuote", { defaultValue: "Review & send" })}
          </button>
        ) : (
          <div className="space-y-2 rounded-xl border border-[hsl(152,30%,80%)] bg-[hsl(152,35%,97%)] p-3">
            <p className="text-sm font-bold">
              {t("services.confirmQuote", {
                defaultValue: "Send this quote request to the professional?",
              })}
            </p>
            <div className="flex gap-2">
              <button
                type="button"
                disabled={busy}
                onClick={() => void submit()}
                className="inline-flex h-11 flex-1 items-center justify-center rounded-xl bg-[hsl(152,45%,38%)] text-sm font-extrabold text-white disabled:opacity-60"
                data-testid="services-quote-confirm"
              >
                {busy
                  ? t("common.loading", { defaultValue: "Sending…" })
                  : t("services.sendQuote", { defaultValue: "Confirm & send" })}
              </button>
              <button
                type="button"
                disabled={busy}
                onClick={() => setConfirmOpen(false)}
                className="inline-flex h-11 items-center justify-center rounded-xl border px-4 text-sm font-bold"
              >
                {t("common.cancel", { defaultValue: "Edit" })}
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
