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
  fetchDishModels,
  fetchDishOptions,
  fetchRestaurant,
  formatMoney,
  setDishAvailability,
  updateDishModel,
  type DishModel,
  type DishOptionGroup,
} from "@/lib/restaurantApi";
import { restaurantTheme as T } from "@/lib/restaurantTheme";
import { CurrencyPriceField } from "@/components/CurrencySelector";
import { defaultCurrencyForCountry } from "@/lib/flexaCurrency";

export default function OwnerDishesScreen() {
  const { t } = useLanguage();
  const { token } = useAuth();
  const router = useRouter();
  const { rid } = useLocalSearchParams<{ rid?: string }>();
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
  const [editAttrs, setEditAttrs] = useState<Record<string, unknown>>({});
  const [editCategory, setEditCategory] = useState("");
  const [busyId, setBusyId] = useState<number | null>(null);
  const [expanded, setExpanded] = useState<number | null>(null);
  const [groups, setGroups] = useState<DishOptionGroup[]>([]);
  const [groupName, setGroupName] = useState("Size");
  const [optionName, setOptionName] = useState("");
  const [optionPrice, setOptionPrice] = useState("0");

  const load = useCallback(async () => {
    if (!restaurantId) return;
    setError(null);
    setPhotoError(false);
    setEditPhotoError(false);
    try {
      const [dishRows, restaurant] = await Promise.all([
        fetchDishModels(restaurantId, { token }),
        fetchRestaurant(restaurantId, { token }).catch(() => null),
      ]);
      setDishes(dishRows);
      if (restaurant?.country) {
        const local = defaultCurrencyForCountry(restaurant.country);
        setPublicationCountry(restaurant.country);
        setCurrency((prev) => (prev === "HTG" ? local : prev));
      }
    } catch (e: any) {
      setError(e?.message || t("restaurant_loadError"));
    }
  }, [restaurantId, token, t]);

  useFocusEffect(
    useCallback(() => {
      setLoading(true);
      void load().finally(() => setLoading(false));
    }, [load]),
  );

  async function create() {
    if (!token) return;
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
    setSaving(true);
    setError(null);
    setPhotoError(false);
    try {
      await createDishModel(
        restaurantId,
        {
          name: name.trim(),
          description: description.trim(),
          price: Number(price) || 0,
          currency,
          photos: validPhotos.slice(0, 8),
          allergens: allergens.trim(),
          category: menuCategory,
          categorySlug: menuCategory,
          categoryAttributes: attributes,
          requireCategoryForm: true,
          defaultAvailable: true,
        },
        { token },
      );
      setAttributes({});
      setName("");
      setDescription("");
      setPrice("");
      setPhotos([]);
      setAllergens("");
      await load();
      Alert.alert(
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
      setSaving(false);
    }
  }

  function startEdit(dish: DishModel) {
    setEditingId(dish.id);
    setEditPhotos((dish.photos || []).filter(isHttpsImageUrl));
    setEditPhotoError(false);
    setEditName(dish.name || "");
    setEditDescription(dish.description || "");
    setEditPrice(String(dish.price ?? ""));
    setEditCurrency(dish.currency || defaultCurrencyForCountry(publicationCountry));
    setEditAttrs((dish as any).categoryAttributes ?? {});
    setEditCategory(String((dish as any).category || (dish as any).foodCategory || ""));
    setError(null);
  }

  async function saveEdit() {
    if (!token || !editingId) return;
    const validPhotos = editPhotos.filter(isHttpsImageUrl);
    if (validPhotos.length < 1) {
      setEditPhotoError(true);
      setError(t("restaurant_foodImageRequired") || "A food image is required before publishing.");
      return;
    }
    setSaving(true);
    setBusyId(editingId);
    setError(null);
    try {
      const body: Record<string, unknown> = {
        photos: validPhotos.slice(0, 8),
        name: editName.trim() || undefined,
        description: editDescription.trim(),
        price: Number(editPrice) || 0,
        currency: editCurrency,
      };
      if (editCategory.trim()) Object.assign(body, { category: editCategory.trim(), categoryAttributes: editAttrs });
      await updateDishModel(restaurantId, editingId, body, { token });
      setEditingId(null);
      setEditPhotos([]);
      await load();
    } catch (e: any) {
      setError(e?.message || "Could not update dish");
    } finally {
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

  async function openOptions(dishId: number) {
    setExpanded(dishId);
    try {
      setGroups(await fetchDishOptions(restaurantId, dishId, { token }));
    } catch {
      setGroups([]);
    }
  }

  async function addGroup() {
    if (!expanded || !token) return;
    try {
      await createDishOptionGroup(
        restaurantId,
        expanded,
        { name: groupName.trim() || "Options", kind: "variant", required: true, minSelect: 1, maxSelect: 1 },
        { token },
      );
      await openOptions(expanded);
    } catch (e: any) {
      setError(e?.message || "Could not create group");
    }
  }

  async function addOption(groupId: number) {
    if (!token || !optionName.trim()) return;
    try {
      await createDishOption(
        restaurantId,
        groupId,
        { name: optionName.trim(), priceDelta: Number(optionPrice) || 0 },
        { token },
      );
      setOptionName("");
      setOptionPrice("0");
      if (expanded) await openOptions(expanded);
    } catch (e: any) {
      setError(e?.message || "Could not create option");
    }
  }

  return (
    <RestaurantShell title={t("restaurant_dishModels") || "Dish models"} subtitle={t("restaurant_dishModelsSubtitle") || ""} scroll={false}>
      <ScrollView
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
        <View style={styles.card} testID="restaurant-dishes-create-form">
          <Text style={styles.section}>{t("restaurant_addFood") || "Add food"}</Text>
          <Text style={styles.fieldLabel}>{t("restaurant_dishName") || "Name"}</Text>
          <DishCategoryFields slug={menuCategory} select={setMenuCategory} values={attributes} onChange={setAttributes} />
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
          <NativePhotoField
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
          <Pressable testID="auto-dishes-402ed278" style={[styles.btn, saving && { opacity: 0.6 }]} disabled={saving} onPress={() => void create()}>
            <Text style={styles.btnText}>{t("restaurant_saveDish") || "Save dish"}</Text>
          </Pressable>
        </View>

        {loading ? (
          <ActivityIndicator color={T.accent} />
        ) : (
          dishes.map((d) => (
            <View key={d.id} style={styles.card}>
              <Pressable testID="auto-dishes-3fb2aec7" onPress={() => void openOptions(d.id)}>
                <View style={styles.dishHead}>
                  {d.photos?.[0] ? (
                    <Image source={{ uri: d.photos[0] }} style={styles.dishThumb} />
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
              {editingId === d.id ? (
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
                  <DishCategoryFields slug={editCategory} select={setEditCategory} values={editAttrs} onChange={setEditAttrs} />
                  <NativePhotoField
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
                    <Pressable testID="auto-dishes-1dd962fb" style={[styles.btn, { flex: 1 }, saving && { opacity: 0.6 }]} disabled={saving} onPress={() => void saveEdit()}>
                      <Text style={styles.btnText}>{t("restaurant_saveDish") || "Save dish"}</Text>
                    </Pressable>
                    <Pressable testID="auto-dishes-dac0700f" style={styles.secondary} onPress={() => setEditingId(null)}>
                      <Text style={styles.secondaryText}>{t("nativePhoto_cancel") || "Cancel"}</Text>
                    </Pressable>
                  </View>
                </View>
              ) : (
                <OwnerManageBar
                  busy={busyId === d.id}
                  accent={T.accent}
                  actions={[
                    { key: "edit", onPress: () => startEdit(d) },
                    { key: "photos", onPress: () => startEdit(d) },
                    {
                      key: d.defaultAvailable ? "sold_out" : "available",
                      onPress: () => void toggleAvailability(d),
                    },
                    {
                      key: d.defaultAvailable ? "deactivate" : "activate",
                      onPress: () => void toggleAvailability(d),
                    },
                    { key: "delete", onPress: () => confirmDelete(d) },
                  ]}
                />
              )}
              {expanded === d.id ? (
                <View style={{ marginTop: 10 }}>
                  <Text style={styles.section}>{t("restaurant_variants") || "Variants / toppings"}</Text>
                  {groups.map((g) => (
                    <View key={g.id} style={styles.group}>
                      <Text style={styles.title}>
                        {g.name} {g.required ? "(required)" : ""}
                      </Text>
                      {g.options.map((o) => (
                        <Text key={o.id} style={styles.muted}>
                          · {o.name} (+{formatMoney(o.priceDelta)})
                        </Text>
                      ))}
                      <View style={styles.row}>
                        <TextInput
                          value={optionName}
                          onChangeText={setOptionName}
                          placeholder="Option name"
                          placeholderTextColor={T.muted}
                          style={[styles.input, { flex: 1, marginBottom: 0 }]}
                        />
                        <TextInput
                          value={optionPrice}
                          onChangeText={setOptionPrice}
                          placeholder="+$"
                          placeholderTextColor={T.muted}
                          style={[styles.input, { width: 70, marginBottom: 0 }]}
                          keyboardType="decimal-pad"
                        />
                        <Pressable testID="auto-dishes-9e57cd37" style={styles.mini} onPress={() => void addOption(g.id)}>
                          <Text style={styles.miniText}>Add</Text>
                        </Pressable>
                      </View>
                    </View>
                  ))}
                  <TextInput value={groupName} onChangeText={setGroupName} placeholder="New group name" placeholderTextColor={T.muted} style={styles.input} />
                  <Pressable testID="auto-dishes-5aed1948" style={styles.secondary} onPress={() => void addGroup()}>
                    <Text style={styles.secondaryText}>{t("restaurant_addOptionGroup") || "Add option group"}</Text>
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
    backgroundColor: T.accent,
    borderRadius: 10,
    paddingHorizontal: 10,
    paddingVertical: 10,
  },
  miniText: { color: T.white, fontWeight: "800", fontSize: 12 },
  err: { color: "#b91c1c", marginBottom: 12 },
});
