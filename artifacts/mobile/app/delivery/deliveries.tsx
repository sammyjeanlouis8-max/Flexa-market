import React, { useCallback, useMemo, useRef, useState } from "react";
import {
  ActivityIndicator,
  Alert,
  Animated,
  Linking,
  Modal,
  PanResponder,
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
import Constants from "expo-constants";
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
  driverEarnings?: number | null;
  feeLocal?: number | null;
  feeUsd?: number | null;
  distanceKm?: number | null;
  createdAt?: string;
  preview?: { uri: string; minutes: number | null; km: number | null } | null;
};

type Feed = { deliveries: Job[]; activeId?: number; offline?: boolean };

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
const HTG_FALLBACK_RATE = 130;
const SWIPE_THRESHOLD = 0.72;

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

function earningsHtgOf(job: Job): number | null {
  if (job.earningsHtg != null && Number.isFinite(Number(job.earningsHtg))) {
    return Math.round(Number(job.earningsHtg));
  }
  if (
    job.feeLocal != null &&
    job.feeUsd != null &&
    Number(job.feeUsd) > 0 &&
    job.driverEarnings != null
  ) {
    return Math.round((Number(job.driverEarnings) / Number(job.feeUsd)) * Number(job.feeLocal));
  }
  if (job.driverEarnings != null) {
    return Math.round(Number(job.driverEarnings) * HTG_FALLBACK_RATE);
  }
  return null;
}

function mapsApiKey(): string | null {
  const expoExtra = (Constants.expoConfig?.extra ?? {}) as Record<string, unknown>;
  const legacyExtra = ((Constants as { manifest?: { extra?: Record<string, unknown> } }).manifest
    ?.extra ?? {}) as Record<string, unknown>;
  const extra = { ...legacyExtra, ...expoExtra };
  const androidKey = (
    Constants.expoConfig as {
      android?: { config?: { googleMaps?: { apiKey?: string } } };
    } | null
  )?.android?.config?.googleMaps?.apiKey;
  const iosKey = (
    Constants.expoConfig as { ios?: { config?: { googleMapsApiKey?: string } } } | null
  )?.ios?.config?.googleMapsApiKey;
  const candidates = [
    extra.googleMapsApiKey,
    extra.GOOGLE_MAPS_API_KEY,
    extra.mapsApiKey,
    androidKey,
    iosKey,
  ];
  for (const raw of candidates) {
    const key = typeof raw === "string" ? raw.trim() : "";
    if (key) return key;
  }
  return null;
}

function staticMapUri(job: Job): string | null {
  const key = mapsApiKey();
  if (!key) return null;
  const origin = stop(job.pickupAddress, job.pickupCity);
  const dest = stop(job.deliveryAddress, job.deliveryCity);
  if (!origin || origin === "—" || !dest || dest === "—") return null;
  const params = new URLSearchParams({
    size: "640x420",
    scale: "2",
    maptype: "hybrid",
    key,
  });
  params.append("markers", `color:0x16A34A|label:A|${origin}, Haiti`);
  params.append("markers", `color:0xDC2626|label:B|${dest}, Haiti`);
  params.append("path", `color:0x16A34A99|weight:4|${origin}, Haiti|${dest}, Haiti`);
  return "https://maps.googleapis.com/maps/api/staticmap?" + params.toString();
}

function directionsUrl(job: Job): string {
  const point = (a?: string, c?: string) =>
    encodeURIComponent(stop(a, c) + ", Haiti");
  return (
    "https://www.google.com/maps/dir/?api=1&travelmode=driving&origin=" +
    point(job.pickupAddress, job.pickupCity) +
    "&destination=" +
    point(job.deliveryAddress, job.deliveryCity)
  );
}

function kmOf(job: Job): number | null {
  if (job.preview?.km != null) return job.preview.km;
  if (job.distanceKm != null) return Math.round(Number(job.distanceKm) * 10) / 10;
  return null;
}

