import type { Response } from "express";
import { db } from "@workspace/db";
import { sql } from "drizzle-orm";
import { userHasVerifiedIdentity } from "./userIdentityEligibility";

export async function eligibleCourier(
  id: number,
  country: string | null | undefined,
  merchant = id,
) {
  if (
    !Number.isSafeInteger(id) ||
    id <= 0 ||
    !country ||
    !["Haiti", "Dominican Republic"].includes(country)
  )
    return false;
  const { rows } =
    await db.execute(sql`SELECT id FROM users WHERE id=${id} AND NOT is_banned
    AND NOT personal_delivery_suspended AND (${merchant === id} OR representative_for=${merchant})`);
  return rows.length === 1 && (await userHasVerifiedIdentity(id)).ok;
}

export async function authorizeCourier(
  res: Response,
  id: number,
  country: string | null | undefined,
  merchant = id,
) {
  if (await eligibleCourier(id, country, merchant)) return true;
  res
    .status(403)
    .json({
      code: "DELIVERY_IDENTITY_REQUIRED",
      error: "Personal delivery requires an eligible verified courier",
      verificationPath: "/kyc",
    });
  return false;
}
