import { Feather } from "@expo/vector-icons";
import { useRouter } from "expo-router";
import React, { useCallback, useEffect, useState } from "react";
import {
  ActivityIndicator,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from "react-native";
import { AutopartsShell } from "@/components/autoparts/AutopartsShell";
import { useAuth } from "@/context/AuthContext";
import { useLanguage } from "@/context/LanguageContext";
import { fetchMyAutopartsStores, type AutopartsStore } from "@/lib/autopartsApi";
import { autopartsTheme as T } from "@/lib/autopartsTheme";
import { ModuleReviewBanner } from "@/components/ModuleReviewBanner";
import { useScreenText } from "@/hooks/useScreenText";

const STATUS_COPY: Record<string, { titleKey: string; bodyKey: string; fallbackTitle: string; fallbackBody: string }> = {
  draft: {
    titleKey: "autoparts_statusDraftTitle",
    bodyKey: "autoparts_statusDraftBody",
    fallbackTitle: "Draft",
    fallbackBody: "Continue your registration whenever you are ready.",
  },
  submitted: {
    titleKey: "autoparts_statusSubmittedTitle",
    bodyKey: "autoparts_statusSubmittedBody",
    fallbackTitle: "Submitted",
    fallbackBody: "We received your application. Review usually starts shortly.",
  },
  under_review: {
    titleKey: "autoparts_statusUnderReviewTitle",
    bodyKey: "autoparts_statusUnderReviewBody",
    fallbackTitle: "Under review",
    fallbackBody: "Our team is verifying your store and documents.",
  },
  additional_info_required: {
    titleKey: "autoparts_statusMoreInfoTitle",
    bodyKey: "autoparts_statusMoreInfoBody",
    fallbackTitle: "Additional information required",
    fallbackBody: "Please update your registration and resubmit.",
  },
  approved: {
    titleKey: "autoparts_statusApprovedTitle",
    bodyKey: "autoparts_statusApprovedBody",
    fallbackTitle: "Approved",
    fallbackBody: "Your store is live. Open the Seller Center to add products.",
  },
  rejected: {
    titleKey: "autoparts_statusRejectedTitle",
    bodyKey: "autoparts_statusRejectedBody",
    fallbackTitle: "Rejected",
    fallbackBody: "Update your details and resubmit when ready.",
  },
  suspended: {
    titleKey: "autoparts_statusSuspendedTitle",
    bodyKey: "autoparts_statusSuspendedBody",
    fallbackTitle: "Suspended",
    fallbackBody: "Contact support for help restoring access.",
  },
};

export default function AutopartsStatusScreen() {
  const tr = useScreenText();
  const { t } = useLanguage();
  const { token } = useAuth();
  const router = useRouter();
  const [rows, setRows] = useState<AutopartsStore[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    setError(null);
    const r = await fetchMyAutopartsStores({ token });
    setRows(r);
  }, [token]);

  useEffect(() => {
    setLoading(true);
    void load()
      .catch((e) => {
        setRows([]);
        setError(e?.message || tr("Error"));
      })
      .finally(() => setLoading(false));
  }, [load]);

  return (
    <AutopartsShell
      title={t("autoparts_registrationStatus") || "Registration status"}
      subtitle={t("autoparts_registrationStatusSub") || "Track your seller application"}
      scroll={false}
      hideTabs
      hideCartActions
    >
      <ScrollView
        style={{ flex: 1 }}
        contentContainerStyle={{ paddingBottom: 28 }}
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={() => {
              setRefreshing(true);
              void load()
                .catch(() => undefined)
                .finally(() => setRefreshing(false));
            }}
            tintColor={T.green}
          />
        }
      >
        {loading ? (
          <ActivityIndicator color={T.accent} style={{ marginTop: 24 }} />
        ) : error ? (
          <Text style={styles.err}>{error}</Text>
        ) : rows.length === 0 ? (
          <View style={styles.emptyCard}>
            <Feather name="clipboard" size={28} color={T.green} />
            <Text style={styles.empty}>
              {t("autoparts_noRegistrationBody") || "No registration yet."}
            </Text>
            <Pressable
              testID="autoparts-status-start"
              style={styles.btn}
              onPress={() => router.push("/autoparts/register" as any)}
            >
              <Text style={styles.btnText}>{t("autoparts_register") || "Register store"}</Text>
            </Pressable>
          </View>
        ) : (
          rows.map((s) => {
            const copy = STATUS_COPY[s.status] || STATUS_COPY.submitted;
            return (
              <View key={s.id} style={styles.card} testID={`autoparts-status-${s.status}`}>
                <View style={styles.badge}>
                  <Text style={styles.badgeText}>{s.status.replace(/_/g, " ")}</Text>
                </View>
                <Text style={styles.title}>{s.name}</Text>
                <Text style={styles.meta}>
                  {s.city}
                  {s.country ? `, ${s.country}` : ""}
                </Text>
                <Text style={styles.statusTitle}>
                  {t(copy.titleKey) || copy.fallbackTitle}
                </Text>
                <Text style={styles.body}>{t(copy.bodyKey) || copy.fallbackBody}</Text>
                <ModuleReviewBanner
                  status={s.status}
                  reviewStatus={s.reviewStatus}
                  autoApproveAt={s.autoApproveAt}
                  rejectionReason={s.rejectionReason}
                  testID={`autoparts-review-banner-${s.id}`}
                />

                {s.status === "draft" || s.status === "additional_info_required" || s.status === "rejected" ? (
                  <Pressable
                    style={styles.secondary}
                    onPress={() => router.push("/autoparts/register" as any)}
                  >
                    <Text style={styles.secondaryText}>
                      {t("autoparts_continueRegistration") || "Continue registration"}
                    </Text>
                  </Pressable>
                ) : null}

                {s.status === "approved" ? (
                  <Pressable
                    testID="autoparts-status-open-center"
                    style={styles.btn}
                    onPress={() => router.push("/autoparts/center" as any)}
                  >
                    <Text style={styles.btnText}>
                      {t("autoparts_openDashboard") || "Open Seller Center"}
                    </Text>
                  </Pressable>
                ) : null}
              </View>
            );
          })
        )}
      </ScrollView>
    </AutopartsShell>
  );
}

