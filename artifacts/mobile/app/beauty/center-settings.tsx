import { Feather } from "@expo/vector-icons";
import { LinearGradient } from "expo-linear-gradient";
import { useLocalSearchParams, useRouter } from "expo-router";
import React, { useCallback, useEffect, useMemo, useState } from "react";
import {
  ActivityIndicator,
  KeyboardAvoidingView,
  Platform,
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
import * as WebBrowser from "expo-web-browser";
import {
  fetchBeautyBusinessIdentity,
  reuseBeautyPriorIdentity,
  fetchMyBeautyBusiness,
  fetchMyBeautyBusinesses,
  updateMyBeautyBusiness,
  type BeautyBusiness,
} from "@/lib/beautyApi";
import { beautyTheme as T } from "@/lib/beautyTheme";
import {
  createStripeConnectDashboardLink,
  createStripeConnectOnboardLink,
  fetchStripeConnectStatus,
} from "@/lib/stripeConnectApi";
import { useScreenText } from "@/hooks/useScreenText";

const FOREST = "#146C43";
const FOREST_DARK = "#0F5434";
const MINT = "#ECFDF5";
const ORANGE = "#F97316";

export default function BeautyCenterSettingsScreen() {
  const tr = useScreenText();
  const { t } = useLanguage();
  const { token } = useAuth();
  const router = useRouter();
  const params = useLocalSearchParams<{ businessId?: string }>();
  const bidParam = Number(params.businessId) || 0;

  const [biz, setBiz] = useState<BeautyBusiness | null>(null);
  const [identityStatus, setIdentityStatus] = useState<string | null>(null);
  const [canReuseIdentity, setCanReuseIdentity] = useState(false);
  const [reusingIdentity, setReusingIdentity] = useState(false);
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
    setCanReuseIdentity(!!idv?.canReusePriorIdentity);
  }, [bidParam, token]);

  useEffect(() => {
    setLoading(true);
    void load()
      .catch(() => setBiz(null))
      .finally(() => setLoading(false));
  }, [load]);

  const flagStats = useMemo(() => {
    if (!biz) return null;
    return {
      vacation: biz.vacationMode ? 1 : 0,
      closed: biz.temporarilyClosed ? 1 : 0,
      home: biz.homeServiceAvailable ? 1 : 0,
      address: biz.showPublicAddress ? 1 : 0,
    };
  }, [biz]);

  async function save() {
    if (!biz || !token) return;
    if (!String(biz.name || "").trim() || String(biz.name || "").trim().length < 2) {
      setMessage(t("beauty_onboardingRequired") || "Business name must be at least 2 characters.");
      return;
    }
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
    <BeautyShell title={t("beauty_settings") || "Settings"} scroll={false}>
      <KeyboardAvoidingView
        style={{ flex: 1 }}
        behavior={Platform.OS === "ios" ? "padding" : "height"}
        keyboardVerticalOffset={Platform.OS === "ios" ? 90 : 0}
      >
      <ScrollView contentContainerStyle={styles.scrollContent} keyboardShouldPersistTaps="handled">
        <Pressable testID="auto-center-settings-0ce31d23"
          onPress={() =>
            router.push(
              biz?.id
                ? (`/beauty/center?businessId=${biz.id}` as any)
                : ("/beauty/center" as any),
            )
          }
          style={styles.backRow}
        >
          <Feather name="arrow-left" size={16} color={FOREST} />
          <Text style={styles.back}>{t("beauty_centerTitle") || "Provider center"}</Text>
        </Pressable>

        <LinearGradient
          colors={[FOREST, FOREST_DARK]}
          start={{ x: 0, y: 0 }}
          end={{ x: 1, y: 1 }}
          style={styles.hero}
        >
          <Text style={styles.heroEyebrow}>{t("beauty_myBusiness") || "My Business"}</Text>
          <Text style={styles.heroTitle}>{biz?.name || t("beauty_settings") || "Settings"}</Text>
          <Text style={styles.heroSub}>{t("beauty_settingsSubtitle") || t("beauty_settingsManage") || "Profile & availability"}</Text>
        </LinearGradient>

        {loading ? (
          <ActivityIndicator color={FOREST} style={{ marginTop: 24 }} />
        ) : !biz ? (
          <Text style={styles.muted}>{t("beauty_loadError") || "Could not load business"}</Text>
        ) : (
          <>
            {flagStats ? (
              <View style={styles.statsGrid}>
                <View style={styles.statTile}>
                  <Text style={styles.statVal}>{flagStats.vacation}</Text>
                  <Text style={styles.statLabel}>{t("beauty_vacationMode") || "Vacation"}</Text>
                </View>
                <View style={styles.statTile}>
                  <Text style={styles.statVal}>{flagStats.closed}</Text>
                  <Text style={styles.statLabel}>{t("beauty_temporarilyClosed") || "Closed"}</Text>
                </View>
                <View style={styles.statTile}>
                  <Text style={styles.statVal}>{flagStats.home}</Text>
                  <Text style={styles.statLabel}>{t("beauty_homeServiceAvailable") || "Home"}</Text>
                </View>
                <View style={styles.statTile}>
                  <Text style={styles.statVal}>{flagStats.address}</Text>
                  <Text style={styles.statLabel}>{t("beauty_showPublicAddress") || "Address"}</Text>
                </View>
              </View>
            ) : null}

            <View style={styles.card}>
              <Text style={styles.section}>{t("beauty_businessName") || "Business name"}</Text>
              <TextInput
                style={styles.input}
                value={biz.name}
                onChangeText={(name) => setBiz({ ...biz, name })}
              />
              <Text style={styles.section}>{t("beauty_description") || "Description"}</Text>
              <TextInput
                style={[styles.input, styles.textarea]}
                value={biz.description || ""}
                onChangeText={(description) => setBiz({ ...biz, description })}
                multiline
                textAlignVertical="top"
              />
            </View>

            <View style={styles.card}>
              <Text style={styles.sectionLabel}>{t("beauty_availability") || "Availability"}</Text>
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
                    trackColor={{ true: FOREST }}
                  />
                </View>
              ))}
            </View>

            <View style={styles.card}>
              <Text style={styles.section}>{t("beauty_identityTitle") || "Identity verification"}</Text>
              <Text style={styles.muted}>
                {t("beauty_identityStatus") || "Status"}: {identityStatus || "unverified"}
              </Text>
              {canReuseIdentity && identityStatus !== "verified" ? (
                <Pressable
                  testID="beauty-reuse-identity"
                  style={[styles.btnOutline, reusingIdentity && { opacity: 0.6 }]}
                  disabled={reusingIdentity}
                  onPress={() => {
                    if (!token || !biz?.id) return;
                    setReusingIdentity(true);
                    void reuseBeautyPriorIdentity(biz.id, { token })
                      .then(async () => {
                        setIdentityStatus("verified");
                        setCanReuseIdentity(false);
                        setMessage(t("beauty_identityVerified") || "Identity verified across Flexa modules");
                        await load();
                      })
                      .catch((e: any) => {
                        setMessage(e?.message || t("beauty_loadError") || "Could not reuse identity");
                      })
                      .finally(() => setReusingIdentity(false));
                  }}
                >
                  <Text style={styles.btnOutlineText}>
                    {reusingIdentity
                      ? (t("common_loading") || "…")
                      : (t("beauty_reuseIdentity") || "Reuse verified Flexa identity")}
                  </Text>
                </Pressable>
              ) : null}
              {identityStatus !== "verified" ? (
                <Pressable
                  testID="beauty-open-kyc"
                  style={[styles.btnOutline, canReuseIdentity ? { marginTop: 10 } : null]}
                  onPress={() => router.push("/kyc" as any)}
                >
                  <Text style={styles.btnOutlineText}>
                    {t("beauty_openIdentitySetup") || "Open identity verification (KYC)"}
                  </Text>
                </Pressable>
              ) : null}

              <Text style={[styles.section, { marginTop: 14 }]}>{t("beauty_payoutsTitle") || "Payouts"}</Text>
              <Text style={styles.muted}>
                {t("beauty_payoutsBody") ||
                  "Complete Stripe Connect setup to receive booking payouts directly to your bank account."}
              </Text>
              <Pressable
                testID="beauty-stripe-connect"
                style={[styles.btnOutline, { marginTop: 10 }]}
                onPress={() => {
                  if (!token) {
                    router.push("/auth/login" as any);
                    return;
                  }
                  void (async () => {
                    try {
                      const status = await fetchStripeConnectStatus({ token });
                      const link =
                        status.stripeAccountStatus === "active"
                          ? await createStripeConnectDashboardLink({ token })
                          : await createStripeConnectOnboardLink({ token });
                      await WebBrowser.openBrowserAsync(link.url, {
                        enableDefaultShareMenuItem: false,
                        showInRecents: true,
                      });
                    } catch (e: unknown) {
                      setMessage(e instanceof Error ? e.message : tr("Stripe Connect unavailable"));
                    }
                  })();
                }}
              >
                <Text style={styles.btnOutlineText}>
                  {t("beauty_openStripeConnect") || "Open Stripe Connect"}
                </Text>
              </Pressable>
            </View>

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
      </ScrollView>
      </KeyboardAvoidingView>
    </BeautyShell>
  );
}

