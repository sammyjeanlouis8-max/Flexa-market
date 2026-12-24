export type VehicleSelection = {
  make?: string;
  model?: string;
  year?: string | number;
  engine?: string;
  trim?: string;
};
type FitmentRecord = {
  make: string;
  model: string;
  year?: number | null;
  yearFrom?: number | null;
  yearTo?: number | null;
  engine?: string | null;
  trim?: string | null;
  status?: string | null;
};

const normalized = (s?: string | null) => (s ?? "").trim().toLowerCase();

/** No matching record is not proof that a part is incompatible. */
export function vehicleFitmentStatus(vehicle: VehicleSelection, rows: FitmentRecord[]): "verified" | "possible" | "unknown" {
  const year = Number(vehicle.year);
  if (!normalized(vehicle.make) || !normalized(vehicle.model) || !Number.isInteger(year) || year < 1886) return "unknown";
  let possible = false;
  for (const row of rows) {
    if (normalized(row.make) !== normalized(vehicle.make) || normalized(row.model) !== normalized(vehicle.model)) continue;
    const from = row.year ?? row.yearFrom;
    const to = row.year ?? row.yearTo;
    if ((from != null && year < from) || (to != null && year > to)) continue;
    if (normalized(row.engine) && normalized(vehicle.engine) && normalized(row.engine) !== normalized(vehicle.engine)) continue;
    if (normalized(row.trim) && normalized(vehicle.trim) && normalized(row.trim) !== normalized(vehicle.trim)) continue;
    if (row.status !== "verified" && row.status !== "possible") continue;
    if (row.status === "verified" && from != null && to != null &&
      (!normalized(row.engine) || !!normalized(vehicle.engine)) &&
      (!normalized(row.trim) || !!normalized(vehicle.trim))) return "verified";
    possible = true;
  }
  return possible ? "possible" : "unknown";
}