function minOf(job: Job): number | null {
  if (job.preview?.minutes != null) return job.preview.minutes;
  const km = kmOf(job);
  if (km == null) return null;
  // Rough urban Haiti ETA (~22 km/h avg including stops).
  return Math.max(5, Math.round((km / 22) * 60));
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
  // Prefer HT when lang unset (Haiti drivers); deliveryCopy already defaults HT for empty.
  const t = deliveryCopy(lang || "ht");
  const { bottom } = useSafeAreaInsets();
  const { height, width } = useWindowDimensions();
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
  const [selected, setSelected] = useState<Job | null>(null);
  const [detailBusy, setDetailBusy] = useState(false);
  const skip = useRef<number[]>([]);
  const writing = useRef(false);
  const reload = () => refresh((n) => n + 1);

  const mapHeight = Math.max(260, Math.round(height * 0.42));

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
            // Full waiting list (no satellite one-offer slice).
            feed = await apiRequest<Feed>("/delivery/available", { token, signal });
          } catch {
            // Staff preview before API deploy / without driver profile: browse.
            if (!staff) throw new Error("available failed");
            const browse = await apiRequest<Feed>(
              "/delivery/browse?country=Haiti",
              { token, signal },
            );
            const waiting = (browse.deliveries || []).filter(
              (j) => (j.status ?? "waiting") === "waiting" && !skip.current.includes(j.id),
            );
            feed = { deliveries: waiting };
          }
          // If driver already has an active job, satellite path would expose activeId —
          // mirror that by peeking My deliveries when Available is empty & online.
          if (feed.activeId) {
            if (!live) return;
            setTab(1);
            return;
          }
        } else {
          const path = tab === 1 ? "/delivery/my" : "/driver/delivery-history";
          feed = await apiRequest<Feed>(path, { token, signal }).catch(() =>
            staff ? { deliveries: [] } : Promise.reject(new Error("feed")),
          );
        }
        if (!live) return;
        const list =
          tab === 0
            ? (feed.deliveries || []).filter((j) => !skip.current.includes(j.id))
            : (feed.deliveries || []).filter(
                (j) => ACTIVE.has(j.status ?? "") === (tab === 1),
              );
        setJobs(list);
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
        setSelected(null);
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
    setSelected(null);
    setJobs((prev) => prev.filter((j) => j.id !== id));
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

  async function openOffer(job: Job) {
    setSelected(job);
    if (job.preview?.uri) return;
    setDetailBusy(true);
    try {
      // Optional satellite one-at-a-time for the opened offer.
      const others = jobs.filter((j) => j.id !== job.id).map((j) => j.id);
      const skipParam = [...skip.current, ...others].join(",");
      const sat = await apiRequest<Feed>(
        "/delivery/available?preview=satellite&skip=" + skipParam,
        { token },
      ).catch(() => null);
      const match =
        sat?.deliveries?.find((d) => d.id === job.id) ||
        (sat?.deliveries?.[0]?.id === job.id ? sat.deliveries[0] : null);
      if (match?.preview?.uri) {
        setSelected((cur) =>
          cur && cur.id === job.id
            ? {
                ...cur,
                preview: match.preview,
                earningsHtg: match.earningsHtg ?? cur.earningsHtg,
              }
            : cur,
        );
      }
    } finally {
      setDetailBusy(false);
    }
  }

  const openRouteMaps = (job: Job) => {
    if (!job.pickupAddress || !job.deliveryAddress) {
      Alert.alert(t.missing);
      return;
    }
    void Linking.openURL(directionsUrl(job)).catch(() => Alert.alert(t.missing));
  };

  const zoneLabel = [commune, department].filter(Boolean).join(" · ") || t.zoneEmpty;
  const offersLabel = t.offersCount.replace("{{n}}", String(jobs.length));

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
                  <Text style={s.adminBannerText} numberOfLines={2}>
                    {t.adminPreview}
                  </Text>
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
        ) : tab === 0 ? (
          <>
            <View style={s.listHeader}>
              <Text style={s.offersCount}>{offersLabel}</Text>
              <Pressable
                style={s.filterBtn}
                accessibilityLabel={t.filter}
                disabled={busy || (!driverActive && !staff)}
                onPress={() => {
                  if (driverActive && zones.length > 0) setZoneOpen(true);
                  else reload();
                }}
              >
                <Feather name="sliders" size={14} color={GREEN} />
                <Text style={s.filterText}>{t.filter}</Text>
              </Pressable>
            </View>
            {!jobs.length ? (
              <View style={s.center}>
                <View style={s.emptyIcon}>
                  <Feather name={online ? "package" : "moon"} size={28} color={GREEN} />
                </View>
                <Text style={s.emptyTitle}>{!online ? t.offline : t.waiting}</Text>
                <Text style={s.body}>{!online ? t.empty : t.refresh}</Text>
              </View>
            ) : (
              <View style={s.listPad}>
                {jobs.map((j) => (
                  <OfferCard
                    key={j.id}
                    job={j}
                    labels={{ km: t.km, minutes: t.minutes }}
                    onPress={() => void openOffer(j)}
                  />
                ))}
              </View>
            )}
          </>
        ) : !jobs.length ? (
          <View style={s.center}>
            <View style={s.emptyIcon}>
              <Feather name="package" size={28} color={GREEN} />
            </View>
            <Text style={s.emptyTitle}>{t.empty}</Text>
            <Text style={s.body}>{t.refresh}</Text>
          </View>
        ) : (
          <View style={s.listPad}>
            {jobs.map((j) => (
              <Pressable
                key={j.id}
                style={s.item}
                onPress={() => router.push(("/delivery/job/" + j.id) as never)}
              >
                <View style={s.routeMini}>
                  <View style={s.dotPickup} />
                  <View style={s.routeMiniLine} />
                  <View style={s.dotDropSquare} />
                </View>
                <View style={{ flex: 1, minWidth: 0, gap: 4 }}>
                  <Text style={s.itemTitle} numberOfLines={1}>
                    {j.pickupCity || "—"} → {j.deliveryCity || "—"}
                  </Text>
                  <Text style={s.meta}>
                    {j.createdAt ? new Date(j.createdAt).toLocaleDateString() : ""}
                  </Text>
                </View>
                <Feather name="chevron-right" size={18} color="#94A3B8" />
              </Pressable>
            ))}
          </View>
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
                  setSelected(null);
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

      <Modal
        visible={!!selected}
        animationType="slide"
        onRequestClose={() => setSelected(null)}
        presentationStyle="fullScreen"
      >
        {selected ? (
          <OfferDetail
            job={selected}
            t={t}
            bottom={bottom}
            mapHeight={mapHeight}
            trackWidth={Math.max(220, width - 72)}
            detailBusy={detailBusy}
            onClose={() => setSelected(null)}
            onDecline={() => void decline(selected.id)}
            onAccept={() => void write(selected.id)}
            onOpenMaps={() => openRouteMaps(selected)}
            acceptTestID={"driver-accept-" + selected.id}
          />
        ) : null}
      </Modal>
    </View>
  );
}

