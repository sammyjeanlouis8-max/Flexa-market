/**
 * Native Address Book — list / add / edit / delete / default via /api/me/addresses
 */
import { Feather } from "@expo/vector-icons";
import { LinearGradient } from "expo-linear-gradient";
import { useFocusEffect, useLocalSearchParams, useRouter } from "expo-router";
import React, { useCallback, useMemo, useState } from "react";
import {
  ActivityIndicator,
  Alert,
  FlatList,
  Modal,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useAuth } from "@/context/AuthContext";
import { StreetAddressInput } from "@/components/StreetAddressInput";
import { SUPPORTED_COUNTRIES, COUNTRY_FLAGS } from "@/lib/countries";
import {
  createAddress,
  deleteAddress,
  listAddresses,
  setDefaultAddress,
  updateAddress,
  validateAddressInput,
  type AddressInput,
  type AddressKind,
  type UserAddress,
} from "@/lib/addressesApi";

const FOREST = "#146C43";
const FOREST_DARK = "#0F5434";
const MINT = "#ECFDF5";
const ORANGE = "#F97316";

const COUNTRIES = [...SUPPORTED_COUNTRIES, "France", "Spain", "Martinique", "Guadeloupe", "Cuba"].map(code => ({ code, label: code + " " + (COUNTRY_FLAGS[code] || "") }));

const emptyForm = (countryHint?: string, kind: AddressKind = "delivery"): AddressInput => ({
  kind,
  label: kind === "ship_from" ? "Warehouse / Depot" : "Home",
  fullName: "",
  phone: "",
  street: "",
  apartment: "",
  city: "",
  region: "",
  postalCode: "",
  country: countryHint || (kind === "delivery" ? "Haiti" : ""),
  isDefault: false,
});

