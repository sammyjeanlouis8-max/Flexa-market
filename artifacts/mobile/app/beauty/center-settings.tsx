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
import { BeautyShell } from "@/components/beauty/BeautyShell";
import { useAuth } from "@/context/AuthContext";
import { useLanguage } from "@/context/LanguageContext";
import * as WebBrowser from "expo-web-browser";
import {
  fetchBeautyBusinessIdentity,
  fetchMyBeautyBusiness,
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
  const [identityStatus, setIdentityStatus] = useState<string | null>(null);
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
      const mine = await fetchMyBeautyBusinesses({ token });
      id = mine[0]?.id || 0;
    }
    if (!id) {
      setBiz(null);
      return;
    }
    const [data, idv] = await Promise.all([
      fetchMyBeautyBusiness(id, { token }),
      fetchBeautyBusinessIdentity(id, { token }).catch(() => null),
    ]);
    setBiz(data.business);
    setIdentityStatus(idv?.identityStatus || data.business.identityStatus || null);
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
      const updated = await updateMyBeautyBusiness(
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
      setMessage(t("beauty_draftSaved") || "Saved");
    } catch (e: any) {
      setMessage(e?.message || t("beauty_loadError"));
    } finally {
      setSaving(false);
    }
  }

  return (
    <BeautyShell title={t("beauty_settings") || "Settings"}>
      <Pressable testID="auto-center-settings-0ce31d23"
        onPress={() =>
          router.push(
            biz?.id
              ? (`/beauty/center?businessId=${biz.id}` as any)
              : ("/beauty/center" as any),
          )
        }
        style={{ marginBottom: 12 }}
      >
        <Text style={styles.back}>← {t("beauty_centerTitle") || "Provider center"}</Text>
      </Pressable>

      {loading ? (
        <ActivityIndicator color={T.accent} />
      ) : !biz ? (
        <Text style={styles.muted}>{t("beauty_loadError") || "Could not load business"}</Text>
      ) : (
        <>
          <Text style={styles.label}>{t("beauty_businessName") || "Business name"}</Text>
          <TextInput
            style={styles.input}
            value={biz.name}
            onChangeText={(name) => setBiz({ ...biz, name })}
          />
          <Text style={styles.label}>{t("beauty_description") || "Description"}</Text>
          <TextInput
            style={[styles.input, styles.textarea]}
            value={biz.description || ""}
            onChangeText={(description) => setBiz({ ...biz, description })}
            multiline
            textAlignVertical="top"
          />

          {(
            [
              ["vacationMode", t("beauty_vacationMode") || "Vacation mode"],
              ["temporarilyClosed", t("beauty_temporarilyClosed") || "Temporarily closed"],
              ["homeServiceAvailable", t("beauty_homeServiceAvailable") || "Home service available"],
              ["showPublicAddress", t("beauty_showPublicAddress") || "Show public address"],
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

          <Text style={styles.section}>{t("beauty_identityTitle") || "Identity verification"}</Text>
          <Text style={styles.muted}>
            {t("beauty_identityStatus") || "Status"}: {identityStatus || "unverified"}
          </Text>
          <Pressable
            style={styles.btnOutline}
            onPress={() => {
              const web = (process.env.EXPO_PUBLIC_WEB_ORIGIN || "https://flexamarket.com").replace(/\/$/, "");
              void WebBrowser.openBrowserAsync(`${web}/beauty/center/${biz.id}/settings`);
            }}
          >
            <Text style={styles.btnOutlineText}>
              {t("beauty_openIdentitySetup") || "Open identity + payout setup on web"}
            </Text>
          </Pressable>

          <Text style={styles.section}>{t("beauty_payoutsTitle") || "Payouts"}</Text>
          <Text style={styles.muted}>
            {t("beauty_payoutsBody") || "Complete Stripe Connect on web to receive booking payments."}
          </Text>

          {message ? <Text style={styles.msg}>{message}</Text> : null}
          <Pressable testID="auto-center-settings-218e1219" style={[styles.btn, saving && { opacity: 0.6 }]} disabled={saving} onPress={() => void save()}>
            {saving ? (
              <ActivityIndicator color={T.white} />
            ) : (
              <Text style={styles.btnText}>{t("common_save") || "Save"}</Text>
            )}
          </Pressable>
        </>
      )}
    </BeautyShell>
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
  section: { marginTop: 16, marginBottom: 6, fontWeight: "800", color: T.ink, fontSize: 14 },
  btn: {
    marginTop: 16,
    backgroundColor: T.accent,
    borderRadius: 12,
    paddingVertical: 14,
    alignItems: "center",
  },
  btnOutline: {
    marginTop: 8,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: T.line,
    borderRadius: 12,
    paddingVertical: 12,
    alignItems: "center",
    backgroundColor: T.white,
  },
  btnOutlineText: { color: T.accent, fontWeight: "800", fontSize: 13 },
  btnText: { color: T.white, fontWeight: "800" },
});
