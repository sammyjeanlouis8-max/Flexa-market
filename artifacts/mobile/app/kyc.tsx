/**
 * Native KYC — GET /api/kyc/status + POST /api/kyc/submit (multipart).
 */
import { Feather } from "@expo/vector-icons";
import { Image } from "expo-image";
import { useFocusEffect, useRouter } from "expo-router";
import React, { useCallback, useState } from "react";
import {
  ActivityIndicator,
  Alert,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from "react-native";
import { AppHeader } from "@/components/shell/AppHeader";
import colors from "@/constants/colors";
import { useAuth } from "@/context/AuthContext";
import { useLanguage } from "@/context/LanguageContext";
import { controlLabel } from "@/lib/controlDesign";
import {
  clearHomeServiceResume,
  loadHomeServiceResume,
} from "@/lib/customerHomeServiceAccess";
import { fetchKycStatus, submitKyc, type KycStatus } from "@/lib/kycApi";
import { startBeautyConversation } from "@/lib/beautyApi";
import { startServicesConversation } from "@/lib/servicesApi";
import { RetryError } from "@/components/RetryError";
import { useScreenText } from "@/hooks/useScreenText";

const DOC_TYPES = [
  { id: "national_id" as const, label: "National ID" },
  { id: "passport" as const, label: "Passport" },
  { id: "driving_license" as const, label: "Driving license" },
];

const KYC_STEPS = ["Document", "ID photo", "Selfie"] as const;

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
  const tr = useScreenText();
  const router = useRouter();
  const { t, lang } = useLanguage();
  const { token, refreshUser, isLoading: authLoading } = useAuth();
  const [status, setStatus] = useState<KycStatus | null>(null);
  const [docType, setDocType] = useState<(typeof DOC_TYPES)[number]["id"]>("national_id");
  const [documentUri, setDocumentUri] = useState<string | null>(null);
  const [selfieUri, setSelfieUri] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    if (!token) return;
    setLoading(true);
    try {
      const s = await fetchKycStatus({ token });
      setStatus(s);
      setError(null);
      // After approval, resume home-service chat if a context was saved.
      const approved = String(s?.status || "").toLowerCase() === "approved";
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
              router.replace(`/chat/${conv.id}` as any);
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
            router.replace(`/chat/${conv.id}` as any);
            return;
          } catch {
            if (resume.returnPath) router.replace(resume.returnPath as any);
          }
        }
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : tr("Could not load KYC status"));
    } finally {
      setLoading(false);
    }
  }, [token, router]);

  useFocusEffect(
    useCallback(() => {
      if (!authLoading && !token) {
        router.replace("/auth/login");
        return;
      }
      if (token) void load();
    }, [authLoading, token, router, load]),
  );

  const pick = async (kind: "document" | "selfie") => {
    const { presentPhotoSourceMenu } = await import("@/lib/nativePhotoPicker");
    const [photo] = await presentPhotoSourceMenu({
      cameraOnly: kind === "selfie",
      frontCamera: kind === "selfie",
      copy: { title: kind === "selfie" ? tr("Selfie") : tr("ID document") },
      quality: 0.85,
    });
    if (!photo) return;
    if (kind === "document") setDocumentUri(photo.localUri);
    else setSelfieUri(photo.localUri);
  };

  const onSubmit = async () => {
    if (!token) return;
    if (!documentUri || !selfieUri) {
      Alert.alert(tr("Photos required"), tr("Upload both ID document and selfie."));
      return;
    }
    setBusy(true);
    try {
      await submitKyc(
        { docType, documentUri, selfieUri },
        { token },
      );
      await refreshUser();
      await load();
      Alert.alert(tr("Submitted"), tr("Your documents are pending review."));
    } catch (e) {
      Alert.alert(tr("Submit failed"), e instanceof Error ? e.message : tr("Try again"));
    } finally {
      setBusy(false);
    }
  };

  const canSubmit =
    status &&
    status.status !== "approved" &&
    status.status !== "pending";

  const activeStep = documentUri ? (selfieUri ? 3 : 2) : 1;

  return (
    <View style={styles.root}>
      <AppHeader title={t("kycTitle") || tr("Identity verification")} showBrand={false} showBack showCart={false} />
      {loading ? (
        <View style={styles.center}>
          <ActivityIndicator color={colors.flexaGreen} />
        </View>
      ) : (
        <ScrollView contentContainerStyle={styles.pad}>
          {error ? <RetryError message={error} onRetry={() => load()} /> : null}

          <View
            style={[
              styles.statusCard,
              { borderLeftColor: statusBorderColor(status?.status) },
            ]}
          >
            <Text style={styles.statusLabel}>{tr("Status")}</Text>
            <Text
              style={[
                styles.statusValue,
                status?.status === "pending" && styles.statusPending,
                status?.status === "rejected" && styles.statusRejected,
              ]}
            >
              {controlLabel(lang, status?.status || "not_submitted", String(status?.status || "").replace(/_/g, " "))}
            </Text>
            {status?.rejectionReason ? (
              <Text style={styles.reject}>{tr("Reason:")} {status.rejectionReason}</Text>
            ) : null}
            {status?.submittedAt ? (
              <Text style={styles.meta}>{tr("Submitted")} {new Date(status.submittedAt).toLocaleString()}</Text>
            ) : null}
          </View>

          {canSubmit ? (
            <>
              <View style={styles.stepRow} accessibilityRole="tablist">
                {KYC_STEPS.map((label, i) => {
                  const n = i + 1;
                  const done = n < activeStep;
                  const active = n === activeStep;
                  return (
                    <React.Fragment key={label}>
                      {i > 0 ? (
                        <View style={[styles.stepLine, done && styles.stepLineDone]} />
                      ) : null}
                      <View style={styles.stepItem}>
                        <View
                          style={[
                            styles.stepDot,
                            done && styles.stepDotDone,
                            active && styles.stepDotActive,
                          ]}
                        >
                          {done ? (
                            <Feather name="check" size={12} color="#fff" />
                          ) : (
                            <Text style={[styles.stepNum, active && styles.stepNumActive]}>{n}</Text>
                          )}
                        </View>
                        <Text
                          style={[styles.stepLabel, (done || active) && styles.stepLabelOn]}
                          numberOfLines={1}
                        >
                          {tr(label)}
                        </Text>
                      </View>
                    </React.Fragment>
                  );
                })}
              </View>

              <Text style={styles.label}>{tr("Document type")}</Text>
              <View style={styles.chipRow}>
                {DOC_TYPES.map((d) => (
                  <Pressable testID="auto-kyc-bd5eb352"
                    key={d.id}
                    style={[styles.chip, docType === d.id && styles.chipOn]}
                    onPress={() => setDocType(d.id)}
                  >
                    <Text style={[styles.chipText, docType === d.id && styles.chipTextOn]}>
                      {tr(d.label)}
                    </Text>
                  </Pressable>
                ))}
              </View>

              <Text style={styles.label}>{tr("ID document")}</Text>
              <Pressable testID="auto-kyc-8b18fd9c" style={styles.upload} onPress={() => void pick("document")}>
                {documentUri ? (
                  <Image source={{ uri: documentUri }} style={styles.preview} contentFit="cover" />
                ) : (
                  <View style={styles.uploadInner}>
                    <View style={styles.uploadIconBox}>
                      <Feather name="file-text" size={22} color={colors.flexaGreen} />
                    </View>
                    <Text style={styles.uploadText}>{tr("Choose document photo")}</Text>
                    <Text style={styles.uploadSub}>{tr("Clear photo of the front of your ID")}</Text>
                  </View>
                )}
              </Pressable>

              <Text style={styles.label}>{tr("Selfie")}</Text>
              <Pressable testID="auto-kyc-faa55a34" style={styles.upload} onPress={() => void pick("selfie")}>
                {selfieUri ? (
                  <Image source={{ uri: selfieUri }} style={styles.preview} contentFit="cover" />
                ) : (
                  <View style={styles.uploadInner}>
                    <View style={styles.uploadIconBox}>
                      <Feather name="camera" size={22} color={colors.flexaGreen} />
                    </View>
                    <Text style={styles.uploadText}>{t("uiSelfie")}</Text>
                    <Text style={styles.uploadSub}>{tr("Face clearly visible, good lighting")}</Text>
                  </View>
                )}
              </Pressable>

              <Pressable testID="auto-kyc-6eb29684"
                style={[styles.submit, busy && styles.submitDisabled]}
                disabled={busy}
                onPress={() => void onSubmit()}
              >
                {busy ? (
                  <ActivityIndicator color="#fff" />
                ) : (
                  <Text style={styles.submitText}>{tr("Submit for review")}</Text>
                )}
              </Pressable>
            </>
          ) : (
            <Text style={styles.hint}>
              {status?.status === "approved"
                ? tr("Your identity is verified.")
                : tr("Your submission is pending review. You cannot resubmit until a decision is made.")}
            </Text>
          )}
        </ScrollView>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.light.background },
  center: { flex: 1, alignItems: "center", justifyContent: "center" },
  pad: { padding: 16, paddingBottom: 48 },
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
  statusLabel: { fontSize: 12, color: colors.light.mutedForeground, fontWeight: "600" },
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
  stepRow: {
    flexDirection: "row",
    alignItems: "flex-start",
    justifyContent: "space-between",
    marginBottom: 20,
    paddingHorizontal: 4,
  },
  stepItem: { alignItems: "center", flex: 1, minWidth: 0 },
  stepLine: {
    flex: 0.5,
    height: 2,
    backgroundColor: colors.light.border,
    marginTop: 13,
    maxWidth: 32,
  },
  stepLineDone: { backgroundColor: colors.flexaGreen },
  stepDot: {
    width: 28,
    height: 28,
    borderRadius: 14,
    borderWidth: 2,
    borderColor: colors.light.border,
    backgroundColor: colors.light.card,
    alignItems: "center",
    justifyContent: "center",
  },
  stepDotDone: {
    borderColor: colors.flexaGreen,
    backgroundColor: colors.flexaGreen,
  },
  stepDotActive: {
    borderColor: colors.flexaGreen,
    backgroundColor: colors.flexaEmeraldLight,
  },
  stepNum: { fontSize: 12, fontWeight: "800", color: colors.light.mutedForeground },
  stepNumActive: { color: colors.flexaGreenDeep },
  stepLabel: {
    marginTop: 6,
    fontSize: 11,
    fontWeight: "600",
    color: colors.light.mutedForeground,
    textAlign: "center",
  },
  stepLabelOn: { color: colors.flexaGreenDeep, fontWeight: "700" },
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
  chipOn: { backgroundColor: colors.flexaGreen, borderColor: colors.flexaGreen },
  chipText: { fontSize: 12, fontWeight: "700", color: colors.light.mutedForeground },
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
  uploadSub: { fontSize: 12, color: colors.light.mutedForeground, textAlign: "center" },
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
  submitText: { color: colors.light.primaryForeground, fontSize: 16, fontWeight: "800" },
  hint: { marginTop: 16, color: colors.light.mutedForeground, lineHeight: 20 },
});
