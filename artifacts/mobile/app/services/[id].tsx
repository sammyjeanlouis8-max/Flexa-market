import { useLocalSearchParams, useRouter } from "expo-router";
import React, { useCallback, useEffect, useState } from "react";
import {
  ActivityIndicator,
  Alert,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from "react-native";
import { CustomerHomeIdentityGate } from "@/components/CustomerHomeIdentityGate";
import { ServicePhotoPager } from "@/components/services/ServicePhotoPager";
import { ServicesShell } from "@/components/services/ServicesShell";
import { useAuth } from "@/context/AuthContext";
import { useLanguage } from "@/context/LanguageContext";
import {
  isCustomerIdentityRequiredError,
  saveHomeServiceResume,
} from "@/lib/customerHomeServiceAccess";
import { blockUser, reportContent } from "@/lib/engagementApi";
import {
  fetchServicesBusiness,
  fetchServicesPortfolio,
  formatServicesMoney,
  startServicesConversation,
  type ServicesBusiness,
  type ServicesOffering,
} from "@/lib/servicesApi";
import { servicesTheme as T } from "@/lib/servicesTheme";
import { useScreenText } from "@/hooks/useScreenText";

export default function ServicesBusinessProfileScreen() {
  const tr = useScreenText();
  const { t } = useLanguage();
  const { token, user } = useAuth();
  const router = useRouter();
  const { id } = useLocalSearchParams<{ id: string }>();
  const businessId = Number(id);

  const [row, setRow] = useState<ServicesBusiness | null>(null);
  const [gallery, setGallery] = useState<string[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [messaging, setMessaging] = useState(false);
  const [showIdvGate, setShowIdvGate] = useState(false);
  const [pendingOfferingId, setPendingOfferingId] = useState<number | undefined>(undefined);

  const load = useCallback(async () => {
    if (!Number.isFinite(businessId)) return;
    setError(null);
    const biz = await fetchServicesBusiness(businessId, { token, country: user?.country ?? undefined });
    setRow(biz);
    const portfolio = await fetchServicesPortfolio(businessId, { token }).catch(() => []);
    const urls = [
      biz.coverUrl,
      biz.logoUrl,
      ...(biz.services || []).map((svc) => svc.imageUrl),
      ...portfolio.flatMap((item) => [item.mediaUrl, item.imageUrl, item.afterUrl, item.thumbnailUrl]),
    ]
      .map((uri) => String(uri || "").trim())
      .filter(Boolean);
    setGallery([...new Set(urls)]);
  }, [businessId, token, user?.country]);

  useEffect(() => {
    setLoading(true);
    void load()
      .catch((e: Error) => setError(e.message || t("services_notFound")))
      .finally(() => setLoading(false));
  }, [load, t]);

  function primaryAction(service: ServicesOffering) {
    const isQuote =
      service.cta === "quote"
      || String(service.priceType || "").toLowerCase() === "quote";
    if (isQuote) {
      router.push({
        pathname: "/services/quote",
        params: {
          businessId: String(businessId),
          serviceId: String(service.id),
          serviceLocation: String(service.serviceLocation || "at_customer"),
        },
      } as any);
      return;
    }
    router.push({
      pathname: "/services/book",
      params: {
        businessId: String(businessId),
        serviceId: String(service.id),
      },
    } as any);
  }

  const isOwner = !!(user?.id && row?.ownerId && Number(user.id) === Number(row.ownerId));

  function onReportBusiness() {
    if (!row?.ownerId || isOwner) return;
    if (!token) {
      Alert.alert(t("services_hubTitle"), t("services_loginRequired") || "Sign in to report");
      return;
    }
    Alert.alert(
      t("services_reportTitle") || "Report business",
      t("services_reportBody") || "Report this services business to Flexa moderation?",
      [
        { text: t("common_cancel") || "Cancel", style: "cancel" },
        {
          text: t("services_reportInappropriate") || "Inappropriate",
          onPress: () =>
            void reportContent(
              {
                targetType: "user",
                targetId: Number(row.ownerId),
                reason: "Inappropriate services listing",
              },
              token,
            )
              .then(() =>
                Alert.alert(
                  t("services_reportedTitle") || "Reported",
                  t("services_reportedBody") || "Thanks — our team will review this business.",
                ),
              )
              .catch((e: unknown) =>
                Alert.alert(
                  t("services_reportFailed") || "Report failed",
                  e instanceof Error ? e.message : tr("Try again"),
                ),
              ),
        },
      ],
    );
  }

  function onBlockOwner() {
    if (!row?.ownerId || isOwner) return;
    if (!token) {
      Alert.alert(t("services_hubTitle"), t("services_loginRequired") || "Sign in to block");
      return;
    }
    Alert.alert(
      t("services_blockTitle") || "Block business owner",
      t("services_blockBody") ||
        "You will no longer see this business or their messages. Continue?",
      [
        { text: t("common_cancel") || "Cancel", style: "cancel" },
        {
          text: t("services_block") || "Block",
          style: "destructive",
          onPress: () =>
            void blockUser(Number(row.ownerId), token)
              .then(() =>
                Alert.alert(
                  t("services_blockedTitle") || "Blocked",
                  t("services_blockedBody") || "Business owner blocked.",
                ),
              )
              .catch((e: unknown) =>
                Alert.alert(
                  t("services_blockFailed") || "Block failed",
                  e instanceof Error ? e.message : tr("Try again"),
                ),
              ),
        },
      ],
    );
  }

  async function onMessage(offeringId?: number) {
    if (!token) {
      router.push("/auth/login" as any);
      return;
    }
    const offering = row?.services?.find((o) => o.id === offeringId);
    const serviceLocation = offering?.serviceLocation || row?.serviceLocationMode || undefined;
    setMessaging(true);
    try {
      const conv = await startServicesConversation(
        { businessId, offeringId: offeringId ?? null, serviceLocation },
        { token },
      );
      router.push(`/chat/${conv.id}` as any);
    } catch (e: any) {
      if (isCustomerIdentityRequiredError(e)) {
        setPendingOfferingId(offeringId);
        saveHomeServiceResume({
          module: "services",
          businessId,
          offeringId: offeringId ?? null,
          serviceLocation: serviceLocation || "at_customer",
          returnPath: `/services/${businessId}`,
        });
        setShowIdvGate(true);
        return;
      }
      Alert.alert(tr("Message"), e?.message || tr("Could not start conversation"));
    } finally {
      setMessaging(false);
    }
  }

  return (
    <ServicesShell
      title={row?.name || t("services_hubTitle")}
      subtitle={row ? `${row.city}, ${row.country}` : undefined}
      scroll={false}
    >
      <CustomerHomeIdentityGate
        visible={showIdvGate}
        onCancel={() => setShowIdvGate(false)}
        onVerify={() => {
          setShowIdvGate(false);
          saveHomeServiceResume({
            module: "services",
            businessId,
            offeringId: pendingOfferingId ?? null,
            serviceLocation: "at_customer",
            returnPath: `/services/${businessId}`,
          });
          router.push({ pathname: "/kyc", params: { resume: "home-service" } } as any);
        }}
      />
      <ScrollView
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
        contentContainerStyle={{ paddingBottom: 24 }}
      >
        {loading ? (
          <ActivityIndicator color={T.accent} style={{ marginTop: 24 }} />
        ) : error ? (
          <Text style={styles.err}>{error}</Text>
        ) : !row ? (
          <Text style={styles.muted}>{t("services_notFound")}</Text>
        ) : (
          <>
            {gallery.length > 0 ? (
              <ServicePhotoPager photos={gallery} testID="local-service-gallery" />
            ) : (
              <View style={styles.hero}>
                <View style={[styles.heroImg, styles.heroPlaceholder]} />
              </View>
            )}
            <Text style={styles.name}>{row.name}</Text>
            <Text style={styles.meta}>
              {(row.avgRating ?? 0) > 0 ? `★ ${(row.avgRating ?? 0).toFixed(1)} (${row.ratingCount ?? 0}) · ` : ""}
              {row.openNow ? t("services_openNow") : t("services_closed")}
              {row.identityVerifiedBadge ? ` · ${t("services_verified")}` : ""}
            </Text>
            {row.description ? <Text style={styles.desc}>{row.description}</Text> : null}
            {row.publicAddress || row.phone ? (
              <Text style={styles.meta}>
                {[row.publicAddress, row.phone].filter(Boolean).join(" · ")}
              </Text>
            ) : null}

            <Pressable testID="auto-id-039602e2"
              style={[styles.messageBtn, messaging && { opacity: 0.7 }]}
              disabled={messaging}
              onPress={() => void onMessage()}
            >
              <Text style={styles.messageBtnText}>{t("services_message") || "Message"}</Text>
            </Pressable>

            {!isOwner && row.ownerId ? (
              <View style={styles.safetyRow}>
                <Pressable testID="services-report" style={styles.safetyBtn} onPress={onReportBusiness}>
                  <Text style={styles.safetyText}>{t("services_report") || "Report"}</Text>
                </Pressable>
                <Pressable testID="services-block" style={styles.safetyBtn} onPress={onBlockOwner}>
                  <Text style={styles.safetyText}>{t("services_block") || "Block"}</Text>
                </Pressable>
              </View>
            ) : null}

            <Text style={styles.section}>{t("services_services")}</Text>
            {(row.services || []).length === 0 ? (
              <Text style={styles.muted}>{t("services_noServices")}</Text>
            ) : (
              (row.services || []).map((svc) => (
                <View key={svc.id} style={styles.card}>
                  <View style={styles.rowBetween}>
                    <View style={{ flex: 1, paddingRight: 8 }}>
                      <Text style={styles.svcName}>{svc.name}</Text>
                      <Text style={styles.muted}>
                        {(svc.cta === "quote" || String(svc.priceType).toLowerCase() === "quote"
                          ? (t("services_onQuote") || "On quote")
                          : formatServicesMoney(svc.price, svc.currency))}
                        {" · "}
                        {svc.durationMinutes} min
                        {svc.serviceLocation === "remote" ? ` · ${t("services_remote") || "Remote"}` : ""}
                      </Text>
                      {svc.description ? (
                        <Text style={styles.svcDesc} numberOfLines={2}>{svc.description}</Text>
                      ) : null}
                    </View>
                    <View style={{ gap: 6 }}>
                      <Pressable testID="auto-id-0a4ad09c" style={styles.messageBtnSmall} onPress={() => void onMessage(svc.id)}>
                        <Text style={styles.messageBtnSmallText}>{t("services_message") || "Message"}</Text>
                      </Pressable>
                      <Pressable testID="auto-id-ff2826e9" style={styles.bookBtn} onPress={() => primaryAction(svc)}>
                        <Text style={styles.bookBtnText}>
                          {svc.cta === "quote" || String(svc.priceType).toLowerCase() === "quote"
                            ? (t("services_requestQuote") || "Request quote")
                            : (t("services_chooseService") || t("services_book") || "Choose")}
                        </Text>
                      </Pressable>
                    </View>
                  </View>
                </View>
              ))
            )}

            {(row.professionals || []).length > 0 ? (
              <>
                <Text style={styles.section}>{t("services_staff")}</Text>
                {(row.professionals || []).map((pro) => (
                  <View key={pro.id} style={styles.card}>
                    <Text style={styles.svcName}>{pro.fullName}</Text>
                    <Text style={styles.muted}>
                      {[pro.role, pro.yearsExperience ? `${pro.yearsExperience} yrs` : null]
                        .filter(Boolean)
                        .join(" · ")}
                    </Text>
                  </View>
                ))}
              </>
            ) : null}
          </>
        )}
      </ScrollView>
    </ServicesShell>
  );
}

const styles = StyleSheet.create({
  hero: { borderRadius: 16, overflow: "hidden", marginBottom: 12, height: 160, backgroundColor: "rgba(15,92,58,0.08)" },
  heroImg: { width: "100%", height: "100%" },
  heroPlaceholder: { backgroundColor: "rgba(15,92,58,0.12)" },
  name: { fontSize: 22, fontWeight: "900", color: T.ink },
  meta: { color: T.muted, fontSize: 13, marginTop: 4 },
  desc: { color: T.ink, fontSize: 14, lineHeight: 20, marginTop: 10 },
  safetyRow: { flexDirection: "row", gap: 8, marginTop: 10 },
  safetyBtn: {
    flex: 1,
    minHeight: 48,
    borderRadius: 10,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: "rgba(15,92,58,0.08)",
    borderWidth: 1,
    borderColor: "rgba(15,92,58,0.18)",
  },
  safetyText: { fontSize: 13, fontWeight: "800", color: T.ink },
  section: { marginTop: 20, marginBottom: 8, fontSize: 16, fontWeight: "800", color: T.ink },
  card: {
    backgroundColor: T.white,
    borderRadius: 14,
    padding: 14,
    marginBottom: 8,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: T.line,
  },
  rowBetween: { flexDirection: "row", alignItems: "center" },
  svcName: { fontWeight: "800", color: T.ink, fontSize: 15 },
  svcDesc: { color: T.muted, fontSize: 12, marginTop: 4 },
  muted: { color: T.muted, fontSize: 12, marginTop: 2 },
  messageBtn: {
    marginTop: 14,
    backgroundColor: "#fff",
    borderWidth: 2,
    borderColor: T.accent,
    borderRadius: 14,
    paddingVertical: 12,
    alignItems: "center",
  },
  messageBtnText: { color: T.accent, fontWeight: "800", fontSize: 14 },
  messageBtnSmall: {
    backgroundColor: "#fff",
    borderWidth: 1.5,
    borderColor: T.accent,
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 12,
    minHeight: 36,
    alignItems: "center",
    justifyContent: "center",
  },
  messageBtnSmallText: { color: T.accent, fontWeight: "800", fontSize: 12 },
  bookBtn: {
    backgroundColor: T.accent,
    paddingHorizontal: 14,
    paddingVertical: 10,
    borderRadius: 12,
    minHeight: 40,
    justifyContent: "center",
  },
  bookBtnText: { color: T.white, fontWeight: "800", fontSize: 13 },
  err: { color: "#b91c1c", marginTop: 12 },
});