function OfferCard({
  job,
  labels,
  onPress,
}: {
  job: Job;
  labels: { km: string; minutes: string };
  onPress: () => void;
}) {
  const pay = earningsHtgOf(job);
  const km = kmOf(job);
  const mins = minOf(job);
  return (
    <Pressable style={s.offerCard} onPress={onPress} accessibilityRole="button">
      <View style={s.routeMini}>
        <View style={s.dotPickup} />
        <View style={s.routeMiniLine} />
        <View style={s.dotDropSquare} />
      </View>
      <View style={{ flex: 1, minWidth: 0, gap: 4 }}>
        <View style={s.offerTitleRow}>
          <Text style={s.offerCities} numberOfLines={1}>
            {job.pickupCity || "—"} → {job.deliveryCity || "—"}
          </Text>
          <Text style={s.offerPrice}>{pay == null ? "—" : formatHtg(pay)}</Text>
        </View>
        <View style={s.offerMetaRow}>
          {km != null ? (
            <Text style={s.meta}>
              {km} {labels.km}
            </Text>
          ) : null}
          {km != null && mins != null ? <Text style={s.metaDot}>·</Text> : null}
          {mins != null ? (
            <Text style={s.meta}>
              {mins} {labels.minutes}
            </Text>
          ) : null}
          {km == null && mins == null ? <Text style={s.meta}>—</Text> : null}
        </View>
      </View>
      <Feather name="chevron-right" size={18} color="#94A3B8" />
    </Pressable>
  );
}

type Copy = ReturnType<typeof deliveryCopy>;

