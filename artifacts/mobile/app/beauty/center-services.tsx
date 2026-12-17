import { LinearGradient } from "expo-linear-gradient";
import { useFocusEffect, useLocalSearchParams, useRouter } from "expo-router";
import React, { useCallback, useMemo, useState } from "react";
import {
  ActivityIndicator,
  Alert,
  Image,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";
import { BeautyShell } from "@/components/beauty/BeautyShell";
import { NativePhotoField } from "@/components/media/NativePhotoField";
import { OwnerManageBar } from "@/components/owner/OwnerManageBar";
import { useAuth } from "@/context/AuthContext";
import { useLanguage } from "@/context/LanguageContext";
import {
  createBeautyService,
  deleteBeautyService,
  fetchMyBeautyBusiness,
  formatBeautyMoney,
  publishBeautyService,
  unpublishBeautyService,
  updateBeautyService,
  type BeautyService,
} from "@/lib/beautyApi";
import { isHttpsImageUrl } from "@/lib/nativePhotoPicker";
import { beautyTheme as T } from "@/lib/beautyTheme";

const FOREST = "#146C43";
const FOREST_DARK = "#0F5434";
const MINT = "#ECFDF5";
const ORANGE = "#F97316";

export default function BeautyCenterServicesScreen() {
  const { t, tx } = useLanguage();
  const { token } = useAuth();
  const router = useRouter();
  const params = useLocalSearchParams<{ businessId?: string }>();
  const businessId = Number(params.businessId);

  const [services, setServices] = useState<BeautyService[]>([]);
  const [currency, setCurrency] = useState("USD");
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [name, setName] = useState("");
  const [price, setPrice] = useState("");
  const [duration, setDuration] = useState("60");
  const [imageUrls, setImageUrls] = useState<string[]>([]);
  const [imageError, setImageError] = useState(false);
  const [saving, setSaving] = useState(false);
  const [editingId, setEditingId] = useState<number | null>(null);
  const [editImages, setEditImages] = useState<string[]>([]);
  const [editImageError, setEditImageError] = useState(false);
  const [editName, setEditName] = useState("");
  const [editPrice, setEditPrice] = useState("");
  const [editDuration, setEditDuration] = useState("60");
  const [editDescription, setEditDescription] = useState("");
  const [busyId, setBusyId] = useState<number | null>(null);

  const load = useCallback(async () => {
    if (!Number.isFinite(businessId) || businessId <= 0) {
      setError(t("beauty_notFound"));
      return;
    }
    setError(null);
    const data = await fetchMyBeautyBusiness(businessId, { token });
    setServices((data.services || []).filter((s) => s.status !== "deleted"));
    setCurrency(data.business.currency || "USD");
  }, [businessId, token, t]);

  useFocusEffect(
    useCallback(() => {
      setLoading(true);
      void load()
        .catch((e: Error) => setError(e.message || t("beauty_loadError")))
        .finally(() => setLoading(false));
    }, [load, t]),
  );

  const serviceStats = useMemo(() => {
    const active = services.filter((s) => s.status === "active").length;
    const inactive = services.filter((s) => s.status === "inactive").length;
    const withImage = services.filter((s) => isHttpsImageUrl(s.imageUrl)).length;
    return { total: services.length, active, inactive, withImage };
  }, [services]);

  async function addService() {
    if (!token) return;
    if (!name.trim()) {
      setError(tx("beauty_serviceNameRequired", "Enter a service name."));
      return;
    }
    const dollars = Number(String(price).replace(",", "."));
    if (!Number.isFinite(dollars) || dollars <= 0) {
      setError(t("beauty_invalidPrice"));
      return;
    }
    const imageUrl = imageUrls.find(isHttpsImageUrl) || "";
    if (!imageUrl) {
      setImageError(true);
      setError(t("beauty_serviceImageRequired") || "A service image is required before publishing.");
      return;
    }
    setSaving(true);
    setError(null);
    setImageError(false);
    try {
      const created = await createBeautyService(
        businessId,
        {
          name: name.trim(),
          priceMinor: Math.round(dollars * 100),
          durationMinutes: Math.max(5, Math.floor(Number(duration) || 60)),
          currency,
          imageUrl,
          status: "active",
        },
        { token },
      );
      setServices((prev) => [...prev, created]);
      setName("");
      setPrice("");
      setDuration("60");
      setImageUrls([]);
    } catch (e: any) {
      setError(e?.message || t("beauty_saveFailed"));
    } finally {
      setSaving(false);
    }
  }

  async function toggleActive(svc: BeautyService) {
    if (!token) return;
    try {
      const next = svc.status === "active" ? "inactive" : "active";
      if (next === "active" && !isHttpsImageUrl(svc.imageUrl)) {
        setError(t("beauty_serviceImageRequired") || "Add a valid image before activating this service.");
        startEdit(svc);
        return;
      }
      const updated = await updateBeautyService(businessId, svc.id, { status: next }, { token });
      setServices((prev) => prev.map((s) => (s.id === svc.id ? updated : s)));
    } catch (e: any) {
      setError(e?.message || t("beauty_saveFailed"));
    }
  }

  function startEdit(svc: BeautyService) {
    setEditingId(svc.id);
    setEditImages(svc.imageUrl && isHttpsImageUrl(svc.imageUrl) ? [svc.imageUrl] : []);
    setEditImageError(false);
    setEditName(svc.name || "");
    setEditPrice(String(svc.price ?? ""));
    setEditDuration(String(svc.durationMinutes || 60));
    setEditDescription(svc.description || "");
  }

  async function saveEdit() {
    if (!token || !editingId) return;
    const priceNum = Number(String(editPrice).replace(",", "."));
    if (!Number.isFinite(priceNum) || priceNum <= 0) {
      setError(t("beauty_invalidPrice"));
      return;
    }
    const imageUrl = editImages.find(isHttpsImageUrl) || "";
    if (!imageUrl) {
      setEditImageError(true);
      setError(t("beauty_serviceImageRequired") || "A service image is required.");
      return;
    }
    setSaving(true);
    setBusyId(editingId);
    setError(null);
    try {
      const updated = await updateBeautyService(
        businessId,
        editingId,
        {
          imageUrl,
          name: editName.trim() || undefined,
          description: editDescription.trim(),
          durationMinutes: Math.max(5, Math.floor(Number(editDuration) || 60)),
          priceMinor: Math.round(priceNum * 100),
          price: priceNum,
          status: "active",
        },
        { token },
      );
      setServices((prev) => prev.map((s) => (s.id === updated.id ? updated : s)));
      setEditingId(null);
      setEditImages([]);
    } catch (e: any) {
      setError(e?.message || t("beauty_saveFailed"));
    } finally {
      setSaving(false);
      setBusyId(null);
    }
  }

  function confirmDelete(svc: BeautyService) {
    Alert.alert(tx("beauty_deleteService", "Delete service?"), svc.name, [
      { text: tx("common_cancel", "Cancel"), style: "cancel" },
      {
        text: tx("common_delete", "Delete"),
        style: "destructive",
        onPress: () => {
          void (async () => {
            if (!token) return;
            setBusyId(svc.id);
            try {
              await deleteBeautyService(businessId, svc.id, { token });
              setServices((prev) => prev.filter((s) => s.id !== svc.id));
            } catch (e: any) {
              setError(e?.message || t("beauty_saveFailed"));
            } finally {
              setBusyId(null);
            }
          })();
        },
      },
    ]);
  }

  if (!Number.isFinite(businessId) || businessId <= 0) {
    return (
      <BeautyShell title={t("beauty_services")} scroll>
        <Text style={styles.muted}>{t("beauty_notFound")}</Text>
        <Pressable testID="auto-center-services-5e5aba66" style={styles.primaryBtn} onPress={() => router.push("/beauty/center" as any)}>
          <Text style={styles.primaryBtnText}>{t("beauty_tabCenter")}</Text>
        </Pressable>
      </BeautyShell>
    );
  }

  return (
    <BeautyShell title={t("beauty_services")} subtitle={t("beauty_servicesManage")} scroll={false}>
      <KeyboardAvoidingView
        style={{ flex: 1 }}
        behavior={Platform.OS === "ios" ? "padding" : "height"}
        keyboardVerticalOffset={Platform.OS === "ios" ? 90 : 0}
      >
      <ScrollView
        keyboardShouldPersistTaps="handled"
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={() => {
              setRefreshing(true);
              void load()
                .catch((e: Error) => setError(e.message))
                .finally(() => setRefreshing(false));
            }}
            tintColor={FOREST}
          />
        }
        contentContainerStyle={{ paddingBottom: 28 }}
      >
        <LinearGradient
          colors={[FOREST, FOREST_DARK]}
          start={{ x: 0, y: 0 }}
          end={{ x: 1, y: 1 }}
          style={styles.hero}
        >
          <Text style={styles.heroEyebrow}>{t("beauty_myServices") || t("beauty_services")}</Text>
          <Text style={styles.heroTitle}>{t("beauty_services")}</Text>
          <Text style={styles.heroSub}>{t("beauty_servicesManage")}</Text>
          <Pressable
            testID="beauty-services-add-model"
            style={styles.addModelBtn}
            onPress={() =>
              router.push({
                pathname: "/beauty/center-add-model",
                params: { businessId: String(businessId) },
              } as any)
            }
          >
            <Text style={styles.addModelBtnText}>+ {t("beauty_addModel") || "Add Model"}</Text>
          </Pressable>
        </LinearGradient>

        {!loading ? (
          <View style={styles.statsGrid}>
            <View style={styles.statTile}>
              <Text style={styles.statVal}>{serviceStats.total}</Text>
              <Text style={styles.statLabel}>{t("beauty_services")}</Text>
            </View>
            <View style={styles.statTile}>
              <Text style={styles.statVal}>{serviceStats.active}</Text>
              <Text style={styles.statLabel}>{t("beauty_active")}</Text>
            </View>
            <View style={styles.statTile}>
              <Text style={styles.statVal}>{serviceStats.inactive}</Text>
              <Text style={styles.statLabel}>{t("beauty_inactive")}</Text>
            </View>
            <View style={styles.statTile}>
              <Text style={styles.statVal}>{serviceStats.withImage}</Text>
              <Text style={styles.statLabel}>{t("beauty_serviceImage") || "With image"}</Text>
            </View>
          </View>
        ) : null}

        <View style={styles.form}>
          <Text style={styles.label}>{t("beauty_addService")}</Text>
          <TextInput
            style={styles.input}
            value={name}
            onChangeText={setName}
            placeholder={t("beauty_serviceName")}
            placeholderTextColor={T.muted}
          />
          <View style={styles.row}>
            <TextInput
              style={[styles.input, { flex: 1 }]}
              value={price}
              onChangeText={setPrice}
              placeholder={`${t("beauty_price")} (${currency})`}
              placeholderTextColor={T.muted}
              keyboardType="decimal-pad"
            />
            <TextInput
              style={[styles.input, { flex: 1 }]}
              value={duration}
              onChangeText={setDuration}
              placeholder={t("beauty_durationMin")}
              placeholderTextColor={T.muted}
              keyboardType="number-pad"
            />
          </View>
          <NativePhotoField
            token={token}
            value={imageUrls}
            onChange={(urls) => {
              setImageUrls(urls);
              if (urls.length) setImageError(false);
            }}
            max={1}
            allowsEditing
            aspect={[1, 1]}
            required
            showError={imageError}
            label={t("beauty_serviceImage") || "Service / model photo"}
            helpText={t("beauty_serviceImageHelp") || "Hairstyle or service photo required."}
            testID="beauty-service-photo"
          />
          <Pressable testID="auto-center-services-d339fd08" style={[styles.btn, saving && { opacity: 0.6 }]} disabled={saving} onPress={() => void addService()}>
            {saving ? <ActivityIndicator color={T.white} /> : <Text style={styles.btnText}>{t("beauty_save")}</Text>}
          </Pressable>
        </View>

        {loading ? (
          <ActivityIndicator color={FOREST} style={{ marginTop: 24 }} />
        ) : error ? (
          <Text style={styles.err}>{error}</Text>
        ) : services.length === 0 ? (
          <Text style={styles.muted}>{t("beauty_noServices")}</Text>
        ) : (
          <>
            <Text style={styles.sectionLabel}>{t("beauty_myServices") || t("beauty_services")}</Text>
            {services.map((svc) => (
            <View key={svc.id} style={styles.card}>
              <View style={styles.rowBetween}>
                <View style={{ flexDirection: "row", gap: 10, flex: 1, alignItems: "center" }}>
                  {svc.imageUrl ? (
                    <Image source={{ uri: svc.imageUrl }} style={styles.thumb} />
                  ) : (
                    <View style={[styles.thumb, styles.thumbEmpty]} />
                  )}
                  <View style={{ flex: 1 }}>
                    <Text style={styles.title}>{svc.name}</Text>
                    <Text style={styles.muted}>
                      {formatBeautyMoney(svc.price, svc.currency)} · {svc.durationMinutes} min · {svc.status}
                      {!svc.imageUrl ? ` · ${t("restaurant_missingImage") || "missing image"}` : ""}
                    </Text>
                  </View>
                </View>
              </View>
              {editingId === svc.id ? (
                <View style={{ marginTop: 10, gap: 8 }}>
                  <TextInput
                    style={styles.input}
                    value={editName}
                    onChangeText={setEditName}
                    placeholder={t("beauty_serviceName")}
                    placeholderTextColor={T.muted}
                  />
                  <TextInput
                    style={styles.input}
                    value={editDescription}
                    onChangeText={setEditDescription}
                    placeholder="Description"
                    placeholderTextColor={T.muted}
                    multiline
                  />
                  <View style={styles.row}>
                    <TextInput
                      style={[styles.input, { flex: 1 }]}
                      value={editPrice}
                      onChangeText={setEditPrice}
                      placeholder={`${t("beauty_price")} (${currency})`}
                      placeholderTextColor={T.muted}
                      keyboardType="decimal-pad"
                    />
                    <TextInput
                      style={[styles.input, { flex: 1 }]}
                      value={editDuration}
                      onChangeText={setEditDuration}
                      placeholder={t("beauty_durationMin")}
                      placeholderTextColor={T.muted}
                      keyboardType="number-pad"
                    />
                  </View>
                  <NativePhotoField
                    token={token}
                    value={editImages}
                    onChange={(urls) => {
                      setEditImages(urls);
                      if (urls.length) setEditImageError(false);
                    }}
                    max={1}
                    allowsEditing
                    aspect={[1, 1]}
                    required
                    showError={editImageError}
                    label={t("beauty_editServiceImage") || "Edit service photo"}
                    testID={`beauty-service-edit-${svc.id}`}
                  />
                  <View style={styles.row}>
                    <Pressable testID="auto-center-services-86ff004d" style={[styles.btn, { flex: 1 }, saving && { opacity: 0.6 }]} disabled={saving} onPress={() => void saveEdit()}>
                      <Text style={styles.btnText}>{t("beauty_save")}</Text>
                    </Pressable>
                    <Pressable testID="auto-center-services-1590ef25" style={styles.outlineBtn} onPress={() => setEditingId(null)}>
                      <Text style={styles.outlineBtnText}>{t("nativePhoto_cancel") || "Cancel"}</Text>
                    </Pressable>
                  </View>
                </View>
              ) : (
                <OwnerManageBar
                  busy={busyId === svc.id}
                  accent={T.accent}
                  actions={[
                    { key: "edit", onPress: () => startEdit(svc) },
                    { key: "photos", onPress: () => startEdit(svc) },
                    {
                      key: svc.status === "active" ? "deactivate" : "activate",
                      onPress: () => void toggleActive(svc),
                    },
                    {
                      key: svc.status === "active" ? "unpublish" : "publish",
                      onPress: () => {
                        void (async () => {
                          if (!token) return;
                          setBusyId(svc.id);
                          try {
                            const updated =
                              svc.status === "active"
                                ? await unpublishBeautyService(businessId, svc.id, { token })
                                : await publishBeautyService(businessId, svc.id, { token });
                            setServices((prev) => prev.map((s) => (s.id === updated.id ? updated : s)));
                          } catch (e: any) {
                            setError(e?.message || t("beauty_saveFailed"));
                          } finally {
                            setBusyId(null);
                          }
                        })();
                      },
                    },
                    { key: "delete", onPress: () => confirmDelete(svc) },
                  ]}
                />
              )}
            </View>
          ))}
          </>
        )}
      </ScrollView>
      </KeyboardAvoidingView>
    </BeautyShell>
  );
}

