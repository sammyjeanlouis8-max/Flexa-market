import { useEffect, useState } from "react";
import { useSearch } from "wouter";
import { useTranslation } from "react-i18next";
import { RestaurantPageGate } from "@/components/restaurant/RestaurantPageGate";
import { RestaurantEmpty, RestaurantShell } from "@/components/restaurant/RestaurantShell";
import {
  createDishModel,
  createDishOption,
  createDishOptionGroup,
  fetchDishModels,
  fetchDishOptions,
  fetchRestaurant,
  formatMoney,
  suggestRestaurantMenuCopy,
  uploadRestaurantFoodImage,
  type DishModel,
  type DishOptionGroup,
} from "@/lib/restaurantApi";
import { prefersDesktopFilePicker } from "@/lib/desktopMedia";
import { CurrencyPriceField } from "@/components/CurrencyPriceField";
import { defaultCurrencyForCountry } from "@/lib/currency";
import { MarketplaceDynamicForm } from "@/components/marketplace/MarketplaceDynamicForm";
import { RESTAURANT_MENU_CATEGORIES } from "@/lib/restaurantMenuCategoriesCatalog";

export default function DishModels() {
  const { t } = useTranslation();
  const search = useSearch();
  const restaurantId = Number(new URLSearchParams(search).get("rid"));
  const [dishes, setDishes] = useState<DishModel[]>([]);
  const [loading, setLoading] = useState(true);
  const [name, setName] = useState("");
  const [price, setPrice] = useState("");
  const [publicationCountry, setPublicationCountry] = useState("Haiti");
  const [currency, setCurrency] = useState("HTG");
  const [description, setDescription] = useState("");
  const [allergens, setAllergens] = useState("");
  const [menuCategorySlug, setMenuCategorySlug] = useState("");
  const [categoryAttributes, setCategoryAttributes] = useState<Record<string, unknown>>({});
  const [photoUrl, setPhotoUrl] = useState<string | null>(null);
  const [uploading, setUploading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [aiBusy, setAiBusy] = useState(false);
  const [aiNotes, setAiNotes] = useState<string[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [editingDishId, setEditingDishId] = useState<number | null>(null);
  const [groups, setGroups] = useState<DishOptionGroup[]>([]);
  const [groupName, setGroupName] = useState("");
  const [groupKind, setGroupKind] = useState("size");
  const [optionName, setOptionName] = useState("");
  const [optionDelta, setOptionDelta] = useState("0");
  const [activeGroupId, setActiveGroupId] = useState<number | null>(null);

  useEffect(() => {
    if (!restaurantId) return;
    Promise.all([
      fetchDishModels(restaurantId),
      fetchRestaurant(restaurantId).catch(() => null),
    ])
      .then(([dishRows, restaurant]) => {
        setDishes(dishRows);
        if (restaurant?.country) {
          setPublicationCountry(restaurant.country);
          setCurrency(defaultCurrencyForCountry(restaurant.country));
        }
      })
      .finally(() => setLoading(false));
  }, [restaurantId]);

  async function loadOptions(dishId: number) {
    setEditingDishId(dishId);
    const g = await fetchDishOptions(restaurantId, dishId);
    setGroups(g);
    setActiveGroupId(g[0]?.id ?? null);
  }

  async function onPhoto(file: File | null) {
    if (!file) return;
    setUploading(true);
    setError(null);
    try {
      const url = await uploadRestaurantFoodImage(file);
      setPhotoUrl(url);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Upload failed");
    } finally {
      setUploading(false);
    }
  }

  async function onAiSuggest() {
    if (!name.trim()) {
      setError(t("restaurant.nameRequired", { defaultValue: "Enter a dish name before asking Flexa AI." }));
      return;
    }
    setAiBusy(true);
    setError(null);
    try {
      const result = await suggestRestaurantMenuCopy({
        name: name.trim(),
        details: allergens.trim() ? `Allergens note from owner: ${allergens.trim()}` : undefined,
        language: "en",
      });
      if (result.description) setDescription(result.description);
      setAiNotes([
        ...(result.categorySuggestions?.length
          ? [`Categories: ${result.categorySuggestions.join(", ")}`]
          : []),
        ...(result.notes || []),
        t("restaurant.aiEditableNote", {
          defaultValue: "AI suggestions are editable and were not saved automatically.",
        }),
      ]);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Flexa AI unavailable");
    } finally {
      setAiBusy(false);
    }
  }

  async function onAdd() {
    if (!restaurantId || !name.trim()) return;
    if (!menuCategorySlug) {
      setError(
        t("restaurant.categoryRequired", {
          defaultValue: "Select an official menu category before creating a dish.",
        }),
      );
      return;
    }
    if (!photoUrl) {
      setError(t("restaurant.photoRequired", { defaultValue: "Add at least one food photo before creating an available dish." }));
      return;
    }
    const parsedPrice = Number(price);
    if (price.trim() === "" || !Number.isFinite(parsedPrice) || parsedPrice < 0) {
      setError(t("restaurant.invalidPrice", { defaultValue: "Enter a valid non-negative price." }));
      return;
    }
    setSaving(true);
    setError(null);
    try {
      const dish = await createDishModel(restaurantId, {
        name: name.trim(),
        price: parsedPrice,
        currency,
        description: description.trim(),
        photos: [photoUrl],
        allergens: allergens.trim(),
        defaultAvailable: true,
        categorySlug: menuCategorySlug,
        categoryAttributes,
        requireCategoryForm: true,
      } as any);
      setDishes((d) => [dish, ...d]);
      setName("");
      setPrice("");
      setDescription("");
      setAllergens("");
      setMenuCategorySlug("");
      setCategoryAttributes({});
      setPhotoUrl(null);
      setAiNotes([]);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not create dish");
    } finally {
      setSaving(false);
    }
  }

  async function onAddGroup() {
    if (!editingDishId || !groupName.trim()) return;
    const g = await createDishOptionGroup(restaurantId, editingDishId, {
      name: groupName.trim(),
      kind: groupKind,
      required: groupKind === "size",
      minSelect: groupKind === "size" ? 1 : 0,
      maxSelect: groupKind === "topping" ? 5 : 1,
    });
    setGroupName("");
    await loadOptions(editingDishId);
    setActiveGroupId(g.id);
  }

  async function onAddOption() {
    if (!activeGroupId || !optionName.trim() || !editingDishId) return;
    await createDishOption(restaurantId, activeGroupId, {
      name: optionName.trim(),
      priceDelta: Number(optionDelta) || 0,
      allergens: "",
    });
    setOptionName("");
    setOptionDelta("0");
    await loadOptions(editingDishId);
  }

  return (
    <RestaurantPageGate requireAuth>
      <RestaurantShell title={t("restaurant.dishModels")} subtitle={t("restaurant.dishModelsSubtitle")}>
        {!restaurantId ? (
          <p className="text-sm text-destructive">Missing restaurant</p>
        ) : (
          <>
            <div className="mb-4 space-y-2 rounded-2xl border bg-white p-3 dark:bg-[hsl(152,16%,12%)]">
              <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
                <input value={name} onChange={(e) => setName(e.target.value)} placeholder={t("restaurant.createDish")} className="flex-1 rounded-xl border px-3 py-2 text-sm" />
                <CurrencyPriceField
                  country={publicationCountry}
                  currency={currency}
                  onCurrencyChange={setCurrency}
                  amount={price}
                  onAmountChange={setPrice}
                  placeholder="0.00"
                  className="w-full sm:w-52"
                  data-testid="restaurant-dish-price"
                />
              </div>
              <label className="block space-y-1 text-sm">
                <span className="font-semibold">
                  {t("restaurant.menuCategory", { defaultValue: "Menu category" })} *
                </span>
                <select
                  value={menuCategorySlug}
                  onChange={(e) => {
                    const next = e.target.value;
                    if (
                      menuCategorySlug &&
                      next !== menuCategorySlug &&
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
                    setMenuCategorySlug(next);
                    setCategoryAttributes({});
                  }}
                  className="w-full rounded-xl border px-3 py-2 text-sm"
                  data-testid="restaurant-menu-category"
                >
                  <option value="">
                    {t("restaurant.selectMenuCategory", { defaultValue: "Select menu category" })}
                  </option>
                  {RESTAURANT_MENU_CATEGORIES.map((c) => (
                    <option key={c.slug} value={c.slug}>
                      {c.nameEn}
                    </option>
                  ))}
                </select>
              </label>
              {menuCategorySlug ? (
                <MarketplaceDynamicForm
                  module="restaurant"
                  categorySlug={menuCategorySlug}
                  purpose="menu_item"
                  values={categoryAttributes}
                  onChange={setCategoryAttributes}
                  testId="restaurant-category-form"
                />
              ) : null}
              <textarea
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                placeholder={t("restaurant.dishDescription", { defaultValue: "Description (editable)" })}
                className="min-h-[72px] w-full rounded-xl border px-3 py-2 text-sm"
                data-testid="dish-description"
              />
              <input
                value={allergens}
                onChange={(e) => setAllergens(e.target.value)}
                placeholder={t("restaurant.allergens", { defaultValue: "Allergens (optional)" })}
                className="w-full rounded-xl border px-3 py-2 text-sm"
              />
              <div className="flex flex-wrap items-center gap-3">
                <label
                  className="inline-flex cursor-pointer items-center gap-2 rounded-full bg-[hsl(152,55%,28%)] px-3 py-1.5 text-xs font-bold text-white"
                  data-testid="dish-photo-picker"
                >
                  <input
                    type="file"
                    accept="image/*"
                    className="hidden"
                    onChange={(e) => {
                      void onPhoto(e.target.files?.[0] ?? null);
                      e.currentTarget.value = "";
                    }}
                  />
                  {uploading
                    ? t("common.loading")
                    : t("restaurant.photoPicker", { defaultValue: "Photo Picker" })}
                </label>
                {!prefersDesktopFilePicker() && (
                <label
                  className="inline-flex cursor-pointer items-center gap-2 rounded-full border border-[hsl(152,55%,28%)] px-3 py-1.5 text-xs font-bold text-[hsl(152,55%,28%)]"
                  data-testid="dish-camera"
                >
                  <input
                    type="file"
                    accept="image/*"
                    capture="environment"
                    className="hidden"
                    onChange={(e) => {
                      void onPhoto(e.target.files?.[0] ?? null);
                      e.currentTarget.value = "";
                    }}
                  />
                  {t("restaurant.takePhoto", { defaultValue: "Camera" })}
                </label>
                )}
                {photoUrl && (
                  <img src={photoUrl} alt="" className="h-12 w-12 rounded-lg object-cover" />
                )}
                <button
                  type="button"
                  disabled={aiBusy || !name.trim()}
                  onClick={() => void onAiSuggest()}
                  className="rounded-full border border-[hsl(152,40%,70%)] px-3 py-1.5 text-xs font-bold text-[hsl(152,55%,28%)] disabled:opacity-60"
                  data-testid="dish-ai-suggest"
                >
                  {aiBusy
                    ? t("common.loading")
                    : t("restaurant.aiSuggest", { defaultValue: "Flexa AI suggest" })}
                </button>
                <button type="button" disabled={saving || uploading} onClick={() => void onAdd()} className="rounded-full bg-[hsl(152,55%,28%)] px-4 py-2 text-sm font-bold text-white disabled:opacity-60">
                  {t("restaurant.createDish")}
                </button>
              </div>
              {aiNotes.length > 0 && (
                <ul className="space-y-1 text-xs text-muted-foreground" data-testid="dish-ai-notes">
                  {aiNotes.map((n) => (
                    <li key={n}>• {n}</li>
                  ))}
                </ul>
              )}
              {error && <p className="text-sm text-destructive">{error}</p>}
            </div>
            {loading ? (
              <p className="text-sm text-muted-foreground">{t("common.loading")}</p>
            ) : dishes.length === 0 ? (
              <RestaurantEmpty title={t("restaurant.dishModels")} body={t("restaurant.emptyBody")} />
            ) : (
              <ul className="space-y-2">
                {dishes.map((d) => (
                  <li key={d.id} className="rounded-xl border bg-white p-3 dark:bg-[hsl(152,16%,12%)]">
                    <div className="flex items-center gap-3">
                      <div className="h-14 w-14 shrink-0 overflow-hidden rounded-lg bg-[hsl(152,25%,92%)]">
                        {d.photos?.[0] ? (
                          <img src={d.photos[0]} alt="" className="h-full w-full object-cover" />
                        ) : null}
                      </div>
                      <div className="min-w-0 flex-1">
                        <p className="font-semibold">{d.name}</p>
                        <p className="text-sm text-[hsl(152,55%,28%)]">{formatMoney(d.price, d.currency)}</p>
                        {d.allergens ? <p className="text-xs text-muted-foreground">{d.allergens}</p> : null}
                        {!d.photos?.length && (
                          <p className="text-xs text-destructive">
                            {t("restaurant.photoMissing", { defaultValue: "No photo — not shown publicly" })}
                          </p>
                        )}
                      </div>
                      <button
                        type="button"
                        onClick={() => void loadOptions(d.id)}
                        className="rounded-full border px-3 py-1.5 text-xs font-bold"
                      >
                        {t("restaurant.customize", { defaultValue: "Sizes & toppings" })}
                      </button>
                    </div>
                    {editingDishId === d.id && (
                      <div className="mt-3 space-y-3 border-t pt-3">
                        <div className="flex flex-wrap gap-2">
                          <input
                            value={groupName}
                            onChange={(e) => setGroupName(e.target.value)}
                            placeholder={t("restaurant.optionGroup", { defaultValue: "Group name (e.g. Size)" })}
                            className="flex-1 rounded-xl border px-3 py-2 text-sm"
                          />
                          <select value={groupKind} onChange={(e) => setGroupKind(e.target.value)} className="rounded-xl border px-2 py-2 text-sm">
                            <option value="size">Size</option>
                            <option value="variant">Variant</option>
                            <option value="topping">Topping</option>
                            <option value="extra">Extra</option>
                          </select>
                          <button type="button" onClick={() => void onAddGroup()} className="rounded-full bg-[hsl(152,55%,28%)] px-3 py-1.5 text-xs font-bold text-white">
                            {t("restaurant.addGroup", { defaultValue: "Add group" })}
                          </button>
                        </div>
                        {groups.map((g) => (
                          <div key={g.id} className="rounded-lg border p-2">
                            <button type="button" onClick={() => setActiveGroupId(g.id)} className="text-sm font-bold">
                              {g.name} · {g.kind}{g.required ? " *" : ""}
                            </button>
                            <ul className="mt-1 space-y-1 text-xs text-muted-foreground">
                              {g.options.map((o) => (
                                <li key={o.id}>
                                  {o.name}
                                  {o.priceDelta ? ` (+${formatMoney(o.priceDelta, d.currency)})` : ""}
                                  {o.soldOut ? " — sold out" : ""}
                                </li>
                              ))}
                            </ul>
                            {activeGroupId === g.id && (
                              <div className="mt-2 flex flex-wrap gap-2">
                                <input value={optionName} onChange={(e) => setOptionName(e.target.value)} placeholder="Option" className="flex-1 rounded-xl border px-2 py-1.5 text-sm" />
                                <input value={optionDelta} onChange={(e) => setOptionDelta(e.target.value)} placeholder="+0.00" className="w-20 rounded-xl border px-2 py-1.5 text-sm" />
                                <button type="button" onClick={() => void onAddOption()} className="rounded-full border px-3 py-1 text-xs font-bold">
                                  {t("restaurant.addOption", { defaultValue: "Add option" })}
                                </button>
                              </div>
                            )}
                          </div>
                        ))}
                      </div>
                    )}
                  </li>
                ))}
              </ul>
            )}
          </>
        )}
      </RestaurantShell>
    </RestaurantPageGate>
  );
}
