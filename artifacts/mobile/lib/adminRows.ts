/**
 * The admin API returns some rows in a shape the list cannot use directly.
 * These helpers read the exact fields sent by the server.
 */
type Row = Record<string, any>;

/** GET /admin/subscriptions returns [{ sub, user }]. */
export function subscriptionRow(row: Row): Row {
  if (!row?.sub) return row;
  return {
    ...row.sub,
    userId: row.sub.userId ?? row.user?.id,
    userName: row.user?.name ?? null,
    email: row.user?.email ?? null,
  };
}

/** Boost state is stored in paymentStatus. Only pending_review can be decided. */
export function boostStatus(row: Row): string {
  return String(row?.paymentStatus || row?.status || row?.reviewStatus || "");
}
export function boostCanBeDecided(row: Row): boolean {
  return boostStatus(row) === "pending_review";
}

/** Reports and appeals can only be decided once, while pending. */
export function canBeDecided(row: Row): boolean {
  return String(row?.status || "pending") === "pending";
}

export function applicantName(row: Row): string {
  return [row?.firstName, row?.lastName].filter(Boolean).join(" ").trim() || row?.userName || row?.userEmail || `#${row?.id}`;
}
export function applicationCanBeDecided(row: Row): boolean {
  return !["approved", "rejected"].includes(String(row?.status || ""));
}

const DOCUMENTS: [string, string[]][] = [
  ["National ID", ["photoNationalId", "photoIdSelfie"]],
  ["Selfie with ID", ["facePhotoHoldingId"]],
  ["Face photo", ["facePhotoFront", "selfiePhotoUrl"]],
  ["Driver's licence (front)", ["photoLicenseFront"]],
  ["Driver's licence (back)", ["photoLicenseBack"]],
  ["Vehicle registration", ["photoVehicleRegistration"]],
  ["Insurance", ["photoVehicleInsurance"]],
  ["Licence plate", ["photoLicensePlate"]],
  ["Vehicle (front)", ["photoVehicleFront", "photoFront"]],
  ["Vehicle (side)", ["photoVehicleSide", "photoSide"]],
];
export function applicationDocuments(row: Row): { label: string; url: string }[] {
  return DOCUMENTS.flatMap(([label, keys]) => {
    const key = keys.find((k) => typeof row?.[k] === "string" && row[k].trim());
    return key ? [{ label, url: row[key] }] : [];
  });
}

/** A list that reached the server limit is not a total. */
export function cappedCount(length: number, limit: number): string {
  return length >= limit ? `${limit}+` : String(length);
}
