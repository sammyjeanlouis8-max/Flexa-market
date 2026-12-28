import { requireTrustedUploadPath } from "@workspace/object-storage-web";
import { useCallback, useEffect, useState, type FormEvent } from "react";
import { useTranslation } from "react-i18next";
import { ImagePlus, MapPin, Pencil, Plus } from "lucide-react";
import { WholesalePageGate } from "@/components/wholesale/WholesalePageGate";
import { WholesaleEmpty, WholesaleShell } from "@/components/wholesale/WholesaleShell";
import {
  wholesaleBtnFormSubmit,
  wholesaleBtnPrimary,
} from "@/components/wholesale/wholesaleButtons";
import { CountryPicker } from "@/components/wholesale/CountryPicker";
import { WarehouseAddressInput } from "@/components/wholesale/WarehouseAddressInput";
import {
  createWarehouse,
  fetchWarehouses,
  patchWarehouse,
  type WholesaleWarehouse,
} from "@/lib/wholesaleApi";
import { validateWarehouse } from "@/lib/wholesaleWarehouseValidation";

const emptyForm = () => ({
  name: "",
  country: "Haiti",
  region: "",
  city: "",
  address: "",
  email: "",
  phone: "",
  logoUrl: "",
  coverImageUrl: "",
  description: "",
  latitude: "",
  longitude: "",
  postalCode: "",
  placeId: "",
  addressSource: "manual" as "manual" | "suggestion",
  addressVisibility: "private" as "private" | "public",
  photos: [] as string[],
});

type WarehouseDraft = ReturnType<typeof emptyForm>;

function warehouseDraftUserId(): string {
  try {
    const raw = localStorage.getItem("flexamarket_user_cache");
    const parsed = raw ? JSON.parse(raw) : null;
    return parsed?.id != null ? String(parsed.id) : "anon";
  } catch {
    return "anon";
  }
}

function warehouseDraftKey(slot: string): string {
  return `flexa_wholesale_warehouse_draft_v1:${warehouseDraftUserId()}:${slot}`;
}

function warehouseDraftHasContent(draft: WarehouseDraft | null): boolean {
  if (!draft) return false;
  return Boolean(
    draft.name?.trim() ||
      draft.address?.trim() ||
      draft.email?.trim() ||
      draft.phone?.trim() ||
      draft.description?.trim() ||
      draft.postalCode?.trim() ||
      draft.logoUrl ||
      draft.coverImageUrl ||
      draft.photos.length,
  );
}

function readWarehouseDraft(slot: string): WarehouseDraft | null {
  try {
    const raw = localStorage.getItem(warehouseDraftKey(slot));
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== "object") return null;
    const draft = { ...emptyForm(), ...parsed, photos: Array.isArray(parsed.photos) ? parsed.photos : [] };
    return warehouseDraftHasContent(draft) ? draft : null;
  } catch {
    return null;
  }
}

function writeWarehouseDraft(slot: string, form: WarehouseDraft) {
  try {
    localStorage.setItem(warehouseDraftKey(slot), JSON.stringify(form));
  } catch {
    // Draft persistence must not block the form.
  }
}

function clearWarehouseDraft(slot: string) {
  try {
    localStorage.removeItem(warehouseDraftKey(slot));
  } catch {
    // Ignore storage cleanup failures.
  }
}

