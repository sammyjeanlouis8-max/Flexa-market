import { useMemo, useState, type FormEvent } from "react";
import { Link, useLocation, useSearch } from "wouter";
import { useTranslation } from "react-i18next";
import { Camera } from "lucide-react";
import { AutopartsPageGate } from "@/components/autoparts/AutopartsPageGate";
import { AutopartsShell } from "@/components/autoparts/AutopartsShell";
import { createAutopartsListing } from "@/lib/autopartsApi";

export default function AutopartsAddProductPage() {
  const { t } = useTranslation();
  const [, setLocation] = useLocation();
  const search = useSearch();
  const storeId = useMemo(() => {
    const id = new URLSearchParams(search).get("storeId");
    return id ? Number(id) : undefined;
  }, [search]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [form, setForm] = useState({
    title: "",
    description: "",
    price: "",
    currency: "USD",
    condition: "new",
    barcode: "",
    oemNumber: "",
    brand: "",
    stockQuantity: "1",
  });

  async function submit(e: FormEvent) {
    e.preventDefault();
    if (!storeId) {
      setError(t("autoparts.missingStore", { defaultValue: "Store ID required" }));
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const listing = await createAutopartsListing({
        storeId,
        title: form.title,
        description: form.description,
        price: Number(form.price),
        currency: form.currency,
        condition: form.condition,
        barcode: form.barcode || undefined,
        oemNumber: form.oemNumber || undefined,
        brand: form.brand || undefined,
        stockQuantity: Number(form.stockQuantity) || 0,
      });
      setLocation(`/autoparts/product/${listing.id}`);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Error");
    } finally {
      setBusy(false);
    }
  }

  return (
    <AutopartsPageGate requireAuth>
      <AutopartsShell
        title={t("autoparts.addProduct", { defaultValue: "Ajouter un produit" })}
        subtitle={t("autoparts.addProductSub", {
          defaultValue: "Barcode, OEM, condition et stock.",
        })}
        actions={
          <Link
            href="/smart-scan"
            className="flex h-9 w-9 items-center justify-center rounded-full bg-white/10"
            aria-label="Smart Scan"
          >
            <Camera className="h-4 w-4" />
          </Link>
        }
      >
        <form onSubmit={submit} className="space-y-3 rounded-2xl border border-[hsl(152,20%,88%)] bg-white p-4">
          {(
            [
              ["title", t("autoparts.productTitle", { defaultValue: "Titre" }), true],
              ["brand", t("autoparts.brand", { defaultValue: "Marque" }), false],
              ["oemNumber", t("autoparts.oem", { defaultValue: "N° OEM" }), false],
              ["barcode", t("autoparts.barcode", { defaultValue: "Code-barres" }), false],
              ["price", t("autoparts.price", { defaultValue: "Prix" }), true],
              ["stockQuantity", t("autoparts.stock", { defaultValue: "Stock" }), false],
            ] as const
          ).map(([key, label, required]) => (
            <label key={key} className="block space-y-1">
              <span className="text-xs font-semibold text-muted-foreground">{label}</span>
              <input
                required={required}
                value={form[key]}
                onChange={(e) => setForm((f) => ({ ...f, [key]: e.target.value }))}
                className="w-full rounded-xl border border-[hsl(152,20%,88%)] px-3 py-2.5 text-sm outline-none"
              />
            </label>
          ))}
          <label className="block space-y-1">
            <span className="text-xs font-semibold text-muted-foreground">
              {t("autoparts.condition", { defaultValue: "État" })}
            </span>
            <select
              value={form.condition}
              onChange={(e) => setForm((f) => ({ ...f, condition: e.target.value }))}
              className="w-full rounded-xl border border-[hsl(152,20%,88%)] px-3 py-2.5 text-sm"
            >
              <option value="new">{t("autoparts.conditionNew", { defaultValue: "Neuf" })}</option>
              <option value="used">{t("autoparts.conditionUsed", { defaultValue: "Occasion" })}</option>
              <option value="refurbished">
                {t("autoparts.conditionRefurbished", { defaultValue: "Reconditionné" })}
              </option>
            </select>
          </label>
          <label className="block space-y-1">
            <span className="text-xs font-semibold text-muted-foreground">
              {t("autoparts.description", { defaultValue: "Description" })}
            </span>
            <textarea
              value={form.description}
              onChange={(e) => setForm((f) => ({ ...f, description: e.target.value }))}
              rows={3}
              className="w-full rounded-xl border border-[hsl(152,20%,88%)] px-3 py-2.5 text-sm"
            />
          </label>
          {error && <p className="text-sm font-semibold text-red-600">{error}</p>}
          <button
            type="submit"
            disabled={busy}
            className="w-full rounded-xl bg-[hsl(152,45%,32%)] py-3 text-sm font-bold text-white disabled:opacity-60"
          >
            {busy
              ? t("common.loading", { defaultValue: "Loading…" })
              : t("autoparts.saveProduct", { defaultValue: "Enregistrer" })}
          </button>
        </form>
      </AutopartsShell>
    </AutopartsPageGate>
  );
}
