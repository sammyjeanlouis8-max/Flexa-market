/**
 * Restaurant identity verification helpers.
 * Auto-approve only when trusted checks pass — never fabricate success.
 * Without a configured IDV provider, fresh uploads stay pending_review.
 */
import { detectMimeFromMagic } from "./aiImageSecurity";

export type VerificationResult = {
  documentsComplete: boolean;
  documentAuthentic: boolean;
  faceMatchPassed: boolean;
  livenessPassed: boolean;
  fraudDetected: boolean;
};

export type IdentityDocType = "passport" | "national_id" | "driving_license" | "other";

export const IDENTITY_DOC_TYPES: IdentityDocType[] = [
  "passport",
  "national_id",
  "driving_license",
  "other",
];

export function requiresDocumentBack(documentType: string): boolean {
  return String(documentType || "").toLowerCase() !== "passport";
}

export function resolveIdentityStatus(result: VerificationResult): "approved" | "pending_review" {
  if (result.fraudDetected) return "pending_review";
  if (
    result.documentsComplete &&
    result.documentAuthentic &&
    result.faceMatchPassed &&
    result.livenessPassed
  ) {
    return "approved";
  }
  return "pending_review";
}

/** Map resolveIdentityStatus → DB restaurant / IDV status values. */
export function toDbIdentityStatus(resolved: "approved" | "pending_review"): "verified" | "pending_review" {
  return resolved === "approved" ? "verified" : "pending_review";
}

/**
 * Trusted automated verification.
 * Market KYC reuse is handled separately (prior approved KYC).
 * No PERSONA/ONFIDO/etc. provider is configured in this codebase —
 * fresh uploads cannot auto-approve without fabricating results.
 */
export function runTrustedIdentityChecks(input: {
  documentsComplete: boolean;
  magicBytesOk: boolean;
}): {
  result: VerificationResult;
  providerConfigured: boolean;
  blocker: string | null;
} {
  const providerConfigured = Boolean(
    process.env.RESTAURANT_IDV_PROVIDER_URL ||
      process.env.PERSONA_API_KEY ||
      process.env.ONFIDO_API_TOKEN ||
      process.env.VERIFF_API_KEY,
  );

  if (!providerConfigured) {
    return {
      providerConfigured: false,
      blocker:
        "No trusted identity verification provider configured (RESTAURANT_IDV_PROVIDER_URL / PERSONA / ONFIDO / VERIFF). Fresh uploads remain pending_review for staff review.",
      result: {
        documentsComplete: input.documentsComplete,
        documentAuthentic: input.magicBytesOk,
        faceMatchPassed: false,
        livenessPassed: false,
        fraudDetected: false,
      },
    };
  }

  // Provider URL present but no client wired yet — fail closed (pending_review).
  return {
    providerConfigured: true,
    blocker:
      "Identity provider env is set but no live verification client is wired. Submissions stay pending_review.",
    result: {
      documentsComplete: input.documentsComplete,
      documentAuthentic: input.magicBytesOk,
      faceMatchPassed: false,
      livenessPassed: false,
      fraudDetected: false,
    },
  };
}

export function assertIdentityImageBuffer(
  buffer: Buffer,
  declaredMime: string,
  field: string,
): { ok: true; mime: string } | { ok: false; error: string } {
  if (!buffer?.length) return { ok: false, error: `${field} is empty` };
  if (buffer.length > 12 * 1024 * 1024) {
    return { ok: false, error: `${field} exceeds 12MB limit` };
  }
  const magic = detectMimeFromMagic(buffer);
  if (!magic) {
    return { ok: false, error: `${field} failed file signature validation` };
  }
  const declared = String(declaredMime || "").toLowerCase().replace("image/jpg", "image/jpeg");
  if (declared.startsWith("image/") && declared !== magic && !(declared === "image/jpeg" && magic === "image/jpeg")) {
    return { ok: false, error: `${field} MIME does not match file signature` };
  }
  return { ok: true, mime: magic };
}
