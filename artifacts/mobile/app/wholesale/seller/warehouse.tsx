/**
 * Multi-warehouse management V2 — contact, cover/logo, orange form.
 * Residential address is NOT used for selling.
 */
import { Feather } from "@expo/vector-icons";
import { useFocusEffect, useLocalSearchParams, useRouter } from "expo-router";
import React, { useCallback, useMemo, useState } from "react";
import { Image } from "expo-image";
import {
  ActivityIndicator,
  Alert,
  Pressable,
  StyleSheet,
  Text,
  View,
} from "react-native";
import { WarehouseForm, type WarehouseFormData } from "@/components/wholesale/WarehouseForm";
import { WholesaleGate } from "@/components/wholesale/WholesaleGate";
import { WholesaleShell } from "@/components/wholesale/WholesaleShell";
import { useAuth } from "@/context/AuthContext";
import { useLanguage } from "@/context/LanguageContext";
import { uploadWarehouseMedia } from "@/lib/warehouseImagePicker";
import {
  createWarehouse,
  fetchSellerStats,
  fetchWarehouseById,
  fetchWarehouses,
  patchWarehouse,
  type WholesaleSellerStats,
  type WholesaleWarehouse,
} from "@/lib/wholesaleApi";
import { wholesaleTheme as T } from "@/lib/wholesaleTheme";
import { useScreenText } from "@/hooks/useScreenText";

const ORANGE = "#FF7900";

function normalizeSavedPostal(country: string, postalCode?: string): string | null {
  const postal = String(postalCode ?? "").trim();
  if (!postal) return null;
  if (/^(haiti|haïti|ht)$/i.test(country.trim())) {
    return postal.replace(/^HT[\s-]*/i, "").replace(/[\s-]/g, "") || null;
  }
  return postal;
}

const emptyForm = (country = ""): WarehouseFormData => ({
  name: "",
  country,
  city: "",
  address: "",
  email: "",
  phone: "",
  logoUrl: "",
  coverImageUrl: "",
  description: "",
  photos: [],
  region: "",
  postalCode: "",
  latitude: "",
  longitude: "",
  placeId: "",
  addressSource: "manual",
  addressVisibility: "private",
  warehouseType: "private",
});

function warehouseToForm(w: WholesaleWarehouse): WarehouseFormData {
  return {
    name: w.name || "",
    country: w.country || "",
    city: w.city || "",
    address: w.address || "",
    email: w.email || "",
    phone: w.phone || "",
    logoUrl: w.logoUrl || "",
    coverImageUrl: w.coverImageUrl || "",
    description: w.description || "",
    photos: Array.isArray(w.photos) ? w.photos : [],
    region: w.region || "",
    postalCode: w.postalCode || "",
    latitude: w.latitude != null ? String(w.latitude) : "",
    longitude: w.longitude != null ? String(w.longitude) : "",
    placeId: w.placeId || "",
    addressSource: w.addressSource === "suggestion" ? "suggestion" : "manual",
    addressVisibility: w.addressVisibility === "public" ? "public" : "private",
    warehouseType: w.warehouseType === "commercial" ? "commercial" : "private",
  };
}

