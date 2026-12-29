import { useFocusEffect, useRouter } from "expo-router";
import React, { useCallback, useMemo, useState } from "react";
import {
  ActivityIndicator,
  Linking,
  Pressable,
  StyleSheet,
  Text,
  View,
} from "react-native";
import { WholesaleGate } from "@/components/wholesale/WholesaleGate";
import { useLanguage } from "@/context/LanguageContext";
import { WholesaleShell } from "@/components/wholesale/WholesaleShell";
import { useAuth } from "@/context/AuthContext";
import { useMarketplace } from "@/context/MarketplaceContext";
import {
  fetchWarehouseMapPins,
  fetchWarehouses,
  type WholesaleMapPin,
  type WholesaleWarehouse,
} from "@/lib/wholesaleApi";
import { wholesaleTheme as T } from "@/lib/wholesaleTheme";
import { useScreenText } from "@/hooks/useScreenText";
import { RetryError } from "@/components/RetryError";

/** Native depot map surface — GPS list + system Maps deep links (no WebView). */
export default function WholesaleMapScreen() {
  const tr = useScreenText();
  const { t } = useLanguage();
  const { token, user } = useAuth();
  const { country: marketCountry } = useMarketplace();
  const router = useRouter();
  const [rows, setRows] = useState<WholesaleWarehouse[]>([]);
  const [pins, setPins] = useState<WholesaleMapPin[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const country = user?.country || marketCountry || "";

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      if (!country) {
        setError(tr("Set your profile country to see warehouses on the map."));
        setRows([]);
        setPins([]);
        setLoading(false);
        return;
      }
      const [list, mapPins] = await Promise.all([
        fetchWarehouses({ verified: true, country, limit: 100 }, { token }),
        fetchWarehouseMapPins({ country }, { token }),
      ]);
      setRows(list);
      setPins(mapPins);
    } catch (e: any) {
      setError(e?.message || tr("Could not load. Try again."));
    } finally {
      setLoading(false);
    }
  }, [token, country]);

  useFocusEffect(
    useCallback(() => {
      void load();
    }, [load]),
  );

  const pinById = useMemo(() => {
    const m = new Map<number, WholesaleMapPin>();
    for (const p of pins) m.set(p.id, p);
    return m;
  }, [pins]);

  const bounds = useMemo(() => {
    if (pins.length === 0) return null;
    const lats = pins.map((w) => w.latitude);
    const lngs = pins.map((w) => w.longitude);
    return {
      minLat: Math.min(...lats),
      maxLat: Math.max(...lats),
      minLng: Math.min(...lngs),
      maxLng: Math.max(...lngs),
    };
  }, [pins]);

  const openMapsForPin = (pin: WholesaleMapPin) => {
    void Linking.openURL(
      `https://www.google.com/maps/search/?api=1&query=${pin.latitude},${pin.longitude}`,
    );
  };

  const openMaps = (w: WholesaleWarehouse) => {
    const pin = pinById.get(w.id);
    if (pin) {
      openMapsForPin(pin);
      return;
    }
    const q = encodeURIComponent(`${w.address || w.name}, ${w.city}, ${w.country}`);
    void Linking.openURL(`https://www.google.com/maps/search/?api=1&query=${q}`);
  };

  const openAll = () => {
    if (!bounds) return;
    const midLat = (bounds.minLat + bounds.maxLat) / 2;
    const midLng = (bounds.minLng + bounds.maxLng) / 2;
    void Linking.openURL(`https://www.google.com/maps/search/?api=1&query=${midLat},${midLng}`);
  };

  const approxCount = pins.filter((p) => p.approximate).length;
  const gpsCount = pins.length - approxCount;

  return (
    <WholesaleGate>
      <WholesaleShell
        title={t("wholesale_titleWarehouseMap") || "Warehouse map"}
        subtitle={`Native depot map · ${country || tr("your country")}`}
        scroll
      >
        {loading ? (
          <ActivityIndicator color={T.accent} />
        ) : error ? (
          <RetryError message={error} onRetry={() => load()} />
        ) : rows.length === 0 ? (
          <Text style={styles.empty}>
            {tr("No verified warehouses in")} {country || tr("your country")} yet.
          </Text>
        ) : (
          <View style={styles.wrap}>
            <View style={styles.mapPlane} testID="wholesale-native-map">
              <Text style={styles.mapTitle}>{tr("Depot coverage")}</Text>
              <Text style={styles.mapMeta}>
                {pins.length} {tr("map pins")}
                {gpsCount > 0 || approxCount > 0
                  ? ` · ${gpsCount} GPS · ${approxCount} city area`
                  : ""}
              </Text>
              {bounds ? (
                <>
                  <View style={styles.plot}>
                    {pins.map((w) => {
                      const left =
                        bounds.maxLng === bounds.minLng
                          ? 50
                          : ((w.longitude - bounds.minLng) / (bounds.maxLng - bounds.minLng)) * 100;
                      const top =
                        bounds.maxLat === bounds.minLat
                          ? 50
                          : ((bounds.maxLat - w.latitude) / (bounds.maxLat - bounds.minLat)) * 100;
                      return (
                        <Pressable accessibilityRole="button" accessibilityLabel={tr("Open map")}
                          testID="auto-map-6a5ba65b"
                          key={w.id}
                          style={[
                            styles.pin,
                            {
                              left: `${Math.min(94, Math.max(2, left))}%`,
                              top: `${Math.min(88, Math.max(4, top))}%`,
                            },
                          ]}
                          onPress={() => openMapsForPin(w)}
                        />
                      );
                    })}
                  </View>
                  <Pressable testID="auto-map-fc27f282" style={styles.openAll} onPress={openAll}>
                    <Text style={styles.openAllText}>{tr("Open region in Maps")}</Text>
                  </Pressable>
                </>
              ) : (
                <Text style={styles.mapMeta}>
                  {tr("No map coordinates for these depots yet.")}
                </Text>
              )}
            </View>
            <View style={styles.list}>
              {rows.map((w) => {
                const pin = pinById.get(w.id);
                return (
                  <Pressable
                    testID="auto-map-f6ec4929"
                    key={w.id}
                    style={styles.card}
                    onPress={() => openMaps(w)}
                  >
                    <Text style={styles.title}>{w.name}</Text>
                    <Text style={styles.meta}>
                      {w.city}, {w.country}
                    </Text>
                    <Text style={styles.coords}>
                      {pin
                        ? `${pin.latitude.toFixed(3)}, ${pin.longitude.toFixed(3)}${
                            pin.approximate ? " · city area" : ""
                          } · Open in Maps`
                        : tr("Address directions · Open in Maps")}
                    </Text>
                    <Pressable
                      testID="auto-map-7625c264"
                      onPress={() => router.push(`/wholesale/stores/${w.sellerId}`)}
                    >
                      <Text style={styles.link}>{tr("View store")}</Text>
                    </Pressable>
                  </Pressable>
                );
              })}
            </View>
          </View>
        )}
      </WholesaleShell>
    </WholesaleGate>
  );
}

