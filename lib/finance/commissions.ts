export type Rule = {
  scope: string;
  label: string;
  version: number;
  bps: number | null;
  enabled: boolean;
};
export const metrics = [
  ["sales", "Lavant", "#e6f8ec"],
  ["commission", "Komisyon", "#dcf8ee"],
  ["fee", "Frè Stripe", "#e6f1ff"],
  ["refunds", "Ranbousman", "#ffe9eb"],
  ["seller", "Montan vandè", "#f0eaff"],
] as const;
type Metric = (typeof metrics)[number][0];
export type Sale = Record<Metric, number | null> & {
  module: string;
  id: number;
  date: string;
  status: string;
  bps: number | null;
};
export type Report = {
  rules: Rule[];
  transactions: Sale[];
  more: boolean;
  history: (Omit<Rule, "label"> & { actor: number; changed_at: string })[];
};
export const note =
  "Règ aktif yo aplike sèlman sou nouvo tranzaksyon. Lè w dezaktive yon ranplasman, tarif orijinal la retounen.";
export const caption =
  "Market ak Beauty · USD · Total paj sa a anvan ranbousman. Tirè vle di done yo poko disponib.";
export const money = (n: number | null) =>
  n == null ? "—" : "$" + (n / 100).toFixed(2);
export function total(rows: Sale[], key: Metric) {
  if (!rows.length || rows.some((row) => row[key] == null)) return "—";
  return money(rows.reduce((sum, row) => sum + (row[key] ?? 0), 0));
}
export function parseRate(value: string) {
  const normalized = value.trim().replace(",", ".");
  if (!/^\d{1,3}(\.\d{1,2})?$/.test(normalized) || Number(normalized) > 100)
    return null;
  return Math.round(Number(normalized) * 100);
}
export const rate = (bps: number | null) =>
  bps === null ? "" : String(bps / 100);
