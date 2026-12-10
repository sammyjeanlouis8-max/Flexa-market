import { useCallback, useEffect, useState, type FormEvent } from "react";
import { useTranslation } from "react-i18next";
import { MapPin, Pencil, Plus } from "lucide-react";
import { WholesalePageGate } from "@/components/wholesale/WholesalePageGate";
import { WholesaleEmpty, WholesaleShell } from "@/components/wholesale/WholesaleShell";
import {
  wholesaleBtnFormSubmit,
  wholesaleBtnPrimary,
} from "@/components/wholesale/wholesaleButtons";
import { CountryPicker } from "@/components/wholesale/CountryPicker";
import { citiesFor, statesFor } from "@/lib/countries";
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
});

export default function WholesaleSellerWarehouse() {
  const { t } = useTranslation();
  const [rows, setRows] = useState<WholesaleWarehouse[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [showForm, setShowForm] = useState(false);
  const [editingId, setEditingId] = useState<number | null>(null);
  const [form, setForm] = useState(emptyForm());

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
      setForm(emptyForm());
      setShowForm(true);
    }
  }, []);

  const openCreate = () => {
    setEditingId(null);
    setForm(emptyForm());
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
    });
    setShowForm(true);
    setError(null);
  };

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
    setSaving(true);
    setError(null);
    const payload = {
      ...validation.data,
      region: form.region.trim() || null,
      logoUrl: form.logoUrl.trim() || null,
      coverImageUrl: form.coverImageUrl.trim() || null,
      description: form.description.trim() || null,
      postalCode: form.postalCode.trim() || null,
      warehouseType: "private" as const,
      addressVisibility: "private" as const,
      acceptsCustomers: false,
      latitude: form.latitude ? Number(form.latitude) : null,
      longitude: form.longitude ? Number(form.longitude) : null,
    };
    try {
      if (editingId) {
        await patchWarehouse(editingId, payload);
      } else {
        await createWarehouse(payload);
      }
      setForm(emptyForm());
      setEditingId(null);
      setShowForm(false);
      load();
    } catch (err) {
      setError(err instanceof Error ? err.message : t("wholesale.couldNotSaveWarehouse"));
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
            <p className="text-xs font-extrabold uppercase tracking-wide text-foreground">
              {editingId
                ? t("wholesale.editWarehouse", { defaultValue: "Edit warehouse" })
                : t("wholesale.registerWarehouse", { defaultValue: "Register warehouse" })}
            </p>
            <div>
              <label className="text-xs font-semibold uppercase text-muted-foreground">
                {t("wholesale.depotName")}
              </label>
              <input
                value={form.name}
                onChange={(e) => setForm({ ...form, name: e.target.value })}
                className="mt-1 h-11 w-full rounded-xl border border-border bg-background px-3 text-sm"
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
                orange="#FF7900"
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
                  }));
                }}
              />
              <div>
                <label className="text-xs font-semibold uppercase text-muted-foreground">
                  {t("wholesale.regionState")}
                </label>
                {statesFor(form.country).length > 0 ? (
                  <select
                    value={form.region}
                    onChange={(e) => setForm({ ...form, region: e.target.value })}
                    className="mt-1 h-11 w-full rounded-xl border border-border bg-background px-3 text-sm"
                  >
                    <option value="">{t("wholesale.regionState")}</option>
                    {statesFor(form.country).map((region) => (
                      <option key={region} value={region}>
                        {region}
                      </option>
                    ))}
                    {form.region && !statesFor(form.country).includes(form.region) ? (
                      <option value={form.region}>{form.region}</option>
                    ) : null}
                  </select>
                ) : (
                  <input
                    value={form.region}
                    onChange={(e) => setForm({ ...form, region: e.target.value })}
                    className="mt-1 h-11 w-full rounded-xl border border-border bg-background px-3 text-sm"
                    placeholder="Ouest"
                  />
                )}
              </div>
            </div>
            <div className="grid gap-3 sm:grid-cols-2">
              <div>
                <label className="text-xs font-semibold uppercase text-muted-foreground">
                  {t("wholesale.city")}
                </label>
                <input
                  value={form.city}
                  onChange={(e) => setForm({ ...form, city: e.target.value })}
                  className="mt-1 h-11 w-full rounded-xl border border-border bg-background px-3 text-sm"
                  placeholder="Port-au-Prince"
                  list="wholesale-warehouse-cities"
                />
                {citiesFor(form.country).length > 0 ? (
                  <datalist id="wholesale-warehouse-cities">
                    {citiesFor(form.country).map((city) => (
                      <option key={city} value={city} />
                    ))}
                  </datalist>
                ) : null}
              </div>
              <div>
                <label className="text-xs font-semibold uppercase text-muted-foreground">
                  {t("wholesale.postalCode", { defaultValue: "Postal code" })}
                </label>
                <input
                  value={form.postalCode}
                  onChange={(e) => setForm({ ...form, postalCode: e.target.value })}
                  className="mt-1 h-11 w-full rounded-xl border border-border bg-background px-3 text-sm"
                />
              </div>
            </div>
            <div className="grid gap-3 sm:grid-cols-2">
              <div>
                <label className="text-xs font-semibold uppercase text-muted-foreground">
                  {t("wholesale.address", { defaultValue: "Full address" })} *
                </label>
                <input
                  value={form.address}
                  onChange={(e) => setForm({ ...form, address: e.target.value })}
                  className="mt-1 h-11 w-full rounded-xl border border-border bg-background px-3 text-sm"
                  placeholder="Route de Delmas 33"
                  data-testid="wholesale-depot-address"
                />
              </div>
            </div>
            <div className="grid gap-3 sm:grid-cols-2">
              <div>
                <label className="text-xs font-semibold uppercase text-muted-foreground">
                  {t("wholesale.email", { defaultValue: "Email" })} *
                </label>
                <input
                  type="email"
                  value={form.email}
                  onChange={(e) => setForm({ ...form, email: e.target.value })}
                  className="mt-1 h-11 w-full rounded-xl border border-border bg-background px-3 text-sm"
                  placeholder="depot@flexamarket.com"
                  data-testid="wholesale-depot-email"
                />
              </div>
              <div>
                <label className="text-xs font-semibold uppercase text-muted-foreground">
                  {t("wholesale.phone", { defaultValue: "Phone" })} *
                </label>
                <input
                  value={form.phone}
                  onChange={(e) => setForm({ ...form, phone: e.target.value })}
                  className="mt-1 h-11 w-full rounded-xl border border-border bg-background px-3 text-sm"
                  placeholder="+50937123456"
                  data-testid="wholesale-depot-phone"
                />
              </div>
            </div>
            <div className="grid gap-3 sm:grid-cols-2">
              <div>
                <label className="text-xs font-semibold uppercase text-muted-foreground">
                  {t("wholesale.logoUrl", { defaultValue: "Logo URL" })}
                </label>
                <input
                  value={form.logoUrl}
                  onChange={(e) => setForm({ ...form, logoUrl: e.target.value })}
                  className="mt-1 h-11 w-full rounded-xl border border-border bg-background px-3 text-sm"
                  placeholder="https://"
                  data-testid="wholesale-depot-logo"
                />
              </div>
              <div>
                <label className="text-xs font-semibold uppercase text-muted-foreground">
                  {t("wholesale.coverUrl", { defaultValue: "Cover URL" })}
                </label>
                <input
                  value={form.coverImageUrl}
                  onChange={(e) => setForm({ ...form, coverImageUrl: e.target.value })}
                  className="mt-1 h-11 w-full rounded-xl border border-border bg-background px-3 text-sm"
                  placeholder="https://"
                  data-testid="wholesale-depot-cover"
                />
              </div>
            </div>
            <div>
              <label className="text-xs font-semibold uppercase text-muted-foreground">
                {t("wholesale.description", { defaultValue: "Description" })}
              </label>
              <textarea
                value={form.description}
                onChange={(e) => setForm({ ...form, description: e.target.value })}
                className="mt-1 min-h-20 w-full rounded-xl border border-border bg-background px-3 py-2 text-sm"
                maxLength={2000}
                data-testid="wholesale-depot-description"
              />
            </div>
            <div className="grid gap-3 sm:grid-cols-2">
              <div>
                <label className="text-xs font-semibold uppercase text-muted-foreground">
                  {t("wholesale.latitude")}
                </label>
                <input
                  value={form.latitude}
                  onChange={(e) => setForm({ ...form, latitude: e.target.value })}
                  className="mt-1 h-11 w-full rounded-xl border border-border bg-background px-3 text-sm"
                  placeholder="18.55"
                  inputMode="decimal"
                />
              </div>
              <div>
                <label className="text-xs font-semibold uppercase text-muted-foreground">
                  {t("wholesale.longitude")}
                </label>
                <input
                  value={form.longitude}
                  onChange={(e) => setForm({ ...form, longitude: e.target.value })}
                  className="mt-1 h-11 w-full rounded-xl border border-border bg-background px-3 text-sm"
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
                className="rounded-2xl border border-border/70 bg-white p-4 dark:bg-[hsl(152,16%,12%)]"
                data-testid={`wholesale-warehouse-${w.id}`}
              >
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
            ))}
          </div>
        )}
      </WholesaleShell>
    </WholesalePageGate>
  );
}