const styles = StyleSheet.create({
  card: {
    backgroundColor: T.white,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: T.border,
    padding: 16,
    marginBottom: 12,
  },
  badge: {
    alignSelf: "flex-start",
    backgroundColor: T.blushSoft,
    borderRadius: 999,
    paddingHorizontal: 10,
    paddingVertical: 4,
    marginBottom: 8,
  },
  badgeText: { color: T.green, fontWeight: "800", fontSize: 11, textTransform: "capitalize" },
  title: { fontWeight: "900", color: T.ink, fontSize: 17 },
  meta: { marginTop: 4, color: T.muted, fontSize: 12 },
  statusTitle: { marginTop: 12, fontWeight: "800", color: T.ink, fontSize: 14 },
  body: { marginTop: 4, color: T.muted, fontSize: 13, lineHeight: 18 },
  reason: { marginTop: 8, color: "#B91C1C", fontSize: 12, fontWeight: "600" },
  emptyCard: {
    alignItems: "center",
    backgroundColor: T.white,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: T.border,
    padding: 24,
    marginTop: 12,
    gap: 10,
  },
  empty: { color: T.muted, textAlign: "center" },
  btn: {
    marginTop: 12,
    backgroundColor: T.greenSoft,
    borderRadius: 12,
    paddingVertical: 12,
    paddingHorizontal: 16,
    alignItems: "center",
  },
  btnText: { color: T.white, fontWeight: "800" },
  secondary: {
    marginTop: 12,
    borderWidth: 1.5,
    borderColor: T.green,
    borderRadius: 12,
    paddingVertical: 11,
    alignItems: "center",
  },
  secondaryText: { color: T.green, fontWeight: "800" },
  err: { color: "#B91C1C" },
});
