import {movePhoto} from "../../../../../lib/restaurant/menuSafety";
import {useAuth} from "@/contexts/auth";
import {dishDraftKey,encodeDraft,decodeDraft} from "../../../../../lib/restaurant/dishDraft";
import { useEffect, useRef, useState } from "react";
import { useSearch } from "wouter";
import { useTranslation } from "react-i18next";
import { RestaurantPageGate } from "@/components/restaurant/RestaurantPageGate";
import { RestaurantEmpty, RestaurantShell } from "@/components/restaurant/RestaurantShell";
import {
  createDishModel, deleteDishModel,
  updateDishModel,
  createDishOption,
  setDishOptionSoldOut,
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
  const {user}=useAuth();
  const search=useSearch();
  return user ? <DishEditor key={user.id+":"+search} owner={user.id}/> : <RestaurantPageGate requireAuth>{null}</RestaurantPageGate>;
}

function DishEditor({owner}:{owner:number}){
  const { t,i18n } = useTranslation();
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
  const [photos,setPhotos]=useState<string[]>([]);
  const [ingredients,setIngredients]=useState("");
  const [prep,setPrep]=useState("");
  const [publish,setPublish]=useState(true);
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

  const [target, setTarget] = useState<DishModel | null>(null);
  const legacyCategory=!!menuCategorySlug && menuCategorySlug===target?.category && !RESTAURANT_MENU_CATEGORIES.some(c=>c.slug===menuCategorySlug);
  const [archived, setArchived] = useState(false);
  const optionRequest = useRef(0);
  const [changing, setChanging] = useState(false);
  const requested = Number(new URLSearchParams(search).get("edit"));

  const saveLock=useRef(false);
  const [attempt,retry]=useState(0);
  const [authorized,setAuthorized]=useState(false);
  const draftKey=dishDraftKey(owner,restaurantId,target);
  const dirty = menuCategorySlug!==(target?.category??"") ||
    JSON.stringify(categoryAttributes)!==JSON.stringify(target?.categoryAttributes??{}) ||
    currency!==(target?.currency??defaultCurrencyForCountry(publicationCountry)) || name !== (target?.name??"") || description !== (target?.description??"") ||
    ingredients !== (target?.ingredients??"") || price !== (target?String(target.price):"") ||
    photos.join("|") !== (target?.photos??[]).join("|") || allergens !== (target?.allergens??"") ||
    publish !== (target?.defaultAvailable??true) || prep !== (target?.prepMinutes?String(target.prepMinutes):"");
  useEffect(()=>{
    if(!dirty)return;
    const warn=(e:BeforeUnloadEvent)=>{e.preventDefault();e.returnValue=true};
    window.addEventListener("beforeunload",warn);
    return ()=>window.removeEventListener("beforeunload",warn);
  },[dirty]);
  useEffect(()=>{
    if(!authorized || loading || saving)return;
    try{
      if(!dirty)localStorage.removeItem(draftKey);
      else localStorage.setItem(draftKey,encodeDraft({name,description,ingredients,allergens,price,currency,prep,photos,category:menuCategorySlug,attributes:categoryAttributes,publish},target?.updatedAt));
    }catch{ /* retain the live editor when browser storage is unavailable */ }
  },[authorized,loading,saving,draftKey,dirty,target,name,description,ingredients,allergens,price,currency,prep,photos,menuCategorySlug,categoryAttributes,publish]);

  function restoreDraft(dish:DishModel|null){
    try{
      const data=decodeDraft(localStorage.getItem(dishDraftKey(owner,restaurantId,dish)),dish?.updatedAt);
      if(!data)return;
      setName(data.name);setDescription(data.description);setIngredients(data.ingredients);
      setAllergens(data.allergens);setPrice(data.price);setCurrency(data.currency);
      setPrep(data.prep);setPhotos(data.photos);setMenuCategorySlug(data.category);
      setCategoryAttributes(data.attributes);setPublish(data.publish);
    }catch{ /* storage unavailable */ }
  }
  function clearDraft(){
    try{localStorage.removeItem(draftKey)}catch{ /* optional storage */ }
  }
  function startEdit(d: DishModel | null,force=false) {
    if (!force && dirty && !window.confirm(t("restaurant.dishDiscard")))return;
    if(dirty)clearDraft();
    setTarget(d);
    setName(d?.name ?? "");
    setDescription(d?.description ?? "");
    setPrice(d ? String(d.price) : "");
    setAllergens(d?.allergens ?? "");
    setCurrency(d?.currency ?? defaultCurrencyForCountry(publicationCountry));
    setPhotos(d?.photos ?? []);
    setIngredients(d?.ingredients ?? "");
    setPrep(d?.prepMinutes ? String(d.prepMinutes) : "");
    setPublish(d?.defaultAvailable ?? true);
    setMenuCategorySlug(d?.category ?? "");
    setCategoryAttributes(d?.categoryAttributes ?? {});
    restoreDraft(d);
    setError(null);
    setAiNotes([]);
    document.getElementById("dish-editor")?.scrollIntoView({block:"start"});
  }

  async function changeDish(d: DishModel, copy = false) {
    if (changing) return;
    setChanging(true);
    setError(null);
    try {
      const result = await updateDishModel(restaurantId, d.id, copy ? {duplicate:true} : {defaultAvailable: !d.defaultAvailable});
      setDishes(prev => copy ? [result, ...prev] : prev.map(row => row.id === result.id ? result : row));
    } catch (e) { setError(e instanceof Error ? e.message : "Update failed"); }
    finally { setChanging(false); }
  }

  // The editor is keyed by owner and query. Capture its initial hydration
  // callbacks once so typing or switching languages cannot reload the draft.
  const initial = useRef({ startEdit, restoreDraft, t });
  useEffect(() => {
    const { startEdit, restoreDraft, t } = initial.current;
    if (!restaurantId) {
      setError(t("restaurant.notFound"));
      setLoading(false);
      return;
    }
    let live = true;
    setError(null);
    setLoading(true);
    Promise.all([
      fetchDishModels(restaurantId),
      fetchRestaurant(restaurantId),
    ])
      .then(([dishRows, restaurant]) => {
        if (!live) return;
        if (!restaurant?.country || Number(restaurant.id) !== restaurantId) throw new Error("Invalid restaurant");
        setAuthorized(true);
        setDishes(dishRows);
        if (restaurant?.country) {
          setPublicationCountry(restaurant.country);
          setCurrency(defaultCurrencyForCountry(restaurant.country));
        }
        if (requested) {
          const dish = dishRows.find(row => row.id === requested);
          if (dish) startEdit(dish,true);
          else setError(t("restaurant.dishMissing"));
        }else restoreDraft(null);
      })
      .catch(() => { if (live) setError(t("restaurant.dishRetry")); })
      .finally(() => { if (live) setLoading(false); });
    return () => { live = false; };
  }, [restaurantId, requested, attempt]);

  async function loadOptions(dishId: number) {
    setEditingDishId(dishId);
    const request = ++optionRequest.current;
    setGroups([]); setActiveGroupId(null);
    setOptionName(""); setOptionDelta("0");
    const g = await fetchDishOptions(restaurantId, dishId);
    if (request !== optionRequest.current) return;
    setGroups(g);
    setActiveGroupId(g[0]?.id ?? null);
  }

  async function onPhoto(files: File[]) {
    if (!files.length || uploading || saving) return;
    if (photos.length+files.length>8 || files.some(f=>!f.type.startsWith("image/"))) {setError(t("restaurant.dishInvalid"));return}
    setUploading(true);
    setError(null);
    try {
      for(const file of files){
        const url = await uploadRestaurantFoodImage(file);
        setPhotos(prev=>Array.from(new Set([...prev,url])));
      }
    } catch {
      setError(t("restaurant.dishUploadError"));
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
    if (!menuCategorySlug && (!target || target.category)) {
      setError(
        t("restaurant.categoryRequired", {
          defaultValue: "Select an official menu category before creating a dish.",
        }),
      );
      return;
    }
    if (!authorized || saveLock.current || saving || uploading) return;
    if (name.trim().length<2 || (prep && (!Number.isInteger(Number(prep)) || +prep<1 || +prep>1440))) {setError(t("restaurant.dishInvalid"));return}
    if (!photos.length && publish) {
      setError(t("restaurant.photoRequired", { defaultValue: "Add at least one food photo before creating an available dish." }));
      return;
    }
    const parsedPrice = Number(price);
    if (price.trim() === "" || !Number.isFinite(parsedPrice) || parsedPrice < 0) {
      setError(t("restaurant.invalidPrice", { defaultValue: "Enter a valid non-negative price." }));
      return;
    }
    saveLock.current=true;
    setSaving(true);
    setError(null);
    try {
      const payload = {
        name: name.trim(),
        price: parsedPrice,
        currency,
        description: description.trim(),
        photos, ingredients, ...(prep ? {prepMinutes:Number(prep)} : {}),
        allergens: allergens.trim(),
        defaultAvailable: publish,
        ...(legacyCategory || !menuCategorySlug ? {} : {category:menuCategorySlug,categorySlug:menuCategorySlug,categoryAttributes,requireCategoryForm:true}),
      };
      const dish = target
        ? await updateDishModel(restaurantId, target.id, payload)
        : await createDishModel(restaurantId, payload);
      setDishes(prev => target ? prev.map(d => d.id === dish.id ? dish : d) : [dish, ...prev]);
      clearDraft();
      setTarget(null);
      setCurrency(defaultCurrencyForCountry(publicationCountry));
      setName("");
      setPrice("");
      setDescription("");
      setAllergens("");
      setMenuCategorySlug("");
      setCategoryAttributes({});
      setPhotos([]);setIngredients("");setPrep("");setPublish(true);
      setAiNotes([]);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not create dish");
    } finally {
      saveLock.current=false;
      setSaving(false);
    }
  }

  async function runOption(action: () => Promise<void>) {
    if (changing) return;
    setChanging(true);
    setError(null);
    try { await action(); }
    catch (e) { setError(e instanceof Error ? e.message : "Update failed"); }
    finally { setChanging(false); }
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
    const delta = Number(optionDelta.trim().replace(",", "."));
    if (!Number.isFinite(delta) || delta < 0) { setError(t("restaurant.priceError")); return; }
    await createDishOption(restaurantId, activeGroupId, {
      name: optionName.trim(),
      priceDelta: delta,
      allergens: "",
    });
    setOptionName("");
    setOptionDelta("0");
    const currentGroup = activeGroupId;
    await loadOptions(editingDishId);
    setActiveGroupId(currentGroup);
  }

  return (
    <RestaurantPageGate requireAuth>
      <RestaurantShell title={t("restaurant.dishModels")} subtitle={t("restaurant.dishModelsSubtitle")}>
        {!restaurantId ? (
          <p className="text-sm text-destructive">{t("restaurant.notFound")}</p>
        ) : !loading && !authorized ? (
          <button className="min-h-11 rounded-xl border px-4" onClick={() => retry(n => n + 1)}>{t("restaurant.dishRetry")}</button>
        ) : (
          <div className="grid items-start gap-5 lg:grid-cols-2">
            <fieldset disabled={!authorized||loading||saving} id="dish-editor" className="mb-4 scroll-mt-24 space-y-3 rounded-2xl border bg-white p-3 dark:bg-[hsl(152,16%,12%)]">
              <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
                <input value={name} onChange={(e) => setName(e.target.value)} placeholder={t("restaurant.dishName")} className="min-w-0 min-h-11 flex-1 rounded-xl border px-3 py-2 text-sm" />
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
                  {legacyCategory && <option value={menuCategorySlug}>{menuCategorySlug}</option>}
                  {RESTAURANT_MENU_CATEGORIES.map((c) => (
                    <option key={c.slug} value={c.slug}>
                      {i18n.language.startsWith("fr")?c.nameFr:i18n.language.startsWith("ht")?c.nameHt:i18n.language.startsWith("es")?c.nameEs:c.nameEn}
                    </option>
                  ))}
                </select>
              </label>
              {menuCategorySlug && !legacyCategory ? (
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
              <textarea value={ingredients} onChange={e=>setIngredients(e.target.value)} placeholder={t("restaurant.dishIngredients")} className="w-full rounded-xl border p-3"/>
              <label className="flex items-center gap-3">{t("restaurant.dishPrep")} (min)
                <input className="w-24 rounded-xl border p-3" type="number" min={1} max={1440} value={prep} onChange={e=>setPrep(e.target.value)}/>
              </label>
              <label className="flex min-h-11 items-center gap-3"><input type="checkbox" checked={publish} onChange={e=>setPublish(e.target.checked)}/>{t("restaurant.dishPublish")}</label>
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
                    type="file" disabled={uploading || saving || photos.length>=8}
                    multiple accept="image/*"
                    className="hidden"
                    onChange={(e) => {
                      void onPhoto(Array.from(e.target.files??[]));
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
                    type="file" disabled={uploading || saving || photos.length>=8}
                    accept="image/*"
                    capture="environment"
                    className="hidden"
                    onChange={(e) => {
                      void onPhoto(Array.from(e.target.files??[]));
                      e.currentTarget.value = "";
                    }}
                  />
                  {t("restaurant.takePhoto", { defaultValue: "Camera" })}
                </label>
                )}
                <div className="flex w-full flex-wrap gap-2">
                  {photos.map((url,i)=><div key={url} className="w-36 overflow-hidden rounded-xl border">
                    <img src={url} alt={String(i+1)} className="h-24 w-full object-cover"/>
                    <button type="button" disabled={!i||saving||uploading} aria-label={t("restaurant.dishPrimary")+" "+(i+1)} className="size-12 text-emerald-800" onClick={()=>setPhotos(movePhoto(photos,i,0))}>{i?"☆":"★"}</button>
                    <button type="button" disabled={!i||saving||uploading} aria-label={t("restaurant.dishEarlier")+" "+(i+1)} className="h-12 w-11 text-emerald-800 disabled:opacity-40" onClick={()=>setPhotos(movePhoto(photos,i,i-1))}>←</button>
                    <button type="button" disabled={saving||uploading} aria-label={t("restaurant.dishRemove")+" "+(i+1)} className="size-12 text-red-700" onClick={()=>setPhotos(photos.filter((_,j)=>j!==i))}>×</button>
                  </div>)}
                </div>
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
                {target && <button type="button" disabled={saving || uploading} onClick={() => startEdit(null)} className="min-h-11 rounded-full border px-4">{t("restaurant.cancelEdit")}</button>}
                <button type="button" disabled={saving || uploading} onClick={() => void onAdd()} className="rounded-full bg-[hsl(152,55%,28%)] px-4 py-2 text-sm font-bold text-white disabled:opacity-60">
                  {target ? t("restaurant.saveDish") : t("restaurant.createDish")}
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
            </fieldset>
            {loading ? (
              <p className="text-sm text-muted-foreground">{t("common.loading")}</p>
            ) : error && !dishes.length ? null : dishes.length === 0 ? (
              <RestaurantEmpty title={t("restaurant.dishModels")} body={t("restaurant.emptyBody")} />
            ) : (
              <ul className="space-y-2">
                <li className="text-sm text-slate-600">{t("restaurant.dailyHint")}</li>
                <li className="flex flex-wrap gap-2">
                  {[false,true].map(value => <button type="button" key={String(value)} aria-pressed={archived === value}
                    className="min-h-11 rounded-full border px-4 aria-pressed:bg-emerald-800 aria-pressed:text-white"
                    onClick={() => setArchived(value)}>{t(value ? "restaurant.archivesTab" : "restaurant.activeTab")} ({dishes.filter(d => !d.defaultAvailable === value).length})</button>)}
                </li>
                {dishes.filter(d => !d.defaultAvailable === archived).map((d) => (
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
                    </div>
                    <div className="mt-3 flex flex-wrap gap-2 text-sm font-semibold [&>button]:min-h-11 [&>button]:rounded-xl [&>button]:border [&>button]:px-3">
                      <button type="button" disabled={saving || uploading} className="bg-emerald-800 text-white" onClick={() => startEdit(d)}>{t("restaurant.editTemplate")}</button>
                      <button type="button" disabled={changing} onClick={() => void runOption(() => loadOptions(d.id))}>{t("restaurant.customize", {defaultValue:"Sizes & toppings"})}</button>
                      <button type="button" disabled={changing} onClick={() => void changeDish(d,true)}>{t("restaurant.copyDish")}</button>
                      <button type="button" disabled={changing || saving || target?.id===d.id} onClick={() => void changeDish(d)}>{t(archived ? "restaurant.dishPublish" : "restaurant.dishUnpublish")}</button>
                      <button type="button" className="text-red-800" disabled={changing || saving || uploading} onClick={async()=>{
                        if(!window.confirm(t("restaurant.dishConfirm")+" "+d.name+"?"))return;
                        setChanging(true);
                        try{await deleteDishModel(restaurantId,d.id);setDishes(prev=>prev.filter(x=>x.id!==d.id));if(target?.id===d.id)startEdit(null,true)}
                        catch{setError(t("restaurant.dishInvalid"))}finally{setChanging(false)}
                      }}>{t("restaurant.dishDelete")}</button>
                    </div>
                    {editingDishId === d.id && (
                      <div className="mt-3 space-y-3 border-t pt-3">
                        <div className="flex flex-wrap gap-2">
                          <input
                            value={groupName}
                            onChange={(e) => setGroupName(e.target.value)}
                            placeholder={t("restaurant.optionGroup", { defaultValue: "Group name (e.g. Size)" })}
                            className="min-w-0 min-h-11 flex-1 rounded-xl border px-3 py-2 text-sm"
                          />
                          <select value={groupKind} onChange={(e) => setGroupKind(e.target.value)} className="rounded-xl border px-2 py-2 text-sm">
                            <option value="size">{t("restaurant.kind_size")}</option>
                            <option value="variant">{t("restaurant.kind_variant")}</option>
                            <option value="topping">{t("restaurant.kind_topping")}</option>
                            <option value="extra">{t("restaurant.kind_extra")}</option>
                          </select>
                          <button type="button" disabled={changing} onClick={() => void runOption(onAddGroup)} className="rounded-full bg-[hsl(152,55%,28%)] px-3 py-1.5 text-xs font-bold text-white">
                            {t("restaurant.addGroup", { defaultValue: "Add group" })}
                          </button>
                        </div>
                        {groups.map((g) => (
                          <div key={g.id} className="rounded-lg border p-2">
                            <button type="button" onClick={() => { setOptionName(""); setOptionDelta("0"); setActiveGroupId(g.id); }} className="text-sm font-bold">
                              {g.name} · {g.kind}{g.required ? " *" : ""}
                            </button>
                            <ul className="mt-1 space-y-1 text-xs text-muted-foreground">
                              {g.options.map((o) => (
                                <li key={o.id}>
                                  {o.name}
                                  {o.priceDelta ? ` (+${formatMoney(o.priceDelta, d.currency)})` : ""}
                                  <button type="button" disabled={changing} className="ml-2 min-h-11 rounded-xl border px-3 font-semibold"
                                    onClick={() => void runOption(async () => {
                                      await setDishOptionSoldOut(restaurantId, g.id, o.id, !o.soldOut);
                                      setGroups(prev => prev.map(group => group.id !== g.id ? group : {...group,
                                        options:group.options.map(opt => opt.id === o.id ? {...opt,soldOut:!o.soldOut} : opt)}));
                                    })}>
                                    {t(o.soldOut ? "restaurant.restoreAvailability" : "restaurant.markSoldOut")}
                                  </button>
                                </li>
                              ))}
                            </ul>
                            {activeGroupId === g.id && (
                              <div className="mt-2 flex flex-wrap gap-2">
                                <input value={optionName} onChange={(e) => setOptionName(e.target.value)} placeholder={t("restaurant.optionNameLabel")} className="min-w-0 min-h-11 flex-1 rounded-xl border px-2 py-1.5 text-sm" />
                                <input value={optionDelta} onChange={(e) => setOptionDelta(e.target.value)} aria-label={t("restaurant.extraCost")} placeholder={d.currency} className="min-h-11 w-24 rounded-xl border px-2 py-1.5 text-sm" />
                                <button type="button" disabled={changing} onClick={() => void runOption(onAddOption)} className="rounded-full border px-3 py-1 text-xs font-bold">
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
          </div>
        )}
      </RestaurantShell>
    </RestaurantPageGate>
  );
}
