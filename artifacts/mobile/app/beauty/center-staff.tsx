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
  createBeautyProfessional,
  deleteBeautyProfessional,
  fetchMyBeautyBusiness,
  updateBeautyProfessional,
  type BeautyProfessional,
} from "@/lib/beautyApi";
import { beautyTheme as T } from "@/lib/beautyTheme";

const FOREST = "#146C43";
const FOREST_DARK = "#0F5434";
const MINT = "#ECFDF5";
const ORANGE = "#F97316";

export default function BeautyCenterStaffScreen() {
  const { t, tx } = useLanguage();
  const { token } = useAuth();
  const router = useRouter();
  const params = useLocalSearchParams<{ businessId?: string }>();
  const businessId = Number(params.businessId);

  const [staff, setStaff] = useState<BeautyProfessional[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [editingProId, setEditingProId] = useState<number | null>(null);
  const [fullName, setFullName] = useState("");
  const [role, setRole] = useState("staff");
  const [photoUrls, setPhotoUrls] = useState<string[]>([]);
  const [saving, setSaving] = useState(false);

  const load = useCallback(async () => {
    if (!Number.isFinite(businessId) || businessId <= 0) {
      setError(t("beauty_notFound"));
      return;
    }
    setError(null);
    const data = await fetchMyBeautyBusiness(businessId, { token });
    setStaff((data.professionals || []) as BeautyProfessional[]);
  }, [businessId, token, t]);

  useFocusEffect(
    useCallback(() => {
      setLoading(true);
      void load()
        .catch((e: Error) => setError(e.message || t("beauty_loadError")))
        .finally(() => setLoading(false));
    }, [load, t]),
  );

  async function addStaff() {
    if (!token) return;
    if (!fullName.trim()) {
      setError(tx("beauty_staffNameRequired", "Enter the professional's name."));
      return;
    }
    setSaving(true);
    setError(null);
    try {
      if (editingProId != null) {
        const updated = await updateBeautyProfessional(
          businessId,
          editingProId,
          {
            fullName: fullName.trim(),
            role: role.trim() || "staff",
            photoUrl: photoUrls[0] || undefined,
          },
          { token },
        );
        setStaff((prev) => prev.map((p) => (p.id === editingProId ? updated : p)));
        setEditingProId(null);
      } else {
        const created = await createBeautyProfessional(
          businessId,
          {
            fullName: fullName.trim(),
            role: role.trim() || "staff",
            photoUrl: photoUrls[0] || undefined,
          },
          { token },
        );
        setStaff((prev) => [...prev, created]);
      }
      setFullName("");
      setRole("staff");
      setPhotoUrls([]);
    } catch (e: any) {
      setError(e?.message || t("beauty_saveFailed"));
    } finally {
      setSaving(false);
    }
  }

  const staffStats = useMemo(() => {
    const active = staff.filter((p) => p.isActive !== false).length;
    const withPhoto = staff.filter((p) => p.photoUrl).length;
    return { total: staff.length, active, inactive: staff.length - active, withPhoto };
  }, [staff]);

  async function toggleActive(pro: BeautyProfessional) {
    if (!token) return;
    try {
      const updated = await updateBeautyProfessional(
        businessId,
        pro.id,
        { isActive: !pro.isActive },
        { token },
      );
      setStaff((prev) => prev.map((p) => (p.id === pro.id ? updated : p)));
    } catch (e: any) {
      setError(e?.message || t("beauty_saveFailed"));
    }
  }

  if (!Number.isFinite(businessId) || businessId <= 0) {
    return (
      <BeautyShell title={t("beauty_staff")} scroll>
        <Text style={styles.muted}>{t("beauty_notFound")}</Text>
        <Pressable testID="auto-center-staff-5704f1a9" style={styles.primaryBtn} onPress={() => router.push("/beauty/center" as any)}>
          <Text style={styles.primaryBtnText}>{t("beauty_tabCenter")}</Text>
        </Pressable>
      </BeautyShell>
    );
  }

  return (
    <BeautyShell title={t("beauty_staff")} subtitle={t("beauty_staffManage")} scroll={false}>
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
          <Text style={styles.heroEyebrow}>{t("beauty_team") || t("beauty_staff") || "Team"}</Text>
          <Text style={styles.heroTitle}>{t("beauty_staff")}</Text>
          <Text style={styles.heroSub}>{t("beauty_staffManage")}</Text>
        </LinearGradient>

        {!loading ? (
          <View style={styles.statsGrid}>
            <View style={styles.statTile}>
              <Text style={styles.statVal}>{staffStats.total}</Text>
              <Text style={styles.statLabel}>{t("beauty_staffTotal") || "Team"}</Text>
            </View>
            <View style={styles.statTile}>
              <Text style={styles.statVal}>{staffStats.active}</Text>
              <Text style={styles.statLabel}>{t("beauty_active")}</Text>
            </View>
            <View style={styles.statTile}>
              <Text style={styles.statVal}>{staffStats.inactive}</Text>
              <Text style={styles.statLabel}>{t("beauty_inactive")}</Text>
            </View>
            <View style={styles.statTile}>
              <Text style={styles.statVal}>{staffStats.withPhoto}</Text>
              <Text style={styles.statLabel}>{t("beauty_staffPhoto") || "With photo"}</Text>
            </View>
          </View>
        ) : null}

        <View style={styles.form}>
          <View style={styles.rowBetween}>
            <Text style={styles.label}>
              {editingProId != null ? tx("beauty_staffEdit", "Edit professional") : t("beauty_addStaff")}
            </Text>
            {editingProId != null ? (
              <Pressable
                onPress={() => {
                  setEditingProId(null);
                  setFullName("");
                  setRole("staff");
                  setPhotoUrls([]);
                  setError(null);
                }}
              >
                <Text style={{ color: FOREST, fontWeight: "800", fontSize: 12 }}>
                  {tx("beauty_staffCancelEdit", "Cancel edit")}
                </Text>
              </Pressable>
            ) : null}
          </View>
          <TextInput
            style={styles.input}
            value={fullName}
            onChangeText={setFullName}
            placeholder={t("beauty_staffName")}
            placeholderTextColor={T.muted}
          />
          <TextInput
            style={styles.input}
            value={role}
            onChangeText={setRole}
            placeholder={t("beauty_staffRole")}
            placeholderTextColor={T.muted}
          />
          <NativePhotoField
            token={token}
            value={photoUrls}
            onChange={setPhotoUrls}
            max={1}
            allowsEditing
            aspect={[1, 1]}
            label={t("beauty_staffPhoto") || "Profile photo"}
            testID="beauty-staff-photo"
          />
          <Pressable testID="auto-center-staff-2e185bb7" style={[styles.btn, saving && { opacity: 0.6 }]} disabled={saving} onPress={() => void addStaff()}>
            {saving ? <ActivityIndicator color={T.white} /> : <Text style={styles.btnText}>{t("beauty_save")}</Text>}
          </Pressable>
        </View>

        {loading ? (
          <ActivityIndicator color={FOREST} style={{ marginTop: 24 }} />
        ) : error ? (
          <Text style={styles.err}>{error}</Text>
        ) : staff.length === 0 ? (
          <Text style={styles.muted}>{t("beauty_noStaff")}</Text>
        ) : (
          <>
            <Text style={styles.sectionLabel}>{t("beauty_staff")}</Text>
            {staff.map((pro) => (
            <View key={pro.id} style={styles.card}>
              <View style={styles.rowBetween}>
                <View style={{ flex: 1, flexDirection: "row", gap: 10, alignItems: "center" }}>
                  {pro.photoUrl ? (
                    <Image source={{ uri: pro.photoUrl }} style={styles.avatar} />
                  ) : (
                    <View style={[styles.avatar, styles.avatarEmpty]} />
                  )}
                  <View style={{ flex: 1 }}>
                    <Text style={styles.title}>{pro.fullName}</Text>
                    <Text style={styles.muted}>
                      {[pro.role, pro.isActive === false ? t("beauty_inactive") : t("beauty_active")]
                        .filter(Boolean)
                        .join(" · ")}
                    </Text>
                  </View>
                </View>
              </View>
              <OwnerManageBar
                accent={T.accent}
                actions={[
                  {
                    key: pro.isActive === false ? "activate" : "deactivate",
                    onPress: () => void toggleActive(pro),
                  },
                  {
                    key: "photos",
                    onPress: () => {
                      setEditingProId(pro.id);
                      setFullName(pro.fullName);
                      setRole(pro.role || "staff");
                      setPhotoUrls(pro.photoUrl ? [pro.photoUrl] : []);
                      setError(null);
                    },
                  },
                  {
                    key: "delete",
                    onPress: () =>
                      Alert.alert(tx("beauty_deleteStaffConfirm", "Delete professional?"), pro.fullName, [
                        { text: tx("common_cancel", "Cancel"), style: "cancel" },
                        {
                          text: tx("common_delete", "Delete"),
                          style: "destructive",
                          onPress: () => {
                            void (async () => {
                              if (!token) return;
                              try {
                                await deleteBeautyProfessional(businessId, pro.id, { token });
                                setStaff((prev) => prev.filter((p) => p.id !== pro.id));
                                if (editingProId === pro.id) {
                                  setEditingProId(null);
                                  setFullName("");
                                  setRole("staff");
                                  setPhotoUrls([]);
                                }
                              } catch (e: any) {
                                setError(e?.message || t("beauty_saveFailed"));
                              }
                            })();
                          },
                        },
                      ]),
                  },
                ]}
              />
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
  avatar: { width: 44, height: 44, borderRadius: 22, backgroundColor: MINT },
  avatarEmpty: { borderWidth: 1, borderColor: "#A7F3D0" },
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
