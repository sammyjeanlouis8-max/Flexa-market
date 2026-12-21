/**
 * Native KYC — GET /api/kyc/status + POST /api/kyc/submit (multipart).
 */
import { Feather } from "@expo/vector-icons";
import { Image } from "expo-image";
import { type Href, useFocusEffect, useRouter } from "expo-router";
import React, { useCallback, useState } from "react";
import {
  ActivityIndicator,
  Alert,
  AppState,
  Linking,
  Pressable,
  ScrollView,
  StyleSheet,
  Switch,
  Text,
  TextInput,
  View,
} from "react-native";
import { AppHeader } from "@/components/shell/AppHeader";
import colors from "@/constants/colors";
import { useAuth } from "@/context/AuthContext";
import { useLanguage } from "@/context/LanguageContext";
import { getApiBase } from "@/lib/api";
import { startBeautyConversation } from "@/lib/beautyApi";
import {
  clearHomeServiceResume,
  loadHomeServiceResume,
} from "@/lib/customerHomeServiceAccess";
import { fetchKycStatus, type KycStatus, submitKyc } from "@/lib/kycApi";
import { startServicesConversation } from "@/lib/servicesApi";
import { identityCopy } from "../../../lib/identityCopy";

const DOC_TYPES = [
  { id: "national_id" as const, label: "National ID" },
  { id: "passport" as const, label: "Passport" },
  { id: "driving_license" as const, label: "Driving license" },
];

const STATUS_BORDER: Record<string, string> = {
  approved: colors.flexaGreen,
  pending: "#F59E0B",
  rejected: colors.light.destructive,
};

function statusBorderColor(status?: string | null): string {
  if (!status) return colors.light.border;
  return STATUS_BORDER[status] ?? colors.light.mutedForeground;
}

