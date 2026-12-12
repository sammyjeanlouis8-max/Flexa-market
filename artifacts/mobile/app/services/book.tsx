import { useLocalSearchParams, useRouter } from "expo-router";
import React, { useCallback, useEffect, useMemo, useState } from "react";
import {
  ActivityIndicator,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";
import { ServicesShell } from "@/components/services/ServicesShell";
import { useAuth } from "@/context/AuthContext";
import { useLanguage } from "@/context/LanguageContext";
import {
  createServicesBooking,
  fetchServicesAvailability,
  fetchServicesBooking,
  fetchServicesBusiness,
  formatServicesMoney,
  payServicesBooking,
  type ServicesBusiness,
  type ServicesOffering,
} from "@/lib/servicesApi";
import { presentServicesPayment } from "@/lib/servicesStripePay";
import {
  fetchServicesSafetyEligibility,
  type ServicesSafetyEligibility,
} from "@/lib/servicesSafetyApi";
import { servicesTheme as T } from "@/lib/servicesTheme";

function isPaidStatus(status?: string | null): boolean {
  const s = String(status || "").toLowerCase();
  return s === "paid" || s === "succeeded" || s === "complete" || s === "completed";
}

function todayYmd(): string {
  const d = new Date();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${d.getFullYear()}-${m}-${day}`;
}

function addDaysYmd(base: string, days: number): string {
  const d = new Date(`${base}T12:00:00`);
  d.setDate(d.getDate() + days);
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${d.getFullYear()}-${m}-${day}`;
}

export default function ServicesBookScreen() {
  const { t } = useLanguage();
  const { token, user } = useAuth();
  const router = useRouter();
  const params = useLocalSearchParams<{ businessId?: string; serviceId?: string }>();
  const businessId = Number(params.businessId);
  const initialServiceId = Number(params.serviceId) || 0;

  const [biz, setBiz] = useState<ServicesBusiness | null>(null);
  const [serviceId, setServiceId] = useState(initialServiceId);
  const [professionalId, setProfessionalId] = useState<number | null>(null);
  const [date, setDate] = useState(todayYmd());
  const [slots, setSlots] = useState<string[]>([]);
  const [slot, setSlot] = useState<string | null>(null);
  const [serviceLocation, setServiceLocation] = useState("at_business");
  const [paymentMode, setPaymentMode] = useState<"full" | "deposit" | "pay_at_location">("pay_at_location");
  const [notes, setNotes] = useState("");
  const [address, setAddress] = useState("");
  const [phone, setPhone] = useState(user?.phone || "");
  const [loading, setLoading] = useState(true);
  const [slotsLoading, setSlotsLoading] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [msg, setMsg] = useState<string | null>(null);
  const [eligibility, setEligibility] = useState<ServicesSafetyEligibility | null>(null);
  const [pendingPayBookingId, setPendingPayBookingId] = useState<number | null>(null);

  const services = biz?.services || [];
  const selectedService: ServicesOffering | undefined = useMemo(
    () => services.find((s) => s.id === serviceId) || services[0],
    [services, serviceId],
  );

  const loadBiz = useCallback(async () => {
    if (!Number.isFinite(businessId)) return;
    setError(null);
    const row = await fetchServicesBusiness(businessId, { token });
    setBiz(row);
    if (!serviceId && row.services?.[0]) setServiceId(row.services[0].id);
    if (row.homeServiceAvailable && row.serviceLocationMode === "at_customer") {
      setServiceLocation("at_customer");
    }
  }, [businessId, token, serviceId]);

  useEffect(() => {
    if (!selectedService) return;
    if (selectedService.serviceLocation === "remote") {
      setServiceLocation("remote");
    } else if (
      selectedService.serviceLocation === "at_customer"
      || selectedService.serviceLocation === "at_business"
    ) {
      setServiceLocation(selectedService.serviceLocation);
    }
  }, [selectedService?.id, selectedService?.serviceLocation]);

  useEffect(() => {
    setLoading(true);
    void loadBiz()
      .catch((e: Error) => setError(e.message || t("services_notFound")))
      .finally(() => setLoading(false));
  }, [loadBiz, t]);

  useEffect(() => {
    void fetchServicesSafetyEligibility({ token })
      .then(setEligibility)
      .catch(() => setEligibility(null));
  }, [token]);

  const loadSlots = useCallback(async () => {
    if (!selectedService || !Number.isFinite(businessId)) return;
    setSlotsLoading(true);
    setSlot(null);
    try {
      const data = await fetchServicesAvailability(
        {
          businessId,
          serviceId: selectedService.id,
          date,
          professionalId,
          serviceLocation,
        },
        { token },
      );
      setSlots(data.slots || []);
    } catch (e: any) {
      setSlots([]);
      setError(e?.message || t("services_loadError"));
    } finally {
      setSlotsLoading(false);
    }
  }, [businessId, selectedService, date, professionalId, serviceLocation, token, t]);

  useEffect(() => {
    if (!selectedService) return;
    void loadSlots();
  }, [loadSlots, selectedService]);

  async function runPayment(bookingId: number, secret?: string | null) {
    if (!token) return;
    let clientSecret = secret ?? null;
    if (!clientSecret) {
      const paid = await payServicesBooking(bookingId, { token }, {
        mode: paymentMode,
        idempotencyKey: `mobile-pay-${bookingId}`,
      });
      clientSecret = paid.payment?.clientSecret ?? null;
    }
    if (!clientSecret) {
      setPendingPayBookingId(bookingId);
      setError(
        t("services_paymentUnavailable")
          || "Booking held. Complete payment to confirm.",
      );
      return;
    }

    const payResult = await presentServicesPayment({
      clientSecret,
      bookingId,
      token,
      country: biz?.country,
      merchantDisplayName: biz?.name || "Flexa Services",
    });

    if (payResult.status === "canceled") {
      setPendingPayBookingId(bookingId);
      setMsg(
        t("services_paymentCanceled")
          || "Payment canceled. Booking is reserved briefly — retry payment.",
      );
      return;
    }
    if (payResult.status === "failed" || payResult.status === "unavailable") {
      setPendingPayBookingId(bookingId);
      setError(payResult.message);
      return;
    }

    const refreshed = await fetchServicesBooking(bookingId, { token }).catch(() => null);
    if (refreshed && isPaidStatus(refreshed.paymentStatus)) {
      setPendingPayBookingId(null);
      setMsg(t("services_paymentSuccess") || "Payment confirmed. Booking reserved.");
      setTimeout(() => router.replace("/services/my-bookings" as any), 600);
      return;
    }

    setPendingPayBookingId(bookingId);
    setMsg(
      payResult.status === "pending_verification"
        ? payResult.message
        : t("services_paymentPending") || "Payment submitted. Confirming…",
    );
    setTimeout(() => router.replace("/services/my-bookings" as any), 900);
  }

  async function submit() {
    if (!selectedService || !slot || !token) return;
    setSubmitting(true);
    setError(null);
    setMsg(null);
    try {
      if (serviceLocation === "at_customer" && !address.trim()) {
        setError(t("services_addressRequired"));
        return;
      }
      const result = await createServicesBooking(
        {
          businessId,
          serviceId: selectedService.id,
          startsAt: slot,
          professionalId,
          serviceLocation,
          customerName: user?.name || undefined,
          customerPhone: phone.trim() || undefined,
          customerNotes: notes.trim() || undefined,
          customerAddress: address.trim() || undefined,
          paymentMode,
          idempotencyKey: `mobile-${businessId}-${selectedService.id}-${slot}-${paymentMode}`,
        },
        { token },
      );

      if (paymentMode === "pay_at_location") {
        setMsg(t("services_bookedSuccess"));
        setTimeout(() => router.replace("/services/my-bookings" as any), 600);
        return;
      }

      await runPayment(result.booking.id, result.payment?.clientSecret);
    } catch (e: any) {
      if (e?.code === "CUSTOMER_IDENTITY_REQUIRED") {
        setError(t("homeIdv_body") || e.message);
        router.push({ pathname: "/kyc", params: { resume: "home-service" } } as any);
        return;
      }
      setError(e?.message || t("services_bookFailed"));
    } finally {
      setSubmitting(false);
    }
  }

  const dateOptions = [0, 1, 2, 3, 4, 5, 6].map((d) => addDaysYmd(todayYmd(), d));

  return (
    <ServicesShell title={t("services_bookTitle")} subtitle={biz?.name} scroll={false}>
      <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={{ paddingBottom: 32 }}>
        {loading ? (
          <ActivityIndicator color={T.accent} style={{ marginTop: 24 }} />
        ) : error && !biz ? (
          <Text style={styles.err}>{error}</Text>
        ) : !biz || !selectedService ? (
          <Text style={styles.muted}>{t("services_notFound")}</Text>
        ) : (
          <>
            {eligibility != null
            && serviceLocation === "at_customer"
            && eligibility.homeServiceAllowed === false ? (
              <View style={styles.gate}>
                <Text style={styles.gateTitle}>
                  {t("homeIdv_title") || "Verify your identity"}
                </Text>
                <Text style={styles.gateBody}>
                  {t("homeIdv_body") ||
                    "For everyone's safety, identity verification is required before requesting a service at your home."}
                </Text>
                <Pressable
                  testID="auto-book-d66d21cb"
                  style={styles.gateBtn}
                  onPress={() => router.push({ pathname: "/kyc", params: { resume: "home-service" } } as any)}
                >
                  <Text style={styles.gateBtnText}>
                    {t("homeIdv_verifyCta") || "Verify my identity"}
                  </Text>
                </Pressable>
                <Pressable
                  testID="auto-book-2f9e37f9"
                  style={styles.gateBtnOutline}
                  onPress={() => router.push("/services/safety" as any)}
                >
                  <Text style={styles.gateBtnOutlineText}>
                    {t("services_safetyCenter") || "Safety Center"}
                  </Text>
                </Pressable>
              </View>
            ) : null}

            <Text style={styles.label}>{t("services_services")}</Text>
            <View style={styles.wrap}>
              {services.map((svc) => {
                const active = svc.id === selectedService.id;
                return (
                  <Pressable testID="auto-book-497c48ad"
                    key={svc.id}
                    style={[styles.chip, active && styles.chipActive]}
                    onPress={() => setServiceId(svc.id)}
                  >
                    <Text style={[styles.chipText, active && styles.chipTextActive]}>
                      {svc.name} · {formatServicesMoney(svc.price, svc.currency)}
                    </Text>
                  </Pressable>
                );
              })}
            </View>

            {(biz.professionals || []).length > 0 ? (
              <>
                <Text style={styles.label}>{t("services_staff")}</Text>
                <View style={styles.wrap}>
                  <Pressable testID="auto-book-3daf8cdd"
                    style={[styles.chip, professionalId == null && styles.chipActive]}
                    onPress={() => setProfessionalId(null)}
                  >
                    <Text style={[styles.chipText, professionalId == null && styles.chipTextActive]}>
                      {t("services_anyPro")}
                    </Text>
                  </Pressable>
                  {(biz.professionals || []).map((pro) => {
                    const active = professionalId === pro.id;
                    return (
                      <Pressable testID="auto-book-1875b836"
                        key={pro.id}
                        style={[styles.chip, active && styles.chipActive]}
                        onPress={() => setProfessionalId(pro.id)}
                      >
                        <Text style={[styles.chipText, active && styles.chipTextActive]}>{pro.fullName}</Text>
                      </Pressable>
                    );
                  })}
                </View>
              </>
            ) : null}

            {selectedService?.serviceLocation === "remote" ? (
              <>
                <Text style={styles.label}>{t("services_location")}</Text>
                <Text style={styles.muted}>
                  {t("services_remoteNoAddress") || "Remote service — no commune/address required."}
                </Text>
              </>
            ) : biz.homeServiceAvailable ? (
              <>
                <Text style={styles.label}>{t("services_location")}</Text>
                <View style={styles.wrap}>
                  {(["at_business", "at_customer"] as const).map((loc) => {
                    const active = serviceLocation === loc;
                    return (
                      <Pressable testID="auto-book-4016eb1c"
                        key={loc}
                        style={[styles.chip, active && styles.chipActive]}
                        onPress={() => setServiceLocation(loc)}
                      >
                        <Text style={[styles.chipText, active && styles.chipTextActive]}>
                          {loc === "at_business" ? t("services_atBusiness") : t("services_atCustomer")}
                        </Text>
                      </Pressable>
                    );
                  })}
                </View>
              </>
            ) : null}

            <Text style={styles.label}>{t("services_date")}</Text>
            <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ marginBottom: 8 }}>
              {dateOptions.map((d) => {
                const active = date === d;
                return (
                  <Pressable testID="auto-book-d90203b4"
                    key={d}
                    style={[styles.chip, active && styles.chipActive, { marginRight: 8 }]}
                    onPress={() => setDate(d)}
                  >
                    <Text style={[styles.chipText, active && styles.chipTextActive]}>{d.slice(5)}</Text>
                  </Pressable>
                );
              })}
            </ScrollView>

            <Text style={styles.label}>{t("services_time")}</Text>
            {slotsLoading ? (
              <ActivityIndicator color={T.accent} />
            ) : slots.length === 0 ? (
              <Text style={styles.muted}>{t("services_noSlots")}</Text>
            ) : (
              <View style={styles.wrap}>
                {slots.map((s) => {
                  const active = slot === s;
                  const label = new Date(s).toLocaleTimeString(undefined, { hour: "2-digit", minute: "2-digit" });
                  return (
                    <Pressable testID="auto-book-bc597a47"
                      key={s}
                      style={[styles.chip, active && styles.chipActive]}
                      onPress={() => setSlot(s)}
                    >
                      <Text style={[styles.chipText, active && styles.chipTextActive]}>{label}</Text>
                    </Pressable>
                  );
                })}
              </View>
            )}

            <Text style={styles.label}>{t("services_paymentMode")}</Text>
            <View style={styles.wrap}>
              {([
                ["pay_at_location", "services_payAtLocation"],
                ["full", "services_payFull"],
                ["deposit", "services_payDeposit"],
              ] as const).map(([mode, key]) => {
                const active = paymentMode === mode;
                return (
                  <Pressable testID="auto-book-6dc8d145"
                    key={mode}
                    style={[styles.chip, active && styles.chipActive]}
                    onPress={() => setPaymentMode(mode)}
                  >
                    <Text style={[styles.chipText, active && styles.chipTextActive]}>{t(key)}</Text>
                  </Pressable>
                );
              })}
            </View>

            <Text style={styles.label}>{t("services_phone")}</Text>
            <TextInput
              style={styles.input}
              value={phone}
              onChangeText={setPhone}
              placeholder="+509…"
              placeholderTextColor={T.muted}
              keyboardType="phone-pad"
            />

            {serviceLocation === "at_customer" ? (
              <>
                <Text style={styles.label}>{t("services_address")}</Text>
                <TextInput
                  style={styles.input}
                  value={address}
                  onChangeText={setAddress}
                  placeholder={t("services_address")}
                  placeholderTextColor={T.muted}
                />
              </>
            ) : null}

            <Text style={styles.label}>{t("services_notes")}</Text>
            <TextInput
              style={[styles.input, { minHeight: 80, textAlignVertical: "top" }]}
              value={notes}
              onChangeText={setNotes}
              multiline
              placeholder={t("services_notesPlaceholder")}
              placeholderTextColor={T.muted}
            />

            {error ? <Text style={styles.err}>{error}</Text> : null}
            {msg ? <Text style={styles.ok}>{msg}</Text> : null}

            {pendingPayBookingId ? (
              <Pressable
                testID="auto-book-retry-pay"
                style={[styles.submit, submitting && styles.submitDisabled]}
                disabled={submitting}
                onPress={() => {
                  setSubmitting(true);
                  void runPayment(pendingPayBookingId)
                    .catch((e: any) => setError(e?.message || t("services_bookFailed")))
                    .finally(() => setSubmitting(false));
                }}
              >
                {submitting ? (
                  <ActivityIndicator color={T.white} />
                ) : (
                  <Text style={styles.submitText}>
                    {t("services_retryPayment") || "Retry payment"}
                  </Text>
                )}
              </Pressable>
            ) : (
              <Pressable testID="auto-book-2bd3290b"
                style={[styles.submit, (!slot || submitting) && styles.submitDisabled]}
                disabled={!slot || submitting}
                onPress={() => void submit()}
              >
                {submitting ? (
                  <ActivityIndicator color={T.white} />
                ) : (
                  <Text style={styles.submitText}>{t("services_confirmBooking")}</Text>
                )}
              </Pressable>
            )}
          </>
        )}
      </ScrollView>
    </ServicesShell>
  );
}

