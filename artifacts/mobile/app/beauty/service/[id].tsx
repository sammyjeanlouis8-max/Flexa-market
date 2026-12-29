/**
 * Séduire Beauty — public model / service detail.
 * Opening a model from the business profile lands here with live listing data.
 */
import { Ionicons } from "@expo/vector-icons";
import { useLocalSearchParams, useRouter } from "expo-router";
import React, { useEffect, useState } from "react";
import {
  ActivityIndicator,
  Image,
  Pressable,
  StyleSheet,
  Text,
  View,
} from "react-native";
import { BeautyShell } from "@/components/beauty/BeautyShell";
import { CustomerHomeIdentityGate } from "@/components/CustomerHomeIdentityGate";
import { useAuth } from "@/context/AuthContext";
import { useLanguage } from "@/context/LanguageContext";
import { networkErrorLabel } from "@/lib/i18nLabel";
import {
  fetchBeautyService,
  formatBeautyMoney,
  startBeautyConversation,
  type BeautyBusiness,
  type BeautyProfessional,
  type BeautyService,
} from "@/lib/beautyApi";
import { saveBeautyNavContext } from "@/lib/beautyNavContext";
import {
  isCustomerIdentityRequiredError,
  saveHomeServiceResume,
} from "@/lib/customerHomeServiceAccess";
import { useScreenText } from "@/hooks/useScreenText";

const GREEN = "#087A36";
const BORDER = "#E3E6E4";
const MUTED = "#69716D";
const DARK = "#241C20";

