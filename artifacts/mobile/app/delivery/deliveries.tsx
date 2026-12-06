import React, { useCallback, useRef, useState } from "react";
import {
  ActivityIndicator,
  Alert,
  Image,
  Linking,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Switch,
  Text,
  useWindowDimensions,
  View,
} from "react-native";
import { Feather } from "@expo/vector-icons";
import { Redirect, useFocusEffect, useRouter } from "expo-router";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { AppHeader } from "@/components/shell/AppHeader";
import { useMarketplace } from "@/context/MarketplaceContext";
import { useAuth } from "@/context/AuthContext";
import { useLanguage } from "@/context/LanguageContext";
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
  preview?: { uri: string; minutes: number; km: number } | null;
};

type Feed = { deliveries: Job[]; activeId?: number };

const ACTIVE = new Set([
  "driver_assigned",
  "arrived_pickup",
  "picked_up",
  "on_the_way",
  "arrived",
]);

const GREEN = "#006b42";
const MIN_TOUCH = Platform.OS === "android" ? 48 : 44;

const stop = (line?: string, city?: string) =>
  [line, city].filter(Boolean).join(", ") || "—";

export default function Deliveries() {
  const { country } = useMarketplace();
  const { token, user, isLoading } = useAuth();
  if (isLoading) {
    return (
      <View style={s.boot}>
        <ActivityIndicator color={GREEN} />
      </View>
    );
  }
  if (country !== "Haiti" || (user?.country && user.country !== "Haiti")) {
    return <Redirect href="/" />;
  }
  if (!token) return <Redirect href="/auth/login" />;
  return <Offers key={user?.id} token={token} />;
}

