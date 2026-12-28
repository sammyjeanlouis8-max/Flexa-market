import { useMemo } from "react";
import { Link, useSearch } from "wouter";
import { useTranslation } from "react-i18next";
import { AutopartsPageGate } from "@/components/autoparts/AutopartsPageGate";
import { AutopartsEmpty, AutopartsShell } from "@/components/autoparts/AutopartsShell";

/**
 * Unified scan results landing — prefers query-string payload from Smart Scan.
 * Does not invent matches; empty when no API payload was passed.
 */
export default function AutopartsScanResultsPage() {
  const { t } = useTranslation();
  const search = useSearch();
  const params = useMemo(() => new URLSearchParams(search), [search]);
  const mode = params.get("mode") || "manual";
  const query = params.get("q") || params.get("code") || "";
  const raw = params.get("matches");

  let matches: Array<{ title: string; href?: string; subtitle?: string }> = [];
  if (raw) {
    try {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed)) matches = parsed;
    } catch {
      matches = [];
    }
  }

  return (
    <AutopartsPageGate>
      <AutopartsShell
        title={t("autoparts.scanResults", { defaultValue: "Résultats Smart Scan" })}
        subtitle={
          query
            ? `${mode}: ${query}`
            : t("autoparts.scanResultsSub", { defaultValue: "Résultats du scan." })
        }
      >
        {matches.length === 0 ? (
          <AutopartsEmpty
            title={t("autoparts.noScanMatches", { defaultValue: "Aucun résultat" })}
            body={t("autoparts.noScanMatchesBody", {
              defaultValue: "Aucun produit trouvé. Réessayez avec une photo, un code-barres ou une saisie manuelle.",
            })}
            action={
              <Link
                href="/smart-scan"
                className="rounded-full bg-[hsl(152,45%,32%)] px-4 py-2 text-xs font-bold text-white"
              >
                {t("autoparts.smartScan", { defaultValue: "Smart Scan" })}
              </Link>
            }
          />
        ) : (
          <div className="space-y-2">
            {matches.map((m, idx) => (
              <Link
                key={`${m.title}-${idx}`}
                href={m.href || "/autoparts/categories"}
                className="block rounded-xl border border-[hsl(152,20%,88%)] bg-white p-3"
              >
                <p className="text-sm font-bold">{m.title}</p>
                {m.subtitle && <p className="text-xs text-muted-foreground">{m.subtitle}</p>}
              </Link>
            ))}
          </div>
        )}
      </AutopartsShell>
    </AutopartsPageGate>
  );
}
