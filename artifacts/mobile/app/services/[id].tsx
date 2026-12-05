import { useLocalSearchParams, useRouter } from "expo-router";
import React, { useCallback, useEffect, useState } from "react";
import {
  ActivityIndicator,
  Alert,
  Image,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from "react-native";
import { ServicesShell } from "@/components/services/ServicesShell";
import { useAuth } from "@/context/AuthContext";
import { useLanguage } from "@/context/LanguageContext";
import {
  fetchServicesBusiness,
  formatServicesMoney,
  startServicesConversation,
  type ServicesBusiness,
  type ServicesOffering,
} from "@/lib/servicesApi";
import { servicesTheme as T } from "@/lib/servicesTheme";

export default function ServicesBusinessProfileScreen() {
  const { t } = useLanguage();
  const { token, user } = useAuth();
  const router = useRouter();
  const { id } = useLocalSearchParams<{ id: string }>();
  const businessId = Number(id);

  const [row, setRow] = useState<ServicesBusiness | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [messaging, setMessaging] = useState(false);

  const load = useCallback(async () => {
    if (!Number.isFinite(businessId)) return;
    setError(null);
    const biz = await fetchServicesBusiness(businessId, { token, country: user?.country ?? undefined });
    setRow(biz);
  }, [businessId, token, user?.country]);

  useEffect(() => {
    setLoading(true);
    void load()
      .catch((e: Error) => setError(e.message || t("services_notFound")))
      .finally(() => setLoading(false));
  }, [load, t]);

  function bookService(service: ServicesOffering) {
    router.push({
      pathname: "/services/book",
      params: {
        businessId: String(businessId),
        serviceId: String(service.id),
      },
    } as any);
  }

  async function onMessage(offeringId?: number) {
    if (!token) {
      Alert.alert(t("services_hubTitle"), t("services_loginRequired") || "Sign in to message");
      return;
    }
    setMessaging(true);
    try {
      const conv = await startServicesConversation(
        { businessId, offeringId: offeringId ?? null },
        { token },
      );
      router.push(`/chat/${conv.id}` as any);
    } catch (e: any) {
      Alert.alert("Message", e?.message || "Could not start conversation");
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
            <View style={styles.hero}>
              {(row.coverUrl || row.logoUrl) ? (
                <Image source={{ uri: (row.coverUrl || row.logoUrl) as string }} style={styles.heroImg} />
              ) : (
                <View style={[styles.heroImg, styles.heroPlaceholder]} />
              )}
            </View>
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
                        {formatServicesMoney(svc.price, svc.currency)} · {svc.durationMinutes} min
                      </Text>
                      {svc.description ? (
                        <Text style={styles.svcDesc} numberOfLines={2}>{svc.description}</Text>
                      ) : null}
                    </View>
                    <View style={{ gap: 6 }}>
                      <Pressable testID="auto-id-0a4ad09c" style={styles.messageBtnSmall} onPress={() => void onMessage(svc.id)}>
                        <Text style={styles.messageBtnSmallText}>{t("services_message") || "Message"}</Text>
                      </Pressable>
                      <Pressable testID="auto-id-ff2826e9" style={styles.bookBtn} onPress={() => bookService(svc)}>
                        <Text style={styles.bookBtnText}>{t("services_book")}</Text>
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
