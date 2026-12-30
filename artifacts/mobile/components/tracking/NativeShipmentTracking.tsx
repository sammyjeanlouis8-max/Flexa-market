import { useLanguage } from "@/context/LanguageContext";
import React, { useCallback, useEffect, useRef, useState } from "react";
import {
  ActivityIndicator,
  AppState,
  type AppStateStatus,
  Image,
  Pressable,
  RefreshControl,
  ScrollView,
  Share,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";
import { Feather } from "@expo/vector-icons";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { AppHeader } from "@/components/shell/AppHeader";
import {
  TRACKING_STEPS,
  formatTrackingDate,
  statusHint,
  statusLabel,
  trackingProgress,
  type TrackingLookup,
  type TrackingShipment,
  type TrackingStatus,
} from "@/lib/shipmentTrackingModel";
import { useShipmentTracking } from "@/lib/useShipmentTracking";
import { useScreenText } from "@/hooks/useScreenText";

type Props = {
  lookup: TrackingLookup;
  openOrders: () => void;
  openSupport: () => void;
  initialNumber?: string | null;
  title?: string;
};

function stepIcon(status: TrackingStatus, index: number, progress: number): keyof typeof Feather.glyphMap {
  if (index < progress) return "check";
  if (index === progress) {
    if (status === "delivered") return "check";
    if (status === "confirmed") return "package";
    return "truck";
  }
  return "circle";
}

export function NativeShipmentTracking({
  lookup,
  openOrders,
  openSupport,
  initialNumber,
  title,
}: Props) {
  const insets = useSafeAreaInsets();
  const { t } = useLanguage();
  const vm = useShipmentTracking(lookup, initialNumber);
  const shipment = vm.shipment;
  const [copied, setCopied] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const appState = useRef(AppState.currentState);
  const pollRef = useRef<ReturnType<typeof setInterval> | null>(null);

  const progress = shipment ? trackingProgress(shipment.status) : -1;

  const refresh = useCallback(async () => {
    if (!vm.number) return;
    setRefreshing(true);
    try {
      await vm.search(vm.number);
    } finally {
      setRefreshing(false);
    }
  }, [vm]);

  useEffect(() => {
    const onChange = (next: AppStateStatus) => {
      appState.current = next;
    };
    const sub = AppState.addEventListener("change", onChange);
    return () => sub.remove();
  }, []);

  useEffect(() => {
    if (pollRef.current) {
      clearInterval(pollRef.current);
      pollRef.current = null;
    }
    if (!shipment) return;
    if (shipment.status === "delivered" || shipment.status === "cancelled") return;

    pollRef.current = setInterval(() => {
      if (appState.current !== "active") return;
      void vm.search(shipment.trackingNumber);
    }, 45_000);

    return () => {
      if (pollRef.current) clearInterval(pollRef.current);
    };
  }, [shipment?.trackingNumber, shipment?.status]);

  return (
    <View style={s.root}>
      <AppHeader title={title ?? t("guest_track")} showBack />

      <ScrollView
        keyboardShouldPersistTaps="handled"
        refreshControl={
          <RefreshControl refreshing={refreshing} onRefresh={() => void refresh()} tintColor="#146C43" />
        }
        contentContainerStyle={{
          paddingBottom: Math.max(insets.bottom, 16),
        }}
      >
        <View style={s.hero}>
          <View style={{ flex: 1 }}>
            <Text style={s.heroTitle}>{t("guest_track")}</Text>
            <Text style={s.heroSub}>{t("guest_realTime")}</Text>
          </View>
          <Feather name="package" size={48} color="#FFFFFF" />
        </View>

        <View style={s.content}>
          <View style={s.card}>
            <Text style={s.label}>{t("guest_number")}</Text>
            <View style={s.inputWrap}>
              <Feather name="package" size={20} color="#146C43" />
              <TextInput
                value={vm.number}
                onChangeText={vm.setNumber}
                autoCapitalize="characters"
                autoCorrect={false}
                maxLength={67}
                returnKeyType="search"
                placeholder="FM-XXXXXXXXX"
                placeholderTextColor="#94A3B8"
                accessibilityLabel={t("guest_number")}
                testID="track-number-input"
                onSubmitEditing={() => {
                  setCopied(false);
                  void vm.search();
                }}
                style={s.input}
              />
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={t("guest_clear")}
                hitSlop={10}
                testID="track-clear"
                onPress={vm.clear}
              >
                <Feather name="x" size={21} color="#64748B" />
              </Pressable>
            </View>

            <Pressable
              accessibilityRole="button"
              disabled={vm.loading}
              testID="track-submit"
              onPress={() => {
                setCopied(false);
                void vm.search();
              }}
              style={[s.primary, vm.loading && { opacity: 0.6 }]}
            >
              {vm.loading ? (
                <ActivityIndicator color="#FFFFFF" />
              ) : (
                <Feather name="search" size={19} color="#FFFFFF" />
              )}
              <Text style={s.primaryText}>{vm.loading ? t("guest_tracking") : t("guest_track")}</Text>
            </Pressable>
          </View>

          {vm.error ? (
            <View style={s.card} accessibilityLiveRegion="polite">
              <View style={s.errorIcon}>
                <Feather name="alert-circle" size={32} color="#B91C1C" />
              </View>
              <Text style={s.errorTitle}>{t("guest_trackError")}</Text>
              <Text style={s.errorText}>{vm.error}</Text>
              <Pressable style={s.primary} testID="track-retry" onPress={() => void vm.search()}>
                <Text style={s.primaryText}>{t("guest_retry")}</Text>
              </Pressable>
              <Pressable style={s.secondary} testID="track-another" onPress={vm.clear}>
                <Text style={s.secondaryText}>{t("guest_another")}</Text>
              </Pressable>
            </View>
          ) : null}

          {shipment ? <ShipmentResultCard shipment={shipment} progress={progress} copied={copied} setCopied={setCopied} /> : null}

          <View style={s.footer}>
            <Pressable
              accessibilityRole="button"
              testID="track-my-orders"
              onPress={openOrders}
              style={[s.footerButton, s.outlineButton]}
            >
              <Feather name="package" size={18} color="#146C43" />
              <Text style={s.secondaryText}>{t("guest_orders")}</Text>
            </Pressable>
            <Pressable
              accessibilityRole="button"
              testID="track-support"
              onPress={openSupport}
              style={[s.footerButton, s.mintButton]}
            >
              <Feather name="headphones" size={18} color="#146C43" />
              <Text style={s.secondaryText}>{t("guest_contact")}</Text>
            </Pressable>
          </View>
        </View>
      </ScrollView>
    </View>
  );
}

function ShipmentResultCard({
  shipment,
  progress,
  copied,
  setCopied,
}: {
  shipment: TrackingShipment;
  progress: number;
  copied: boolean;
  setCopied: (v: boolean) => void;
}) {
  const tr = useScreenText();
  const { t } = useLanguage();
  return (
    <View style={s.card} testID="track-result">
      <View style={s.row}>
        {shipment.productImage ? (
          <Image source={{ uri: shipment.productImage }} style={s.productImage} resizeMode="contain" />
        ) : (
          <View style={s.productPlaceholder}>
            <Feather name="package" size={28} color="#146C43" />
          </View>
        )}
        <View style={{ flex: 1 }}>
          <Text style={s.label} selectable>
            {shipment.trackingNumber}
          </Text>
          {shipment.productName ? <Text style={s.muted}>{shipment.productName}</Text> : null}
          {shipment.pickupCity || shipment.deliveryCity ? (
            <Text style={s.muted}>
              {[shipment.pickupCity, shipment.deliveryCity].filter(Boolean).join(" → ")}
            </Text>
          ) : null}
        </View>
        <Pressable
          accessibilityLabel={t("guest_copy")}
          accessibilityRole="button"
          style={s.row}
          testID="track-copy"
          onPress={async () => {
            try {
              await Share.share({ message: shipment.trackingNumber });
              setCopied(true);
            } catch {
              setCopied(false);
            }
          }}
        >
          <Feather name="copy" size={17} color="#146C43" />
          <Text style={s.secondaryText}>{copied ? t("guest_copied") : t("guest_copyButton")}</Text>
        </Pressable>
      </View>

      <View style={s.statusCard}>
        <View style={s.row}>
          <View style={s.statusIcon}>
            <Feather name="truck" size={25} color="#FFFFFF" />
          </View>
          <View style={{ flex: 1 }}>
            <Text style={s.statusTitle}>{statusLabel(shipment.status)}</Text>
            <Text style={s.muted}>{statusHint(shipment.status)}</Text>
            {shipment.updatedAt ? (
              <Text style={s.muted}>{t("guest_updated")} {formatTrackingDate(shipment.updatedAt)}</Text>
            ) : null}
          </View>
        </View>

        <View style={s.eta}>
          <Feather name="calendar" size={20} color="#146C43" />
          <View style={{ flex: 1 }}>
            <Text style={s.muted}>{t("guest_estimate")}</Text>
            <Text style={s.secondaryText}>
              {formatTrackingDate(shipment.estimatedDelivery) ??
                (shipment.estimatedMinutes != null
                  ? tr("About {0} min", shipment.estimatedMinutes)
                  : tr("Not available yet"))}
            </Text>
          </View>
        </View>
      </View>

      <View style={s.progressRow}>
        {TRACKING_STEPS.map((step, index) => (
          <View key={step.key} style={s.step}>
            {index < 4 ? (
              <View
                style={[
                  s.stepLine,
                  { backgroundColor: progress > index ? "#07883D" : "#D1D5DB" },
                ]}
              />
            ) : null}
            <View style={[s.stepCircle, index <= progress && s.stepActive]}>
              {index <= progress ? (
                <Feather
                  name={stepIcon(shipment.status, index, progress)}
                  size={15}
                  color="#FFFFFF"
                />
              ) : null}
            </View>
            <Text
              style={[
                s.stepLabel,
                index === progress && { color: "#146C43", fontWeight: "700" },
              ]}
            >
              {step.label}
            </Text>
          </View>
        ))}
      </View>

      <View style={s.divider} />
      <Text style={s.label}>{t("guest_history")}</Text>
      {shipment.events.length === 0 ? (
        <Text style={s.muted}>{t("guest_none")}</Text>
      ) : (
        shipment.events.map((event, index) => (
          <View key={event.id} style={s.eventRow}>
            <View style={s.eventRail}>
              {index < shipment.events.length - 1 ? <View style={s.eventLine} /> : null}
              <View style={s.eventDot}>
                <Feather name="check" size={13} color="#FFFFFF" />
              </View>
            </View>
            <View style={{ flex: 1, paddingBottom: 18 }}>
              <Text style={s.eventTitle}>{event.title}</Text>
              <Text style={s.muted}>{formatTrackingDate(event.timestamp)}</Text>
              {event.description ? <Text style={s.eventDescription}>{event.description}</Text> : null}
            </View>
          </View>
        ))
      )}
    </View>
  );
}

const s = StyleSheet.create({
  root: { flex: 1, backgroundColor: "#F5F7F9" },
  hero: {
    backgroundColor: "#146C43",
    paddingHorizontal: 20,
    paddingTop: 14,
    paddingBottom: 24,
    flexDirection: "row",
    alignItems: "center",
    gap: 16,
  },
  heroTitle: { fontSize: 25, fontWeight: "800", color: "#FFFFFF" },
  heroSub: { color: "#E0F2E9", fontSize: 13, lineHeight: 19, marginTop: 5 },
  content: {
    padding: 12,
    gap: 12,
    width: "100%",
    maxWidth: 760,
    alignSelf: "center",
  },
  card: {
    backgroundColor: "#FFFFFF",
    borderRadius: 16,
    borderWidth: 1,
    borderColor: "#E2E8F0",
    padding: 14,
    gap: 12,
    shadowColor: "#0F172A",
    shadowOpacity: 0.05,
    shadowRadius: 8,
    shadowOffset: { width: 0, height: 3 },
    elevation: 2,
  },
  label: { color: "#111827", fontSize: 15, fontWeight: "700" },
  inputWrap: {
    flexDirection: "row",
    alignItems: "center",
    minHeight: 48,
    borderWidth: 1,
    borderColor: "#DDE3EA",
    borderRadius: 11,
    backgroundColor: "#F8FAFC",
    paddingHorizontal: 12,
    gap: 10,
  },
  input: {
    flex: 1,
    fontSize: 16,
    fontWeight: "600",
    color: "#111827",
    paddingVertical: 12,
  },
  primary: {
    minHeight: 46,
    backgroundColor: "#146C43",
    borderRadius: 11,
    alignItems: "center",
    justifyContent: "center",
    flexDirection: "row",
    gap: 8,
    padding: 10,
  },
  primaryText: { fontSize: 14, color: "#FFFFFF", fontWeight: "700" },
  secondary: { minHeight: 44, justifyContent: "center", alignItems: "center" },
  secondaryText: { color: "#146C43", fontSize: 13, fontWeight: "700" },
  row: { flexDirection: "row", alignItems: "center", gap: 10 },
  productImage: { width: 54, height: 54, backgroundColor: "#F1F5F9", borderRadius: 10 },
  productPlaceholder: {
    width: 54,
    height: 54,
    borderRadius: 10,
    backgroundColor: "#E8F7EE",
    alignItems: "center",
    justifyContent: "center",
  },
  muted: { color: "#64748B", fontSize: 12, lineHeight: 18 },
  statusCard: { backgroundColor: "#E8F7EE", borderRadius: 12, padding: 12, gap: 12 },
  statusIcon: {
    backgroundColor: "#07883D",
    width: 46,
    height: 46,
    borderRadius: 23,
    alignItems: "center",
    justifyContent: "center",
  },
  statusTitle: {
    color: "#146C43",
    fontSize: 19,
    fontWeight: "800",
    textTransform: "capitalize",
  },
  eta: {
    flexDirection: "row",
    alignItems: "center",
    borderWidth: 1,
    borderColor: "#B5DFC4",
    borderRadius: 10,
    padding: 10,
    gap: 10,
  },
  progressRow: { flexDirection: "row", paddingVertical: 8 },
  step: { flex: 1, alignItems: "center", position: "relative", gap: 6 },
  stepCircle: {
    width: 28,
    height: 28,
    borderRadius: 14,
    borderWidth: 2,
    borderColor: "#CBD5E1",
    backgroundColor: "#FFFFFF",
    alignItems: "center",
    justifyContent: "center",
    zIndex: 2,
  },
  stepActive: { backgroundColor: "#07883D", borderColor: "#07883D" },
  stepLine: {
    position: "absolute",
    left: "50%",
    top: 12,
    width: "100%",
    height: 3,
  },
  stepLabel: {
    fontSize: 10,
    color: "#475569",
    textAlign: "center",
    paddingHorizontal: 2,
  },
  divider: { height: 1, backgroundColor: "#E2E8F0" },
  eventRow: { flexDirection: "row", gap: 12 },
  eventRail: { width: 24, alignItems: "center" },
  eventLine: {
    position: "absolute",
    width: 2,
    top: 10,
    bottom: -12,
    backgroundColor: "#BBE5C9",
  },
  eventDot: {
    width: 22,
    height: 22,
    borderRadius: 11,
    backgroundColor: "#07883D",
    justifyContent: "center",
    alignItems: "center",
  },
  eventTitle: { color: "#111827", fontSize: 14, fontWeight: "700" },
  eventDescription: { fontSize: 13, lineHeight: 18, color: "#475569", marginTop: 3 },
  footer: { flexDirection: "row", gap: 10 },
  footerButton: {
    flex: 1,
    minHeight: 46,
    padding: 8,
    borderRadius: 11,
    alignItems: "center",
    justifyContent: "center",
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 6,
  },
  outlineButton: { backgroundColor: "#FFFFFF", borderWidth: 1, borderColor: "#146C43" },
  mintButton: { backgroundColor: "#E8F7EE" },
  errorIcon: { alignSelf: "center", padding: 12 },
  errorTitle: { fontSize: 17, fontWeight: "700", color: "#111827", textAlign: "center" },
  errorText: { fontSize: 13, lineHeight: 19, color: "#64748B", textAlign: "center" },
});
