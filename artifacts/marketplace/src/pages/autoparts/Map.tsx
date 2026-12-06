import { useEffect, useMemo, useState } from "react";
import { Link, useSearch } from "wouter";
import { useTranslation } from "react-i18next";
import { MapPin } from "lucide-react";
import { useAuth } from "@/contexts/auth";
import { AutopartsPageGate } from "@/components/autoparts/AutopartsPageGate";
import { AutopartsShell } from "@/components/autoparts/AutopartsShell";
import { fetchAutopartsStores, type AutopartsStore } from "@/lib/autopartsApi";

export default function AutopartsMapPage() {
  return (
    <AutopartsPageGate>
      <AutopartsShell title="Map">
        <MapBody />
      </AutopartsShell>
    </AutopartsPageGate>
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
  const [rows, setRows] = useState<AutopartsStore[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(false);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    fetchAutopartsStores({ country: country || undefined, limit: 48 })
      .then((res) => {
        if (!cancelled) {
          setRows(res.stores || []);
          setError(false);
        }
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
  }, [country]);

  const withCoords = rows.filter((s) => s.latitude != null && s.longitude != null);

  return (
    <div className="space-y-3">
      <p className="text-sm text-muted-foreground">
        {t("autoparts.mapHint", {
          defaultValue: "Stores with GPS coordinates in your country.",
        })}
      </p>
      {loading ? (
        <p className="text-sm text-muted-foreground">{t("common.loading", { defaultValue: "Loading…" })}</p>
      ) : error ? (
        <p className="text-sm text-destructive">{t("autoparts.loadError", { defaultValue: "Could not load" })}</p>
      ) : withCoords.length === 0 ? (
        <p className="text-sm text-muted-foreground">
          {t("autoparts.mapEmpty", { defaultValue: "No mapped stores yet." })}
        </p>
      ) : (
        <div className="space-y-2">
          {withCoords.map((s) => (
            <Link
              key={s.id}
              href={`/autoparts/store/${s.id}`}
              className="flex items-start gap-2 rounded-xl border border-[hsl(152,20%,88%)] bg-white p-3"
            >
              <MapPin className="mt-0.5 h-4 w-4 shrink-0 text-[hsl(152,45%,35%)]" />
              <div>
                <p className="text-sm font-bold">{s.name}</p>
                <p className="text-xs text-muted-foreground">
                  {s.city} · {s.latitude?.toFixed(4)}, {s.longitude?.toFixed(4)}
                </p>
              </div>
            </Link>
          ))}
        </div>
      )}
    </div>
  );
}
