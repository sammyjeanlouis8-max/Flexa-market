import { DishCategoryFields } from "@/components/marketplace/DishCategoryFields";
import { useLocalSearchParams, useRouter } from "expo-router";
import React, { useCallback, useMemo, useState } from "react";
import {
  ActivityIndicator,
  Alert,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";
import { useFocusEffect } from "expo-router";
import { CurrencyPriceField } from "@/components/CurrencySelector";
import { NativePhotoField } from "@/components/media/NativePhotoField";
import { NativeTimeField } from "@/components/restaurant/NativeTimeField";
import { RestaurantShell } from "@/components/restaurant/RestaurantShell";
import { useAuth } from "@/context/AuthContext";
import { useLanguage } from "@/context/LanguageContext";
import { defaultCurrencyForCountry } from "@/lib/flexaCurrency";
import { RESTAURANT_MENU_CATEGORIES } from "@/lib/restaurantMenuCategoriesCatalog";
import { isHttpsImageUrl } from "@/lib/nativePhotoPicker";
import {
  addDailyMenuItem,
  createDishModel,
  fetchDishModels,
  fetchRestaurant,
} from "@/lib/restaurantApi";
import { restaurantTheme as T } from "@/lib/restaurantTheme";
import { WEEKDAY_CHOICES } from "@/lib/restaurantAvailability";
import { useScreenText } from "@/hooks/useScreenText";

function parsePrice(raw: string): number | null {
  const amount = Number(String(raw || "").trim().replace(",", "."));
  if (!Number.isFinite(amount) || amount < 0) return null;
  return amount;
}

export default function OwnerMenuCreateScreen() {
  const tr = useScreenText();
  const { t, lang } = useLanguage();
  const tx = (key: string, fallback: string) => {
    const value = t(key);
    return !value || value === key ? fallback : value;
  };
  const { token } = useAuth();
  const router = useRouter();
  const { rid } = useLocalSearchParams<{ rid?: string }>();
  const restaurantId = Number(rid) || 0;

  const [category, setCategory] = useState("");
  const [categoryOptions, setCategoryOptions] = useState<string[]>([]);
  const [menuCategory, setMenuCategory] = useState("food");
  const [attributes, setAttributes] = useState<Record<string, unknown>>({});
  const [formName, setFormName] = useState("");
  const [formDescription, setFormDescription] = useState("");
  const [formPrice, setFormPrice] = useState("");
  const [formCurrency, setFormCurrency] = useState("HTG");
  const [formPhotos, setFormPhotos] = useState<string[]>([]);
  const [formPhotoError, setFormPhotoError] = useState(false);
  const [formAllergens, setFormAllergens] = useState("");
  const [availableFrom, setAvailableFrom] = useState("08:00");
  const [availableUntil, setAvailableUntil] = useState("20:00");
  const [recurringWeekdays, setRecurringWeekdays] = useState<number[]>([]);
  const [publicationCountry, setPublicationCountry] = useState("Haiti");
  const submitting = React.useRef(false);
  const savedModel = React.useRef<{ key: string; dish: Awaited<ReturnType<typeof createDishModel>> } | null>(null);
  const [creating, setCreating] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const loadMeta = useCallback(async () => {
    if (!restaurantId) return;
    try {
      const [models, restaurant] = await Promise.all([
        fetchDishModels(restaurantId, { token }).catch(() => []),
        fetchRestaurant(restaurantId, { token }).catch(() => null),
      ]);
      const official = RESTAURANT_MENU_CATEGORIES.map((c) =>
        lang === "fr" ? c.nameFr : lang === "ht" ? c.nameHt : lang === "es" ? c.nameEs : c.nameEn,
      );
      const cats = Array.from(
        new Set([
          ...official,
          ...models
            .map((d) => String((d as { category?: string | null }).category || "").trim())
            .filter(Boolean),
        ]),
      );
      setCategoryOptions(cats);
      if (restaurant?.country) {
        setPublicationCountry(restaurant.country);
        setFormCurrency((prev) =>
          prev === "HTG" ? defaultCurrencyForCountry(restaurant.country) : prev,
        );
      }
    } catch {
      /* meta is optional */
    }
  }, [restaurantId, token, lang]);

  useFocusEffect(
    useCallback(() => {
      void loadMeta();
    }, [loadMeta]),
  );

  const validFormPhotos = useMemo(
    () => formPhotos.filter(isHttpsImageUrl),
    [formPhotos],
  );
  const formPriceAmount = parsePrice(formPrice);
  const canPublish =
    formName.trim().length > 0 &&
    formPriceAmount != null &&
    validFormPhotos.length >= 1 &&
    /^\d{2}:\d{2}$/.test(availableFrom.trim()) &&
    /^\d{2}:\d{2}$/.test(availableUntil.trim()) &&
    !creating;

  async function createAndPublish() {
    if (!token || !canPublish || formPriceAmount == null) return;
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

    if (submitting.current) return;
    submitting.current = true;
    setCreating(true);
    setError(null);
    setFormPhotoError(false);
    try {
      const payload = {
          name: formName.trim(),
          description: formDescription.trim(),
          price: formPriceAmount,
          currency: formCurrency,
          photos: validFormPhotos.slice(0, 8),
          allergens: formAllergens.trim(),
          category: menuCategory,
          categorySlug: menuCategory,
          categoryAttributes: attributes,
          requireCategoryForm: true,
          defaultAvailable: true,
        };
      const key = JSON.stringify([restaurantId, payload]);
      const dish = savedModel.current?.key === key
        ? savedModel.current.dish
        : await createDishModel(restaurantId, payload, { token });
      savedModel.current = {key, dish};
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
          category: category.trim() || menuCategory,
          availableFrom: availableFrom.trim(),
          availableUntil: availableUntil.trim(),
          recurringWeekdays,
        },
        { token },
      );
      Alert.alert(
        tx("restaurant_publishSuccess", "Published to today's menu"),
        undefined,
        [{ text: tr("OK"), onPress: () => router.back() }],
      );
    } catch (e: any) {
      if (e?.code === "DUPLICATE_DAILY_MENU_ITEM") {
        setError(
          tx(
            "restaurant_duplicateOnMenu",
            "This dish is already on today's menu.",
          ),
        );
      } else {
        setError(
          e?.message ||
            tx("restaurant_createMenuFailed", "Could not create menu item."),
        );
      }
    } finally {
      submitting.current = false;
      setCreating(false);
    }
  }

  return (
    <RestaurantShell
      title={tx("restaurant_createMenuItem", "Create menu item")}
      subtitle={tx(
        "restaurant_addMenuFormHint",
        "Fill in name, price and photo, then publish to today's menu.",
      )}
      scroll={false}
    >
      <ScrollView
        keyboardShouldPersistTaps="handled"
        contentContainerStyle={styles.content}
        testID="restaurant-menu-create-form"
      >
        <Text style={styles.label}>
          {tx("restaurant_category", "Category")}
        </Text>
        {categoryOptions.length > 0 ? (
          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            style={styles.chipRow}
            contentContainerStyle={styles.chipRowContent}
          >
            {categoryOptions.map((c) => {
              const on = category === c;
              return (
                <Pressable
                  key={c}
                  style={[styles.chip, on && styles.chipOn]}
                  onPress={() => setCategory(on ? "" : c)}
                  testID={`restaurant-menu-create-cat-${c}`}
                >
                  <Text style={[styles.chipText, on && styles.chipTextOn]}>{c}</Text>
                </Pressable>
              );
            })}
          </ScrollView>
        ) : null}
        <TextInput
          value={category}
          onChangeText={setCategory}
          placeholder={tx("restaurant_categoryPlaceholder", "e.g. Lunch, Soup")}
          placeholderTextColor={T.muted}
          style={styles.input}
          testID="restaurant-menu-form-category"
        />

        <Text style={styles.label}>{tx("restaurant_dishName", "Name")}</Text>
        <DishCategoryFields slug={menuCategory} select={setMenuCategory} values={attributes} onChange={setAttributes} />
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
          <NativeTimeField
            value={availableFrom}
            onChange={setAvailableFrom}
            label={tx("restaurant_availableFrom", "From")}
            placeholder="08:00"
            testID="restaurant-menu-available-from"
            cancelLabel={tx("common_cancel", "Cancel")}
            confirmLabel={tx("common_save", "Save")}
          />
          <NativeTimeField
            value={availableUntil}
            onChange={setAvailableUntil}
            label={tx("restaurant_availableUntil", "Until")}
            placeholder="20:00"
            testID="restaurant-menu-available-until"
            cancelLabel={tx("common_cancel", "Cancel")}
            confirmLabel={tx("common_save", "Save")}
          />
        </View>
        <Text style={styles.label}>{tx("restaurant_availableDays", "Available days")}</Text>
        <View style={styles.chipRowContent}>
          {WEEKDAY_CHOICES.map((day) => {
            const on = recurringWeekdays.includes(day.id);
            const label = lang === "ht" ? day.ht : lang === "es" ? day.es : lang === "en" ? day.en : day.fr;
            return (
              <Pressable
                key={day.id}
                style={[styles.chip, on && styles.chipOn]}
                onPress={() =>
                  setRecurringWeekdays((prev) =>
                    prev.includes(day.id) ? prev.filter((d) => d !== day.id) : [...prev, day.id],
                  )
                }
                testID={`restaurant-menu-weekday-${day.id}`}
              >
                <Text style={[styles.chipText, on && styles.chipTextOn]}>{label}</Text>
              </Pressable>
            );
          })}
        </View>

        <Pressable
          testID="restaurant-menu-form-submit"
          style={[styles.btn, !canPublish && styles.btnDisabled]}
          disabled={!canPublish}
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
        {!canPublish && !creating ? (
          <Text style={styles.hint} testID="restaurant-menu-publish-blocked-hint">
            {tx(
              "restaurant_publishNeedsNamePricePhoto",
              "Name, price, and at least one photo are required before publishing.",
            )}
          </Text>
        ) : null}
        {error ? <Text style={styles.err}>{error}</Text> : null}
      </ScrollView>
    </RestaurantShell>
  );
}

