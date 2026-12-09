import { useEffect, useState } from "react";
import { useParams } from "wouter";
import { useTranslation } from "react-i18next";
import { ServicesPageGate } from "@/components/services/ServicesPageGate";
import { ServicesEmpty, ServicesShell } from "@/components/services/ServicesShell";
import { WasabiPhotoField } from "@/components/media/WasabiPhotoField";
import {
  createServicesOffering,
  fetchMyServicesBusiness,
  formatServicesOfferPrice,
  updateServicesOffering,
  type ServicesOffering,
} from "@/lib/servicesApi";
import { CenterNav } from "./CenterNav";

const DRAFT_KEY = (id: number) => `flexa_services_offering_draft_${id}_v1`;

export default function ServicesCenterServices() {
  const { businessId } = useParams<{ businessId: string }>();
  return (
    <ServicesPageGate requireAuth>
      <ServicesShell title="Services">
        <Body id={Number(businessId)} />
      </ServicesShell>
    </ServicesPageGate>
  );
}

function Body({ id }: { id: number }) {
  const { t } = useTranslation();
  const [services, setServices] = useState<ServicesOffering[]>([]);
  const [currency, setCurrency] = useState("USD");
  const [loading, setLoading] = useState(true);
  const [name, setName] = useState("");
  const [price, setPrice] = useState("");
  const [duration, setDuration] = useState("60");
  const [description, setDescription] = useState("");
  const [priceType, setPriceType] = useState<"fixed" | "starting" | "quote" | "hourly">("fixed");
  const [serviceLocation, setServiceLocation] = useState<
    "at_customer" | "at_business" | "both" | "remote"
  >("at_customer");
  const [photos, setPhotos] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  function load() {
    setLoading(true);
    fetchMyServicesBusiness(id)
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
    try {
      const raw = localStorage.getItem(DRAFT_KEY(id));
      if (!raw) return;
      const parsed = JSON.parse(raw) as {
        name?: string;
        price?: string;
        duration?: string;
        description?: string;
        photos?: string[];
      };
      if (parsed.name) setName(parsed.name);
      if (parsed.price) setPrice(parsed.price);
      if (parsed.duration) setDuration(parsed.duration);
      if (parsed.description) setDescription(parsed.description);
      if (parsed.photos?.length) setPhotos(parsed.photos);
    } catch {
      /* ignore */
    }
  }, [id]);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      try {
        localStorage.setItem(
          DRAFT_KEY(id),
          JSON.stringify({ name, price, duration, description, photos }),
        );
      } catch {
        /* ignore */
      }
    }, 400);
    return () => window.clearTimeout(timer);
  }, [id, name, price, duration, description, photos]);

  async function onAdd() {
    if (!name.trim()) {
      setError(t("services.nameRequired", { defaultValue: "Service name is required." }));
      return;
    }
    const imageUrl = photos[0];
    if (!imageUrl) {
      setError(
        t("services.serviceImageRequired", {
          defaultValue: "A service image is required before publishing.",
        }),
      );
      return;
    }
    setBusy(true);
    setError(null);
    try {
      await createServicesOffering(id, {
        name: name.trim(),
        priceType,
        priceMinor: priceType === "quote" ? 0 : Math.round((Number(price) || 0) * 100),
        durationMinutes: Number(duration) || 60,
        currency,
        description: description.trim(),
        imageUrl,
        serviceLocation,
        status: "active",
      });
      setName("");
      setPrice("");
      setDuration("60");
      setDescription("");
      setPriceType("fixed");
      setServiceLocation("at_customer");
      setPhotos([]);
      localStorage.removeItem(DRAFT_KEY(id));
      load();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not create service");
    } finally {
      setBusy(false);
    }
  }

  async function toggleStatus(s: ServicesOffering) {
    try {
      setError(null);
      await updateServicesOffering(id, s.id, {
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
        <p className="text-sm text-muted-foreground">{t("services.loading")}</p>
      ) : services.length === 0 ? (
        <ServicesEmpty title={t("services.emptyServicesTitle")} body="" />
      ) : (
        <div className="space-y-2">
          {services.map((s) => (
            <div
              key={s.id}
              className="flex items-center justify-between gap-3 rounded-xl border border-[hsl(152,20%,88%)] bg-white px-3 py-3"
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
                    {formatServicesOfferPrice(s)} · {s.serviceLocation === "remote" ? "Remote" : "On-site"} · {s.durationMinutes} min · {s.status}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => void toggleStatus(s)}
                className="shrink-0 text-xs font-semibold text-[hsl(152,45%,40%)]"
              >
                {s.status === "active" ? "Deactivate" : "Activate"}
              </button>
            </div>
          ))}
        </div>
      )}

      <div className="mt-4 space-y-2 rounded-2xl border border-[hsl(152,20%,88%)] bg-white p-3">
        <p className="text-sm font-extrabold">{t("services.addService")}</p>
        <WasabiPhotoField
          value={photos}
          onChange={setPhotos}
          max={1}
          required
          label={t("services.servicePhoto", { defaultValue: "Service photo" })}
          primaryClassName="bg-[hsl(152,45%,38%)] text-white"
          outlineClassName="border border-[hsl(152,20%,88%)] bg-white text-[hsl(152,45%,28%)]"
        />
        <input
          value={name}
          onChange={(e) => setName(e.target.value)}
          placeholder={t("services.serviceName", { defaultValue: "Service name" })}
          className="w-full rounded-lg border border-[hsl(152,20%,88%)] px-3 py-2 text-sm"
        />
        <div className="grid gap-2 sm:grid-cols-2">
          <label className="text-xs font-bold text-muted-foreground">
            {t("services.priceModel", { defaultValue: "Pricing" })}
            <select
              value={priceType}
              onChange={(e) => setPriceType(e.target.value as typeof priceType)}
              className="mt-1 w-full rounded-lg border border-[hsl(152,20%,88%)] px-3 py-2 text-sm font-medium text-foreground"
              data-testid="services-price-type"
            >
              <option value="fixed">{t("services.priceFixed", { defaultValue: "Fixed price" })}</option>
              <option value="starting">{t("services.priceStarting", { defaultValue: "Starting at" })}</option>
              <option value="hourly">{t("services.priceHourly", { defaultValue: "Hourly" })}</option>
              <option value="quote">{t("services.priceQuote", { defaultValue: "On quote" })}</option>
            </select>
          </label>
          <label className="text-xs font-bold text-muted-foreground">
            {t("services.deliveryMode", { defaultValue: "How it’s done" })}
            <select
              value={serviceLocation}
              onChange={(e) => setServiceLocation(e.target.value as typeof serviceLocation)}
              className="mt-1 w-full rounded-lg border border-[hsl(152,20%,88%)] px-3 py-2 text-sm font-medium text-foreground"
              data-testid="services-delivery-mode"
            >
              <option value="at_customer">{t("services.onSiteCustomer", { defaultValue: "On-site (customer)" })}</option>
              <option value="at_business">{t("services.onSiteBusiness", { defaultValue: "On-site (at shop)" })}</option>
              <option value="both">{t("services.bothLocations", { defaultValue: "On-site both" })}</option>
              <option value="remote">{t("services.remote", { defaultValue: "Remote" })}</option>
            </select>
          </label>
        </div>
        <div className="flex gap-2">
          <input
            value={price}
            onChange={(e) => setPrice(e.target.value)}
            placeholder={
              priceType === "quote"
                ? t("services.priceN/A", { defaultValue: "N/A (on quote)" })
                : t("services.price", { defaultValue: "Price" })
            }
            type="number"
            min="0"
            step="0.01"
            disabled={priceType === "quote"}
            className="w-full rounded-lg border border-[hsl(152,20%,88%)] px-3 py-2 text-sm disabled:bg-muted"
          />
          <input
            value={duration}
            onChange={(e) => setDuration(e.target.value)}
            placeholder="Min"
            type="number"
            min="5"
            className="w-24 rounded-lg border border-[hsl(152,20%,88%)] px-3 py-2 text-sm"
          />
        </div>
        <textarea
          value={description}
          onChange={(e) => setDescription(e.target.value)}
          placeholder={t("services.descriptionOptional", {
            defaultValue: "Description (optional)",
          })}
          rows={2}
          className="w-full rounded-lg border border-[hsl(152,20%,88%)] px-3 py-2 text-sm"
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
          className="rounded-xl bg-[hsl(152,45%,38%)] px-4 py-2.5 text-sm font-bold text-white disabled:opacity-60"
        >
          {t("services.save")}
        </button>
      </div>
    </div>
  );
}