export default function AddressesScreen() {
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const { kind: kindParam } = useLocalSearchParams<{ kind?: string }>();
  const addressKind: AddressKind =
    kindParam === "ship_from" ? "ship_from" : "delivery";
  const screenTitle =
    addressKind === "ship_from" ? "Warehouses / Depots" : "Addresses";
  const { token, user, isLoading: authLoading } = useAuth();
  const [rows, setRows] = useState<UserAddress[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [refreshing, setRefreshing] = useState(false);
  const [editorOpen, setEditorOpen] = useState(false);
  const [editingId, setEditingId] = useState<number | null>(null);
  const [form, setForm] = useState<AddressInput>(
    emptyForm(user?.country, addressKind),
  );
  const [saving, setSaving] = useState(false);

  const load = useCallback(
    async (mode: "initial" | "refresh" = "initial") => {
      if (!token) return;
      if (mode === "refresh") setRefreshing(true);
      else setError(null);
      try {
        const data = await listAddresses({ token }, addressKind);
        setRows(data.addresses);
        setError(null);
      } catch (e) {
        setError(e instanceof Error ? e.message : "Could not load addresses");
        setRows((prev) => prev ?? []);
      } finally {
        setRefreshing(false);
      }
    },
    [token, addressKind],
  );

  useFocusEffect(
    useCallback(() => {
      if (!authLoading && !token) {
        router.replace("/auth/login");
        return;
      }
      if (token) void load("initial");
    }, [authLoading, token, router, load]),
  );

  const openCreate = () => {
    setEditingId(null);
    setForm(emptyForm(user?.country, addressKind));
    setEditorOpen(true);
  };

  const openEdit = (a: UserAddress) => {
    setEditingId(a.id);
    setForm({
      kind: (a.kind as AddressKind) || addressKind,
      label: a.label ?? (addressKind === "ship_from" ? "Warehouse / Depot" : "Home"),
      fullName: a.fullName,
      phone: a.phone,
      email: a.email ?? null,
      street: a.street,
      apartment: a.apartment ?? "",
      city: a.city,
      region: a.region,
      postalCode: a.postalCode ?? "",
      country: a.country,
      isDefault: a.isDefault,
    });
    setEditorOpen(true);
  };

  const onSave = async () => {
    if (!token) return;
    const err = validateAddressInput(form);
    if (err) {
      Alert.alert("Check address", err);
      return;
    }
    setSaving(true);
    try {
      if (editingId != null) {
        await updateAddress(editingId, form, { token });
      } else {
        await createAddress(form, { token });
      }
      setEditorOpen(false);
      await load("refresh");
    } catch (e) {
      Alert.alert("Save failed", e instanceof Error ? e.message : "Could not save");
    } finally {
      setSaving(false);
    }
  };

  const onDelete = (a: UserAddress) => {
    Alert.alert("Delete address", `Remove “${a.label || a.fullName}”?`, [
      { text: "Cancel", style: "cancel" },
      {
        text: "Delete",
        style: "destructive",
        onPress: async () => {
          if (!token) return;
          try {
            await deleteAddress(a.id, { token });
            await load("refresh");
          } catch (e) {
            Alert.alert("Delete failed", e instanceof Error ? e.message : "Error");
          }
        },
      },
    ]);
  };

  const onSetDefault = async (a: UserAddress) => {
    if (!token || a.isDefault) return;
    try {
      await setDefaultAddress(a.id, { token });
      await load("refresh");
    } catch (e) {
      Alert.alert("Default failed", e instanceof Error ? e.message : "Error");
    }
  };

  const setField = <K extends keyof AddressInput>(key: K, value: AddressInput[K]) => {
    setForm((prev) => ({ ...prev, [key]: value }));
  };

  const savedCount = rows?.length ?? 0;
  const defaultCount = useMemo(
    () => (rows ?? []).filter((a) => a.isDefault).length,
    [rows],
  );

  const goBack = () => {
    if (router.canGoBack()) router.back();
    else router.replace("/settings");
  };

  const heroHint =
    addressKind === "ship_from"
      ? "Pickup and ship-from locations for your listings."
      : "Saved on your account — reused automatically at checkout.";

  const listHeader = (
    <>
      <LinearGradient
        colors={[FOREST, FOREST_DARK]}
        start={{ x: 0, y: 0 }}
        end={{ x: 1, y: 1 }}
        style={[styles.hero, { paddingTop: insets.top + 10 }]}
      >
        <View style={styles.heroTop}>
          <Pressable hitSlop={4} testID="auto-addresses-48dc0538" style={styles.heroBack} onPress={goBack}>
            <Feather name="arrow-left" size={22} color="#FFFFFF" />
          </Pressable>
          <Pressable hitSlop={4} testID="auto-addresses-0fd1905d" style={styles.heroAdd} onPress={openCreate}>
            <Feather name="plus" size={20} color="#FFFFFF" />
          </Pressable>
        </View>
        <Text style={styles.heroEyebrow}>
          {addressKind === "ship_from" ? "Selling" : "Account"}
        </Text>
        <Text style={styles.heroTitle}>{screenTitle}</Text>
        <Text style={styles.heroHint}>{heroHint}</Text>
        {rows != null && savedCount > 0 ? (
          <View style={styles.heroStats}>
            <View style={styles.heroStatTile}>
              <Text style={styles.heroStatValue}>{savedCount}</Text>
              <Text style={styles.heroStatLabel}>Saved</Text>
            </View>
            <View style={styles.heroStatTile}>
              <Text style={styles.heroStatValue}>{defaultCount}</Text>
              <Text style={styles.heroStatLabel}>Default</Text>
            </View>
          </View>
        ) : null}
      </LinearGradient>
      {error ? (
        <View style={styles.bodyPad}>
          <Text style={styles.error}>{error}</Text>
        </View>
      ) : null}
    </>
  );

  return (
    <View style={styles.root}>
      <FlatList
        data={rows ?? []}
        keyExtractor={(item) => String(item.id)}
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={() => void load("refresh")}
            tintColor={ORANGE}
          />
        }
        contentContainerStyle={{
          paddingBottom: insets.bottom + 24,
          flexGrow: rows?.length ? undefined : 1,
        }}
        ListHeaderComponent={listHeader}
        ListEmptyComponent={
          rows === null && !error ? (
            <View style={styles.loadingWrap}>
              <ActivityIndicator color={ORANGE} />
            </View>
          ) : (
            <View style={styles.emptyCard}>
              <View style={styles.emptyIcon}>
                <Feather name="map-pin" size={28} color={FOREST} />
              </View>
              <Text style={styles.emptyTitle}>No addresses yet</Text>
              <Text style={styles.empty}>
                {addressKind === "ship_from"
                  ? "Add a warehouse or depot so buyers know where items ship from."
                  : "Add a delivery address for faster checkout on every order."}
              </Text>
              <Pressable style={styles.emptyBtn} onPress={openCreate}>
                <Feather name="plus" size={18} color="#fff" />
                <Text style={styles.emptyBtnText}>Add address</Text>
              </Pressable>
            </View>
          )
        }
        renderItem={({ item }) => (
            <View style={[styles.card, item.isDefault && styles.cardDefault]}>
              <View style={styles.cardTop}>
                <Text style={styles.cardLabel}>{item.label || "Address"}</Text>
                {item.isDefault ? (
                  <View style={styles.defaultBadge}>
                    <Feather name="star" size={10} color={FOREST_DARK} />
                    <Text style={styles.defaultBadgeText}>Default</Text>
                  </View>
                ) : null}
              </View>
              <Text style={styles.cardName}>{item.fullName}</Text>
              <Text style={styles.cardLine}>{item.street}</Text>
              {item.apartment ? <Text style={styles.cardLine}>{item.apartment}</Text> : null}
              <Text style={styles.cardLine}>
                {item.city}, {item.region}
                {item.postalCode ? ` ${item.postalCode}` : ""}
              </Text>
              <Text style={styles.cardLine}>{item.country}</Text>
              <Text style={styles.cardPhone}>{item.phone}</Text>
              <View style={styles.cardActions}>
                {!item.isDefault ? (
                  <Pressable testID="auto-addresses-b367e7b2" onPress={() => void onSetDefault(item)}>
                    <Text style={styles.link}>Set default</Text>
                  </Pressable>
                ) : (
                  <View />
                )}
                <View style={styles.cardActionsRight}>
                  <Pressable testID="auto-addresses-f5d97d29" onPress={() => openEdit(item)}>
                    <Text style={styles.link}>Edit</Text>
                  </Pressable>
                  <Pressable testID="auto-addresses-83c07d6e" onPress={() => onDelete(item)}>
                    <Text style={[styles.link, { color: "#B91C1C" }]}>Delete</Text>
                  </Pressable>
                </View>
              </View>
            </View>
          )}
        style={styles.list}
      />

      <Modal visible={editorOpen} animationType="slide" onRequestClose={() => setEditorOpen(false)}>
        <View style={[styles.modalRoot, { paddingTop: insets.top + 8, paddingBottom: insets.bottom + 16 }]}>
          <View style={styles.topBar}>
            <Pressable hitSlop={4} testID="auto-addresses-56a913d4" style={styles.back} onPress={() => setEditorOpen(false)}>
              <Feather name="x" size={22} color="#0F172A" />
            </Pressable>
            <Text style={styles.title}>{editingId ? "Edit address" : "Add address"}</Text>
            <View style={{ width: 40 }} />
          </View>
          <ScrollView keyboardShouldPersistTaps="handled">
            <Text style={styles.fieldLabel}>Country</Text>
            <ScrollView horizontal showsHorizontalScrollIndicator={false} keyboardShouldPersistTaps="handled">
            <View style={styles.countryRow}>
              {(addressKind === "ship_from" && user?.country ? [{ code: user.country, label: user.country }] : COUNTRIES).map(c => (
                <Pressable testID="auto-addresses-1bc6a839" key={c.code} style={[styles.countryChip, form.country === c.code && styles.countryChipOn]}
                  onPress={() => setForm(prev => prev.country === c.code ? prev : { ...prev, country: c.code, street: "", apartment: "", city: "", region: "", postalCode: "" })}>
                  <Text style={[styles.countryChipText, form.country === c.code && styles.countryChipTextOn]}>{c.label}</Text>
                </Pressable>
              ))}
            </View>
            </ScrollView>
            {(
              [
                ["label", "Label", "Home"],
                ["fullName", "Full name", "Jean Pierre"],
                ["phone", "Phone", "+509..."],
                ["street", "Street", "Street address"],
                ["apartment", "Apartment (optional)", "Apt / floor"],
                ["city", "City", "Port-au-Prince"],
                ["region", "State / region", "Ouest"],
                ["postalCode", "Postal code", "HT6110"],
              ] as const
            ).map(([key, label, placeholder]) => (
              <View key={key} style={styles.field}>
                <Text style={styles.fieldLabel}>{label}</Text>
                {key === "street" ? <StreetAddressInput value={form.street} country={form.country} token={token}
                  disabled={saving} onChange={v => setField("street", v)}
                  onSelect={a => setForm(prev => ({ ...prev, street: a.street, city: a.city, region: a.region, postalCode: a.postalCode }))} />
                  : <TextInput
                  style={styles.input}
                  value={String(form[key] ?? "")}
                  placeholder={placeholder}
                  placeholderTextColor="#94A3B8"
                  onChangeText={(v) => setField(key, v)}
                  autoCapitalize={key === "phone" ? "none" : "words"}
                  keyboardType={key === "phone" ? "phone-pad" : "default"}
                />}
              </View>
            ))}
            <Pressable testID="auto-addresses-43add42f"
              style={styles.checkRow}
              onPress={() => setField("isDefault", !form.isDefault)}
            >
              <Feather
                name={form.isDefault ? "check-square" : "square"}
                size={20}
                color={form.isDefault ? FOREST : "#94A3B8"}
              />
              <Text style={styles.checkText}>Set as default delivery address</Text>
            </Pressable>
            <Pressable testID="auto-addresses-28947f4b"
              style={[styles.saveBtn, saving && { opacity: 0.7 }]}
              onPress={() => void onSave()}
              disabled={saving}
            >
              {saving ? (
                <ActivityIndicator color="#fff" />
              ) : (
                <Text style={styles.saveBtnText}>Save address</Text>
              )}
            </Pressable>
          </ScrollView>
        </View>
      </Modal>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: "#F8FAFC" },
  modalRoot: { flex: 1, backgroundColor: "#F8FAFC", paddingHorizontal: 16 },
  list: { paddingHorizontal: 16 },
  hero: {
    paddingHorizontal: 16,
    paddingBottom: 18,
    marginHorizontal: -16,
    marginBottom: 14,
    borderBottomLeftRadius: 16,
    borderBottomRightRadius: 16,
  },
  heroTop: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    marginBottom: 8,
  },
  heroBack: {
    width: 40,
    height: 40,
    borderRadius: 20,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: "rgba(255,255,255,0.18)",
  },
  heroAdd: {
    width: 40,
    height: 40,
    borderRadius: 20,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: ORANGE,
  },
  heroEyebrow: {
    fontSize: 11,
    fontWeight: "800",
    color: "rgba(255,255,255,0.75)",
    letterSpacing: 0.8,
    textTransform: "uppercase",
  },
  heroTitle: { fontSize: 22, fontWeight: "900", color: "#FFFFFF", marginTop: 4 },
  heroHint: { fontSize: 13, color: "rgba(255,255,255,0.88)", marginTop: 6, lineHeight: 18 },
  heroStats: { flexDirection: "row", gap: 8, marginTop: 14 },
  heroStatTile: {
    flex: 1,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: "rgba(255,255,255,0.22)",
    backgroundColor: "rgba(255,255,255,0.12)",
    paddingVertical: 10,
    alignItems: "center",
  },
  heroStatValue: { fontSize: 18, fontWeight: "900", color: "#FFFFFF" },
  heroStatLabel: { fontSize: 11, fontWeight: "700", color: "rgba(255,255,255,0.85)", marginTop: 2 },
  bodyPad: { marginBottom: 8 },
  topBar: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    marginBottom: 12,
  },
  back: {
    width: 40,
    height: 40,
    borderRadius: 20,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: "#FFFFFF",
    borderWidth: 1,
    borderColor: "#E2E8F0",
  },
  title: { fontSize: 18, fontWeight: "800", color: "#0F172A" },
  error: { color: "#B91C1C", fontWeight: "600" },
  loadingWrap: { paddingVertical: 48, alignItems: "center" },
  emptyCard: {
    backgroundColor: "#FFFFFF",
    borderRadius: 16,
    borderWidth: 1,
    borderColor: "#D1FAE5",
    padding: 24,
    alignItems: "center",
    marginTop: 4,
  },
  emptyIcon: {
    width: 56,
    height: 56,
    borderRadius: 28,
    backgroundColor: MINT,
    alignItems: "center",
    justifyContent: "center",
    marginBottom: 12,
  },
  emptyTitle: { fontSize: 17, fontWeight: "800", color: "#0F172A", marginBottom: 6 },
  empty: { textAlign: "center", color: "#64748B", lineHeight: 20, fontSize: 14 },
  emptyBtn: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    marginTop: 16,
    backgroundColor: FOREST,
    paddingHorizontal: 18,
    paddingVertical: 12,
    borderRadius: 999,
  },
  emptyBtnText: { color: "#fff", fontWeight: "800", fontSize: 15 },
  card: {
    backgroundColor: "#FFFFFF",
    borderRadius: 16,
    borderWidth: 1,
    borderColor: "#E2E8F0",
    padding: 14,
    marginBottom: 10,
  },
  cardDefault: {
    borderColor: "#A7F3D0",
    borderWidth: 2,
    backgroundColor: MINT,
  },
  cardTop: { flexDirection: "row", alignItems: "center", justifyContent: "space-between" },
  cardLabel: { fontSize: 12, fontWeight: "700", color: "#94A3B8" },
  defaultBadge: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
    backgroundColor: "#D1FAE5",
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 999,
  },
  defaultBadgeText: { color: FOREST_DARK, fontSize: 11, fontWeight: "800" },
  cardName: { fontSize: 16, fontWeight: "800", color: "#0F172A", marginTop: 4 },
  cardLine: { color: "#475569", marginTop: 2, fontSize: 14 },
  cardPhone: { color: "#0F172A", marginTop: 6, fontWeight: "600" },
  cardActions: {
    flexDirection: "row",
    justifyContent: "space-between",
    marginTop: 12,
    alignItems: "center",
  },
  cardActionsRight: { flexDirection: "row", gap: 16 },
  link: { color: FOREST, fontWeight: "700", fontSize: 14 },
  field: { marginBottom: 12 },
  fieldLabel: {
    fontSize: 12,
    fontWeight: "700",
    color: "#94A3B8",
    marginBottom: 6,
  },
  input: {
    height: 48,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: "#E2E8F0",
    backgroundColor: "#FFFFFF",
    paddingHorizontal: 14,
    color: "#0F172A",
    fontSize: 15,
  },
  countryRow: { flexDirection: "row", flexWrap: "wrap", gap: 8, marginBottom: 14 },
  countryChip: {
    paddingHorizontal: 12,
    paddingVertical: 10,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: "#E2E8F0",
    backgroundColor: "#FFFFFF",
  },
  countryChipOn: { borderColor: FOREST, backgroundColor: MINT },
  countryChipText: { fontWeight: "700", color: "#64748B", fontSize: 13 },
  countryChipTextOn: { color: FOREST_DARK },
  checkRow: { flexDirection: "row", alignItems: "center", gap: 10, marginBottom: 16 },
  checkText: { color: "#0F172A", fontWeight: "600" },
  saveBtn: {
    height: 52,
    borderRadius: 999,
    backgroundColor: ORANGE,
    alignItems: "center",
    justifyContent: "center",
    marginBottom: 24,
  },
  saveBtnText: { color: "#fff", fontWeight: "800", fontSize: 16 },
});