export default function WholesaleSellerWarehousesScreen() {
  const tr = useScreenText();
  const { token, user } = useAuth();
  const { t } = useLanguage();
  const router = useRouter();
  const params = useLocalSearchParams<{ new?: string; editId?: string }>();
  const [rows, setRows] = useState<WholesaleWarehouse[]>([]);
  const [stats, setStats] = useState<WholesaleSellerStats | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [mode, setMode] = useState<"list" | "create" | "edit">("list");
  const [editing, setEditing] = useState<WholesaleWarehouse | null>(null);
  const [formSeed, setFormSeed] = useState<WarehouseFormData>(emptyForm());
  const [isSaving, setIsSaving] = useState(false);

  const load = useCallback(async () => {
    if (!token) return;
    setLoading(true);
    setError(null);
    try {
      const [list, nextStats] = await Promise.all([
        fetchWarehouses({ mine: true, verified: false, limit: 50 }, { token }),
        fetchSellerStats({ token }).catch(() => null),
      ]);
      setRows(list);
      setStats(nextStats);
    } catch (e: any) {
      setError(e?.message || tr("Could not load. Try again."));
      // Do not fake zero stats on API errors.
      setStats(null);
    } finally {
      setLoading(false);
    }
  }, [token]);

  useFocusEffect(
    useCallback(() => {
      void load();
    }, [load]),
  );

  React.useEffect(() => {
    if (params.new === "1") {
      setEditing(null);
      setFormSeed(emptyForm(String(user?.country || "").trim()));
      setMode("create");
      return;
    }
    if (params.editId) {
      const id = Number(params.editId);
      const found = rows.find((w) => w.id === id);
      if (found) {
        setEditing(found);
        setFormSeed(warehouseToForm(found));
        setMode("edit");
        return;
      }
      if (!token || !Number.isFinite(id) || id <= 0) return;
      void fetchWarehouseById(id, { token })
        .then((row) => {
          setEditing(row);
          setFormSeed(warehouseToForm(row));
          setMode("edit");
        })
        .catch((e: unknown) => {
          setError(e instanceof Error ? e.message : tr("Warehouse not found"));
        });
    }
  }, [params.new, params.editId, rows, user?.country]);

  const openCreate = () => {
    setEditing(null);
    setFormSeed(emptyForm(String(user?.country || "").trim()));
    setMode("create");
    router.setParams({ new: "1", editId: undefined } as any);
  };

  const openEdit = (w: WholesaleWarehouse) => {
    setEditing(w);
    setFormSeed(warehouseToForm(w));
    setMode("edit");
    router.push({
      pathname: "/wholesale/seller/warehouse",
      params: { editId: String(w.id) },
    } as any);
  };

  const closeForm = () => {
    setMode("list");
    setEditing(null);
    router.setParams({ new: undefined, editId: undefined } as any);
  };

  const onPick = async (type: "logo" | "cover" | "gallery") => {
    if (!token) throw new Error("AUTH_REQUIRED");
    return uploadWarehouseMedia(token, type);
  };

  const reloadWarehouses = load;

  const onSave = async (data: WarehouseFormData) => {
    if (!token) throw new Error("AUTH_REQUIRED");
    if (isSaving) return;
    setIsSaving(true);
    const payload = {
      name: data.name,
      country: data.country,
      city: data.city,
      address: data.address,
      email: data.email,
      phone: data.phone,
      logoUrl: data.logoUrl || null,
      coverImageUrl: data.coverImageUrl || null,
      description: data.description || null,
      photos: data.photos,
      region: data.region?.trim() || null,
      postalCode: normalizeSavedPostal(data.country, data.postalCode),
      warehouseType: data.warehouseType === "commercial" ? "commercial" : "private",
      addressVisibility: data.addressVisibility === "public" ? "public" : "private",
      acceptsCustomers: data.addressVisibility === "public",
      // GPS never forced — coordinates stay optional.
      latitude: data.latitude ? Number(data.latitude) : null,
      longitude: data.longitude ? Number(data.longitude) : null,
      placeId: data.placeId || null,
      addressSource: data.addressSource || "manual",
    };
    try {
      const saved =
        mode === "edit" && editing
          ? await patchWarehouse(editing.id, payload, { token })
          : await createWarehouse(payload, { token });
      await reloadWarehouses();
      closeForm();
      const verifiedNow = String(saved?.verificationStatus || "").toLowerCase() === "verified";
      Alert.alert(
        verifiedNow
          ? t("wholesale_verified") || "Verified"
          : t("wholesale_submitted") || "Submitted",
        verifiedNow
          ? t("wholesale_warehouseVerifiedBody") ||
              "Depot approved. You can add products right away."
          : t("wholesale_warehouseSubmittedBody") ||
              "Warehouse saved. Publication stays blocked until verification completes.",
      );
    } catch (error) {
      const message =
        error instanceof Error
          ? error.message
          : t("wholesale_saveFailed") || "Save failed";
      setError(message);
      throw error;
    } finally {
      setIsSaving(false);
    }
  };

  const statusColor = (s: string) => {
    if (s === "verified") return "#15803D";
    if (s === "rejected") return T.danger;
    return ORANGE;
  };

  const statusLabel = (s: string) => {
    if (s === "verified") return t("wholesale_verified") || "Verified";
    if (s === "rejected") return t("wholesale_rejected") || "Rejected";
    if (s === "under_review" || s === "pending") return t("wholesale_underReview") || "Under review";
    return s;
  };

  const homeCountry = String(user?.country || "").trim() || tr("your profile");
  const noteText = /haiti/i.test(homeCountry)
    ? t("wholesale_sellCountryHintHt") ||
      `Your home address (${homeCountry}) is not a sellable depot. Add a verified warehouse in Haiti (or another country) to publish products there.`
    : t("wholesale_sellCountryHint") ||
      `Your residential country (${homeCountry}) is not used for selling. Add a verified warehouse in each sell country.`;

  const formInitial = useMemo(() => {
    if (mode === "edit" && editing) return warehouseToForm(editing);
    return {
      ...formSeed,
      country: formSeed.country || String(user?.country || "Haiti"),
    };
  }, [mode, editing, formSeed, user?.country]);

  return (
    <WholesaleGate>
      <WholesaleShell
        title={t("wholesale_myWarehouses") || "My warehouses"}
        subtitle={t("wholesale_myDepotSubtitle") || "Separate from your home address · multi-country depots"}
        showHeaderSell={false}
        scroll={mode === "list"}
        backHref="/wholesale/seller"
        onBackPress={() => {
          if (mode !== "list") {
            closeForm();
            return true;
          }
          return false;
        }}
        headerRight={
          <Pressable
            style={styles.addBtn}
            onPress={() => {
              if (mode !== "list") closeForm();
              else openCreate();
            }}
            testID="wholesale-add-warehouse"
          >
            <Feather name={mode !== "list" ? "x" : "plus"} size={14} color={ORANGE} />
            <Text style={styles.addBtnText}>
              {mode !== "list" ? t("common_cancel") || "Close" : t("wholesale_addWarehouse") || "Add"}
            </Text>
          </Pressable>
        }
      >
        {mode === "list" ? (
          <>
            <View style={styles.statsRow}>
              <View style={styles.statCard}>
                <Text style={styles.statValue}>
                  {stats ? `${stats.warehouses.verified}/${stats.warehouses.total}` : "—"}
                </Text>
                <Text style={styles.statLabel}>{t("wholesale_verified") || "Verified"}</Text>
              </View>
              <View style={styles.statCard}>
                <Text style={styles.statValue}>
                  {stats
                    ? stats.warehouses.pending ??
                      Math.max(0, stats.warehouses.total - stats.warehouses.verified)
                    : "—"}
                </Text>
                <Text style={styles.statLabel}>{t("wholesale_underReview") || "Under review"}</Text>
              </View>
            </View>

            <View style={styles.note}>
              <Feather name="info" size={14} color={ORANGE} />
              <Text style={styles.noteText}>{noteText}</Text>
            </View>
          </>
        ) : null}

        {mode !== "list" ? (
          <WarehouseForm
            key={mode === "edit" && editing ? editing.id : "new"}
            initial={formInitial}
            orange={ORANGE}
            t={(key) => t(key) || key}
            onSave={onSave}
            onPick={onPick}
            onCancel={closeForm}
            confirmCountryChange={mode === "edit"}
            draftUserId={user?.id}
            draftSlot={mode === "edit" && editing ? `edit-${editing.id}` : "create"}
          />
        ) : loading ? (
          <ActivityIndicator color={ORANGE} style={{ marginTop: 24 }} />
        ) : error ? (
          <Text style={styles.error}>{error}</Text>
        ) : rows.length === 0 ? (
          <View style={styles.empty} testID="wholesale-warehouses-empty">
            <Feather name="home" size={28} color={ORANGE} />
            <Text style={styles.emptyTitle}>{t("wholesale_noWarehousesYet") || "No warehouses yet"}</Text>
            <Text style={styles.emptyBody}>
              {t("wholesale_noWarehousesBody") ||
                "Add a depot in each country where you sell. Publish is blocked until that depot is verified."}
            </Text>
            <Pressable
              style={styles.emptyCta}
              onPress={openCreate}
              testID="wholesale-warehouses-empty-add"
            >
              <Feather name="plus" size={16} color="#FFFFFF" />
              <Text style={styles.emptyCtaText}>{t("wholesale_addWarehouse") || "Add warehouse"}</Text>
            </Pressable>
          </View>
        ) : (
          <View style={styles.list}>
            {rows.map((w) => (
              <Pressable
                key={w.id}
                style={styles.card}
                testID={`wholesale-warehouse-${w.id}`}
                onPress={() => openEdit(w)}
              >
                <View style={styles.coverWrap}>
                  {w.coverImageUrl ? (
                    <Image
                      recyclingKey={`wh-cover-${w.id}`}
                      source={{ uri: w.coverImageUrl }}
                      style={styles.cover}
                      contentFit="cover"
                      cachePolicy="memory-disk"
                      testID={`wholesale-warehouse-cover-${w.id}`}
                    />
                  ) : (
                    <View
                      style={[styles.cover, styles.coverEmpty]}
                      testID={`wholesale-warehouse-cover-empty-${w.id}`}
                    />
                  )}
                </View>
                {w.logoUrl ? (
                  <Image
                    recyclingKey={`wh-logo-${w.id}`}
                    source={{ uri: w.logoUrl }}
                    style={styles.logo}
                    contentFit="cover"
                    cachePolicy="memory-disk"
                    testID={`wholesale-warehouse-logo-${w.id}`}
                  />
                ) : (
                  <View
                    style={[styles.logo, styles.logoEmpty]}
                    testID={`wholesale-warehouse-logo-empty-${w.id}`}
                  >
                    <Feather name="home" size={22} color="#B0B0B0" />
                  </View>
                )}
                <View style={styles.cardTop}>
                  <Text style={styles.cardTitle}>{w.name}</Text>
                  <View style={[styles.badge, { backgroundColor: statusColor(w.verificationStatus) + "22" }]}>
                    <Text style={[styles.badgeText, { color: statusColor(w.verificationStatus) }]}>
                      {statusLabel(w.verificationStatus)}
                    </Text>
                  </View>
                </View>
                <Text style={styles.meta}>
                  {w.city}
                  {w.region ? `, ${w.region}` : ""} · {w.country}
                </Text>
                {w.address ? <Text style={styles.meta}>{w.address}</Text> : null}
                {w.email ? <Text style={styles.meta}>{w.email}</Text> : null}
                {w.phone ? <Text style={styles.meta}>{w.phone}</Text> : null}
                {w.verificationStatus === "rejected" && w.rejectionReason ? (
                  <Text style={styles.reject}>{w.rejectionReason}</Text>
                ) : null}
                <Pressable
                  style={styles.editLink}
                  onPress={() => openEdit(w)}
                  testID={`wholesale-edit-warehouse-${w.id}`}
                >
                  <Feather name="edit-2" size={12} color={ORANGE} />
                  <Text style={styles.editLinkText}>{t("wholesale_editWarehouse") || "Edit"}</Text>
                </Pressable>
              </Pressable>
            ))}
          </View>
        )}
      </WholesaleShell>
    </WholesaleGate>
  );
}

