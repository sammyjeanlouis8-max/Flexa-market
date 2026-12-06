import React, { useCallback, useRef, useState } from "react";
import {
  ActivityIndicator,
  Alert,
  Linking,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Switch,
  Text,
  useWindowDimensions,
  View,
} from "react-native";
import { Image } from "expo-image";
import { Feather } from "@expo/vector-icons";
import { Redirect, useFocusEffect, useRouter } from "expo-router";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { AppHeader } from "@/components/shell/AppHeader";
import { useMarketplace } from "@/context/MarketplaceContext";
import { useAuth } from "@/context/AuthContext";
import { useLanguage } from "@/context/LanguageContext";
import colors from "@/constants/colors";
import { deliveryCopy } from "@/lib/deliveryCopy";
import { formatHtg } from "@/lib/haitiCommunes";
import { apiRequest } from "@/lib/request";

type Job = {
  id: number;
  pickupAddress?: string;
  pickupCity?: string;
  deliveryAddress?: string;
  deliveryCity?: string;
  status?: string;
  earningsHtg?: number | null;
  createdAt?: string;
  preview?: { uri: string; minutes: number | null; km: number | null } | null;
};

type Feed = { deliveries: Job[]; activeId?: number };

type DriverStats = {
  driver: {
    isOnline: boolean;
    country: string;
    department?: string | null;
    commune?: string | null;
    workZones?: string[] | string | null;
  };
};

const ACTIVE = new Set([
  "driver_assigned",
  "arrived_pickup",
  "picked_up",
  "on_the_way",
  "arrived",
]);

const GREEN = colors.flexaGreen;
const GREEN_DEEP = colors.flexaGreenDeep;
const MIN_TOUCH = Platform.OS === "android" ? 48 : 44;

const stop = (line?: string, city?: string) =>
  [line, city].filter(Boolean).join(", ") || "—";

function parseZones(raw: string[] | string | null | undefined): string[] {
  if (Array.isArray(raw)) return raw.map(String).filter(Boolean);
  if (typeof raw === "string" && raw.trim()) {
    try {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed)) return parsed.map(String).filter(Boolean);
    } catch {
      return raw.split(",").map((s) => s.trim()).filter(Boolean);
    }
  }
  return [];
}

function isStaffAdmin(user: { isAdmin?: boolean; isSuperAdmin?: boolean; role?: string } | null | undefined) {
  if (!user) return false;
  if (user.isAdmin || user.isSuperAdmin) return true;
  const role = String(user.role ?? "")
    .trim()
    .toLowerCase()
    .replace(/[\s_-]+/g, "");
  return role === "admin" || role === "superadmin";
}

export default function Deliveries() {
  const { country } = useMarketplace();
  const { token, user, isLoading } = useAuth();
  const staff = isStaffAdmin(user);
  if (isLoading) {
    return (
      <View style={s.boot}>
        <ActivityIndicator color={GREEN} />
      </View>
    );
  }
  // Haiti market only. Staff admins may open Livrezon without a Haiti profile country.
  if (country !== "Haiti" && !staff) {
    return <Redirect href="/" />;
  }
  if (!staff && user?.country && user.country !== "Haiti") {
    return <Redirect href="/" />;
  }
  if (!token) return <Redirect href="/auth/login" />;
  return <Offers key={user?.id} token={token} staff={staff} />;
}