const styles = StyleSheet.create({
  wrap: { gap: 14 },
  mapPlane: {
    backgroundColor: T.forest,
    borderRadius: 16,
    padding: 14,
    minHeight: 200,
    overflow: "hidden",
  },
  mapTitle: { color: T.white, fontWeight: "800", fontSize: 16 },
  mapMeta: { color: "rgba(255,255,255,0.75)", marginTop: 4, fontSize: 12 },
  plot: {
    marginTop: 12,
    height: 140,
    borderRadius: 12,
    backgroundColor: "rgba(255,255,255,0.12)",
    position: "relative",
  },
  pin: {
    position: "absolute",
    width: 12,
    height: 12,
    borderRadius: 6,
    backgroundColor: T.accent,
    borderWidth: 2,
    borderColor: T.white,
    marginLeft: -6,
    marginTop: -6,
  },
  openAll: {
    marginTop: 12,
    alignSelf: "flex-start",
    backgroundColor: T.white,
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 10,
  },
  openAllText: { color: T.forest, fontWeight: "800", fontSize: 12 },
  list: { gap: 10 },
  card: {
    backgroundColor: T.white,
    borderRadius: 12,
    padding: 14,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: T.line,
    gap: 4,
  },
  title: { fontSize: 15, fontWeight: "800", color: T.ink },
  meta: { fontSize: 13, color: T.muted },
  coords: { fontSize: 12, color: T.accent, fontWeight: "600" },
  link: { marginTop: 4, color: T.accent, fontWeight: "700" },
  empty: { color: T.muted, fontSize: 14 },
  error: { color: T.danger, fontWeight: "700" },
});
