import { Alert } from "@/lib/actionAlert";
import { Avatar } from "./ControlRecords";
import { useControlUI } from "@/components/admin/ControlUI";
/**
 * Native Flexa Control → Push Notifications — parity with web AdminPushNotificationsPage.
 * Same APIs: GET /push/tokens, GET /push/manual-recipients, POST /push/manual-send, POST /push/test-apns.
 */
import { Feather } from "@expo/vector-icons";
import React, { useCallback, useEffect, useRef, useState } from "react";
import {
  ActivityIndicator,
  Modal,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";
import { useAuth } from "@/context/AuthContext";
import { useAdminControl } from "@/context/AdminControlContext";
import { useLanguage } from "@/context/LanguageContext";
import { ApiError, apiRequest } from "@/lib/request";
import { COUNTRY_FLAGS, SUPPORTED_COUNTRIES } from "@/lib/countries";
import { tr } from "@/i18n/nativeScreens";
import colors from "@/constants/colors";

type Audience = "all" | "countries" | "country" | "user";
type TokenCounts = { total: number; apns: number; expo: number; android?: number; ios?: number };
type ManualRecipient = { id: number; name: string; avatar?: string | null; deviceCount: number };
type ManualPushResult = {
  ok: boolean;
  targetedUsers: number;
  acceptedUsers: number;
  acceptedDevices: number;
  failedDevices: number;
  skippedUsers: number;
  inAppStored: number;
  note: string;
};
type PushResult = { ok: boolean; error?: string | null; gone?: boolean };

export function AdminPushNotificationsPanel() {
  const styles=useStyles();
  const { token } = useAuth();
  const { isSuperAdmin, isAdmin } = useAdminControl();
  const { t } = useLanguage();
  const sendLock = useRef(false);

  const [counts, setCounts] = useState<TokenCounts | null>(null);
  const [statsLoading, setStatsLoading] = useState(true);
  const [statsError, setStatsError] = useState<string | null>(null);
  const [refreshing, setRefreshing] = useState(false);

  const [audience, setAudience] = useState<Audience>("all");
  const [selectedCountry, setSelectedCountry] = useState("");
  const [selectedCountries, setSelectedCountries] = useState<string[]>([]);
  const [manualTitle, setManualTitle] = useState("");
  const [manualMessage, setManualMessage] = useState("");
  const [manualUrl, setManualUrl] = useState("/");
  const [recipientSearch, setRecipientSearch] = useState("");
  const [recipients, setRecipients] = useState<ManualRecipient[]>([]);
  const [selectedRecipient, setSelectedRecipient] = useState<ManualRecipient | null>(null);
  const [totalEligibleUsers, setTotalEligibleUsers] = useState(0);
  const [recipientLoading, setRecipientLoading] = useState(false);
  const [manualSending, setManualSending] = useState(false);
  const [manualResult, setManualResult] = useState<ManualPushResult | null>(null);
  const [confirmOpen, setConfirmOpen] = useState(false);

  const [testToken, setTestToken] = useState("");
  const [sendingTest, setSendingTest] = useState(false);
  const [testResult, setTestResult] = useState<PushResult | null>(null);

  const fetchCounts = useCallback(
    async (mode: "initial" | "refresh" = "initial") => {
      if (!token) return;
      if (mode === "refresh") setRefreshing(true);
      else setStatsLoading(true);
      setStatsError(null);
      try {
        const data = await apiRequest<TokenCounts>("/push/tokens", { token });
        setCounts(data);
      } catch (e) {
        setCounts(null);
        setStatsError(
          e instanceof ApiError
            ? e.message
            : e instanceof Error
              ? e.message
              : t("push_statsUnavailable") || "Push stats unavailable",
        );
      } finally {
        setStatsLoading(false);
        setRefreshing(false);
      }
    },
    [token, t],
  );

  useEffect(() => {
    void fetchCounts("initial");
  }, [fetchCounts]);

  useEffect(() => {
    if (!token || !isSuperAdmin) return;
    if (audience !== "user" && audience !== "country" && audience !== "countries" && audience !== "all") {
      return;
    }
    const controller = new AbortController();
    const timer = setTimeout(async () => {
      setRecipientLoading(true);
      try {
        const params = new URLSearchParams();
        if (audience === "user" && recipientSearch.trim()) params.set("q", recipientSearch.trim());
        if (audience === "country" && selectedCountry) params.set("country", selectedCountry);
        if (audience === "countries" && selectedCountries.length > 0) {
          params.set("countries", selectedCountries.join(","));
        }
        const qs = params.toString();
        const data = await apiRequest<{
          recipients?: ManualRecipient[];
          totalEligibleUsers?: number;
        }>(`/push/manual-recipients${qs ? `?${qs}` : ""}`, {
          token,
          signal: controller.signal,
        });
        setRecipients(data.recipients ?? []);
        setTotalEligibleUsers(data.totalEligibleUsers ?? 0);
      } catch (e) {
        if ((e as any)?.name === "AbortError") return;
        setRecipients([]);
        if (audience !== "all") {
          Alert.alert(
            t("push_loadError") || "Could not load users",
            e instanceof Error ? e.message : "",
          );
        }
      } finally {
        setRecipientLoading(false);
      }
    }, 300);
    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [
    audience,
    recipientSearch,
    selectedCountry,
    selectedCountries,
    token,
    isSuperAdmin,
    t,
  ]);

  const canComposeCampaign =
    isSuperAdmin &&
    !!manualTitle.trim() &&
    !!manualMessage.trim() &&
    !(audience === "user" && !selectedRecipient) &&
    !(audience === "country" && !selectedCountry) &&
    !(audience === "countries" && selectedCountries.length < 2);

  const openConfirm = () => {
    if (!canComposeCampaign || manualSending || sendLock.current) return;
    if (audience === "user" && !selectedRecipient) {
      Alert.alert(t("push_chooseUserError") || "Choose a user");
      return;
    }
    if (audience === "country" && !selectedCountry) {
      Alert.alert(t("push_chooseCountryError") || "Choose a country");
      return;
    }
    if (audience === "countries" && selectedCountries.length < 2) {
      Alert.alert(t("push_chooseCountriesError") || "Choose at least two countries");
      return;
    }
    setConfirmOpen(true);
  };

  const sendManualPush = async () => {
    if (!token || !isSuperAdmin || sendLock.current || manualSending) return;
    sendLock.current = true;
    setConfirmOpen(false);
    setManualSending(true);
    setManualResult(null);
    try {
      const data = await apiRequest<ManualPushResult>("/push/manual-send", {
        token,
        method: "POST",
        body: {
          audience,
          country: audience === "country" ? selectedCountry : undefined,
          countries: audience === "countries" ? selectedCountries : undefined,
          userId: audience === "user" ? selectedRecipient!.id : undefined,
          title: manualTitle.trim(),
          message: manualMessage.trim(),
          url: manualUrl.trim() || "/",
        },
      });
      setManualResult(data);
      Alert.alert(
        data.ok
          ? t("push_pushAccepted") || "Notification accepted"
          : t("push_pushPartial") || "Sending finished with some errors",
        tr(t, "push_devicesAccepted", { count: data.acceptedDevices }),
      );
    } catch (e) {
      Alert.alert(
        t("push_sendError") || "The notification could not be sent",
        e instanceof Error ? e.message : "",
      );
    } finally {
      setManualSending(false);
      sendLock.current = false;
    }
  };

  const sendTest = async () => {
    if (!token || sendingTest) return;
    if (!/^[0-9a-f]{32,}$/i.test(testToken.trim())) {
      Alert.alert(t("push_invalidToken") || "Invalid APNs token");
      return;
    }
    setSendingTest(true);
    setTestResult(null);
    try {
      const data = await apiRequest<PushResult>("/push/test-apns", {
        token,
        method: "POST",
        body: { token: testToken.trim() },
      });
      setTestResult(data);
      if (data.ok) {
        Alert.alert(t("push_testToast") || "Notification sent!");
      } else {
        Alert.alert(
          tr(t, "push_testFailure", {
            error: data.error ?? (t("push_unknownError") || "unknown error"),
          }),
        );
      }
    } catch (e) {
      Alert.alert(
        tr(t, "push_networkError", {
          error: e instanceof Error ? e.message : String(e),
        }),
      );
    } finally {
      setSendingTest(false);
    }
  };

  const audienceLabel = (key: Audience, titleKey: string, hintKey: string) => (
    <Pressable
      key={key}
      testID={`button-push-audience-${key}`}
      onPress={() => {
        setAudience(key);
        if (key !== "user") setSelectedRecipient(null);
      }}
      style={[styles.audienceBtn, audience === key && styles.audienceBtnOn]}
    >
      <Text style={[styles.audienceTitle, audience === key && styles.audienceTitleOn]}>
        {t(titleKey)}
      </Text>
      <Text style={styles.audienceHint}>{t(hintKey)}</Text>
    </Pressable>
  );

  const confirmBody =
    audience === "all"
      ? tr(t, "push_confirmAll", { count: totalEligibleUsers || "—" })
      : audience === "countries"
        ? tr(t, "push_confirmCountries", {
            countries: selectedCountries.join(", "),
            count: totalEligibleUsers || "—",
          })
        : audience === "country"
          ? tr(t, "push_confirmCountry", {
              country: selectedCountry,
              count: totalEligibleUsers || "—",
            })
          : tr(t, "push_confirmUser", {
              name: selectedRecipient?.name ?? (t("push_selectedUser") || "user"),
            });

  return (
    <ScrollView
      testID="admin-push-notifications-panel"
      contentContainerStyle={styles.pad}
      refreshControl={
        <RefreshControl
          refreshing={refreshing}
          onRefresh={() => void fetchCounts("refresh")}
          tintColor={colors.flexaGreen}
        />
      }
      keyboardShouldPersistTaps="handled"
    >
      {/* Stats */}
      <View style={styles.card}>
        <View style={styles.cardHead}>
          <Text style={styles.cardTitle}>{t("push_registeredTokens") || "Registered devices"}</Text>
          <Pressable
            onPress={() => void fetchCounts("refresh")}
            disabled={statsLoading}
            hitSlop={8}
            testID="admin-push-stats-refresh"
          >
            <Feather name="refresh-cw" size={16} color="#64748B" />
          </Pressable>
        </View>

        {statsError ? (
          <View style={styles.errorBox} testID="admin-push-stats-error">
            <Text style={styles.errorText}>
              {t("push_statsUnavailable") || "Push stats unavailable"}
            </Text>
            <Text style={styles.errorDetail}>{statsError}</Text>
            <Pressable
              style={styles.retryBtn}
              onPress={() => void fetchCounts("refresh")}
              testID="admin-push-stats-retry"
            >
              <Text style={styles.retryText}>{t("common_retry") || "Try again"}</Text>
            </Pressable>
          </View>
        ) : statsLoading && !counts ? (
          <ActivityIndicator color={colors.flexaGreen} style={{ marginVertical: 12 }} />
        ) : (
          <>
            <View style={styles.statsRow}>
              <View style={[styles.statCell, { backgroundColor: "#EFF6FF" }]}>
                <Text style={[styles.statNum, { color: "#1D4ED8" }]}>
                  {counts?.apns ?? 0}
                </Text>
                <Text style={[styles.statLabel, { color: "#2563EB" }]}>
                  {t("push_apnsIos") || "APNs iOS"}
                </Text>
              </View>
              <View style={[styles.statCell, { backgroundColor: "#F0FDF4" }]}>
                <Text style={[styles.statNum, { color: "#15803D" }]}>
                  {counts?.expo ?? 0}
                </Text>
                <Text style={[styles.statLabel, { color: "#16A34A" }]}>
                  {t("push_expoAndroid") || "Expo Android"}
                </Text>
              </View>
              <View style={[styles.statCell, { backgroundColor: "#F8FAFC" }]}>
                <Text style={[styles.statNum, { color: "#334155" }]}>
                  {counts?.total ?? 0}
                </Text>
                <Text style={[styles.statLabel, { color: "#64748B" }]}>
                  {t("push_total") || "Total"}
                </Text>
              </View>
            </View>
            {(counts?.total ?? 0) === 0 ? (
              <Text style={styles.emptyStats} testID="admin-push-stats-empty">
                {t("push_statsEmpty") || "0 registered devices (not an error)."}
              </Text>
            ) : null}
            {(counts?.apns ?? 0) === 0 ? (
              <View style={styles.warnBox}>
                <Text style={styles.warnTitle}>{t("push_noApnsTitle") || "No APNs token yet"}</Text>
                <Text style={styles.warnBody}>{t("push_noApnsDesc")}</Text>
              </View>
            ) : (
              <View style={styles.okBox}>
                <Text style={styles.okText}>
                  {tr(t, "push_activeDevices", { count: counts!.apns })}
                </Text>
              </View>
            )}
          </>
        )}
      </View>

      {/* Manual campaign — superadmin */}
      <View style={[styles.card, styles.campaignCard]}>
        <Text style={styles.cardTitle}>{t("push_manualTitle") || "Send manual notification"}</Text>
        <Text style={styles.cardSub}>{t("push_manualDescription")}</Text>
        <Text style={styles.distinctNote}>
          {t("push_campaignVsTest") ||
            "Campaign send targets the audience below. Test send only hits the APNs token you paste."}
        </Text>

        {!isSuperAdmin ? (
          <View style={styles.warnBox} testID="admin-push-superadmin-only">
            <Text style={styles.warnTitle}>
              {t("push_superAdminOnly") || "Campaign send requires Super Admin."}
            </Text>
            <Text style={styles.warnBody}>
              {t("push_adminCanTest") || "Admins can still view device stats and send a single-token test."}
            </Text>
          </View>
        ) : (
          <>
            <View style={styles.audienceGrid}>
              {audienceLabel("all", "push_audienceAll", "push_audienceAllHint")}
              {audienceLabel("countries", "push_audienceCountries", "push_audienceCountriesHint")}
              {audienceLabel("country", "push_audienceCountry", "push_audienceCountryHint")}
              {audienceLabel("user", "push_audienceUser", "push_audienceUserHint")}
            </View>

            {audience === "country" ? (
              <View style={styles.block}>
                <Text style={styles.label}>{t("push_chooseCountry")}</Text>
                <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ marginTop: 6 }}>
                  {SUPPORTED_COUNTRIES.map((c) => (
                    <Pressable
                      key={c}
                      testID={`select-push-country-${c}`}
                      onPress={() => setSelectedCountry(c)}
                      style={[styles.chip, selectedCountry === c && styles.chipOn]}
                    >
                      <Text style={styles.chipText}>
                        {COUNTRY_FLAGS[c] ?? "🌍"} {c}
                      </Text>
                    </Pressable>
                  ))}
                </ScrollView>
                {selectedCountry ? (
                  <Text style={styles.meta}>
                    {tr(t, "push_countryUsers", {
                      country: selectedCountry,
                      count: totalEligibleUsers,
                    })}
                  </Text>
                ) : null}
              </View>
            ) : null}

            {audience === "countries" ? (
              <View style={styles.block}>
                <Text style={styles.label}>{t("push_chooseCountries")}</Text>
                <View style={styles.countryChecks}>
                  {SUPPORTED_COUNTRIES.map((c) => {
                    const checked = selectedCountries.includes(c);
                    return (
                      <Pressable
                        key={c}
                        testID={`checkbox-push-country-${c}`}
                        onPress={() =>
                          setSelectedCountries((cur) =>
                            checked ? cur.filter((x) => x !== c) : [...cur, c],
                          )
                        }
                        style={styles.checkRow}
                      >
                        <Feather
                          name={checked ? "check-square" : "square"}
                          size={18}
                          color={checked ? colors.flexaGreen : "#94A3B8"}
                        />
                        <Text style={styles.checkLabel}>
                          {COUNTRY_FLAGS[c] ?? "🌍"} {c}
                        </Text>
                      </Pressable>
                    );
                  })}
                </View>
                <Text style={styles.meta}>
                  {tr(t, "push_selectedCountriesCount", { count: selectedCountries.length })}
                  {selectedCountries.length > 0
                    ? ` — ${tr(t, "push_countriesUsers", { count: totalEligibleUsers })}`
                    : ""}
                </Text>
              </View>
            ) : null}

            {audience === "user" ? (
              <View style={styles.block}>
                <Text style={styles.label}>{t("push_chooseUser")}</Text>
                {selectedRecipient ? (
                  <View style={styles.selectedUser}>
                    <Avatar name={selectedRecipient.name} uri={selectedRecipient.avatar} size={36} />
                    <View style={{ flex: 1 }}>
                      <Text style={styles.rowTitle}>{selectedRecipient.name}</Text>
                      <Text style={styles.meta}>
                        {tr(t, "push_userDeviceCount", {
                          id: selectedRecipient.id,
                          count: selectedRecipient.deviceCount,
                        })}
                      </Text>
                    </View>
                    <Pressable onPress={() => setSelectedRecipient(null)} style={styles.chip}>
                      <Text style={styles.chipText}>{t("push_change") || "Change"}</Text>
                    </Pressable>
                  </View>
                ) : (
                  <>
                    <TextInput
                      style={styles.input}
                      value={recipientSearch}
                      onChangeText={setRecipientSearch}
                      placeholder={t("push_searchUserPlaceholder") || "Name or ID"}
                      autoCapitalize="none"
                      testID="input-push-recipient-search"
                    />
                    <View style={styles.recipientList}>
                      {recipientLoading ? (
                        <Text style={styles.meta}>{t("push_searching") || "Searching…"}</Text>
                      ) : recipients.length === 0 ? (
                        <Text style={styles.meta}>{t("push_noRecipients")}</Text>
                      ) : (
                        recipients.map((r) => (
                          <Pressable
                            key={r.id}
                            testID={`button-push-recipient-${r.id}`}
                            style={styles.recipientRow}
                            onPress={() => setSelectedRecipient(r)}
                          >
                            <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
                              <Avatar name={r.name} uri={r.avatar} size={28} />
                              <Text style={[styles.rowTitle, { flexShrink: 1 }]}>{r.name}</Text>
                            </View>
                            <Text style={styles.meta}>
                              {tr(t, "push_userDeviceCount", {
                                id: r.id,
                                count: r.deviceCount,
                              })}
                            </Text>
                          </Pressable>
                        ))
                      )}
                    </View>
                  </>
                )}
              </View>
            ) : null}

            <View style={styles.block}>
              <View style={styles.labelRow}>
                <Text style={styles.label}>{t("push_titleLabel") || "Title"}</Text>
                <Text style={styles.counter}>{manualTitle.length}/80</Text>
              </View>
              <TextInput
                style={styles.input}
                value={manualTitle}
                onChangeText={(v) => setManualTitle(v.slice(0, 80))}
                placeholder={t("push_titlePlaceholder") || ""}
                testID="input-manual-push-title"
              />
            </View>

            <View style={styles.block}>
              <View style={styles.labelRow}>
                <Text style={styles.label}>{t("push_messageLabel") || "Message"}</Text>
                <Text style={styles.counter}>{manualMessage.length}/240</Text>
              </View>
              <TextInput
                style={[styles.input, styles.textarea]}
                value={manualMessage}
                onChangeText={(v) => setManualMessage(v.slice(0, 240))}
                placeholder={t("push_messagePlaceholder") || ""}
                multiline
                textAlignVertical="top"
                testID="input-manual-push-message"
              />
            </View>

            <View style={styles.block}>
              <Text style={styles.label}>{t("push_urlLabel") || "Page to open"}</Text>
              <TextInput
                style={styles.input}
                value={manualUrl}
                onChangeText={setManualUrl}
                placeholder={t("push_urlPlaceholder") || "/"}
                autoCapitalize="none"
                testID="input-manual-push-url"
              />
              <Text style={styles.meta}>{t("push_urlHint")}</Text>
            </View>

            <Pressable
              style={[styles.primaryBtn, (!canComposeCampaign || manualSending) && styles.btnDisabled]}
              disabled={!canComposeCampaign || manualSending}
              onPress={openConfirm}
              testID="button-send-manual-push"
            >
              {manualSending ? (
                <ActivityIndicator color="#FFF" />
              ) : (
                <>
                  <Feather name="send" size={16} color="#FFF" />
                  <Text style={styles.primaryBtnText}>
                    {t("push_sendButton") || "Send notification"}
                  </Text>
                </>
              )}
            </Pressable>

            {manualResult ? (
              <View
                style={[
                  styles.resultBox,
                  manualResult.failedDevices === 0 ? styles.resultOk : styles.resultWarn,
                ]}
                testID="admin-push-campaign-result"
              >
                <Text style={styles.resultTitle}>
                  {tr(t, "push_resultAccepted", {
                    devices: manualResult.acceptedDevices,
                    users: manualResult.acceptedUsers,
                  })}
                </Text>
                <Text style={styles.resultLine}>
                  {tr(t, "push_resultStored", { count: manualResult.inAppStored })}
                </Text>
                {manualResult.failedDevices > 0 ? (
                  <Text style={styles.resultLine}>
                    {tr(t, "push_resultFailed", { count: manualResult.failedDevices })}
                  </Text>
                ) : null}
                {manualResult.skippedUsers > 0 ? (
                  <Text style={styles.resultLine}>
                    {tr(t, "push_resultSkipped", { count: manualResult.skippedUsers })}
                  </Text>
                ) : null}
                <Text style={styles.resultNote}>{manualResult.note}</Text>
              </View>
            ) : null}
          </>
        )}
      </View>

      {/* Test APNs — admin+ */}
      <View style={styles.card}>
        <Text style={styles.cardTitle}>{t("push_testTitle") || "Test a specific APNs token"}</Text>
        <Text style={styles.cardSub}>{t("push_testDescription")}</Text>
        <Text style={styles.distinctNote}>
          {t("push_testOnlyHint") || "Test delivery goes only to this token — never a full audience."}
        </Text>
        <Text style={styles.label}>{t("push_tokenLabel") || "APNs token (hex)"}</Text>
        <TextInput
          style={[styles.input, styles.mono]}
          value={testToken}
          onChangeText={setTestToken}
          placeholder={t("push_tokenPlaceholder") || ""}
          autoCapitalize="none"
          autoCorrect={false}
          editable={isAdmin || isSuperAdmin}
          testID="input-push-test-token"
        />
        <Pressable
          style={[
            styles.testBtn,
            (sendingTest || !testToken.trim() || !(isAdmin || isSuperAdmin)) && styles.btnDisabled,
          ]}
          disabled={sendingTest || !testToken.trim() || !(isAdmin || isSuperAdmin)}
          onPress={() => void sendTest()}
          testID="button-send-test-push"
        >
          {sendingTest ? (
            <ActivityIndicator color="#FFF" />
          ) : (
            <>
              <Feather name="send" size={16} color="#FFF" />
              <Text style={styles.primaryBtnText}>
                {t("push_testButton") || "Send test notification"}
              </Text>
            </>
          )}
        </Pressable>
        {testResult ? (
          <View
            style={[styles.resultBox, testResult.ok ? styles.resultOk : styles.resultBad]}
            testID="admin-push-test-result"
          >
            <Text style={styles.resultTitle}>
              {testResult.ok
                ? t("push_testSuccess") || "Notification sent successfully"
                : testResult.gone
                  ? t("push_tokenExpired") || "Token expired"
                  : tr(t, "push_testFailure", {
                      error: testResult.error ?? (t("push_unknownError") || "error"),
                    })}
            </Text>
          </View>
        ) : null}
      </View>

      <View style={styles.infoBox}>
        <Text style={styles.infoTitle}>{t("push_howTitle") || "How it works"}</Text>
        <Text style={styles.infoLine}>• {t("push_howStep1")}</Text>
        <Text style={styles.infoLine}>• {t("push_howStep2")}</Text>
        <Text style={styles.infoLine}>• {t("push_howStep3")}</Text>
        <Text style={styles.infoLine}>• {t("push_howStep4")}</Text>
      </View>

      <Modal visible={confirmOpen} transparent animationType="fade" onRequestClose={() => setConfirmOpen(false)}>
        <View style={styles.modalBackdrop}>
          <View style={styles.modalCard} testID="dialog-confirm-manual-push">
            <Text style={styles.cardTitle}>{t("push_confirmTitle") || "Confirm notification"}</Text>
            <Text style={styles.cardSub}>{confirmBody}</Text>
            <View style={styles.previewBox}>
              <Text style={styles.rowTitle}>{manualTitle}</Text>
              <Text style={styles.meta}>{manualMessage}</Text>
              <Text style={styles.linkHint}>
                {tr(t, "push_opens", { url: manualUrl.trim() || "/" })}
              </Text>
            </View>
            <View style={styles.modalActions}>
              <Pressable
                style={styles.chip}
                disabled={manualSending}
                onPress={() => setConfirmOpen(false)}
              >
                <Text style={styles.chipText}>{t("push_cancel") || "Cancel"}</Text>
              </Pressable>
              <Pressable
                style={[styles.primaryBtn, styles.modalSend, manualSending && styles.btnDisabled]}
                disabled={manualSending}
                onPress={() => void sendManualPush()}
                testID="button-confirm-manual-push"
              >
                <Text style={styles.primaryBtnText}>{t("push_confirmSend") || "Yes, send it"}</Text>
              </Pressable>
            </View>
          </View>
        </View>
      </Modal>
    </ScrollView>
  );
}

