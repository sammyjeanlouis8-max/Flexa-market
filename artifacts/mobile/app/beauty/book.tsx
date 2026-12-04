import { useLocalSearchParams, useRouter } from "expo-router";
import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  ActivityIndicator,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";
import { BeautyShell } from "@/components/beauty/BeautyShell";
import { useAuth } from "@/context/AuthContext";
import { useLanguage } from "@/context/LanguageContext";
import {
  createBeautyAppointment,
  fetchBeautyAppointment,
  fetchBeautyAvailability,
  fetchBeautyBusiness,
  formatBeautyMoney,
  payBeautyAppointment,
  verifyBeautyAppointmentPayment,
  type BeautyBusiness,
  type BeautyService,
} from "@/lib/beautyApi";
import { presentBeautyPayment } from "@/lib/beautyStripePay";
import { beautyTheme as T } from "@/lib/beautyTheme";

const BOOKING_HORIZON_DAYS = 90;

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

function daysInMonth(year: number, monthIndex: number): number {
  return new Date(year, monthIndex + 1, 0).getDate();
}

function ymd(year: number, monthIndex: number, day: number): string {
  const m = String(monthIndex + 1).padStart(2, "0");
  const d = String(day).padStart(2, "0");
  return `${year}-${m}-${d}`;
}

function isPaidStatus(status?: string | null): boolean {
  return status === "paid" || status === "deposit_paid";
}