function OfferDetail({
  job,
  t,
  bottom,
  mapHeight,
  trackWidth,
  detailBusy,
  onClose,
  onDecline,
  onAccept,
  onOpenMaps,
  acceptTestID,
}: {
  job: Job;
  t: Copy;
  bottom: number;
  mapHeight: number;
  trackWidth: number;
  detailBusy: boolean;
  onClose: () => void;
  onDecline: () => void;
  onAccept: () => void;
  onOpenMaps: () => void;
  acceptTestID: string;
}) {
  const pay = earningsHtgOf(job);
  const km = kmOf(job);
  const mins = minOf(job);
  const previewUri = job.preview?.uri || staticMapUri(job);
  const thumbX = useRef(new Animated.Value(0)).current;
  const accepted = useRef(false);
  const maxSlide = Math.max(120, trackWidth - 56);

  const pan = useMemo(
    () =>
      PanResponder.create({
        onStartShouldSetPanResponder: () => true,
        onMoveShouldSetPanResponder: (_, g) => Math.abs(g.dx) > 4,
        onPanResponderMove: (_, g) => {
          const next = Math.max(0, Math.min(maxSlide, g.dx));
          thumbX.setValue(next);
        },
        onPanResponderRelease: (_, g) => {
          const reached = g.dx >= maxSlide * SWIPE_THRESHOLD;
          if (reached && !accepted.current) {
            accepted.current = true;
            Animated.timing(thumbX, {
              toValue: maxSlide,
              duration: 120,
              useNativeDriver: false,
            }).start(() => onAccept());
            return;
          }
          Animated.spring(thumbX, {
            toValue: 0,
            useNativeDriver: false,
            bounciness: 6,
          }).start();
        },
      }),
    [maxSlide, onAccept, thumbX],
  );

  return (
    <View style={[s.detailRoot, { paddingBottom: Math.max(bottom, 12) }]}>
      <View style={s.detailTopBar}>
        <Pressable
          onPress={onClose}
          accessibilityLabel="Close"
          style={s.detailIconBtn}
          hitSlop={8}
        >
          <Feather name="chevron-down" size={24} color="#0F172A" />
        </Pressable>
        <Text style={s.detailTitle} numberOfLines={1}>
          {t.offer}
        </Text>
        <Pressable
          onPress={onDecline}
          accessibilityLabel={t.decline}
          style={s.detailIconBtn}
          hitSlop={8}
        >
          <Feather name="x" size={22} color="#B91C1C" />
        </Pressable>
      </View>

      <View style={[s.mapShell, { height: mapHeight }]}>
        {previewUri ? (
          <Pressable style={StyleSheet.absoluteFillObject} onPress={onOpenMaps}>
            <Image
              accessibilityLabel={t.map}
              source={{ uri: previewUri }}
              contentFit="cover"
              cachePolicy="memory-disk"
              transition={200}
              style={StyleSheet.absoluteFillObject}
            />
          </Pressable>
        ) : (
          <Pressable style={s.mapFallback} onPress={onOpenMaps}>
            <View style={s.mapFallbackBadge}>
              <Feather name="navigation" size={26} color={GREEN} />
            </View>
            <Text style={s.mapFallbackTitle}>{t.missing}</Text>
            <Text style={s.mapFallbackHint}>{t.mapHint}</Text>
            <View style={s.mapFallbackCta}>
              <Feather name="external-link" size={14} color="#fff" />
              <Text style={s.mapFallbackCtaText}>{t.map}</Text>
            </View>
          </Pressable>
        )}
        {job.preview?.uri ? <Text style={s.attribution}>{t.attribution}</Text> : null}
        {detailBusy ? (
          <View style={s.mapBusy}>
            <ActivityIndicator color="#fff" />
          </View>
        ) : null}
      </View>

      <View style={s.sheet}>
        <View style={s.between}>
          <View style={s.parcelRow}>
            <View style={s.parcelIcon}>
              <Feather name="package" size={18} color={GREEN} />
            </View>
            <Text style={s.title}>{t.parcel}</Text>
          </View>
          <Text style={s.price}>{pay == null ? "—" : formatHtg(pay)}</Text>
        </View>

        {(km != null || mins != null) && (
          <Text style={s.etaChip}>
            {km != null ? `${km} ${t.km}` : ""}
            {km != null && mins != null ? " · " : ""}
            {mins != null ? `${mins} ${t.minutes}` : ""}
          </Text>
        )}

        <View style={s.route}>
          <View style={s.routeRail}>
            <View style={s.dotPickup} />
            <View style={s.routeLine} />
            <View style={s.dotDropSquare} />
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

        <View
          style={[s.swipeTrack, { width: trackWidth }]}
          testID={acceptTestID}
          {...pan.panHandlers}
        >
          <Text style={s.swipeLabel}>{t.swipeAccept}</Text>
          <Animated.View
            style={[
              s.swipeThumb,
              {
                transform: [{ translateX: thumbX }],
              },
            ]}
          >
            <Feather name="chevrons-right" size={22} color="#fff" />
          </Animated.View>
        </View>
      </View>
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
    flexShrink: 1,
    maxWidth: "58%",
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    paddingHorizontal: 10,
    paddingVertical: 8,
    borderRadius: 12,
    backgroundColor: colors.flexaEmeraldLight,
  },
  adminBannerText: {
    flexShrink: 1,
    fontSize: 12,
    fontWeight: "700",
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
  listHeader: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingHorizontal: 16,
    paddingTop: 14,
    paddingBottom: 6,
  },
  offersCount: { fontSize: 15, fontWeight: "800", color: "#0F172A" },
  filterBtn: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    minHeight: 36,
    paddingHorizontal: 12,
    borderRadius: 10,
    backgroundColor: colors.flexaEmeraldLight,
  },
  filterText: { fontSize: 13, fontWeight: "700", color: GREEN },
  between: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    gap: 10,
  },
  listPad: { padding: 12, gap: 10 },
  offerCard: {
    padding: 14,
    gap: 12,
    backgroundColor: "#fff",
    borderRadius: 16,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: "#E2E8F0",
    flexDirection: "row",
    alignItems: "center",
  },
  offerTitleRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 8,
  },
  offerCities: {
    flex: 1,
    minWidth: 0,
    fontSize: 15,
    fontWeight: "800",
    color: "#0F172A",
  },
  offerPrice: {
    fontSize: 15,
    fontWeight: "900",
    color: GREEN_DEEP,
  },
  offerMetaRow: { flexDirection: "row", alignItems: "center", gap: 6 },
  metaDot: { color: "#94A3B8", fontSize: 13 },
  routeMini: { width: 14, alignItems: "center", paddingVertical: 2 },
  routeMiniLine: {
    width: 2,
    flex: 1,
    minHeight: 18,
    backgroundColor: "#CBD5E1",
    marginVertical: 3,
  },
  item: {
    padding: 14,
    gap: 10,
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
  etaChip: {
    fontSize: 13,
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
  mapBusy: {
    ...StyleSheet.absoluteFillObject,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: "rgba(15,23,42,0.35)",
  },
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
  detailRoot: { flex: 1, backgroundColor: "#F1F5F9" },
  detailTopBar: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingHorizontal: 8,
    paddingVertical: 6,
    backgroundColor: "#fff",
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderColor: "#E2E8F0",
  },
  detailIconBtn: {
    width: MIN_TOUCH,
    height: MIN_TOUCH,
    alignItems: "center",
    justifyContent: "center",
  },
  detailTitle: {
    flex: 1,
    textAlign: "center",
    fontSize: 16,
    fontWeight: "800",
    color: "#0F172A",
  },
  sheet: {
    marginHorizontal: 14,
    marginTop: -28,
    marginBottom: 12,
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
  dotDropSquare: {
    width: 12,
    height: 12,
    borderRadius: 2,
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
  swipeTrack: {
    alignSelf: "center",
    height: 56,
    borderRadius: 28,
    backgroundColor: colors.flexaEmeraldLight,
    justifyContent: "center",
    overflow: "hidden",
    marginTop: 4,
  },
  swipeLabel: {
    textAlign: "center",
    fontSize: 14,
    fontWeight: "700",
    color: GREEN_DEEP,
    paddingHorizontal: 56,
  },
  swipeThumb: {
    position: "absolute",
    left: 4,
    top: 4,
    width: 48,
    height: 48,
    borderRadius: 24,
    backgroundColor: GREEN,
    alignItems: "center",
    justifyContent: "center",
    shadowColor: GREEN_DEEP,
    shadowOpacity: 0.3,
    shadowRadius: 6,
    shadowOffset: { width: 0, height: 2 },
    elevation: 3,
  },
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