function Offers({ token, staff }: { token: string; staff: boolean }) {
  const router = useRouter();
  const { lang } = useLanguage();
  const t = deliveryCopy(lang);
  const { bottom } = useSafeAreaInsets();
  const { height } = useWindowDimensions();
  const [tab, setTab] = useState(0);
  const [jobs, setJobs] = useState<Job[]>([]);
  const [online, setOnline] = useState(false);
  const [allowed, setAllowed] = useState<boolean | null>(null);
  const [driverActive, setDriverActive] = useState(false);
  const [busy, setBusy] = useState(true);
  const [error, setError] = useState(false);
  const [revision, refresh] = useState(0);
  const [department, setDepartment] = useState<string | null>(null);
  const [commune, setCommune] = useState<string | null>(null);
  const [zones, setZones] = useState<string[]>([]);
  const [zoneOpen, setZoneOpen] = useState(false);
  const skip = useRef<number[]>([]);
  const writing = useRef(false);
  const reload = () => refresh((n) => n + 1);

  // ~60% of useful viewport for the satellite map on large phones
  // (full height minus header/tabs ≈ useful area).
  const mapHeight = Math.max(280, Math.round(height * 0.48));

  useFocusEffect(
    useCallback(() => {
      const controller = new AbortController();
      const { signal } = controller;
      const timer = setTimeout(() => controller.abort(), 18000);
      let live = true;
      setBusy(true);
      setError(false);
      setJobs([]);
      void (async () => {
        const app = await apiRequest<{ driver?: { status: string } }>(
          "/delivery/application",
          { token, signal },
        ).catch(() => ({ driver: undefined }));
        if (!live) return;
        const activeDriver = app.driver?.status === "active";
        setDriverActive(activeDriver);
        const ok = activeDriver || staff;
        setAllowed(ok);
        if (!ok) return;

        const stats = await apiRequest<DriverStats & { isAdminView?: boolean }>(
          "/delivery/driver/stats",
          { token, signal },
        );
        if (!live) return;
        if (!staff && stats.driver.country !== "Haiti") {
          setAllowed(false);
          return;
        }
        setOnline(!!stats.driver.isOnline);
        setDepartment(stats.driver.department ?? null);
        const work = parseZones(stats.driver.workZones);
        setZones(work);
        setCommune(stats.driver.commune ?? work[0] ?? null);

        let feed: Feed;
        if (tab === 0) {
          try {
            feed = await apiRequest<Feed>(
              "/delivery/available?preview=satellite&skip=" +
                skip.current.join(","),
              { token, signal },
            );
          } catch {
            // Staff preview before API deploy: browse already allows admins.
            if (!staff) throw new Error("available failed");
            const browse = await apiRequest<Feed>(
              "/delivery/browse?country=Haiti",
              { token, signal },
            );
            const waiting = (browse.deliveries || []).filter(
              (j) => (j.status ?? "waiting") === "waiting" && !skip.current.includes(j.id),
            );
            feed = { deliveries: waiting.slice(0, 1) };
          }
        } else {
          const path = tab === 1 ? "/delivery/my" : "/driver/delivery-history";
          feed = await apiRequest<Feed>(path, { token, signal }).catch(() =>
            staff ? { deliveries: [] } : Promise.reject(new Error("feed")),
          );
        }
        if (!live) return;
        if (tab === 0 && feed.activeId) {
          setTab(1);
          return;
        }
        setJobs(
          tab === 0
            ? feed.deliveries.slice(0, 1)
            : feed.deliveries.filter(
                (j) => ACTIVE.has(j.status ?? "") === (tab === 1),
              ),
        );
      })()
        .catch(() => {
          if (live) setError(true);
        })
        .finally(() => {
          clearTimeout(timer);
          if (live) setBusy(false);
        });
      return () => {
        live = false;
        clearTimeout(timer);
        controller.abort();
      };
    }, [token, tab, revision, staff]),
  );

  async function write(id?: number) {
    if (writing.current || busy) return;
    if (id && staff && !driverActive) {
      Alert.alert(t.title, t.adminAcceptBlocked);
      return;
    }
    if (!id && staff && !driverActive) return;
    writing.current = true;
    setBusy(true);
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 15000);
    try {
      await apiRequest(
        id ? "/delivery/" + id + "/accept" : "/delivery/driver/location",
        {
          token,
          signal: controller.signal,
          method: id ? "POST" : "PATCH",
          body: id ? {} : { isOnline: !online },
        },
      );
      if (id) {
        setJobs([]);
        setTab(1);
        router.push(("/delivery/job/" + id) as never);
      }
    } catch {
      Alert.alert(t.title, t.error);
    } finally {
      clearTimeout(timer);
      writing.current = false;
      reload();
    }
  }

  async function decline(id: number) {
    if (writing.current || busy) return;
    writing.current = true;
    setBusy(true);
    skip.current = [...skip.current, id].slice(-50);
    setJobs([]);
    try {
      await apiRequest("/delivery/" + id + "/decline", {
        token,
        method: "POST",
        body: {},
      }).catch(() => null);
    } finally {
      writing.current = false;
      reload();
    }
  }

  async function pickZone(next: string) {
    if (writing.current || busy || !zones.includes(next)) return;
    writing.current = true;
    setBusy(true);
    setZoneOpen(false);
    try {
      await apiRequest("/delivery/driver/location", {
        token,
        method: "PATCH",
        body: {
          commune: next,
          ...(department ? { department } : {}),
          workZones: zones,
        },
      });
      setCommune(next);
      skip.current = [];
    } catch {
      Alert.alert(t.title, t.error);
    } finally {
      writing.current = false;
      reload();
    }
  }

  const job = jobs[0];
  const preview = tab === 0 ? job?.preview : null;
  const zoneLabel = [commune, department].filter(Boolean).join(" · ") || t.zoneEmpty;

  const openRouteMaps = () => {
    if (!job?.pickupAddress || !job?.deliveryAddress) return;
    const point = (a?: string, c?: string) =>
      encodeURIComponent(stop(a, c) + ", Haiti");
    void Linking.openURL(
      "https://www.google.com/maps/dir/?api=1&travelmode=driving&origin=" +
        point(job.pickupAddress, job.pickupCity) +
        "&destination=" +
        point(job.deliveryAddress, job.deliveryCity),
    ).catch(() => Alert.alert(t.missing));
  };

  return (
    <View style={[s.root, { paddingBottom: bottom }]} testID="livrezon-available-pro">
      <AppHeader
        showBack
        title={t.title}
        showCart={false}
        showBell={false}
        showProfile={false}
        showMenu={false}
      />
      <ScrollView
        contentContainerStyle={{ flexGrow: 1, paddingBottom: 12 }}
        keyboardShouldPersistTaps="handled"
        showsVerticalScrollIndicator={false}
      >
        {allowed ? (
          <>
            <View style={s.toolbar}>
              <Pressable
                accessibilityLabel={t.refresh}
                disabled={busy}
                onPress={reload}
                style={s.toolbarBtn}
              >
                <Feather name="refresh-cw" size={16} color={GREEN} />
                <Text style={s.toolbarBtnText}>{t.refresh}</Text>
              </Pressable>
              {driverActive ? (
                <View style={s.statusPill}>
                  <View style={[s.statusDot, online ? s.statusDotOn : s.statusDotOff]} />
                  <Text style={s.statusText}>{online ? t.online : t.offline}</Text>
                  <Switch
                    accessibilityLabel={t.online}
                    disabled={busy}
                    value={online}
                    onValueChange={() => void write()}
                    trackColor={{ true: GREEN, false: "#CBD5E1" }}
                    thumbColor="#fff"
                  />
                </View>
              ) : staff ? (
                <View style={s.adminBanner}>
                  <Feather name="shield" size={14} color={GREEN_DEEP} />
                  <Text style={s.adminBannerText}>{t.adminPreview}</Text>
                </View>
              ) : null}
            </View>
            {driverActive ? (
              <Pressable
                style={s.zoneRow}
                disabled={busy || zones.length === 0}
                onPress={() => setZoneOpen(true)}
                accessibilityLabel={t.zone}
              >
                <View style={s.zoneIcon}>
                  <Feather name="map-pin" size={16} color={GREEN} />
                </View>
                <View style={{ flex: 1, minWidth: 0 }}>
                  <Text style={s.zoneTitle}>{t.zone}</Text>
                  <Text style={s.zoneValue} numberOfLines={1}>
                    {zoneLabel}
                  </Text>
                </View>
                {zones.length > 0 ? (
                  <Feather name="chevron-down" size={18} color={GREEN} />
                ) : null}
              </Pressable>
            ) : null}
          </>
        ) : null}

        {busy ? (
          <View style={s.center}>
            <ActivityIndicator color={GREEN} size="large" />
          </View>
        ) : error ? (
          <Pressable onPress={reload} style={s.center}>
            <View style={s.emptyIcon}>
              <Feather name="wifi-off" size={28} color={GREEN} />
            </View>
            <Text style={s.emptyTitle}>{t.error}</Text>
            <Text style={s.label}>{t.refresh}</Text>
          </Pressable>
        ) : !allowed ? (
          <Pressable style={s.center} onPress={() => router.push("/driver-apply")}>
            <View style={s.emptyIcon}>
              <Feather name="user-check" size={28} color={GREEN} />
            </View>
            <Text style={s.label}>{t.apply}</Text>
          </Pressable>
        ) : !job ? (
          <View style={s.center}>
            <View style={s.emptyIcon}>
              <Feather name={online || tab ? "package" : "moon"} size={28} color={GREEN} />
            </View>
            <Text style={s.emptyTitle}>
              {!online && !tab ? t.offline : tab === 0 ? t.waiting : t.empty}
            </Text>
            <Text style={s.body}>{!online && !tab ? t.empty : t.refresh}</Text>
          </View>
        ) : tab !== 0 ? (
          <View style={s.listPad}>
            {jobs.map((j) => (
              <Pressable
                key={j.id}
                style={s.item}
                onPress={() => router.push(("/delivery/job/" + j.id) as never)}
              >
                <View style={{ flex: 1, minWidth: 0, gap: 4 }}>
                  <Text style={s.itemTitle}>
                    #{j.id} · {j.pickupCity} → {j.deliveryCity}
                  </Text>
                  <Text style={s.meta}>
                    {j.createdAt ? new Date(j.createdAt).toLocaleDateString() : ""}
                  </Text>
                </View>
                <Feather name="chevron-right" size={18} color="#94A3B8" />
              </Pressable>
            ))}
          </View>
        ) : (
          <>
            <View style={[s.mapShell, { height: mapHeight }]}>
              {preview?.uri ? (
                <Image
                  accessibilityLabel={t.map}
                  source={{ uri: preview.uri }}
                  contentFit="cover"
                  cachePolicy="memory-disk"
                  transition={200}
                  style={StyleSheet.absoluteFillObject}
                />
              ) : (
                <View style={s.mapFallback}>
                  <View style={s.mapFallbackBadge}>
                    <Feather name="map" size={26} color={GREEN} />
                  </View>
                  <Text style={s.mapFallbackTitle}>{t.missing}</Text>
                  <Text style={s.mapFallbackHint}>{t.mapHint}</Text>
                  {!!job.pickupAddress && !!job.deliveryAddress ? (
                    <Pressable style={s.mapFallbackCta} onPress={openRouteMaps}>
                      <Feather name="navigation" size={14} color="#fff" />
                      <Text style={s.mapFallbackCtaText}>{t.map}</Text>
                    </Pressable>
                  ) : null}
                </View>
              )}
              {preview ? <Text style={s.attribution}>{t.attribution}</Text> : null}
            </View>

            <View style={s.card}>
              <View style={s.cardTop}>
                <View style={s.offerBadge}>
                  <Text style={s.offerEyebrow}>{t.offer}</Text>
                </View>
                {preview && (preview.minutes != null || preview.km != null) ? (
                  <Text style={s.etaChip}>
                    {t.eta}
                    {preview.minutes != null ? ` · ${preview.minutes} min` : ""}
                    {preview.km != null ? ` · ${preview.km} km` : ""}
                  </Text>
                ) : null}
              </View>

              <View style={s.between}>
                <View style={s.parcelRow}>
                  <View style={s.parcelIcon}>
                    <Feather name="package" size={18} color={GREEN} />
                  </View>
                  <Text style={s.title}>{t.parcel}</Text>
                </View>
                <Text style={s.price}>
                  {job.earningsHtg == null ? "—" : formatHtg(job.earningsHtg)}
                </Text>
              </View>

              <View style={s.route}>
                <View style={s.routeRail}>
                  <View style={s.dotPickup} />
                  <View style={s.routeLine} />
                  <View style={s.dotDrop} />
                </View>
                <View style={s.routeCopy}>
                  <View style={s.routeStop}>
                    <Text style={s.routeLabel}>{t.pickup}</Text>
                    <Text style={s.address} numberOfLines={2}>
                      {stop(job.pickupAddress, job.pickupCity)}
                    </Text>
                  </View>
                  <View style={s.routeStop}>
                    <Text style={s.routeLabel}>{t.dropoff}</Text>
                    <Text style={s.address} numberOfLines={3}>
                      {stop(job.deliveryAddress, job.deliveryCity)}
                    </Text>
                  </View>
                </View>
              </View>

              {!!job.pickupAddress && !!job.deliveryAddress ? (
                <Pressable style={s.mapsLink} onPress={openRouteMaps}>
                  <Feather name="external-link" size={14} color={GREEN} />
                  <Text style={s.label}>{t.map}</Text>
                </Pressable>
              ) : null}

              <View style={s.actions}>
                <Pressable
                  style={[s.button, s.decline]}
                  onPress={() => void decline(job.id)}
                  accessibilityLabel={t.decline}
                >
                  <Feather name="x" size={18} color="#B91C1C" />
                  <Text style={s.declineText}>{t.decline}</Text>
                </Pressable>
                <Pressable
                  testID={"driver-accept-" + job.id}
                  style={[s.button, s.accept]}
                  onPress={() => void write(job.id)}
                  accessibilityLabel={t.accept}
                >
                  <Feather name="check" size={18} color="#fff" />
                  <Text style={s.acceptText}>{t.accept}</Text>
                </Pressable>
              </View>
            </View>
          </>
        )}
      </ScrollView>

      {allowed ? (
        <View style={s.tabs}>
          {t.tabs.map((name, i) => {
            const on = tab === i;
            return (
              <Pressable
                key={name}
                disabled={busy}
                accessibilityRole="tab"
                accessibilityState={{ selected: on }}
                style={[s.tab, on && s.tabOn]}
                onPress={() => {
                  setJobs([]);
                  setTab(i);
                  reload();
                }}
              >
                <Feather
                  name={i === 0 ? "package" : i === 1 ? "truck" : "clock"}
                  size={18}
                  color={on ? GREEN : "#64748B"}
                />
                <Text style={[s.tabText, on && s.tabTextOn]} numberOfLines={1}>
                  {name}
                </Text>
              </Pressable>
            );
          })}
        </View>
      ) : null}

      <Modal
        visible={zoneOpen}
        transparent
        animationType="slide"
        onRequestClose={() => setZoneOpen(false)}
      >
        <Pressable style={s.modalBackdrop} onPress={() => setZoneOpen(false)} />
        <View style={[s.modalSheet, { paddingBottom: Math.max(bottom, 16) }]}>
          <Text style={s.modalTitle}>{t.zonePick}</Text>
          <ScrollView style={{ maxHeight: height * 0.45 }}>
            {zones.map((z) => (
              <Pressable
                key={z}
                style={[s.zoneOption, commune === z && s.zoneOptionOn]}
                onPress={() => void pickZone(z)}
              >
                <Text
                  style={[
                    s.zoneOptionText,
                    commune === z && { color: GREEN, fontWeight: "700" },
                  ]}
                >
                  {z}
                </Text>
                {commune === z ? (
                  <Feather name="check" size={18} color={GREEN} />
                ) : null}
              </Pressable>
            ))}
          </ScrollView>
        </View>
      </Modal>
    </View>
  );
}

