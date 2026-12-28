/**
 * NHTSA vPIC proxy helpers for Flexa Autoparts vehicle pickers.
 * Proxies public data only — never invents OEM part numbers or fitment.
 */

const VPIC_BASE = "https://vpic.nhtsa.dot.gov/api/vehicles";

const DEFAULT_TTL_MS = 6 * 60 * 60 * 1000; // 6 hours
const MAKES_TTL_MS = 24 * 60 * 60 * 1000;
const YEARS_TTL_MS = 24 * 60 * 60 * 1000;

type CacheEntry<T> = { expiresAt: number; value: T };

const memoryCache = new Map<string, CacheEntry<unknown>>();

export function cacheGet<T>(key: string): T | null {
  const hit = memoryCache.get(key);
  if (!hit) return null;
  if (Date.now() > hit.expiresAt) {
    memoryCache.delete(key);
    return null;
  }
  return hit.value as T;
}

export function cacheSet<T>(key: string, value: T, ttlMs = DEFAULT_TTL_MS): void {
  memoryCache.set(key, { value, expiresAt: Date.now() + ttlMs });
}

/** Test helper — clear in-memory cache between assertions. */
export function cacheClear(): void {
  memoryCache.clear();
}

export type VehicleMake = { id: number | null; name: string };
export type VehicleModel = { id: number | null; name: string };
export type VehicleTrim = { name: string };

type VpicResultRow = Record<string, unknown>;

