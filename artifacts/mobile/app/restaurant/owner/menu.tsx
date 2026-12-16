import { useLocalSearchParams } from "expo-router";
import React, { useCallback, useMemo, useState } from "react";
import {
  ActivityIndicator,
  Alert,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";
import { useFocusEffect } from "expo-router";
import { CurrencyPriceField } from "@/components/CurrencySelector";
import { NativePhotoField } from "@/components/media/NativePhotoField";
import { RestaurantShell } from "@/components/restaurant/RestaurantShell";
import { useAuth } from "@/context/AuthContext";
import { useLanguage } from "@/context/LanguageContext";
import { defaultCurrencyForCountry } from "@/lib/flexaCurrency";
import { isHttpsImageUrl } from "@/lib/nativePhotoPicker";
import {
  addDailyMenuItem,
  createDishModel,
  fetchDailyMenu,
  fetchDishModels,
  fetchRestaurant,
  formatMoney,
  patchDailyMenuItem,
  type DailyMenuItem,
  type DishModel,
} from "@/lib/restaurantApi";
import { restaurantTheme as T } from "@/lib/restaurantTheme";

function parsePrice(raw: string): number | null {
  const amount = Number(String(raw || "").trim().replace(",", "."));
  if (!Number.isFinite(amount) || amount < 0) return null;
  return amount;
}

export default function OwnerMenuScreen() {
  const { t } = useLanguage();
  const tx = (key: string, fallback: string) => {
    const value = t(key);
    return !value || value === key ? fallback : value;
  };
  const { token } = useAuth();
  const { rid } = useLocalSearchParams<{ rid?: string }>();
  const restaurantId = Number(rid) || 0;
  const [items, setItems] = useState<DailyMenuItem[]>([]);
  const [dishes, setDishes] = useState<DishModel[]>([]);
  const [menuDate, setMenuDate] = useState("");
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [availableFrom, setAvailableFrom] = useState("08:00");
  const [availableUntil, setAvailableUntil] = useState("20:00");
  const [savingId, setSavingId] = useState<number | null>(null);
  const [editingId, setEditingId] = useState<number | null>(null);
  const [editPrice, setEditPrice] = useState("");
  const [editFrom, setEditFrom] = useState("08:00");
  const [editUntil, setEditUntil] = useState("20:00");
  const [patchingId, setPatchingId] = useState<number | null>(null);

  // New dish form (name, price, photo…)
  const [formName, setFormName] = useState("");
  const [formDescription, setFormDescription] = useState("");
  const [formPrice, setFormPrice] = useState("");
  const [formCurrency, setFormCurrency] = useState("HTG");
  const [formPhotos, setFormPhotos] = useState<string[]>([]);
  const [formPhotoError, setFormPhotoError] = useState(false);
  const [formAllergens, setFormAllergens] = useState("");
  const [publicationCountry, setPublicationCountry] = useState("Haiti");
  const [creating, setCreating] = useState(false);

  const load = useCallback(async () => {
    if (!restaurantId) return;
    setError(null);
    try {
      const [menu, models, restaurant] = await Promise.all([
        fetchDailyMenu(restaurantId, undefined, { token }),
        fetchDishModels(restaurantId, { token }),
        fetchRestaurant(restaurantId, { token }).catch(() => null),
      ]);
      setItems(menu.items || []);
      setMenuDate(menu.menuDate || "");
      setDishes(models);
      if (restaurant?.country) {
        setPublicationCountry(restaurant.country);
        setFormCurrency((prev) =>
          prev === "HTG" ? defaultCurrencyForCountry(restaurant.country) : prev,
        );
      }
    } catch (e: any) {
      setError(e?.message || tx("restaurant_loadError", "Could not load menu."));
    }
  }, [restaurantId, token, t]);

  useFocusEffect(
    useCallback(() => {
      setLoading(true);
      void load().finally(() => setLoading(false));
    }, [load]),
  );

  const validFormPhotos = useMemo(
    () => formPhotos.filter(isHttpsImageUrl),
    [formPhotos],
  );
  const formPriceAmount = parsePrice(formPrice);
  const canPublishNew =
    formName.trim().length > 0 &&
    formPriceAmount != null &&
    validFormPhotos.length >= 1 &&
    /^\d{2}:\d{2}$/.test(availableFrom.trim()) &&
    /^\d{2}:\d{2}$/.test(availableUntil.trim());

  const dishesNotOnMenu = useMemo(() => {
    return dishes.filter((d) => {
      const onMenu = items.some(
        (it) =>
          Number((it as { dishModelId?: number | null }).dishModelId || 0) ===
            Number(d.id) ||
          String(it.name || "").trim().toLowerCase() ===
            String(d.name || "").trim().toLowerCase(),
      );
      return !onMenu;
    });
  }, [dishes, items]);

  async function publishDish(dish: DishModel) {
    if (!token) return;
    if (!dish.photos?.length) {
      setError(
        tx(
          "restaurant_foodImageRequired",
          "Food image required before publishing to daily menu.",
        ),
      );
      return;
    }
    const amount = parsePrice(String(dish.price));
    if (amount == null) {
      setError(tx("restaurant_priceRequired", "Enter a valid price."));
      return;
    }
    const from = availableFrom.trim() || "08:00";
    const until = availableUntil.trim() || "20:00";
    if (!/^\d{2}:\d{2}$/.test(from) || !/^\d{2}:\d{2}$/.test(until)) {
      setError(
        tx(
          "restaurant_availabilityWindowRequired",
          "Availability window required as HH:mm (e.g. 08:00 – 20:00).",
        ),
      );
      return;
    }
    setSavingId(dish.id);
    setError(null);
    try {
      await addDailyMenuItem(
        restaurantId,
        {
          dishModelId: dish.id,
          name: dish.name,
          description: dish.description,
          photos: dish.photos,
          price: amount,
          currency: dish.currency || formCurrency || "USD",
          allergens: dish.allergens,
          availableFrom: from,
          availableUntil: until,
        },
        { token },
      );
      await load();
    } catch (e: any) {
      setError(e?.message || "Could not add item");
    } finally {
      setSavingId(null);
    }
  }

  async function createAndPublish() {
    if (!token) return;
    if (!formName.trim()) {
      setError(tx("restaurant_dishNameRequired", "Dish name is required."));
      return;
    }
    if (validFormPhotos.length < 1) {
      setFormPhotoError(true);
      setError(
        tx(
          "restaurant_foodImageRequired",
          "A food image is required before publishing.",
        ),
      );
      return;
    }
    if (formPriceAmount == null) {
      setError(tx("restaurant_priceRequired", "Enter a valid price."));
      return;
    }
    const from = availableFrom.trim() || "08:00";
    const until = availableUntil.trim() || "20:00";
    if (!/^\d{2}:\d{2}$/.test(from) || !/^\d{2}:\d{2}$/.test(until)) {
      setError(
        tx(
          "restaurant_availabilityWindowRequired",
          "Availability window required as HH:mm (e.g. 08:00 – 20:00).",
        ),
      );
      return;
    }

    setCreating(true);
    setError(null);
    setFormPhotoError(false);
    try {
      const dish = await createDishModel(
        restaurantId,
        {
          name: formName.trim(),
          description: formDescription.trim(),
          price: formPriceAmount,
          currency: formCurrency,
          photos: validFormPhotos.slice(0, 8),
          allergens: formAllergens.trim(),
          defaultAvailable: true,
        },
        { token },
      );
      await addDailyMenuItem(
        restaurantId,
        {
          dishModelId: dish.id,
          name: dish.name,
          description: dish.description,
          photos: dish.photos,
          price: dish.price,
          currency: dish.currency || formCurrency,
          allergens: dish.allergens,
          availableFrom: from,
          availableUntil: until,
        },
        { token },
      );
      setFormName("");
      setFormDescription("");
      setFormPrice("");
      setFormPhotos([]);
      setFormAllergens("");
      await load();
    } catch (e: any) {
      setError(e?.message || tx("restaurant_createMenuFailed", "Could not create menu item."));
    } finally {
      setCreating(false);
    }
  }

  function startEdit(item: DailyMenuItem) {
    setEditingId(item.id);
    setEditPrice(String(item.price ?? ""));
    setEditFrom(item.availableFrom || availableFrom || "08:00");
    setEditUntil(item.availableUntil || availableUntil || "20:00");
    setError(null);
  }

  async function saveEdit(item: DailyMenuItem) {
    if (!token) return;
    const amount = parsePrice(editPrice);
    if (amount == null) {
      setError(tx("restaurant_priceRequired", "Enter a valid price."));
      return;
    }
    const from = editFrom.trim();
    const until = editUntil.trim();
    if (!/^\d{2}:\d{2}$/.test(from) || !/^\d{2}:\d{2}$/.test(until)) {
      setError(
        tx(
          "restaurant_availabilityWindowRequired",
          "Availability window required as HH:mm (e.g. 08:00 – 20:00).",
        ),
      );
      return;
    }
    setPatchingId(item.id);
    setError(null);
    try {
      const updated = await patchDailyMenuItem(
        restaurantId,
        item.id,
        { price: amount, availableFrom: from, availableUntil: until },
        { token },
      );
      setItems((prev) => prev.map((row) => (row.id === item.id ? { ...row, ...updated } : row)));
      setEditingId(null);
    } catch (e: any) {
      setError(e?.message || tx("restaurant_updateMenuFailed", "Could not update menu item."));
    } finally {
      setPatchingId(null);
    }
  }

  async function toggleSoldOut(item: DailyMenuItem) {
    if (!token) return;
    setPatchingId(item.id);
    setError(null);
    try {
      const updated = await patchDailyMenuItem(
        restaurantId,
        item.id,
        { soldOut: !item.soldOut },
        { token },
      );
      setItems((prev) => prev.map((row) => (row.id === item.id ? { ...row, ...updated } : row)));
    } catch (e: any) {
      setError(e?.message || tx("restaurant_updateMenuFailed", "Could not update menu item."));
    } finally {
      setPatchingId(null);
    }
  }

  function confirmRemove(item: DailyMenuItem) {
    Alert.alert(
      tx("restaurant_removeFromDailyMenu", "Remove from today's menu"),
      tx(
        "restaurant_removeFromDailyMenuConfirm",
        "This dish will no longer appear on today's menu.",
      ),
      [
        { text: tx("common_cancel", "Cancel"), style: "cancel" },
        {
          text: tx("common_delete", "Delete"),
          style: "destructive",
          onPress: () => void removeItem(item),
        },
      ],
    );
  }

  async function removeItem(item: DailyMenuItem) {
    if (!token) return;
    setPatchingId(item.id);
    setError(null);
    try {
      await patchDailyMenuItem(restaurantId, item.id, { delete: true }, { token });
      setItems((prev) => prev.filter((row) => row.id !== item.id));
      if (editingId === item.id) setEditingId(null);
    } catch (e: any) {
      setError(e?.message || tx("restaurant_removeMenuFailed", "Could not remove menu item."));
    } finally {
      setPatchingId(null);
    }
  }

  return (
    <RestaurantShell
      title={tx("restaurant_dailyMenu", "Daily menu")}
      subtitle={tx(
        "restaurant_dailyMenuSubtitle",
        menuDate || "What customers can order today",
      )}
      scroll={false}
    >
      <ScrollView
        keyboardShouldPersistTaps="handled"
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
        {/* Primary: normal create form */}
        <View style={styles.card} testID="restaurant-menu-create-form">
          <Text style={styles.section}>
            {tx("restaurant_addMenuItem", "Add a dish")}
          </Text>
          <Text style={styles.hint}>
            {tx(
              "restaurant_addMenuFormHint",
              "Fill in name, price and photo, then publish to today's menu.",
            )}
          </Text>

          <Text style={styles.label}>{tx("restaurant_dishName", "Name")}</Text>
          <TextInput
            value={formName}
            onChangeText={setFormName}
            placeholder={tx("restaurant_dishNamePlaceholder", "e.g. Griot with rice")}
            placeholderTextColor={T.muted}
            style={styles.input}
            testID="restaurant-menu-form-name"
          />

          <Text style={styles.label}>
            {tx("restaurant_description", "Description")}
          </Text>
          <TextInput
            value={formDescription}
            onChangeText={setFormDescription}
            placeholder={tx(
              "restaurant_descriptionPlaceholder",
              "Short description of the dish",
            )}
            placeholderTextColor={T.muted}
            style={[styles.input, styles.multiline]}
            multiline
            testID="restaurant-menu-form-description"
          />

          <Text style={styles.label}>{tx("restaurant_price", "Price")}</Text>
          <CurrencyPriceField
            country={publicationCountry}
            currency={formCurrency}
            onCurrencyChange={setFormCurrency}
            amount={formPrice}
            onAmountChange={setFormPrice}
            placeholder={tx("restaurant_price", "Price")}
            testID="restaurant-menu-form-price"
            style={{ marginBottom: 8 }}
          />

          <NativePhotoField
            token={token}
            value={formPhotos}
            onChange={(urls) => {
              setFormPhotos(urls);
              if (urls.length) setFormPhotoError(false);
            }}
            max={5}
            multiple
            required
            showError={formPhotoError}
            label={tx("restaurant_foodPhotos", "Food photos")}
            helpText={tx(
              "restaurant_foodPhotosHelp",
              "Gallery or camera. At least one photo required.",
            )}
            testID="restaurant-menu-form-photos"
          />

          <Text style={styles.label}>
            {tx("restaurant_allergens", "Allergens")}
          </Text>
          <TextInput
            value={formAllergens}
            onChangeText={setFormAllergens}
            placeholder={tx(
              "restaurant_allergensPlaceholder",
              "e.g. peanuts, gluten (optional)",
            )}
            placeholderTextColor={T.muted}
            style={styles.input}
            testID="restaurant-menu-form-allergens"
          />

          <Text style={styles.label}>
            {tx("restaurant_availabilityWindow", "Available today (HH:mm)")}
          </Text>
          <View style={styles.windowRow}>
            <TextInput
              value={availableFrom}
              onChangeText={setAvailableFrom}
              placeholder="08:00"
              placeholderTextColor={T.muted}
              autoCapitalize="none"
              keyboardType="numbers-and-punctuation"
              style={[styles.input, styles.windowInput]}
              testID="restaurant-menu-available-from"
            />
            <Text style={styles.windowSep}>–</Text>
            <TextInput
              value={availableUntil}
              onChangeText={setAvailableUntil}
              placeholder="20:00"
              placeholderTextColor={T.muted}
              autoCapitalize="none"
              keyboardType="numbers-and-punctuation"
              style={[styles.input, styles.windowInput]}
              testID="restaurant-menu-available-until"
            />
          </View>

          <Pressable
            testID="restaurant-menu-form-submit"
            style={[
              styles.btn,
              (!canPublishNew || creating) && styles.btnDisabled,
            ]}
            disabled={!canPublishNew || creating}
            onPress={() => void createAndPublish()}
          >
            {creating ? (
              <ActivityIndicator color={T.white} />
            ) : (
              <Text style={styles.btnText}>
                {tx("restaurant_publishMenuItem", "Publish to today's menu")}
              </Text>
            )}
          </Pressable>
          {!canPublishNew ? (
            <Text style={styles.hint} testID="restaurant-menu-publish-blocked-hint">
              {tx(
                "restaurant_publishNeedsNamePricePhoto",
                "Name, price, and at least one photo are required before publishing.",
              )}
            </Text>
          ) : null}
        </View>

        {loading ? (
          <ActivityIndicator color={T.accent} style={{ marginVertical: 16 }} />
        ) : (
          <>
            {dishesNotOnMenu.length > 0 ? (
              <>
                <Text style={styles.section}>
                  {tx("restaurant_addToMenu", "Add from dish models")}
                </Text>
                <Text style={styles.hint}>
                  {tx(
                    "restaurant_tapToPublish",
                    "Tap Add once to publish on today's menu",
                  )}
                </Text>
                {dishesNotOnMenu.map((d) => {
                  const busy = savingId === d.id;
                  const canAdd =
                    !!d.photos?.length && parsePrice(String(d.price)) != null;
                  return (
                    <View key={d.id} style={styles.card}>
                      <Text style={styles.title}>{d.name}</Text>
                      <Text style={styles.muted}>
                        {formatMoney(d.price, d.currency)}
                        {!d.photos?.length
                          ? ` · ${tx("restaurant_missingImage", "missing image")}`
                          : ""}
                      </Text>
                      <Pressable
                        testID={`restaurant-menu-add-${d.id}`}
                        style={[
                          styles.btn,
                          (busy || !canAdd) && styles.btnDisabled,
                          { marginTop: 10 },
                        ]}
                        disabled={busy || !canAdd}
                        onPress={() => void publishDish(d)}
                      >
                        {busy ? (
                          <ActivityIndicator color={T.white} />
                        ) : (
                          <Text style={styles.btnText}>
                            {tx(
                              "restaurant_addToDailyMenu",
                              "Add to today's menu",
                            )}
                          </Text>
                        )}
                      </Pressable>
                    </View>
                  );
                })}
              </>
            ) : dishes.length > 0 ? (
              <Text style={styles.hint}>
                {tx(
                  "restaurant_allModelsOnMenu",
                  "All dish models are already on today's menu. Edit them below.",
                )}
              </Text>
            ) : null}

            <Text style={styles.section}>
              {tx("restaurant_todaysMenu", "Today's menu")} ({items.length})
            </Text>
            {items.length === 0 ? (
              <Text style={styles.muted}>
                {tx("restaurant_emptyMenu", "No items on today's menu.")}
              </Text>
            ) : (
              items.map((it) => {
                const editing = editingId === it.id;
                const busy = patchingId === it.id;
                return (
                  <View
                    key={it.id}
                    style={styles.card}
                    testID={`restaurant-menu-today-${it.id}`}
                  >
                    <Text style={styles.title}>{it.name}</Text>
                    <Text style={styles.muted}>
                      {formatMoney(it.price, it.currency)}
                      {it.soldOut
                        ? ` · ${tx("restaurant_soldOut", "sold out")}`
                        : ""}
                      {it.availableFrom && it.availableUntil
                        ? ` · ${it.availableFrom}–${it.availableUntil}`
                        : ""}
                    </Text>

                    {editing ? (
                      <View style={{ marginTop: 10 }}>
                        <Text style={styles.label}>
                          {tx("restaurant_price", "Price")}
                        </Text>
                        <TextInput
                          value={editPrice}
                          onChangeText={setEditPrice}
                          placeholder={tx("restaurant_price", "Price")}
                          placeholderTextColor={T.muted}
                          keyboardType="decimal-pad"
                          style={styles.input}
                          testID={`restaurant-menu-edit-price-${it.id}`}
                        />
                        <Text style={styles.label}>
                          {tx(
                            "restaurant_availabilityWindow",
                            "Available today (HH:mm)",
                          )}
                        </Text>
                        <View style={styles.windowRow}>
                          <TextInput
                            value={editFrom}
                            onChangeText={setEditFrom}
                            placeholder="08:00"
                            placeholderTextColor={T.muted}
                            autoCapitalize="none"
                            keyboardType="numbers-and-punctuation"
                            style={[styles.input, styles.windowInput]}
                            testID={`restaurant-menu-edit-from-${it.id}`}
                          />
                          <Text style={styles.windowSep}>–</Text>
                          <TextInput
                            value={editUntil}
                            onChangeText={setEditUntil}
                            placeholder="20:00"
                            placeholderTextColor={T.muted}
                            autoCapitalize="none"
                            keyboardType="numbers-and-punctuation"
                            style={[styles.input, styles.windowInput]}
                            testID={`restaurant-menu-edit-until-${it.id}`}
                          />
                        </View>
                        <View style={styles.rowActions}>
                          <Pressable
                            testID={`restaurant-menu-save-${it.id}`}
                            style={[styles.btn, styles.btnFlex, busy && styles.btnDisabled]}
                            disabled={busy}
                            onPress={() => void saveEdit(it)}
                          >
                            {busy ? (
                              <ActivityIndicator color={T.white} />
                            ) : (
                              <Text style={styles.btnText}>
                                {tx("common_save", "Save")}
                              </Text>
                            )}
                          </Pressable>
                          <Pressable
                            testID={`restaurant-menu-cancel-edit-${it.id}`}
                            style={[styles.btnSecondary, styles.btnFlex]}
                            disabled={busy}
                            onPress={() => setEditingId(null)}
                          >
                            <Text style={styles.btnSecondaryText}>
                              {tx("common_cancel", "Cancel")}
                            </Text>
                          </Pressable>
                        </View>
                      </View>
                    ) : (
                      <View style={styles.rowActions}>
                        <Pressable
                          testID={`restaurant-menu-edit-${it.id}`}
                          style={[styles.btnSecondary, styles.btnFlex]}
                          disabled={busy}
                          onPress={() => startEdit(it)}
                        >
                          <Text style={styles.btnSecondaryText}>
                            {tx("common_edit", "Modify")}
                          </Text>
                        </Pressable>
                        <Pressable
                          testID={`restaurant-menu-soldout-${it.id}`}
                          style={[styles.btnSecondary, styles.btnFlex]}
                          disabled={busy}
                          onPress={() => void toggleSoldOut(it)}
                        >
                          <Text style={styles.btnSecondaryText}>
                            {it.soldOut
                              ? tx("restaurant_markAvailable", "Mark available")
                              : tx("restaurant_markSoldOut", "Sold out")}
                          </Text>
                        </Pressable>
                        <Pressable
                          testID={`restaurant-menu-remove-${it.id}`}
                          style={[styles.btnDanger, styles.btnFlex]}
                          disabled={busy}
                          onPress={() => confirmRemove(it)}
                        >
                          <Text style={styles.btnText}>
                            {tx("common_delete", "Remove")}
                          </Text>
                        </Pressable>
                      </View>
                    )}
                  </View>
                );
              })
            )}
          </>
        )}
        {error ? <Text style={styles.err}>{error}</Text> : null}
      </ScrollView>
    </RestaurantShell>
  );
}

const styles = StyleSheet.create({
  section: {
    fontSize: 15,
    fontWeight: "800",
    color: T.ink,
    marginBottom: 8,
    marginTop: 4,
  },
  hint: { fontSize: 12, color: T.muted, marginBottom: 10, lineHeight: 16 },
  label: {
    fontSize: 12,
    fontWeight: "700",
    color: T.ink,
    marginBottom: 4,
  },
  card: {
    backgroundColor: T.white,
    borderRadius: 14,
    padding: 14,
    marginBottom: 8,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: T.line,
  },
  title: { fontWeight: "800", color: T.ink },
  muted: { marginTop: 4, fontSize: 12, color: T.muted },
  input: {
    backgroundColor: T.mintSoft,
    borderRadius: 12,
    padding: 12,
    color: T.ink,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: T.line,
    marginBottom: 8,
  },
  multiline: { minHeight: 72, textAlignVertical: "top" },
  btn: {
    backgroundColor: T.accent,
    borderRadius: 14,
    paddingVertical: 12,
    alignItems: "center",
    marginTop: 4,
  },
  btnDisabled: { opacity: 0.45 },
  btnFlex: { flex: 1 },
  btnSecondary: {
    backgroundColor: T.white,
    borderRadius: 14,
    paddingVertical: 12,
    alignItems: "center",
    marginTop: 4,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: T.line,
  },
  btnDanger: {
    backgroundColor: "#b91c1c",
    borderRadius: 14,
    paddingVertical: 12,
    alignItems: "center",
    marginTop: 4,
  },
  btnText: { color: T.white, fontWeight: "900" },
  btnSecondaryText: { color: T.ink, fontWeight: "800" },
  rowActions: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 8,
    marginTop: 10,
  },
  windowRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    marginBottom: 8,
  },
  windowInput: { flex: 1, marginBottom: 0, textAlign: "center" },
  windowSep: { fontSize: 14, fontWeight: "800", color: T.muted },
  err: { color: "#b91c1c", marginTop: 8, marginBottom: 16 },
});