const styles = StyleSheet.create({
  content: { paddingHorizontal: 16, paddingBottom: 28 },
  label: {
    fontSize: 12,
    fontWeight: "700",
    color: T.ink,
    marginBottom: 4,
  },
  hint: { fontSize: 12, color: T.muted, marginTop: 8, lineHeight: 16 },
  input: {
    backgroundColor: T.mintSoft,
    borderRadius: 12,
    padding: 12,
    minHeight: 48,
    color: T.ink,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: T.line,
    marginBottom: 8,
  },
  multiline: { minHeight: 72, textAlignVertical: "top" },
  chipRow: { marginBottom: 6 },
  chipRowContent: { gap: 8, paddingVertical: 2 },
  chip: {
    minHeight: 36,
    paddingHorizontal: 12,
    borderRadius: 999,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: T.line,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: T.white,
  },
  chipOn: { backgroundColor: T.mint, borderColor: T.forest },
  chipText: { fontSize: 12, fontWeight: "700", color: T.muted },
  chipTextOn: { color: T.forest },
  windowRow: {
    flexDirection: "row",
    alignItems: "flex-start",
    gap: 8,
    marginBottom: 12,
  },
  btn: {
    backgroundColor: T.accent,
    borderRadius: 14,
    minHeight: 48,
    paddingVertical: 12,
    alignItems: "center",
    justifyContent: "center",
    marginTop: 4,
  },
  btnDisabled: { opacity: 0.45 },
  btnText: { color: T.white, fontWeight: "900" },
  err: { color: "#b91c1c", marginTop: 10 },
});