async function fetchVpicJson(pathAndQuery: string): Promise<{ Results?: VpicResultRow[] } | null> {
  const url = `${VPIC_BASE}${pathAndQuery}`;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 12_000);
  try {
    const res = await fetch(url, {
      headers: { Accept: "application/json" },
      signal: controller.signal,
    });
    if (!res.ok) return null;
    return (await res.json()) as { Results?: VpicResultRow[] };
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

function uniqByName<T extends { name: string }>(rows: T[]): T[] {
  const seen = new Set<string>();
  const out: T[] = [];
  for (const row of rows) {
    const key = row.name.trim().toLowerCase();
    if (!key || seen.has(key)) continue;
    seen.add(key);
    out.push(row);
  }
  return out.sort((a, b) => a.name.localeCompare(b.name));
}

/** Reasonable model years for garage pickers — not OEM/fitment data. */
export function buildVehicleYearList(now = new Date()): number[] {
  const max = now.getFullYear() + 1;
  const min = 1981;
  const years: number[] = [];
  for (let y = max; y >= min; y -= 1) years.push(y);
  return years;
}

export async function fetchVehicleMakes(): Promise<VehicleMake[]> {
  const cacheKey = "nhtsa:makes:car+truck+mpv";
  const cached = cacheGet<VehicleMake[]>(cacheKey);
  if (cached) return cached;

  const types = ["car", "truck", "multipurpose passenger vehicle"];
  const collected: VehicleMake[] = [];
  for (const type of types) {
    const data = await fetchVpicJson(
      `/GetMakesForVehicleType/${encodeURIComponent(type)}?format=json`,
    );
    for (const row of data?.Results ?? []) {
      const name = String(row.MakeName ?? row.Make_Name ?? "").trim();
      if (!name) continue;
      const idRaw = row.MakeId ?? row.Make_ID;
      collected.push({
        id: typeof idRaw === "number" ? idRaw : Number(idRaw) || null,
        name,
      });
    }
  }

  const makes = uniqByName(collected);
  if (makes.length) cacheSet(cacheKey, makes, MAKES_TTL_MS);
  return makes;
}

export async function fetchVehicleModels(make: string): Promise<VehicleModel[]> {
  const normalized = make.trim();
  if (!normalized) return [];
  const cacheKey = `nhtsa:models:${normalized.toLowerCase()}`;
  const cached = cacheGet<VehicleModel[]>(cacheKey);
  if (cached) return cached;

  const data = await fetchVpicJson(
    `/GetModelsForMake/${encodeURIComponent(normalized)}?format=json`,
  );
  const models = uniqByName(
    (data?.Results ?? []).map((row) => {
      const name = String(row.Model_Name ?? row.ModelName ?? "").trim();
      const idRaw = row.Model_ID ?? row.ModelId;
      return {
        id: typeof idRaw === "number" ? idRaw : Number(idRaw) || null,
        name,
      };
    }),
  );
  if (models.length) cacheSet(cacheKey, models, DEFAULT_TTL_MS);
  return models;
}

export function getVehicleYears(): number[] {
  const cacheKey = "nhtsa:years:list";
  const cached = cacheGet<number[]>(cacheKey);
  if (cached) return cached;
  const years = buildVehicleYearList();
  cacheSet(cacheKey, years, YEARS_TTL_MS);
  return years;
}

/**
 * Trim suggestions from NHTSA Canadian vehicle specifications when available.
 * Returns empty when NHTSA has nothing — callers must keep trim as free-text.
 * Never invents OEM part numbers.
 */
export async function fetchVehicleTrims(input: {
  make: string;
  model: string;
  year: number;
}): Promise<{ trims: VehicleTrim[]; source: "nhtsa" | "none"; note?: string }> {
  const make = input.make.trim();
  const model = input.model.trim();
  const year = Number(input.year);
  if (!make || !model || !Number.isFinite(year) || year < 1981) {
    return {
      trims: [],
      source: "none",
      note: "Trim is free-text when make, model, and year are incomplete.",
    };
  }

  const cacheKey = `nhtsa:trims:${make.toLowerCase()}:${model.toLowerCase()}:${year}`;
  const cached = cacheGet<{ trims: VehicleTrim[]; source: "nhtsa" | "none"; note?: string }>(cacheKey);
  if (cached) return cached;

  const qs = new URLSearchParams({
    Year: String(year),
    Make: make,
    Model: model,
    format: "json",
  });
  const data = await fetchVpicJson(`/GetCanadianVehicleSpecifications/?${qs.toString()}`);
  const labels: VehicleTrim[] = [];
  for (const row of data?.Results ?? []) {
    const specs = Array.isArray(row.Specs) ? (row.Specs as Array<{ Name?: string; Value?: string }>) : [];
    const modelSpec = specs.find((s) => String(s.Name || "").toLowerCase() === "model");
    const value = String(modelSpec?.Value ?? "").trim();
    if (value) labels.push({ name: value });
  }
  const trims = uniqByName(labels);
  const payload =
    trims.length > 0
      ? { trims, source: "nhtsa" as const }
      : {
          trims: [] as VehicleTrim[],
          source: "none" as const,
          note: "Trim is free-text — NHTSA did not return trim options for this vehicle.",
        };
  cacheSet(cacheKey, payload, DEFAULT_TTL_MS);
  return payload;
}

export type VinDecodeResult = {
  vin: string;
  make: string | null;
  model: string | null;
  year: number | null;
  trim: string | null;
  engine: string | null;
  plant?: string | null;
  error?: string;
};

const VIN_TTL_MS = 24 * 60 * 60 * 1000;

/** Normalize to 17-char VIN (strip spaces/hyphens, uppercase). Returns null if invalid length. */
export function normalizeVin(raw: string): string | null {
  const vin = String(raw || "")
    .toUpperCase()
    .replace(/[\s\-]/g, "");
  if (vin.length !== 17) return null;
  if (!/^[A-HJ-NPR-Z0-9]{17}$/.test(vin)) return null;
  return vin;
}

function pickFlat(row: VpicResultRow, ...keys: string[]): string | null {
  for (const key of keys) {
    const raw = row[key];
    if (raw == null) continue;
    const value = String(raw).trim();
    if (!value || value === "Not Applicable" || value === "null") continue;
    return value;
  }
  return null;
}

function mapVariableValueRows(rows: VpicResultRow[]): VpicResultRow {
  const flat: VpicResultRow = {};
  for (const row of rows) {
    const variable = String(row.Variable ?? row.variable ?? "").trim();
    const value = row.Value ?? row.value;
    if (!variable) continue;
    flat[variable.replace(/\s+/g, "")] = value;
    flat[variable] = value;
  }
  return flat;
}

function buildEngineLabel(row: VpicResultRow): string | null {
  const displacement = pickFlat(row, "DisplacementL", "DisplacementL");
  const cylinders = pickFlat(row, "EngineCylinders", "EngineCylinders");
  const engineModel = pickFlat(row, "EngineModel", "Engine Configuration", "EngineConfiguration");
  const fuel = pickFlat(row, "FuelTypePrimary", "Fuel Type - Primary");
  const parts: string[] = [];
  if (displacement) parts.push(`${displacement}L`);
  if (cylinders) parts.push(`${cylinders} cyl`);
  if (engineModel) parts.push(engineModel);
  else if (fuel) parts.push(fuel);
  return parts.length ? parts.join(" · ") : null;
}

/**
 * Decode a VIN via NHTSA vPIC DecodeVinValues (flat fields).
 * Cached by VIN. Never invents OEM part numbers or fitment.
 */
export async function decodeVin(vinInput: string): Promise<VinDecodeResult> {
  const vin = normalizeVin(vinInput);
  if (!vin) {
    return {
      vin: String(vinInput || "").trim(),
      make: null,
      model: null,
      year: null,
      trim: null,
      engine: null,
      plant: null,
      error: "VIN must be exactly 17 characters (letters/digits; I, O, Q excluded).",
    };
  }

  const cacheKey = `nhtsa:vin:${vin}`;
  const cached = cacheGet<VinDecodeResult>(cacheKey);
  if (cached) return cached;

  const data = await fetchVpicJson(`/DecodeVinValues/${encodeURIComponent(vin)}?format=json`);
  let row: VpicResultRow | null = (data?.Results?.[0] as VpicResultRow) ?? null;

  // Fallback: Variable/Value pair shape from DecodeVin if flat decode failed.
  if (!row || (!pickFlat(row, "Make") && !pickFlat(row, "Model"))) {
    const alt = await fetchVpicJson(`/DecodeVin/${encodeURIComponent(vin)}?format=json`);
    if (alt?.Results?.length) {
      row = mapVariableValueRows(alt.Results);
    }
  }

  if (!row) {
    const failed: VinDecodeResult = {
      vin,
      make: null,
      model: null,
      year: null,
      trim: null,
      engine: null,
      plant: null,
      error: "NHTSA VIN decode unavailable. Enter make/model/year manually.",
    };
    return failed;
  }

  const make = pickFlat(row, "Make");
  const model = pickFlat(row, "Model");
  const yearRaw = pickFlat(row, "ModelYear", "Model Year");
  const yearNum = yearRaw ? Number(yearRaw) : NaN;
  const year = Number.isFinite(yearNum) && yearNum >= 1981 ? yearNum : null;
  const trim = pickFlat(row, "Trim", "Series", "Trim2");
  const engine = buildEngineLabel(row);
  const plant =
    pickFlat(row, "PlantCity", "Plant City") ||
    pickFlat(row, "PlantCountry", "Plant Country") ||
    pickFlat(row, "PlantState", "Plant State");

  const errorCode = pickFlat(row, "ErrorCode", "Error Code");
  const errorText = pickFlat(row, "ErrorText", "Error Text", "AdditionalErrorText");
  const hasCore = Boolean(make || model || year);
  const error =
    !hasCore
      ? errorText || "VIN could not be decoded. Enter make/model/year manually."
      : errorCode && errorCode !== "0"
        ? errorText || undefined
        : undefined;

  const result: VinDecodeResult = {
    vin,
    make,
    model,
    year,
    trim,
    engine,
    plant: plant || null,
    ...(error ? { error } : {}),
  };
  // Cache successful and partial decodes; skip hard upstream failures without a row.
  if (hasCore || errorCode === "0") {
    cacheSet(cacheKey, result, VIN_TTL_MS);
  }
  return result;
}
