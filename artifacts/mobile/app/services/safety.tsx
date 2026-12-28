import { Feather } from "@expo/vector-icons";
import { useRouter } from "expo-router";
import React, { useCallback, useEffect, useState } from "react";
import {
  ActivityIndicator,
  Linking,
  Pressable,
  Share,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";
import { ServicesShell } from "@/components/services/ServicesShell";
import { useAuth } from "@/context/AuthContext";
import { useLanguage } from "@/context/LanguageContext";
import { fetchMyServicesBookings, type ServicesBooking } from "@/lib/servicesApi";
import {
  addServicesTrustedContact,
  fetchServicesSafetyEligibility,
  fetchServicesTrustedContacts,
  requestServicesEmergency,
  type ServicesSafetyEligibility,
  type ServicesTrustedContact,
} from "@/lib/servicesSafetyApi";
import { servicesTheme as T } from "@/lib/servicesTheme";

const ACTIVE = new Set(["requested", "confirmed", "on_the_way", "arrived", "in_progress"]);

export default function ServicesSafetyScreen() {
  const { t } = useLanguage();
  const { token } = useAuth();
  const router = useRouter();

  const [eligibility, setEligibility] = useState<ServicesSafetyEligibility | null>(null);
  const [contacts, setContacts] = useState<ServicesTrustedContact[]>([]);
  const [bookings, setBookings] = useState<ServicesBooking[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [contactName, setContactName] = useState("");
  const [contactPhone, setContactPhone] = useState("");
  const [contactBusy, setContactBusy] = useState(false);
  const [contactMsg, setContactMsg] = useState<string | null>(null);

  const [emergencyMsg, setEmergencyMsg] = useState("");
  const [emergencyAck, setEmergencyAck] = useState(false);
  const [emergencyBusy, setEmergencyBusy] = useState(false);
  const [emergencyResult, setEmergencyResult] = useState<string | null>(null);

  const load = useCallback(async () => {
    setError(null);
    const [elig, cons, rows] = await Promise.all([
      fetchServicesSafetyEligibility({ token }).catch(() => null),
      fetchServicesTrustedContacts({ token }).catch(() => [] as ServicesTrustedContact[]),
      fetchMyServicesBookings({ token }).catch(() => [] as ServicesBooking[]),
    ]);
    setEligibility(elig);
    setContacts(cons);
    setBookings(rows.filter((b) => ACTIVE.has(b.status)));
  }, [token]);

  useEffect(() => {
    setLoading(true);
    void load()
      .catch((e: Error) => setError(e.message || t("services_loadError")))
      .finally(() => setLoading(false));
  }, [load, t]);

  async function addContact() {
    if (!contactName.trim() || !contactPhone.trim() || !token) return;
    setContactBusy(true);
    setContactMsg(null);
    try {
      const { contact } = await addServicesTrustedContact(
        { name: contactName.trim(), phone: contactPhone.trim() },
        { token },
      );
      setContacts((prev) => [...prev, contact]);
      setContactName("");
      setContactPhone("");
      setContactMsg(t("services_safetyContactAdded") || "Trusted contact added.");
    } catch (e: any) {
      setContactMsg(e?.message || t("services_loadError"));
    } finally {
      setContactBusy(false);
    }
  }

  async function sendEmergency() {
    if (!emergencyAck || !token) return;
    setEmergencyBusy(true);
    setEmergencyResult(null);
    try {
      await requestServicesEmergency(
        {
          bookingId: bookings[0]?.id,
          message: emergencyMsg.trim() || undefined,
          shareLocation: true,
        },
        { token },
      );
      setEmergencyResult(
        t("services_safetyEmergencySubmitted")
          || "Emergency request sent. Call local emergency services if needed.",
      );
      setEmergencyMsg("");
    } catch (e: any) {
      setEmergencyResult(e?.message || t("services_loadError"));
    } finally {
      setEmergencyBusy(false);
    }
  }

  async function shareBooking(b: ServicesBooking) {
    const text = [
      `Flexa Services booking #${b.id}`,
      b.serviceNameSnapshot || "",
      new Date(b.startsAt).toLocaleString(),
      `Status: ${b.status}`,
    ]
      .filter(Boolean)
      .join("\n");
    try {
      await Share.share({ message: text });
    } catch {
      /* dismissed */
    }
  }

  return (
    <ServicesShell
      title={t("services_safetyCenter") || "Safety Center"}
      subtitle={t("services_safetyHubHint") || "PINs, contacts, incidents & emergency"}
    >
      {loading ? (
        <ActivityIndicator color={T.accent} style={{ marginTop: 24 }} />
      ) : (
        <View style={styles.stack}>
          {error ? <Text style={styles.err}>{error}</Text> : null}

          <View style={styles.card}>
            <View style={styles.row}>
              <View style={styles.iconGreen}>
                <Feather name="shield" size={18} color={T.white} />
              </View>
              <View style={{ flex: 1 }}>
                <Text style={styles.cardTitle}>
                  {t("services_safetyEligibilityTitle") || "Booking eligibility"}
                </Text>
                {eligibility == null ? (
                  <Text style={styles.muted}>
                    {t("services_safetyEligibilityPending")
                      || "Status appears when the safety API is available."}
                  </Text>
                ) : eligibility.eligible ? (
                  <Text style={styles.ok}>
                    {t("services_safetyEligible") || "You meet verification requirements."}
                  </Text>
                ) : (
                  <View style={{ gap: 8, marginTop: 6 }}>
                    <Text style={styles.warn}>
                      {eligibility.message
                        || t("services_safetyEligibilityGate")
                        || "Complete identity and phone verification to book."}
                    </Text>
                    <Pressable testID="auto-safety-b5c09da0" style={styles.btnGreen} onPress={() => router.push("/kyc" as any)}>
                      <Text style={styles.btnText}>
                        {t("services_safetyGoKyc") || "Verify identity (KYC)"}
                      </Text>
                    </Pressable>
                    <Pressable testID="auto-safety-f5508183"
                      style={styles.btnOutline}
                      onPress={() => router.push("/settings" as any)}
                    >
                      <Text style={styles.btnOutlineText}>
                        {t("services_safetyGoPhone") || "Verify phone"}
                      </Text>
                    </Pressable>
                  </View>
                )}
              </View>
            </View>
          </View>

          {bookings.length > 0 ? (
            <View style={styles.section}>
              <Text style={styles.sectionTitle}>
                {t("services_safetyActiveBookings") || "Active bookings"}
              </Text>
              {bookings.map((b) => (
                <View key={b.id} style={styles.card}>
                  <Text style={styles.cardTitle}>{b.serviceNameSnapshot || `#${b.id}`}</Text>
                  <Text style={styles.muted}>{new Date(b.startsAt).toLocaleString()}</Text>
                  <Text style={styles.status}>{String(b.status).replace(/_/g, " ")}</Text>
                  <View style={styles.actions}>
                    <Pressable testID="auto-safety-f1f37b8a"
                      style={styles.btnOrange}
                      onPress={() =>
                        router.push(`/services/pins?bookingId=${b.id}` as any)
                      }
                    >
                      <Text style={styles.btnText}>
                        {t("services_safetyEnterPins") || "Enter PINs"}
                      </Text>
                    </Pressable>
                    <Pressable testID="auto-safety-e6a3a072" style={styles.btnOutline} onPress={() => void shareBooking(b)}>
                      <Text style={styles.btnOutlineText}>{t("services_share") || "Share"}</Text>
                    </Pressable>
                  </View>
                </View>
              ))}
            </View>
          ) : null}

          <View style={[styles.card, styles.emergency]}>
            <Text style={styles.cardTitle}>
              {t("services_safetyEmergencyTitle") || "Emergency request"}
            </Text>
            <Text style={styles.muted}>
              {t("services_safetyEmergencyDisclaimer")
                || "Always call local emergency services when needed. Flexa support depends on staffing."}
            </Text>
            <TextInput
              style={styles.input}
              value={emergencyMsg}
              onChangeText={setEmergencyMsg}
              placeholder={t("services_safetyEmergencyPlaceholder") || "Optional details…"}
              placeholderTextColor={T.muted}
              multiline
            />
            <Pressable testID="auto-safety-a333b45c"
              style={styles.checkRow}
              onPress={() => setEmergencyAck((v) => !v)}
            >
              <Feather
                name={emergencyAck ? "check-square" : "square"}
                size={18}
                color={T.orange}
              />
              <Text style={[styles.muted, { flex: 1 }]}>
                {t("services_safetyEmergencyAck")
                  || "I will also call local emergency services if in danger."}
              </Text>
            </Pressable>
            <Pressable testID="auto-safety-15d95620"
              style={[styles.btnOrange, (!emergencyAck || emergencyBusy) && styles.disabled]}
              disabled={!emergencyAck || emergencyBusy}
              onPress={() => void sendEmergency()}
            >
              <Text style={styles.btnText}>
                {emergencyBusy
                  ? t("loading") || "…"
                  : t("services_safetyEmergencyCta") || "Request emergency help"}
              </Text>
            </Pressable>
            {emergencyResult ? <Text style={styles.muted}>{emergencyResult}</Text> : null}
          </View>

          <Pressable testID="auto-safety-cb07dc9d"
            style={styles.card}
            onPress={() => router.push("/services/incident" as any)}
          >
            <View style={styles.row}>
              <Feather name="alert-triangle" size={18} color={T.green} />
              <View style={{ flex: 1 }}>
                <Text style={styles.cardTitle}>
                  {t("services_safetyIncidentTitle") || "Report an incident"}
                </Text>
                <Text style={styles.muted}>
                  {t("services_safetyIncidentHint") || "Tell us what happened during a booking."}
                </Text>
              </View>
              <Feather name="chevron-right" size={18} color={T.muted} />
            </View>
          </Pressable>

          <View style={styles.card}>
            <Text style={styles.cardTitle}>
              {t("services_safetyTrustedContacts") || "Trusted contacts"}
            </Text>
            {contacts.length === 0 ? (
              <Text style={styles.muted}>
                {t("services_safetyNoContacts") || "No trusted contacts yet."}
              </Text>
            ) : (
              contacts.map((c) => (
                <View key={c.id} style={styles.contactRow}>
                  <Text style={styles.cardTitle}>{c.name}</Text>
                  <Text style={styles.muted}>{c.phone}</Text>
                </View>
              ))
            )}
            <TextInput
              style={styles.input}
              value={contactName}
              onChangeText={setContactName}
              placeholder={t("services_yourName") || "Name"}
              placeholderTextColor={T.muted}
            />
            <TextInput
              style={styles.input}
              value={contactPhone}
              onChangeText={setContactPhone}
              placeholder={t("services_yourPhone") || "Phone"}
              placeholderTextColor={T.muted}
              keyboardType="phone-pad"
            />
            <Pressable testID="auto-safety-c01f4662"
              style={[styles.btnOrange, contactBusy && styles.disabled]}
              disabled={contactBusy}
              onPress={() => void addContact()}
            >
              <Text style={styles.btnText}>
                {t("services_safetyAddContact") || "Add contact"}
              </Text>
            </Pressable>
            {contactMsg ? <Text style={styles.muted}>{contactMsg}</Text> : null}
          </View>

          <Pressable testID="auto-safety-ac3b4c45" style={styles.linkCard} onPress={() => void Linking.openURL("tel:911")}>
            <Feather name="phone-call" size={18} color="#991B1B" />
            <Text style={styles.linkDanger}>
              {t("services_safetyCallEmergency") || "Call local emergency services"}
            </Text>
          </Pressable>

          <Pressable testID="auto-safety-e8795b0a" style={styles.linkCard} onPress={() => router.push("/support" as any)}>
            <Feather name="life-buoy" size={18} color={T.green} />
            <Text style={styles.link}>
              {t("services_safetySupport") || "Contact support"}
            </Text>
          </Pressable>
        </View>
      )}
    </ServicesShell>
  );
}

const styles = StyleSheet.create({
  stack: { gap: 12, paddingBottom: 24 },
  card: {
    backgroundColor: T.white,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: T.line,
    padding: 14,
    gap: 8,
  },
  emergency: { borderColor: "#FDBA74", backgroundColor: "#FFF7ED" },
  section: { gap: 8 },
  sectionTitle: { fontSize: 14, fontWeight: "800", color: T.ink },
  row: { flexDirection: "row", alignItems: "flex-start", gap: 10 },
  iconGreen: {
    width: 36,
    height: 36,
    borderRadius: 12,
    backgroundColor: T.green,
    alignItems: "center",
    justifyContent: "center",
  },
  cardTitle: { fontSize: 14, fontWeight: "800", color: T.ink },
  muted: { fontSize: 12, color: T.muted, lineHeight: 17 },
  ok: { fontSize: 12, fontWeight: "700", color: T.green, marginTop: 4 },
  warn: { fontSize: 12, color: "#9A3412", lineHeight: 17 },
  status: {
    marginTop: 4,
    fontSize: 10,
    fontWeight: "800",
    textTransform: "uppercase",
    color: T.green,
  },
  actions: { flexDirection: "row", flexWrap: "wrap", gap: 8, marginTop: 4 },
  btnGreen: {
    backgroundColor: T.green,
    borderRadius: 12,
    paddingVertical: 10,
    paddingHorizontal: 12,
    alignItems: "center",
  },
  btnOrange: {
    backgroundColor: T.orange,
    borderRadius: 12,
    paddingVertical: 10,
    paddingHorizontal: 12,
    alignItems: "center",
  },
  btnOutline: {
    borderWidth: 1,
    borderColor: T.line,
    borderRadius: 12,
    paddingVertical: 10,
    paddingHorizontal: 12,
    alignItems: "center",
    backgroundColor: T.white,
  },
  btnText: { color: T.white, fontWeight: "800", fontSize: 13 },
  btnOutlineText: { color: T.green, fontWeight: "800", fontSize: 13 },
  disabled: { opacity: 0.5 },
  input: {
    borderWidth: 1,
    borderColor: T.line,
    borderRadius: 12,
    paddingHorizontal: 12,
    paddingVertical: 10,
    fontSize: 14,
    color: T.ink,
    backgroundColor: T.white,
  },
  checkRow: { flexDirection: "row", alignItems: "flex-start", gap: 8 },
  contactRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    gap: 8,
    paddingVertical: 4,
  },
  linkCard: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    backgroundColor: T.white,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: T.line,
    padding: 14,
  },
  link: { fontSize: 14, fontWeight: "700", color: T.green },
  linkDanger: { fontSize: 14, fontWeight: "700", color: "#991B1B" },
  err: { color: "#B91C1C", fontSize: 13, fontWeight: "600" },
});
