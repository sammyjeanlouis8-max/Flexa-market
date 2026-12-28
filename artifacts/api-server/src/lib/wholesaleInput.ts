// Quantities are PostgreSQL integer columns. Reject lossy conversions before persistence.
export function validCount(value: unknown, minimum = 1): boolean {
  if (typeof value !== "number" && !(typeof value === "string" && /^\d+$/.test(value))) return false;
  return Number.isInteger(Number(value)) && Number(value) >= minimum && Number(value) <= 2147483647;
}

export function validListingCounts(body: Record<string, unknown>) {
  return Object.entries({ stockQuantity: 0, minOrderQty: 2, itemsPerPackage: 1, quantityIncrement: 1 }).every(
    ([key, min]) => body[key] === undefined || validCount(body[key], min),
  );
}
