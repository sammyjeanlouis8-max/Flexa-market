import { normalizeCountryToIso } from "./internationalBusinessDocs";

/** Analytics-only normalization. Never use aliases to widen staff authorization. */
export function aggregateCountryDistribution(rows: { country: string | null; count: number | string }[]) {
  const counts = new Map<string, number>();
  const names: Record<string, string> = { HT: "Haiti", US: "USA", DO: "Dominican Republic", CA: "Canada" };
  for (const row of rows) {
    const raw = row.country?.trim();
    const code = normalizeCountryToIso(raw);
    const name = code ? names[code] ?? code : raw || "Unknown";
    counts.set(name, (counts.get(name) ?? 0) + Number(row.count));
  }
  const total = [...counts.values()].reduce((a, b) => a + b, 0);
  return [...counts.entries()].map(([country, count]) => ({
    country, count, percent: total > 0 ? Math.round(count * 1000 / total) / 10 : 0,
  })).sort((a, b) => b.count - a.count || a.country.localeCompare(b.country));
}
