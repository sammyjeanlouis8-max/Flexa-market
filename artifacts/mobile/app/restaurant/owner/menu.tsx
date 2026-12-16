import { useLocalSearchParams } from "expo-router";
import React, { useCallback, useState } from "react";
import {
  ActivityIndicator,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";
import { useFocusEffect } from "expo-router";
import { RestaurantShell } from "@/components/restaurant/RestaurantShell";
import { useAuth } from "@/context/AuthContext";
import { useLanguage } from "@/context/LanguageContext";
import {
  addDailyMenuItem,
  fetchDailyMenu,
  fetchDishModels,
  formatMoney,
  type DailyMenuItem,
  type DishModel,
} from "@/lib/restaurantApi";
import { restaurantTheme as T } from "@/lib/restaurantTheme";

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
  const [selectedDish, setSelectedDish] = useState<number | null>(null);
  const [price, setPrice] = useState("");
  const [availableFrom, setAvailableFrom] = useState("08:00");
  const [availableUntil, setAvailableUntil] = useState("20:00");
  const [savingId, setSavingId] = useState<number | null>(null);

  const load = useCallback(async () => {
    if (!restaurantId) return;
    setError(null);
    try {
      const [menu, models] = await Promise.all([
        fetchDailyMenu(restaurantId, undefined, { token }),
        fetchDishModels(restaurantId, { token }),
      ]);
      setItems(menu.items || []);
      setMenuDate(menu.menuDate || "");
      setDishes(models);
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

  async function publishDish(dish: DishModel, overridePrice?: string) {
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
          price: Number(overridePrice ?? price) || dish.price,
          currency: dish.currency || "USD",
          allergens: dish.allergens,
          availableFrom: from,
          availableUntil: until,
        },
        { token },
      );
      setSelectedDish(null);
      setPrice("");
      await load();
    } catch (e: any) {
      setError(e?.message || "Could not add item");
    } finally {
      setSavingId(null);
    }
  }

  return (
    <RestaurantShell
      title={tx("restaurant_dailyMenu", "Daily menu")}
      subtitle={tx("restaurant_dailyMenuSubtitle", menuDate || "")}
      scroll={false}
    >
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
        {loading ? (
          <ActivityIndicator color={T.accent} />
        ) : (
          <>
            <Text style={styles.section}>
              {tx("restaurant_addToMenu", "Add from dish models")}
            </Text>
            <Text style={styles.hint}>
              {tx(
                "restaurant_tapToPublish",
                "Tap Add to publish on today's menu",
              )}
            </Text>
            {dishes.length === 0 ? (
              <Text style={styles.muted}>
                {tx(
                  "restaurant_addDish",
                  "Create a dish first, then publish it here.",
                )}
              </Text>
            ) : null}
            {dishes.map((d) => {
              const busy = savingId === d.id;
              const alreadyOnMenu = items.some(
                (it) =>
                  String((it as { dishModelId?: number }).dishModelId || "") ===
                    String(d.id) || it.name === d.name,
              );
              return (
                <View
                  key={d.id}
                  style={[styles.card, selectedDish === d.id && styles.cardOn]}
                >
                  <Pressable
                    testID={`restaurant-menu-select-${d.id}`}
                    onPress={() => {
                      setSelectedDish(d.id);
                      setPrice(String(d.price));
                    }}
                  >
                    <Text style={styles.title}>{d.name}</Text>
                    <Text style={styles.muted}>
                      {formatMoney(d.price, d.currency)}
                      {!d.photos?.length
                        ? ` · ${tx("restaurant_missingImage", "missing image")}`
                        : ""}
                      {alreadyOnMenu ? ` · ${tx("restaurant_onMenuToday", "on menu")}` : ""}
                    </Text>
                  </Pressable>
                  <Pressable
                    testID={`restaurant-menu-add-${d.id}`}
                    style={[styles.btn, busy && { opacity: 0.6 }, { marginTop: 10 }]}
                    disabled={busy || !d.photos?.length}
                    onPress={() => void publishDish(d, String(d.price))}
                  >
                    {busy ? (
                      <ActivityIndicator color={T.white} />
                    ) : (
                      <Text style={styles.btnText}>
                        {tx("restaurant_addToDailyMenu", "Add to today's menu")}
                      </Text>
                    )}
                  </Pressable>
                </View>
              );
            })}

            {selectedDish ? (
              <View style={styles.card}>
                <Text style={styles.windowLabel}>
                  {tx("restaurant_price", "Price")} /{" "}
                  {tx("restaurant_availabilityWindow", "Available today (HH:mm)")}
                </Text>
                <TextInput
                  value={price}
                  onChangeText={setPrice}
                  placeholder={tx("restaurant_price", "Price")}
                  placeholderTextColor={T.muted}
                  keyboardType="decimal-pad"
                  style={styles.input}
                />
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
                  testID="auto-menu-568b8361"
                  style={[styles.btn, savingId != null && { opacity: 0.6 }]}
                  disabled={savingId != null}
                  onPress={() => {
                    const dish = dishes.find((d) => d.id === selectedDish);
                    if (dish) void publishDish(dish);
                  }}
                >
                  <Text style={styles.btnText}>
                    {tx("restaurant_addToDailyMenu", "Add to today's menu")}
                  </Text>
                </Pressable>
              </View>
            ) : null}

            <Text style={styles.section}>
              {tx("restaurant_todaysMenu", "Today's menu")} ({items.length})
            </Text>
            {items.length === 0 ? (
              <Text style={styles.muted}>
                {tx("restaurant_emptyMenu", "No items on today's menu.")}
              </Text>
            ) : (
              items.map((it) => (
                <View key={it.id} style={styles.card}>
                  <Text style={styles.title}>{it.name}</Text>
                  <Text style={styles.muted}>
                    {formatMoney(it.price, it.currency)}
                    {it.soldOut ? " · sold out" : ""}
                    {it.availableFrom && it.availableUntil
                      ? ` · ${it.availableFrom}–${it.availableUntil}`
                      : ""}
                  </Text>
                </View>
              ))
            )}
            {error ? <Text style={styles.err}>{error}</Text> : null}
          </>
        )}
      </ScrollView>
    </RestaurantShell>
  );
}

const styles = StyleSheet.create({
  section: { fontSize: 15, fontWeight: "800", color: T.ink, marginBottom: 8, marginTop: 4 },
  hint: { fontSize: 12, color: T.muted, marginBottom: 10 },
  card: {
    backgroundColor: T.white,
    borderRadius: 14,
    padding: 14,
    marginBottom: 8,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: T.line,
  },
  cardOn: { borderColor: T.accent, backgroundColor: "rgba(26,107,71,0.06)" },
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
  btn: {
    backgroundColor: T.accent,
    borderRadius: 14,
    paddingVertical: 12,
    alignItems: "center",
  },
  btnText: { color: T.white, fontWeight: "900" },
  windowLabel: { fontSize: 12, fontWeight: "700", color: T.muted, marginBottom: 6 },
  windowRow: { flexDirection: "row", alignItems: "center", gap: 8, marginBottom: 8 },
  windowInput: { flex: 1, marginBottom: 0, textAlign: "center" },
  windowSep: { fontSize: 14, fontWeight: "800", color: T.muted },
  err: { color: "#b91c1c", marginTop: 8 },
});
