/** Customer-facing dish availability: days + start/end times. */

export type DishAvailabilityFields = {
  availableFrom?: string | null;
  availableUntil?: string | null;
  recurringWeekdays?: number[] | null;
  availableWeekdays?: number[] | null;
};

const DAY_LABELS: Record<string, string[]> = {
  ht: ["Dim", "Len", "Mad", "Mèk", "Jed", "Van", "Sam"],
  fr: ["Dim", "Lun", "Mar", "Mer", "Jeu", "Ven", "Sam"],
  en: ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"],
  es: ["Dom", "Lun", "Mar", "Mié", "Jue", "Vie", "Sáb"],
};

const EVERY_DAY: Record<string, string> = {
  ht: "Chak jou",
  fr: "Tous les jours",
  en: "Every day",
  es: "Todos los días",
};

export function formatAvailableDays(
  weekdays: number[] | null | undefined,
  lang = "fr",
  openWeekdays?: number[] | null,
): string {
  const labels = DAY_LABELS[lang] || DAY_LABELS.fr;
  const selected = Array.isArray(weekdays)
    ? [...new Set(weekdays.map(Number).filter((n) => n >= 0 && n <= 6))].sort((a, b) => a - b)
    : [];
  if (selected.length) return selected.map((day) => labels[day]).join(", ");
  const open = Array.isArray(openWeekdays)
    ? [...new Set(openWeekdays.map(Number).filter((n) => n >= 0 && n <= 6))].sort((a, b) => a - b)
    : [];
  if (open.length && open.length < 7) return open.map((day) => labels[day]).join(", ");
  return EVERY_DAY[lang] || EVERY_DAY.fr;
}

export function formatDishAvailabilityLine(
  item: DishAvailabilityFields,
  lang = "fr",
  openWeekdays?: number[] | null,
): string {
  const days = formatAvailableDays(
    item.availableWeekdays?.length ? item.availableWeekdays : item.recurringWeekdays,
    lang,
    openWeekdays,
  );
  const from = String(item.availableFrom || "").trim();
  const until = String(item.availableUntil || "").trim();
  const window = from && until ? `${from} – ${until}` : from || until;
  return [days, window].filter(Boolean).join(" · ");
}

export const WEEKDAY_CHOICES = [
  { id: 1, ht: "Len", fr: "Lun", en: "Mon", es: "Lun" },
  { id: 2, ht: "Mad", fr: "Mar", en: "Tue", es: "Mar" },
  { id: 3, ht: "Mèk", fr: "Mer", en: "Wed", es: "Mié" },
  { id: 4, ht: "Jed", fr: "Jeu", en: "Thu", es: "Jue" },
  { id: 5, ht: "Van", fr: "Ven", en: "Fri", es: "Vie" },
  { id: 6, ht: "Sam", fr: "Sam", en: "Sat", es: "Sáb" },
  { id: 0, ht: "Dim", fr: "Dim", en: "Sun", es: "Dom" },
] as const;
