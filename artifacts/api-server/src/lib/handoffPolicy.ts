// Business days use the marketplace local clock, preserving the hour across DST.
export function dueAt(delivered: Date, zone: string, holidays: string[] = []) {
  const formatter = new Intl.DateTimeFormat("en-CA", {
    hourCycle: "h23",
    timeZone: zone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
  });
  function wall(date: Date) {
    const f = Object.fromEntries(
      formatter.formatToParts(date).map((p) => [p.type, Number(p.value)]),
    );
    return Date.UTC(
      f.year!,
      f.month! - 1,
      f.day!,
      f.hour!,
      f.minute!,
      f.second!,
      date.getUTCMilliseconds(),
    );
  }
  const target = new Date(wall(delivered));
  for (let left = 5; left; ) {
    target.setUTCDate(target.getUTCDate() + 1);
    if (
      target.getUTCDay() % 6 &&
      !holidays.includes(target.toISOString().slice(0, 10))
    )
      left--;
  }
  let t = target.getTime();
  for (let i = 0; i < 3; i++) t += target.getTime() - wall(new Date(t));
  return new Date(t);
}
export function dueForCountry(delivered: Date, country: string) {
  const zones: Record<string, string> = {
    Haiti: "America/Port-au-Prince",
    "Dominican Republic": "America/Santo_Domingo",
    USA: "America/New_York",
    "United States": "America/New_York",
  };
  const holidays = (process.env.DELIVERY_HOLIDAYS ?? "")
    .split(",")
    .filter((d) => d.startsWith(country + "="))
    .map((d) => d.slice(country.length + 1));
  return dueAt(delivered, zones[country] ?? "UTC", holidays);
}
export function permitsFm(country: unknown, destination?: unknown) {
  return (
    country === "Haiti" &&
    (!destination || ["Haiti", "HT"].includes(String(destination).trim()))
  );
}
export function checkDelivery(
  listing: {
    country?: string | null;
    deliveryMethod?: string | null;
    shippingCost?: number | null;
  },
  method: string | null,
  destination?: unknown,
) {
  if (
    ["motorcycle", "car", "bus"].includes(method ?? "") &&
    !permitsFm(listing.country, destination)
  )
    throw Error("Flexa drivers operate only in Haiti.");
  if (method === "pickup") return null;
  if (listing.deliveryMethod === "self_delivery") {
    if (method !== "self_delivery")
      throw Error("Please choose delivery by the seller.");
    const fee = listing.shippingCost ?? 0;
    if (!Number.isFinite(fee) || fee < 0) throw Error("Invalid delivery fee");
    return Math.round(fee * 100) / 100;
  }
  if (method === "self_delivery") throw Error("Seller delivery unavailable");
  return null;
}
export function validateProof(data: {
  building: boolean;
  door: boolean;
  hidden: boolean;
  place: string;
  note: string;
  authorized: boolean;
}) {
  return (
    data.authorized &&
    data.door &&
    (data.building || (data.hidden && !!data.note.trim())) &&
    ["front", "left", "right", "other"].includes(data.place) &&
    (data.place !== "other" || !!data.note.trim())
  );
}
export function canFollowUp(rating: number, ratedAt: Date | null, now: Date) {
  return (
    rating >= 4 &&
    rating <= 5 &&
    !!ratedAt &&
    now.getTime() >= ratedAt.getTime() + 86400000
  );
}
export function payoutReady(
  h: {
    delivered_at: Date | null;
    release_at: Date | null;
    final_at: Date | null;
    claim: string | null;
  },
  now: Date,
) {
  return (
    !!h.delivered_at &&
    h.delivered_at <= now &&
    (!h.claim || h.claim === "dismissed") &&
    (!!h.final_at || (!!h.release_at && h.release_at <= now))
  );
}
export function addressKey(a: (string | null | undefined)[]) {
  // Keep apartment punctuation and all address parts. Never use proximity as a match.
  return JSON.stringify(
    a.map((x) =>
      (x ?? "").normalize("NFC").trim().toLowerCase().replace(/\s+/g, " "),
    ),
  );
}

export function handoffFields(
  method: string | null,
  body: Record<string, unknown>,
) {
  if (method !== "self_delivery") return {};
  return {
    handoffDoor: body.doorstep === true,
    handoffUnit:
      typeof body.unit === "string" ? body.unit.trim().slice(0, 40) : null,
    handoffInstructions:
      typeof body.instructions === "string"
        ? body.instructions.trim().slice(0, 320)
        : null,
  };
}
