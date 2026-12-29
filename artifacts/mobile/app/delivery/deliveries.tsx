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
import { LinearGradient } from "expo-linear-gradient";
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
import { useScreenText } from "@/hooks/useScreenText";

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

/** Match Livrezon HTML prototype / wireframe (#005C40). */
const GREEN = "#005C40";
const GREEN_DEEP = "#004630";
const GREEN_LIGHT = "#DEF6E9";
const MIN_TOUCH = Platform.OS === "android" ? 48 : 44;
const HTG_FALLBACK_RATE = 130;
const SWIPE_THRESHOLD = 0.72;
const INK = "#121817";
const MUTED = "#69716F";
const BORDER = "#E0E6E4";

const raised = {
  shadowColor: "#0F5434",
  shadowOpacity: 0.08,
  shadowRadius: 14,
  shadowOffset: { width: 0, height: 6 },
  elevation: 3,
};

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

function htgParts(pay: number | null): { amount: string; unit: string } {
  if (pay == null) return { amount: "—", unit: "" };
  const formatted = formatHtg(pay);
  const suffix = " HTG";
  if (formatted.endsWith(suffix)) {
    return { amount: formatted.slice(0, -suffix.length), unit: "HTG" };
  }
  return { amount: formatted, unit: "" };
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
    maptype: "roadmap",
    key,
  });
  params.append("markers", `color:0x008552|label:A|${origin}, Haiti`);
  params.append("markers", `color:0x005C40|label:B|${dest}, Haiti`);
  params.append("path", `color:0x00834D|weight:5|${origin}, Haiti|${dest}, Haiti`);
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
  const tr = useScreenText();
  const router = useRouter();
  const { lang } = useLanguage();
  // Prefer HT when lang unset (Haiti drivers); deliveryCopy already defaults HT for empty.
  const t = deliveryCopy(lang || "ht");
  const { bottom, top } = useSafeAreaInsets();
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

  const mapHeight = Math.max(200, Math.min(Math.round(height * 0.46), height - 280));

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
    <View style={s.root} testID="livrezon-available-pro">
      <LinearGradient
        pointerEvents="none"
        colors={["#D3EBDF", "#E7F4ED", "#F7FBF8"]}
        locations={[0, 0.38, 1]}
        style={StyleSheet.absoluteFill}
      />
      <AppHeader
        showBack
        title={t.title}
        showCart={false}
        showBell={false}
        showProfile={false}
        showMenu={false}
        rightExtra={
          <Pressable
            accessibilityLabel={t.refresh}
            disabled={busy}
            onPress={reload}
            hitSlop={8}
            style={s.headerRefresh}
            testID="livrezon-refresh"
          >
            <Feather name="refresh-cw" size={18} color="#FFFFFF" />
          </Pressable>
        }
      />
      {allowed ? (
        <View>
          {staff && !driverActive ? (
            <View style={s.adminBanner}>
              <View style={s.adminRail} />
              <View style={s.adminIcon}>
                <Feather name="shield" size={15} color="#FFFFFF" />
              </View>
              <Text style={s.adminBannerText}>{t.adminPreview}</Text>
            </View>
          ) : null}
          {driverActive ? (
            <View style={s.toolbar}>
              <View style={s.statusControl}>
                <View style={[s.statusDot, online ? s.statusDotOn : s.statusDotOff]} />
                <Text style={s.statusText} numberOfLines={1}>
                  {online ? t.online : t.offline}
                </Text>
                <Switch
                  accessibilityLabel={t.online}
                  disabled={busy}
                  value={online}
                  onValueChange={() => void write()}
                  trackColor={{ true: GREEN, false: "#D5E0DA" }}
                  thumbColor="#fff"
                />
              </View>
              <Pressable
                style={({ pressed }) => [s.zoneChip, pressed && s.offerPressed]}
                disabled={busy || zones.length === 0}
                onPress={() => setZoneOpen(true)}
                accessibilityLabel={t.zone}
                android_ripple={{ color: "rgba(0,92,64,0.12)" }}
              >
                <Feather name="map-pin" size={14} color={GREEN_DEEP} />
                <Text style={s.zoneChipText} numberOfLines={1}>
                  {zoneLabel}
                </Text>
                {zones.length > 0 ? (
                  <Feather name="chevron-down" size={16} color={GREEN} />
                ) : null}
              </Pressable>
            </View>
          ) : null}
        </View>
      ) : null}

      <ScrollView
        contentContainerStyle={[
          s.scroll,
          { paddingBottom: allowed ? 18 : Math.max(bottom, 18) },
        ]}
        keyboardShouldPersistTaps="handled"
        showsVerticalScrollIndicator={false}
      >
        {busy ? (
          <View style={s.stageWrap}>
            <View style={s.stagePlate}>
              <ActivityIndicator color={GREEN} size="large" />
            </View>
          </View>
        ) : error ? (
          <Stage
            icon="wifi-off"
            title={t.error}
            action={t.refresh}
            onPress={reload}
          />
        ) : !allowed ? (
          <Stage
            icon="user-check"
            title={t.apply}
            onPress={() => router.push("/driver-apply")}
          />
        ) : tab === 0 ? (
          <>
            <View style={s.listHeader}>
              <View style={s.countRow}>
                <View style={s.countMark} />
                <Text style={s.offersCount}>{offersLabel}</Text>
              </View>
              <Pressable
                style={({ pressed }) => [s.filterBtn, pressed && s.offerPressed]}
                accessibilityLabel={t.filter}
                disabled={busy || (!driverActive && !staff)}
                android_ripple={{ color: "rgba(20,108,67,0.12)" }}
                onPress={() => {
                  if (driverActive && zones.length > 0) setZoneOpen(true);
                  else reload();
                }}
              >
                <Feather name="sliders" size={14} color={GREEN_DEEP} />
                <Text style={s.filterText}>{t.filter}</Text>
              </Pressable>
            </View>
            {!jobs.length ? (
              <Stage
                icon={!online ? "moon" : "package"}
                title={!online ? t.offline : t.waiting}
                body={!online ? t.empty : t.refresh}
              />
            ) : (
              <View style={s.listPad}>
                {jobs.map((j) => (
                  <OfferCard
                    key={j.id}
                    job={j}
                    labels={{
                      km: t.km,
                      minutes: t.minutes,
                      pickup: t.pickup,
                      dropoff: t.dropoff,
                      offer: t.offer,
                      badge: tab === 0 ? t.badgeNew : tab === 1 ? t.badgeActive : t.badgeDone,
                      seeDetails: t.seeDetails,
                    }}
                    onPress={() => void openOffer(j)}
                  />
                ))}
              </View>
            )}
          </>
        ) : !jobs.length ? (
          <Stage icon="package" title={t.empty} body={t.refresh} />
        ) : (
          <View style={s.listPad}>
            {jobs.map((j) => (
              <TripRow
                key={j.id}
                job={j}
                onPress={() => router.push(("/delivery/job/" + j.id) as never)}
              />
            ))}
          </View>
        )}
      </ScrollView>

      {allowed ? (
        <View style={[s.tabs, { paddingBottom: Math.max(bottom, 8) }]}>
          {t.tabs.map((name, i) => {
            const on = tab === i;
            return (
              <Pressable
                key={name}
                disabled={busy}
                accessibilityRole="tab"
                accessibilityState={{ selected: on }}
                android_ripple={{ color: "rgba(20,108,67,0.12)" }}
                style={({ pressed }) => [s.tab, pressed && s.offerPressed]}
                onPress={() => {
                  setSelected(null);
                  setJobs([]);
                  setTab(i);
                  reload();
                }}
              >
                {on ? <View style={s.tabIndicator} /> : null}
                <View style={[s.tabIconWell, on && s.tabIconWellOn]}>
                  <Feather
                    name={i === 0 ? "package" : i === 1 ? "truck" : "clock"}
                    size={22}
                    color={on ? GREEN : "#737B78"}
                  />
                </View>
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
        <Pressable accessibilityRole="button" accessibilityLabel={tr("Close")} style={s.modalBackdrop} onPress={() => setZoneOpen(false)} />
        <View style={[s.modalSheet, { paddingBottom: Math.max(bottom, 16) }]}>
          <View style={s.handle} />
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
            top={top}
            bottom={bottom}
            mapHeight={mapHeight}
            trackWidth={Math.max(220, width - 40)}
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

function Stage({
  icon,
  title,
  body,
  action,
  onPress,
}: {
  icon: React.ComponentProps<typeof Feather>["name"];
  title: string;
  body?: string;
  action?: string;
  onPress?: () => void;
}) {
  const content = (
    <View style={s.stage}>
      <View style={s.stageMark}>
        <View style={s.stageRail}>
          <View style={s.dotPickup} />
          <View style={s.stageLine} />
          <View style={s.dotDropSquare} />
        </View>
        <View style={s.stagePlate}>
          <Feather name={icon} size={28} color={GREEN_DEEP} />
        </View>
      </View>
      <Text style={s.emptyTitle}>{title}</Text>
      {body ? <Text style={s.body}>{body}</Text> : null}
      {action ? <Text style={s.stageAction}>{action}</Text> : null}
    </View>
  );
  if (onPress) {
    return (
      <Pressable style={s.stageWrap} onPress={onPress} accessibilityRole="button">
        {content}
      </Pressable>
    );
  }
  return <View style={s.stageWrap}>{content}</View>;
}

function OfferCard({
  job,
  labels,
  onPress,
}: {
  job: Job;
  labels: {
    km: string;
    minutes: string;
    pickup: string;
    dropoff: string;
    offer: string;
    badge: string;
    seeDetails: string;
  };
  onPress: () => void;
}) {
  const pay = earningsHtgOf(job);
  const parts = htgParts(pay);
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={labels.offer}
      onPress={onPress}
      android_ripple={{ color: "rgba(0,92,64,0.1)" }}
      style={({ pressed }) => [s.offerCard, pressed && s.offerPressed]}
      testID={`offer-card-${job.id}`}
    >
      <View style={s.offerBody}>
        <View style={s.offerHead}>
          <View style={s.cardLeft}>
            <View style={s.packageIcon}>
              <Feather name="package" size={22} color={GREEN} />
            </View>
            <View style={s.badge}>
              <Text style={s.badgeText}>{labels.badge}</Text>
            </View>
          </View>
          <View style={s.priceInline}>
            <Text style={s.offerPrice}>{parts.amount}</Text>
            {parts.unit ? <Text style={s.offerUnit}>{parts.unit}</Text> : null}
          </View>
        </View>

        <View style={s.offerRoute}>
          <View style={s.routeRail}>
            <View style={s.railNode}>
              <View style={s.dotPickup} />
            </View>
            <View style={s.routeLine} />
            <View style={[s.railNode, s.railNodeDrop]}>
              <Feather name="map-pin" size={16} color={GREEN} style={s.dotDrop} />
            </View>
          </View>
          <View style={s.offerStops}>
            <View style={s.stopBlock}>
              <Text style={s.stopRole}>{labels.pickup}</Text>
              <Text style={s.stopCity} numberOfLines={1}>
                {job.pickupCity || "—"}
              </Text>
            </View>
            <View style={s.stopBlock}>
              <Text style={[s.stopRole, s.stopRoleDrop]}>{labels.dropoff}</Text>
              <Text style={s.stopCityDest} numberOfLines={1}>
                {job.deliveryCity || "—"}
              </Text>
              {job.deliveryAddress ? (
                <Text style={s.stopAddr} numberOfLines={2}>
                  {job.deliveryAddress}
                </Text>
              ) : null}
            </View>
          </View>
        </View>

        <View style={s.detailsBtn}>
          <Text style={s.detailsBtnText}>{labels.seeDetails}</Text>
          <Feather name="arrow-right" size={18} color={GREEN} />
        </View>
      </View>
    </Pressable>
  );
}

function TripRow({ job, onPress }: { job: Job; onPress: () => void }) {
  const pay = earningsHtgOf(job);
  const when = job.createdAt ? new Date(job.createdAt).toLocaleDateString() : "";
  const parts = htgParts(pay);
  return (
    <Pressable
      accessibilityRole="button"
      onPress={onPress}
      android_ripple={{ color: "rgba(20,108,67,0.1)" }}
      style={({ pressed }) => [s.tripRow, pressed && s.offerPressed]}
    >
      <View style={s.routeRail}>
        <View style={s.railNode}>
          <View style={s.dotPickup} />
        </View>
        <View style={s.routeLine} />
        <View style={[s.railNode, s.railNodeDrop]}>
          <View style={s.dotDropSquare} />
        </View>
      </View>
      <View style={s.tripCopy}>
        <Text style={s.tripFrom} numberOfLines={1}>
          {job.pickupCity || "—"}
        </Text>
        <Text style={s.tripTo} numberOfLines={1}>
          {job.deliveryCity || "—"}
        </Text>
      </View>
      <View style={s.tripMeta}>
        {pay != null ? (
          <Text style={s.tripPrice} numberOfLines={1}>
            {parts.amount} {parts.unit}
          </Text>
        ) : null}
        {when ? <Text style={s.meta}>{when}</Text> : null}
      </View>
      <View style={s.tripChevron}>
        <Feather name="chevron-right" size={18} color="#7D9488" />
      </View>
    </Pressable>
  );
}

type Copy = ReturnType<typeof deliveryCopy>;

function OfferDetail({
  job,
  t,
  top,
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
  top: number;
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
  const tr = useScreenText();
  const pay = earningsHtgOf(job);
  const parts = htgParts(pay);
  const km = kmOf(job);
  const mins = minOf(job);
  const previewUri = job.preview?.uri || staticMapUri(job);
  const thumbX = useRef(new Animated.Value(0)).current;
  const accepted = useRef(false);
  const maxSlide = Math.max(120, trackWidth - 56);
  const fillWidth = useMemo(() => Animated.add(thumbX, 52), [thumbX]);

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
    <View
      style={[
        s.detailRoot,
        { paddingTop: Platform.OS === "ios" ? top : 0 },
      ]}
    >
      <View style={s.detailTopBar}>
        <Pressable
          onPress={onClose}
          accessibilityLabel={tr("Close")}
          style={s.detailIconBtn}
          hitSlop={8}
        >
          <View style={s.detailIconPlate}>
            <Feather name="chevron-down" size={22} color="#fff" />
          </View>
        </Pressable>
        <Text style={s.detailTitle} numberOfLines={1}>
          {t.offer}
        </Text>
        <Pressable
          onPress={onClose}
          accessibilityLabel={tr("Close")}
          style={s.detailIconBtn}
          hitSlop={8}
        >
          <View style={s.detailIconPlate}>
            <Feather name="x" size={20} color="#fff" />
          </View>
        </Pressable>
      </View>

      <View style={s.detailBody}>
        <View style={[s.mapShell, { height: mapHeight }]}>
          {previewUri ? (
            <Pressable accessibilityRole="button" accessibilityLabel={tr("Open map")} style={StyleSheet.absoluteFillObject} onPress={onOpenMaps}>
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
            <Pressable
              style={s.mapFallback}
              onPress={onOpenMaps}
              accessibilityRole="button"
              accessibilityLabel={t.map}
            >
              <LinearGradient
                colors={[GREEN_DEEP, GREEN, "#1F8A54"]}
                start={{ x: 0, y: 0 }}
                end={{ x: 1, y: 1 }}
                style={StyleSheet.absoluteFill}
              />
              <View pointerEvents="none" style={s.grid}>
                <View style={s.gridH1} />
                <View style={s.gridH2} />
                <View style={s.gridV} />
              </View>
              <View style={s.fallbackBody}>
                <View style={s.fallbackRail}>
                  <View style={s.fallbackNode}>
                    <View style={s.fallbackDot} />
                  </View>
                  <View style={s.fallbackLine} />
                  <View style={s.fallbackNode}>
                    <View style={s.fallbackSquare} />
                  </View>
                </View>
                <View style={s.mapFallbackCopy}>
                  <Text style={s.mapFallbackTitle}>{t.missing}</Text>
                  <Text style={s.mapFallbackHint}>{t.mapHint}</Text>
                  <View style={s.mapFallbackCta}>
                    <Feather name="navigation" size={15} color={GREEN_DEEP} />
                    <Text style={s.mapFallbackCtaText}>{t.map}</Text>
                  </View>
                </View>
              </View>
            </Pressable>
          )}
          <View style={s.mapNote} pointerEvents="none">
            <Text style={s.mapNoteText}>{t.mapNote}</Text>
          </View>
          <Pressable
            style={s.mapOpenBtn}
            onPress={onOpenMaps}
            accessibilityRole="button"
            accessibilityLabel={t.map}
          >
            <Feather name="navigation" size={16} color={GREEN} />
            <Text style={s.mapOpenBtnText}>{t.map}</Text>
          </Pressable>
          {job.preview?.uri ? <Text style={s.attribution}>{t.attribution}</Text> : null}
          {detailBusy ? (
            <View style={s.mapBusy}>
              <ActivityIndicator color="#fff" />
            </View>
          ) : null}
        </View>

        <View style={[s.sheet, { paddingBottom: Math.max(bottom, 16) }]}>
          <View style={s.handle} />
          <ScrollView
            style={s.sheetScroll}
            contentContainerStyle={s.sheetContent}
            showsVerticalScrollIndicator={false}
            bounces={false}
          >
            <View style={s.sheetHead}>
              <View style={s.sheetKind}>
                <View style={s.packageIconLg}>
                  <Feather name="package" size={24} color={GREEN} />
                </View>
                <Text style={s.title}>{t.parcel}</Text>
              </View>
              <View style={s.priceStack}>
                <Text style={s.price}>{parts.amount}</Text>
                {parts.unit ? <Text style={s.priceUnit}>{parts.unit}</Text> : null}
              </View>
            </View>

            <View style={s.route}>
              <View style={s.routeRail}>
                <View style={s.railNode}>
                  <View style={[s.dotPickup, s.dotPickupFilled]} />
                </View>
                <View style={[s.routeLine, s.routeLineSolid]} />
                <View style={[s.railNode, s.railNodeDrop]}>
                  <Feather name="map-pin" size={18} color={GREEN} style={s.dotDrop} />
                </View>
              </View>
              <View style={s.routeCopy}>
                <View style={s.routeStop}>
                  <Text style={s.routeLabel}>{t.pickup}</Text>
                  <Text style={s.stopCityDest} numberOfLines={1}>
                    {job.pickupCity || "—"}
                  </Text>
                </View>
                <View style={s.routeStop}>
                  <Text style={[s.routeLabel, s.routeLabelDrop]}>{t.dropoff}</Text>
                  <Text style={s.stopCityDest} numberOfLines={1}>
                    {job.deliveryCity || "—"}
                  </Text>
                  {job.deliveryAddress ? (
                    <Text style={s.address} numberOfLines={2}>
                      {job.deliveryAddress}
                    </Text>
                  ) : null}
                </View>
              </View>
            </View>

            {(km != null || mins != null) ? (
              <View style={s.metrics}>
                {km != null ? (
                  <View style={s.metric}>
                    <Text style={s.metricValue}>{km}</Text>
                    <Text style={s.metricUnit}>{t.km}</Text>
                  </View>
                ) : null}
                {km != null && mins != null ? <View style={s.metricRule} /> : null}
                {mins != null ? (
                  <View style={s.metric}>
                    <Text style={s.metricValue}>{mins}</Text>
                    <Text style={s.metricUnit}>{t.minutes}</Text>
                  </View>
                ) : null}
              </View>
            ) : null}
          </ScrollView>

          <View style={s.swipeWrap}>
            <View
              style={[s.swipeTrack, { width: trackWidth }]}
              testID={acceptTestID}
              {...pan.panHandlers}
            >
              <Animated.View pointerEvents="none" style={[s.swipeFill, { width: fillWidth }]} />
              <View pointerEvents="none" style={s.swipeSheen} />
              <Text
                style={s.swipeLabel}
                numberOfLines={1}
                adjustsFontSizeToFit
                minimumFontScale={0.72}
              >
                {t.swipeAccept}
              </Text>
              <Animated.View
                style={[
                  s.swipeThumb,
                  {
                    transform: [{ translateX: thumbX }],
                  },
                ]}
              >
                <Feather name="chevrons-right" size={22} color="#008854" />
              </Animated.View>
            </View>
            <Pressable
              onPress={onDecline}
              accessibilityLabel={t.decline}
              style={s.declineLink}
            >
              <Text style={s.declineLinkText}>{t.decline}</Text>
            </Pressable>
          </View>
        </View>
      </View>
    </View>
  );
}

const s = StyleSheet.create({
  root: { flex: 1, backgroundColor: "#F1F5F6" },
  boot: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: "#E3EBE8",
  },
  scroll: { flexGrow: 1 },
  headerRefresh: {
    width: 36,
    height: 40,
    alignItems: "center",
    justifyContent: "center",
  },
  adminBanner: {
    width: "100%",
    minHeight: 40,
    flexDirection: "row",
    alignItems: "center",
    gap: 9,
    paddingVertical: 10,
    paddingHorizontal: 16,
    backgroundColor: GREEN,
  },
  adminRail: {
    position: "absolute",
    left: 0,
    top: 0,
    bottom: 0,
    width: 4,
    backgroundColor: "#FFCB32",
  },
  adminIcon: {
    width: 28,
    height: 28,
    borderRadius: 8,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: "rgba(255,255,255,0.14)",
  },
  adminBannerText: {
    flex: 1,
    flexShrink: 1,
    fontSize: 14,
    fontWeight: "600",
    color: "#FFFFFF",
    lineHeight: 20,
    opacity: 0.95,
  },
  toolbar: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 10,
    paddingHorizontal: 16,
    paddingTop: 10,
    paddingBottom: 4,
  },
  zoneChip: {
    flex: 1,
    minWidth: 0,
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    backgroundColor: "#FFFFFF",
    borderWidth: 1,
    borderColor: BORDER,
    borderRadius: 10,
    paddingHorizontal: 10,
    paddingVertical: 8,
    minHeight: MIN_TOUCH,
  },
  zoneChipText: {
    flex: 1,
    minWidth: 0,
    fontSize: 12,
    fontWeight: "600",
    color: GREEN_DEEP,
  },
  toolbarBtn: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    minHeight: MIN_TOUCH,
    paddingHorizontal: 12,
    borderRadius: 12,
    backgroundColor: "#fff",
    borderWidth: 1,
    borderColor: "#D3E8DC",
    ...raised,
  },
  toolbarBtnText: { fontSize: 14, fontWeight: "700", color: GREEN_DEEP },
  statusControl: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    flexShrink: 1,
    paddingLeft: 12,
    paddingRight: 6,
    minHeight: MIN_TOUCH,
    borderRadius: 12,
    backgroundColor: "#fff",
    borderWidth: 1,
    borderColor: "#D3E8DC",
    ...raised,
  },
  statusDot: { width: 8, height: 8, borderRadius: 4 },
  statusDotOn: { backgroundColor: GREEN },
  statusDotOff: { backgroundColor: "#9AABA3" },
  statusText: { flexShrink: 1, fontSize: 13, fontWeight: "700", color: INK },
  zoneRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    marginHorizontal: 16,
    marginTop: 8,
    marginBottom: 2,
    paddingHorizontal: 12,
    paddingVertical: 12,
    minHeight: MIN_TOUCH,
    backgroundColor: "#fff",
    borderRadius: 16,
    borderWidth: 1,
    borderColor: "rgba(15,84,52,0.08)",
    ...raised,
  },
  zoneIcon: {
    width: 36,
    height: 36,
    borderRadius: 10,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: colors.flexaEmeraldLight,
  },
  zoneCopy: { flex: 1, minWidth: 0 },
  zoneTitle: {
    fontSize: 10,
    fontWeight: "800",
    color: GREEN,
    textTransform: "uppercase",
    letterSpacing: 0.8,
  },
  zoneValue: {
    fontSize: 15,
    fontWeight: "700",
    color: INK,
    marginTop: 1,
    letterSpacing: -0.2,
  },
  listHeader: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingHorizontal: 16,
    paddingTop: 16,
    paddingBottom: 12,
    gap: 12,
  },
  countRow: { flexDirection: "row", alignItems: "center", gap: 8, flexShrink: 1 },
  countMark: {
    width: 8,
    height: 8,
    borderRadius: 2,
    backgroundColor: GREEN,
  },
  offersCount: {
    fontSize: 23,
    fontWeight: "800",
    color: "#102C22",
    letterSpacing: -0.5,
  },
  filterBtn: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    minHeight: 40,
    paddingHorizontal: 13,
    borderRadius: 10,
    backgroundColor: "#fff",
    borderWidth: 1,
    borderColor: GREEN,
  },
  filterText: { fontSize: 15, fontWeight: "700", color: GREEN },
  listPad: { paddingHorizontal: 13, paddingBottom: 8, gap: 16 },
  offerCard: {
    backgroundColor: "#fff",
    borderRadius: 20,
    borderWidth: 1,
    borderColor: BORDER,
    ...raised,
  },
  offerPressed: { opacity: 0.92 },
  offerBody: {
    paddingHorizontal: 15,
    paddingTop: 17,
    paddingBottom: 15,
    gap: 0,
  },
  offerHead: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 8,
  },
  cardLeft: { flexDirection: "row", alignItems: "center", gap: 9, flexShrink: 1 },
  packageIcon: {
    width: 39,
    height: 39,
    borderRadius: 12,
    backgroundColor: GREEN_LIGHT,
    alignItems: "center",
    justifyContent: "center",
  },
  packageIconLg: {
    width: 46,
    height: 46,
    borderRadius: 13,
    backgroundColor: GREEN_LIGHT,
    alignItems: "center",
    justifyContent: "center",
  },
  badge: {
    backgroundColor: "#E0F7E9",
    paddingHorizontal: 11,
    paddingVertical: 7,
    borderRadius: 30,
  },
  badgeText: {
    fontSize: 13,
    fontWeight: "700",
    color: "#087044",
  },
  offerEyebrow: {
    flex: 1,
    minWidth: 0,
    fontSize: 11,
    fontWeight: "800",
    letterSpacing: 0.9,
    textTransform: "uppercase",
    color: GREEN,
    marginBottom: 4,
  },
  priceInline: { flexDirection: "row", alignItems: "baseline", gap: 5 },
  offerPrice: {
    fontSize: 26,
    lineHeight: 30,
    fontWeight: "800",
    color: GREEN_DEEP,
    letterSpacing: -0.7,
    fontVariant: ["tabular-nums"],
  },
  offerUnit: {
    fontSize: 14,
    lineHeight: 18,
    fontWeight: "700",
    color: GREEN_DEEP,
    letterSpacing: 0,
  },
  offerRoute: { flexDirection: "row", gap: 15, marginTop: 20, marginBottom: 23 },
  offerStops: { flex: 1, minWidth: 0, gap: 17 },
  stopBlock: { gap: 3 },
  stopRole: {
    fontSize: 14,
    fontWeight: "500",
    color: MUTED,
    marginBottom: 3,
  },
  stopRoleDrop: { color: MUTED },
  stopCity: {
    fontSize: 18,
    fontWeight: "700",
    color: INK,
    letterSpacing: -0.35,
    lineHeight: 22,
  },
  stopCityDest: {
    fontSize: 18,
    fontWeight: "700",
    color: INK,
    letterSpacing: -0.35,
    lineHeight: 22,
  },
  stopAddr: {
    fontSize: 14,
    fontWeight: "500",
    color: "#646C69",
    lineHeight: 20,
    marginTop: 4,
  },
  detailsBtn: {
    width: "100%",
    minHeight: 47,
    backgroundColor: GREEN_LIGHT,
    borderRadius: 12,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 7,
  },
  detailsBtnText: {
    fontSize: 16,
    fontWeight: "700",
    color: GREEN,
  },
  ticketRule: {
    height: StyleSheet.hairlineWidth,
    backgroundColor: "#E3EFE8",
  },
  chipRow: { flexDirection: "row", alignItems: "center", gap: 8 },
  chips: { flex: 1, flexDirection: "row", flexWrap: "wrap", gap: 8 },
  chip: {
    flexDirection: "row",
    alignItems: "center",
    gap: 5,
    paddingHorizontal: 8,
    height: 28,
    borderRadius: 7,
    backgroundColor: GREEN_LIGHT,
    borderWidth: 1,
    borderColor: "#D5EBDF",
  },
  chipText: {
    fontSize: 12,
    fontWeight: "700",
    color: GREEN_DEEP,
    letterSpacing: 0.2,
  },
  openCue: {
    width: 32,
    height: 32,
    borderRadius: 8,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: "#F4FBF7",
  },
  routeRail: { width: 28, alignItems: "center" },
  railNode: {
    width: 28,
    height: 28,
    alignItems: "center",
    justifyContent: "center",
  },
  railNodeDrop: { backgroundColor: "transparent" },
  routeLine: {
    width: 2,
    flex: 1,
    minHeight: 22,
    borderStyle: "dashed",
    borderWidth: 1,
    borderColor: "#B9C9C2",
    marginVertical: 2,
    backgroundColor: "transparent",
  },
  routeLineSolid: {
    borderStyle: "solid",
    borderColor: "#078155",
    backgroundColor: "#078155",
    width: 2,
    borderWidth: 0,
  },
  dotPickup: {
    width: 15,
    height: 15,
    borderRadius: 8,
    borderWidth: 2.5,
    borderColor: "#008354",
    backgroundColor: "#FFFFFF",
  },
  dotPickupFilled: {
    width: 21,
    height: 21,
    borderRadius: 11,
    borderWidth: 4,
    borderColor: "#D3F5E4",
    backgroundColor: "#008755",
  },
  dotDrop: { marginTop: 0 },
  dotDropSquare: {
    width: 9,
    height: 9,
    borderRadius: 2,
    backgroundColor: GREEN,
  },
  tripRow: {
    flexDirection: "row",
    alignItems: "stretch",
    gap: 12,
    paddingHorizontal: 14,
    paddingVertical: 14,
    backgroundColor: "#fff",
    borderRadius: 16,
    borderWidth: 1,
    borderColor: "rgba(15,84,52,0.08)",
    ...raised,
  },
  tripCopy: { flex: 1, minWidth: 0, gap: 2 },
  tripFrom: { fontSize: 14, fontWeight: "600", color: "#24352C" },
  tripTo: { fontSize: 16, fontWeight: "800", color: INK, letterSpacing: -0.2 },
  tripMeta: { justifyContent: "center", alignItems: "flex-end", gap: 2, maxWidth: 110 },
  tripChevron: { justifyContent: "center" },
  tripPrice: {
    fontSize: 13,
    fontWeight: "800",
    color: GREEN_DEEP,
    textAlign: "right",
  },
  stageWrap: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: 28,
    paddingVertical: 36,
  },
  stage: { alignItems: "center", gap: 10, maxWidth: 340 },
  stageMark: { flexDirection: "row", alignItems: "center", gap: 14, marginBottom: 6 },
  stageRail: { height: 78, width: 16, alignItems: "center" },
  stageLine: {
    width: 3,
    flex: 1,
    borderRadius: 2,
    backgroundColor: "#8FCBAB",
    marginVertical: 5,
  },
  stagePlate: {
    width: 84,
    height: 84,
    borderRadius: 24,
    backgroundColor: "#fff",
    alignItems: "center",
    justifyContent: "center",
    borderWidth: 1,
    borderColor: "rgba(15,84,52,0.1)",
    ...raised,
  },
  emptyTitle: {
    fontSize: 18,
    fontWeight: "800",
    color: INK,
    textAlign: "center",
    letterSpacing: -0.3,
    lineHeight: 24,
  },
  body: {
    fontSize: 15,
    color: MUTED,
    textAlign: "center",
    lineHeight: 22,
    maxWidth: 300,
  },
  stageAction: {
    marginTop: 2,
    fontSize: 14,
    fontWeight: "800",
    color: GREEN,
    letterSpacing: 0.2,
  },
  meta: { fontSize: 12, color: MUTED, textAlign: "right" },
  title: {
    fontSize: 23,
    fontWeight: "800",
    color: INK,
    letterSpacing: -0.4,
  },
  price: {
    fontSize: 30,
    lineHeight: 34,
    fontWeight: "800",
    color: GREEN_DEEP,
    letterSpacing: -0.7,
    fontVariant: ["tabular-nums"],
  },
  priceUnit: {
    fontSize: 18,
    fontWeight: "700",
    letterSpacing: 0,
    color: GREEN_DEEP,
    marginTop: -1,
  },
  priceStack: { flexDirection: "row", alignItems: "baseline", gap: 5 },
  address: {
    fontSize: 14,
    fontWeight: "500",
    color: "#646C69",
    lineHeight: 20,
    marginTop: 4,
  },
  detailRoot: { flex: 1, backgroundColor: GREEN },
  detailBody: { flex: 1, minHeight: 0 },
  detailTopBar: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingHorizontal: 8,
    minHeight: 56,
    backgroundColor: GREEN,
  },
  detailIconBtn: {
    width: MIN_TOUCH,
    height: MIN_TOUCH,
    alignItems: "center",
    justifyContent: "center",
  },
  detailIconPlate: {
    width: 36,
    height: 36,
    borderRadius: 10,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: "rgba(255,255,255,0.16)",
  },
  detailIconPlateDanger: { backgroundColor: "#fff" },
  detailTitle: {
    flex: 1,
    textAlign: "center",
    fontSize: 16,
    fontWeight: "800",
    color: "#fff",
    letterSpacing: -0.2,
  },
  mapShell: {
    width: "100%",
    backgroundColor: "#E6EEE8",
    overflow: "hidden",
  },
  mapFade: {
    position: "absolute",
    left: 0,
    right: 0,
    bottom: 0,
    height: 42,
  },
  mapNote: {
    position: "absolute",
    top: 12,
    left: 12,
    zIndex: 5,
    backgroundColor: "rgba(255,255,255,0.93)",
    paddingHorizontal: 11,
    paddingVertical: 7,
    borderRadius: 10,
  },
  mapNoteText: {
    fontSize: 11,
    fontWeight: "600",
    color: "#52645A",
  },
  mapOpenBtn: {
    position: "absolute",
    zIndex: 5,
    bottom: 28,
    left: 24,
    right: 24,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 9,
    backgroundColor: "#FFFFFF",
    paddingHorizontal: 21,
    paddingVertical: 14,
    borderRadius: 35,
    shadowColor: "#002D19",
    shadowOpacity: 0.17,
    shadowRadius: 18,
    shadowOffset: { width: 0, height: 5 },
    elevation: 6,
  },
  mapOpenBtnText: {
    fontSize: 14,
    fontWeight: "700",
    color: GREEN,
  },
  mapFallback: {
    flex: 1,
    justifyContent: "center",
  },
  grid: { ...StyleSheet.absoluteFillObject },
  gridH1: {
    position: "absolute",
    left: 0,
    right: 0,
    top: "30%",
    height: 14,
    backgroundColor: "rgba(255,255,255,0.06)",
  },
  gridH2: {
    position: "absolute",
    left: 0,
    right: 0,
    top: "64%",
    height: 10,
    backgroundColor: "rgba(255,255,255,0.05)",
  },
  gridV: {
    position: "absolute",
    top: 0,
    bottom: 0,
    left: "72%",
    width: 12,
    backgroundColor: "rgba(255,255,255,0.05)",
  },
  fallbackBody: {
    flexDirection: "row",
    alignItems: "center",
    gap: 16,
    paddingHorizontal: 22,
    paddingBottom: 16,
  },
  fallbackRail: { width: 22, height: 108, alignItems: "center" },
  fallbackLine: {
    width: 3,
    flex: 1,
    marginVertical: 6,
    borderRadius: 2,
    backgroundColor: "rgba(255,255,255,0.75)",
  },
  fallbackNode: {
    width: 18,
    height: 18,
    borderRadius: 6,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: "rgba(255,255,255,0.16)",
  },
  fallbackDot: {
    width: 8,
    height: 8,
    borderRadius: 4,
    backgroundColor: "#fff",
  },
  fallbackSquare: {
    width: 8,
    height: 8,
    borderRadius: 1,
    backgroundColor: "#FECACA",
  },
  mapFallbackCopy: { flex: 1, minWidth: 0, gap: 6 },
  mapFallbackTitle: {
    fontSize: 20,
    fontWeight: "800",
    color: "#fff",
    letterSpacing: -0.4,
    lineHeight: 24,
  },
  mapFallbackHint: {
    fontSize: 13,
    lineHeight: 18,
    color: "rgba(255,255,255,0.84)",
  },
  mapFallbackCta: {
    alignSelf: "flex-start",
    marginTop: 6,
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    minHeight: 40,
    paddingHorizontal: 12,
    borderRadius: 10,
    backgroundColor: "#fff",
  },
  mapFallbackCtaText: { color: GREEN_DEEP, fontWeight: "800", fontSize: 13 },
  mapBusy: {
    ...StyleSheet.absoluteFillObject,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: "rgba(15,36,28,0.38)",
  },
  attribution: {
    position: "absolute",
    right: 12,
    bottom: 30,
    fontSize: 10,
    color: "rgba(255,255,255,0.95)",
    backgroundColor: "rgba(15,36,28,0.55)",
    paddingHorizontal: 7,
    paddingVertical: 3,
    borderRadius: 6,
    overflow: "hidden",
  },
  sheet: {
    flex: 1,
    minHeight: 0,
    marginTop: -18,
    backgroundColor: "#fff",
    borderTopLeftRadius: 26,
    borderTopRightRadius: 26,
    zIndex: 2,
    shadowColor: "#000",
    shadowOpacity: 0.045,
    shadowRadius: 20,
    shadowOffset: { width: 0, height: -5 },
    elevation: 8,
  },
  sheetScroll: { flex: 1 },
  sheetContent: {
    paddingHorizontal: 21,
    paddingTop: 4,
    paddingBottom: 12,
    gap: 16,
  },
  sheetHead: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 10,
    paddingBottom: 17,
    borderBottomWidth: 1,
    borderBottomColor: BORDER,
  },
  sheetKind: {
    flex: 1,
    minWidth: 0,
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
  },
  sheetKicker: {
    fontSize: 11,
    fontWeight: "800",
    letterSpacing: 1,
    textTransform: "uppercase",
    color: GREEN,
  },
  metrics: {
    flexDirection: "row",
    alignItems: "stretch",
    backgroundColor: GREEN_LIGHT,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: "#D5EBDF",
    overflow: "hidden",
  },
  metric: { flex: 1, paddingVertical: 12, paddingHorizontal: 14, gap: 2 },
  metricValue: {
    fontSize: 22,
    fontWeight: "800",
    color: INK,
    letterSpacing: -0.5,
    fontVariant: ["tabular-nums"],
  },
  metricUnit: {
    fontSize: 11,
    fontWeight: "800",
    letterSpacing: 0.8,
    textTransform: "uppercase",
    color: GREEN,
  },
  metricRule: { width: 1, backgroundColor: "#D5EBDF" },
  route: { flexDirection: "row", gap: 14, marginTop: 6 },
  routeCopy: { flex: 1, gap: 23, minWidth: 0 },
  routeStop: { gap: 3 },
  routeLabel: {
    fontSize: 14,
    fontWeight: "500",
    color: MUTED,
  },
  routeLabelDrop: { color: MUTED },
  swipeWrap: {
    paddingHorizontal: 21,
    paddingTop: 10,
    paddingBottom: 8,
    backgroundColor: "#fff",
    gap: 10,
  },
  swipeTrack: {
    alignSelf: "center",
    height: 59,
    borderRadius: 40,
    backgroundColor: GREEN_DEEP,
    justifyContent: "center",
    overflow: "hidden",
  },
  swipeFill: {
    position: "absolute",
    left: 0,
    top: 0,
    bottom: 0,
    backgroundColor: "#00844E",
  },
  swipeSheen: {
    position: "absolute",
    left: 12,
    right: 12,
    top: 0,
    height: 1,
    backgroundColor: "rgba(255,255,255,0.28)",
  },
  swipeLabel: {
    textAlign: "center",
    fontSize: 16,
    fontWeight: "700",
    color: "#FFFFFF",
    letterSpacing: 0.15,
    paddingHorizontal: 60,
    paddingLeft: 64,
  },
  swipeThumb: {
    position: "absolute",
    left: 4,
    top: 4,
    width: 51,
    height: 51,
    borderRadius: 26,
    backgroundColor: "#fff",
    alignItems: "center",
    justifyContent: "center",
    shadowColor: "#000",
    shadowOpacity: 0.08,
    shadowRadius: 5,
    shadowOffset: { width: 0, height: 2 },
    elevation: 2,
  },
  declineLink: {
    alignSelf: "center",
    paddingVertical: 6,
    minHeight: MIN_TOUCH - 8,
    justifyContent: "center",
  },
  declineLinkText: {
    fontSize: 14,
    fontWeight: "600",
    color: MUTED,
  },
  tabs: {
    flexDirection: "row",
    backgroundColor: "#fff",
    borderTopWidth: 1,
    borderTopColor: BORDER,
    paddingTop: 13,
    paddingHorizontal: 5,
  },
  tab: {
    flex: 1,
    minHeight: MIN_TOUCH + 10,
    alignItems: "center",
    justifyContent: "center",
    gap: 6,
    paddingTop: 0,
    paddingBottom: 6,
  },
  tabIndicator: {
    position: "absolute",
    top: -13,
    width: 28,
    height: 3,
    borderBottomLeftRadius: 3,
    borderBottomRightRadius: 3,
    backgroundColor: GREEN,
  },
  tabIconWell: {
    width: 44,
    height: 28,
    borderRadius: 9,
    alignItems: "center",
    justifyContent: "center",
  },
  tabIconWellOn: { backgroundColor: GREEN_LIGHT },
  tabText: { fontSize: 13, color: "#737B78", fontWeight: "600" },
  tabTextOn: { color: GREEN, fontWeight: "700" },
  modalBackdrop: { flex: 1, backgroundColor: "rgba(15,36,28,0.48)" },
  modalSheet: {
    backgroundColor: "#fff",
    borderTopLeftRadius: 24,
    borderTopRightRadius: 24,
    paddingHorizontal: 16,
    paddingTop: 10,
    gap: 8,
  },
  handle: {
    alignSelf: "center",
    width: 49,
    height: 5,
    borderRadius: 20,
    backgroundColor: "#D0D5D8",
    marginBottom: 4,
  },
  modalTitle: {
    fontSize: 18,
    fontWeight: "800",
    color: INK,
    letterSpacing: -0.3,
    marginBottom: 4,
  },
  zoneOption: {
    minHeight: MIN_TOUCH,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingVertical: 12,
    paddingHorizontal: 12,
    borderRadius: 12,
    borderLeftWidth: 3,
    borderLeftColor: "transparent",
    marginBottom: 4,
  },
  zoneOptionOn: {
    backgroundColor: colors.flexaEmeraldLight,
    borderLeftColor: GREEN,
  },
  zoneOptionText: { fontSize: 15, color: INK, fontWeight: "500" },
});