const styles = StyleSheet.create({
  scrollContent: { paddingBottom: 28 },
  backRow: { flexDirection: "row", alignItems: "center", gap: 6, marginBottom: 12 },
  back: { color: FOREST, fontWeight: "700", fontSize: 13 },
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
  card: {
    backgroundColor: T.white,
    borderRadius: 16,
    padding: 14,
    marginBottom: 10,
    borderWidth: 1,
    borderColor: "#E2E8F0",
    shadowColor: "#0F172A",
    shadowOpacity: 0.04,
    shadowRadius: 8,
    shadowOffset: { width: 0, height: 2 },
    elevation: 1,
  },
  muted: { color: T.muted, fontSize: 13 },
  section: { fontWeight: "800", color: T.ink, fontSize: 14, marginBottom: 8 },
  sectionLabel: {
    marginBottom: 8,
    fontWeight: "800",
    fontSize: 11,
    color: "#64748B",
    letterSpacing: 0.6,
    textTransform: "uppercase",
  },
  input: {
    backgroundColor: MINT,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: "#A7F3D0",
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
    borderBottomColor: "#E2E8F0",
  },
  switchLabel: { flex: 1, color: T.ink, fontSize: 13, paddingRight: 12 },
  msg: { marginTop: 10, color: FOREST, fontWeight: "600", fontSize: 12 },
  btn: {
    marginTop: 8,
    backgroundColor: FOREST,
    borderRadius: 16,
    paddingVertical: 14,
    alignItems: "center",
  },
  btnOutline: {
    marginTop: 8,
    borderWidth: 1,
    borderColor: "#E2E8F0",
    borderRadius: 12,
    paddingVertical: 12,
    alignItems: "center",
    backgroundColor: MINT,
  },
  btnOutlineText: { color: FOREST_DARK, fontWeight: "800", fontSize: 13 },
  btnText: { color: T.white, fontWeight: "800" },
});