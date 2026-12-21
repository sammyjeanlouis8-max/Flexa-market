// Only daily stock records can be purchased. A retained snapshot is for browsing
// while a failed refresh is awaiting a valid server response.
type Entry = {
  id: number;
  catalogOnly?: boolean;
  paused?: boolean;
  soldOut: boolean;
  orderableNow?: boolean;
  acceptsReservations?: boolean;
};

export function mayUseDish(
  dish: Entry,
  mode: "order" | "reserve",
  service: { fresh: boolean; open: boolean; reservations?: boolean },
) {
  if (
    !service.fresh ||
    !Number.isSafeInteger(dish.id) ||
    dish.id <= 0 ||
    dish.catalogOnly ||
    dish.soldOut ||
    dish.paused
  )
    return false;
  return mode === "order"
    ? service.open && dish.orderableNow === true
    : service.reservations === true && dish.acceptsReservations === true;
}

export function accessRevoked(error: unknown) {
  return [401, 403, 404].includes(
    (error as { status?: number } | null)?.status ?? 0,
  );
}

export function movePhoto(photos: string[], index: number, to: number) {
  if (to < 0 || index < 0 || to >= photos.length || index >= photos.length)
    return photos;
  const next = photos.slice();
  next.splice(to, 0, ...next.splice(index, 1));
  return next;
}

// Calendar arithmetic stays in the restaurant's civil day, even across DST.
export function menuCalendar(zone?: string, now = new Date()) {
  const today = new Intl.DateTimeFormat("sv-SE", {
    timeZone: zone || "America/Port-au-Prince",
  }).format(now);
  return Array.from({ length: 7 }, (_, offset) => {
    const day = new Date(today + "T12:00:00Z");
    day.setUTCDate(day.getUTCDate() + offset);
    return day.toISOString().slice(0, 10);
  });
}

export function displayMenuDate(date: string, language: string) {
  return new Intl.DateTimeFormat(language === "ht" ? "fr-HT" : language, {
    timeZone: "UTC", day: "numeric", month: "short",
  }).format(new Date(date + "T12:00:00Z"));
}

export function servingHours(dish: {availableFrom?: string; availableUntil?: string}) {
  return dish.availableFrom && dish.availableUntil
    ? dish.availableFrom.slice(0, 5) + " – " + dish.availableUntil.slice(0, 5)
    : "";
}
