import { useLocalSearchParams, useRouter } from "expo-router";
import React, { useCallback, useEffect, useState } from "react";
import {
  ActivityIndicator,
  Pressable,
  StyleSheet,
  Switch,
  Text,
  TextInput,
  View,
} from "react-native";
import { ServicesShell } from "@/components/services/ServicesShell";
import { useAuth } from "@/context/AuthContext";
import { useLanguage } from "@/context/LanguageContext";
import {
  fetchMyServicesBusiness,
  fetchMyServicesBusinesses,
  updateMyServicesBusiness,
  type ServicesBusiness,
} from "@/lib/servicesApi";
import { servicesTheme as T } from "@/lib/servicesTheme";

export default function ServicesCenterSettingsScreen() {
  const { t } = useLanguage();
  const { token } = useAuth();
  const router = useRouter();
  const params = useLocalSearchParams<{ businessId?: string }>();
  const bidParam = Number(params.businessId) || 0;

  const [biz, setBiz] = useState<ServicesBusiness | null>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState<string | null>(null);

  const load = useCallback(async () => {
    if (!token) {
      setBiz(null);
      return;
    }
    let id = bidParam;
    if (!id) {
      const mine = await fetchMyServicesBusinesses({ token });
      id = mine[0]?.id || 0;
    }
    if (!id) {
      setBiz(null);
      return;
    }
    const data = await fetchMyServicesBusiness(id, { token });
    setBiz(data.business);
  }, [bidParam, token]);

  useEffect(() => {
    setLoading(true);
    void load()
      .catch(() => setBiz(null))
      .finally(() => setLoading(false));
  }, [load]);

  async function save() {
    if (!biz || !token) return;
    setSaving(true);
    setMessage(null);
    try {
      const updated = await updateMyServicesBusiness(
        biz.id,
        {
          name: biz.name,
          description: biz.description,
          phone: biz.phone,
          whatsapp: biz.whatsapp,
          email: biz.email,
          vacationMode: biz.vacationMode,
          temporarilyClosed: biz.temporarilyClosed,
          homeServiceAvailable: biz.homeServiceAvailable,
          showPublicAddress: biz.showPublicAddress,
        },
        { token },
      );
      setBiz({ ...biz, ...updated });
      setMessage(t("services_draftSaved") || "Saved");
    } catch (e: any) {
      setMessage(e?.message || t("services_loadError"));
    } finally {
      setSaving(false);
    }
  }

  return (
    <ServicesShell title={t("services_settings") || "Settings"}>
      <Pressable testID="auto-center-settings-d47d939b"
        onPress={() =>
          router.push(
            biz?.id
              ? (`/services/center?businessId=${biz.id}` as any)
              : ("/services/center" as any),
          )
        }
        style={{ marginBottom: 12 }}
      >
        <Text style={styles.back}>← {t("services_centerTitle") || "Provider center"}</Text>
      </Pressable>

      {loading ? (
        <ActivityIndicator color={T.accent} />
      ) : !biz ? (
        <Text style={styles.muted}>{t("services_loadError") || "Could not load business"}</Text>
      ) : (
        <>
          <Text style={styles.label}>{t("services_businessName") || "Business name"}</Text>
          <TextInput
            style={styles.input}
            value={biz.name}
            onChangeText={(name) => setBiz({ ...biz, name })}
          />
          <Text style={styles.label}>{t("services_description") || "Description"}</Text>
          <TextInput
            style={[styles.input, styles.textarea]}
            value={biz.description || ""}
            onChangeText={(description) => setBiz({ ...biz, description })}
            multiline
            textAlignVertical="top"
          />

          {(
            [
              ["vacationMode", t("services_vacationMode") || "Vacation mode"],
              ["temporarilyClosed", t("services_temporarilyClosed") || "Temporarily closed"],
              ["homeServiceAvailable", t("services_homeServiceAvailable") || "Home service available"],
              ["showPublicAddress", t("services_showPublicAddress") || "Show public address"],
            ] as const
          ).map(([key, label]) => (
            <View key={key} style={styles.switchRow}>
              <Text style={styles.switchLabel}>{label}</Text>
              <Switch
                value={!!(biz as any)[key]}
                onValueChange={(v) => setBiz({ ...biz, [key]: v })}
                trackColor={{ true: T.accent }}
              />
            </View>
          ))}

          {message ? <Text style={styles.msg}>{message}</Text> : null}
          <Pressable testID="auto-center-settings-5d8f1a19" style={[styles.btn, saving && { opacity: 0.6 }]} disabled={saving} onPress={() => void save()}>
            {saving ? (
              <ActivityIndicator color={T.white} />
            ) : (
              <Text style={styles.btnText}>{t("common_save") || "Save"}</Text>
            )}
          </Pressable>
        </>
      )}
    </ServicesShell>
  );
}

const styles = StyleSheet.create({
  back: { color: T.muted, fontWeight: "600", fontSize: 13 },
  muted: { color: T.muted, fontSize: 13 },
  label: { fontWeight: "700", color: T.ink, fontSize: 13, marginBottom: 6, marginTop: 8 },
  input: {
    backgroundColor: T.white,
    borderRadius: 12,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: T.line,
    paddingHorizontal: 12,
    paddingVertical: 12,
    color: T.ink,
    marginBottom: 8,
  },
  textarea: { minHeight: 96 },
  switchRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingVertical: 10,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: T.line,
  },
  switchLabel: { flex: 1, color: T.ink, fontSize: 13, paddingRight: 12 },
  msg: { marginTop: 10, color: T.accent, fontWeight: "600", fontSize: 12 },
  btn: {
    marginTop: 16,
    backgroundColor: T.accent,
    borderRadius: 12,
    paddingVertical: 14,
    alignItems: "center",
  },
  btnText: { color: T.white, fontWeight: "800" },
});