export default function BeautyBookScreen() {
  const { t } = useLanguage();
  const { token, user } = useAuth();
  const router = useRouter();
  const params = useLocalSearchParams<{ businessId?: string; serviceId?: string }>();
  const businessId = Number(params.businessId);
  const initialServiceId = Number(params.serviceId) || 0;
  const idemRef = useRef(`mobile-${businessId}-${Date.now()}`);

  const [biz, setBiz] = useState<BeautyBusiness | null>(null);
  const [serviceId, setServiceId] = useState(initialServiceId);
  const [professionalId, setProfessionalId] = useState<number | null>(null);
  const [date, setDate] = useState(todayYmd());
  const [calendarMonth, setCalendarMonth] = useState(() => {
    const d = new Date();
    return { year: d.getFullYear(), month: d.getMonth() };
  });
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
  const [pendingPayApptId, setPendingPayApptId] = useState<number | null>(null);

  const services = biz?.services || [];
  const selectedService: BeautyService | undefined = useMemo(
    () => services.find((s) => s.id === serviceId) || services[0],
    [services, serviceId],
  );

  const maxDate = addDaysYmd(todayYmd(), BOOKING_HORIZON_DAYS);
  const minDate = todayYmd();

  const loadBiz = useCallback(async () => {
    if (!Number.isFinite(businessId)) return;
    setError(null);
    const row = await fetchBeautyBusiness(businessId, { token });
    setBiz(row);
    if (!serviceId && row.services?.[0]) setServiceId(row.services[0].id);
    if (row.homeServiceAvailable && row.serviceLocationMode === "at_customer") {
      setServiceLocation("at_customer");
    }
  }, [businessId, token, serviceId]);

  useEffect(() => {
    setLoading(true);
    void loadBiz()
      .catch((e: Error) => setError(e.message || t("beauty_notFound")))
      .finally(() => setLoading(false));
  }, [loadBiz, t]);

  const loadSlots = useCallback(async () => {
    if (!selectedService || !Number.isFinite(businessId)) return;
    setSlotsLoading(true);
    setSlot(null);
    try {
      const data = await fetchBeautyAvailability(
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
      setError(e?.message || t("beauty_loadError"));
    } finally {
      setSlotsLoading(false);
    }
  }, [businessId, selectedService, date, professionalId, serviceLocation, token, t]);

  useEffect(() => {
    if (!selectedService) return;
    void loadSlots();
  }, [loadSlots, selectedService]);

  const calendarCells = useMemo(() => {
    const { year, month } = calendarMonth;
    const firstDow = new Date(year, month, 1).getDay();
    const count = daysInMonth(year, month);
    const cells: Array<{ ymd: string | null; label: string; disabled: boolean }> = [];
    for (let i = 0; i < firstDow; i++) cells.push({ ymd: null, label: "", disabled: true });
    for (let day = 1; day <= count; day++) {
      const value = ymd(year, month, day);
      const disabled = value < minDate || value > maxDate;
      cells.push({ ymd: value, label: String(day), disabled });
    }
    return cells;
  }, [calendarMonth, minDate, maxDate]);

  async function retryPayment(appointmentId: number) {
    if (!token || !selectedService) return;
    setSubmitting(true);
    setError(null);
    setMsg(null);
    try {
      const paid = await payBeautyAppointment(appointmentId, { token }, {
        mode: paymentMode === "deposit" ? "deposit" : "full",
        idempotencyKey: `${idemRef.current}-retry`,
      });
      const clientSecret = paid.payment?.clientSecret;
      if (!clientSecret) {
        setError(t("beauty_paymentUnavailable") || "Payment is unavailable. Try again later.");
        return;
      }
      const result = await presentBeautyPayment({
        clientSecret,
        appointmentId,
        token,
        country: biz?.country,
        merchantDisplayName: biz?.name || "Séduire Beauty",
      });
      if (result.status === "canceled") {
        setMsg(t("beauty_paymentCanceled") || "Payment canceled. You can retry from My Appointments.");
        setPendingPayApptId(appointmentId);
        return;
      }
      if (result.status === "failed" || result.status === "unavailable") {
        setError(result.message);
        setPendingPayApptId(appointmentId);
        return;
      }
      // completed + pending_verification both refresh server status — never claim paid without it.
      if (result.status === "completed" || result.status === "pending_verification") {
        const verified = await verifyBeautyAppointmentPayment(appointmentId, { token }).catch(() => null);
        const refreshed =
          verified?.appointment
          ?? (await fetchBeautyAppointment(appointmentId, { token }).catch(() => null));
        if (refreshed && isPaidStatus(refreshed.paymentStatus)) {
          setMsg(t("beauty_paymentSuccess") || "Payment confirmed.");
          setTimeout(() => router.replace("/beauty/my-appointments" as any), 700);
        } else {
          setPendingPayApptId(appointmentId);
          setMsg(
            result.status === "pending_verification"
              ? (result.message
                || t("beauty_paymentPendingVerify")
                || "Payment pending verification. Stay here to retry if unpaid.")
              : (t("beauty_paymentPendingConfirm") || "Payment submitted. Confirmation arrives after Stripe webhook."),
          );
          if (result.status !== "pending_verification") {
            setTimeout(() => router.replace("/beauty/my-appointments" as any), 900);
          }
        }
        return;
      }
    } catch (e: any) {
      setError(e?.message || t("beauty_bookFailed"));
    } finally {
      setSubmitting(false);
    }
  }

  async function submit() {
    if (!selectedService || !slot || !token) return;
    setSubmitting(true);
    setError(null);
    setMsg(null);
    try {
      if (serviceLocation === "at_customer" && !address.trim()) {
        setError(t("beauty_addressRequired"));
        return;
      }
      const result = await createBeautyAppointment(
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
          idempotencyKey: `${idemRef.current}-${selectedService.id}-${slot}-${paymentMode}`,
        },
        { token },
      );

      const appointmentId = result.appointment.id;

      if (paymentMode === "pay_at_location") {
        setMsg(t("beauty_bookedSuccess"));
        setTimeout(() => router.replace("/beauty/my-appointments" as any), 600);
        return;
      }

      // Never claim success before payment confirmation.
      let clientSecret = result.payment?.clientSecret ?? null;
      if (!clientSecret) {
        const paid = await payBeautyAppointment(appointmentId, { token }, {
          mode: paymentMode,
          idempotencyKey: `${idemRef.current}-pay`,
        });
        clientSecret = paid.payment?.clientSecret ?? null;
      }

      if (!clientSecret) {
        setPendingPayApptId(appointmentId);
        setError(t("beauty_paymentUnavailable") || "Appointment held. Complete payment to confirm.");
        return;
      }

      const payResult = await presentBeautyPayment({
        clientSecret,
        appointmentId,
        token,
        country: biz?.country,
        merchantDisplayName: biz?.name || "Séduire Beauty",
      });

      if (payResult.status === "canceled") {
        setPendingPayApptId(appointmentId);
        setMsg(t("beauty_paymentCanceled") || "Payment canceled. Appointment is reserved briefly — retry payment.");
        return;
      }
      if (payResult.status === "failed" || payResult.status === "unavailable") {
        setPendingPayApptId(appointmentId);
        setError(payResult.message);
        return;
      }

      // completed + pending_verification: refresh/verify only; never claim paid without server status.
      if (payResult.status === "completed" || payResult.status === "pending_verification") {
        const verified = await verifyBeautyAppointmentPayment(appointmentId, { token }).catch(() => null);
        const refreshed =
          verified?.appointment
          ?? (await fetchBeautyAppointment(appointmentId, { token }).catch(() => null));
        if (refreshed && isPaidStatus(refreshed.paymentStatus)) {
          setMsg(t("beauty_paymentSuccess") || "Payment confirmed. Appointment booked.");
          setTimeout(() => router.replace("/beauty/my-appointments" as any), 800);
        } else {
          setPendingPayApptId(appointmentId);
          setMsg(
            payResult.status === "pending_verification"
              ? (payResult.message
                || t("beauty_paymentPendingVerify")
                || "Payment pending verification. Stay here to retry if unpaid.")
              : (t("beauty_paymentPendingConfirm") || "Payment submitted. Final confirmation follows Stripe webhook."),
          );
          if (payResult.status !== "pending_verification") {
            setTimeout(() => router.replace("/beauty/my-appointments" as any), 800);
          }
        }
      }
    } catch (e: any) {
      setError(e?.message || t("beauty_bookFailed"));
    } finally {
      setSubmitting(false);
    }
  }

  const monthLabel = new Date(calendarMonth.year, calendarMonth.month, 1).toLocaleString(undefined, {
    month: "long",
    year: "numeric",
  });

  return (
    <BeautyShell title={t("beauty_bookTitle")} subtitle={biz?.name} scroll={false}>
      <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={{ paddingBottom: 32 }}>
        {loading ? (
          <ActivityIndicator color={T.accent} style={{ marginTop: 24 }} />
        ) : error && !biz ? (
          <Text style={styles.err}>{error}</Text>
        ) : !biz || !selectedService ? (
          <Text style={styles.muted}>{t("beauty_notFound")}</Text>
        ) : (
          <>
            <Text style={styles.label}>{t("beauty_services")}</Text>
            <View style={styles.wrap}>
              {services.map((svc) => {
                const active = svc.id === selectedService.id;
                return (
                  <Pressable
                    key={svc.id}
                    style={[styles.chip, active && styles.chipActive]}
                    onPress={() => setServiceId(svc.id)}
                  >
                    <Text style={[styles.chipText, active && styles.chipTextActive]}>
                      {svc.name} · {formatBeautyMoney(svc.price, svc.currency)}
                    </Text>
                  </Pressable>
                );
              })}
            </View>

            {(biz.professionals || []).length > 0 ? (
              <>
                <Text style={styles.label}>{t("beauty_staff")}</Text>
                <View style={styles.wrap}>
                  <Pressable
                    style={[styles.chip, professionalId == null && styles.chipActive]}
                    onPress={() => setProfessionalId(null)}
                  >
                    <Text style={[styles.chipText, professionalId == null && styles.chipTextActive]}>
                      {t("beauty_anyPro")}
                    </Text>
                  </Pressable>
                  {(biz.professionals || []).map((pro) => {
                    const active = professionalId === pro.id;
                    return (
                      <Pressable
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

            {biz.homeServiceAvailable ? (
              <>
                <Text style={styles.label}>{t("beauty_location")}</Text>
                <View style={styles.wrap}>
                  {(["at_business", "at_customer"] as const).map((loc) => {
                    const active = serviceLocation === loc;
                    return (
                      <Pressable
                        key={loc}
                        style={[styles.chip, active && styles.chipActive]}
                        onPress={() => setServiceLocation(loc)}
                      >
                        <Text style={[styles.chipText, active && styles.chipTextActive]}>
                          {loc === "at_business" ? t("beauty_atBusiness") : t("beauty_atCustomer")}
                        </Text>
                      </Pressable>
                    );
                  })}
                </View>
              </>
            ) : null}

            <Text style={styles.label}>{t("beauty_date")}</Text>
            <View style={styles.calHeader}>
              <Pressable
                style={styles.calNav}
                onPress={() => {
                  setCalendarMonth((prev) => {
                    const d = new Date(prev.year, prev.month - 1, 1);
                    return { year: d.getFullYear(), month: d.getMonth() };
                  });
                }}
              >
                <Text style={styles.calNavText}>‹</Text>
              </Pressable>
              <Text style={styles.calMonth}>{monthLabel}</Text>
              <Pressable
                style={styles.calNav}
                onPress={() => {
                  setCalendarMonth((prev) => {
                    const d = new Date(prev.year, prev.month + 1, 1);
                    return { year: d.getFullYear(), month: d.getMonth() };
                  });
                }}
              >
                <Text style={styles.calNavText}>›</Text>
              </Pressable>
            </View>
            <View style={styles.calWeekRow}>
              {["S", "M", "T", "W", "T", "F", "S"].map((d, i) => (
                <Text key={`${d}-${i}`} style={styles.calWeekday}>{d}</Text>
              ))}
            </View>
            <View style={styles.calGrid}>
              {calendarCells.map((cell, idx) => {
                const active = cell.ymd === date;
                return (
                  <Pressable
                    key={idx}
                    disabled={!cell.ymd || cell.disabled}
                    style={[
                      styles.calDay,
                      active && styles.calDayActive,
                      (!cell.ymd || cell.disabled) && styles.calDayDisabled,
                    ]}
                    onPress={() => cell.ymd && setDate(cell.ymd)}
                  >
                    <Text style={[styles.calDayText, active && styles.calDayTextActive]}>
                      {cell.label}
                    </Text>
                  </Pressable>
                );
              })}
            </View>
            <Text style={styles.horizonNote}>
              {t("beauty_bookingHorizon") || `Book up to ${BOOKING_HORIZON_DAYS} days ahead.`}
            </Text>

            <Text style={styles.label}>{t("beauty_time")}</Text>
            {slotsLoading ? (
              <ActivityIndicator color={T.accent} />
            ) : slots.length === 0 ? (
              <Text style={styles.muted}>{t("beauty_noSlots")}</Text>
            ) : (
              <View style={styles.wrap}>
                {slots.map((s) => {
                  const active = slot === s;
                  const label = new Date(s).toLocaleTimeString(undefined, { hour: "2-digit", minute: "2-digit" });
                  return (
                    <Pressable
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

            <Text style={styles.label}>{t("beauty_paymentMode")}</Text>
            <View style={styles.wrap}>
              {([
                ["pay_at_location", "beauty_payAtLocation"],
                ["full", "beauty_payFull"],
                ["deposit", "beauty_payDeposit"],
              ] as const).map(([mode, key]) => {
                const active = paymentMode === mode;
                return (
                  <Pressable
                    key={mode}
                    style={[styles.chip, active && styles.chipActive]}
                    onPress={() => setPaymentMode(mode)}
                  >
                    <Text style={[styles.chipText, active && styles.chipTextActive]}>{t(key)}</Text>
                  </Pressable>
                );
              })}
            </View>

            <Text style={styles.label}>{t("beauty_phone")}</Text>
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
                <Text style={styles.label}>{t("beauty_address")}</Text>
                <TextInput
                  style={styles.input}
                  value={address}
                  onChangeText={setAddress}
                  placeholder={t("beauty_address")}
                  placeholderTextColor={T.muted}
                />
              </>
            ) : null}

            <Text style={styles.label}>{t("beauty_notes")}</Text>
            <TextInput
              style={[styles.input, { minHeight: 80, textAlignVertical: "top" }]}
              value={notes}
              onChangeText={setNotes}
              multiline
              placeholder={t("beauty_notesPlaceholder")}
              placeholderTextColor={T.muted}
            />

            {error ? <Text style={styles.err}>{error}</Text> : null}
            {msg ? <Text style={styles.ok}>{msg}</Text> : null}

            {pendingPayApptId ? (
              <Pressable
                style={[styles.submit, submitting && styles.submitDisabled]}
                disabled={submitting}
                onPress={() => void retryPayment(pendingPayApptId)}
              >
                {submitting ? (
                  <ActivityIndicator color={T.white} />
                ) : (
                  <Text style={styles.submitText}>{t("beauty_retryPayment") || "Retry payment"}</Text>
                )}
              </Pressable>
            ) : (
              <Pressable
                style={[styles.submit, (!slot || submitting) && styles.submitDisabled]}
                disabled={!slot || submitting}
                onPress={() => void submit()}
              >
                {submitting ? (
                  <ActivityIndicator color={T.white} />
                ) : (
                  <Text style={styles.submitText}>
                    {paymentMode === "pay_at_location"
                      ? t("beauty_confirmBooking")
                      : (t("beauty_confirmAndPay") || "Confirm & pay")}
                  </Text>
                )}
              </Pressable>
            )}
          </>
        )}
      </ScrollView>
    </BeautyShell>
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
  calHeader: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    marginBottom: 8,
  },
  calNav: {
    width: 36,
    height: 36,
    borderRadius: 10,
    backgroundColor: T.white,
    alignItems: "center",
    justifyContent: "center",
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: T.line,
  },
  calNavText: { fontSize: 20, fontWeight: "700", color: T.ink },
  calMonth: { fontWeight: "800", color: T.ink, fontSize: 14 },
  calWeekRow: { flexDirection: "row", marginBottom: 4 },
  calWeekday: {
    width: `${100 / 7}%` as unknown as number,
    textAlign: "center",
    color: T.muted,
    fontSize: 11,
    fontWeight: "700",
  },
  calGrid: { flexDirection: "row", flexWrap: "wrap" },
  calDay: {
    width: `${100 / 7}%` as unknown as number,
    aspectRatio: 1,
    alignItems: "center",
    justifyContent: "center",
    borderRadius: 10,
  },
  calDayActive: { backgroundColor: T.accent },
  calDayDisabled: { opacity: 0.25 },
  calDayText: { fontWeight: "700", color: T.ink, fontSize: 13 },
  calDayTextActive: { color: T.white },
  horizonNote: { color: T.muted, fontSize: 11, marginTop: 6 },
});
