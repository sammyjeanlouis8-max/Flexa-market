import { useFocusEffect, useLocalSearchParams, useRouter } from "expo-router";
import React, { useCallback, useState } from "react";
import {
  ActivityIndicator,
  Pressable,
  ScrollView,
  StyleSheet,
  Switch,
  Text,
  TextInput,
  View,
} from "react-native";
import { BeautyShell } from "@/components/beauty/BeautyShell";
import { useAuth } from "@/context/AuthContext";
import { useLanguage } from "@/context/LanguageContext";
import {
  fetchMyBeautyBusinesses,
  updateMyBeautyBusiness,
  type BeautyBusiness,
} from "@/lib/beautyApi";
import { beautyTheme as T } from "@/lib/beautyTheme";

export default function BeautyCenterSettingsScreen() {
  const { t } = useLanguage();
  const { token } = useAuth();
  const router = useRouter();
  const params = useLocalSearchParams<{ businessId?: string }>();
  const bidParam = Number(params.businessId) || 0;

  const [biz, setBiz] = useState<BeautyBusiness | null>(null);
  const [phone, setPhone] = useState("");
  const [description, setDescription] = useState("");
  const [vacation, setVacation] = useState(false);
  const [closed, setClosed] = useState(false);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const load = useCallback(async () => {
    setError(null);
    const mine = await fetchMyBeautyBusinesses({ token });
    const current = mine.find((b) => (bidParam ? b.id === bidParam : true)) ?? mine[0] ?? null;
    setBiz(current);
    if (current) {
      setPhone(current.phone || "");
      setDescription(current.description || "");
      setVacation(!!current.vacationMode);
      setClosed(!!current.temporarilyClosed);
    }
  }, [bidParam, token]);

  useFocusEffect(
    useCallback(() => {
      setLoading(true);
      void load()
        .catch((e: Error) => setError(e.message || t("beauty_loadError")))
        .finally(() => setLoading(false));
    }, [load, t]),
  );

  async function onSave() {
    if (!token || !biz) return;
    setSaving(true);
    setError(null);
    setNotice(null);
    try {
      const updated = await updateMyBeautyBusiness(
        biz.id,
        {
          phone: phone.trim() || null,
          description: description.trim(),
          vacationMode: vacation,
          temporarilyClosed: closed,
        },
        { token },
      );
      setBiz(updated);
      setNotice(t("beauty_settingsSaved") || "Settings saved.");
    } catch (e: any) {
      setError(e?.message || t("beauty_loadError"));
    } finally {
      setSaving(false);
    }
  }

  return (
    <BeautyShell title={t("beauty_settings") || "Settings"} scroll={false}>
      <ScrollView contentContainerStyle={{ paddingBottom: 40 }} keyboardShouldPersistTaps="handled" testID="beauty-center-settings">
        {loading ? (
          <ActivityIndicator color={T.rose} style={{ marginTop: 24 }} />
        ) : !biz ? (
          <Text style={styles.err}>{t("beauty_notFound") || "No business found"}</Text>
        ) : (
          <>
            <Text style={styles.label}>{biz.name}</Text>
            <Text style={styles.hint}>{biz.city}, {biz.country}</Text>

            <Text style={styles.label}>{t("beauty_phone") || "Public phone"}</Text>
            <TextInput
              value={phone}
              onChangeText={setPhone}
              style={styles.input}
              keyboardType="phone-pad"
              placeholderTextColor={T.muted}
            />

            <Text style={styles.label}>{t("beauty_description") || "Description"}</Text>
            <TextInput
              value={description}
              onChangeText={setDescription}
              style={[styles.input, { minHeight: 100, textAlignVertical: "top" }]}
              multiline
              placeholderTextColor={T.muted}
            />

            <View style={styles.switchRow}>
              <Text style={styles.switchLabel}>{t("beauty_vacationMode") || "Vacation mode"}</Text>
              <Switch value={vacation} onValueChange={setVacation} trackColor={{ true: T.rose }} />
            </View>
            <View style={styles.switchRow}>
              <Text style={styles.switchLabel}>{t("beauty_temporarilyClosed") || "Temporarily closed"}</Text>
              <Switch value={closed} onValueChange={setClosed} trackColor={{ true: T.rose }} />
            </View>

            {notice ? <Text style={styles.notice}>{notice}</Text> : null}
            {error ? <Text style={styles.err}>{error}</Text> : null}

            <Pressable style={styles.save} disabled={saving} onPress={() => void onSave()} testID="beauty-settings-save">
              {saving ? <ActivityIndicator color="#fff" /> : <Text style={styles.saveText}>{t("common_save") || "Save"}</Text>}
            </Pressable>

            <Pressable
              style={styles.secondary}
              onPress={() =>
                router.push({
                  pathname: "/beauty/center-reviews",
                  params: { businessId: String(biz.id) },
                } as any)
              }
            >
              <Text style={styles.secondaryText}>{t("beauty_reviews") || "Reviews"}</Text>
            </Pressable>
          </>
        )}
      </ScrollView>
    </BeautyShell>
  );
}

const styles = StyleSheet.create({
  label: { fontWeight: "800", color: T.ink, marginTop: 12, marginBottom: 6 },
  hint: { color: T.muted, fontSize: 12, marginBottom: 8 },
  input: {
    borderWidth: 1,
    borderColor: T.line,
    borderRadius: 12,
    paddingHorizontal: 12,
    paddingVertical: 10,
    backgroundColor: T.white,
    color: T.ink,
  },
  switchRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    marginTop: 14,
    backgroundColor: T.white,
    borderRadius: 12,
    paddingHorizontal: 12,
    paddingVertical: 10,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: T.line,
  },
  switchLabel: { fontWeight: "700", color: T.ink, flex: 1, paddingRight: 12 },
  save: {
    marginTop: 18,
    backgroundColor: T.rose,
    borderRadius: 14,
    paddingVertical: 14,
    alignItems: "center",
  },
  saveText: { color: "#fff", fontWeight: "900" },
  secondary: {
    marginTop: 10,
    borderRadius: 14,
    paddingVertical: 12,
    alignItems: "center",
    borderWidth: 1,
    borderColor: T.rose,
  },
  secondaryText: { color: T.rose, fontWeight: "800" },
  notice: { color: "#166534", fontWeight: "700", marginTop: 10 },
  err: { color: "#B91C1C", fontWeight: "700", marginTop: 10 },
});
