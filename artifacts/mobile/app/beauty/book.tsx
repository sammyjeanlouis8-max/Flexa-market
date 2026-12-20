import { Feather } from "@expo/vector-icons";
import { LinearGradient } from "expo-linear-gradient";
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
  bookableServices,
  createBeautyAppointment,
  fetchBeautyAppointment,
  fetchBeautyAvailability,
  fetchBeautyBusiness,
  fetchBeautyService,
  formatBeautyDateTime,
  formatBeautyMoney,
  formatBeautyTime,
  payBeautyAppointment,
  startBeautyConversation,
  type BeautyBusiness,
  type BeautyProfessional,
  type BeautyService,
} from "@/lib/beautyApi";
import { saveBeautyNavContext } from "@/lib/beautyNavContext";
import { presentBeautyPayment } from "@/lib/beautyStripePay";
import { estimateBeautyPayment } from "@/lib/beautyPaymentPolicy";
import { beautyTheme as T } from "@/lib/beautyTheme";

const FOREST = "#146C43";
const FOREST_DARK = "#0F5434";
const MINT = "#ECFDF5";
const ORANGE = "#F97316";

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
  const slotRequestVersion = useRef(0);
  const staffRequestVersion = useRef(0);

  type StaffLoadStatus = "idle" | "loading" | "ready" | "error";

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
  const [servicePros, setServicePros] = useState<BeautyProfessional[] | null>(null);
  const [staffStatus, setStaffStatus] = useState<StaffLoadStatus>("idle");
  const [paymentState, setPaymentState] = useState<
    "idle" | "creating" | "awaiting_payment" | "processing" | "pending_verification" | "deposit_paid" | "paid" | "failed" | "canceled"
  >("idle");

  const services = useMemo(() => bookableServices(biz), [biz]);
  const selectedService: BeautyService | undefined = useMemo(
    () => serviceId ? services.find((s) => s.id === serviceId) : services[0],
    [services, serviceId],
  );
  const isOwner = !!user?.id && !!biz?.ownerId && Number(user.id) === Number(biz.ownerId);

  const maxDate = addDaysYmd(todayYmd(), BOOKING_HORIZON_DAYS);
  const minDate = todayYmd();

  const loadBiz = useCallback(async () => {
    if (!Number.isFinite(businessId)) return;
    setError(null);
    const row = await fetchBeautyBusiness(businessId, { token });
    setBiz(row);
    setServiceId(initialServiceId || bookableServices(row)[0]?.id || 0);
    if (row.homeServiceAvailable && row.serviceLocationMode === "at_customer") {
      setServiceLocation("at_customer");
    }
  }, [businessId, token, initialServiceId]);

  useEffect(() => {
    setLoading(true);
    void loadBiz()
      .catch((e: Error) => setError(e.message || t("beauty_notFound")))
      .finally(() => setLoading(false));
  }, [loadBiz, t]);

  useEffect(() => {
    if (!selectedService || !token) {
      setServicePros(null);
      setStaffStatus("idle");
      setProfessionalId(null);
      return;
    }
    const version = ++staffRequestVersion.current;
    setStaffStatus("loading");
    setServicePros(null);
    setProfessionalId(null);
    setSlot(null);
    const controller = typeof AbortController !== "undefined" ? new AbortController() : null;
    void fetchBeautyService(selectedService.id, { token, signal: controller?.signal })
      .then((data) => {
        if (version !== staffRequestVersion.current) return;
        // Trust API professionals list only — never treat a failed/empty client
        // cache as authorization for every business professional.
        const next = Array.isArray(data.professionals) ? data.professionals : [];
        setServicePros(next);
        setStaffStatus("ready");
        if (next.length === 1) setProfessionalId(next[0].id);
      })
      .catch(() => {
        if (version !== staffRequestVersion.current) return;
        setServicePros([]);
        setStaffStatus("error");
      });
    return () => {
      staffRequestVersion.current += 1;
      controller?.abort();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedService?.id, token]);

  const staffForService = useMemo(() => {
    if (!selectedService) return [];
    if (staffStatus !== "ready") return [];
    return servicePros ?? [];
  }, [selectedService, servicePros, staffStatus]);

  const selectedPro = useMemo(
    () => staffForService.find((p) => p.id === professionalId) || null,
    [staffForService, professionalId],
  );

  const salonTz = biz?.timezone || undefined;

  const loadSlots = useCallback(async () => {
    const version = ++slotRequestVersion.current;
    setSlot(null);
    setSlots([]);
    setError(null);
    if (!selectedService || !Number.isFinite(businessId)) {
      setSlotsLoading(false);
      return;
    }
    if (staffStatus === "loading" || staffStatus === "idle") {
      setSlotsLoading(false);
      return;
    }
    setSlotsLoading(true);
    const controller = typeof AbortController !== "undefined" ? new AbortController() : null;
    try {
      const data = await fetchBeautyAvailability(
        {
          businessId,
          serviceId: selectedService.id,
          date,
          professionalId,
          serviceLocation,
        },
        { token, signal: controller?.signal },
      );
      if (version !== slotRequestVersion.current) return;
      setSlots(data.slots || []);
    } catch (e: any) {
      if (version !== slotRequestVersion.current) return;
      if (e?.name === "AbortError") return;
      setSlots([]);
      setError(e?.message || t("beauty_loadError"));
    } finally {
      if (version === slotRequestVersion.current) {
        setSlotsLoading(false);
      }
    }
  }, [businessId, selectedService, date, professionalId, serviceLocation, token, t, staffStatus]);

  useEffect(() => {
    void loadSlots();
    return () => {
      slotRequestVersion.current += 1;
    };
  }, [loadSlots]);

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
      const refreshed = await fetchBeautyAppointment(appointmentId, { token }).catch(() => null);
      if (refreshed && isPaidStatus(refreshed.paymentStatus)) {
        setMsg(t("beauty_paymentSuccess") || "Payment confirmed.");
        setTimeout(() => router.replace("/beauty/my-appointments" as any), 700);
      } else {
        setMsg(t("beauty_paymentPendingConfirm") || "Payment submitted. Confirmation arrives after Stripe webhook.");
        setTimeout(() => router.replace("/beauty/my-appointments" as any), 900);
      }
    } catch (e: any) {
      setError(e?.message || t("beauty_bookFailed"));
    } finally {
      setSubmitting(false);
    }
  }

  async function messageSeller() {
    if (!Number.isFinite(businessId) || isOwner) return;
    if (!token) return router.push("/auth/login" as any);
    setSubmitting(true);
    setError(null);
    try {
      await saveBeautyNavContext(
        {
          path: `/beauty/${businessId}`,
          businessId,
          serviceId: selectedService?.id,
        },
        { markChatReturn: true },
      );
      const conv = await startBeautyConversation(
        {
          businessId,
          serviceId: selectedService?.id,
          professionalId: professionalId || undefined,
        },
        { token },
      );
      router.push(`/chat/${conv.id}` as any);
    } catch (e: any) {
      setError(e?.message || t("beauty_messageFailed") || "Could not start conversation.");
    } finally {
      setSubmitting(false);
    }
  }

  async function submit() {
    if (!selectedService || !slot || !token) return;
    if (slotsLoading || staffStatus === "loading") return;
    if (!slots.includes(slot)) {
      setError(
        t("beauty_slotUnavailable")
          || "Ce créneau n’est plus disponible. Veuillez choisir une autre heure.",
      );
      void loadSlots();
      return;
    }
    setSubmitting(true);
    setError(null);
    setMsg(null);
    setPaymentState("creating");
    try {
      if (serviceLocation === "at_customer" && !address.trim()) {
        setError(t("beauty_addressRequired"));
        setPaymentState("idle");
        return;
      }
      const bookingKey = [
        idemRef.current,
        selectedService.id,
        professionalId ?? "any",
        serviceLocation,
        slot,
        paymentMode,
        user?.id ?? "guest",
      ].join("-");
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
          idempotencyKey: bookingKey.slice(0, 80),
        },
        { token },
      );

      const appointmentId = result.appointment.id;

      if (paymentMode === "pay_at_location") {
        setPaymentState("idle");
        setMsg(t("beauty_bookedSuccess"));
        setTimeout(() => router.replace("/beauty/my-appointments" as any), 600);
        return;
      }

      // Never claim success before payment confirmation.
      setPaymentState("awaiting_payment");
      let clientSecret = result.payment?.clientSecret ?? null;
      if (!clientSecret) {
        const paid = await payBeautyAppointment(appointmentId, { token }, {
          mode: paymentMode,
          idempotencyKey: `${bookingKey}-pay`.slice(0, 80),
        });
        clientSecret = paid.payment?.clientSecret ?? null;
      }

      if (!clientSecret) {
        setPendingPayApptId(appointmentId);
        setPaymentState("failed");
        setError(t("beauty_paymentUnavailable") || "Appointment held. Complete payment to confirm.");
        return;
      }

      setPaymentState("processing");
      const payResult = await presentBeautyPayment({
        clientSecret,
        appointmentId,
        token,
        country: biz?.country,
        merchantDisplayName: biz?.name || "Séduire Beauty",
      });

      if (payResult.status === "canceled") {
        setPendingPayApptId(appointmentId);
        setPaymentState("canceled");
        setMsg(t("beauty_paymentCanceled") || "Payment canceled. Appointment is reserved briefly — retry payment.");
        return;
      }
      if (payResult.status === "failed" || payResult.status === "unavailable") {
        setPendingPayApptId(appointmentId);
        setPaymentState("failed");
        setError(payResult.message);
        return;
      }

      const refreshed = await fetchBeautyAppointment(appointmentId, { token }).catch(() => null);
      if (refreshed && isPaidStatus(refreshed.paymentStatus)) {
        setPaymentState(refreshed.paymentStatus === "deposit_paid" ? "deposit_paid" : "paid");
        setMsg(t("beauty_paymentSuccess") || "Payment confirmed. Appointment booked.");
      } else {
        setPaymentState("pending_verification");
        setMsg(t("beauty_paymentPendingConfirm") || "Payment submitted. Final confirmation follows Stripe webhook.");
      }
      setTimeout(() => router.replace("/beauty/my-appointments" as any), 800);
    } catch (e: any) {
      const code = String(e?.code || e?.message || "");
      if (code === "SLOT_TAKEN" || code === "SLOT_UNAVAILABLE" || /créneau|slot/i.test(String(e?.message || ""))) {
        setError(
          t("beauty_slotUnavailable")
            || "Ce créneau n’est plus disponible. Veuillez choisir une autre heure.",
        );
        setSlot(null);
        void loadSlots();
      } else {
        setError(e?.message || t("beauty_bookFailed"));
      }
      setPaymentState("failed");
    } finally {
      setSubmitting(false);
    }
  }

  const monthLabel = new Date(calendarMonth.year, calendarMonth.month, 1).toLocaleString(undefined, {
    month: "long",
    year: "numeric",
  });

  const slotLabel = useMemo(() => {
    if (!slot) return null;
    return formatBeautyDateTime(slot, salonTz);
  }, [slot, salonTz]);

  const bookingStep = useMemo(() => {
    if (pendingPayApptId) return 5;
    if (slot) return 4;
    if (date) return 3;
    if (serviceId && selectedService) return 2;
    return 1;
  }, [pendingPayApptId, slot, date, serviceId, selectedService]);

  return (
    <BeautyShell title={t("beauty_bookTitle")} subtitle={biz?.name} scroll={false}>
      <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={{ paddingBottom: 32 }}>
        {loading ? (
          <ActivityIndicator color={FOREST} style={{ marginTop: 24 }} />
        ) : error && !biz ? (
          <Text style={styles.err}>{error}</Text>
        ) : !biz ? (
          <Text style={styles.muted}>{t("beauty_notFound")}</Text>
        ) : !selectedService || isOwner || !token ? (
          <View style={styles.section} testID="beauty-book-help">
            <Text style={styles.label}>{biz.name}</Text>
            {!selectedService ? (
              <Text style={styles.muted}>{t(services.length ? "beauty_noMatches" : "beauty_noMenu")}</Text>
            ) : null}
            <Pressable style={styles.messageSellerBtn} disabled={submitting} onPress={() => {
              if (isOwner) {
                router.push({ pathname: services.length ? "/beauty/center-services" : "/beauty/center-add-model",
                  params: { businessId: String(businessId) } } as any);
              } else if (!token) {
                router.push("/auth/login" as any);
              } else if (services.length) {
                router.replace(("/beauty/" + businessId) as any);
              } else {
                void messageSeller();
              }
            }}>
              <Text style={styles.messageSellerText}>{t(isOwner
                ? services.length ? "beauty_manageMenu" : "beauty_addModel"
                : !token ? "beauty_signInBook" : services.length ? "beauty_services" : "beauty_message")}</Text>
            </Pressable>
            {error ? <Text style={styles.err}>{error}</Text> : null}
          </View>
        ) : (
          <>
            <LinearGradient
              colors={[FOREST, FOREST_DARK]}
              start={{ x: 0, y: 0 }}
              end={{ x: 1, y: 1 }}
              style={styles.hero}
            >
              <Text style={styles.heroEyebrow}>{t("beauty_bookTitle")}</Text>
              <Text style={styles.heroTitle}>{biz.name}</Text>
              <Text style={styles.heroSub}>
                {selectedService.name} · {formatBeautyMoney(selectedService.price, selectedService.currency)} ·{" "}
                {selectedService.durationMinutes} min
              </Text>
              <View style={styles.heroMeta}>
                <View style={styles.heroPill}>
                  <Feather name="layers" size={13} color={FOREST_DARK} />
                  <Text style={styles.heroPillText}>
                    {t("beauty_bookTitle")} · {bookingStep}/5
                  </Text>
                </View>
                {slotLabel ? (
                  <View style={styles.heroPill}>
                    <Feather name="clock" size={13} color={FOREST_DARK} />
                    <Text style={styles.heroPillText} numberOfLines={1}>
                      {slotLabel}
                    </Text>
                  </View>
                ) : null}
                {pendingPayApptId ? (
                  <View style={[styles.heroPill, styles.heroPillWarn]}>
                    <Feather name="alert-circle" size={13} color={ORANGE} />
                    <Text style={styles.heroPillText}>{t("beauty_retryPayment") || "Payment pending"}</Text>
                  </View>
                ) : null}
              </View>
            </LinearGradient>

            <View style={styles.section}>
              <View style={styles.sectionHead}>
                <Feather name="scissors" size={16} color={FOREST} />
                <Text style={styles.label}>{t("beauty_services")}</Text>
              </View>
            <View style={styles.wrap}>
              {services.map((svc) => {
                const active = svc.id === selectedService.id;
                return (
                  <Pressable testID="auto-book-a74639ba"
                    key={svc.id}
                    style={[styles.chip, active && styles.chipActive]}
                    onPress={() => { setSlot(null); setServiceId(svc.id); }}
                  >
                    <Text style={[styles.chipText, active && styles.chipTextActive]}>
                      {svc.name} · {formatBeautyMoney(svc.price, svc.currency)}
                    </Text>
                  </Pressable>
                );
              })}
            </View>
            </View>

            <View style={styles.section}>
              <View style={styles.sectionHead}>
                <Feather name="users" size={16} color={FOREST} />
                <Text style={styles.label}>{t("beauty_staff")}</Text>
              </View>
              {staffStatus === "loading" || staffStatus === "idle" ? (
                <ActivityIndicator color={FOREST} />
              ) : staffStatus === "error" ? (
                <Text style={styles.err}>
                  {t("beauty_staffLoadError") || "Could not load professionals for this service."}
                </Text>
              ) : staffForService.length === 0 ? (
                <Text style={styles.muted}>
                  {t("beauty_noProsForService") || "Aucun professionnel disponible pour ce service."}
                </Text>
              ) : (
                <View style={styles.wrap}>
                  {staffForService.length > 1 ? (
                    <Pressable testID="auto-book-d91e92e8"
                      style={[styles.chip, professionalId == null && styles.chipActive]}
                      onPress={() => setProfessionalId(null)}
                    >
                      <Text style={[styles.chipText, professionalId == null && styles.chipTextActive]}>
                        {t("beauty_anyPro")}
                      </Text>
                    </Pressable>
                  ) : null}
                  {staffForService.map((pro) => {
                    const active = professionalId === pro.id;
                    return (
                      <Pressable testID="auto-book-659677ac"
                        key={pro.id}
                        style={[styles.chip, active && styles.chipActive]}
                        onPress={() => setProfessionalId(pro.id)}
                      >
                        <Text style={[styles.chipText, active && styles.chipTextActive]}>{pro.fullName}</Text>
                      </Pressable>
                    );
                  })}
                </View>
              )}
            </View>

            {biz.homeServiceAvailable ? (
              <View style={styles.section}>
                <View style={styles.sectionHead}>
                  <Feather name="map-pin" size={16} color={FOREST} />
                  <Text style={styles.label}>{t("beauty_location")}</Text>
                </View>
                <View style={styles.wrap}>
                  {(["at_business", "at_customer"] as const).map((loc) => {
                    const active = serviceLocation === loc;
                    return (
                      <Pressable testID="auto-book-d572f7b4"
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
              </View>
            ) : null}

            <View style={styles.section}>
              <View style={styles.sectionHead}>
                <Feather name="calendar" size={16} color={FOREST} />
                <Text style={styles.label}>{t("beauty_date")}</Text>
              </View>
            <View style={styles.calHeader}>
              <Pressable testID="auto-book-f8420f01"
                style={styles.calNav}
                onPress={() => {
                  setCalendarMonth((prev) => {
                    const d = new Date(prev.year, prev.month - 1, 1);
                    return { year: d.getFullYear(), month: d.getMonth() };
                  });
                }}
              >
                <Feather name="chevron-left" size={20} color={FOREST_DARK} />
              </Pressable>
              <Text style={styles.calMonth}>{monthLabel}</Text>
              <Pressable testID="auto-book-d6d20513"
                style={styles.calNav}
                onPress={() => {
                  setCalendarMonth((prev) => {
                    const d = new Date(prev.year, prev.month + 1, 1);
                    return { year: d.getFullYear(), month: d.getMonth() };
                  });
                }}
              >
                <Feather name="chevron-right" size={20} color={FOREST_DARK} />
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
                  <Pressable testID="auto-book-25aeb149"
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
            </View>

            <View style={styles.section}>
              <View style={styles.sectionHead}>
                <Feather name="clock" size={16} color={FOREST} />
                <Text style={styles.label}>{t("beauty_time")}</Text>
              </View>
            {slotsLoading ? (
              <ActivityIndicator color={FOREST} />
            ) : slots.length === 0 ? (
              <Text style={styles.muted}>{t("beauty_noSlots")}</Text>
            ) : (
              <View style={styles.wrap}>
                {slots.map((s) => {
                  const active = slot === s;
                  const label = formatBeautyTime(s, salonTz);
                  return (
                    <Pressable testID="auto-book-80943811"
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
            {salonTz ? (
              <Text style={styles.horizonNote}>
                {t("beauty_salonLocalTime") || "Heure locale du salon"}
                {` · ${salonTz}`}
              </Text>
            ) : null}
            </View>

            <View style={styles.section}>
              <View style={styles.sectionHead}>
                <Feather name="credit-card" size={16} color={FOREST} />
                <Text style={styles.label}>{t("beauty_paymentMode") || t("beauty_choosePayment") || "Choose payment"}</Text>
              </View>
            {(() => {
              type PayMode = "full" | "deposit" | "pay_at_location";
              const offered: PayMode[] = (selectedService.acceptedPaymentModes?.length
                ? selectedService.acceptedPaymentModes.filter((m): m is PayMode =>
                    m === "full" || m === "deposit" || m === "pay_at_location",
                  )
                : (["pay_at_location", "full", "deposit"] as PayMode[]));
              const allModes: Array<{ mode: PayMode; key: string }> = [
                { mode: "pay_at_location", key: "beauty_payAtLocation" },
                { mode: "full", key: "beauty_payFull" },
                { mode: "deposit", key: "beauty_payDeposit" },
              ];
              const modes = allModes.filter((m) => offered.includes(m.mode));
              return modes.map(({ mode, key }) => {
                const active = paymentMode === mode;
                let quote = null as ReturnType<typeof estimateBeautyPayment> | null;
                try {
                  quote = estimateBeautyPayment(selectedService.priceMinor, mode);
                } catch {
                  quote = null;
                }
                return (
                  <Pressable
                    testID="auto-book-1dbe7da6"
                    key={mode}
                    style={[styles.payOption, active && styles.payOptionActive]}
                    onPress={() => setPaymentMode(mode)}
                  >
                    <Feather
                      name={active ? "check-circle" : "circle"}
                      size={18}
                      color={active ? FOREST : T.muted}
                    />
                    <View style={{ flex: 1, gap: 2 }}>
                      <Text style={styles.chipText}>{t(key)}</Text>
                      {quote ? (
                        <>
                          <Text style={styles.payHint}>
                            {t("beauty_payToday") || "Pay today"}:{" "}
                            {formatBeautyMoney(quote.onlinePaymentMinor / 100, selectedService.currency)}
                          </Text>
                          <Text style={styles.payHint}>
                            {t("beauty_payAtLocationBalance") || "At location"}:{" "}
                            {formatBeautyMoney(quote.balanceAtLocationMinor / 100, selectedService.currency)}
                          </Text>
                        </>
                      ) : null}
                    </View>
                  </Pressable>
                );
              });
            })()}
            <Text style={styles.payHint}>
              {t("beauty_paymentPolicyNotice")
                || "Deposits default to 20% of the service price. Final amounts are confirmed by the server."}
            </Text>
            </View>

            <View style={styles.section}>
              <View style={styles.sectionHead}>
                <Feather name="phone" size={16} color={FOREST} />
                <Text style={styles.label}>{t("beauty_phone")}</Text>
              </View>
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
                <Text style={[styles.label, { marginTop: 12 }]}>{t("beauty_address")}</Text>
                <TextInput
                  style={styles.input}
                  value={address}
                  onChangeText={setAddress}
                  placeholder={t("beauty_address")}
                  placeholderTextColor={T.muted}
                />
              </>
            ) : null}

            <Text style={[styles.label, { marginTop: 12 }]}>{t("beauty_notes")}</Text>
            <TextInput
              style={[styles.input, { minHeight: 80, textAlignVertical: "top" }]}
              value={notes}
              onChangeText={setNotes}
              multiline
              placeholder={t("beauty_notesPlaceholder")}
              placeholderTextColor={T.muted}
            />
            </View>

            {slot && selectedService ? (
              <View style={styles.summaryCard} testID="beauty-book-summary">
                <Text style={styles.summaryTitle}>
                  {t("beauty_review") || t("beauty_summary") || "Summary"}
                </Text>
                <Text style={styles.summaryLine}>
                  {(selectedService.imageUrl
                    ? (() => {
                        const v = t("beauty_models");
                        if (v && v !== "beauty_models") return v;
                        const m = t("beauty_myModels");
                        return m && m !== "beauty_myModels" ? m : "Model";
                      })()
                    : t("beauty_services")) + ": "}
                  <Text style={styles.summaryStrong}>{selectedService.name}</Text>
                </Text>
                <Text style={styles.summaryLine}>
                  {(t("beauty_salon") || t("beauty_business") || "Salon") + ": "}
                  <Text style={styles.summaryStrong}>{biz?.name}</Text>
                </Text>
                <Text style={styles.summaryLine}>
                  {(t("beauty_price") || "Prix du service") + ": "}
                  <Text style={styles.summaryStrong}>
                    {formatBeautyMoney(selectedService.price, selectedService.currency)}
                  </Text>
                </Text>
                {(() => {
                  const travelMinor = serviceLocation === "at_customer"
                    ? (selectedService.travelFeeMinor || 0)
                    : 0;
                  const totalMinor = selectedService.priceMinor + travelMinor;
                  let quote: ReturnType<typeof estimateBeautyPayment> | null = null;
                  try {
                    quote = estimateBeautyPayment(selectedService.priceMinor, paymentMode);
                  } catch {
                    quote = null;
                  }
                  const depositMinor = paymentMode === "deposit"
                    ? (selectedService.depositMinor && selectedService.depositMinor > 0
                      ? selectedService.depositMinor
                      : (quote?.onlinePaymentMinor ?? 0))
                    : 0;
                  const remaining = paymentMode === "deposit"
                    ? Math.max(0, totalMinor - depositMinor)
                    : paymentMode === "pay_at_location"
                      ? totalMinor
                      : 0;
                  return (
                    <>
                      {travelMinor > 0 ? (
                        <Text style={styles.summaryLine}>
                          {(t("beauty_travelFee") || "Frais de déplacement") + ": "}
                          <Text style={styles.summaryStrong}>
                            {formatBeautyMoney(travelMinor / 100, selectedService.currency)}
                          </Text>
                        </Text>
                      ) : null}
                      {paymentMode === "deposit" ? (
                        <>
                          <Text style={styles.summaryLine}>
                            {(t("beauty_deposit") || "Acompte") + ": "}
                            <Text style={styles.summaryStrong}>
                              {formatBeautyMoney(depositMinor / 100, selectedService.currency)}
                            </Text>
                          </Text>
                          <Text style={styles.summaryLine}>
                            {(t("beauty_remainingBalance") || "Reste à payer") + ": "}
                            <Text style={styles.summaryStrong}>
                              {formatBeautyMoney(remaining / 100, selectedService.currency)}
                            </Text>
                          </Text>
                        </>
                      ) : null}
                      {paymentMode === "pay_at_location" ? (
                        <Text style={styles.summaryLine}>
                          {(t("beauty_payAtLocationBalance") || "À payer sur place") + ": "}
                          <Text style={styles.summaryStrong}>
                            {formatBeautyMoney(remaining / 100, selectedService.currency)}
                          </Text>
                        </Text>
                      ) : null}
                    </>
                  );
                })()}
                <Text style={styles.summaryLine}>
                  {(t("beauty_duration") || "Duration") + ": "}
                  <Text style={styles.summaryStrong}>{selectedService.durationMinutes} min</Text>
                </Text>
                {selectedPro ? (
                  <Text style={styles.summaryLine}>
                    {(t("beauty_professionals") || t("beauty_staff") || "Pro") + ": "}
                    <Text style={styles.summaryStrong}>{selectedPro.fullName}</Text>
                  </Text>
                ) : null}
                <Text style={styles.summaryLine}>
                  {(t("beauty_time") || "Time") + ": "}
                  <Text style={styles.summaryStrong}>{slotLabel}</Text>
                </Text>
                {paymentState !== "idle" ? (
                  <Text style={styles.summaryLine}>
                    {(t("beauty_paymentStatus") || "Paiement") + ": "}
                    <Text style={styles.summaryStrong}>{paymentState.replace(/_/g, " ")}</Text>
                  </Text>
                ) : null}
              </View>
            ) : null}

            {error ? <Text style={styles.err}>{error}</Text> : null}
            {msg ? <Text style={styles.ok}>{msg}</Text> : null}

            {selectedService && !isOwner ? (
              <Pressable
                testID="beauty-book-message-model"
                disabled={submitting}
                onPress={() => void messageSeller()}
                style={[styles.messageSellerBtn, submitting && { opacity: 0.7 }]}
              >
                <Feather name="message-circle" size={16} color={FOREST} />
                <Text style={styles.messageSellerText}>
                  {t("beauty_messageAboutModel") || t("beauty_message") || "Message about this model"}
                </Text>
              </Pressable>
            ) : null}

            {pendingPayApptId ? (
              <Pressable testID="auto-book-0ebb4d61"
                disabled={submitting}
                onPress={() => void retryPayment(pendingPayApptId)}
              >
                <LinearGradient
                  colors={[ORANGE, "#EA580C"]}
                  style={[styles.submit, submitting && styles.submitDisabled]}
                >
                  {submitting ? (
                    <ActivityIndicator color={T.white} />
                  ) : (
                    <>
                      <Feather name="refresh-cw" size={16} color={T.white} />
                      <Text style={styles.submitText}>{t("beauty_retryPayment") || "Retry payment"}</Text>
                    </>
                  )}
                </LinearGradient>
              </Pressable>
            ) : (
              <Pressable testID="auto-book-32b51f8e"
                disabled={!slot || submitting || slotsLoading || staffStatus === "loading" || staffStatus === "error"}
                onPress={() => void submit()}
              >
                <LinearGradient
                  colors={
                    !slot || submitting || slotsLoading || staffStatus === "loading"
                      ? ["#94A3B8", "#64748B"]
                      : [FOREST, FOREST_DARK]
                  }
                  style={styles.submit}
                >
                  {submitting ? (
                    <ActivityIndicator color={T.white} />
                  ) : (
                    <>
                      <Feather name="check-circle" size={16} color={T.white} />
                      <Text style={styles.submitText}>
                        {paymentMode === "pay_at_location"
                          ? t("beauty_confirmBooking")
                          : (t("beauty_confirmAndPay") || "Confirm & pay")}
                      </Text>
                    </>
                  )}
                </LinearGradient>
              </Pressable>
            )}
          </>
        )}
      </ScrollView>
    </BeautyShell>
  );
}

const styles = StyleSheet.create({
  messageSellerBtn: {
    minHeight: 44,
    borderRadius: 14,
    borderWidth: 1.5,
    borderColor: FOREST,
    backgroundColor: MINT,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 8,
    marginBottom: 10,
  },
  messageSellerText: {
    color: FOREST,
    fontWeight: "800",
    fontSize: 14,
  },
  hero: {
    marginBottom: 12,
    paddingHorizontal: 16,
    paddingVertical: 18,
    borderRadius: 16,
  },
  heroEyebrow: {
    fontSize: 11,
    fontWeight: "800",
    color: "rgba(255,255,255,0.75)",
    letterSpacing: 0.8,
    textTransform: "uppercase",
    marginBottom: 6,
  },
  heroTitle: { fontSize: 20, fontWeight: "800", color: "#FFFFFF" },
  heroSub: { fontSize: 13, color: MINT, marginTop: 6, fontWeight: "600" },
  heroMeta: { flexDirection: "row", flexWrap: "wrap", gap: 8, marginTop: 12 },
  heroPill: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    backgroundColor: MINT,
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 999,
    maxWidth: "100%",
  },
  heroPillWarn: { backgroundColor: "#FFFBEB", borderWidth: 1, borderColor: "#FED7AA" },
  heroPillText: { fontSize: 11, fontWeight: "800", color: FOREST_DARK, flexShrink: 1 },
  section: {
    backgroundColor: T.white,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: "#E2E8F0",
    padding: 14,
    marginBottom: 10,
    shadowColor: "#0F172A",
    shadowOpacity: 0.03,
    shadowRadius: 6,
    shadowOffset: { width: 0, height: 2 },
    elevation: 1,
  },
  sectionHead: { flexDirection: "row", alignItems: "center", gap: 8, marginBottom: 10 },
  label: { fontWeight: "800", color: FOREST_DARK, fontSize: 14, marginTop: 0, marginBottom: 0 },
  wrap: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  chip: {
    paddingHorizontal: 12,
    paddingVertical: 10,
    borderRadius: 12,
    backgroundColor: MINT,
    borderWidth: 1,
    borderColor: "#A7F3D0",
  },
  chipActive: { backgroundColor: FOREST, borderColor: FOREST },
  chipText: { color: FOREST_DARK, fontWeight: "700", fontSize: 12 },
  chipTextActive: { color: T.white },
  payOption: {
    flexDirection: "row",
    alignItems: "flex-start",
    gap: 10,
    padding: 12,
    borderRadius: 12,
    backgroundColor: T.white,
    borderWidth: 1,
    borderColor: "#E2E8F0",
    marginBottom: 8,
  },
  payOptionActive: {
    backgroundColor: MINT,
    borderColor: FOREST,
  },
  payHint: { fontSize: 11, color: T.muted, marginTop: 2, lineHeight: 15 },
  input: {
    backgroundColor: T.white,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: "#E2E8F0",
    paddingHorizontal: 14,
    paddingVertical: 12,
    fontSize: 14,
    color: T.ink,
  },
  submit: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 8,
    marginTop: 20,
    borderRadius: 16,
    paddingVertical: 16,
  },
  submitDisabled: { opacity: 0.65 },
  submitText: { color: T.white, fontWeight: "800", fontSize: 15 },
  muted: { color: T.muted, fontSize: 13 },
  summaryCard: {
    marginTop: 16,
    padding: 14,
    borderRadius: 16,
    backgroundColor: MINT,
    borderWidth: 1,
    borderColor: "#A7F3D0",
    gap: 4,
  },
  summaryTitle: { fontWeight: "800", color: FOREST_DARK, fontSize: 14, marginBottom: 4 },
  summaryLine: { fontSize: 13, color: T.ink },
  summaryStrong: { fontWeight: "800", color: FOREST_DARK },
  err: { color: "#b91c1c", marginTop: 10 },
  ok: { color: FOREST, marginTop: 10, fontWeight: "700" },
  calHeader: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    marginBottom: 8,
  },
  calNav: {
    width: 40,
    height: 40,
    borderRadius: 12,
    backgroundColor: MINT,
    alignItems: "center",
    justifyContent: "center",
    borderWidth: 1,
    borderColor: "#A7F3D0",
  },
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
  calDayActive: { backgroundColor: FOREST },
  calDayDisabled: { opacity: 0.25 },
  calDayText: { fontWeight: "700", color: T.ink, fontSize: 13 },
  calDayTextActive: { color: T.white },
  horizonNote: { color: T.muted, fontSize: 11, marginTop: 6 },
});
