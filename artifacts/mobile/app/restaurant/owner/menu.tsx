import { Feather } from "@expo/vector-icons";
import { Image } from "expo-image";
import { useFocusEffect, useLocalSearchParams, useRouter } from "expo-router";
import React, { useCallback, useMemo, useState } from "react";
import {
  ActivityIndicator,
  Alert,
  Modal,
  Pressable,
  RefreshControl,
  SectionList,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";
import { NativeTimeField } from "@/components/restaurant/NativeTimeField";
import { RestaurantShell } from "@/components/restaurant/RestaurantShell";
import { useAuth } from "@/context/AuthContext";
import { useLanguage } from "@/context/LanguageContext";
import {
  addDailyMenuItem,
  deleteDishModel,
  fetchDailyMenu,
  fetchDishModels,
  formatMoney,
  patchDailyMenuItem,
  type DailyMenuItem,
  type DishModel,
} from "@/lib/restaurantApi";
import { restaurantTheme as T } from "@/lib/restaurantTheme";
import { formatDishAvailabilityLine, WEEKDAY_CHOICES } from "@/lib/restaurantAvailability";

function parsePrice(raw: string): number | null {
  const amount = Number(String(raw || "").trim().replace(",", "."));
  if (!Number.isFinite(amount) || amount < 0) return null;
  return amount;
}

type ItemMenuTarget = { kind: "item"; item: DailyMenuItem };
type TemplateMenuTarget = { kind: "template"; dish: DishModel };
type MenuTarget = ItemMenuTarget | TemplateMenuTarget | null;

type EditMode = "full" | "price" | "availability" | null;

export default function OwnerMenuScreen() {
  const { t, lang } = useLanguage();
  const tx = (key: string, fallback: string) => {
    const value = t(key);
    return !value || value === key ? fallback : value;
  };
  const { token } = useAuth();
  const router = useRouter();
  const { rid } = useLocalSearchParams<{ rid?: string }>();
  const restaurantId = Number(rid) || 0;

  const [items, setItems] = useState<DailyMenuItem[]>([]);
  const [dishes, setDishes] = useState<DishModel[]>([]);
  const [menuDate, setMenuDate] = useState("");
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [savingId, setSavingId] = useState<number | null>(null);
  const [patchingId, setPatchingId] = useState<number | null>(null);

  const [menuTarget, setMenuTarget] = useState<MenuTarget>(null);
  const [confirmDish, setConfirmDish] = useState<DishModel | null>(null);
  const [confirmPrice, setConfirmPrice] = useState("");
  const [confirmCurrency, setConfirmCurrency] = useState("HTG");
  const [confirmFrom, setConfirmFrom] = useState("08:00");
  const [confirmUntil, setConfirmUntil] = useState("20:00");
  const [confirmWeekdays, setConfirmWeekdays] = useState<number[]>([]);

  const [editItem, setEditItem] = useState<DailyMenuItem | null>(null);
  const [editMode, setEditMode] = useState<EditMode>(null);
  const [editPrice, setEditPrice] = useState("");
  const [editFrom, setEditFrom] = useState("08:00");
  const [editUntil, setEditUntil] = useState("20:00");
  const [editWeekdays, setEditWeekdays] = useState<number[]>([]);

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
      setDishes(models.filter(d => d.defaultAvailable !== false));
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

  const onMenuIds = useMemo(() => {
    const ids = new Set<number>();
    for (const it of items) {
      const id = Number((it as { dishModelId?: number | null }).dishModelId || 0);
      if (id > 0) ids.add(id);
    }
    return ids;
  }, [items]);

  const sections = useMemo(
    () => [
      {
        key: "today",
        title: tx("restaurant_todaysMenu", "Today's menu"),
        data: items as Array<DailyMenuItem | DishModel>,
        kind: "today" as const,
      },
      {
        key: "templates",
        title: tx("restaurant_myTemplates", "My templates"),
        data: dishes as Array<DailyMenuItem | DishModel>,
        kind: "templates" as const,
      },
    ],
    [items, dishes, t],
  );

  function openCreate() {
    router.push(`/restaurant/owner/menu-create?rid=${restaurantId}` as any);
  }

  function openTemplateConfirm(dish: DishModel) {
    if (onMenuIds.has(dish.id)) return;
    setConfirmDish(dish);
    setConfirmPrice(String(dish.price ?? ""));
    setConfirmCurrency(dish.currency || "HTG");
    setConfirmFrom("08:00");
    setConfirmUntil("20:00");
    setError(null);
  }

  async function publishTemplate() {
    if (!token || !confirmDish) return;
    if (!confirmDish.photos?.length) {
      setError(
        tx(
          "restaurant_foodImageRequired",
          "Food image required before publishing to daily menu.",
        ),
      );
      return;
    }
    const amount = parsePrice(confirmPrice);
    if (amount == null) {
      setError(tx("restaurant_priceRequired", "Enter a valid price."));
      return;
    }
    const from = confirmFrom.trim() || "08:00";
    const until = confirmUntil.trim() || "20:00";
    if (!/^\d{2}:\d{2}$/.test(from) || !/^\d{2}:\d{2}$/.test(until)) {
      setError(
        tx(
          "restaurant_availabilityWindowRequired",
          "Availability window required as HH:mm (e.g. 08:00 – 20:00).",
        ),
      );
      return;
    }
    setSavingId(confirmDish.id);
    setError(null);
    try {
      await addDailyMenuItem(
        restaurantId,
        {
          dishModelId: confirmDish.id,
          name: confirmDish.name,
          description: confirmDish.description,
          photos: confirmDish.photos,
          price: amount,
          currency: confirmCurrency || confirmDish.currency || "USD",
          allergens: confirmDish.allergens,
          availableFrom: from,
          availableUntil: until,
          recurringWeekdays: confirmWeekdays,
        },
        { token },
      );
      setConfirmDish(null);
      Alert.alert(tx("restaurant_publishSuccess", "Published to today's menu"));
      await load();
    } catch (e: any) {
      if (e?.code === "DUPLICATE_DAILY_MENU_ITEM" || e?.status === 409) {
        setError(
          tx(
            "restaurant_duplicateOnMenu",
            "This dish is already on today's menu.",
          ),
        );
      } else {
        setError(e?.message || tx("restaurant_createMenuFailed", "Could not add item"));
      }
    } finally {
      setSavingId(null);
    }
  }

  function startEdit(item: DailyMenuItem, mode: EditMode) {
    setMenuTarget(null);
    setEditItem(item);
    setEditMode(mode);
    setEditPrice(String(item.price ?? ""));
    setEditFrom(item.availableFrom || "08:00");
    setEditUntil(item.availableUntil || "20:00");
    setEditWeekdays(Array.isArray(item.recurringWeekdays) ? item.recurringWeekdays : []);
    setError(null);
  }

  async function saveEdit() {
    if (!token || !editItem) return;
    const body: Record<string, unknown> = {};
    if (editMode === "full" || editMode === "price") {
      const amount = parsePrice(editPrice);
      if (amount == null) {
        setError(tx("restaurant_priceRequired", "Enter a valid price."));
        return;
      }
      body.price = amount;
    }
    if (editMode === "full" || editMode === "availability") {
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
      body.availableFrom = from;
      body.availableUntil = until;
      body.recurringWeekdays = editWeekdays;
    }
    setPatchingId(editItem.id);
    setError(null);
    try {
      const updated = await patchDailyMenuItem(restaurantId, editItem.id, body, {
        token,
      });
      setItems((prev) =>
        prev.map((row) => (row.id === editItem.id ? { ...row, ...updated } : row)),
      );
      setEditItem(null);
      setEditMode(null);
    } catch (e: any) {
      setError(
        e?.message || tx("restaurant_updateMenuFailed", "Could not update menu item."),
      );
    } finally {
      setPatchingId(null);
    }
  }

  async function toggleUnavailable(item: DailyMenuItem) {
    if (!token) return;
    setMenuTarget(null);
    setPatchingId(item.id);
    setError(null);
    try {
      const updated = await patchDailyMenuItem(
        restaurantId,
        item.id,
        { soldOut: !item.soldOut },
        { token },
      );
      setItems((prev) =>
        prev.map((row) => (row.id === item.id ? { ...row, ...updated } : row)),
      );
    } catch (e: any) {
      setError(
        e?.message || tx("restaurant_updateMenuFailed", "Could not update menu item."),
      );
    } finally {
      setPatchingId(null);
    }
  }

  function confirmRemove(item: DailyMenuItem) {
    setMenuTarget(null);
    Alert.alert(
      tx("restaurant_removeFromDailyMenu", "Remove from today's menu"),
      tx(
        "restaurant_removeFromDailyMenuConfirm",
        "This dish will no longer appear on today's menu. The template is kept.",
      ),
      [
        { text: tx("common_cancel", "Cancel"), style: "cancel" },
        {
          text: tx("common_delete", "Remove"),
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
    } catch (e: any) {
      setError(
        e?.message || tx("restaurant_removeMenuFailed", "Could not remove menu item."),
      );
    } finally {
      setPatchingId(null);
    }
  }

  function confirmDeleteTemplate(dish: DishModel) {
    setMenuTarget(null);
    Alert.alert(
      tx("restaurant_deleteTemplate", "Delete template"),
      tx(
        "restaurant_deleteTemplateConfirm",
        "Soft-delete this dish template? Past orders are preserved.",
      ),
      [
        { text: tx("common_cancel", "Cancel"), style: "cancel" },
        {
          text: tx("common_delete", "Delete"),
          style: "destructive",
          onPress: () => void removeTemplate(dish),
        },
      ],
    );
  }

  async function removeTemplate(dish: DishModel) {
    if (!token) return;
    setSavingId(dish.id);
    setError(null);
    try {
      await deleteDishModel(restaurantId, dish.id, { token });
      setDishes((prev) => prev.filter((d) => d.id !== dish.id));
    } catch (e: any) {
      setError(e?.message || tx("restaurant_deleteTemplateFailed", "Could not delete template."));
    } finally {
      setSavingId(null);
    }
  }

  function statusLabel(item: DailyMenuItem) {
    if (item.soldOut) return tx("restaurant_markUnavailable", "Unavailable");
    return tx("common_available", "Available");
  }

  function renderTodayRow(item: DailyMenuItem) {
    const busy = patchingId === item.id;
    const thumb = item.photos?.[0];
    return (
      <View style={styles.row} testID={`restaurant-menu-today-${item.id}`}>
        {thumb ? (
          <Image
            source={{ uri: thumb }}
            style={styles.thumb}
            contentFit="cover"
            recyclingKey={`daily-${item.id}`}
          />
        ) : (
          <View style={[styles.thumb, styles.thumbEmpty]}>
            <Feather name="image" size={18} color={T.muted} />
          </View>
        )}
        <View style={styles.rowBody}>
          <Text style={styles.rowTitle} numberOfLines={1}>
            {item.name}
          </Text>
          <Text style={styles.rowMeta} numberOfLines={1}>
            {formatMoney(item.price, item.currency)}
            {` · ${formatDishAvailabilityLine(item, lang)}`}
          </Text>
          <Text
            style={[
              styles.rowStatus,
              item.soldOut ? styles.rowStatusOff : styles.rowStatusOn,
            ]}
            numberOfLines={1}
          >
            {statusLabel(item)}
          </Text>
        </View>
        <Pressable
          testID={`restaurant-menu-more-${item.id}`}
          style={styles.iconHit}
          disabled={busy}
          hitSlop={8}
          onPress={() => setMenuTarget({ kind: "item", item })}
          accessibilityLabel={tx("common_more", "More")}
        >
          {busy ? (
            <ActivityIndicator color={T.accent} />
          ) : (
            <Feather name="more-vertical" size={20} color={T.ink} />
          )}
        </Pressable>
      </View>
    );
  }

  function renderTemplateRow(dish: DishModel) {
    const onMenu = onMenuIds.has(dish.id);
    const busy = savingId === dish.id;
    const thumb = dish.photos?.[0];
    const canAdd = !!dish.photos?.length && parsePrice(String(dish.price)) != null;
    return (
      <View style={styles.row} testID={`restaurant-menu-template-${dish.id}`}>
        {thumb ? (
          <Image
            source={{ uri: thumb }}
            style={styles.thumb}
            contentFit="cover"
            recyclingKey={`dish-${dish.id}`}
          />
        ) : (
          <View style={[styles.thumb, styles.thumbEmpty]}>
            <Feather name="image" size={18} color={T.muted} />
          </View>
        )}
        <View style={styles.rowBody}>
          <Text style={styles.rowTitle} numberOfLines={1}>
            {dish.name}
          </Text>
          <Text style={styles.rowMeta} numberOfLines={1}>
            {formatMoney(dish.price, dish.currency)}
            {!dish.photos?.length
              ? ` · ${tx("restaurant_missingImage", "missing image")}`
              : ""}
          </Text>
          {onMenu ? (
            <View style={styles.onMenuBadge}>
              <Feather name="check-circle" size={14} color="#039855" />
              <Text style={styles.onMenuText}>
                {tx("restaurant_onMenuToday", "On menu")}
              </Text>
            </View>
          ) : null}
        </View>
        {onMenu ? (
          <View style={styles.iconHitDisabled} testID={`restaurant-menu-onmenu-${dish.id}`}>
            <Feather name="check" size={18} color="#039855" />
          </View>
        ) : (
          <Pressable
            testID={`restaurant-menu-add-${dish.id}`}
            style={[styles.addCircle, (!canAdd || busy) && styles.btnDisabled]}
            disabled={!canAdd || busy}
            hitSlop={6}
            onPress={() => openTemplateConfirm(dish)}
            accessibilityLabel={tx("restaurant_addToDailyMenu", "Add to today's menu")}
          >
            {busy ? (
              <ActivityIndicator color={T.white} size="small" />
            ) : (
              <Feather name="plus" size={20} color={T.white} />
            )}
          </Pressable>
        )}
        <Pressable
          testID={`restaurant-menu-template-more-${dish.id}`}
          style={styles.iconHit}
          hitSlop={8}
          onPress={() => setMenuTarget({ kind: "template", dish })}
          accessibilityLabel={tx("common_more", "More")}
        >
          <Feather name="more-vertical" size={20} color={T.ink} />
        </Pressable>
      </View>
    );
  }

  return (
    <RestaurantShell
      title={tx("restaurant_dailyMenu", "Daily menu")}
      subtitle={
        menuDate ||
        tx("restaurant_dailyMenuSubtitle", "What customers can order today")
      }
      scroll={false}
      headerAction={
        <Pressable
          testID="restaurant-menu-create-cta"
          style={styles.headerPlus}
          onPress={openCreate}
          accessibilityLabel={tx("restaurant_createMenuItem", "Create menu item")}
          hitSlop={8}
        >
          <Feather name="plus" size={22} color={T.forest} />
        </Pressable>
      }
    >
      {loading ? (
        <ActivityIndicator color={T.accent} style={{ marginVertical: 24 }} />
      ) : (
        <SectionList
          sections={sections}
          keyExtractor={(row, index) =>
            "photos" in row && "defaultAvailable" in (row as DishModel)
              ? `t-${(row as DishModel).id}`
              : `i-${(row as DailyMenuItem).id}-${index}`
          }
          stickySectionHeadersEnabled={false}
          contentContainerStyle={styles.listContent}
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
          ListHeaderComponent={
            error ? <Text style={styles.err}>{error}</Text> : null
          }
          renderSectionHeader={({ section }) => (
            <View style={styles.sectionHead}>
              <Text style={styles.section}>
                {section.title} ({section.data.length})
              </Text>
            </View>
          )}
          renderSectionFooter={({ section }) => {
            if (section.data.length > 0) return null;
            if (section.kind === "today") {
              return (
                <Text style={styles.empty} testID="restaurant-menu-today-empty">
                  {tx("restaurant_emptyMenu", "No items on today's menu.")}
                </Text>
              );
            }
            return (
              <Text style={styles.empty} testID="restaurant-menu-templates-empty">
                {tx(
                  "restaurant_emptyTemplates",
                  "No dish templates yet. Tap + to create one.",
                )}
              </Text>
            );
          }}
          renderItem={({ item, section }) =>
            section.kind === "today"
              ? renderTodayRow(item as DailyMenuItem)
              : renderTemplateRow(item as DishModel)
          }
        />
      )}

      {/* Item / template overflow menu */}
      <Modal
        visible={!!menuTarget}
        transparent
        animationType="fade"
        onRequestClose={() => setMenuTarget(null)}
      >
        <Pressable style={styles.modalBackdrop} onPress={() => setMenuTarget(null)}>
          <Pressable style={styles.actionSheet} onPress={(e) => e.stopPropagation()}>
            {menuTarget?.kind === "item" ? (
              <>
                <Text style={styles.actionTitle} numberOfLines={1}>
                  {menuTarget.item.name}
                </Text>
                <Pressable
                  style={styles.actionRow}
                  testID={`restaurant-menu-edit-${menuTarget.item.id}`}
                  onPress={() => startEdit(menuTarget.item, "full")}
                >
                  <Text style={styles.actionText}>
                    {tx("restaurant_editItem", "Edit")}
                  </Text>
                </Pressable>
                <Pressable
                  style={styles.actionRow}
                  testID={`restaurant-menu-price-${menuTarget.item.id}`}
                  onPress={() => startEdit(menuTarget.item, "price")}
                >
                  <Text style={styles.actionText}>
                    {tx("restaurant_modifyPrice", "Modify price")}
                  </Text>
                </Pressable>
                <Pressable
                  style={styles.actionRow}
                  testID={`restaurant-menu-avail-${menuTarget.item.id}`}
                  onPress={() => startEdit(menuTarget.item, "availability")}
                >
                  <Text style={styles.actionText}>
                    {tx("restaurant_modifyAvailability", "Modify availability")}
                  </Text>
                </Pressable>
                <Pressable
                  style={styles.actionRow}
                  testID={`restaurant-menu-soldout-${menuTarget.item.id}`}
                  onPress={() => void toggleUnavailable(menuTarget.item)}
                >
                  <Text style={styles.actionText}>
                    {menuTarget.item.soldOut
                      ? tx("restaurant_restoreAvailability", "Restore availability")
                      : tx("restaurant_markUnavailable", "Mark unavailable")}
                  </Text>
                </Pressable>
                <Pressable
                  style={styles.actionRow}
                  testID={`restaurant-menu-remove-${menuTarget.item.id}`}
                  onPress={() => confirmRemove(menuTarget.item)}
                >
                  <Text style={[styles.actionText, styles.actionDanger]}>
                    {tx("restaurant_removeFromDailyMenu", "Remove from today's menu")}
                  </Text>
                </Pressable>
              </>
            ) : menuTarget?.kind === "template" ? (
              <>
                <Text style={styles.actionTitle} numberOfLines={1}>
                  {menuTarget.dish.name}
                </Text>
                <Pressable
                  style={styles.actionRow}
                  testID={`restaurant-menu-edit-template-${menuTarget.dish.id}`}
                  onPress={() => {
                    setMenuTarget(null);
                    router.push(
                      `/restaurant/owner/dishes?rid=${restaurantId}` as any,
                    );
                  }}
                >
                  <Text style={styles.actionText}>
                    {tx("restaurant_editTemplate", "Edit template")}
                  </Text>
                </Pressable>
                <Pressable
                  style={styles.actionRow}
                  testID={`restaurant-menu-delete-template-${menuTarget.dish.id}`}
                  onPress={() => confirmDeleteTemplate(menuTarget.dish)}
                >
                  <Text style={[styles.actionText, styles.actionDanger]}>
                    {tx("restaurant_deleteTemplate", "Delete template")}
                  </Text>
                </Pressable>
              </>
            ) : null}
            <Pressable
              style={[styles.actionRow, styles.actionCancel]}
              onPress={() => setMenuTarget(null)}
            >
              <Text style={styles.actionText}>{tx("common_cancel", "Cancel")}</Text>
            </Pressable>
          </Pressable>
        </Pressable>
      </Modal>

      {/* Edit item modal */}
      <Modal
        visible={!!editItem && !!editMode}
        transparent
        animationType="fade"
        onRequestClose={() => {
          setEditItem(null);
          setEditMode(null);
        }}
      >
        <Pressable
          style={styles.modalBackdrop}
          onPress={() => {
            setEditItem(null);
            setEditMode(null);
          }}
        >
          <Pressable style={styles.confirmSheet} onPress={(e) => e.stopPropagation()}>
            <Text style={styles.actionTitle}>
              {editMode === "price"
                ? tx("restaurant_modifyPrice", "Modify price")
                : editMode === "availability"
                  ? tx("restaurant_modifyAvailability", "Modify availability")
                  : tx("restaurant_editItem", "Edit")}
            </Text>
            {editMode === "full" || editMode === "price" ? (
              <>
                <Text style={styles.label}>{tx("restaurant_price", "Price")}</Text>
                <TextInput
                  value={editPrice}
                  onChangeText={setEditPrice}
                  keyboardType="decimal-pad"
                  style={styles.input}
                  testID="restaurant-menu-edit-price"
                />
              </>
            ) : null}
            {editMode === "full" || editMode === "availability" ? (
              <>
                <Text style={styles.label}>
                  {tx("restaurant_availabilityWindow", "Available today (HH:mm)")}
                </Text>
                <View style={styles.windowRow}>
                  <NativeTimeField
                    value={editFrom}
                    onChange={setEditFrom}
                    label={tx("restaurant_availableFrom", "From")}
                    testID="restaurant-menu-edit-from"
                    cancelLabel={tx("common_cancel", "Cancel")}
                    confirmLabel={tx("common_save", "Save")}
                  />
                  <NativeTimeField
                    value={editUntil}
                    onChange={setEditUntil}
                    label={tx("restaurant_availableUntil", "Until")}
                    testID="restaurant-menu-edit-until"
                    cancelLabel={tx("common_cancel", "Cancel")}
                    confirmLabel={tx("common_save", "Save")}
                  />
                </View>
                <Text style={styles.label}>{tx("restaurant_availableDays", "Available days")}</Text>
                <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>
                  {WEEKDAY_CHOICES.map((day) => {
                    const on = editWeekdays.includes(day.id);
                    const label = lang === "ht" ? day.ht : lang === "es" ? day.es : lang === "en" ? day.en : day.fr;
                    return (
                      <Pressable
                        key={day.id}
                        onPress={() =>
                          setEditWeekdays((prev) =>
                            prev.includes(day.id) ? prev.filter((d) => d !== day.id) : [...prev, day.id],
                          )
                        }
                        style={{
                          borderWidth: 1,
                          borderColor: on ? T.accent : T.border,
                          backgroundColor: on ? T.mint : T.white,
                          borderRadius: 16,
                          paddingHorizontal: 10,
                          paddingVertical: 6,
                        }}
                      >
                        <Text style={{ fontWeight: "700", color: T.text }}>{label}</Text>
                      </Pressable>
                    );
                  })}
                </View>
              </>
            ) : null}
            <View style={styles.rowActions}>
              <Pressable
                style={[styles.btnSecondary, styles.btnFlex]}
                onPress={() => {
                  setEditItem(null);
                  setEditMode(null);
                }}
              >
                <Text style={styles.btnSecondaryText}>
                  {tx("common_cancel", "Cancel")}
                </Text>
              </Pressable>
              <Pressable
                style={[
                  styles.btn,
                  styles.btnFlex,
                  patchingId === editItem?.id && styles.btnDisabled,
                ]}
                disabled={patchingId === editItem?.id}
                onPress={() => void saveEdit()}
                testID="restaurant-menu-save-edit"
              >
                {patchingId === editItem?.id ? (
                  <ActivityIndicator color={T.white} />
                ) : (
                  <Text style={styles.btnText}>{tx("common_save", "Save")}</Text>
                )}
              </Pressable>
            </View>
          </Pressable>
        </Pressable>
      </Modal>

      {/* Template publish confirmation */}
      <Modal
        visible={!!confirmDish}
        transparent
        animationType="fade"
        onRequestClose={() => setConfirmDish(null)}
      >
        <Pressable style={styles.modalBackdrop} onPress={() => setConfirmDish(null)}>
          <Pressable
            style={styles.confirmSheet}
            onPress={(e) => e.stopPropagation()}
            testID="restaurant-menu-template-confirm"
          >
            <Text style={styles.actionTitle}>
              {tx("restaurant_addTemplateConfirm", "Add to today's menu?")}
            </Text>
            <Text style={styles.confirmName}>{confirmDish?.name}</Text>
            <Text style={styles.label}>{tx("restaurant_price", "Price")}</Text>
            <TextInput
              value={confirmPrice}
              onChangeText={setConfirmPrice}
              keyboardType="decimal-pad"
              style={styles.input}
              testID="restaurant-menu-confirm-price"
            />
            <Text style={styles.metaHint}>
              {tx("restaurant_currency", "Currency")}: {confirmCurrency}
            </Text>
            <View style={styles.windowRow}>
              <NativeTimeField
                value={confirmFrom}
                onChange={setConfirmFrom}
                label={tx("restaurant_availableFrom", "From")}
                testID="restaurant-menu-confirm-from"
                cancelLabel={tx("common_cancel", "Cancel")}
                confirmLabel={tx("common_save", "Save")}
              />
              <NativeTimeField
                value={confirmUntil}
                onChange={setConfirmUntil}
                label={tx("restaurant_availableUntil", "Until")}
                testID="restaurant-menu-confirm-until"
                cancelLabel={tx("common_cancel", "Cancel")}
                confirmLabel={tx("common_save", "Save")}
              />
            </View>
            <Text style={styles.label}>{tx("restaurant_availableDays", "Available days")}</Text>
            <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8, marginBottom: 12 }}>
              {WEEKDAY_CHOICES.map((day) => {
                const on = confirmWeekdays.includes(day.id);
                const label = lang === "ht" ? day.ht : lang === "es" ? day.es : lang === "en" ? day.en : day.fr;
                return (
                  <Pressable
                    key={day.id}
                    onPress={() =>
                      setConfirmWeekdays((prev) =>
                        prev.includes(day.id) ? prev.filter((d) => d !== day.id) : [...prev, day.id],
                      )
                    }
                    style={{
                      borderWidth: 1,
                      borderColor: on ? T.accent : T.border,
                      backgroundColor: on ? T.mint : T.white,
                      borderRadius: 16,
                      paddingHorizontal: 10,
                      paddingVertical: 6,
                    }}
                  >
                    <Text style={{ fontWeight: "700", color: T.text }}>{label}</Text>
                  </Pressable>
                );
              })}
            </View>
            <View style={styles.rowActions}>
              <Pressable
                style={[styles.btnSecondary, styles.btnFlex]}
                onPress={() => setConfirmDish(null)}
              >
                <Text style={styles.btnSecondaryText}>
                  {tx("common_cancel", "Cancel")}
                </Text>
              </Pressable>
              <Pressable
                style={[
                  styles.btn,
                  styles.btnFlex,
                  savingId === confirmDish?.id && styles.btnDisabled,
                ]}
                disabled={savingId === confirmDish?.id}
                onPress={() => void publishTemplate()}
                testID="restaurant-menu-confirm-publish"
              >
                {savingId === confirmDish?.id ? (
                  <ActivityIndicator color={T.white} />
                ) : (
                  <Text style={styles.btnText}>
                    {tx("restaurant_publishMenuItem", "Publish to today's menu")}
                  </Text>
                )}
              </Pressable>
            </View>
          </Pressable>
        </Pressable>
      </Modal>
    </RestaurantShell>
  );
}

const styles = StyleSheet.create({
  listContent: { paddingHorizontal: 16, paddingBottom: 28 },
  sectionHead: { marginTop: 8, marginBottom: 6 },
  section: { fontSize: 15, fontWeight: "800", color: T.ink },
  empty: { fontSize: 13, color: T.muted, marginBottom: 12, lineHeight: 18 },
  row: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    backgroundColor: T.white,
    borderRadius: 14,
    padding: 10,
    marginBottom: 8,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: T.line,
    minHeight: 88,
  },
  thumb: {
    width: 72,
    height: 72,
    borderRadius: 12,
    backgroundColor: T.mintSoft,
  },
  thumbEmpty: { alignItems: "center", justifyContent: "center" },
  rowBody: { flex: 1, minWidth: 0 },
  rowTitle: { fontWeight: "800", color: T.ink, fontSize: 15 },
  rowMeta: { marginTop: 2, fontSize: 12, color: T.muted },
  rowStatus: { marginTop: 4, fontSize: 11, fontWeight: "800" },
  rowStatusOn: { color: "#039855" },
  rowStatusOff: { color: "#b91c1c" },
  onMenuBadge: {
    marginTop: 4,
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
  },
  onMenuText: { fontSize: 12, fontWeight: "800", color: "#039855" },
  iconHit: {
    width: 48,
    height: 48,
    alignItems: "center",
    justifyContent: "center",
  },
  iconHitDisabled: {
    width: 48,
    height: 48,
    alignItems: "center",
    justifyContent: "center",
    opacity: 0.9,
  },
  addCircle: {
    width: 48,
    height: 48,
    borderRadius: 24,
    backgroundColor: T.accent,
    alignItems: "center",
    justifyContent: "center",
  },
  headerPlus: {
    width: 48,
    height: 48,
    borderRadius: 24,
    backgroundColor: T.white,
    alignItems: "center",
    justifyContent: "center",
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: T.line,
  },
  label: {
    fontSize: 12,
    fontWeight: "700",
    color: T.ink,
    marginBottom: 4,
  },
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
  windowRow: {
    flexDirection: "row",
    alignItems: "flex-start",
    gap: 8,
    marginBottom: 8,
  },
  rowActions: {
    flexDirection: "row",
    gap: 8,
    marginTop: 10,
  },
  btn: {
    backgroundColor: T.accent,
    borderRadius: 14,
    minHeight: 48,
    paddingVertical: 12,
    alignItems: "center",
    justifyContent: "center",
  },
  btnDisabled: { opacity: 0.45 },
  btnFlex: { flex: 1 },
  btnSecondary: {
    backgroundColor: T.white,
    borderRadius: 14,
    minHeight: 48,
    paddingVertical: 12,
    alignItems: "center",
    justifyContent: "center",
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: T.line,
  },
  btnText: { color: T.white, fontWeight: "900", textAlign: "center" },
  btnSecondaryText: { color: T.ink, fontWeight: "800" },
  err: { color: "#b91c1c", marginBottom: 8 },
  modalBackdrop: {
    flex: 1,
    backgroundColor: "rgba(16,24,40,0.45)",
    justifyContent: "flex-end",
  },
  actionSheet: {
    backgroundColor: T.white,
    borderTopLeftRadius: 18,
    borderTopRightRadius: 18,
    padding: 12,
    paddingBottom: 24,
  },
  confirmSheet: {
    backgroundColor: T.white,
    borderTopLeftRadius: 18,
    borderTopRightRadius: 18,
    padding: 16,
    paddingBottom: 28,
  },
  actionTitle: {
    fontSize: 16,
    fontWeight: "800",
    color: T.ink,
    marginBottom: 8,
    paddingHorizontal: 8,
  },
  confirmName: {
    fontSize: 14,
    color: T.muted,
    marginBottom: 12,
    paddingHorizontal: 2,
  },
  metaHint: { fontSize: 12, color: T.muted, marginBottom: 10 },
  actionRow: {
    minHeight: 48,
    paddingHorizontal: 12,
    justifyContent: "center",
    borderRadius: 12,
  },
  actionCancel: { marginTop: 4, backgroundColor: T.mintSoft },
  actionText: { fontSize: 15, fontWeight: "700", color: T.ink },
  actionDanger: { color: "#b91c1c" },
});
