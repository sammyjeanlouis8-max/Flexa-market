import { useMemo, useState, type FormEvent } from "react";
import { Link, useLocation, useSearch } from "wouter";
import { useTranslation } from "react-i18next";
import { Camera, ScanBarcode } from "lucide-react";
import { AutopartsPageGate } from "@/components/autoparts/AutopartsPageGate";
import { AutopartsShell } from "@/components/autoparts/AutopartsShell";
import { createAutopartsListing } from "@/lib/autopartsApi";
import { smartScanBarcode } from "@/lib/smartScanApi";

export default function AutopartsAddProductPage() {
  const { t } = useTranslation();
  const [, setLocation] = useLocation();
  const search = useSearch();
  const storeId = useMemo(() => {
    const id = new URLSearchParams(search).get("storeId");
    return id ? Number(id) : undefined;
  }, [search]);
  const [busy, setBusy] = useState(false);
  const [lookupBusy, setLookupBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [importNotice, setImportNotice] = useState<string | null>(null);
  const [catalogProductId, setCatalogProductId] = useState<number | null>(null);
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

  async function lookupFromBarcode() {
    const code = form.barcode.trim();
    if (!code) {
      setError(t("autoparts.barcodeRequired", { defaultValue: "Enter a barcode to look up" }));
      return;
    }
    setLookupBusy(true);
    setError(null);
    setImportNotice(null);
    try {
      const result = await smartScanBarcode(code);
      const match = result.matches.find((m) => m.type === "catalog" || m.type === "listing") || result.matches[0];
      if (!match) {
        setImportNotice(
          t("autoparts.catalogNotFound", {
            defaultValue: "No catalog match. Fill product details manually — never invent missing fields.",
          }),
        );
        return;
      }
      setForm((f) => ({
        ...f,
        title: f.title || match.title || "",
        brand: f.brand || match.brand || "",
        oemNumber: f.oemNumber || match.oemNumber || "",
        barcode: f.barcode || match.barcode || code,
        description: f.description || match.subtitle || "",
        // Never copy another merchant's price/inventory into a new listing.
      }));
      const rawId = (match as { catalogProductId?: number }).catalogProductId ?? (typeof match.id === "number" ? match.id : null);
      if (match.type === "catalog" && rawId != null) setCatalogProductId(Number(rawId));
      setImportNotice(
        t("autoparts.catalogImported", {
          defaultValue: "Catalog fields imported. Confirm details; set your own price, stock, and condition.",
        }),
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : "Lookup failed");
    } finally {
      setLookupBusy(false);
    }
  }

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
        catalogProductId: catalogProductId ?? undefined,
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
          defaultValue: "Scan barcode to autofill catalog fields; price & stock stay yours.",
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
          <label className="block space-y-1">
            <span className="text-xs font-semibold text-muted-foreground">
              {t("autoparts.barcode", { defaultValue: "Code-barres" })}
            </span>
            <div className="flex gap-2">
              <input
                value={form.barcode}
                onChange={(e) => setForm((f) => ({ ...f, barcode: e.target.value }))}
                className="w-full rounded-xl border border-[hsl(152,20%,88%)] px-3 py-2.5 text-sm outline-none"
                placeholder="UPC / EAN / GTIN"
              />
              <button
                type="button"
                onClick={lookupFromBarcode}
                disabled={lookupBusy}
                className="inline-flex shrink-0 items-center gap-1 rounded-xl bg-[hsl(152,45%,32%)] px-3 text-xs font-bold text-white disabled:opacity-60"
              >
                <ScanBarcode className="h-4 w-4" />
                {lookupBusy
                  ? t("common.loading", { defaultValue: "…" })
                  : t("autoparts.lookup", { defaultValue: "Lookup" })}
              </button>
            </div>
          </label>
          {importNotice && (
            <p className="rounded-xl bg-[hsl(152,40%,95%)] px-3 py-2 text-xs font-medium text-[hsl(152,40%,28%)]">
              {importNotice}
            </p>
          )}
          {(
            [
              ["title", t("autoparts.productTitle", { defaultValue: "Titre" }), true],
              ["brand", t("autoparts.brand", { defaultValue: "Marque" }), false],
              ["oemNumber", t("autoparts.oem", { defaultValue: "N° OEM" }), false],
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
              <option value="remanufactured">
                {t("autoparts.conditionRemanufactured", { defaultValue: "Remanufacturé" })}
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
