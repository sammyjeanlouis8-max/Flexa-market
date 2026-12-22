import { resolveMediaUrl } from "@/lib/mediaUrl";
import {accessRevoked,movePhoto} from "../../../../../lib/restaurant/menuSafety";
import AsyncStorage from "@react-native-async-storage/async-storage";
import {dishDraftKey,encodeDraft,decodeDraft,type DishDraft} from "../../../../../lib/restaurant/dishDraft";
import { DishCategoryFields } from "@/components/marketplace/DishCategoryFields";
import { useLocalSearchParams, useRouter } from "expo-router";
import React, { useCallback, useState } from "react";
import {
  ActivityIndicator,
  Alert,
  Image,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";
import { useFocusEffect } from "expo-router";
import { NativePhotoField } from "@/components/media/NativePhotoField";
import { OwnerManageBar } from "@/components/owner/OwnerManageBar";
import { RestaurantShell } from "@/components/restaurant/RestaurantShell";
import { useAuth } from "@/context/AuthContext";
import { useLanguage } from "@/context/LanguageContext";
import { isHttpsImageUrl } from "@/lib/nativePhotoPicker";
import {
  createDishModel,
  createDishOption,
  createDishOptionGroup,
  deleteDishModel,
  duplicateDishModel,
  fetchDishModels,
  fetchDishOptions,
  fetchRestaurant,
  formatMoney,
  setDishAvailability,
  setDishOptionSoldOut,
  updateDishModel,
  type DishModel,
  type DishOptionGroup,
} from "@/lib/restaurantApi";
import { restaurantTheme as T } from "@/lib/restaurantTheme";
import { CurrencyPriceField } from "@/components/CurrencySelector";
import { defaultCurrencyForCountry } from "@/lib/flexaCurrency";

export default function OwnerDishesScreen() {
  const {user}=useAuth();
  const {rid,edit}=useLocalSearchParams<{rid?:string;edit?:string}>();
  return user ? <DishEditor key={[user.id,rid,edit].join(":")} owner={user.id}/> : <ActivityIndicator/>;
}

function DishEditor({owner}:{owner:number}) {
  const { t } = useLanguage();
  const [ingredients,setIngredients]=useState("");
  const [prep,setPrep]=useState("");
  const [editIngredients,setEditIngredients]=useState("");
  const [editPrep,setEditPrep]=useState("");
  const [unfinished,setUnfinished]=useState(false);
  const [publish,setPublish]=useState(true);
  function extraFields(edit:boolean,urls:string[],change:(next:string[])=>void){
    return <>
      <TextInput style={styles.input} multiline value={edit?editIngredients:ingredients} placeholder={t("restaurant_dishIngredients")} onChangeText={edit?setEditIngredients:setIngredients}/>
      <TextInput style={styles.input} keyboardType="number-pad" value={edit?editPrep:prep} placeholder={t("restaurant_dishPrep")+" (min)"} onChangeText={edit?setEditPrep:setPrep}/>
      {!edit && <Pressable accessibilityRole="checkbox" accessibilityState={{checked:publish}} style={styles.secondary} onPress={()=>setPublish(!publish)}><Text>{publish?"☑":"☐"} {t("restaurant_dishPublish")}</Text></Pressable>}
      {urls.length>1 && <View style={{flexDirection:"row",flexWrap:"wrap",alignItems:"center"}}><Text>{t("restaurant_dishPrimary")}</Text>{urls.map((url,i)=>
        <View key={url} style={{flexDirection:"row", alignItems:"center", margin:3, borderWidth:1, borderRadius:12,borderColor:"#BDD8CA"}}>
          <Pressable accessibilityRole="button" accessibilityLabel={t("restaurant_dishPrimary")+" "+(i+1)}
            disabled={unfinished||saving||!i} onPress={()=>change(movePhoto(urls,i,0))}
            style={{minWidth:46,padding:14}}><Text>{i?i+1:"★ 1"}</Text></Pressable>
          {i>0 && <Pressable accessibilityRole="button" accessibilityLabel={t("restaurant_dishEarlier")+" "+(i+1)}
            disabled={unfinished||saving} onPress={()=>change(movePhoto(urls,i,i-1))}
            style={{minWidth:46,padding:14}}><Text>←</Text></Pressable>}
        </View>)}</View>}
    </>
  }
  const { token } = useAuth();
  const router = useRouter();
  const { rid, edit } = useLocalSearchParams<{ rid?: string; edit?: string }>();
  const opened = React.useRef<string | undefined>(undefined);
  const restaurantId = Number(rid) || 0;
  const [dishes, setDishes] = useState<DishModel[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [menuCategory, setMenuCategory] = useState("food");
  const [attributes, setAttributes] = useState<Record<string, unknown>>({});
  const [name, setName] = useState("");
  const [description, setDescription] = useState("");
  const [price, setPrice] = useState("");
  const [publicationCountry, setPublicationCountry] = useState<string>("Haiti");
  const [currency, setCurrency] = useState("HTG");
  const [photos, setPhotos] = useState<string[]>([]);
  const [photoError, setPhotoError] = useState(false);
  const [allergens, setAllergens] = useState("");
  const [saving, setSaving] = useState(false);
  const [editingId, setEditingId] = useState<number | null>(null);
  const [editPhotos, setEditPhotos] = useState<string[]>([]);
  const [editPhotoError, setEditPhotoError] = useState(false);
  const [editName, setEditName] = useState("");
  const [editDescription, setEditDescription] = useState("");
  const [editPrice, setEditPrice] = useState("");
  const [editCurrency, setEditCurrency] = useState("HTG");
  const [editAllergens, setEditAllergens] = useState("");
  const [editAttrs, setEditAttrs] = useState<Record<string, unknown>>({});
  const [editCategory, setEditCategory] = useState("");
  const [busyId, setBusyId] = useState<number | null>(null);
  const [expanded, setExpanded] = useState<number | null>(null);
  const [groups, setGroups] = useState<DishOptionGroup[]>([]);
  const [groupName, setGroupName] = useState("");
  const [groupKind, setGroupKind] = useState("topping");
  const [activeGroup, setActiveGroup] = useState<number | null>(null);
  const [archives, setArchives] = useState(false);
  const optionRequest = React.useRef(0);
  const [optionBusy, setOptionBusy] = useState(false);
  function selectGroup(id: number | null) {
    setActiveGroup(id);
    setOptionName("");
    setOptionPrice("0");
  }
  const [optionName, setOptionName] = useState("");
  const [optionPrice, setOptionPrice] = useState("0");

  const saveLock=React.useRef(false);
  const loaded=React.useRef(false);
  const [authorized,setAuthorized]=useState(false);
  const source=dishes.find(d=>d.id===editingId);
  const key=dishDraftKey(owner,restaurantId,source);
  const [hydrated,setHydrated]=useState("");
  const hasSource = source !== undefined;
  const revision=source?.updatedAt;
  const scope=key+":"+(revision??"");
  React.useEffect(()=>{
    if(!authorized || (editingId && !hasSource))return;
    let active=true;
    setHydrated("");
    void AsyncStorage.getItem(key).then(raw=>{
      if(!active)return;
      const data=decodeDraft(raw,revision);
      if(!data)return;
      if(editingId){
        setEditName(data.name);setEditDescription(data.description);setEditIngredients(data.ingredients);
        setEditAllergens(data.allergens);setEditPrice(data.price);setEditCurrency(data.currency);
        setEditPrep(data.prep);setEditPhotos(data.photos);setEditCategory(data.category);setEditAttrs(data.attributes);
      }else{
        setName(data.name);setDescription(data.description);setIngredients(data.ingredients);
        setAllergens(data.allergens);setPrice(data.price);setCurrency(data.currency);
        setPrep(data.prep);setPhotos(data.photos);setMenuCategory(data.category);setAttributes(data.attributes);setPublish(data.publish);
      }
    }).catch(()=>{}).finally(()=>{if(active)setHydrated(scope)});
    return ()=>{active=false};
  },[key,scope,authorized,editingId,revision,hasSource]);

  React.useEffect(()=>{
    if(!authorized || hydrated!==scope || saving || saveLock.current || (editingId && !source))return;
    const data:DishDraft=editingId?{
      name:editName,description:editDescription,ingredients:editIngredients,allergens:editAllergens,price:editPrice,currency:editCurrency,
      prep:editPrep,photos:editPhotos,category:editCategory,attributes:editAttrs,publish:source?.defaultAvailable??false
    }:{name,description,ingredients,allergens,price,currency,prep,photos,category:menuCategory,attributes,publish};
    const empty=!editingId&&!name&&!description&&!price&&!photos.length&&!ingredients&&!prep&&!allergens&&!Object.keys(attributes).length&&publish&&menuCategory==="food";
    void (empty?AsyncStorage.removeItem(key):AsyncStorage.setItem(key,encodeDraft(data,revision))).catch(()=>{});
  },[authorized,hydrated,scope,key,revision,saving,editingId,source,editName,editDescription,editIngredients,editAllergens,editPrice,editCurrency,editPrep,editPhotos,editCategory,editAttrs,name,description,ingredients,allergens,price,currency,prep,photos,menuCategory,attributes,publish]);

  const startEdit = useCallback((dish: DishModel, country: string) => {
    setEditingId(dish.id);setEditIngredients(dish.ingredients??"");setEditPrep(dish.prepMinutes?String(dish.prepMinutes):"");
    setEditPhotos((dish.photos || []).filter(isHttpsImageUrl));
    setEditPhotoError(false);
    setEditName(dish.name || "");
    setEditDescription(dish.description || "");
    setEditAllergens(dish.allergens || "");
    setEditPrice(String(dish.price ?? ""));
    setEditCurrency(dish.currency || defaultCurrencyForCountry(country));
    setEditAttrs((dish as any).categoryAttributes ?? {});
    setEditCategory(String((dish as any).category || (dish as any).foodCategory || ""));
    setError(null);
  }, []);

  const latest = React.useRef(0);
  const load = useCallback(async () => {
    const request = ++latest.current;
    if (!restaurantId || !token) {
      setAuthorized(false);
      setError(t("restaurant_loadError"));
      return;
    }
    setError(null);
    setPhotoError(false);
    setEditPhotoError(false);
    try {
      const [dishRows, restaurant] = await Promise.all([
        fetchDishModels(restaurantId, { token }),
        fetchRestaurant(restaurantId, { token }),
      ]);
      if (latest.current !== request) return;
      if (!restaurant?.country || Number(restaurant.id) !== restaurantId) throw new Error("Invalid restaurant");
      setDishes(dishRows);setAuthorized(true);
      if (edit && edit !== opened.current) {
        const target = dishRows.find(row => row.id === Number(edit));
        opened.current = edit;
        if (target) { setArchives(!target.defaultAvailable); startEdit(target, restaurant.country); }
        else setError(t("restaurant_dishMissing"));
      }
      if (restaurant?.country) {
        const local = defaultCurrencyForCountry(restaurant.country);
        setPublicationCountry(restaurant.country);
        if(!loaded.current)setCurrency(local);
        loaded.current=true;
      }
    } catch (e) {
      if (latest.current !== request) return;
      if (accessRevoked(e)) {
        setAuthorized(false);
        setHydrated("");
        setDishes([]);
        setEditingId(null);
        setExpanded(null);
        opened.current = undefined;
      }
      setError(t("restaurant_dishRetry"));
    }
  }, [restaurantId, token, t, edit, startEdit]);

  useFocusEffect(
    useCallback(() => {
      void load().finally(() => setLoading(false));
    }, [load]),
  );

  async function create() {
    if (!token || saveLock.current || hydrated!==scope) return;
    if (saving || unfinished || name.trim().length<2 || (prep && (!Number.isInteger(+prep)||+prep<1||+prep>1440))) {setError(t("restaurant_dishInvalid"));return}
    const amount = Number(price.trim().replace(",","."));
    if(!price.trim() || !Number.isFinite(amount) || amount<0){setError(t("restaurant_priceError"));return}
    const validPhotos = photos.filter(isHttpsImageUrl);
    if (validPhotos.length < 1) {
      setPhotoError(true);
      setError(t("restaurant_foodImageRequired") || "A food image is required before publishing.");
      return;
    }
    if (!name.trim()) {
      setError(t("restaurant_dishNameRequired") || "Dish name is required.");
      return;
    }
    saveLock.current=true;
    setSaving(true);
    setError(null);
    setPhotoError(false);
    try {
      await createDishModel(
        restaurantId,
        {
          name: name.trim(),
          description: description.trim(),
          price: amount,
          currency,
          photos: validPhotos.slice(0, 8),
          allergens: allergens.trim(),
          category: menuCategory,
          categorySlug: menuCategory,
          categoryAttributes: attributes,
          requireCategoryForm: true,
          defaultAvailable: publish, ingredients, ...(prep?{prepMinutes:+prep}:{}),
        },
        { token },
      );
      await AsyncStorage.removeItem(key).catch(()=>{});
      setMenuCategory("food");
      setAttributes({});setPrep("");setIngredients("");setPublish(true);
      setName("");
      setDescription("");
      setPrice("");
      setPhotos([]);
      setAllergens("");
      await load();
      if (publish) Alert.alert(
        t("restaurant_dishSaved") || "Dish saved",
        t("restaurant_publishToDailyMenuPrompt")
          || "Publish it on today's menu so customers see it on your restaurant page.",
        [
          { text: t("common_later") || "Later", style: "cancel" },
          {
            text: t("restaurant_addToDailyMenu") || "Add to today's menu",
            onPress: () =>
              router.push(`/restaurant/owner/menu?rid=${restaurantId}` as any),
          },
        ],
      );
    } catch (e: any) {
      setError(e?.message || "Could not create dish");
    } finally {
      saveLock.current=false;
      setSaving(false);
    }
  }

  async function saveEdit() {
    if (!token || !editingId || saveLock.current || hydrated!==scope) return;
    if(saving||unfinished||editName.trim().length<2||(editPrep && (!Number.isInteger(+editPrep)||+editPrep<1||+editPrep>1440))) {setError(t("restaurant_dishInvalid"));return}
    const validPhotos = editPhotos.filter(isHttpsImageUrl);
    if (validPhotos.length < 1) {
      setEditPhotoError(true);
      setError(t("restaurant_foodImageRequired") || "A food image is required before publishing.");
      return;
    }
    saveLock.current=true;
    setSaving(true);
    setBusyId(editingId);
    setError(null);
    try {
      const amount = Number(editPrice.trim().replace(",", "."));
      if (!editPrice.trim() || !Number.isFinite(amount) || amount < 0) { setError(t("restaurant_priceError")); return; }
      const body: Record<string, unknown> = {
        photos: validPhotos.slice(0, 8),
        name: editName.trim() || undefined,
        description: editDescription.trim(), ingredients:editIngredients,...(editPrep?{prepMinutes:+editPrep}:{}),
        allergens: editAllergens.trim(),
        price: amount,
        currency: editCurrency,
      };
      if (editCategory.trim()) Object.assign(body, { category: editCategory.trim(), categoryAttributes: editAttrs });
      await updateDishModel(restaurantId, editingId, body, { token });
      await AsyncStorage.removeItem(key).catch(()=>{});
      setEditingId(null);
      setEditPhotos([]);
      await load();
    } catch (e: any) {
      setError(e?.message || "Could not update dish");
    } finally {
      saveLock.current=false;
      setSaving(false);
      setBusyId(null);
    }
  }

  async function toggleAvailability(dish: DishModel) {
    if (!token) return;
    setBusyId(dish.id);
    try {
      await setDishAvailability(restaurantId, dish.id, !dish.defaultAvailable, { token });
      await load();
    } catch (e: any) {
      setError(e?.message || "Could not update availability");
    } finally {
      setBusyId(null);
    }
  }

  function confirmDelete(dish: DishModel) {
    Alert.alert(
      t("restaurant_deleteDish") || "Delete dish?",
      dish.name,
      [
        { text: "Cancel", style: "cancel" },
        {
          text: "Delete",
          style: "destructive",
          onPress: () => {
            void (async () => {
              if (!token) return;
              setBusyId(dish.id);
              try {
                await deleteDishModel(restaurantId, dish.id, { token });
                await load();
              } catch (e: any) {
                setError(e?.message || "Could not delete dish");
              } finally {
                setBusyId(null);
              }
            })();
          },
        },
      ],
    );
  }

  async function copyDish(dish: DishModel) {
    if (!token || busyId) return;
    setBusyId(dish.id);
    try {
      await duplicateDishModel(restaurantId, dish.id, {token});
      await load();
    } catch (e: any) { setError(e.message); }
    finally { setBusyId(null); }
  }

  async function openOptions(dishId: number, focus?: number) {
    const request = ++optionRequest.current;
    setExpanded(dishId);
    setError(null);
    setGroups([]);
    selectGroup(null);
    try {
      const result = await fetchDishOptions(restaurantId, dishId, { token });
      if (request !== optionRequest.current) return;
      setGroups(result);
      selectGroup(focus ?? result[0]?.id ?? null);
    } catch {
      if (request === optionRequest.current) {
        setExpanded(null);
        Alert.alert(t("restaurant_optionsFailed"));
      }
    }
  }

  async function addGroup() {
    if (!expanded || !token || optionBusy || !groupName.trim()) return;
    setOptionBusy(true);
    try {
      const required = groupKind === "size";
      const group = await createDishOptionGroup(restaurantId, expanded, {
        name: groupName.trim(), kind: groupKind, required,
        minSelect: required ? 1 : 0, maxSelect: groupKind === "topping" ? 5 : 1,
      }, { token });
      setGroupName("");
      await openOptions(expanded, group.id);
    } catch (e: any) { Alert.alert(e.message); }
    finally { setOptionBusy(false); }
  }

  async function toggleExtra(groupId: number, optionId: number, soldOut: boolean) {
    if (!token || !expanded || optionBusy) return;
    setOptionBusy(true);
    try {
      await setDishOptionSoldOut(restaurantId, groupId, optionId, soldOut, { token });
      setGroups(prev => prev.map(g => g.id !== groupId ? g : {...g, options: g.options.map(o =>
        o.id === optionId ? {...o, soldOut} : o)}));
    } catch (e: any) { Alert.alert(e.message); }
    finally { setOptionBusy(false); }
  }

  async function addOption(groupId: number) {
    if (!token || !expanded || optionBusy || !optionName.trim()) return;
    const priceDelta = Number(optionPrice.trim().replace(",", "."));
    if (!Number.isFinite(priceDelta) || priceDelta < 0) {
      Alert.alert(t("restaurant_priceError")); return;
    }
    setOptionBusy(true);
    try {
      await createDishOption(restaurantId, groupId, { name: optionName.trim(), priceDelta }, { token });
      await openOptions(expanded, groupId);
    } catch (e: any) { Alert.alert(e.message); }
    finally { setOptionBusy(false); }
  }

  if (!authorized) {
    return (
      <RestaurantShell title={t("restaurant_dishModels")}>
        {loading ? <ActivityIndicator color={T.accent} /> : (
          <Pressable accessibilityRole="button" style={styles.secondary} onPress={() => {
            setLoading(true);
            void load().finally(() => setLoading(false));
          }}>
            <Text style={styles.secondaryText}>{t("restaurant_dishRetry")}</Text>
          </Pressable>
        )}
      </RestaurantShell>
    );
  }

  return (
    <RestaurantShell title={t("restaurant_dishModels") || "Dish models"} subtitle={t("restaurant_dishModelsSubtitle") || ""} scroll={false}>
      <ScrollView keyboardShouldPersistTaps="handled" automaticallyAdjustKeyboardInsets
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={() => {
              setRefreshing(true);
              void load().finally(() => setRefreshing(false));
            }}
            tintColor={T.accent}
          />
        }
      >
        {!editingId && hydrated===scope && <View style={styles.card} testID="restaurant-dishes-create-form">
          <Text style={styles.section}>{t("restaurant_addFood") || "Add food"}</Text>
          <DishCategoryFields slug={menuCategory} select={setMenuCategory} values={attributes} onChange={setAttributes} />
          <Text style={styles.fieldLabel}>{t("restaurant_dishName") || "Name"}</Text>
          <TextInput
            value={name}
            onChangeText={setName}
            placeholder={t("restaurant_dishNamePlaceholder") || "e.g. Griot with rice"}
            placeholderTextColor={T.muted}
            style={styles.input}
            testID="restaurant-dish-name"
          />
          <Text style={styles.fieldLabel}>{t("restaurant_description") || "Description"}</Text>
          <TextInput
            value={description}
            onChangeText={setDescription}
            placeholder={t("restaurant_descriptionPlaceholder") || "Short description of the dish"}
            placeholderTextColor={T.muted}
            style={[styles.input, { minHeight: 72, textAlignVertical: "top" }]}
            multiline
            testID="restaurant-dish-description"
          />
          <Text style={styles.fieldLabel}>{t("restaurant_price") || "Price"}</Text>
          <CurrencyPriceField
            country={publicationCountry}
            currency={currency}
            onCurrencyChange={setCurrency}
            amount={price}
            onAmountChange={setPrice}
            placeholder={t("restaurant_price") || "Price"}
            testID="restaurant-dish-price"
            style={{ marginBottom: 8 }}
          />
          {extraFields(false,photos,setPhotos)}
          <NativePhotoField onUnfinishedChange={setUnfinished}
            token={token}
            value={photos}
            onChange={(urls) => {
              setPhotos(urls);
              if (urls.length) setPhotoError(false);
            }}
            max={5}
            multiple
            required
            showError={photoError}
            label={t("restaurant_foodPhotos") || "Food photos"}
            helpText={t("restaurant_foodPhotosHelp") || "Gallery or camera. At least one photo required."}
            testID="restaurant-dish-photos"
          />
          <Text style={styles.fieldLabel}>{t("restaurant_allergens") || "Allergens"}</Text>
          <TextInput
            value={allergens}
            onChangeText={setAllergens}
            placeholder={t("restaurant_allergensPlaceholder") || "e.g. peanuts, gluten (optional)"}
            placeholderTextColor={T.muted}
            style={styles.input}
            testID="restaurant-dish-allergens"
          />
          <Pressable testID="auto-dishes-402ed278" style={[styles.btn, saving && { opacity: 0.6 }]} disabled={saving || unfinished} onPress={() => void create()}>
            <Text style={styles.btnText}>{t("restaurant_saveDish") || "Save dish"}</Text>
          </Pressable>
        </View>}

        <Pressable accessibilityRole="link" style={styles.secondary} onPress={() => router.push(`/restaurant/owner/menu?rid=${restaurantId}` as any)}>
          <Text style={styles.secondaryText}>{t("restaurant_dailyHint")}</Text>
        </Pressable>
        <View style={[styles.row, {flexWrap:"wrap", marginBottom:12}]}>
          {[false,true].map(value => (
            <Pressable key={String(value)} accessibilityRole="tab" accessibilityState={{selected: value === archives}}
              style={[styles.mini, {backgroundColor: value === archives ? T.accent : T.mintSoft}]}
              onPress={() => { setArchives(value); setEditingId(null); setExpanded(null); }}>
              <Text style={[styles.miniText, {color: value === archives ? T.white : T.ink}]}>
                {t(value ? "restaurant_archivesTab" : "restaurant_activeTab")} ({dishes.filter(d => !d.defaultAvailable === value).length})
              </Text>
            </Pressable>
          ))}
        </View>
        {loading ? (
          <ActivityIndicator color={T.accent} />
        ) : (
          dishes.filter(d => editingId ? d.id === editingId : !d.defaultAvailable === archives).map((d) => (
            <View key={d.id} style={styles.card}>
              <Pressable testID="auto-dishes-3fb2aec7" disabled={optionBusy} onPress={() => void openOptions(d.id)}>
                <View style={styles.dishHead}>
                  {d.photos?.[0] ? (
                    <Image source={{ uri: resolveMediaUrl(d.photos[0]) }} style={styles.dishThumb} />
                  ) : (
                    <View style={[styles.dishThumb, styles.dishThumbEmpty]} />
                  )}
                  <View style={{ flex: 1 }}>
                    <Text style={styles.title}>{d.name}</Text>
                    <Text style={styles.muted}>
                      {formatMoney(d.price, d.currency)}
                      {!d.photos?.length
                        ? ` · ${t("restaurant_missingImage") || "missing image"}`
                        : ` · ${d.photos.length} photo(s)`}
                    </Text>
                  </View>
                </View>
              </Pressable>
              <View style={[styles.row, { flexWrap: "wrap" }]}>
                <Pressable style={styles.mini} disabled={optionBusy} onPress={() => {
                  if (expanded === d.id) { ++optionRequest.current; setExpanded(null); }
                  else { setGroupName(""); void openOptions(d.id); }
                }}><Text style={styles.miniText}>{t("restaurant_extrasLabel")} {expanded === d.id ? "−" : "+"}</Text></Pressable>
                <Pressable style={styles.mini} disabled={!!busyId} onPress={() => void copyDish(d)}>
                  <Text style={styles.miniText}>{t("restaurant_copyDish")}</Text>
                </Pressable>
              </View>
              {editingId === d.id && hydrated!==scope ? <ActivityIndicator/> : editingId === d.id ? (
                <View style={{ marginTop: 10, gap: 8 }}>
                  <TextInput
                    value={editName}
                    onChangeText={setEditName}
                    placeholder="Name"
                    placeholderTextColor={T.muted}
                    style={styles.input}
                  />
                  <TextInput
                    value={editDescription}
                    onChangeText={setEditDescription}
                    placeholder="Description"
                    placeholderTextColor={T.muted}
                    style={styles.input}
                    multiline
                  />
                  <CurrencyPriceField
                    country={publicationCountry}
                    currency={editCurrency}
                    onCurrencyChange={setEditCurrency}
                    amount={editPrice}
                    onAmountChange={setEditPrice}
                    placeholder={t("restaurant_price") || "Price"}
                    testID="restaurant-dish-edit-price"
                  />
                  <TextInput value={editAllergens} onChangeText={setEditAllergens}
                    placeholder={t("restaurant_allergensPlaceholder")} style={styles.input} />
                  <DishCategoryFields slug={editCategory} select={setEditCategory} values={editAttrs} onChange={setEditAttrs} />
                  {extraFields(true,editPhotos,setEditPhotos)}
                  <NativePhotoField onUnfinishedChange={setUnfinished}
                    token={token}
                    value={editPhotos}
                    onChange={(urls) => {
                      setEditPhotos(urls);
                      if (urls.length) setEditPhotoError(false);
                    }}
                    max={5}
                    multiple
                    required
                    showError={editPhotoError}
                    label={t("restaurant_editFoodPhotos") || "Edit food photos"}
                    testID={`restaurant-dish-edit-${d.id}`}
                  />
                  <View style={styles.row}>
                    <Pressable testID="auto-dishes-1dd962fb" style={[styles.btn, { flex: 1 }, saving && { opacity: 0.6 }]} disabled={saving || unfinished} onPress={() => void saveEdit()}>
                      <Text style={styles.btnText}>{t("restaurant_saveDish") || "Save dish"}</Text>
                    </Pressable>
                    <Pressable testID="auto-dishes-dac0700f" style={styles.secondary} onPress={() => {void AsyncStorage.removeItem(key).catch(()=>{});setEditingId(null)}}>
                      <Text style={styles.secondaryText}>{t("nativePhoto_cancel") || "Cancel"}</Text>
                    </Pressable>
                  </View>
                </View>
              ) : (
                <OwnerManageBar
                  busy={busyId === d.id}
                  accent={T.accent}
                  actions={[
                    { key: "edit", onPress: () => startEdit(d, publicationCountry) },
                    {
                      key: d.defaultAvailable ? "unpublish" : "publish",
                      label: t(d.defaultAvailable ? "restaurant_dishUnpublish" : "restaurant_dishPublish"),
                      onPress: () => void toggleAvailability(d),
                    },
                    { key: "delete", onPress: () => confirmDelete(d) },
                  ]}
                />
              )}
              {expanded === d.id ? (
                <View style={{ marginTop: 10 }}>
                  <Text style={styles.section}>{t("restaurant_extrasLabel")}</Text>
                  {groups.map((g) => (
                    <View key={g.id} style={styles.group}>
                      <Text style={styles.title}>
                        {g.name} {g.required ? "*" : ""} · {g.minSelect}–{g.maxSelect}
                      </Text>
                      {g.options.map((o) => (
                        <View key={o.id} style={[styles.row, {flexWrap:"wrap"}]}>
                          <Text style={{flexGrow:1, flexShrink:1, color:o.soldOut ? "#991b1b" : T.ink}}>
                            {o.name} (+{formatMoney(o.priceDelta, d.currency)})
                          </Text>
                          <Pressable accessibilityRole="button" disabled={optionBusy} style={[styles.secondary,{paddingHorizontal:10}]}
                            onPress={() => void toggleExtra(g.id, o.id, !o.soldOut)}>
                            <Text style={styles.secondaryText}>{t(o.soldOut ? "restaurant_restoreAvailability" : "restaurant_markSoldOut")}</Text>
                          </Pressable>
                        </View>
                      ))}
                      {activeGroup !== g.id ? (
                        <Pressable style={styles.secondary} onPress={() => selectGroup(g.id)}>
                          <Text style={styles.secondaryText}>{t("restaurant_newOption")}</Text>
                        </Pressable>
                      ) : <View style={{gap: 6, marginTop: 8}}>
                        <TextInput
                          value={optionName}
                          onChangeText={setOptionName}
                          placeholder={t("restaurant_optionNameLabel")}
                          placeholderTextColor={T.muted}
                          style={styles.input}
                        />
                        <TextInput
                          value={optionPrice}
                          onChangeText={setOptionPrice}
                          accessibilityLabel={t("restaurant_extraCost")} placeholder={d.currency}
                          placeholderTextColor={T.muted}
                          style={styles.input}
                          keyboardType="decimal-pad"
                        />
                        <Pressable disabled={optionBusy || !optionName.trim()} testID="auto-dishes-9e57cd37" style={styles.mini} onPress={() => void addOption(g.id)}>
                          <Text style={styles.miniText}>{t("restaurant_newOption")} · {d.currency}</Text>
                        </Pressable>
                      </View>}
                    </View>
                  ))}
                  <View style={[styles.row, {flexWrap:"wrap",marginBottom:8}]}>
                    {["size","variant","topping","extra"].map(kind => (
                      <Pressable key={kind} accessibilityRole="radio" accessibilityState={{checked:kind===groupKind}}
                        style={[styles.mini, {backgroundColor:kind===groupKind ? T.accent : T.mintSoft}]} onPress={() => setGroupKind(kind)}>
                        <Text style={[styles.miniText,{color:kind===groupKind ? T.white : T.ink}]}>{t("restaurant_kind_"+kind)}</Text>
                      </Pressable>
                    ))}
                  </View>
                  <TextInput value={groupName} onChangeText={setGroupName} placeholder={t("restaurant_groupLabel")} placeholderTextColor={T.muted} style={styles.input} />
                  <Pressable disabled={optionBusy || !groupName.trim()} testID="auto-dishes-5aed1948" style={styles.secondary} onPress={() => void addGroup()}>
                    <Text style={styles.secondaryText}>{t("restaurant_newGroup")}</Text>
                  </Pressable>
                </View>
              ) : null}
            </View>
          ))
        )}
        {error ? <Text style={styles.err}>{error}</Text> : null}
      </ScrollView>
    </RestaurantShell>
  );
}

const styles = StyleSheet.create({
  card: {
    backgroundColor: T.white,
    borderRadius: 14,
    padding: 14,
    marginBottom: 10,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: T.line,
  },
  section: { fontSize: 14, fontWeight: "800", color: T.ink, marginBottom: 8 },
  fieldLabel: { fontSize: 12, fontWeight: "700", color: T.ink, marginBottom: 4 },
  title: { fontWeight: "800", color: T.ink },
  muted: { marginTop: 4, fontSize: 12, color: T.muted },
  dishHead: { flexDirection: "row", gap: 10, alignItems: "center" },
  dishThumb: { width: 56, height: 56, borderRadius: 10, backgroundColor: T.mintSoft },
  dishThumbEmpty: { borderWidth: StyleSheet.hairlineWidth, borderColor: T.line },
  input: {
    backgroundColor: T.mintSoft,
    borderRadius: 12,
    padding: 12,
    color: T.ink,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: T.line,
    marginBottom: 8,
  },
  btn: {
    backgroundColor: T.accent,
    borderRadius: 14,
    paddingVertical: 12,
    alignItems: "center",
  },
  btnText: { color: T.white, fontWeight: "900" },
  secondary: {
    minHeight: 44, justifyContent: "center",
    borderRadius: 12,
    paddingVertical: 10,
    alignItems: "center",
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: T.line,
  },
  secondaryText: { fontWeight: "800", color: T.ink },
  group: { marginBottom: 10 },
  row: { flexDirection: "row", gap: 6, alignItems: "center", marginTop: 6 },
  mini: {
    minHeight: 44, justifyContent: "center",
    backgroundColor: T.accent,
    borderRadius: 10,
    paddingHorizontal: 10,
    paddingVertical: 10,
  },
  miniText: { color: T.white, fontWeight: "800", fontSize: 12 },
  err: { color: "#b91c1c", marginBottom: 12 },
});
