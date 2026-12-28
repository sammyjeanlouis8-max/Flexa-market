/**
 * Interactive geo targeting map (OSM tiles via Leaflet CDN — no API key).
 * Supports markers, draggable pin, radius circle (1–50 km), and polygon draw.
 */
import { useEffect, useId, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { cn } from "@/lib/utils";
import type { GeoPlace } from "@/lib/geoPlaces";

type MapTool = "radius" | "polygon";

type Props = {
  places: GeoPlace[];
  radiusKm: number;
  onRadiusChange: (km: number) => void;
  /** When user drops a pin / finishes a polygon, append a manual place. */
  onAddManualPlace?: (place: GeoPlace) => void;
  className?: string;
  country?: string;
};

type LatLng = { lat: number; lng: number };

const HAITI_CENTER: LatLng = { lat: 18.5392, lng: -72.335 };
const LEAFLET_CSS = "https://unpkg.com/leaflet@1.9.4/dist/leaflet.css";
const LEAFLET_JS = "https://unpkg.com/leaflet@1.9.4/dist/leaflet.js";

let leafletPromise: Promise<any> | null = null;

function loadLeaflet(): Promise<any> {
  if (typeof window === "undefined") return Promise.reject(new Error("ssr"));
  const w = window as any;
  if (w.L) return Promise.resolve(w.L);
  if (leafletPromise) return leafletPromise;
  leafletPromise = new Promise((resolve, reject) => {
    if (!document.querySelector(`link[href="${LEAFLET_CSS}"]`)) {
      const link = document.createElement("link");
      link.rel = "stylesheet";
      link.href = LEAFLET_CSS;
      document.head.appendChild(link);
    }
    const existing = document.querySelector(`script[src="${LEAFLET_JS}"]`) as HTMLScriptElement | null;
    if (existing) {
      existing.addEventListener("load", () => resolve(w.L));
      existing.addEventListener("error", reject);
      if (w.L) resolve(w.L);
      return;
    }
    const script = document.createElement("script");
    script.src = LEAFLET_JS;
    script.async = true;
    script.onload = () => resolve(w.L);
    script.onerror = reject;
    document.head.appendChild(script);
  });
  return leafletPromise;
}

function centroidOf(places: GeoPlace[]): LatLng {
  const withCoords = places.filter((p) => p.lat != null && p.lng != null);
  if (!withCoords.length) return HAITI_CENTER;
  const lat = withCoords.reduce((s, p) => s + (p.lat as number), 0) / withCoords.length;
  const lng = withCoords.reduce((s, p) => s + (p.lng as number), 0) / withCoords.length;
  return { lat, lng };
}

export function GeoTargetingMap({
  places,
  radiusKm,
  onRadiusChange,
  onAddManualPlace,
  className,
  country = "Haiti",
}: Props) {
  const { t } = useTranslation();
  const mapId = useId().replace(/:/g, "");
  const mapEl = useRef<HTMLDivElement>(null);
  const mapRef = useRef<any>(null);
  const markersRef = useRef<any[]>([]);
  const circleRef = useRef<any>(null);
  const polygonRef = useRef<any>(null);
  const pinRef = useRef<any>(null);
  const drawPts = useRef<LatLng[]>([]);
  const [tool, setTool] = useState<MapTool>("radius");
  const [ready, setReady] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    loadLeaflet()
      .then((L) => {
        if (cancelled || !mapEl.current || mapRef.current) return;
        const center = centroidOf(places);
        const map = L.map(mapEl.current, {
          zoomControl: true,
          attributionControl: true,
        }).setView([center.lat, center.lng], 11);
        L.tileLayer("https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png", {
          maxZoom: 18,
          attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>',
        }).addTo(map);
        mapRef.current = map;
        setReady(true);
      })
      .catch(() => {
        if (!cancelled) setError("Map unavailable");
      });
    return () => {
      cancelled = true;
      if (mapRef.current) {
        mapRef.current.remove();
        mapRef.current = null;
      }
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Sync markers / circle / pin when places or radius change.
  useEffect(() => {
    const L = (window as any).L;
    const map = mapRef.current;
    if (!L || !map || !ready) return;

    for (const m of markersRef.current) m.remove();
    markersRef.current = [];
    if (circleRef.current) {
      circleRef.current.remove();
      circleRef.current = null;
    }

    const withCoords = places.filter((p) => p.lat != null && p.lng != null);
    for (const p of withCoords) {
      const marker = L.marker([p.lat, p.lng], { title: p.displayName || p.name }).addTo(map);
      marker.bindPopup(p.displayName || p.name);
      markersRef.current.push(marker);
      if (p.polygon && p.polygon.length >= 3) {
        const latlngs = p.polygon.map(([lng, lat]) => [lat, lng]);
        const poly = L.polygon(latlngs, {
          color: "#16A34A",
          weight: 2,
          fillOpacity: 0.15,
        }).addTo(map);
        markersRef.current.push(poly);
      }
    }

    const center = centroidOf(places);
    if (tool === "radius" && withCoords.length > 0) {
      circleRef.current = L.circle([center.lat, center.lng], {
        radius: Math.max(1, radiusKm) * 1000,
        color: "#16A34A",
        fillColor: "#16A34A",
        fillOpacity: 0.12,
        weight: 2,
      }).addTo(map);
    }

    if (withCoords.length > 0) {
      const bounds = L.latLngBounds(withCoords.map((p) => [p.lat, p.lng]));
      map.fitBounds(bounds.pad(0.35));
    } else if (country === "Haiti") {
      map.setView([HAITI_CENTER.lat, HAITI_CENTER.lng], 10);
    }
  }, [places, radiusKm, ready, tool, country]);

  // Draggable pin + polygon click handlers.
  useEffect(() => {
    const L = (window as any).L;
    const map = mapRef.current;
    if (!L || !map || !ready) return;

    if (pinRef.current) {
      pinRef.current.remove();
      pinRef.current = null;
    }
    if (polygonRef.current) {
      polygonRef.current.remove();
      polygonRef.current = null;
    }
    drawPts.current = [];

    const onClick = (e: any) => {
      const { lat, lng } = e.latlng;
      if (tool === "radius") {
        if (pinRef.current) pinRef.current.setLatLng([lat, lng]);
        else {
          pinRef.current = L.marker([lat, lng], { draggable: true, title: "Pin" }).addTo(map);
          pinRef.current.on("dragend", () => {
            const pos = pinRef.current.getLatLng();
            commitPin(pos.lat, pos.lng);
          });
        }
        commitPin(lat, lng);
      } else {
        drawPts.current.push({ lat, lng });
        if (polygonRef.current) polygonRef.current.remove();
        if (drawPts.current.length >= 2) {
          polygonRef.current = L.polygon(
            drawPts.current.map((p) => [p.lat, p.lng]),
            { color: "#16A34A", weight: 2, fillOpacity: 0.18, dashArray: "4 4" },
          ).addTo(map);
        } else {
          polygonRef.current = L.circleMarker([lat, lng], {
            radius: 5,
            color: "#16A34A",
          }).addTo(map);
        }
      }
    };

    const commitPin = (lat: number, lng: number) => {
      if (!onAddManualPlace) return;
      onAddManualPlace({
        id: `manual:pin:${lat.toFixed(5)},${lng.toFixed(5)}`,
        name: t("boost.droppedPin", { defaultValue: "Dropped pin" }),
        displayName: t("boost.droppedPinNear", {
          defaultValue: "Pin near {{lat}}, {{lng}}",
          lat: lat.toFixed(3),
          lng: lng.toFixed(3),
        }),
        kind: "other",
        country,
        lat,
        lng,
        radiusKm,
        provider: "manual",
      });
    };

    map.on("click", onClick);
    return () => {
      map.off("click", onClick);
    };
  }, [tool, ready, onAddManualPlace, country, radiusKm, t]);

  const finishPolygon = () => {
    if (drawPts.current.length < 3 || !onAddManualPlace) return;
    const ring: [number, number][] = drawPts.current.map((p) => [p.lng, p.lat]);
    // close ring
    const first = ring[0];
    const last = ring[ring.length - 1];
    if (first[0] !== last[0] || first[1] !== last[1]) ring.push([...first] as [number, number]);
    const lat =
      drawPts.current.reduce((s, p) => s + p.lat, 0) / drawPts.current.length;
    const lng =
      drawPts.current.reduce((s, p) => s + p.lng, 0) / drawPts.current.length;
    onAddManualPlace({
      id: `manual:poly:${Date.now()}`,
      name: t("boost.customArea", { defaultValue: "Custom area" }),
      displayName: t("boost.customAreaNear", {
        defaultValue: "Custom polygon ({{n}} points)",
        n: drawPts.current.length,
      }),
      kind: "other",
      country,
      lat,
      lng,
      polygon: ring,
      provider: "manual",
    });
    drawPts.current = [];
    if (polygonRef.current) {
      polygonRef.current.remove();
      polygonRef.current = null;
    }
  };

  return (
    <div className={cn("geo-map", className)} data-testid="boost-geo-targeting-map">
      <div className="geo-map-tools" role="tablist">
        <button
          type="button"
          className={cn("geo-map-tool", tool === "radius" && "on")}
          onClick={() => setTool("radius")}
          data-testid="boost-map-tool-radius"
        >
          {t("boost.radiusTool", { defaultValue: "Radius" })}
        </button>
        <button
          type="button"
          className={cn("geo-map-tool", tool === "polygon" && "on")}
          onClick={() => setTool("polygon")}
          data-testid="boost-map-tool-polygon"
        >
          {t("boost.drawArea", { defaultValue: "Draw area" })}
        </button>
        {tool === "polygon" ? (
          <button
            type="button"
            className="geo-map-tool accent"
            onClick={finishPolygon}
            data-testid="boost-map-finish-polygon"
          >
            {t("boost.finishPolygon", { defaultValue: "Finish polygon" })}
          </button>
        ) : null}
      </div>
      <div
        id={`geo-map-${mapId}`}
        ref={mapEl}
        className="geo-map-canvas"
        role="application"
        aria-label={t("boost.mapAria", { defaultValue: "Audience targeting map" })}
      />
      {error ? <p className="geo-map-error">{error}</p> : null}
      <p className="geo-map-hint">
        {tool === "radius"
          ? t("boost.mapRadiusHint", {
              defaultValue: "Tap the map to drop a pin. Drag to adjust. Radius {{km}} km.",
              km: radiusKm,
            })
          : t("boost.mapPolygonHint", {
              defaultValue: "Tap to add polygon vertices, then Finish polygon.",
            })}
      </p>
    </div>
  );
}