const styles = StyleSheet.create({
  addBtn: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
    backgroundColor: "#FFE8D6",
    paddingHorizontal: 10,
    paddingVertical: 7,
    borderRadius: 999,
    minHeight: 36,
  },
  addBtnText: { fontSize: 12, fontWeight: "800", color: ORANGE },
  statsRow: { flexDirection: "row", gap: 10, marginBottom: 12 },
  statCard: {
    flex: 1,
    backgroundColor: "#FFFFFF",
    borderRadius: 12,
    padding: 12,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: "rgba(0,0,0,0.08)",
  },
  statValue: { fontSize: 18, fontWeight: "800", color: "#222222" },
  statLabel: { marginTop: 4, fontSize: 11, fontWeight: "600", color: "#8C8C8C" },
  note: {
    flexDirection: "row",
    gap: 8,
    backgroundColor: "#FFE8D6",
    borderRadius: 12,
    padding: 12,
    marginBottom: 14,
  },
  noteText: { flex: 1, fontSize: 12, color: "#E85F00", lineHeight: 17, fontWeight: "600" },
  list: { gap: 10 },
  card: {
    backgroundColor: "#FFFFFF",
    borderRadius: 12,
    padding: 14,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: "rgba(0,0,0,0.08)",
  },
  coverWrap: { marginHorizontal: -14, marginTop: -14, marginBottom: 0, overflow: "hidden", borderTopLeftRadius: 12, borderTopRightRadius: 12 },
  cover: { width: "100%", height: 120, backgroundColor: "#EEEEEE" },
  coverEmpty: { backgroundColor: "#E8E8E8" },
  logo: {
    width: 56,
    height: 56,
    borderRadius: 28,
    borderWidth: 3,
    borderColor: "#FFFFFF",
    marginTop: -28,
    marginLeft: 2,
    marginBottom: 8,
    backgroundColor: "#EEEEEE",
  },
  logoEmpty: { alignItems: "center", justifyContent: "center", backgroundColor: "#F0F0F0" },
  cardTop: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 8 },
  cardTitle: { flex: 1, fontSize: 16, fontWeight: "800", color: "#222222" },
  badge: { paddingHorizontal: 8, paddingVertical: 3, borderRadius: 6 },
  badgeText: { fontSize: 10, fontWeight: "800", textTransform: "uppercase" },
  meta: { marginTop: 4, fontSize: 13, color: "#8C8C8C" },
  reject: { marginTop: 8, fontSize: 12, color: T.danger, fontWeight: "600" },
  editLink: { marginTop: 10, flexDirection: "row", alignItems: "center", gap: 6, minHeight: 36 },
  editLinkText: { color: ORANGE, fontWeight: "700", fontSize: 12 },
  empty: {
    alignItems: "center",
    paddingVertical: 36,
    paddingHorizontal: 16,
    borderWidth: 1,
    borderStyle: "dashed",
    borderColor: "rgba(0,0,0,0.08)",
    borderRadius: 16,
    backgroundColor: "#FFFFFF",
  },
  emptyTitle: { marginTop: 10, fontSize: 15, fontWeight: "800", color: "#222222" },
  emptyBody: { marginTop: 6, fontSize: 13, color: "#8C8C8C", textAlign: "center", lineHeight: 18 },
  emptyCta: {
    marginTop: 16,
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    backgroundColor: ORANGE,
    paddingHorizontal: 18,
    paddingVertical: 12,
    borderRadius: 12,
    minHeight: 40,
  },
  emptyCtaText: { color: "#FFFFFF", fontWeight: "800", fontSize: 14 },
  error: { color: T.danger, marginTop: 16, fontWeight: "600" },
});
