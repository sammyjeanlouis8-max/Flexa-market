import { useEffect, useState, type FormEvent } from "react";
import { Link, useLocation } from "wouter";
import { useTranslation } from "react-i18next";
import { Plus, Warehouse } from "lucide-react";
import { useAuth } from "@/contexts/auth";
import { WasabiPhotoField } from "@/components/media/WasabiPhotoField";
import { WholesaleSellerQuickActions } from "@/components/wholesale/WholesaleSellerQuickActions";
import { WholesaleEmpty, WholesaleShell } from "@/components/wholesale/WholesaleShell";
import {
  wholesaleBtnFormSubmit,
  wholesaleBtnPrimary,
} from "@/components/wholesale/wholesaleButtons";
import { canAccessWholesale } from "@/lib/wholesaleAccess";
import { WHOLESALE_CATEGORIES, findWholesaleCategory } from "@/lib/wholesaleCategories";
import { WHOLESALE_PACKAGING_TYPES } from "@/lib/wholesalePackaging";
import { SUPPORTED_COUNTRIES, COUNTRY_FLAGS, citiesFor } from "@/lib/countries";
import {
  createWholesaleProduct,
  fetchWarehouses,
  fetchWholesaleProducts,
  formatMoney,
  type WholesaleProduct,
  type WholesaleWarehouse,
} from "@/lib/wholesaleApi";
import { MarketplaceDynamicForm } from "@/components/marketplace/MarketplaceDynamicForm";

const DRAFT_KEY = "flexa_wholesale_web_product_draft_v1";