function Offers({ token }: { token: string }) {
  const router = useRouter();
  const { lang } = useLanguage();
  const t = deliveryCopy(lang);
  const { bottom } = useSafeAreaInsets();
  const { height } = useWindowDimensions();
  const [tab, setTab] = useState(0);
  const [jobs, setJobs] = useState<Job[]>([]);
  const [online, setOnline] = useState(false);
  const [allowed, setAllowed] = useState<boolean | null>(null);
  const [busy, setBusy] = useState(true);
  const [error, setError] = useState(false);
  const [revision, refresh] = useState(0);
  const skip = useRef<number[]>([]);
  const writing = useRef(false);
  const reload = () => refresh((n) => n + 1);

  // ~60% of useful viewport for the satellite map on large phones.
  const mapHeight = Math.max(280, Math.round(height * 0.52));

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
        );
        if (!live) return;
        const ok = app.driver?.status === "active";
        setAllowed(ok);
        if (!ok) return;

        const stats = await apiRequest<{
          driver: { isOnline: boolean; country: string };
        }>("/delivery/driver/stats", { token, signal });
        if (!live) return;
        if (stats.driver.country !== "Haiti") {
          setAllowed(false);
          return;
        }
        setOnline(!!stats.driver.isOnline);

        const path =
          tab === 0
            ? "/delivery/available?preview=satellite&skip=" +
              skip.current.join(",")
            : tab === 1
              ? "/delivery/my"
              : "/driver/delivery-history";
        const feed = await apiRequest<Feed>(path, { token, signal });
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
    }, [token, tab, revision]),
  );

  async function write(id?: number) {
    if (writing.current || busy) return;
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

  const job = jobs[0];
  const preview = tab === 0 ? job?.preview : null;

  return (
    <View style={{ flex: 1, backgroundColor: "#f4f7f5", paddingBottom: bottom }}>
      <AppHeader showBack title={t.title} />
      <ScrollView
        contentContainerStyle={{ flexGrow: 1 }}
        keyboardShouldPersistTaps="handled"
      >
        {allowed ? (
          <View style={s.row}>
            <Pressable
              accessibilityLabel={t.refresh}
              disabled={busy}
              onPress={reload}
              style={s.touch}
            >
              <Feather name="refresh-cw" size={17} color={GREEN} />
              <Text style={s.meta}>{t.refresh}</Text>
            </Pressable>
            <View style={s.touch}>
              <Text style={s.meta}>{online ? t.online : t.offline}</Text>
              <Switch
                accessibilityLabel={t.online}
                disabled={busy}
                value={online}
                onValueChange={() => void write()}
                trackColor={{ true: GREEN, false: "#c5d4cc" }}
              />
            </View>
          </View>
        ) : null}

        {busy ? (
          <ActivityIndicator style={s.center} color={GREEN} />
        ) : error ? (
          <Pressable onPress={reload} style={s.center}>
            <Text style={s.body}>{t.error}</Text>
            <Text style={s.label}>{t.refresh}</Text>
          </Pressable>
        ) : !allowed ? (
          <Pressable
            style={s.center}
            onPress={() => router.push("/driver-apply")}
          >
            <Text style={s.label}>{t.apply}</Text>
          </Pressable>
        ) : !job ? (
          <Text style={[s.center, s.body]}>
            {!online && !tab ? t.offline : t.empty}
          </Text>
        ) : tab !== 0 ? (
          jobs.map((j) => (
            <Pressable
              key={j.id}
              style={s.item}
              onPress={() =>
                router.push(("/delivery/job/" + j.id) as never)
              }
            >
              <Text style={s.label}>
                #{j.id} · {j.pickupCity} → {j.deliveryCity}
              </Text>
              <Text style={s.meta}>
                {j.createdAt
                  ? new Date(j.createdAt).toLocaleDateString()
                  : ""}{" "}
                ›
              </Text>
            </Pressable>
          ))
        ) : (
          <>
            <View style={[s.mapShell, { height: mapHeight }]}>
              {preview ? (
                <Image
                  accessibilityLabel={t.map}
                  source={{ uri: preview.uri }}
                  resizeMode="cover"
                  style={StyleSheet.absoluteFillObject}
                />
              ) : (
                <View style={s.mapFallback}>
                  <Feather name="map" size={28} color="#7a9186" />
                  <Text style={s.body}>{t.missing}</Text>
                </View>
              )}
              <Text style={s.attribution}>{t.attribution}</Text>
            </View>

            <View style={s.card}>
              <Text style={s.offerEyebrow}>{t.offer}</Text>
              <View style={s.between}>
                <Text style={s.title}>
                  <Feather name="package" size={18} color={GREEN} /> {t.parcel}
                </Text>
                <Text style={s.price}>
                  {job.earningsHtg == null
                    ? "—"
                    : formatHtg(job.earningsHtg)}
                </Text>
              </View>
              <Text style={s.address}>
                🟢  {stop(job.pickupAddress, job.pickupCity)}
              </Text>
              <Text style={s.address}>
                📍  {stop(job.deliveryAddress, job.deliveryCity)}
              </Text>
              {preview ? (
                <Text style={s.meta}>
                  ≈ {preview.km} km · {preview.minutes} min
                </Text>
              ) : null}
              {!!job.pickupAddress && !!job.deliveryAddress ? (
                <Pressable
                  style={s.touch}
                  onPress={() => {
                    const point = (a?: string, c?: string) =>
                      encodeURIComponent(stop(a, c) + ", Haiti");
                    void Linking.openURL(
                      "https://www.google.com/maps/dir/?api=1&travelmode=driving&origin=" +
                        point(job.pickupAddress, job.pickupCity) +
                        "&destination=" +
                        point(job.deliveryAddress, job.deliveryCity),
                    ).catch(() => Alert.alert(t.missing));
                  }}
                >
                  <Text style={s.label}>{t.map} ↗</Text>
                </Pressable>
              ) : null}
              <View style={s.actions}>
                <Pressable
                  style={[s.button, s.decline]}
                  onPress={() => void decline(job.id)}
                >
                  <Text style={{ color: "#ba2032", fontWeight: "700" }}>
                    ✕ {t.decline}
                  </Text>
                </Pressable>
                <Pressable
                  testID={"driver-accept-" + job.id}
                  style={[s.button, s.accept]}
                  onPress={() => void write(job.id)}
                >
                  <Text style={{ color: "white", fontWeight: "700" }}>
                    ✓ {t.accept}
                  </Text>
                </Pressable>
              </View>
            </View>
          </>
        )}
      </ScrollView>

      {allowed ? (
        <View style={s.tabs}>
          {t.tabs.map((name, i) => (
            <Pressable
              key={name}
              disabled={busy}
              accessibilityRole="tab"
              accessibilityState={{ selected: tab === i }}
              style={s.tab}
              onPress={() => {
                setJobs([]);
                setTab(i);
                reload();
              }}
            >
              <Feather
                name={i === 0 ? "package" : i === 1 ? "truck" : "clock"}
                size={18}
                color={i === tab ? GREEN : "#555"}
              />
              <Text
                style={{
                  fontSize: 12,
                  color: i === tab ? GREEN : "#555",
                  fontWeight: i === tab ? "700" : "500",
                }}
              >
                {name}
              </Text>
            </Pressable>
          ))}
        </View>
      ) : null}
    </View>
  );
}

