import { db } from "@workspace/db";
import { sql } from "drizzle-orm";
import { logger } from "./logger";
import { deleteWasabiObject, deleteWasabiPrefix, extractWasabiKey, isWasabiConfigured } from "./s3";

type Tx = Parameters<Parameters<typeof db.transaction>[0]>[0];

/** Private folders that hold one user's identity files, as `{folder}/{userId}/`. */
const IDENTITY_FOLDERS = ["seller-idv", "restaurant-idv", "beauty-idv", "services-idv", "driver-docs"];

/** Loans in these states still need their identity file. */
const OPEN_LOAN = sql.raw("('approved','active')");

/**
 * Remove a user's identity records inside the account-deletion transaction.
 * Returns the stored KYC files to delete once the transaction has committed.
 * An open loan keeps its own identity file until it is closed.
 */
export async function eraseIdentityRecords(tx: Tx, userId: number): Promise<string[]> {
  const kyc = await tx.execute(sql`SELECT kyc_document_url, kyc_selfie_url FROM users WHERE id = ${userId}`);
  const row = kyc.rows[0] as { kyc_document_url?: string | null; kyc_selfie_url?: string | null } | undefined;
  const keys = [row?.kyc_document_url, row?.kyc_selfie_url]
    .map((url) => (url ? extractWasabiKey(url) ?? url : ""))
    .filter((key) => key.startsWith("kyc/"));

  await tx.execute(sql`UPDATE users SET kyc_status = 'not_submitted', kyc_document_url = NULL, kyc_selfie_url = NULL,
    kyc_document_type = NULL, kyc_rejection_reason = NULL WHERE id = ${userId}`);
  // Business documents go with the profile (ON DELETE CASCADE).
  await tx.execute(sql`DELETE FROM seller_identity_profiles WHERE user_id = ${userId}`);
  await tx.execute(sql`DELETE FROM restaurant_identity_verifications WHERE user_id = ${userId}`);
  await tx.execute(sql`DELETE FROM beauty_identity_verifications WHERE user_id = ${userId}`);
  await tx.execute(sql`DELETE FROM services_identity_verifications WHERE user_id = ${userId}`);
  await tx.execute(sql`DELETE FROM employer_verifications WHERE user_id = ${userId}`);
  await tx.execute(sql`DELETE FROM restaurant_compliance_documents
    WHERE restaurant_id IN (SELECT id FROM restaurants WHERE owner_id = ${userId})`);
  await tx.execute(sql`DELETE FROM services_licenses
    WHERE business_id IN (SELECT id FROM services_businesses WHERE owner_id = ${userId})`);
  await tx.execute(sql`DELETE FROM autoparts_store_documents
    WHERE store_id IN (SELECT id FROM autoparts_stores WHERE owner_id = ${userId})`);
  // Deliveries and agent transfers reference these rows, so keep them without the identity.
  await tx.execute(sql`UPDATE driver_applications SET first_name = '[Deleted]', last_name = '', date_of_birth = '',
    address = '', whatsapp_number = '', call_phone = '', license_number = NULL, license_plate_number = NULL,
    insurance_number = NULL, photo_front = NULL, photo_side = NULL, photo_body = NULL, photo_id_selfie = NULL,
    photo_national_id = NULL, photo_vehicle_registration = NULL, photo_vehicle_insurance = NULL,
    photo_license_front = NULL, photo_license_back = NULL, photo_vehicle_front = NULL, photo_vehicle_side = NULL,
    photo_vehicle_back = NULL, photo_license_plate = NULL, face_photo_front = NULL, face_photo_left = NULL,
    face_photo_right = NULL, face_photo_holding_id = NULL, selfie_photo_url = NULL, bank_name = NULL,
    bank_account_name = NULL, bank_account_number = NULL WHERE user_id = ${userId}`);
  await tx.execute(sql`UPDATE drivers SET license_plate_number = NULL, photo_front = NULL, photo_side = NULL,
    face_photo_front = NULL, face_photo_left = NULL, face_photo_right = NULL, face_photo_holding_id = NULL,
    latitude = NULL, longitude = NULL, is_online = false WHERE user_id = ${userId}`);
  await tx.execute(sql`UPDATE agent_applications SET full_name = '[Deleted]', address = '', phone = '',
    whatsapp_number = '', gov_id_front = NULL, gov_id_back = NULL, selfie_with_id = NULL, proof_of_address = NULL,
    is_online = false WHERE user_id = ${userId}`);
  await tx.execute(sql`UPDATE loan_applications SET identity_doc = NULL, business_docs = '[]'::jsonb
    WHERE user_id = ${userId} AND status NOT IN ${OPEN_LOAN}`);
  return keys;
}

/**
 * Delete the stored files after the records are gone. A storage failure cannot
 * undo the account deletion; it is logged so the files can be removed by hand.
 */
export async function deleteIdentityFiles(userId: number, kycKeys: string[]): Promise<void> {
  if (!isWasabiConfigured()) return;
  const targets = [
    ...kycKeys.map((key) => ({ target: key, run: () => deleteWasabiObject(key) })),
    ...IDENTITY_FOLDERS.map((folder) => {
      const prefix = `${folder}/${userId}/`;
      return { target: prefix, run: () => deleteWasabiPrefix(prefix) };
    }),
  ];
  await Promise.all(targets.map(async ({ target, run }) => {
    try {
      await run();
    } catch (err) {
      logger.error({ err, userId, target }, "Identity file deletion failed; remove it from storage manually");
    }
  }));
}