export default function WholesaleSeller() {
  const { t } = useTranslation();
  const { user, isLoading: authLoading } = useAuth();
  const [, setLocation] = useLocation();
  const allowed = canAccessWholesale(user);
  const [mine, setMine] = useState<WholesaleProduct[]>([]);
  const [warehouses, setWarehouses] = useState<WholesaleWarehouse[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [showForm, setShowForm] = useState(false);
  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [category, setCategory] = useState("");
  const [subcategory, setSubcategory] = useState("");
  const [categoryAttributes, setCategoryAttributes] = useState<Record<string, unknown>>({});
  const [unitPrice, setUnitPrice] = useState("");
  const [minOrderQty, setMinOrderQty] = useState("10");
  const [stockQuantity, setStockQuantity] = useState("");
  const [wholesaleUnitType, setWholesaleUnitType] = useState("carton");
  const [itemsPerPackage, setItemsPerPackage] = useState("12");
  const [quantityIncrement, setQuantityIncrement] = useState("1");
  const packagingTypes = WHOLESALE_PACKAGING_TYPES;
  const selectedCategory = findWholesaleCategory(category);
  const [country, setCountry] = useState(user?.country ?? "Haiti");
  const [city, setCity] = useState("");
  const [warehouseId, setWarehouseId] = useState<number | null>(null);
  const [photos, setPhotos] = useState<string[]>([]);
  const [tier2Qty, setTier2Qty] = useState("50");
  const [tier2Price, setTier2Price] = useState("");
  const [tier3Qty, setTier3Qty] = useState("100");
  const [tier3Price, setTier3Price] = useState("");

  const cities = citiesFor(country);
  const verifiedWarehouses = warehouses.filter(
    (w) => w.verificationStatus === "verified" && w.isActive,
  );

  const reload = () => {
    setLoading(true);
    Promise.all([
      fetchWholesaleProducts({ mine: true }),
      fetchWarehouses({ mine: true, verified: false }).catch(() => [] as WholesaleWarehouse[]),
    ])
      .then(([list, wh]) => {
        setMine(list);
        setWarehouses(wh);
        setError(null);
        if (wh.length === 1) setWarehouseId(wh[0].id);
      })
      .catch((err: Error) => setError(err.message))
      .finally(() => setLoading(false));
  };

  useEffect(() => {
    if (authLoading) return;
    if (!allowed) setLocation("/");
  }, [authLoading, allowed, setLocation]);

  useEffect(() => {
    if (!allowed) return;
    reload();
  }, [allowed]);

  useEffect(() => {
    if (typeof window === "undefined" || loading) return;
    const params = new URLSearchParams(window.location.search);
    if (params.get("new") !== "1") return;
    if (verifiedWarehouses.length > 0) setShowForm(true);
    else setLocation("/wholesale/seller/warehouse");
  }, [loading, verifiedWarehouses.length, setLocation]);

  useEffect(() => {
    if (user?.country) setCountry(user.country);
  }, [user?.country]);

  useEffect(() => {
    try {
      const raw = localStorage.getItem(DRAFT_KEY);
      if (!raw) return;
      const d = JSON.parse(raw) as Record<string, unknown>;
      if (typeof d.title === "string") setTitle(d.title);
      if (typeof d.description === "string") setDescription(d.description);
      if (typeof d.category === "string") setCategory(d.category);
      if (typeof d.subcategory === "string") setSubcategory(d.subcategory);
      if (typeof d.unitPrice === "string") setUnitPrice(d.unitPrice);
      if (typeof d.minOrderQty === "string") setMinOrderQty(d.minOrderQty);
      if (typeof d.stockQuantity === "string") setStockQuantity(d.stockQuantity);
      if (typeof d.wholesaleUnitType === "string") setWholesaleUnitType(d.wholesaleUnitType);
      if (typeof d.country === "string") setCountry(d.country);
      if (typeof d.city === "string") setCity(d.city);
      if (typeof d.warehouseId === "number") setWarehouseId(d.warehouseId);
      if (Array.isArray(d.photos)) setPhotos(d.photos.map(String));
    } catch {
      /* ignore */
    }
  }, []);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      try {
        localStorage.setItem(
          DRAFT_KEY,
          JSON.stringify({
            title,
            description,
            category,
            subcategory,
            unitPrice,
            minOrderQty,
            stockQuantity,
            wholesaleUnitType,
            country,
            city,
            warehouseId,
            photos,
          }),
        );
      } catch {
        /* ignore */
      }
    }, 400);
    return () => window.clearTimeout(timer);
  }, [
    title,
    description,
    category,
    subcategory,
    unitPrice,
    minOrderQty,
    stockQuantity,
    wholesaleUnitType,
    country,
    city,
    warehouseId,
    photos,
  ]);

  const onSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!photos.length) {
      setError(
        t("wholesale.photoRequired", {
          defaultValue: "At least one product image is required to publish.",
        }),
      );
      return;
    }
    if (!category.trim()) {
      setError(t("wholesale.categoryRequired", { defaultValue: "Category is required." }));
      return;
    }
    if (!warehouseId) {
      setError(
        t("wholesale.warehouseRequired", {
          defaultValue: "Select a verified warehouse before publishing.",
        }),
      );
      return;
    }
    if (stockQuantity === "" || Number(stockQuantity) < 0 || !Number.isFinite(Number(stockQuantity))) {
      setError(
        t("wholesale.stockRequired", {
          defaultValue: "Enter the actual stock quantity (do not guess).",
        }),
      );
      return;
    }
    setSaving(true);
    setError(null);
    try {
      const price = Number(unitPrice);
      const tiers = [
        { minQuantity: Number(minOrderQty) || 1, maxQuantity: null, unitPrice: price },
      ];
      if (tier2Price && Number(tier2Price) > 0) {
        tiers.push({
          minQuantity: Number(tier2Qty) || 50,
          maxQuantity: null,
          unitPrice: Number(tier2Price),
        });
      }
      if (tier3Price && Number(tier3Price) > 0) {
        tiers.push({
          minQuantity: Number(tier3Qty) || 100,
          maxQuantity: null,
          unitPrice: Number(tier3Price),
        });
      }

      const selected = warehouses.find((w) => w.id === warehouseId);
      const created = await createWholesaleProduct({
        title,
        description,
        category: category.trim(),
        subcategory: subcategory.trim() || undefined,
        categoryAttributes,
        requireCategoryForm: true,
        unitPrice: price,
        minOrderQty: Number(minOrderQty) || 1,
        stockQuantity: Math.max(0, Math.floor(Number(stockQuantity))),
        wholesaleUnitType,
        itemsPerPackage: Math.max(1, Math.floor(Number(itemsPerPackage) || 1)),
        quantityIncrement: Math.max(1, Math.floor(Number(quantityIncrement) || 1)),
        country: selected?.country || country,
        city: city || selected?.city || null,
        warehouseId,
        images: photos,
        contactOnly: true,
        offersWarehousePickup: true,
        status: "active",
        tiers,
      });
      localStorage.removeItem(DRAFT_KEY);
      setShowForm(false);
      setTitle("");
      setDescription("");
      setCategory("");
      setCategoryAttributes({});
      setUnitPrice("");
      setStockQuantity("");
      setPhotos([]);
      setTier2Price("");
      setTier3Price("");
      setLocation(`/wholesale/products/${created.id}`);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed");
    } finally {
      setSaving(false);
    }
  };

  if (authLoading || !allowed) {
    return (
      <div className="mx-auto max-w-lg px-4 py-10 text-sm text-muted-foreground">
        {t("common.loading", { defaultValue: "Loading…" })}
      </div>
    );
  }

  return (
    <WholesaleShell
      title={t("wholesale.sellerTitle", { defaultValue: "My wholesale" })}
      subtitle={t("wholesale.sellerSubtitle", {
        defaultValue: "List bulk stock from your depot. Buyers chat you — no buy button.",
      })}
      dense
      actions={
        <button
          type="button"
          onClick={() => {
            if (showForm) {
              setShowForm(false);
              return;
            }
            if (verifiedWarehouses.length === 0) {
              setLocation("/wholesale/seller/warehouse");
              return;
            }
            setShowForm(true);
          }}
          className={wholesaleBtnPrimary}
          data-testid="wholesale-toggle-form"
        >
          <Plus className="h-4 w-4" />
          {showForm
            ? t("common.cancel", { defaultValue: "Cancel" })
            : verifiedWarehouses.length === 0
              ? t("wholesale.addDepotFirst", { defaultValue: "Add depot first" })
              : t("wholesale.newProduct", { defaultValue: "New product" })}
        </button>
      }
    >
      <p className="mb-3 rounded-xl border border-[hsl(152,30%,80%)] bg-[hsl(152,40%,96%)] px-3 py-2 text-[12px] text-[hsl(152,40%,24%)] dark:border-[hsl(152,20%,28%)] dark:bg-[hsl(152,18%,14%)] dark:text-[hsl(152,30%,78%)]">
        {t("wholesale.sellerModelNote", {
          defaultValue: "Sell wholesale in your country from your warehouse. Deals close in Market chat only.",
        })}
      </p>

      <WholesaleSellerQuickActions warehouseCount={warehouses.length} />

      {verifiedWarehouses.length === 0 ? (
        <div
          className="mb-4 rounded-2xl border border-amber-300/80 bg-amber-50 px-4 py-4 dark:border-amber-800 dark:bg-amber-950/30"
          data-testid="wholesale-depot-required-gate"
        >
          <p className="text-sm font-bold text-amber-950 dark:text-amber-100">
            {t("wholesale.depotRequiredTitle", {
              defaultValue: "Add a verified depot before posting merchandise",
            })}
          </p>
          <p className="mt-1 text-xs text-amber-900/80 dark:text-amber-100/80">
            {t("wholesale.depotRequiredBody", {
              defaultValue:
                "Alibaba-style wholesale: register your warehouse/depot first. Only verified depots can publish bulk stock (web + native).",
            })}
          </p>
          <Link
            href="/wholesale/seller/warehouse"
            className="mt-3 inline-flex items-center gap-1.5 rounded-xl bg-[hsl(152,55%,28%)] px-3 py-2 text-xs font-bold text-white"
            data-testid="wholesale-depot-gate-cta"
          >
            <Warehouse className="h-3.5 w-3.5" />
            {t("wholesale.manageDepots", { defaultValue: "Manage depots" })}
          </Link>
        </div>
      ) : null}

      {error && (
        <p className="mb-3 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700">{error}</p>
      )}

      {showForm && verifiedWarehouses.length > 0 && (
        <form
          onSubmit={onSubmit}
          className="mb-5 space-y-3 rounded-2xl border border-border/70 bg-white p-4 dark:bg-[hsl(152,16%,12%)]"
          data-testid="wholesale-create-form"
        >
          <WasabiPhotoField
            value={photos}
            onChange={setPhotos}
            max={8}
            required
            label={t("wholesale.productPhotos", { defaultValue: "Product photos" })}
            primaryClassName="bg-[hsl(152,55%,28%)] text-white"
            outlineClassName="border border-[hsl(152,30%,80%)] bg-white text-[hsl(152,45%,24%)]"
          />

          <div>
            <label className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
              {t("wholesale.formTitle", { defaultValue: "Product title" })}
            </label>
            <input
              required
              minLength={3}
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              className="mt-1 h-11 w-full rounded-xl border border-border bg-background px-3 text-sm"
            />
          </div>
          <div>
            <label className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
              {t("wholesale.category", { defaultValue: "Category" })} *
            </label>
            <select
              required
              value={category}
              onChange={(e) => {
                const next = e.target.value;
                if (
                  category &&
                  next !== category &&
                  Object.keys(categoryAttributes).length > 0 &&
                  !window.confirm(
                    t("form.categoryChangeWarn", {
                      defaultValue:
                        "Changing category clears incompatible category fields. Continue?",
                    }),
                  )
                ) {
                  return;
                }
                setCategory(next);
                setSubcategory("");
                setCategoryAttributes({});
              }}
              className="mt-1 h-11 w-full rounded-xl border border-border bg-background px-3 text-sm"
              data-testid="wholesale-seller-category"
            >
              <option value="">{t("wholesale.categoryPlaceholder", { defaultValue: "Select B2B category" })}</option>
              {WHOLESALE_CATEGORIES.map((c) => (
                <option key={c.slug} value={c.slug}>
                  {c.name}
                </option>
              ))}
            </select>
          </div>
          {selectedCategory ? (
            <div>
              <label className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                {t("wholesale.subcategory", { defaultValue: "Subcategory" })}
              </label>
              <select
                value={subcategory}
                onChange={(e) => setSubcategory(e.target.value)}
                className="mt-1 h-11 w-full rounded-xl border border-border bg-background px-3 text-sm"
                data-testid="wholesale-seller-subcategory"
              >
                <option value="">{t("wholesale.subcategoryOptional", { defaultValue: "Optional" })}</option>
                {selectedCategory.subcategories.map((s) => (
                  <option key={s} value={s}>
                    {s}
                  </option>
                ))}
              </select>
            </div>
          ) : null}
          {selectedCategory ? (
            <div className="rounded-xl border border-[hsl(152,30%,80%)] bg-white p-3 dark:bg-[hsl(152,20%,14%)]">
              <MarketplaceDynamicForm
                module="wholesale"
                categorySlug={selectedCategory.slug}
                purpose="publish"
                values={categoryAttributes}
                onChange={setCategoryAttributes}
                testId="wholesale-category-form"
              />
            </div>
          ) : null}
          <div>
            <label className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
              {t("wholesale.description", { defaultValue: "Description" })}
            </label>
            <textarea
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              rows={3}
              className="mt-1 w-full rounded-xl border border-border bg-background px-3 py-2 text-sm"
            />
          </div>

          <div className="rounded-xl border border-[hsl(152,30%,80%)] bg-[hsl(152,30%,96%)] p-3 dark:border-[hsl(152,20%,28%)] dark:bg-[hsl(152,20%,14%)]">
            <p className="mb-2 flex items-center gap-1.5 text-xs font-bold uppercase tracking-wide text-[hsl(152,45%,28%)]">
              <Warehouse className="h-3.5 w-3.5" />
              {t("wholesale.depotSection", { defaultValue: "Verified warehouse" })}
            </p>
            <select
              required
              value={warehouseId ?? ""}
              onChange={(e) => {
                const id = Number(e.target.value) || null;
                setWarehouseId(id);
                const wh = verifiedWarehouses.find((w) => w.id === id);
                if (wh) {
                  setCountry(wh.country);
                  setCity(wh.city || "");
                }
              }}
              className="h-11 w-full rounded-xl border border-border bg-background px-3 text-sm"
              data-testid="wholesale-warehouse-select"
            >
              <option value="">
                {t("wholesale.selectWarehouse", { defaultValue: "Select warehouse" })}
              </option>
              {verifiedWarehouses.map((w) => (
                <option key={w.id} value={w.id}>
                  {w.name} · {w.city}, {w.country}
                </option>
              ))}
            </select>
            <div className="mt-3 grid gap-3 sm:grid-cols-2">
              <div>
                <label className="text-xs font-semibold text-muted-foreground">
                  {t("wholesale.country", { defaultValue: "Country" })}
                </label>
                <select
                  required
                  value={country}
                  onChange={(e) => {
                    setCountry(e.target.value);
                    setCity("");
                  }}
                  className="mt-1 h-11 w-full rounded-xl border border-border bg-background px-3 text-sm"
                  data-testid="wholesale-seller-country"
                >
                  {SUPPORTED_COUNTRIES.map((c) => (
                    <option key={c} value={c}>
                      {COUNTRY_FLAGS[c] ? `${COUNTRY_FLAGS[c]} ` : ""}
                      {c}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="text-xs font-semibold text-muted-foreground">
                  {t("wholesale.city", { defaultValue: "City" })}
                </label>
                <select
                  value={city}
                  onChange={(e) => setCity(e.target.value)}
                  className="mt-1 h-11 w-full rounded-xl border border-border bg-background px-3 text-sm"
                >
                  <option value="">{t("wholesale.selectCity", { defaultValue: "Select city" })}</option>
                  {cities.map((c) => (
                    <option key={c} value={c}>
                      {c}
                    </option>
                  ))}
                </select>
              </div>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
            <div>
              <label className="text-xs font-semibold text-muted-foreground">
                {t("wholesale.unitPrice", { defaultValue: "Unit price" })}
              </label>
              <input
                required
                type="number"
                min="0.01"
                step="0.01"
                value={unitPrice}
                onChange={(e) => setUnitPrice(e.target.value)}
                className="mt-1 h-11 w-full rounded-xl border border-border bg-background px-3 text-sm"
              />
            </div>
            <div>
              <label className="text-xs font-semibold text-muted-foreground">
                {t("wholesale.minOrder", { defaultValue: "Min qty" })}
              </label>
              <input
                type="number"
                min="1"
                value={minOrderQty}
                onChange={(e) => setMinOrderQty(e.target.value)}
                className="mt-1 h-11 w-full rounded-xl border border-border bg-background px-3 text-sm"
              />
            </div>
            <div>
              <label className="text-xs font-semibold text-muted-foreground">
                {t("wholesale.stock", { defaultValue: "Stock" })} *
              </label>
              <input
                required
                type="number"
                min="0"
                value={stockQuantity}
                onChange={(e) => setStockQuantity(e.target.value)}
                placeholder={t("wholesale.stockPlaceholder", { defaultValue: "Actual quantity" })}
                className="mt-1 h-11 w-full rounded-xl border border-border bg-background px-3 text-sm"
              />
            </div>
            <div>
              <label className="text-xs font-semibold text-muted-foreground">
                {t("wholesale.unitType", { defaultValue: "Packaging" })}
              </label>
              <select
                value={wholesaleUnitType}
                onChange={(e) => setWholesaleUnitType(e.target.value)}
                className="mt-1 h-11 w-full rounded-xl border border-border bg-background px-3 text-sm"
              >
                {packagingTypes.map((p) => (
                  <option key={p} value={p}>
                    {p}
                  </option>
                ))}
              </select>
            </div>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="text-xs font-semibold text-muted-foreground">Items per package</label>
              <input
                type="number"
                min="1"
                value={itemsPerPackage}
                onChange={(e) => setItemsPerPackage(e.target.value)}
                className="mt-1 h-11 w-full rounded-xl border border-border bg-background px-3 text-sm"
              />
            </div>
            <div>
              <label className="text-xs font-semibold text-muted-foreground">Qty increment</label>
              <input
                type="number"
                min="1"
                value={quantityIncrement}
                onChange={(e) => setQuantityIncrement(e.target.value)}
                className="mt-1 h-11 w-full rounded-xl border border-border bg-background px-3 text-sm"
              />
            </div>
          </div>

          <div className="rounded-xl bg-[hsl(152,30%,96%)] p-3 dark:bg-[hsl(152,20%,14%)]">
            <p className="text-xs font-bold uppercase tracking-wide text-[hsl(152,45%,28%)]">
              {t("wholesale.priceTiers", { defaultValue: "Volume price tiers (optional)" })}
            </p>
            <div className="mt-2 grid grid-cols-2 gap-2 sm:grid-cols-4">
              <input
                type="number"
                placeholder="Qty 2"
                value={tier2Qty}
                onChange={(e) => setTier2Qty(e.target.value)}
                className="h-10 rounded-lg border border-border bg-background px-2 text-sm"
              />
              <input
                type="number"
                step="0.01"
                placeholder="Price 2"
                value={tier2Price}
                onChange={(e) => setTier2Price(e.target.value)}
                className="h-10 rounded-lg border border-border bg-background px-2 text-sm"
              />
              <input
                type="number"
                placeholder="Qty 3"
                value={tier3Qty}
                onChange={(e) => setTier3Qty(e.target.value)}
                className="h-10 rounded-lg border border-border bg-background px-2 text-sm"
              />
              <input
                type="number"
                step="0.01"
                placeholder="Price 3"
                value={tier3Price}
                onChange={(e) => setTier3Price(e.target.value)}
                className="h-10 rounded-lg border border-border bg-background px-2 text-sm"
              />
            </div>
          </div>

          <button type="submit" disabled={saving} className={wholesaleBtnFormSubmit}>
            {saving
              ? t("common.saving", { defaultValue: "Saving…" })
              : t("wholesale.publish", { defaultValue: "Publish for chat buyers" })}
          </button>
        </form>
      )}

      {loading ? (
        <div className="space-y-2">
          {Array.from({ length: 3 }).map((_, i) => (
            <div key={i} className="h-16 animate-pulse rounded-xl bg-muted/70" />
          ))}
        </div>
      ) : mine.length === 0 && !showForm ? (
        <WholesaleEmpty
          title={t("wholesale.emptySellerTitle", { defaultValue: "No wholesale listings yet" })}
          body={t("wholesale.emptySellerBody", {
            defaultValue: "Add warehouse stock with volume pricing. Buyers reach you in Market chat only.",
          })}
          action={
            <button
              type="button"
              onClick={() => {
                if (verifiedWarehouses.length === 0) {
                  setLocation("/wholesale/seller/warehouse");
                  return;
                }
                setShowForm(true);
              }}
              className={wholesaleBtnPrimary}
              data-testid="wholesale-empty-add-product"
            >
              <Plus className="h-4 w-4" />
              {verifiedWarehouses.length === 0
                ? t("wholesale.addDepotFirst", { defaultValue: "Add depot first" })
                : t("wholesale.newProduct", { defaultValue: "New product" })}
            </button>
          }
        />
      ) : (
        <div className="space-y-2" data-testid="wholesale-seller-my-products">
          {mine.map((p) => {
            const review = String((p as { reviewStatus?: string }).reviewStatus || "");
            const badge =
              review === "under_review"
                ? t("wholesale.underReview", { defaultValue: "Under review" })
                : p.status;
            return (
              <div
                key={p.id}
                className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-border/70 bg-white px-3 py-3 dark:bg-[hsl(152,16%,12%)]"
              >
                <Link href={`/wholesale/products/${p.id}`} className="min-w-0 flex-1">
                  <p className="text-sm font-bold">{p.title}</p>
                  <p className="text-xs text-muted-foreground">
                    {formatMoney(p.unitPrice, p.currency)} · min {p.minOrderQty} · stock{" "}
                    {p.stockQuantity}
                    {p.warehouseName ? ` · ${p.warehouseName}` : ""}
                    {p.country ? ` · ${p.country}` : ""}
                  </p>
                </Link>
                <div className="flex items-center gap-2">
                  <span className="text-[11px] font-semibold uppercase text-[hsl(152,45%,32%)]">
                    {badge}
                  </span>
                  <Link
                    href={`/wholesale/seller/products/${p.id}/edit`}
                    className="inline-flex items-center gap-1 rounded-full border border-[hsl(152,30%,78%)] bg-[hsl(152,35%,96%)] px-3 py-1.5 text-xs font-bold text-[hsl(152,45%,28%)]"
                    data-testid={`wholesale-seller-edit-${p.id}`}
                  >
                    {t("common.edit", { defaultValue: "Edit" })}
                  </Link>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </WholesaleShell>
  );
}