export default function KycScreen() {
  const { user } = useAuth();
  return <KycAccount key={user?.id ?? "guest"} />;
}
function KycAccount() {
  const router = useRouter();
  const { t, lang } = useLanguage();
  const label = identityCopy(lang);
  const [backUri, setBack] = useState<string | null>(null);
  const [consent, setConsent] = useState(false);
  const [merchant, enter] = useState("");
  const { token, refreshUser, isLoading: authLoading } = useAuth();
  const [status, setStatus] = useState<KycStatus | null>(null);
  const [docType, setDocType] =
    useState<(typeof DOC_TYPES)[number]["id"]>("national_id");
  const [documentUri, setDocumentUri] = useState<string | null>(null);
  const [selfieUri, setSelfieUri] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [progress, report] = useState<number | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    if (!token) return;
    setLoading(true);
    try {
      const s = await fetchKycStatus({ token });
      setStatus(s);
      if (s.draftType) setDocType(s.draftType);
      setError(null);
      // After approval, resume home-service chat if a context was saved.
      const approved = s.identityEligible;
      if (approved) {
        const resume = await loadHomeServiceResume();
        if (resume?.businessId) {
          await clearHomeServiceResume();
          try {
            if (resume.module === "beauty") {
              const conv = await startBeautyConversation(
                {
                  businessId: resume.businessId,
                  serviceId: resume.serviceId ?? undefined,
                  serviceLocation: resume.serviceLocation || "at_customer",
                },
                { token },
              );
              router.replace(`/chat/${conv.id}` as Href);
              return;
            }
            const conv = await startServicesConversation(
              {
                businessId: resume.businessId,
                offeringId: resume.offeringId ?? resume.serviceId ?? null,
                serviceLocation: resume.serviceLocation || "at_customer",
              },
              { token },
            );
            router.replace(`/chat/${conv.id}` as Href);
            return;
          } catch {
            if (resume.returnPath) router.replace(resume.returnPath as Href);
          }
        }
      }
    } catch {
      setError(identityCopy(lang)("error"));
    } finally {
      setLoading(false);
    }
  }, [token, router, lang]);

  useFocusEffect(
    useCallback(() => {
      if (!authLoading && !token) {
        router.replace("/auth/login");
        return;
      }
      if (token) void load();
    }, [authLoading, token, router, load]),
  );

  const pick = async (kind: "document" | "selfie" | "back") => {
    const { presentPhotoSourceMenu } = await import("@/lib/nativePhotoPicker");
    const [photo] = await presentPhotoSourceMenu({
      cameraOnly: kind === "selfie",
      frontCamera: kind === "selfie",
      copy: { title: label(kind) },
      quality: 0.85,
    });
    if (!photo) return;
    if (kind === "document") setDocumentUri(photo.localUri);
    else if (kind === "back") setBack(photo.localUri);
    else setSelfieUri(photo.localUri);
  };

  const onSubmit = async () => {
    if (!token || !status || !consent) return;
    if (!documentUri || !selfieUri) {
      Alert.alert(label("title"), label("error"));
      return;
    }
    setBusy(true);
    try {
      await submitKyc(
        {
          docType,
          documentUri,
          selfieUri,
          backUri,
          country: status.country,
          version: status.policy?.version ?? "",
          progress: report,
          consent,
        },
        { token },
      );
      setDocumentUri(null);
      setBack(null);
      setSelfieUri(null);
      setConsent(false);
      await refreshUser();
      await load();
    } catch {
      Alert.alert(label("title"), label("error"));
    } finally {
      report(null);
      setBusy(false);
    }
  };

  const state = status?.identityStatus ?? "";
  const canSubmit =
    status && !["VERIFIED", "PENDING_REVIEW", "REVOKED"].includes(state);
  React.useEffect(() => {
    if (busy || (state !== "IN_PROGRESS" && state !== "PENDING_REVIEW")) return;
    const sub = AppState.addEventListener("change", (s) => {
      if (s === "active") void load();
    });
    const timer = setInterval(() => {
      if (AppState.currentState === "active") void load();
    }, 30000);
    return () => {
      sub.remove();
      clearInterval(timer);
    };
  }, [load, state, busy]);
  async function action(path: string, body: object) {
    setBusy(true);
    try {
      const r = await fetch(getApiBase() + "/kyc/" + path, {
        method:
          path === "evidence"
            ? "DELETE"
            : path === "representative"
              ? "PUT"
              : "POST",
        headers: {
          Authorization: "Bearer " + token,
          "Content-Type": "application/json",
        },
        body: JSON.stringify(body),
      });
      if (!r.ok) throw Error();
      if (path === "session") {
        const { url } = await r.json();
        await Linking.openURL(url);
      }
      await load();
    } catch {
      setError(label("error"));
    } finally {
      setBusy(false);
    }
  }
  const button = (key: string, onPress: () => void, disabled = false) => (
    <Pressable
      accessibilityRole="button"
      onPress={onPress}
      disabled={busy || disabled}
      style={[styles.submit, (disabled || busy) && styles.submitDisabled]}
    >
      <Text style={styles.submitText}>{label(key)}</Text>
    </Pressable>
  );
  return (
    <View style={styles.root}>
      <AppHeader
        title={t("kycTitle") || "Identity verification"}
        showBrand={true}
        showBack
        showCart={false}
      />
      {loading ? (
        <View style={styles.center}>
          <ActivityIndicator color={colors.flexaGreen} />
        </View>
      ) : (
        <ScrollView contentContainerStyle={styles.pad}>
          {error ? <Text style={styles.error}>{error}</Text> : null}

          <Feather
            name="shield"
            color={colors.flexaGreen}
            size={54}
            style={{ alignSelf: "center" }}
          />
          <Text style={styles.hint}>{label("intro")}</Text>
          {status && (
            <View
              style={[
                styles.statusCard,
                { borderLeftColor: statusBorderColor(status.status) },
              ]}
            >
              <Text style={styles.statusLabel}>{status.country}</Text>
              <Text style={styles.statusValue}>{label(state)}</Text>
              {!!status.rejectionReason && (
                <Text style={styles.reject}>{status.rejectionReason}</Text>
              )}
              {state === "REJECTED" &&
                button("appeal", () => action("appeal", {}))}
              {state === "VERIFIED" &&
                (status.suspended ? (
                  <Text>{label("suspended")}</Text>
                ) : (
                  <>
                    {button("delivery", () => router.push("/sell" as Href))}
                    {status.delegation && (
                      <>
                        <Text style={styles.label}>{label("merchant")}</Text>
                        <TextInput
                          style={styles.chip}
                          keyboardType="number-pad"
                          value={merchant}
                          placeholder={String(status.representativeFor ?? "")}
                          onChangeText={enter}
                        />
                        {button(
                          "save",
                          () =>
                            action("representative", {
                              merchantId: Number(merchant),
                            }),
                          !merchant,
                        )}
                      </>
                    )}
                    {!!status.representativeFor &&
                      button("remove", () =>
                        action("representative", { merchantId: null }),
                      )}
                  </>
                ))}
            </View>
          )}
          {canSubmit &&
            status &&
            (!status.hosted && !status.manual ? (
              <Text>{label("unavailable")}</Text>
            ) : (
              <>
                {status.policy && (
                  <Text
                    accessibilityRole="link"
                    style={styles.label}
                    onPress={() =>
                      void Linking.openURL(
                        status.policy?.noticeUrl ?? "",
                      ).catch(() => setError(label("error")))
                    }
                  >
                    {label("privacy")}
                  </Text>
                )}
                <Text style={styles.hint}>{label("consent")}</Text>
                <Switch
                  accessibilityLabel={label("consent")}
                  value={consent}
                  onValueChange={setConsent}
                />
                {status.hosted &&
                  button(
                    "continue",
                    () =>
                      action("session", {
                        country: status.country,
                        consent,
                        version: status.policy?.version,
                      }),
                    !consent,
                  )}
                {status.manual && state !== "IN_PROGRESS" && (
                  <>
                    <Text style={styles.label}>{label("manual")}</Text>
                    <View style={styles.chipRow}>
                      {DOC_TYPES.map(({ id }) => (
                        <Pressable
                          key={id}
                          style={[styles.chip, id === docType && styles.chipOn]}
                          onPress={() => {
                            setDocType(id);
                            void fetch(getApiBase() + "/kyc/draft", {
                              method: "PUT",
                              headers: {
                                Authorization: "Bearer " + token,
                                "Content-Type": "application/json",
                              },
                              body: JSON.stringify({ docType: id }),
                            })
                              .then((r) => {
                                if (!r.ok) setError(label("error"));
                              })
                              .catch(() => setError(label("error")));
                            setDocumentUri(null);
                            setBack(null);
                          }}
                        >
                          <Text
                            style={[
                              styles.chipText,
                              id === docType && styles.chipTextOn,
                            ]}
                          >
                            {label(id)}
                          </Text>
                        </Pressable>
                      ))}
                    </View>
                    {(["document", "back", "selfie"] as const).map((kind) => {
                      if (kind === "back" && docType === "passport")
                        return null;
                      const uri =
                        kind === "back"
                          ? backUri
                          : kind === "selfie"
                            ? selfieUri
                            : documentUri;
                      return (
                        <Pressable
                          key={kind}
                          disabled={!consent || busy}
                          style={styles.upload}
                          onPress={() =>
                            pick(kind).catch(() => setError(label("error")))
                          }
                        >
                          <Text style={styles.uploadText}>{label(kind)}</Text>
                          {uri && (
                            <Image
                              accessibilityLabel={label(kind)}
                              cachePolicy="none"
                              source={{ uri }}
                              contentFit="contain"
                              style={styles.preview}
                            />
                          )}
                        </Pressable>
                      );
                    })}
                    {button(
                      "submit",
                      onSubmit,
                      !consent ||
                        !documentUri ||
                        !selfieUri ||
                        (docType !== "passport" && !backUri),
                    )}
                  </>
                )}
              </>
            ))}
          {button("retry", load)}
          {progress !== null && (
            <Text accessibilityLiveRegion="polite">
              {label("saving")} {progress}%
            </Text>
          )}
          {status?.hasEvidence &&
            button("erase", () =>
              Alert.alert(label("erase"), label("confirmErase"), [
                { text: label("cancel"), style: "cancel" },
                {
                  text: label("erase"),
                  style: "destructive",
                  onPress: () => void action("evidence", {}),
                },
              ]),
            )}
          {!!status?.history?.length && (
            <Text style={styles.label}>{label("history")}</Text>
          )}
          {status?.history?.map((h) => (
            <Text key={h.id} style={styles.meta}>
              {new Date(h.occurred_at).toLocaleString()} · {label(h.event)}
            </Text>
          ))}
        </ScrollView>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.light.background },
  center: { flex: 1, alignItems: "center", justifyContent: "center" },
  pad: {
    width: "100%",
    maxWidth: 640,
    alignSelf: "center",
    gap: 12,
    padding: 16,
    paddingBottom: 48,
  },
  error: { color: colors.light.destructive, marginBottom: 12 },
  statusCard: {
    backgroundColor: colors.light.card,
    borderRadius: colors.radius,
    borderWidth: 1,
    borderColor: colors.light.border,
    borderLeftWidth: 4,
    padding: 14,
    marginBottom: 16,
  },
  statusLabel: {
    fontSize: 12,
    color: colors.light.mutedForeground,
    fontWeight: "600",
  },
  statusValue: {
    marginTop: 4,
    fontSize: 20,
    fontWeight: "800",
    color: colors.flexaGreen,
    textTransform: "capitalize",
  },
  statusPending: { color: "#D97706" },
  statusRejected: { color: colors.light.destructive },
  reject: { marginTop: 8, color: colors.light.destructive },
  meta: { marginTop: 6, fontSize: 12, color: colors.light.mutedForeground },
  label: {
    marginTop: 16,
    marginBottom: 8,
    fontSize: 13,
    fontWeight: "700",
    color: colors.flexaEmerald,
  },
  chipRow: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  chip: {
    paddingHorizontal: 12,
    paddingVertical: 10,
    borderRadius: 10,
    backgroundColor: colors.light.secondary,
    borderWidth: 1,
    borderColor: colors.light.border,
  },
  chipOn: {
    backgroundColor: colors.flexaGreen,
    borderColor: colors.flexaGreen,
  },
  chipText: {
    fontSize: 12,
    fontWeight: "700",
    color: colors.light.mutedForeground,
  },
  chipTextOn: { color: colors.light.primaryForeground },
  upload: {
    minHeight: 132,
    borderRadius: colors.radius,
    borderWidth: 1.5,
    borderStyle: "dashed",
    borderColor: colors.flexaGreen,
    backgroundColor: colors.flexaEmeraldLight,
    alignItems: "center",
    justifyContent: "center",
    overflow: "hidden",
  },
  uploadInner: { alignItems: "center", padding: 16, gap: 6 },
  uploadIconBox: {
    width: 52,
    height: 52,
    borderRadius: 12,
    backgroundColor: colors.light.card,
    borderWidth: 1,
    borderColor: colors.light.border,
    alignItems: "center",
    justifyContent: "center",
    marginBottom: 4,
  },
  uploadText: { fontWeight: "800", fontSize: 15, color: colors.flexaGreenDeep },
  uploadSub: {
    fontSize: 12,
    color: colors.light.mutedForeground,
    textAlign: "center",
  },
  preview: { width: "100%", height: 160 },
  submit: {
    marginTop: 22,
    backgroundColor: colors.flexaGreen,
    borderRadius: colors.radius,
    paddingVertical: 16,
    alignItems: "center",
    width: "100%",
  },
  submitDisabled: { opacity: 0.6 },
  submitText: {
    color: colors.light.primaryForeground,
    fontSize: 16,
    fontWeight: "800",
  },
  hint: { marginTop: 16, color: colors.light.mutedForeground, lineHeight: 20 },
});
