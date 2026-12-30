import { useFocusEffect, useLocalSearchParams, useRouter } from "expo-router";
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
import { ServicesShell } from "@/components/services/ServicesShell";
import { NativePhotoField } from "@/components/media/NativePhotoField";
import { OwnerManageBar } from "@/components/owner/OwnerManageBar";
import { useAuth } from "@/context/AuthContext";
import { useLanguage } from "@/context/LanguageContext";
import {
  createServicesProfessional,
  deleteServicesProfessional,
  fetchMyServicesBusiness,
  updateServicesProfessional,
  type ServicesProfessional,
} from "@/lib/servicesApi";
import { servicesTheme as T } from "@/lib/servicesTheme";
import { useScreenText } from "@/hooks/useScreenText";

export default function ServicesCenterStaffScreen() {
  const tr = useScreenText();
  const { t } = useLanguage();
  const { token } = useAuth();
  const router = useRouter();
  const params = useLocalSearchParams<{ businessId?: string }>();
  const businessId = Number(params.businessId);

  const [staff, setStaff] = useState<ServicesProfessional[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [fullName, setFullName] = useState("");
  const [role, setRole] = useState("staff");
  const [photoUrls, setPhotoUrls] = useState<string[]>([]);
  const [saving, setSaving] = useState(false);

  const load = useCallback(async () => {
    if (!Number.isFinite(businessId) || businessId <= 0) {
      setError(t("services_notFound"));
      return;
    }
    setError(null);
    const data = await fetchMyServicesBusiness(businessId, { token });
    setStaff((data.professionals || []) as ServicesProfessional[]);
  }, [businessId, token, t]);

  useFocusEffect(
    useCallback(() => {
      setLoading(true);
      void load()
        .catch((e: Error) => setError(e.message || t("services_loadError")))
        .finally(() => setLoading(false));
    }, [load, t]),
  );

  async function addStaff() {
    if (!token || !fullName.trim()) return;
    setSaving(true);
    setError(null);
    try {
      const created = await createServicesProfessional(
        businessId,
        {
          fullName: fullName.trim(),
          role: role.trim() || "staff",
          photoUrl: photoUrls[0] || undefined,
        },
        { token },
      );
      setStaff((prev) => [...prev, created]);
      setFullName("");
      setRole("staff");
      setPhotoUrls([]);
    } catch (e: any) {
      setError(e?.message || t("services_saveFailed"));
    } finally {
      setSaving(false);
    }
  }

  async function toggleActive(pro: ServicesProfessional) {
    if (!token) return;
    try {
      const updated = await updateServicesProfessional(
        businessId,
        pro.id,
        { isActive: !pro.isActive },
        { token },
      );
      setStaff((prev) => prev.map((p) => (p.id === pro.id ? updated : p)));
    } catch (e: any) {
      setError(e?.message || t("services_saveFailed"));
    }
  }

  if (!Number.isFinite(businessId) || businessId <= 0) {
    return (
      <ServicesShell title={t("services_staff")} scroll>
        <Text style={styles.muted}>{t("services_notFound")}</Text>
        <Pressable testID="auto-center-staff-96213a33" style={styles.btn} onPress={() => router.push("/services/center" as any)}>
          <Text style={styles.btnText}>{t("services_tabCenter")}</Text>
        </Pressable>
      </ServicesShell>
    );
  }

  return (
    <ServicesShell title={t("services_staff")} subtitle={t("services_staffManage")} scroll={false}>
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
            tintColor={T.accent}
          />
        }
        contentContainerStyle={{ paddingBottom: 28 }}
      >
        <View style={styles.form}>
          <Text style={styles.label}>{t("services_addStaff")}</Text>
          <TextInput
            style={styles.input}
            value={fullName}
            onChangeText={setFullName}
            placeholder={t("services_staffName")}
            placeholderTextColor={T.muted}
          />
          <TextInput
            style={styles.input}
            value={role}
            onChangeText={setRole}
            placeholder={t("services_staffRole")}
            placeholderTextColor={T.muted}
          />
          <NativePhotoField
            token={token}
            value={photoUrls}
            onChange={setPhotoUrls}
            max={1}
            allowsEditing
            aspect={[1, 1]}
            label={t("services_staffPhoto") || "Profile photo"}
            testID="services-staff-photo"
          />
          <Pressable testID="auto-center-staff-c132ae3f" style={[styles.btn, saving && { opacity: 0.6 }]} disabled={saving} onPress={() => void addStaff()}>
            {saving ? <ActivityIndicator color={T.white} /> : <Text style={styles.btnText}>{t("services_save")}</Text>}
          </Pressable>
        </View>

        {loading ? (
          <ActivityIndicator color={T.accent} style={{ marginTop: 24 }} />
        ) : error ? (
          <Text style={styles.err}>{error}</Text>
        ) : staff.length === 0 ? (
          <Text style={styles.muted}>{t("services_noStaff")}</Text>
        ) : (
          staff.map((pro) => (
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
                      {[pro.role, pro.isActive === false ? t("services_inactive") : t("services_active")]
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
                    key: "delete",
                    onPress: () =>
                      Alert.alert(t("services_deleteStaff") || "Delete staff?", pro.fullName, [
                        { text: tr("Cancel"), style: "cancel" },
                        {
                          text: tr("Delete"),
                          style: "destructive",
                          onPress: () => {
                            void (async () => {
                              if (!token) return;
                              try {
                                await deleteServicesProfessional(businessId, pro.id, { token });
                                setStaff((prev) => prev.filter((p) => p.id !== pro.id));
                              } catch (e: any) {
                                setError(e?.message || t("services_saveFailed"));
                              }
                            })();
                          },
                        },
                      ]),
                  },
                ]}
              />
            </View>
          ))
        )}
      </ScrollView>
    </ServicesShell>
  );
}

const styles = StyleSheet.create({
  form: {
    backgroundColor: T.white,
    borderRadius: 14,
    padding: 14,
    marginBottom: 12,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: T.line,
    gap: 8,
  },
  label: { fontWeight: "800", color: T.ink, fontSize: 14 },
  avatar: { width: 44, height: 44, borderRadius: 22, backgroundColor: T.blushSoft },
  avatarEmpty: { borderWidth: StyleSheet.hairlineWidth, borderColor: T.line },
  input: {
    backgroundColor: T.blushSoft,
    borderRadius: 12,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: T.line,
    paddingHorizontal: 12,
    paddingVertical: 10,
    fontSize: 14,
    color: T.ink,
  },
  rowBetween: { flexDirection: "row", alignItems: "center", gap: 8 },
  card: {
    backgroundColor: T.white,
    borderRadius: 14,
    padding: 14,
    marginBottom: 8,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: T.line,
  },
  title: { fontWeight: "800", color: T.ink, fontSize: 15 },
  muted: { color: T.muted, fontSize: 12, marginTop: 4 },
  btn: {
    backgroundColor: T.accent,
    paddingHorizontal: 14,
    paddingVertical: 12,
    borderRadius: 12,
    alignItems: "center",
    alignSelf: "flex-start",
  },
  btnText: { color: T.white, fontWeight: "800", fontSize: 13 },
  outlineBtn: {
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 10,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: T.line,
  },
  outlineBtnText: { color: T.ink, fontWeight: "700", fontSize: 12 },
  err: { color: "#b91c1c", marginTop: 8 },
});
