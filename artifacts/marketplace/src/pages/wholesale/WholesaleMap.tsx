import { useEffect, useMemo, useState } from "react";
import { Link, useSearch } from "wouter";
import { useTranslation } from "react-i18next";
import { MapPin } from "lucide-react";
import { useAuth } from "@/contexts/auth";
import { WholesalePageGate } from "@/components/wholesale/WholesalePageGate";
import { WholesaleShell } from "@/components/wholesale/WholesaleShell";
import {
  fetchWarehouseMapPins,
  fetchWarehouses,
  type WholesaleMapPin,
  type WholesaleWarehouse,
} from "@/lib/wholesaleApi";

export default function WholesaleMap() {
  return (
    <WholesalePageGate requireAuth={false}>
      <WholesaleShell title="Map">
        <MapBody />
      </WholesaleShell>
    </WholesalePageGate>
  );
}

function MapBody() {
  const { t } = useTranslation();
  const { user } = useAuth();
  const search = useSearch();
  const qs = useMemo(
    () => new URLSearchParams(search.startsWith("?") ? search.slice(1) : search),
    [search],
  );
  const country = qs.get("country") || user?.country || "";
  const [rows, setRows] = useState<WholesaleWarehouse[]>([]);
  const [pins, setPins] = useState<WholesaleMapPin[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(false);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    Promise.all([
      fetchWarehouses({ country: country || undefined, verified: true }),
      fetchWarehouseMapPins({ country: country || undefined }),
    ])
      .then(([warehouses, mapPins]) => {
        if (!cancelled) {
          setRows(warehouses || []);
          setPins(mapPins || []);
          setError(false);
        }
      })
      .catch(() => {
        if (!cancelled) {
          setRows([]);
          setPins([]);
          setError(true);
        }
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [country]);

  const bounds = useMemo(() => {
    if (pins.length === 0) return null;
    const lats = pins.map((p) => p.latitude);
    const lngs = pins.map((p) => p.longitude);
    return {
      minLat: Math.min(...lats),
      maxLat: Math.max(...lats),
      minLng: Math.min(...lngs),
      maxLng: Math.max(...lngs),
    };
  }, [pins]);

  return (
    <div className="space-y-3">
      <p className="text-sm text-muted-foreground">
        {t("wholesale.mapHint", {
          defaultValue: "Verified warehouses on the map for your country.",
        })}
      </p>
      {loading ? (
        <p className="text-sm text-muted-foreground">{t("common.loading", { defaultValue: "Loading…" })}</p>
      ) : error ? (
        <p className="text-sm text-destructive">{t("wholesale.loadError", { defaultValue: "Could not load" })}</p>
      ) : pins.length === 0 && rows.length === 0 ? (
        <p className="text-sm text-muted-foreground">
          {t("wholesale.mapEmpty", { defaultValue: "No mapped warehouses yet." })}
        </p>
      ) : (
        <div className="space-y-3">
          {bounds && (
            <div
              className="relative min-h-[200px] overflow-hidden rounded-2xl bg-[#005C40] p-4 text-white"
              data-testid="wholesale-web-map"
            >
              <p className="text-sm font-extrabold">Depot coverage</p>
              <p className="mt-1 text-xs text-white/75">
                {pins.length} map pins
                {pins.some((p) => p.approximate) ? " · city-area pins when GPS is private" : ""}
              </p>
              <div className="relative mt-3 h-36 rounded-xl bg-white/10">
                {pins.map((p) => {
                  const left =
                    bounds.maxLng === bounds.minLng
                      ? 50
                      : ((p.longitude - bounds.minLng) / (bounds.maxLng - bounds.minLng)) * 100;
                  const top =
                    bounds.maxLat === bounds.minLat
                      ? 50
                      : ((bounds.maxLat - p.latitude) / (bounds.maxLat - bounds.minLat)) * 100;
                  return (
                    <Link
                      key={p.id}
                      href={`/wholesale/stores/${p.sellerId}`}
                      className="absolute h-3 w-3 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-white bg-[#7CFFB2]"
                      style={{
                        left: `${Math.min(94, Math.max(2, left))}%`,
                        top: `${Math.min(88, Math.max(4, top))}%`,
                      }}
                      title={p.name}
                    />
                  );
                })}
              </div>
            </div>
          )}
          <div className="space-y-2">
            {(pins.length ? pins : rows).map((s) => (
              <Link
                key={s.id}
                href={`/wholesale/stores/${s.sellerId}`}
                className="flex items-start gap-2 rounded-xl border border-[#CBE7DA] bg-white p-3 dark:bg-[hsl(152,16%,12%)]"
              >
                <MapPin className="mt-0.5 h-4 w-4 shrink-0 text-[hsl(152,45%,35%)]" />
                <div>
                  <p className="text-sm font-bold">{s.name}</p>
                  <p className="text-xs text-muted-foreground">
                    {s.city}
                    {"latitude" in s && typeof s.latitude === "number"
                      ? ` · ${s.latitude.toFixed(3)}, ${Number(s.longitude).toFixed(3)}${
                          "approximate" in s && s.approximate ? " · city area" : ""
                        }`
                      : ""}
                  </p>
                </div>
              </Link>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
