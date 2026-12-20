import { ServiceGallery, MediaOrder, mediaList, serviceCopy, phases, phase } from "@/components/services/ServiceGallery";
import { ServicesDynamicForm } from "@/components/services/ServicesDynamicForm";
import { SERVICES_FORM_LOCAL_SLUGS } from "@/lib/servicesFormSchemas";
import { useEffect, useState } from "react";
import { Link, useParams } from "wouter";
import { useTranslation } from "react-i18next";
import { ServicesPageGate } from "@/components/services/ServicesPageGate";
import { ServicesEmpty, ServicesShell } from "@/components/services/ServicesShell";
import { WasabiPhotoField } from "@/components/media/WasabiPhotoField";
import {
  createServicesOffering,
  deleteServicesOffering,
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
  const { t,i18n } = useTranslation();
  const copy=serviceCopy(i18n.language);
  const [filter,setFilter]=useState<typeof phases[number]>("all");
  const [owner,setOwner]=useState(false);
  const [services, setServices] = useState<ServicesOffering[]>([]);
  const [currency, setCurrency] = useState("USD");
  const [loading, setLoading] = useState(true);
  const [name, setName] = useState("");
  const [price, setPrice] = useState("");
  const [duration, setDuration] = useState("60");
  const [description, setDescription] = useState("");
  const [localCategories, setLocalCategories] = useState<Array<{slug: string; nameEn: string}>>([]);
  const [localSlug, setLocalSlug] = useState("");
  const [localAttrs, setLocalAttrs] = useState<Record<string, unknown>>({});
  function selectLocal(slug: string) {
    setLocalSlug(slug);
    setLocalAttrs({});
  }
  const [domainKind, setDomainKind] = useState<"local" | "digital">("local");
  const [priceType, setPriceType] = useState<"fixed" | "starting" | "quote" | "hourly">("quote");
  const [serviceLocation, setServiceLocation] = useState<
    "at_customer" | "at_business" | "both" | "remote"
  >("at_customer");
  const [deliveryDays, setDeliveryDays] = useState("3");
  const [includesText, setIncludesText] = useState("");
  const [photos, setPhotos] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [editingId, setEditingId] = useState<number | null>(null);

  function applyDomainKind(next: "local" | "digital") {
    setDomainKind(next);
    if (next === "digital") {
      setPriceType("fixed");
      setServiceLocation("remote");
    } else {
      setPriceType("quote");
      setServiceLocation("at_customer");
    }
  }

  function load() {
    setLoading(true);
    fetchMyServicesBusiness(id)
      .then((d) => {
        const assigned = (d.business.categories ?? []).filter(c => (SERVICES_FORM_LOCAL_SLUGS as readonly string[]).includes(c.slug));
        setLocalCategories(assigned);
        setLocalSlug(prev => assigned.some(c => c.slug === prev) ? prev : assigned[0]?.slug ?? "");
        setOwner(d.business.isOwner===true);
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

  async function onAdd(draft=false) {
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
      const descParts = [description.trim()];
      if (domainKind === "digital") {
        if (includesText.trim()) descParts.push(`Includes: ${includesText.trim()}`);
        if (deliveryDays.trim()) descParts.push(`Delivery: ${deliveryDays.trim()} day(s)`);
      }
      await createServicesOffering(id, {
        ...(domainKind === "local" && localSlug ? {
            categorySlug: localSlug,
            requireCategoryForm: true,
            categoryAttributes: {
              ...localAttrs, title: name.trim(), description: description.trim(),
              pricingModel: priceType, currency, priceMinor: priceType === "quote" ? 0 : Math.round((Number(price) || 0) * 100),
            },
          } : {}),
          name: name.trim(),
        priceType,
        priceMinor: priceType === "quote" ? 0 : Math.round((Number(price) || 0) * 100),
        durationMinutes: Number(duration) || 60,
        currency,
        description: descParts.filter(Boolean).join("\n\n"),
        imageUrl, gallery:photos.slice(1),
        serviceLocation: domainKind === "digital" ? "remote" : serviceLocation,
        status: draft?"draft":"active",
      });
      setLocalAttrs({});
      setName("");
      setPrice("");
      setDuration("60");
      setDescription("");
      setIncludesText("");
      setDeliveryDays("3");
      applyDomainKind(domainKind);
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

  function startEdit(s: ServicesOffering) {
    setEditingId(s.id);
    setName(s.name || "");
    const editPrice = s.price ?? (s.priceMinor ? s.priceMinor / 100 : "");
    setPrice(String(editPrice || ""));
    setDuration(String(s.durationMinutes || 60));
    setDescription(s.description || "");
    setPriceType((s.priceType as typeof priceType) || "fixed");
    setServiceLocation((s.serviceLocation as typeof serviceLocation) || "at_customer");
    setDomainKind(s.serviceLocation === "remote" ? "digital" : "local");
    setPhotos(mediaList([s.imageUrl,...s.gallery??[]]));
    setLocalSlug(s.categorySlug||"");
    setLocalAttrs(s.categoryAttributes||{});
    document.getElementById("service-editor")?.scrollIntoView({behavior:"smooth",block:"center"});
  }

  async function onSaveEdit() {
    if (!editingId) return;
    if (!name.trim()) {
      setError(t("services.nameRequired", { defaultValue: "Service name is required." }));
      return;
    }
    const imageUrl = photos[0];
    if (!imageUrl) {
      setError(t("services.serviceImageRequired", { defaultValue: "A service image is required." }));
      return;
    }
    setBusy(true);
    setError(null);
    try {
      await updateServicesOffering(id, editingId, {
        name: name.trim(),
        ...(domainKind==="local"&&localSlug?{categoryAttributes:{...localAttrs,title:name.trim(),description:description.trim(),pricingModel:priceType,currency,priceMinor:priceType==="quote"?0:Math.round(Number(price)*100)}}:{}),
        description: description.trim(),
        priceType,
        priceMinor: priceType === "quote" ? 0 : Math.round((Number(price) || 0) * 100),
        durationMinutes: Number(duration) || 60,
        imageUrl, gallery:photos.slice(1),
        serviceLocation: domainKind === "digital" ? "remote" : serviceLocation,

      });
      setEditingId(null);
      setName("");
      setPrice("");
      setDuration("60");
      setDescription("");
      setPhotos([]);
      applyDomainKind("local");
      load();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not save service");
    } finally {
      setBusy(false);
    }
  }

  async function onDelete(s: ServicesOffering) {
    if (!window.confirm(t("services.deleteServiceConfirm", { defaultValue: `Delete “${s.name}”?` }))) {
      return;
    }
    setBusy(true);
    setError(null);
    try {
      await deleteServicesOffering(id, s.id);
      if (editingId === s.id) setEditingId(null);
      load();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not delete service");
    } finally {
      setBusy(false);
    }
  }

  useEffect(()=>{
    const target=services.find(s=>s.id===Number(new URLSearchParams(location.search).get("edit")));
    if(target){startEdit(target);history.replaceState(null,"",location.pathname)}
  },[services]);
  const available=services.filter(s=>s.status!=="deleted");
  const visibleServices=available.filter(s=>filter==="all"||phase(s)===filter);

  return (
    <div>
      <CenterNav businessId={id} />
      {!owner?<p>{t(loading?"services.loading":"services.accessRestricted")}</p>:<>
      <div className="my-4 flex flex-wrap items-center justify-between gap-2"><h1 className="text-2xl font-black">{copy.mine}</h1><a className="rounded-xl bg-green-700 px-4 py-3 font-bold text-white" href="#service-editor">＋ {copy.add}</a></div>
      <div className="mb-4 flex flex-wrap gap-2">{phases.map(key=><button key={key} aria-pressed={key===filter} className="rounded-xl border bg-white px-3 py-3 text-sm font-bold text-green-900 aria-pressed:bg-green-700 aria-pressed:text-white" onClick={()=>setFilter(key)}>{copy[key]} ({available.filter(s=>key==="all"||phase(s)===key).length})</button>)}</div>
      {loading ? (
        <p className="text-sm text-muted-foreground">{t("services.loading")}</p>
      ) : visibleServices.length === 0 ? (
        <ServicesEmpty title={t("services.emptyServicesTitle")} body="" />
      ) : (
        <div className="space-y-2">
          {visibleServices.map((s) => (
            <div
              key={s.id}
              className="space-y-3 rounded-3xl border bg-white p-4 text-zinc-950 shadow-sm">
              <ServiceGallery title={s.name} items={[s.imageUrl,...s.gallery??[]]}/>
              <div>
                <div className="min-w-0">
                  <p className="truncate text-sm font-bold">{s.name}</p>
                  <p className="text-xs text-muted-foreground">
                    {formatServicesOfferPrice(s)} · {s.serviceLocation === "remote" ? "Remote" : "On-site"} · {s.durationMinutes} min · {copy[phase(s)]}
                  </p>
                </div>
              </div>
              <div className="grid grid-cols-2 gap-2 border-t pt-3 sm:grid-cols-4 [&>button]:min-h-11 [&>button]:rounded-xl [&>button]:border">
                <Link href={`/services/service/${s.id}`} className="rounded-xl bg-green-50 p-3 text-center text-sm font-bold text-green-800">{copy.preview}</Link>
                <button
                  type="button"
                  onClick={() => startEdit(s)}
                  className="text-xs font-semibold text-[hsl(152,45%,40%)]"
                  data-testid={`services-edit-${s.id}`}
                >
                  {t("services.edit", { defaultValue: "Edit" })}
                </button>
                <button
                  type="button"
                  onClick={() => void toggleStatus(s)}
                  className="text-xs font-semibold text-[hsl(152,45%,40%)]"
                >
                  {s.status==="active"?copy.pause:s.status==="draft"?copy.publish:copy.reopen}
                </button>
                <button
                  type="button"
                  onClick={() => void onDelete(s)}
                  className="text-xs font-semibold text-[hsl(0,55%,42%)]"
                  data-testid={`services-delete-${s.id}`}
                >
                  {t("services.delete", { defaultValue: "Delete" })}
                </button>
              </div>
            </div>
          ))}
        </div>
      )}

      <div className="mt-4 space-y-2 rounded-2xl border border-[hsl(152,20%,88%)] bg-white p-3" id="service-editor" data-testid="services-add-service">
        <p className="text-sm font-extrabold">
          {editingId
            ? t("services.editService", { defaultValue: "Edit service" })
            : t("services.addService")}
        </p>
        <div className="grid grid-cols-2 gap-2" data-testid="services-add-domain">
          <button
            type="button"
            onClick={() => applyDomainKind("local")}
            className={`rounded-xl px-3 py-2.5 text-left text-xs font-bold ${
              domainKind === "local"
                ? "bg-[hsl(152,45%,38%)] text-white"
                : "border border-[hsl(152,20%,88%)] bg-white"
            }`}
          >
            {t("services.localServices", { defaultValue: "Local" })}
            <span className={`mt-0.5 block text-[10px] font-medium ${domainKind === "local" ? "text-white/85" : "text-muted-foreground"}`}>
              {t("services.localAddHint", { defaultValue: "Trade + zone · quote" })}
            </span>
          </button>
          <button
            type="button"
            onClick={() => applyDomainKind("digital")}
            className={`rounded-xl px-3 py-2.5 text-left text-xs font-bold ${
              domainKind === "digital"
                ? "bg-[hsl(152,45%,38%)] text-white"
                : "border border-[hsl(152,20%,88%)] bg-white"
            }`}
          >
            {t("services.digitalServices", { defaultValue: "Digital" })}
            <span className={`mt-0.5 block text-[10px] font-medium ${domainKind === "digital" ? "text-white/85" : "text-muted-foreground"}`}>
              {t("services.digitalAddHint", { defaultValue: "Fixed price · delivery" })}
            </span>
          </button>
        </div>
        <WasabiPhotoField
          value={photos}
          onChange={setPhotos}
          max={12}
          required
          label={
            domainKind === "digital"
              ? t("services.workSamples", { defaultValue: "Work samples / cover" })
              : t("services.servicePhoto", { defaultValue: "Service photo" })
          }
          primaryClassName="bg-[hsl(152,45%,38%)] text-white"
          outlineClassName="border border-[hsl(152,20%,88%)] bg-white text-[hsl(152,45%,28%)]"
        />
        <MediaOrder items={photos} change={setPhotos}/>
        {domainKind === "local" && localSlug && <>
          <select disabled={!!editingId} aria-label={t("services.category", {defaultValue: "Category"})}
            className="w-full rounded-lg border p-3" value={localSlug} onChange={e => selectLocal(e.target.value)}>
            {localCategories.map(c => <option key={c.slug} value={c.slug}>{c.nameEn}</option>)}
          </select>
          <ServicesDynamicForm purpose="publish" categorySlug={localSlug}
            hiddenKeys={["title", "description", "pricingModel", "priceMinor", "currency"]}
            values={{ ...localAttrs, pricingModel: priceType }} onChange={setLocalAttrs} />
        </>}
        <input
          value={name}
          onChange={(e) => setName(e.target.value)}
          placeholder={
            domainKind === "digital"
              ? t("services.gigTitle", { defaultValue: "Offer title (e.g. Logo design)" })
              : t("services.serviceName", { defaultValue: "Service name (e.g. Plumbing)" })
          }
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
              {domainKind === "local" ? (
                <>
                  <option value="starting">{t("services.priceStarting", { defaultValue: "Starting at" })}</option>
                  <option value="hourly">{t("services.priceHourly", { defaultValue: "Hourly" })}</option>
                  <option value="quote">{t("services.priceQuote", { defaultValue: "On quote" })}</option>
                </>
              ) : null}
            </select>
          </label>
          {domainKind === "local" ? (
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
              </select>
            </label>
          ) : (
            <label className="text-xs font-bold text-muted-foreground">
              {t("services.deliveryDays", { defaultValue: "Delivery days" })}
              <input
                value={deliveryDays}
                onChange={(e) => setDeliveryDays(e.target.value)}
                type="number"
                min="1"
                className="mt-1 w-full rounded-lg border border-[hsl(152,20%,88%)] px-3 py-2 text-sm font-medium text-foreground"
              />
            </label>
          )}
        </div>
        {domainKind === "digital" ? (
          <textarea
            value={includesText}
            onChange={(e) => setIncludesText(e.target.value)}
            placeholder={t("services.offerIncludes", {
              defaultValue: "What the client receives (files, revisions…)",
            })}
            rows={2}
            className="w-full rounded-lg border border-[hsl(152,20%,88%)] px-3 py-2 text-sm"
          />
        ) : null}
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
        <div className="flex gap-2">
          <button
            type="button"
            disabled={busy}
            onClick={() => void (editingId ? onSaveEdit() : onAdd())}
            className="rounded-xl bg-[hsl(152,45%,38%)] px-4 py-2.5 text-sm font-bold text-white disabled:opacity-60"
          >
            {t("services.save")}
          </button>
          {!editingId&&<button type="button" className="rounded-xl border px-3 py-2 text-sm font-bold" disabled={busy} onClick={()=>void onAdd(true)}>{t("services.saveDigitalDraft",{defaultValue:"Save draft"})}</button>}
          {editingId ? (
            <button
              type="button"
              disabled={busy}
              onClick={() => {
                setEditingId(null);
                setName("");
                setPrice("");
                setDuration("60");
                setDescription("");
                setPhotos([]);
                applyDomainKind("local");
              }}
              className="rounded-xl border border-[hsl(152,20%,88%)] bg-white px-4 py-2.5 text-sm font-bold"
            >
              {t("services.cancel", { defaultValue: "Cancel" })}
            </button>
          ) : null}
        </div>
      </div>
      </>}
    </div>
  );
}
