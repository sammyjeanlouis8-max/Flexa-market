/** Fixed seller fee on the merchandise/service subtotal; delivery and taxes are excluded. */
export const MODULE_COMMISSION_BASIS_POINTS = 1000;
export const MODULE_COMMISSION_RATE = MODULE_COMMISSION_BASIS_POINTS / 10000;

export function moduleCommissionMinor(subtotalMinor: number): number {
  if (!Number.isSafeInteger(subtotalMinor) || subtotalMinor < 0) {
    throw new RangeError("Invalid module subtotal");
  }
  return Number((BigInt(subtotalMinor) * BigInt(MODULE_COMMISSION_BASIS_POINTS) + 5000n) / 10000n);
}