export default function BeautyServiceDetailScreen() {
  const tr = useScreenText();
  const { t } = useLanguage();
  const { token, user } = useAuth();
  const router = useRouter();
  const { id } = useLocalSearchParams<{ id: string }>();
  const serviceId = Number(id);

  const [service, setService] = useState<BeautyService | null>(null);
  const [business, setBusiness] = useState<BeautyBusiness | null>(null);
  const [professionals, setProfessionals] = useState<BeautyProfessional[]>([]);
  const [loading, setLoading] = useState(true);
  const [rawError, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [showIdvGate, setShowIdvGate] = useState(false);
  const error = networkErrorLabel(rawError, t);

  const tx = (key: string, fallback: string) => {
    const value = t(key);
    return !value || value === key ? fallback : value;
  };

  useEffect(() => {
    if (!Number.isFinite(serviceId) || serviceId <= 0) {
      setLoading(false);
      setError(t("beauty_notFound") || "Not found");
      return;
    }
    let cancelled = false;
    setLoading(true);
    void fetchBeautyService(serviceId, { token })
      .then((data) => {
        if (cancelled) return;
        setService(data.service);
        setBusiness(data.business);
        setProfessionals(Array.isArray(data.professionals) ? data.professionals : []);
        setError(null);
      })
      .catch((e: unknown) => {
        if (cancelled) return;
        setService(null);
        setBusiness(null);
        setProfessionals([]);
        setError(e instanceof Error ? e.message : t("beauty_notFound") || "Not found");
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [serviceId, token, t]);

  const isOwner = !!(user?.id && business?.ownerId && Number(user.id) === Number(business.ownerId));
  const locationLabel =
    service?.serviceLocation === "at_customer"
      ? tx("beauty_atCustomer", "At home")
      : service?.serviceLocation === "both"
        ? tx("services_bothLocations", "Both")
        : tx("beauty_atBusiness", "At the salon");

  async function onMessage() {
    if (!service || !business) return;
    if (!token) {
      router.push("/auth/login" as any);
      return;
    }
    if (isOwner) {
      setError(t("beauty_cannotMessageSelf") || "You cannot message your own business.");
      return;
    }
    setBusy(true);
    setError(null);
    const serviceLocation = service.serviceLocation || business.serviceLocationMode || undefined;
    try {
      await saveBeautyNavContext(
        {
          path: `/beauty/service/${service.id}`,
          businessId: business.id,
          serviceId: service.id,
        },
        { markChatReturn: true },
      );
      const conv = await startBeautyConversation(
        { businessId: business.id, serviceId: service.id, serviceLocation },
        { token },
      );
      router.push(`/chat/${conv.id}` as any);
    } catch (e: unknown) {
      if (isCustomerIdentityRequiredError(e)) {
        saveHomeServiceResume({
          module: "beauty",
          businessId: business.id,
          serviceId: service.id,
          serviceLocation: serviceLocation || "at_customer",
          returnPath: `/beauty/service/${service.id}`,
        });
        setShowIdvGate(true);
        return;
      }
      setError(e instanceof Error ? e.message : t("beauty_messageFailed") || "Could not start conversation.");
    } finally {
      setBusy(false);
    }
  }

  function onBook() {
    if (!service || !business) return;
    router.push({
      pathname: "/beauty/book",
      params: {
        businessId: String(business.id),
        serviceId: String(service.id),
      },
    } as any);
  }

  return (
    <BeautyShell
      title={service?.name || tx("beauty_models", "Model")}
      subtitle={business?.name}
    >
      <CustomerHomeIdentityGate
        visible={showIdvGate}
        onCancel={() => setShowIdvGate(false)}
        onVerify={() => {
          setShowIdvGate(false);
          if (service && business) {
            saveHomeServiceResume({
              module: "beauty",
              businessId: business.id,
              serviceId: service.id,
              serviceLocation: service.serviceLocation || "at_customer",
              returnPath: `/beauty/service/${service.id}`,
            });
          }
          router.push({ pathname: "/kyc", params: { resume: "home-service" } } as any);
        }}
      />
      {loading ? (
        <ActivityIndicator color={GREEN} style={{ marginTop: 24 }} />
      ) : error && !service ? (
        <Text style={styles.err}>{error}</Text>
      ) : !service || !business ? (
        <Text style={styles.muted}>{t("beauty_notFound") || "Not found"}</Text>
      ) : (
        <View style={styles.wrap} testID="beauty-service-detail">
          <View style={styles.card}>
            {service.imageUrl ? (
              <Image source={{ uri: service.imageUrl }} style={styles.hero} />
            ) : (
              <View style={[styles.hero, styles.heroPlaceholder]}>
                <Ionicons name="cut-outline" size={36} color={MUTED} />
              </View>
            )}
            <View style={styles.body}>
              <Text style={styles.name}>{service.name}</Text>
              <Pressable
                onPress={() => router.push(`/beauty/${business.id}` as any)}
                accessibilityRole="button"
              >
                <Text style={styles.business}>{business.name}</Text>
              </Pressable>
              <Text style={styles.price}>{formatBeautyMoney(service.price, service.currency)}</Text>
              <Text style={styles.meta}>
                {service.durationMinutes} {tr("min ·")} {locationLabel}
              </Text>
              {service.description ? <Text style={styles.desc}>{service.description}</Text> : null}
              {service.preparationInstructions ? (
                <Text style={styles.prep}>{service.preparationInstructions}</Text>
              ) : null}
            </View>
          </View>

          {professionals.length > 0 ? (
            <View style={styles.section}>
              <Text style={styles.sectionTitle}>{tx("beauty_professionals", "Professionals")}</Text>
              {professionals.map((pro) => (
                <View key={pro.id} style={styles.proRow}>
                  {pro.photoUrl ? (
                    <Image source={{ uri: pro.photoUrl }} style={styles.proPhoto} />
                  ) : (
                    <View style={[styles.proPhoto, styles.heroPlaceholder]} />
                  )}
                  <View style={{ flex: 1 }}>
                    <Text style={styles.proName}>{pro.fullName}</Text>
                    {pro.role ? <Text style={styles.muted}>{pro.role}</Text> : null}
                  </View>
                </View>
              ))}
            </View>
          ) : null}

          {error ? <Text style={styles.err}>{error}</Text> : null}

          <Pressable
            style={styles.messageBtn}
            onPress={() => void onMessage()}
            disabled={busy}
            testID="beauty-service-detail-message"
          >
            <Text style={styles.messageText}>{tx("beauty_message", "Message")}</Text>
          </Pressable>
          <Pressable
            style={styles.bookBtn}
            onPress={onBook}
            testID="beauty-service-detail-book"
          >
            <Text style={styles.bookText}>{tx("beauty_book", "Book")}</Text>
          </Pressable>
        </View>
      )}
    </BeautyShell>
  );
}

const styles = StyleSheet.create({
  wrap: { gap: 12, paddingBottom: 12 },
  card: {
    backgroundColor: "#fff",
    borderWidth: 1,
    borderColor: BORDER,
    borderRadius: 16,
    overflow: "hidden",
  },
  hero: { width: "100%", height: 220, backgroundColor: BORDER },
  heroPlaceholder: { alignItems: "center", justifyContent: "center" },
  body: { padding: 14, gap: 4 },
  name: { fontSize: 22, fontWeight: "800", color: DARK },
  business: { fontSize: 13, fontWeight: "700", color: GREEN },
  price: { marginTop: 6, fontSize: 22, fontWeight: "800", color: GREEN },
  meta: { fontSize: 13, color: MUTED },
  desc: { marginTop: 8, fontSize: 14, lineHeight: 20, color: DARK },
  prep: {
    marginTop: 8,
    fontSize: 12,
    lineHeight: 17,
    color: MUTED,
    backgroundColor: "#F4F7F5",
    borderRadius: 10,
    padding: 10,
  },
  section: { gap: 8 },
  sectionTitle: { fontSize: 15, fontWeight: "800", color: DARK },
  proRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    backgroundColor: "#fff",
    borderWidth: 1,
    borderColor: BORDER,
    borderRadius: 12,
    padding: 10,
  },
  proPhoto: { width: 42, height: 42, borderRadius: 21, backgroundColor: BORDER },
  proName: { fontSize: 14, fontWeight: "800", color: DARK },
  muted: { fontSize: 12, color: MUTED },
  err: { color: "#B42318", fontSize: 13, fontWeight: "600" },
  messageBtn: {
    minHeight: 48,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: GREEN,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: "#fff",
  },
  messageText: { color: GREEN, fontWeight: "800", fontSize: 15 },
  bookBtn: {
    minHeight: 48,
    borderRadius: 14,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: GREEN,
  },
  bookText: { color: "#fff", fontWeight: "800", fontSize: 15 },
});