async function uploadWarehousePhoto(file: File): Promise<string> {
  const token = localStorage.getItem("flexamarket_token") ?? "";
  const mime = file.type || "image/jpeg";
  const presignRes = await fetch("/api/storage/uploads/request-url", {
    method: "POST",
    headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
    body: JSON.stringify({ name: file.name || "warehouse.jpg", size: file.size, contentType: mime }),
  });
  if (!presignRes.ok) throw new Error("Upload failed");
  const { uploadURL, objectPath } = await presignRes.json();
  const put = await fetch(requireTrustedUploadPath(uploadURL), {
    redirect: "error",
    method: "PUT",
    headers: { "Content-Type": mime, Authorization: `Bearer ${token}` },
    body: file,
  });
  if (!put.ok) throw new Error("Upload failed");
  const data = await put.json().catch(() => ({}));
  const url = typeof data?.url === "string" ? data.url.trim() : "";
  if (/^https:\/\//i.test(url) || url.startsWith("/api/storage/")) return url;
  if (typeof objectPath === "string" && objectPath.trim()) {
    return `/api/storage/objects${objectPath.replace(/^\/objects/, "")}`;
  }
  throw new Error("Upload failed");
}

export default function WholesaleSellerWarehouse() {
  const { t } = useTranslation();
  const [rows, setRows] = useState<WholesaleWarehouse[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [showForm, setShowForm] = useState(false);
  const [editingId, setEditingId] = useState<number | null>(null);
  const [form, setForm] = useState(emptyForm());
  const [draftNotice, setDraftNotice] = useState("");

  const load = useCallback(() => {
    setLoading(true);
    fetchWarehouses({ mine: true, verified: false })
      .then((list) => {
        setRows(list);
        setError(null);
      })
      .catch((err: Error) => setError(err.message || t("wholesale.failedLoadWarehouses")))
      .finally(() => setLoading(false));
  }, [t]);

  useEffect(() => {
    load();
  }, [load]);

  useEffect(() => {
    if (typeof window === "undefined") return;
    const params = new URLSearchParams(window.location.search);
    if (params.get("new") === "1") {
      setEditingId(null);
      const draft = readWarehouseDraft("create");
      setForm(draft || emptyForm());
      setDraftNotice(draft ? t("wholesale.warehouseDraftRestored", { defaultValue: "Warehouse draft restored." }) : "");
      setShowForm(true);
    }
  }, []);

  const openCreate = () => {
    setEditingId(null);
    const draft = readWarehouseDraft("create");
    setForm(draft || emptyForm());
    setDraftNotice(draft ? t("wholesale.warehouseDraftRestored", { defaultValue: "Warehouse draft restored." }) : "");
    setShowForm(true);
    setError(null);
  };

  const openEdit = (w: WholesaleWarehouse) => {
    setEditingId(w.id);
    setForm({
      name: w.name,
      country: w.country || "Haiti",
      region: w.region || "",
      city: w.city || "",
      address: w.address || "",
      email: w.email || "",
      phone: w.phone || "",
      logoUrl: w.logoUrl || "",
      coverImageUrl: w.coverImageUrl || "",
      description: w.description || "",
      latitude: w.latitude != null ? String(w.latitude) : "",
      longitude: w.longitude != null ? String(w.longitude) : "",
      postalCode: w.postalCode || "",
      placeId: w.placeId || "",
      addressSource: w.addressSource === "suggestion" ? "suggestion" : "manual",
      addressVisibility: w.addressVisibility === "public" ? "public" : "private",
      photos: Array.isArray(w.photos) ? w.photos.filter((url) => typeof url === "string") : [],
    });
    const draft = readWarehouseDraft(`edit-${w.id}`);
    if (draft) {
      setForm({ ...emptyForm(), ...draft });
      setDraftNotice(t("wholesale.warehouseDraftRestored", { defaultValue: "Warehouse draft restored." }));
    } else {
      setDraftNotice("");
    }
    setShowForm(true);
    setError(null);
  };

  useEffect(() => {
    if (!showForm) return;
    const slot = editingId ? `edit-${editingId}` : "create";
    writeWarehouseDraft(slot, form);
  }, [form, showForm, editingId]);

  const onSubmit = async (e: FormEvent) => {
    e.preventDefault();
    const validation = validateWarehouse(form as unknown as Record<string, unknown>, {
      requireContact: !editingId || !!(form.email.trim() || form.phone.trim()),
    });
    if (!validation.valid) {
      const code = Object.values(validation.errors)[0];
      setError(
        t(`wholesale.${code}`, {
          defaultValue: code,
        }),
      );
      return;
    }
    if (typeof navigator !== "undefined" && navigator.onLine === false) {
      writeWarehouseDraft(editingId ? `edit-${editingId}` : "create", form);
      setError(t("wholesale.warehouseDraftKept", { defaultValue: "Connection lost. The warehouse was kept as a draft." }));
      return;
    }
    setSaving(true);
    setError(null);
    const payload = {
      ...validation.data,
      region: form.region.trim() || null,
      logoUrl: form.logoUrl.trim() || null,
      coverImageUrl: form.coverImageUrl.trim() || null,
      description: form.description.trim() || null,
      postalCode: (() => {
        const postal = form.postalCode.trim();
        if (!postal) return null;
        if (/^(haiti|haïti|ht)$/i.test(form.country.trim())) {
          return postal.replace(/^HT[\s-]*/i, "").replace(/[\s-]/g, "") || null;
        }
        return postal;
      })(),
      warehouseType: "private" as const,
      addressVisibility: form.addressVisibility === "public" ? "public" : "private",
      acceptsCustomers: false,
      latitude: form.latitude ? Number(form.latitude) : null,
      longitude: form.longitude ? Number(form.longitude) : null,
      placeId: form.placeId || null,
      addressSource: form.addressSource || "manual",
      city: form.city,
      photos: form.photos.filter((url) => /^https:\/\//i.test(url) || url.startsWith("/api/storage/")),
    };
    try {
      if (editingId) {
        await patchWarehouse(editingId, payload);
      } else {
        await createWarehouse(payload);
      }
      clearWarehouseDraft(editingId ? `edit-${editingId}` : "create");
      setForm(emptyForm());
      setEditingId(null);
      setDraftNotice("");
      setShowForm(false);
      load();
    } catch (err) {
      writeWarehouseDraft(editingId ? `edit-${editingId}` : "create", form);
      const message = err instanceof Error ? err.message : "";
      const offline = /failed to fetch|network|offline|internet|timed out|timeout/i.test(message)
        || (typeof navigator !== "undefined" && navigator.onLine === false);
      setError(
        offline
          ? t("wholesale.warehouseDraftKept", { defaultValue: "Connection lost. The warehouse was kept as a draft." })
          : message
            ? t(`wholesale.${message}`, { defaultValue: message })
            : t("wholesale.couldNotSaveWarehouse"),
      );
    } finally {
      setSaving(false);
    }
  };

  const statusClass = (s: string) => {
    if (s === "verified") return "bg-emerald-100 text-emerald-800";
    if (s === "rejected") return "bg-red-100 text-red-800";
    return "bg-amber-100 text-amber-800";
  };

  return (
    <WholesalePageGate requireAuth>
      <WholesaleShell
        title={t("wholesale.myDepotTitle", { defaultValue: "My Warehouses" })}
        subtitle={t("wholesale.myDepotSubtitle", {
          defaultValue:
            "Separate from your home address · multi-country depots. Admin must verify before you publish in that country.",
        })}
        dense
        actions={
          <button
            type="button"
            onClick={() => (showForm ? setShowForm(false) : openCreate())}
            className={wholesaleBtnPrimary}
            data-testid="wholesale-add-warehouse"
          >
            <Plus className="h-4 w-4" />
            {showForm
              ? t("wholesale.close", { defaultValue: "Close" })
              : t("wholesale.addWarehouseShort", { defaultValue: "Add Warehouse" })}
          </button>
        }
      >
        <div className="mb-4 flex gap-2 rounded-xl bg-[hsl(152,40%,94%)] p-3 text-xs font-semibold text-[hsl(152,55%,22%)]">
          <MapPin className="mt-0.5 h-3.5 w-3.5 shrink-0" />
          <p>{t("wholesale.sellCountryHint")}</p>
        </div>

        {showForm ? (
          <form
            className="mb-4 space-y-3 rounded-2xl border border-border/70 bg-white p-4 dark:bg-[hsl(152,16%,12%)]"
            onSubmit={onSubmit}
          >
            {draftNotice ? (
              <p className="text-xs font-semibold text-foreground" data-testid="wholesale-warehouse-draft-restored">
                {draftNotice}
              </p>
            ) : null}
            <p className="text-xs font-extrabold uppercase tracking-wide text-foreground">
              {editingId
                ? t("wholesale.editWarehouse", { defaultValue: "Edit warehouse" })
                : t("wholesale.registerWarehouse", { defaultValue: "Register warehouse" })}
            </p>
            <div>
              <label className="text-xs font-semibold text-foreground">
                {t("wholesale.depotName")}
              </label>
              <input
                value={form.name}
                onChange={(e) => setForm({ ...form, name: e.target.value })}
                className="mt-1 h-11 w-full rounded-xl border border-border bg-background px-3 text-sm placeholder:text-[#4B5563] dark:placeholder:text-[#D1D5DB]"
                placeholder="Delmas Depot"
                data-testid="wholesale-depot-name"
              />
            </div>
            {/* warehouseType / addressVisibility / acceptsCustomers / postalCode — GPS never forced */}
            <div className="grid gap-3 sm:grid-cols-2">
              <CountryPicker
                value={form.country}
                disabled={saving}
                t={t}
                orange="#005C40"
                onChange={(country) => {
                  if (country === form.country) return;
                  const hasAddress = Boolean(
                    form.address.trim() || form.city.trim() || form.region.trim() || form.postalCode.trim(),
                  );
                  if (
                    editingId &&
                    hasAddress &&
                    !window.confirm(
                      `${t("wholesale.confirmCountryChange", { defaultValue: "Change country?" })}\n\n${t(
                        "wholesale.confirmCountryChangeBody",
                        {
                          defaultValue:
                            "Changing the country clears the current city, region, and address.",
                        },
                      )}`,
                    )
                  ) {
                    return;
                  }
                  setForm((previous) => ({
                    ...previous,
                    country,
                    city: "",
                    region: "",
                    postalCode: "",
                    address: "",
                    latitude: "",
                    longitude: "",
                    placeId: "",
                    addressSource: "manual",
                  }));
                }}
              />
            </div>
            <WarehouseAddressInput
              disabled={saving}
              t={t}
              orange="#005C40"
              value={{
                country: form.country,
                address: form.address,
                postalCode: form.postalCode,
                city: form.city,
                region: form.region,
                latitude: form.latitude ? Number(form.latitude) : null,
                longitude: form.longitude ? Number(form.longitude) : null,
                placeId: form.placeId || null,
                addressSource: form.addressSource === "suggestion" ? "suggestion" : "manual",
              }}
              onChange={(next) =>
                setForm((previous) => ({
                  ...previous,
                  address: next.address,
                  postalCode: next.postalCode,
                  city: next.city,
                  region: next.region,
                  latitude: next.latitude != null ? String(next.latitude) : "",
                  longitude: next.longitude != null ? String(next.longitude) : "",
                  placeId: next.placeId || "",
                  addressSource: next.addressSource,
                }))
              }
            />
            <div className="grid gap-3 sm:grid-cols-2">
              <div>
                <label className="text-xs font-semibold text-foreground">
                  {t("wholesale.email", { defaultValue: "Email" })} *
                </label>
                <input
                  type="email"
                  value={form.email}
                  onChange={(e) => setForm({ ...form, email: e.target.value })}
                  className="mt-1 h-11 w-full rounded-xl border border-border bg-background px-3 text-sm placeholder:text-[#4B5563] dark:placeholder:text-[#D1D5DB]"
                  placeholder="depot@flexamarket.com"
                  data-testid="wholesale-depot-email"
                />
              </div>
              <div>
                <label className="text-xs font-semibold text-foreground">
                  {t("wholesale.phone", { defaultValue: "Phone" })} *
                </label>
                <input
                  value={form.phone}
                  onChange={(e) => setForm({ ...form, phone: e.target.value })}
                  className="mt-1 h-11 w-full rounded-xl border border-border bg-background px-3 text-sm placeholder:text-[#4B5563] dark:placeholder:text-[#D1D5DB]"
                  placeholder="+50937123456"
                  data-testid="wholesale-depot-phone"
                />
              </div>
            </div>
            <div className="grid gap-3 sm:grid-cols-2">
              <div>
                <label className="text-xs font-semibold text-foreground">
                  {t("wholesale.logoUrl", { defaultValue: "Logo URL" })}
                </label>
                <input
                  value={form.logoUrl}
                  onChange={(e) => setForm({ ...form, logoUrl: e.target.value })}
                  className="mt-1 h-11 w-full rounded-xl border border-border bg-background px-3 text-sm placeholder:text-[#4B5563] dark:placeholder:text-[#D1D5DB]"
                  placeholder="https://"
                  data-testid="wholesale-depot-logo"
                />
              </div>
              <div>
                <label className="text-xs font-semibold text-foreground">
                  {t("wholesale.coverUrl", { defaultValue: "Cover URL" })}
                </label>
                <input
                  value={form.coverImageUrl}
                  onChange={(e) => setForm({ ...form, coverImageUrl: e.target.value })}
                  className="mt-1 h-11 w-full rounded-xl border border-border bg-background px-3 text-sm placeholder:text-[#4B5563] dark:placeholder:text-[#D1D5DB]"
                  placeholder="https://"
                  data-testid="wholesale-depot-cover"
                />
              </div>
            </div>
            <div>
              <label className="text-xs font-semibold text-foreground">
                {t("wholesale.warehouseDescription", { defaultValue: "Warehouse description (optional)" })}
              </label>
              <textarea
                value={form.description}
                onChange={(e) => setForm({ ...form, description: e.target.value })}
                placeholder={t("wholesale.warehouseDescription", { defaultValue: "Warehouse description (optional)" })}
                className="mt-1 min-h-20 w-full rounded-xl border border-border bg-background px-3 py-2 text-sm placeholder:text-[#4B5563] dark:placeholder:text-[#D1D5DB]"
                maxLength={2000}
                data-testid="wholesale-depot-description"
              />
              <p className="mt-3 text-xs font-semibold text-foreground">
                {t("wholesale.warehousePhotos", { defaultValue: "Warehouse photos" })}
              </p>
              {form.photos.length ? (
                <div className="mt-2 flex flex-wrap gap-2">
                  {form.photos.map((url) => (
                    <button
                      key={url}
                      type="button"
                      className="h-16 w-16 overflow-hidden rounded-lg border border-border"
                      onClick={() =>
                        setForm((previous) => ({
                          ...previous,
                          photos: previous.photos.filter((item) => item !== url),
                        }))
                      }
                    >
                      <img src={url} alt="" className="h-full w-full object-cover" />
                    </button>
                  ))}
                </div>
              ) : null}
              <label className="mt-2 inline-flex min-h-11 cursor-pointer items-center gap-2 rounded-xl border border-[#005C40] bg-[#E6F7EF] px-3 text-sm font-bold text-[#C2410C] dark:bg-[#3A2418] dark:text-[#FDBA74]">
                <ImagePlus className="h-4 w-4" aria-hidden />
                {t("wholesale.addPhotos", { defaultValue: "Add photos" })}
                <input
                  type="file"
                  accept="image/*"
                  multiple
                  className="sr-only"
                  data-testid="wholesale-depot-photos"
                  onChange={(e) => {
                    const files = Array.from(e.target.files || []).slice(0, 12);
                    e.target.value = "";
                    if (!files.length) return;
                    void (async () => {
                      try {
                        const urls: string[] = [];
                        for (const file of files) urls.push(await uploadWarehousePhoto(file));
                        setForm((previous) => ({
                          ...previous,
                          photos: [...previous.photos, ...urls].slice(0, 12),
                        }));
                      } catch {
                        setError(t("wholesale.uploadFailed", { defaultValue: "Upload failed" }));
                      }
                    })();
                  }}
                />
              </label>
            </div>
            <div className="grid gap-3 sm:grid-cols-2">
              <div>
                <label className="text-xs font-semibold text-foreground">
                  {t("wholesale.latitude")}
                </label>
                <input
                  value={form.latitude}
                  onChange={(e) => setForm({ ...form, latitude: e.target.value })}
                  className="mt-1 h-11 w-full rounded-xl border border-border bg-background px-3 text-sm placeholder:text-[#4B5563] dark:placeholder:text-[#D1D5DB]"
                  placeholder="18.55"
                  inputMode="decimal"
                />
              </div>
              <div>
                <label className="text-xs font-semibold text-foreground">
                  {t("wholesale.longitude")}
                </label>
                <input
                  value={form.longitude}
                  onChange={(e) => setForm({ ...form, longitude: e.target.value })}
                  className="mt-1 h-11 w-full rounded-xl border border-border bg-background px-3 text-sm placeholder:text-[#4B5563] dark:placeholder:text-[#D1D5DB]"
                  placeholder="-72.30"
                  inputMode="decimal"
                />
              </div>
            </div>
            {editingId ? (
              <p className="text-xs text-amber-700">
                {t("wholesale.editResetsVerification", {
                  defaultValue:
                    "Changing location details may reset verification to pending until an admin re-checks the depot.",
                })}
              </p>
            ) : (
              <p className="text-xs text-muted-foreground">{t("wholesale.pickupDepotOnly")}</p>
            )}
            <button
              type="submit"
              disabled={saving}
              className={wholesaleBtnFormSubmit}
              data-testid="wholesale-save-warehouse"
            >
              {saving
                ? t("wholesale.saving")
                : editingId
                  ? t("wholesale.saveChanges", { defaultValue: "Save changes" })
                  : t("wholesale.submitVerification")}
            </button>
          </form>
        ) : null}

        {error ? <p className="mb-3 text-sm font-semibold text-red-600">{error}</p> : null}

        {loading ? (
          <p className="py-8 text-sm text-muted-foreground">{t("wholesale.loadingWarehouses")}</p>
        ) : rows.length === 0 && !showForm ? (
          <WholesaleEmpty
            title={t("wholesale.noWarehousesYet", { defaultValue: "No warehouses yet" })}
            body={t("wholesale.noWarehousesBody", {
              defaultValue: "Register a depot so you can publish wholesale stock in that country.",
            })}
            action={
              <button
                type="button"
                onClick={openCreate}
                className={wholesaleBtnPrimary}
                data-testid="wholesale-add-first-warehouse"
              >
                <Plus className="h-4 w-4" />
                {t("wholesale.addFirstWarehouse", { defaultValue: "Add Your First Warehouse" })}
              </button>
            }
          />
        ) : (
          <div className="space-y-2">
            {rows.map((w) => (
              <div
                key={w.id}
                className="overflow-hidden rounded-2xl border border-border/70 bg-white dark:bg-[hsl(152,16%,12%)]"
                data-testid={`wholesale-warehouse-${w.id}`}
              >
                <div className="relative">
                  {w.coverImageUrl ? (
                    <img
                      src={w.coverImageUrl}
                      alt=""
                      className="h-[120px] w-full object-cover"
                      data-testid={`wholesale-warehouse-cover-${w.id}`}
                    />
                  ) : (
                    <div
                      className="flex h-[120px] w-full items-center justify-center bg-muted/60"
                      data-testid={`wholesale-warehouse-cover-empty-${w.id}`}
                    >
                      <ImagePlus className="h-6 w-6 text-muted-foreground/50" />
                    </div>
                  )}
                  {w.logoUrl ? (
                    <img
                      src={w.logoUrl}
                      alt=""
                      className="absolute bottom-0 left-4 h-14 w-14 translate-y-1/2 rounded-full border-[3px] border-white object-cover dark:border-[hsl(152,16%,12%)]"
                      data-testid={`wholesale-warehouse-logo-${w.id}`}
                    />
                  ) : (
                    <div
                      className="absolute bottom-0 left-4 flex h-14 w-14 translate-y-1/2 items-center justify-center rounded-full border-[3px] border-white bg-muted dark:border-[hsl(152,16%,12%)]"
                      data-testid={`wholesale-warehouse-logo-empty-${w.id}`}
                    >
                      <MapPin className="h-5 w-5 text-muted-foreground/60" />
                    </div>
                  )}
                </div>
                <div className="p-4 pt-10">
                  <div className="flex items-start justify-between gap-2">
                    <h3 className="text-base font-extrabold text-foreground">{w.name}</h3>
                    <div className="flex items-center gap-2">
                      <span
                        className={`rounded-md px-2 py-0.5 text-[10px] font-extrabold uppercase ${statusClass(w.verificationStatus)}`}
                      >
                        {w.verificationStatus === "verified"
                          ? t("wholesale.verified")
                          : w.verificationStatus === "pending"
                            ? t("wholesale.unverified")
                            : w.verificationStatus}
                      </span>
                      <button
                        type="button"
                        onClick={() => openEdit(w)}
                        className="inline-flex items-center gap-1 rounded-lg border border-border px-2 py-1 text-[11px] font-bold"
                        data-testid={`wholesale-edit-warehouse-${w.id}`}
                      >
                        <Pencil className="h-3 w-3" />
                        {t("wholesale.edit", { defaultValue: "Edit" })}
                      </button>
                    </div>
                  </div>
                  <p className="mt-1 text-sm text-muted-foreground">
                    {w.city}
                    {w.region ? `, ${w.region}` : ""} · {w.country}
                  </p>
                  {w.address ? <p className="text-sm text-muted-foreground">{w.address}</p> : null}
                  {w.latitude != null && w.longitude != null ? (
                    <p className="mt-2 text-xs font-semibold text-muted-foreground">
                      GPS {w.latitude.toFixed(4)}, {w.longitude.toFixed(4)}
                    </p>
                  ) : (
                    <p className="mt-2 text-xs font-semibold text-muted-foreground">
                      {t("wholesale.noGps")}
                    </p>
                  )}
                  {w.verificationStatus === "rejected" && w.rejectionReason ? (
                    <p className="mt-2 text-xs font-semibold text-red-600">{w.rejectionReason}</p>
                  ) : null}
                  {w.verificationStatus === "verified" ? (
                    <p className="mt-2 text-xs font-bold text-[hsl(152,55%,28%)]">
                      {t("wholesale.canPublishCountry", { country: w.country })}
                    </p>
                  ) : w.verificationStatus === "pending" ? (
                    <p className="mt-2 text-xs font-bold text-amber-700">
                      {t("wholesale.awaitingVerification", { country: w.country })}
                    </p>
                  ) : null}
                </div>
              </div>
            ))}
          </div>
        )}
      </WholesaleShell>
    </WholesalePageGate>
  );
}
