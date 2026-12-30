import { useLocalSearchParams, useRouter } from "expo-router";
import React, { useEffect, useState } from "react";
import {
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";
import { ServicesShell } from "@/components/services/ServicesShell";
import { useAuth } from "@/context/AuthContext";
import { useLanguage } from "@/context/LanguageContext";
import { fetchMyServicesBookings, type ServicesBooking } from "@/lib/servicesApi";
import { reportServicesIncident } from "@/lib/servicesSafetyApi";
import { servicesTheme as T } from "@/lib/servicesTheme";
import { useScreenText } from "@/hooks/useScreenText";

const TYPES = [
  { id: "safety", label: "Safety concern" },
  { id: "harassment", label: "Harassment" },
  { id: "no_show", label: "No-show / dispute" },
  { id: "other", label: "Other" },
] as const;

export default function ServicesIncidentScreen() {
  const tr = useScreenText();
  const { t } = useLanguage();
  const { token } = useAuth();
  const router = useRouter();
  const params = useLocalSearchParams<{ bookingId?: string }>();

  const [bookings, setBookings] = useState<ServicesBooking[]>([]);
  const [bookingId, setBookingId] = useState<number | null>(
    params.bookingId ? Number(params.bookingId) : null,
  );
  const [type, setType] = useState<(typeof TYPES)[number]["id"]>("safety");
  const [description, setDescription] = useState("");
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);

  useEffect(() => {
    void fetchMyServicesBookings({ token })
      .then((rows) => setBookings(rows.slice(0, 20)))
      .catch(() => setBookings([]));
  }, [token]);

  async function submit() {
    if (!token || !description.trim()) return;
    setBusy(true);
    setMsg(null);
    setErr(null);
    try {
      await reportServicesIncident(
        {
          bookingId: bookingId || undefined,
          type,
          description: description.trim(),
        },
        { token },
      );
      setDescription("");
      setMsg(t("services_safetyIncidentSubmitted") || "Incident reported.");
    } catch (e: any) {
      setErr(e?.message || t("services_loadError"));
    } finally {
      setBusy(false);
    }
  }

  return (
    <ServicesShell
      title={t("services_safetyIncidentTitle") || "Report an incident"}
      subtitle={t("services_safetyIncidentHint") || "Describe what happened."}
    >
      <View style={styles.stack}>
        <Text style={styles.label}>{t("services_safetyActiveBookings") || "Booking"}</Text>
        <View style={styles.wrap}>
          <Pressable testID="auto-incident-e4289d6c"
            style={[styles.chip, bookingId == null && styles.chipActive]}
            onPress={() => setBookingId(null)}
          >
            <Text style={[styles.chipText, bookingId == null && styles.chipTextActive]}>
              {t("services_safetyIncidentNoBooking") || "No specific booking"}
            </Text>
          </Pressable>
          {bookings.map((b) => (
            <Pressable testID="auto-incident-edac9c4f"
              key={b.id}
              style={[styles.chip, bookingId === b.id && styles.chipActive]}
              onPress={() => setBookingId(b.id)}
            >
              <Text style={[styles.chipText, bookingId === b.id && styles.chipTextActive]}>
                #{b.id} · {b.serviceNameSnapshot || b.status}
              </Text>
            </Pressable>
          ))}
        </View>

        <Text style={styles.label}>{tr("Type")}</Text>
        <View style={styles.wrap}>
          {TYPES.map((item) => (
            <Pressable testID="auto-incident-06d8b426"
              key={item.id}
              style={[styles.chip, type === item.id && styles.chipActive]}
              onPress={() => setType(item.id)}
            >
              <Text style={[styles.chipText, type === item.id && styles.chipTextActive]}>
                {tr(item.label)}
              </Text>
            </Pressable>
          ))}
        </View>

        <Text style={styles.label}>
          {t("services_safetyIncidentPlaceholder") || "Describe what happened…"}
        </Text>
        <TextInput
          style={styles.input}
          value={description}
          onChangeText={setDescription}
          multiline
          numberOfLines={5}
          textAlignVertical="top"
          placeholder={t("services_safetyIncidentPlaceholder") || "Describe what happened…"}
          placeholderTextColor={T.muted}
        />

        <Pressable testID="auto-incident-6a00ff63"
          style={[styles.btn, (busy || !description.trim()) && styles.disabled]}
          disabled={busy || !description.trim()}
          onPress={() => void submit()}
        >
          <Text style={styles.btnText}>
            {busy
              ? t("loading") || "…"
              : t("services_safetyIncidentCta") || "Submit report"}
          </Text>
        </Pressable>

        {msg ? <Text style={styles.ok}>{msg}</Text> : null}
        {err ? <Text style={styles.err}>{err}</Text> : null}

        <Pressable testID="auto-incident-97936b1a" onPress={() => router.push("/services/safety" as any)}>
          <Text style={styles.link}>{t("services_safetyCenter") || "Safety Center"}</Text>
        </Pressable>
      </View>
    </ServicesShell>
  );
}

const styles = StyleSheet.create({
  stack: { gap: 10, paddingBottom: 24 },
  label: { fontSize: 12, fontWeight: "800", color: T.muted, textTransform: "uppercase" },
  wrap: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  chip: {
    borderRadius: 999,
    borderWidth: 1,
    borderColor: T.line,
    backgroundColor: T.white,
    paddingHorizontal: 12,
    paddingVertical: 8,
  },
  chipActive: { backgroundColor: T.green, borderColor: T.green },
  chipText: { fontSize: 12, fontWeight: "700", color: T.ink },
  chipTextActive: { color: T.white },
  input: {
    minHeight: 120,
    borderWidth: 1,
    borderColor: T.line,
    borderRadius: 14,
    padding: 12,
    backgroundColor: T.white,
    color: T.ink,
    fontSize: 14,
  },
  btn: {
    backgroundColor: T.green,
    borderRadius: 14,
    paddingVertical: 14,
    alignItems: "center",
  },
  btnText: { color: T.white, fontWeight: "800", fontSize: 14 },
  disabled: { opacity: 0.5 },
  ok: { color: "#065F46", fontSize: 13, fontWeight: "600" },
  err: { color: "#B91C1C", fontSize: 13, fontWeight: "600" },
  link: { color: T.green, fontWeight: "800", fontSize: 13 },
});
