import { useEffect, useMemo, useState } from "react";
import { Link, useSearch } from "wouter";
import { useTranslation } from "react-i18next";
import { MapPin } from "lucide-react";
import { useAuth } from "@/contexts/auth";
import { formatPrice } from "@/lib/currency";

type MapListing = {
  id: number;
  title: string;
  price?: number;
  currency?: string;
  city?: string | null;
  country?: string | null;
  latitude?: number | null;
  longitude?: number | null;
  distanceKm?: number | null;
};

export default function MarketMapPage() {
  const { t } = useTranslation();
  const { user, token } = useAuth();
  const search = useSearch();
  const qs = useMemo(
    () => new URLSearchParams(search.startsWith("?") ? search.slice(1) : search),
    [search],
  );
  const country = qs.get("country") || user?.country || "";
  const [rows, setRows] = useState<MapListing[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(false);

  useEffect(() => {
    let cancelled = false;
    if (!country.trim()) {
      setRows([]);
      setLoading(false);
      setError(false);
      return;
    }
    setLoading(true);
    const params = new URLSearchParams({
      country,
      scope: "nearby",
      limit: "48",
    });
    fetch(`/api/listings?${params}`, {
      headers: token ? { Authorization: `Bearer ${token}` } : {},
    })
      .then(async (r) => {
        if (!r.ok) throw new Error("fail");
        return r.json();
      })
      .then((data) => {
        if (cancelled) return;
        const list = Array.isArray(data?.listings) ? (data.listings as MapListing[]) : [];
        setRows(
          list.filter(
            (l) =>
              l.latitude != null &&
              l.longitude != null &&
              Number.isFinite(Number(l.latitude)) &&
              Number.isFinite(Number(l.longitude)),
          ),
        );
        setError(false);
      })
      .catch(() => {
        if (!cancelled) {
          setRows([]);
          setError(true);
        }
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [country, token]);

  return (
    <div className="mx-auto max-w-lg px-4 py-6 space-y-3" data-testid="market-map-page">
      <div>
        <h1 className="text-xl font-black text-foreground">
          {t("market.mapTitle", { defaultValue: "Map" })}
        </h1>
        <p className="text-sm text-muted-foreground mt-1">
          {t("market.mapHint", {
            defaultValue: "Listings with GPS coordinates near you.",
          })}
        </p>
      </div>
      {!country.trim() ? (
        <p className="text-sm text-muted-foreground">
          {t("market.mapCountryRequired", {
            defaultValue: "Set your country to browse the map.",
          })}
        </p>
      ) : loading ? (
        <p className="text-sm text-muted-foreground">
          {t("common.loading", { defaultValue: "Loading…" })}
        </p>
      ) : error ? (
        <p className="text-sm text-destructive">
          {t("market.mapLoadError", { defaultValue: "Could not load listings" })}
        </p>
      ) : rows.length === 0 ? (
        <p className="text-sm text-muted-foreground">
          {t("market.mapEmpty", { defaultValue: "No mapped listings nearby yet." })}
        </p>
      ) : (
        <div className="space-y-2">
          {rows.map((l) => (
            <Link
              key={l.id}
              href={`/listings/${l.id}`}
              className="flex items-start gap-2 rounded-xl border border-[hsl(152,20%,88%)] bg-white p-3"
              data-testid={`market-map-listing-${l.id}`}
            >
              <MapPin className="mt-0.5 h-4 w-4 shrink-0 text-orange-600" />
              <div className="min-w-0">
                <p className="text-sm font-bold truncate">{l.title}</p>
                <p className="text-xs text-muted-foreground">
                  {l.distanceKm != null ? `${Number(l.distanceKm).toFixed(1)} km · ` : ""}
                  {l.city || l.country || ""}
                  {l.price != null
                    ? ` · ${formatPrice(Number(l.price), l.country || country, l.currency || "USD")}`
                    : ""}
                </p>
                <p className="text-[11px] text-muted-foreground tabular-nums">
                  {Number(l.latitude).toFixed(4)}, {Number(l.longitude).toFixed(4)}
                </p>
              </div>
            </Link>
          ))}
        </div>
      )}
    </div>
  );
}