const styles = StyleSheet.create({
  label: { fontWeight: "800", color: T.ink, fontSize: 13, marginTop: 14, marginBottom: 8 },
  wrap: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  chip: {
    paddingHorizontal: 12,
    paddingVertical: 10,
    borderRadius: 12,
    backgroundColor: T.white,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: T.line,
  },
  chipActive: { backgroundColor: T.accent, borderColor: T.accent },
  chipText: { color: T.ink, fontWeight: "700", fontSize: 12 },
  chipTextActive: { color: T.white },
  input: {
    backgroundColor: T.white,
    borderRadius: 12,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: T.line,
    paddingHorizontal: 14,
    paddingVertical: 12,
    fontSize: 14,
    color: T.ink,
  },
  submit: {
    marginTop: 20,
    backgroundColor: T.accent,
    borderRadius: 14,
    paddingVertical: 14,
    alignItems: "center",
  },
  submitDisabled: { opacity: 0.5 },
  submitText: { color: T.white, fontWeight: "800", fontSize: 15 },
  muted: { color: T.muted, fontSize: 13 },
  err: { color: "#b91c1c", marginTop: 10 },
  ok: { color: T.accent, marginTop: 10, fontWeight: "700" },
  gate: {
    backgroundColor: "#FFF7ED",
    borderColor: "#FDBA74",
    borderWidth: 1,
    borderRadius: 14,
    padding: 12,
    gap: 8,
    marginBottom: 4,
  },
  gateTitle: { color: "#9A3412", fontWeight: "800", fontSize: 13, lineHeight: 18 },
  gateBody: { color: "#9A3412", fontSize: 12, opacity: 0.9 },
  gateBtn: {
    backgroundColor: T.green,
    borderRadius: 12,
    paddingVertical: 10,
    alignItems: "center",
  },
  gateBtnText: { color: T.white, fontWeight: "800", fontSize: 13 },
  gateBtnOutline: {
    borderWidth: 1,
    borderColor: "#FDBA74",
    borderRadius: 12,
    paddingVertical: 10,
    alignItems: "center",
    backgroundColor: T.white,
  },
  gateBtnOutlineText: { color: T.green, fontWeight: "800", fontSize: 13 },
});
