import { normalizeVin } from "./nhtsaVpic";

/** On updates, omitted fields stay unchanged. Blank optional fields clear their values. */
export function garageFields(body: Record<string, unknown>, creating: boolean) {
  if (!body || typeof body !== "object" || Array.isArray(body)) {
    return { error: "Invalid vehicle data" } as const;
  }
  const fields: { make?: string; model?: string; year?: number | null; vin?: string | null } = {};
  for (const key of ["make", "model"] as const) {
    if (!creating && !(key in body)) continue;
    const value = body[key];
    if (typeof value !== "string" || !value.trim()) {
      return { error: "make and model are required" } as const;
    }
    fields[key] = value.trim().slice(0, 80);
  }
  if ("vin" in body) {
    const raw = body.vin ?? "";
    const vin = typeof raw === "string" ? normalizeVin(raw) : null;
    if (typeof raw !== "string" || (raw.trim() && !vin)) {
      return { error: "Enter a valid 17-character VIN" } as const;
    }
    fields.vin = vin;
  }
  if ("year" in body) {
    const raw = typeof body.year === "string" ? body.year.trim() : body.year;
    if (raw != null && raw !== "" && typeof raw !== "number" &&
        (typeof raw !== "string" || !/^\d{4}$/.test(raw))) {
      return { error: "Invalid vehicle year" } as const;
    }
    const year = raw == null || raw === "" ? null : Number(raw);
    if (year !== null && (!Number.isInteger(year) || year < 1886 || year > new Date().getFullYear() + 1)) {
      return { error: "Invalid vehicle year" } as const;
    }
    fields.year = year;
  }
  return { fields } as const;
}