const s = StyleSheet.create({
  root: { flex: 1, backgroundColor: "#F1F5F9" },
  boot: { flex: 1, alignItems: "center", justifyContent: "center", backgroundColor: "#F1F5F9" },
  toolbar: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    gap: 10,
    paddingHorizontal: 14,
    paddingVertical: 10,
    backgroundColor: "#fff",
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderColor: "#E2E8F0",
  },
  toolbarBtn: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    minHeight: MIN_TOUCH,
    paddingHorizontal: 10,
    borderRadius: 12,
    backgroundColor: colors.flexaEmeraldLight,
  },
  toolbarBtnText: { fontSize: 13, fontWeight: "700", color: GREEN },
  statusPill: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    paddingLeft: 10,
    paddingRight: 4,
    minHeight: MIN_TOUCH,
    borderRadius: 999,
    backgroundColor: "#F8FAFC",
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: "#E2E8F0",
  },
  statusDot: { width: 8, height: 8, borderRadius: 4 },
  statusDotOn: { backgroundColor: GREEN },
  statusDotOff: { backgroundColor: "#94A3B8" },
  statusText: { fontSize: 13, fontWeight: "600", color: "#0F172A" },
  adminBanner: {
    flex: 1,
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    minWidth: 0,
    paddingHorizontal: 10,
    paddingVertical: 8,
    borderRadius: 12,
    backgroundColor: colors.flexaEmeraldLight,
  },
  adminBannerText: {
    flex: 1,
    flexShrink: 1,
    fontSize: 12,
    fontWeight: "600",
    color: GREEN_DEEP,
    lineHeight: 16,
  },
  zoneRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    paddingHorizontal: 14,
    paddingVertical: 12,
    minHeight: MIN_TOUCH,
    backgroundColor: "#fff",
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderColor: "#E2E8F0",
  },
  zoneIcon: {
    width: 34,
    height: 34,
    borderRadius: 10,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: colors.flexaEmeraldLight,
  },
  zoneTitle: {
    fontSize: 11,
    fontWeight: "700",
    color: GREEN,
    textTransform: "uppercase",
    letterSpacing: 0.5,
  },
  zoneValue: { fontSize: 14, fontWeight: "600", color: "#0F172A", marginTop: 2 },
  between: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    gap: 10,
  },
  listPad: { padding: 12, gap: 10 },
  item: {
    padding: 14,
    gap: 8,
    backgroundColor: "#fff",
    borderRadius: 14,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: "#E2E8F0",
    flexDirection: "row",
    alignItems: "center",
  },
  itemTitle: { fontSize: 14, fontWeight: "700", color: "#0F172A" },
  center: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    padding: 36,
    gap: 10,
  },
  emptyIcon: {
    width: 64,
    height: 64,
    borderRadius: 20,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: colors.flexaEmeraldLight,
    marginBottom: 4,
  },
  emptyTitle: {
    fontSize: 16,
    fontWeight: "700",
    color: "#0F172A",
    textAlign: "center",
  },
  label: { fontSize: 13, fontWeight: "700", color: GREEN },
  meta: { fontSize: 13, color: "#64748B" },
  body: { fontSize: 14, color: "#64748B", textAlign: "center", lineHeight: 20 },
  title: { fontSize: 17, fontWeight: "800", color: "#0F172A" },
  price: { fontSize: 22, fontWeight: "900", color: GREEN_DEEP, letterSpacing: -0.3 },
  address: { fontSize: 14, color: "#1E293B", lineHeight: 20, fontWeight: "500" },
  parcelRow: { flexDirection: "row", alignItems: "center", gap: 10 },
  parcelIcon: {
    width: 36,
    height: 36,
    borderRadius: 10,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: colors.flexaEmeraldLight,
  },
  cardTop: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 8,
    flexWrap: "wrap",
  },
  offerBadge: {
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 999,
    backgroundColor: colors.flexaEmeraldLight,
  },
  offerEyebrow: {
    fontSize: 11,
    fontWeight: "800",
    color: GREEN,
    textTransform: "uppercase",
    letterSpacing: 0.6,
  },
  etaChip: {
    fontSize: 12,
    fontWeight: "700",
    color: "#475569",
  },
  mapShell: {
    width: "100%",
    backgroundColor: "#0F172A",
    overflow: "hidden",
  },
  mapFallback: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    gap: 10,
    paddingHorizontal: 28,
    backgroundColor: "#ECFDF5",
  },
  mapFallbackBadge: {
    width: 56,
    height: 56,
    borderRadius: 18,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: "#fff",
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: "#A7F3D0",
  },
  mapFallbackTitle: {
    fontSize: 16,
    fontWeight: "800",
    color: "#064E3B",
    textAlign: "center",
  },
  mapFallbackHint: {
    fontSize: 13,
    color: "#047857",
    textAlign: "center",
    lineHeight: 18,
  },
  mapFallbackCta: {
    marginTop: 6,
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    minHeight: 40,
    paddingHorizontal: 14,
    borderRadius: 12,
    backgroundColor: GREEN,
  },
  mapFallbackCtaText: { color: "#fff", fontWeight: "700", fontSize: 13 },
  attribution: {
    position: "absolute",
    right: 10,
    bottom: 10,
    fontSize: 10,
    color: "rgba(255,255,255,0.95)",
    backgroundColor: "rgba(15,23,42,0.55)",
    paddingHorizontal: 7,
    paddingVertical: 3,
    borderRadius: 6,
    overflow: "hidden",
  },
  card: {
    marginHorizontal: 14,
    marginTop: -28,
    marginBottom: 18,
    padding: 18,
    gap: 14,
    backgroundColor: "#fff",
    borderRadius: 20,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: "#E2E8F0",
    shadowColor: "#0F172A",
    shadowOpacity: 0.12,
    shadowRadius: 18,
    shadowOffset: { width: 0, height: 8 },
    elevation: 6,
  },
  route: { flexDirection: "row", gap: 12 },
  routeRail: { width: 16, alignItems: "center", paddingTop: 6 },
  dotPickup: {
    width: 12,
    height: 12,
    borderRadius: 6,
    backgroundColor: GREEN,
    borderWidth: 2,
    borderColor: "#A7F3D0",
  },
  routeLine: {
    width: 2,
    flex: 1,
    minHeight: 28,
    backgroundColor: "#CBD5E1",
    marginVertical: 4,
  },
  dotDrop: {
    width: 12,
    height: 12,
    borderRadius: 6,
    backgroundColor: "#DC2626",
    borderWidth: 2,
    borderColor: "#FECACA",
  },
  routeCopy: { flex: 1, gap: 14, minWidth: 0 },
  routeStop: { gap: 2 },
  routeLabel: {
    fontSize: 11,
    fontWeight: "800",
    color: "#64748B",
    textTransform: "uppercase",
    letterSpacing: 0.5,
  },
  mapsLink: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    alignSelf: "flex-start",
    minHeight: 36,
  },
  actions: {
    flexDirection: "row",
    gap: 10,
    marginTop: 2,
  },
  button: {
    flex: 1,
    minHeight: MIN_TOUCH + 4,
    paddingHorizontal: 14,
    borderRadius: 14,
    borderWidth: 1.5,
    flexDirection: "row",
    justifyContent: "center",
    alignItems: "center",
    gap: 6,
  },
  decline: { borderColor: "#FECACA", backgroundColor: "#FEF2F2" },
  accept: {
    borderColor: GREEN_DEEP,
    backgroundColor: GREEN,
    shadowColor: GREEN_DEEP,
    shadowOpacity: 0.25,
    shadowRadius: 8,
    shadowOffset: { width: 0, height: 4 },
    elevation: 3,
  },
  declineText: { color: "#B91C1C", fontWeight: "800", fontSize: 15 },
  acceptText: { color: "#fff", fontWeight: "800", fontSize: 15 },
  tabs: {
    flexDirection: "row",
    borderTopWidth: StyleSheet.hairlineWidth,
    borderColor: "#E2E8F0",
    backgroundColor: "#fff",
    paddingHorizontal: 6,
    paddingTop: 4,
  },
  tab: {
    flex: 1,
    minHeight: MIN_TOUCH + 4,
    alignItems: "center",
    justifyContent: "center",
    gap: 3,
    paddingVertical: 8,
    borderRadius: 12,
  },
  tabOn: { backgroundColor: colors.flexaEmeraldLight },
  tabText: { fontSize: 11, color: "#64748B", fontWeight: "600" },
  tabTextOn: { color: GREEN, fontWeight: "800" },
  modalBackdrop: {
    flex: 1,
    backgroundColor: "rgba(15,23,42,0.5)",
  },
  modalSheet: {
    backgroundColor: "#fff",
    borderTopLeftRadius: 20,
    borderTopRightRadius: 20,
    paddingHorizontal: 16,
    paddingTop: 16,
    gap: 8,
  },
  modalTitle: {
    fontSize: 16,
    fontWeight: "800",
    color: "#0F172A",
    marginBottom: 4,
  },
  zoneOption: {
    minHeight: MIN_TOUCH,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingVertical: 12,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderColor: "#E2E8F0",
  },
  zoneOptionOn: { backgroundColor: colors.flexaEmeraldLight },
  zoneOptionText: { fontSize: 15, color: "#0F172A", fontWeight: "500" },
});
