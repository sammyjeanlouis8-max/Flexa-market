/**
 * Professional Boost Video audience targeting — Places autocomplete, chips,
 * radius 1–50 km, interactive OSM map (WebView), optional polygon draw.
 */
import { Feather } from "@expo/vector-icons";
import React, { useEffect, useMemo, useRef, useState } from "react";
import {
  ActivityIndicator,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";
import { WebView } from "react-native-webview";
import colors from "@/constants/colors";
import { getApiBase } from "@/lib/api";
import {
  collapseOverlappingPlaces,
  fetchLocationSuggestions,
  type GeoPlace,
} from "@/lib/geoPlaces";

type Props = {
  country: string;
  token: string | null;
  places: GeoPlace[];
  onPlacesChange: (places: GeoPlace[]) => void;
  radiusKm: number;
  onRadiusChange: (km: number) => void;
  nationwide: boolean;
  onNationwideChange: (v: boolean) => void;
};

const RADIUS_PRESETS = [1, 5, 10, 25, 50] as const;

function mapHtml(places: GeoPlace[], radiusKm: number, country: string): string {
  const pts = places
    .filter((p) => p.lat != null && p.lng != null)
    .map((p) => ({
      lat: p.lat,
      lng: p.lng,
      name: p.name,
      polygon: p.polygon || null,
    }));
  const center =
    pts.length > 0
      ? {
          lat: pts.reduce((s, p) => s + (p.lat as number), 0) / pts.length,
          lng: pts.reduce((s, p) => s + (p.lng as number), 0) / pts.length,
        }
      : country === "Haiti"
        ? { lat: 18.5392, lng: -72.335 }
        : { lat: 18.5, lng: -72.3 };
  return `<!DOCTYPE html>
<html><head>
<meta name="viewport" content="width=device-width, initial-scale=1, maximum-scale=1"/>
<link rel="stylesheet" href="https://unpkg.com/leaflet@1.9.4/dist/leaflet.css"/>
<style>
  html,body,#m{margin:0;height:100%;background:#f1f5f9}
  .bar{position:absolute;z-index:1000;left:8px;top:8px;display:flex;gap:6px}
  .bar button{border:0;border-radius:999px;padding:6px 10px;font:700 11px system-ui;background:#fff;color:#166534;box-shadow:0 1px 4px rgba(0,0,0,.15)}
  .bar button.on{background:#16a34a;color:#fff}
</style>
</head><body>
<div class="bar">
  <button id="r" class="on">Radius</button>
  <button id="p">Polygon</button>
  <button id="f" style="display:none">Finish</button>
</div>
<div id="m"></div>
<script src="https://unpkg.com/leaflet@1.9.4/dist/leaflet.js"></script>
<script>
  const places = ${JSON.stringify(pts)};
  const radiusKm = ${Math.max(1, Math.min(50, radiusKm))};
  let tool = 'radius';
  let draw = [];
  let polyLayer = null;
  const map = L.map('m').setView([${center.lat}, ${center.lng}], 11);
  L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
    maxZoom: 18,
    attribution: '© OpenStreetMap'
  }).addTo(map);
  const group = [];
  places.forEach(p => {
    const m = L.marker([p.lat, p.lng]).addTo(map).bindPopup(p.name);
    group.push(m);
    if (p.polygon && p.polygon.length >= 3) {
      L.polygon(p.polygon.map(x => [x[1], x[0]]), {color:'#16a34a', weight:2, fillOpacity:0.15}).addTo(map);
    }
  });
  let circle = null;
  if (places.length) {
    circle = L.circle([${center.lat}, ${center.lng}], {
      radius: radiusKm * 1000, color:'#16a34a', fillColor:'#16a34a', fillOpacity:0.12, weight:2
    }).addTo(map);
    if (group.length) map.fitBounds(L.featureGroup(group).getBounds().pad(0.35));
  }
  let pin = null;
  function post(msg){ window.ReactNativeWebView && window.ReactNativeWebView.postMessage(JSON.stringify(msg)); }
  document.getElementById('r').onclick = () => {
    tool='radius'; draw=[]; document.getElementById('r').className='on';
    document.getElementById('p').className=''; document.getElementById('f').style.display='none';
  };
  document.getElementById('p').onclick = () => {
    tool='polygon'; draw=[]; document.getElementById('p').className='on';
    document.getElementById('r').className=''; document.getElementById('f').style.display='inline-block';
  };
  document.getElementById('f').onclick = () => {
    if (draw.length < 3) return;
    const ring = draw.map(d => [d.lng, d.lat]);
    ring.push([draw[0].lng, draw[0].lat]);
    const lat = draw.reduce((s,d)=>s+d.lat,0)/draw.length;
    const lng = draw.reduce((s,d)=>s+d.lng,0)/draw.length;
    post({ type:'polygon', lat, lng, polygon: ring });
    draw=[]; if (polyLayer) { map.removeLayer(polyLayer); polyLayer=null; }
  };
  map.on('click', (e) => {
    const {lat,lng} = e.latlng;
    if (tool === 'radius') {
      if (pin) pin.setLatLng([lat,lng]); else pin = L.marker([lat,lng],{draggable:true}).addTo(map);
      pin.on('dragend', () => {
        const p = pin.getLatLng();
        post({ type:'pin', lat:p.lat, lng:p.lng });
      });
      post({ type:'pin', lat, lng });
    } else {
      draw.push({lat,lng});
      if (polyLayer) map.removeLayer(polyLayer);
      if (draw.length >= 2) polyLayer = L.polygon(draw.map(d=>[d.lat,d.lng]), {color:'#16a34a', dashArray:'4 4', fillOpacity:0.15}).addTo(map);
      else polyLayer = L.circleMarker([lat,lng],{radius:5,color:'#16a34a'}).addTo(map);
    }
  });
</script>
</body></html>`;
}

export function BoostAudienceTargeting({
  country,
  token,
  places,
  onPlacesChange,
  radiusKm,
  onRadiusChange,
  nationwide,
  onNationwideChange,
}: Props) {
  const [query, setQuery] = useState("");
  const [loading, setLoading] = useState(false);
  const [suggestions, setSuggestions] = useState<GeoPlace[]>([]);
  const abortRef = useRef<AbortController | null>(null);
  const baseUrl = getApiBase();
  const radius = Math.min(50, Math.max(1, Math.round(radiusKm) || 10));

  useEffect(() => {
    const q = query.trim();
    // Facebook-style typeahead: suggest from the first character.
    if (q.length < 1 || nationwide) {
      setSuggestions([]);
      setLoading(false);
      return;
    }
    const timer = setTimeout(async () => {
      abortRef.current?.abort();
      const ac = new AbortController();
      abortRef.current = ac;
      setLoading(true);
      try {
        const results = await fetchLocationSuggestions({
          q,
          country,
          token,
          baseUrl,
          limit: 12,
          signal: ac.signal,
        });
        if (!ac.signal.aborted) {
          const ids = new Set(places.map((p) => p.id));
          setSuggestions(results.filter((r) => !ids.has(r.id)));
        }
      } catch {
        if (!ac.signal.aborted) setSuggestions([]);
      } finally {
        if (!ac.signal.aborted) setLoading(false);
      }
    }, 180);
    return () => {
      clearTimeout(timer);
      abortRef.current?.abort();
    };
  }, [query, country, token, places, nationwide, baseUrl]);

  const html = useMemo(
    () => mapHtml(places, radius, country),
    [places, radius, country],
  );

  const addPlace = (p: GeoPlace) => {
    onNationwideChange(false);
    onPlacesChange(collapseOverlappingPlaces([...places, { ...p, radiusKm: radius }]));
    setQuery("");
    setSuggestions([]);
  };

  const removePlace = (id: string) => {
    onPlacesChange(places.filter((p) => p.id !== id));
  };

  const onMapMessage = (raw: string) => {
    try {
      const msg = JSON.parse(raw) as {
        type: string;
        lat: number;
        lng: number;
        polygon?: [number, number][];
      };
      if (msg.type === "pin") {
        addPlace({
          id: `manual:pin:${msg.lat.toFixed(5)},${msg.lng.toFixed(5)}`,
          name: "Dropped pin",
          displayName: `Pin ${msg.lat.toFixed(3)}, ${msg.lng.toFixed(3)}`,
          kind: "other",
          country,
          lat: msg.lat,
          lng: msg.lng,
          radiusKm: radius,
          provider: "manual",
        });
      } else if (msg.type === "polygon" && msg.polygon) {
        addPlace({
          id: `manual:poly:${Date.now()}`,
          name: "Custom area",
          displayName: `Custom polygon (${msg.polygon.length} pts)`,
          kind: "other",
          country,
          lat: msg.lat,
          lng: msg.lng,
          polygon: msg.polygon,
          provider: "manual",
        });
      }
    } catch {
      // ignore
    }
  };

  return (
    <View style={styles.wrap} testID="boost-audience-targeting">
      <Text style={styles.title}>Audience targeting</Text>
      <Text style={styles.sub}>Choose where your promotional video will appear.</Text>

      <Text style={styles.label}>Country</Text>
      <View style={styles.countryRow}>
        <Feather name="globe" size={16} color={colors.flexaGreen} />
        <Text style={styles.countryText}>{country}</Text>
        <Text style={styles.countryHint}>Eligibility</Text>
      </View>

      <View style={styles.modeRow}>
        <Pressable
          style={[styles.modeChip, nationwide && styles.modeChipOn]}
          onPress={() => {
            onNationwideChange(true);
            onPlacesChange([]);
          }}
          testID="boost-audience-nationwide"
        >
          <Text style={[styles.modeText, nationwide && styles.modeTextOn]}>Nationwide</Text>
        </Pressable>
        <Pressable
          style={[styles.modeChip, !nationwide && styles.modeChipOn]}
          onPress={() => onNationwideChange(false)}
          testID="boost-audience-local"
        >
          <Text style={[styles.modeText, !nationwide && styles.modeTextOn]}>Local targeting</Text>
        </Pressable>
      </View>

      {!nationwide ? (
        <>
          <Text style={styles.label}>Include locations</Text>
          <Text style={styles.hint}>
            Type a zone (Jérémie, Delmas, West…). Tap to add several, tap × to remove before submit.
          </Text>
          {places.length > 0 ? (
            <View style={styles.chipBlock}>
              <View style={styles.chipHeader}>
                <Text style={styles.chipHeaderText}>
                  Included ({places.length})
                </Text>
                <Pressable onPress={() => onPlacesChange([])} testID="boost-clear-locations">
                  <Text style={styles.clearAll}>Clear all</Text>
                </Pressable>
              </View>
              <View style={styles.chipWrap} testID="boost-selected-chips">
                {places.map((p) => (
                  <Pressable
                    key={p.id}
                    style={styles.chip}
                    onPress={() => removePlace(p.id)}
                    accessibilityLabel={`Remove ${p.name}`}
                  >
                    <View style={{ flexShrink: 1 }}>
                      <Text style={styles.chipText} numberOfLines={1}>
                        {p.name}
                      </Text>
                      {p.state || p.displayName ? (
                        <Text style={styles.chipSub} numberOfLines={1}>
                          {p.state || p.displayName}
                        </Text>
                      ) : null}
                    </View>
                    <Feather name="x" size={12} color="#166534" />
                  </Pressable>
                ))}
              </View>
            </View>
          ) : null}

          <View style={styles.searchRow}>
            <Feather name="search" size={16} color="#94A3B8" />
            <TextInput
              style={styles.searchInput}
              value={query}
              onChangeText={setQuery}
              placeholder="Type a city, commune, or region…"
              placeholderTextColor="#94A3B8"
              autoCorrect={false}
              testID="boost-location-search"
            />
            {loading ? <ActivityIndicator size="small" color={colors.flexaGreen} /> : null}
          </View>
          {suggestions.length > 0 ? (
            <View style={styles.suggestBox} testID="boost-location-suggestions">
              {suggestions.map((s) => (
                <Pressable
                  key={s.id}
                  style={styles.suggestRow}
                  onPress={() => addPlace(s)}
                >
                  <Feather name="map-pin" size={14} color={colors.flexaGreen} />
                  <View style={{ flex: 1 }}>
                    <Text style={styles.suggestName}>{s.name}</Text>
                    <Text style={styles.suggestSub} numberOfLines={1}>
                      {s.displayName}
                      {s.kind ? ` · ${s.kind}` : ""}
                    </Text>
                  </View>
                  <Text style={styles.addHint}>Add</Text>
                </Pressable>
              ))}
            </View>
          ) : query.trim().length >= 1 && !loading ? (
            <Text style={styles.hint}>No matching locations in {country}</Text>
          ) : null}

          <View style={styles.mapBox} testID="boost-geo-map">
            <WebView
              originWhitelist={["*"]}
              source={{ html }}
              style={styles.map}
              onMessage={(e) => onMapMessage(e.nativeEvent.data)}
              javaScriptEnabled
              domStorageEnabled
              setSupportMultipleWindows={false}
            />
          </View>

          <View style={styles.radiusHeader}>
            <Text style={styles.label}>Target radius</Text>
            <Text style={styles.radiusValue}>{radius} km</Text>
          </View>
          <View style={styles.chipWrap}>
            {RADIUS_PRESETS.map((r) => (
              <Pressable
                key={r}
                style={[styles.chip, radius === r && styles.chipOn]}
                onPress={() => onRadiusChange(r)}
              >
                <Text style={[styles.chipText, radius === r && styles.chipTextOn]}>{r} km</Text>
              </Pressable>
            ))}
          </View>
          <View style={styles.sliderTrack}>
            {[1, 10, 20, 30, 40, 50].map((tick) => (
              <Pressable
                key={tick}
                style={[styles.sliderTick, radius >= tick && styles.sliderTickOn]}
                onPress={() => onRadiusChange(tick)}
              />
            ))}
          </View>
          <View style={styles.sliderLabels}>
            <Text style={styles.tickLabel}>1 km</Text>
            <Text style={styles.tickLabel}>25 km</Text>
            <Text style={styles.tickLabel}>50 km</Text>
          </View>

          <View style={styles.footer}>
            <Feather name="map-pin" size={14} color={colors.flexaGreen} />
            <Text style={styles.footerText}>
              {places.length} selected location{places.length === 1 ? "" : "s"}
            </Text>
          </View>
        </>
      ) : (
        <Text style={styles.hint}>
          Nationwide delivers across your eligible campaign country ({country}).
        </Text>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: {
    borderWidth: 1,
    borderColor: "#E2E8F0",
    borderRadius: 16,
    padding: 14,
    backgroundColor: "#fff",
    gap: 8,
  },
  title: { fontSize: 17, fontWeight: "800", color: "#0F172A" },
  sub: { fontSize: 12, color: "#64748B", marginBottom: 4 },
  label: { fontSize: 12, fontWeight: "700", color: "#334155", marginTop: 4 },
  countryRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    borderWidth: 1,
    borderColor: "#E2E8F0",
    borderRadius: 12,
    paddingHorizontal: 12,
    paddingVertical: 10,
    backgroundColor: "#FAFAFA",
  },
  countryText: { fontWeight: "700", color: "#0F172A", flex: 1 },
  countryHint: { fontSize: 11, color: "#94A3B8" },
  hint: { fontSize: 11, color: "#64748B", lineHeight: 15, marginBottom: 2 },
  chipBlock: { gap: 6 },
  chipHeader: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
  },
  chipHeaderText: { fontSize: 12, fontWeight: "700", color: "#64748B" },
  clearAll: { fontSize: 12, fontWeight: "700", color: colors.flexaGreen },
  chipSub: { fontSize: 10, color: "#64748B", maxWidth: 140 },
  addHint: {
    fontSize: 10,
    fontWeight: "800",
    color: colors.flexaGreen,
    textTransform: "uppercase",
  },
  modeRow: { flexDirection: "row", gap: 8, marginTop: 4 },
  modeChip: {
    flex: 1,
    borderWidth: 1,
    borderColor: "#E2E8F0",
    borderRadius: 999,
    paddingVertical: 8,
    alignItems: "center",
    backgroundColor: "#F8FAFC",
  },
  modeChipOn: { backgroundColor: "#DCFCE7", borderColor: "#86EFAC" },
  modeText: { fontSize: 12, fontWeight: "700", color: "#64748B" },
  modeTextOn: { color: "#166534" },
  searchRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    borderWidth: 1.5,
    borderColor: "#E2E8F0",
    borderRadius: 12,
    paddingHorizontal: 12,
    paddingVertical: 8,
  },
  searchInput: { flex: 1, fontSize: 14, color: "#0F172A", padding: 0 },
  suggestBox: {
    borderWidth: 1,
    borderColor: "#E2E8F0",
    borderRadius: 12,
    overflow: "hidden",
  },
  suggestRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    paddingHorizontal: 12,
    paddingVertical: 10,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: "#E2E8F0",
  },
  suggestName: { fontSize: 13, fontWeight: "700", color: "#0F172A" },
  suggestSub: { fontSize: 11, color: "#64748B" },
  chipWrap: { flexDirection: "row", flexWrap: "wrap", gap: 6 },
  chip: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
    backgroundColor: "#DCFCE7",
    borderRadius: 999,
    paddingHorizontal: 10,
    paddingVertical: 6,
  },
  chipOn: { backgroundColor: colors.flexaGreen },
  chipText: { fontSize: 12, fontWeight: "700", color: "#166534" },
  chipTextOn: { color: "#fff" },
  mapBox: {
    height: 220,
    borderRadius: 12,
    overflow: "hidden",
    borderWidth: 1,
    borderColor: "#E2E8F0",
  },
  map: { flex: 1, backgroundColor: "#F1F5F9" },
  radiusHeader: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
  },
  radiusValue: { fontSize: 14, fontWeight: "800", color: "#15803D" },
  sliderTrack: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    height: 10,
    backgroundColor: "#E2E8F0",
    borderRadius: 999,
    paddingHorizontal: 2,
  },
  sliderTick: {
    width: 14,
    height: 14,
    borderRadius: 7,
    backgroundColor: "#CBD5E1",
  },
  sliderTickOn: { backgroundColor: colors.flexaGreen },
  sliderLabels: {
    flexDirection: "row",
    justifyContent: "space-between",
  },
  tickLabel: { fontSize: 10, color: "#94A3B8" },
  footer: { flexDirection: "row", alignItems: "center", gap: 6, marginTop: 4 },
  footerText: { fontSize: 13, fontWeight: "700", color: "#166534" },
});