const s = StyleSheet.create({
  boot: { flex: 1, alignItems: "center", justifyContent: "center" },
  row: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    paddingHorizontal: 14,
    paddingVertical: 6,
    backgroundColor: "white",
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderColor: "#dee8e3",
  },
  between: {
    flexDirection: "row",
    justifyContent: "space-between",
    flexWrap: "wrap",
    alignItems: "center",
    gap: 8,
  },
  item: {
    padding: 16,
    gap: 7,
    backgroundColor: "white",
    borderTopWidth: StyleSheet.hairlineWidth,
    borderColor: "#dee8e3",
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
  },
  center: {
    flex: 1,
    textAlign: "center",
    alignItems: "center",
    justifyContent: "center",
    padding: 32,
  },
  touch: {
    flexDirection: "row",
    minHeight: MIN_TOUCH,
    alignItems: "center",
    gap: 6,
  },
  label: { fontSize: 13, fontWeight: "600", color: GREEN },
  meta: { fontSize: 13, color: "#3d5a4d" },
  body: { fontSize: 14, color: "#3d5a4d", textAlign: "center" },
  title: { fontSize: 16, fontWeight: "700", color: "#06432f" },
  price: { fontSize: 18, fontWeight: "800", color: "#06432f" },
  address: { fontSize: 13.5, color: "#1a3328", lineHeight: 20 },
  offerEyebrow: {
    fontSize: 12,
    fontWeight: "700",
    color: GREEN,
    textTransform: "uppercase",
    letterSpacing: 0.4,
  },
  mapShell: {
    width: "100%",
    backgroundColor: "#1a2e24",
    overflow: "hidden",
  },
  mapFallback: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    gap: 10,
    backgroundColor: "#e8f0eb",
  },
  attribution: {
    position: "absolute",
    right: 8,
    bottom: 8,
    fontSize: 10,
    color: "rgba(255,255,255,0.92)",
    backgroundColor: "rgba(0,0,0,0.45)",
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: 4,
    overflow: "hidden",
  },
  card: {
    marginHorizontal: 12,
    marginTop: -18,
    marginBottom: 16,
    padding: 16,
    gap: 8,
    backgroundColor: "white",
    borderRadius: 16,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: "#dee8e3",
    shadowColor: "#06432f",
    shadowOpacity: 0.08,
    shadowRadius: 10,
    shadowOffset: { width: 0, height: 4 },
    elevation: 3,
  },
  actions: {
    flexDirection: "row",
    justifyContent: "center",
    gap: 12,
    marginTop: 6,
  },
  button: {
    minHeight: MIN_TOUCH,
    paddingHorizontal: 18,
    borderRadius: 22,
    borderWidth: 1,
    justifyContent: "center",
    alignItems: "center",
  },
  decline: { borderColor: "#ba2032", backgroundColor: "white" },
  accept: { borderColor: GREEN, backgroundColor: GREEN },
  tabs: {
    flexDirection: "row",
    borderTopWidth: StyleSheet.hairlineWidth,
    borderColor: "#dee8e3",
    backgroundColor: "white",
  },
  tab: {
    flex: 1,
    minHeight: MIN_TOUCH,
    alignItems: "center",
    justifyContent: "center",
    gap: 2,
    paddingVertical: 6,
  },
});