const styles = StyleSheet.create({
  hero: {
    marginBottom: 12,
    paddingHorizontal: 16,
    paddingVertical: 18,
    borderRadius: 16,
  },
  heroEyebrow: {
    fontSize: 11,
    fontWeight: "800",
    color: "rgba(255,255,255,0.75)",
    letterSpacing: 0.8,
    textTransform: "uppercase",
    marginBottom: 6,
  },
  heroTitle: { fontSize: 20, fontWeight: "800", color: "#FFFFFF" },
  heroSub: { fontSize: 13, color: MINT, marginTop: 6, fontWeight: "600" },
  addModelBtn: {
    marginTop: 12,
    alignSelf: "flex-start",
    backgroundColor: "#fff",
    borderRadius: 12,
    minHeight: 44,
    paddingHorizontal: 14,
    justifyContent: "center",
  },
  addModelBtnText: { color: FOREST_DARK, fontWeight: "800", fontSize: 13 },
  statsGrid: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 8,
    marginBottom: 12,
  },
  statTile: {
    width: "48%",
    flexGrow: 1,
    backgroundColor: MINT,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: "#A7F3D0",
    paddingVertical: 12,
    paddingHorizontal: 10,
    alignItems: "center",
  },
  statVal: { fontWeight: "900", color: FOREST_DARK, fontSize: 16 },
  statLabel: { color: "#64748B", fontSize: 10, marginTop: 4, fontWeight: "700", textAlign: "center" },
  sectionLabel: {
    marginBottom: 6,
    marginLeft: 4,
    fontWeight: "800",
    fontSize: 11,
    color: "#64748B",
    letterSpacing: 0.6,
    textTransform: "uppercase",
  },
  form: {
    backgroundColor: T.white,
    borderRadius: 16,
    padding: 14,
    marginBottom: 12,
    borderWidth: 1,
    borderColor: "#E2E8F0",
    gap: 8,
    shadowColor: "#0F172A",
    shadowOpacity: 0.04,
    shadowRadius: 8,
    shadowOffset: { width: 0, height: 2 },
    elevation: 1,
  },
  label: { fontWeight: "800", color: T.ink, fontSize: 14 },
  thumb: { width: 48, height: 48, borderRadius: 10, backgroundColor: MINT },
  thumbEmpty: { borderWidth: 1, borderColor: "#A7F3D0" },
  input: {
    backgroundColor: MINT,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: "#A7F3D0",
    paddingHorizontal: 12,
    paddingVertical: 10,
    fontSize: 14,
    color: T.ink,
  },
  row: { flexDirection: "row", gap: 8 },
  rowBetween: { flexDirection: "row", alignItems: "center", gap: 8 },
  card: {
    backgroundColor: T.white,
    borderRadius: 16,
    padding: 14,
    marginBottom: 8,
    borderWidth: 1,
    borderColor: "#E2E8F0",
    shadowColor: "#0F172A",
    shadowOpacity: 0.04,
    shadowRadius: 8,
    shadowOffset: { width: 0, height: 2 },
    elevation: 1,
  },
  title: { fontWeight: "800", color: T.ink, fontSize: 15 },
  muted: { color: T.muted, fontSize: 12, marginTop: 4 },
  btn: {
    backgroundColor: FOREST,
    paddingHorizontal: 14,
    paddingVertical: 12,
    borderRadius: 12,
    alignItems: "center",
    alignSelf: "flex-start",
  },
  btnText: { color: T.white, fontWeight: "800", fontSize: 13 },
  primaryBtn: {
    marginTop: 8,
    height: 48,
    borderRadius: 16,
    backgroundColor: ORANGE,
    alignItems: "center",
    justifyContent: "center",
    alignSelf: "flex-start",
    paddingHorizontal: 20,
  },
  primaryBtnText: { color: T.white, fontWeight: "800" },
  outlineBtn: {
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: "#E2E8F0",
  },
  outlineBtnText: { color: T.ink, fontWeight: "700", fontSize: 12 },
  err: { color: "#b91c1c", marginTop: 8 },
});
