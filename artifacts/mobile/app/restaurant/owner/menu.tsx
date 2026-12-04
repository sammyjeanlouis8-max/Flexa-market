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
  patchDailyMenuItem,
  type DailyMenuItem,
  type DishModel,
} from "@/lib/restaurantApi";
import { restaurantTheme as T } from "@/lib/restaurantTheme";

const WEEKDAY_CHIPS = [
  { id: 1, label: "Mon" },
  { id: 2, label: "Tue" },
  { id: 3, label: "Wed" },
  { id: 4, label: "Thu" },
  { id: 5, label: "Fri" },
  { id: 6, label: "Sat" },
  { id: 0, label: "Sun" },
];

function isValidHm(value: string): boolean {
  return /^([01]\d|2[0-3]):([0-5]\d)$/.test(String(value || "").trim());
}

function parseValidPrice(raw: string): number | null {
  const trimmed = String(raw || "").trim();
  if (!trimmed) return null;
  const n = Number(trimmed);
  if (!Number.isFinite(n) || n < 0) return null;
  return n;
}

export default function OwnerMenuScreen() {
  const { t } = useLanguage();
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
  const [availableFrom, setAvailableFrom] = useState("12:00");
  const [availableUntil, setAvailableUntil] = useState("14:00");
  const [portions, setPortions] = useState("");
  const [acceptsReservations, setAcceptsReservations] = useState(true);
  const [recurringWeekdays, setRecurringWeekdays] = useState<number[]>([]);
  const [saving, setSaving] = useState(false);
  const [patchingId, setPatchingId] = useState<number | null>(null);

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
      setError(e?.message || t("restaurant_loadError"));
    }
  }, [restaurantId, token, t]);

  useFocusEffect(
    useCallback(() => {
      setLoading(true);
      void load().finally(() => setLoading(false));
    }, [load]),
  );

  function toggleWeekday(id: number) {
    setRecurringWeekdays((prev) =>
      prev.includes(id) ? prev.filter((d) => d !== id) : [...prev, id].sort((a, b) => a - b),
    );
  }

  async function addItem() {
    if (!selectedDish || !token) return;
    const dish = dishes.find((d) => d.id === selectedDish);
    if (!dish) return;
    if (!dish.photos?.length) {
      setError(t("restaurant_foodImageRequired") || "Food image required before publishing to daily menu.");
      return;
    }
    const parsedPrice = parseValidPrice(price);
    if (parsedPrice == null) {
      setError(t("restaurant_invalidPrice") || "Enter a valid price.");
      return;
    }
    if (!isValidHm(availableFrom) || !isValidHm(availableUntil)) {
      setError(t("restaurant_availabilityRequired") || "Availability times (HH:mm) are required.");
      return;
    }
    setSaving(true);
    setError(null);
    try {
      const portionsNum = portions.trim() ? Number(portions) : null;
      await addDailyMenuItem(
        restaurantId,
        {
          dishModelId: dish.id,
          name: dish.name,
          description: dish.description,
          photos: dish.photos,
          price: parsedPrice,
          currency: dish.currency || "USD",
          allergens: dish.allergens,
          availableFrom: availableFrom.trim(),
          availableUntil: availableUntil.trim(),
          availablePortions:
            portionsNum != null && Number.isFinite(portionsNum) && portionsNum >= 0
              ? Math.floor(portionsNum)
              : undefined,
          acceptsReservations,
          recurringWeekdays,
        },
        { token },
      );
      setSelectedDish(null);
      setPrice("");
      setAvailableFrom("12:00");
      setAvailableUntil("14:00");
      setPortions("");
      setAcceptsReservations(true);
      setRecurringWeekdays([]);
      await load();
    } catch (e: any) {
      setError(e?.message || "Could not add item");
    } finally {
      setSaving(false);
    }
  }

  async function patchItem(itemId: number, body: Record<string, unknown>) {
    if (!token) return;
    setPatchingId(itemId);
    setError(null);
    try {
      await patchDailyMenuItem(restaurantId, itemId, body, { token });
      await load();
    } catch (e: any) {
      setError(e?.message || "Could not update item");
    } finally {
      setPatchingId(null);
    }
  }

  return (
    <RestaurantShell title={t("restaurant_dailyMenu") || "Daily menu"} subtitle={t("restaurant_dailyMenuSubtitle") || menuDate} scroll={false}>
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
            <Text style={styles.section}>{t("restaurant_addToMenu") || "Add from dish models"}</Text>
            {dishes.map((d) => (
              <Pressable
                key={d.id}
                style={[styles.card, selectedDish === d.id && styles.cardOn]}
                onPress={() => {
                  setSelectedDish(d.id);
                  setPrice(String(d.price));
                }}
              >
                <Text style={styles.title}>{d.name}</Text>
                <Text style={styles.muted}>
                  {formatMoney(d.price, d.currency)}
                  {!d.photos?.length ? " · missing image" : ""}
                </Text>
              </Pressable>
            ))}
            {selectedDish ? (
              <View style={styles.card}>
                <Text style={styles.note}>
                  {t("restaurant_availabilityWindowNote")
                    || "Set today's availability window (restaurant timezone)."}
                </Text>
                <TextInput
                  value={price}
                  onChangeText={setPrice}
                  placeholder="Price"
                  placeholderTextColor={T.muted}
                  keyboardType="decimal-pad"
                  style={styles.input}
                />
                <View style={styles.timeRow}>
                  <TextInput
                    value={availableFrom}
                    onChangeText={setAvailableFrom}
                    placeholder="From HH:mm"
                    placeholderTextColor={T.muted}
                    style={[styles.input, { flex: 1, marginBottom: 0 }]}
                  />
                  <TextInput
                    value={availableUntil}
                    onChangeText={setAvailableUntil}
                    placeholder="Until HH:mm"
                    placeholderTextColor={T.muted}
                    style={[styles.input, { flex: 1, marginBottom: 0 }]}
                  />
                </View>
                <TextInput
                  value={portions}
                  onChangeText={setPortions}
                  placeholder={t("restaurant_availableQuantity") || "Available quantity (optional)"}
                  placeholderTextColor={T.muted}
                  keyboardType="number-pad"
                  style={styles.input}
                />
                <Pressable
                  style={styles.checkRow}
                  onPress={() => setAcceptsReservations((v) => !v)}
                >
                  <Text style={{ fontSize: 18 }}>{acceptsReservations ? "☑" : "☐"}</Text>
                  <Text style={styles.checkLabel}>
                    {t("restaurant_acceptsReservations") || "Accepts reservations"}
                  </Text>
                </Pressable>
                <Text style={styles.label}>Recurring weekdays (optional)</Text>
                <View style={styles.row}>
                  {WEEKDAY_CHIPS.map((wd) => (
                    <Pressable
                      key={wd.id}
                      style={[styles.chip, recurringWeekdays.includes(wd.id) && styles.chipOn]}
                      onPress={() => toggleWeekday(wd.id)}
                    >
                      <Text style={[styles.chipText, recurringWeekdays.includes(wd.id) && styles.chipTextOn]}>
                        {wd.label}
                      </Text>
                    </Pressable>
                  ))}
                </View>
                <Pressable style={[styles.btn, saving && { opacity: 0.6 }]} disabled={saving} onPress={() => void addItem()}>
                  <Text style={styles.btnText}>{t("restaurant_addToDailyMenu") || "Add to today's menu"}</Text>
                </Pressable>
              </View>
            ) : null}

            <Text style={styles.section}>
              {t("restaurant_todaysMenu") || "Today's menu"} ({items.length})
            </Text>
            {items.length === 0 ? (
              <Text style={styles.muted}>{t("restaurant_emptyMenu") || "No items on today's menu."}</Text>
            ) : (
              items.map((it) => (
                <View key={it.id} style={styles.card}>
                  <Text style={styles.title}>{it.name}</Text>
                  <Text style={styles.muted}>
                    {formatMoney(it.price, it.currency)}
                    {` · ${it.availableFrom}–${it.availableUntil}`}
                    {it.availablePortions != null ? ` · qty ${it.availablePortions}` : ""}
                    {it.paused ? " · paused" : ""}
                    {it.soldOut ? " · sold out" : ""}
                  </Text>
                  <View style={styles.actionRow}>
                    <Pressable
                      style={[styles.secondary, patchingId === it.id && { opacity: 0.6 }]}
                      disabled={patchingId === it.id}
                      onPress={() => void patchItem(it.id, { paused: !it.paused })}
                    >
                      <Text style={styles.secondaryText}>
                        {it.paused
                          ? (t("restaurant_resume") || "Resume")
                          : (t("restaurant_pause") || "Pause")}
                      </Text>
                    </Pressable>
                    <Pressable
                      style={[styles.secondary, patchingId === it.id && { opacity: 0.6 }]}
                      disabled={patchingId === it.id}
                      onPress={() => void patchItem(it.id, { soldOut: !it.soldOut })}
                    >
                      <Text style={styles.secondaryText}>
                        {it.soldOut
                          ? (t("restaurant_markAvailable") || "Mark available")
                          : (t("restaurant_markSoldOut") || "Mark sold out")}
                      </Text>
                    </Pressable>
                  </View>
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
  note: { fontSize: 12, color: T.accent, marginBottom: 8, lineHeight: 17 },
  label: { fontSize: 12, fontWeight: "800", color: T.muted, marginBottom: 6, marginTop: 4 },
  input: {
    backgroundColor: T.mintSoft,
    borderRadius: 12,
    padding: 12,
    color: T.ink,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: T.line,
    marginBottom: 8,
  },
  timeRow: { flexDirection: "row", gap: 8, marginBottom: 8 },
  row: { flexDirection: "row", flexWrap: "wrap", gap: 6, marginBottom: 10 },
  checkRow: { flexDirection: "row", alignItems: "center", gap: 8, marginBottom: 10 },
  checkLabel: { flex: 1, fontWeight: "700", color: T.ink, fontSize: 13 },
  chip: {
    backgroundColor: T.mintSoft,
    borderRadius: 12,
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: T.line,
  },
  chipOn: { backgroundColor: T.accent, borderColor: T.accent },
  chipText: { fontSize: 12, fontWeight: "800", color: T.ink },
  chipTextOn: { color: T.white },
  btn: {
    backgroundColor: T.accent,
    borderRadius: 14,
    paddingVertical: 12,
    alignItems: "center",
  },
  btnText: { color: T.white, fontWeight: "900" },
  actionRow: { flexDirection: "row", gap: 8, marginTop: 10 },
  secondary: {
    flex: 1,
    borderRadius: 12,
    paddingVertical: 10,
    alignItems: "center",
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: T.line,
  },
  secondaryText: { fontWeight: "800", color: T.ink, fontSize: 12 },
  err: { color: "#b91c1c", marginTop: 8 },
});
