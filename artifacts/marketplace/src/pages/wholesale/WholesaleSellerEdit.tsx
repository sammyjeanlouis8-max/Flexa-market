import { catalogText } from "../../../../../lib/wholesale/catalog";
import { canAccessWholesaleAdmin } from "@/lib/wholesaleAccess";
import { MarketplaceDynamicForm } from "@/components/marketplace/MarketplaceDynamicForm";
import { useEffect, useState, type FormEvent } from "react";
import { useQuery } from "@tanstack/react-query";
import { useRoute } from "wouter";
import { useTranslation } from "react-i18next";
import { useAuth } from "@/contexts/auth";
import { WholesalePageGate } from "@/components/wholesale/WholesalePageGate";
import { WholesaleShell } from "@/components/wholesale/WholesaleShell";
import { WHOLESALE_CATEGORIES, findWholesaleCategory } from "@/lib/wholesaleCategories";
import { WHOLESALE_PACKAGING_TYPES } from "@/lib/wholesalePackaging";
import { fetchWholesaleProduct, updateWholesaleProduct } from "@/lib/wholesaleApi";

function ProductEditor({ id }: { id: number }) {
  const { t, i18n } = useTranslation();
  const copy = catalogText(i18n.language);
  const { user } = useAuth();
  const [saving, setSaving] = useState(false);
  const [notice, setNotice] = useState("");
  const [attributes, setAttributes] = useState<Record<string, unknown>>({});
  const [category, setCategory] = useState("");
  const [subcategory, setSubcategory] = useState("");
  const [packaging, setPackaging] = useState("carton");
  const product = useQuery({
    queryKey: ["wholesale-edit", user?.id, id],
    queryFn: () => fetchWholesaleProduct(id, canAccessWholesaleAdmin(user)),
    refetchOnWindowFocus: false,
    refetchOnReconnect: false,
    gcTime: 0,
    enabled: Number.isSafeInteger(id) && id > 0,
  });

  const item = product.data;

  useEffect(() => {
    if (!item) return;
    const main = String(item.category || "").split(/[>|/]/)[0]?.trim() ?? "";
    const sub = String(item.category || "").includes(">")
      ? String(item.category).split(">")[1]?.trim() ?? ""
      : "";
    setAttributes((item as {categoryAttributes?: Record<string, unknown>}).categoryAttributes ?? {});
    setCategory(findWholesaleCategory(main)?.slug ?? "");
    setSubcategory(sub);
    setPackaging(item.wholesaleUnitType || "carton");
  }, [item]);

  const selected = findWholesaleCategory(category);

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const data = new FormData(form);
    const title = String(data.get("title")).trim();
    if (title.length < 3) {
      setNotice("wholesale.invalidTitle");
      return;
    }
    if (data.get("status") === "archived" && !window.confirm(copy("confirm"))) return;
    setSaving(true);
    setNotice("");
    try {
      await updateWholesaleProduct(id, {
        title,
        description: String(data.get("description") ?? ""),
        unitPrice: Number(data.get("price")),
        stockQuantity: Number(data.get("stock")),
        minOrderQty: Number(data.get("moq")),
        itemsPerPackage: Number(data.get("itemsPerPackage")),
        quantityIncrement: Number(data.get("increment")),
        wholesaleUnitType: packaging,
        category: category || undefined,
        categoryAttributes: attributes,
        subcategory: subcategory || undefined,
        status: String(data.get("status") || "active"),
      });
      setNotice("wholesale.changesSaved");
      await product.refetch();
    } catch {
      setNotice("wholesale.saveFailed");
    } finally {
      setSaving(false);
    }
  }

  const field = "mt-1 block h-11 w-full rounded-xl border border-border bg-background px-3";
  return (
    <WholesaleShell title={t("wholesale.editTitle")} subtitle={`#${id}`}>
      {item ? (
        <form onSubmit={save} onChange={() => setNotice("")} data-testid="wholesale-seller-edit-form">
          <fieldset disabled={saving} className="space-y-3 rounded-2xl border p-4">
            <label className="block">
              {t("wholesale.formTitle")}
              <input
                className={field}
                name="title"
                defaultValue={item.title}
                required
                minLength={3}
                maxLength={160}
              />
            </label>
            <label className="block">
              {t("wholesale.description", { defaultValue: "Description" })}
              <textarea
                className="mt-1 w-full rounded-xl border border-border bg-background px-3 py-2 text-sm"
                name="description"
                defaultValue={item.description}
                rows={3}
              />
            </label>
            <label className="block">
              {t("wholesale.category", { defaultValue: "Category" })}
              <select
                className={field}
                value={category}
                onChange={(e) => {
                  setCategory(e.target.value);
                  setAttributes({});
                  setSubcategory("");
                }}
                required
              >
                <option value="">{t("wholesale.categoryPlaceholder")}</option>
                {WHOLESALE_CATEGORIES.map((c) => (
                  <option key={c.slug} value={c.slug}>
                    {copy(c.slug)}
                  </option>
                ))}
              </select>
            </label>
            {selected && <MarketplaceDynamicForm module="wholesale" categorySlug={selected.slug} purpose="publish" values={attributes} onChange={setAttributes}/>}
            {selected ? (
              <label className="block">
                {t("wholesale.subcategory")}
                <select
                  className={field}
                  value={subcategory}
                  onChange={(e) => setSubcategory(e.target.value)}
                >
                  <option value="">{t("wholesale.subcategoryOptional")}</option>
                  {selected.subcategories.map((s) => (
                    <option key={s} value={s}>
                      {s}
                    </option>
                  ))}
                </select>
              </label>
            ) : null}
            <label className="block">
              {t("wholesale.packagingType")}
              <select
                className={field}
                value={packaging}
                onChange={(e) => setPackaging(e.target.value)}
              >
                {WHOLESALE_PACKAGING_TYPES.map((p) => (
                  <option key={p} value={p}>
                    {copy(p)}
                  </option>
                ))}
              </select>
            </label>
            <div className="grid gap-3 sm:grid-cols-2">
              <label className="block">
                {t("wholesale.unitPrice")} ({item.currency})
                <input
                  className={field}
                  name="price"
                  defaultValue={item.unitPrice}
                  required
                  type="number"
                  min="0.01"
                  step="any"
                />
              </label>
              <label className="block">
                {t("wholesale.stock")}
                <input
                  className={field}
                  name="stock"
                  defaultValue={item.stockQuantity ?? 0}
                  required
                  type="number"
                  min="0"
                  step="1"
                />
              </label>
              <label className="block">
                {t("wholesale.minOrder")}
                <input
                  className={field}
                  name="moq"
                  defaultValue={item.minOrderQty}
                  required
                  type="number"
                  min="1"
                  step="1"
                />
              </label>
              <label className="block">
                {t("wholesale.itemsPerPackage")}
                <input
                  className={field}
                  name="itemsPerPackage"
                  defaultValue={(item as any).itemsPerPackage ?? 1}
                  required
                  type="number"
                  min="1"
                  step="1"
                />
              </label>
              <label className="block">
                {t("wholesale.quantityStep")}
                <input
                  className={field}
                  name="increment"
                  defaultValue={(item as any).quantityIncrement ?? 1}
                  required
                  type="number"
                  min="1"
                  step="1"
                />
              </label>
              <label className="block">
                {t("wholesale.status")}
                <select className={field} name="status" defaultValue={item.status}>
                  <option value="active">{copy("active")}</option>
                  <option value="hidden">{copy("hidden")}</option>
                  <option value="draft">{copy("draft")}</option>
                  <option value="archived">{copy("remove")}</option>
                </select>
              </label>
            </div>
            <p className="text-xs text-slate-600 dark:text-slate-300">
              {t("wholesale.depot")} · {item.warehouse?.name ?? item.warehouseName ?? "—"} · {t("wholesale.editSubtitle")}
            </p>
            <button className="inline-flex h-11 w-fit items-center justify-center rounded-lg bg-[#105D33] px-4 text-sm font-bold text-white hover:bg-[#0d4c29]">
              {t("wholesale.saveChanges")}
            </button>
          </fieldset>
        </form>
      ) : (
        <p>{t(product.isLoading ? "common.loading" : "wholesale.failedLoad")}</p>
      )}
      {notice ? <p role="status">{t(notice)}</p> : null}
    </WholesaleShell>
  );
}

export default function WholesaleSellerEdit() {
  const [, params] = useRoute("/wholesale/seller/products/:id/edit");
  const { user } = useAuth();
  return (
    <WholesalePageGate requireAuth>
      <ProductEditor key={`${user?.id}/${params?.id}`} id={Number(params?.id)} />
    </WholesalePageGate>
  );
}