function useStyles(){
  const ui=useControlUI();
  return React.useMemo(()=>StyleSheet.create({
  pad: { width:"100%",maxWidth:820,alignSelf:"center",padding: 16, paddingBottom: 48, gap: 12 },
  card: {
    backgroundColor: ui.card,
    borderRadius: 16,
    padding: 16,
    borderWidth: 1,
    borderColor: ui.border,
    gap: 10,
  },
  campaignCard: { borderColor: ui.green },
  cardHead: { flexDirection: "row", alignItems: "center", justifyContent: "space-between" },
  cardTitle: { fontSize: 18,flexShrink:1, fontWeight: "800", color: ui.text },
  cardSub: { fontSize: 12, color: ui.muted, lineHeight: 17 },
  distinctNote: {
    fontSize: 12,
    fontWeight: "600",
    color: "#0369A1",
    backgroundColor: "#F0F9FF",
    padding: 8,
    borderRadius: 10,
    overflow: "hidden",
  },
  statsRow: { flexDirection: "row", gap: 8 },
  statCell: { flex: 1, borderRadius: 12, paddingVertical: 12, alignItems: "center", gap: 2 },
  statNum: { fontSize: 20, fontWeight: "800" },
  statLabel: { fontSize: 10, fontWeight: "700", textAlign: "center" },
  emptyStats: { fontSize: 12, color: ui.muted, fontWeight: "600" },
  warnBox: {
    backgroundColor: "#FFFBEB",
    borderColor: "#FDE68A",
    borderWidth: 1,
    borderRadius: 12,
    padding: 12,
    gap: 4,
  },
  warnTitle: { fontSize: 13, fontWeight: "800", color: "#B45309" },
  warnBody: { fontSize: 12, color: "#92400E", lineHeight: 16 },
  okBox: {
    backgroundColor: "#F0FDF4",
    borderColor: "#BBF7D0",
    borderWidth: 1,
    borderRadius: 12,
    padding: 12,
  },
  okText: { fontSize: 12, fontWeight: "700", color: "#166534" },
  errorBox: {
    backgroundColor: "#FEF2F2",
    borderColor: "#FECACA",
    borderWidth: 1,
    borderRadius: 12,
    padding: 12,
    gap: 6,
  },
  errorText: { fontSize: 13, fontWeight: "800", color: "#B91C1C" },
  errorDetail: { fontSize: 12, color: "#991B1B" },
  retryBtn: {
    alignSelf: "flex-start",
    backgroundColor: "#FEE2E2",
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 999,
  },
  retryText: { fontSize: 12, fontWeight: "800", color: "#B91C1C" },
  audienceGrid: { gap: 8 },
  audienceBtn: {
    borderWidth: 1,
    borderColor: ui.border,
    borderRadius: 12,
    padding: 12,
  },
  audienceBtnOn: { borderColor:ui.green,backgroundColor:ui.mint },
  audienceTitle: { fontSize: 13, fontWeight: "800", color: ui.text },
  audienceTitleOn: { color: ui.green },
  audienceHint: { fontSize: 12, color: ui.muted, marginTop: 2 },
  block: { gap: 6 },
  label: {
    fontSize: 10,
    fontWeight: "800",
    color: ui.muted,
    textTransform: "uppercase",
    letterSpacing: 0.4,
  },
  labelRow: { flexDirection: "row", justifyContent: "space-between", alignItems: "center" },
  counter: { fontSize: 12, color: "#94A3B8" },
  input: { minHeight:46,
    borderWidth: 1,
    borderColor: ui.border,
    borderRadius: 12,
    paddingHorizontal: 12,
    paddingVertical: 10,
    fontSize: 14,
    color: ui.text,
    backgroundColor: ui.card,
  },
  textarea: { minHeight: 96 },
  mono: { fontFamily: "Courier", fontSize: 12 },
  meta: { fontSize: 12, color: ui.muted },
  chip: { minHeight:44,justifyContent:"center",
    backgroundColor: ui.chip,
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 999,
    marginRight: 8,
  },
  chipOn: { backgroundColor: "#DBEAFE" },
  chipText: { fontSize: 12, fontWeight: "700", color: "#334155" },
  countryChecks: {
    borderWidth: 1,
    borderColor: ui.border,
    borderRadius: 12,
    padding: 8,
    maxHeight: 200,
  },
  checkRow: { minHeight:44, flexDirection: "row", alignItems: "center", gap: 8, paddingVertical: 6 },
  checkLabel: { fontSize: 13, color: ui.text },
  selectedUser: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    borderWidth: 1,
    borderColor: "#93C5FD",
    backgroundColor: "#EFF6FF",
    borderRadius: 12,
    padding: 12,
  },
  rowTitle: { fontSize: 14, fontWeight: "800", color: ui.text },
  recipientList: {
    borderWidth: 1,
    borderColor: ui.border,
    borderRadius: 12,
    maxHeight: 180,
    overflow: "hidden",
  },
  recipientRow: { padding: 12, borderBottomWidth: 1, borderBottomColor: ui.chip },
  primaryBtn: {
    backgroundColor: "#2563EB",
    borderRadius: 12,
    paddingVertical: 14,
    alignItems: "center",
    justifyContent: "center",
    flexDirection: "row",
    gap: 8,
  },
  testBtn: {
    backgroundColor: "#F97316",
    borderRadius: 12,
    paddingVertical: 14,
    alignItems: "center",
    justifyContent: "center",
    flexDirection: "row",
    gap: 8,
    marginTop: 4,
  },
  primaryBtnText: { color: "#FFF", fontWeight: "800", fontSize: 14 },
  btnDisabled: { opacity: 0.45 },
  resultBox: { borderRadius: 12, borderWidth: 1, padding: 12, gap: 4 },
  resultOk: { backgroundColor: "#F0FDF4", borderColor: "#BBF7D0" },
  resultWarn: { backgroundColor: "#FFFBEB", borderColor: "#FDE68A" },
  resultBad: { backgroundColor: "#FEF2F2", borderColor: "#FECACA" },
  resultTitle: { fontSize: 13, fontWeight: "800", color: "#152131" },
  resultLine: { fontSize: 12, color: "#334155" },
  resultNote: { fontSize: 12, color: ui.muted, marginTop: 4 },
  infoBox: {
    borderWidth: 1,
    borderStyle: "dashed",
    borderColor: "#FDBA74",
    backgroundColor: "#FFF7ED",
    borderRadius: 16,
    padding: 14,
    gap: 4,
  },
  infoTitle: { fontSize: 12, fontWeight: "800", color: "#C2410C", marginBottom: 4 },
  infoLine: { fontSize: 12, color: "#9A3412", lineHeight: 16 },
  modalBackdrop: {
    flex: 1,
    backgroundColor: "rgba(0,0,0,0.55)",
    justifyContent: "flex-end",
    padding: 16,
  },
  modalCard: {
    backgroundColor: ui.card,
    borderRadius: 20,
    padding: 18,
    gap: 12,
  },
  previewBox: {
    backgroundColor: ui.bg,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: ui.border,
    padding: 12,
    gap: 4,
  },
  linkHint: { fontSize: 12, color: "#2563EB", fontWeight: "600" },
  modalActions: { flexDirection: "row", gap: 10, alignItems: "center" },
  modalSend: { flex: 1, marginLeft: 4 },
}),[ui.isDark]);
}
