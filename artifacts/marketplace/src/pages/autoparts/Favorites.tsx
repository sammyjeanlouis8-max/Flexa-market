import { useEffect, useState } from "react";
import { Link } from "wouter";
import { useTranslation } from "react-i18next";
import { AutopartsPageGate } from "@/components/autoparts/AutopartsPageGate";
import { AutopartsEmpty, AutopartsShell } from "@/components/autoparts/AutopartsShell";
import { fetchAutopartsFavorites, type AutopartsStore } from "@/lib/autopartsApi";

export default function AutopartsFavoritesPage() {
  return (
    <AutopartsPageGate requireAuth>
      <AutopartsShell title="Favorites">
        <Body />
      </AutopartsShell>
    </AutopartsPageGate>
  );
}

function Body() {
  const { t } = useTranslation();
  const [rows, setRows] = useState<AutopartsStore[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(false);

  useEffect(() => {
    let cancelled = false;
    fetchAutopartsFavorites()
      .then((list) => {
        if (!cancelled) {
          setRows(list);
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
  }, []);

  if (loading) {
    return <p className="text-sm text-muted-foreground">{t("common.loading", { defaultValue: "Loading…" })}</p>;
  }
  if (error) {
    return <AutopartsEmpty title={t("autoparts.loadError", { defaultValue: "Could not load" })} body="" />;
  }
  if (rows.length === 0) {
    return (
      <AutopartsEmpty
        title={t("autoparts.emptyFavoritesTitle", { defaultValue: "No favorites yet" })}
        body={t("autoparts.emptyFavoritesBody", {
          defaultValue: "Heart a store to find it here later.",
        })}
        action={
          <Link href="/autoparts/stores" className="text-sm font-semibold text-[hsl(152,45%,35%)]">
            {t("autoparts.tabStores", { defaultValue: "Stores" })}
          </Link>
        }
      />
    );
  }

  return (
    <div className="space-y-2">
      {rows.map((s) => (
        <Link
          key={s.id}
          href={`/autoparts/store/${s.id}`}
          className="block rounded-xl border border-[hsl(152,20%,88%)] bg-white p-3"
        >
          <p className="text-sm font-bold">{s.name}</p>
          <p className="text-xs text-muted-foreground">
            {s.city}, {s.country}
            {s.avgRating ? ` · ★ ${s.avgRating.toFixed(1)}` : ""}
          </p>
        </Link>
      ))}
    </div>
  );
}
