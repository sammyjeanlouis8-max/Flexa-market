import { MarketplaceDynamicForm } from "@/components/marketplace/MarketplaceDynamicForm";
import { useEffect, useState, type FormEvent } from "react";
import { useLocation, useRoute } from "wouter";
import { useTranslation } from "react-i18next";
import { AutopartsPageGate } from "@/components/autoparts/AutopartsPageGate";
import { AutopartsEmpty, AutopartsShell } from "@/components/autoparts/AutopartsShell";
import {
  fetchAutopartsCategories,
  type AutopartsCategory,
  fetchAutopartsListing,
  updateAutopartsListing,
  type AutopartsListing,
} from "@/lib/autopartsApi";

export default function AutopartsEditProductPage() {
  const { t, i18n } = useTranslation();
  const [categories, setCategories] = useState<AutopartsCategory[]>([]);
  const [categoryId, setCategoryId] = useState<number | null>(null);
  const [attrs, setAttrs] = useState<Record<string, unknown>>({});
  const category = categories.find(c => c.id === categoryId);
  const [, params] = useRoute("/autoparts/merchant/edit-product/:id");
  const [, setLocation] = useLocation();
  const id = params?.id;
  const [listing, setListing] = useState<AutopartsListing | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [form, setForm] = useState({
    title: "",
    description: "",
    price: "",
    condition: "new",
    barcode: "",
    oemNumber: "",
    brand: "",
    stockQuantity: "1",
  });

  useEffect(() => {
    if (!id) return;
    let cancelled = false;
    setError(null);
    setListing(null);
    setCategories([]);
    Promise.all([fetchAutopartsListing(id), fetchAutopartsCategories()])
      .then(([row, options]) => {
        if (cancelled) return;
        setListing(row);
        setCategories(options);
        setCategoryId(row.categoryId ?? null);
        setAttrs(row.categoryAttributes ?? {});
        setForm({
          title: row.title || "",
          description: row.description || "",
          price: String(row.price ?? ""),
          condition: row.condition || "new",
          barcode: row.barcode || "",
          oemNumber: row.oemNumber || "",
          brand: row.brand || "",
          stockQuantity: String(row.stockQuantity ?? 1),
        });
      })
      .catch((e: Error) => {
        if (!cancelled) setError(e.message || "Error");
      });
    return () => {
      cancelled = true;
    };
  }, [id]);

  async function submit(e: FormEvent) {
    e.preventDefault();
    if (!id) return;
    setBusy(true);
    setError(null);
    try {
      await updateAutopartsListing(id, {
        ...(category ? {
          categoryId: category.id, categorySlug: category.slug, categoryAttributes: attrs,
        } : {}),
        title: form.title,
        description: form.description,
        price: Number(form.price),
        condition: form.condition,
        barcode: form.barcode || undefined,
        oemNumber: form.oemNumber || undefined,
        brand: form.brand || undefined,
        stockQuantity: Number(form.stockQuantity) || 0,
      });
      setLocation(`/autoparts/product/${id}`);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Error");
    } finally {
      setBusy(false);
    }
  }

  return (
    <AutopartsPageGate requireAuth>
      <AutopartsShell title={t("autoparts.editProduct", { defaultValue: "Modifier le produit" })}>
        {!listing && !error ? (
          <p className="text-sm text-muted-foreground">{t("common.loading", { defaultValue: "Loading…" })}</p>
        ) : error && !listing ? (
          <AutopartsEmpty title={t("autoparts.loadError", { defaultValue: "Could not load" })} body={error} />
        ) : (
          <form onSubmit={submit} className="space-y-3 rounded-2xl border border-[hsl(152,20%,88%)] bg-white p-4">
            <label className="block">
              {t("autoparts.category", { defaultValue: "Category" })}
              <select className="block w-full rounded-lg border p-3" value={category?.id ?? ""}
                onChange={e => { setCategoryId(Number(e.target.value)); setAttrs({}); }}>
                <option disabled value="">—</option>
                {categories.map(c => <option key={c.id} value={c.id}>
                  {({fr: c.nameFr, ht: c.nameHt, es: c.nameEs} as Record<string, string | null | undefined>)[i18n.language.slice(0,2)] || c.nameEn}
                </option>)}
              </select>
            </label>
            {category && <MarketplaceDynamicForm module="autoparts" purpose="publish"
              categorySlug={category.slug} values={attrs} onChange={setAttrs} />}
            {(
              [
                ["title", t("autoparts.productTitle", { defaultValue: "Titre" })],
                ["brand", t("autoparts.brand", { defaultValue: "Marque" })],
                ["oemNumber", t("autoparts.oem", { defaultValue: "N° OEM" })],
                ["barcode", t("autoparts.barcode", { defaultValue: "Code-barres" })],
                ["price", t("autoparts.price", { defaultValue: "Prix" })],
                ["stockQuantity", t("autoparts.stock", { defaultValue: "Stock" })],
              ] as const
            ).map(([key, label]) => (
              <label key={key} className="block space-y-1">
                <span className="text-xs font-semibold text-muted-foreground">{label}</span>
                <input
                  value={form[key]}
                  onChange={(e) => setForm((f) => ({ ...f, [key]: e.target.value }))}
                  className="w-full rounded-xl border border-[hsl(152,20%,88%)] px-3 py-2.5 text-sm"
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
                <option value="new">new</option>
                <option value="used">used</option>
                <option value="refurbished">refurbished</option>
              </select>
            </label>
            <textarea
              value={form.description}
              onChange={(e) => setForm((f) => ({ ...f, description: e.target.value }))}
              rows={3}
              className="w-full rounded-xl border border-[hsl(152,20%,88%)] px-3 py-2.5 text-sm"
            />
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
        )}
      </AutopartsShell>
    </AutopartsPageGate>
  );
}
