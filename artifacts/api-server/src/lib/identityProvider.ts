import { createHmac, timingSafeEqual } from "node:crypto";

// A vetted adapter and jurisdiction-specific validation must be checked in
// before any live session or automated decision can be enabled.
const validatedOrigins = new Set<string>();
export function validatedAutomation(origin: string) {
  return (
    process.env.IDV_AUTOMATION_ENABLED === "true" &&
    validatedOrigins.has(origin)
  );
}
export function providerPolicy(country: string) {
  const endpoint = process.env.RESTAURANT_IDV_PROVIDER_URL;
  const secret = process.env.IDV_WEBHOOK_SECRET;
  const token = process.env.IDV_PROVIDER_TOKEN;
  const origin = process.env.IDV_CAPTURE_ORIGIN;
  if (
    process.env.IDV_HOSTED_ENABLED !== "true" ||
    (process.env.NODE_ENV !== "test" && !validatedOrigins.has(origin ?? "")) ||
    !endpoint?.startsWith("https://") ||
    !origin?.startsWith("https://") ||
    !secret ||
    secret.length < 32 ||
    !token ||
    !country ||
    !process.env.IDV_APPROVED_COUNTRIES?.split("|").includes(country)
  )
    return null;
  return { endpoint, secret, token, origin };
}

export function validSignature(
  raw: Buffer | undefined,
  time: string,
  signature: string,
  key: string,
) {
  if (
    !raw ||
    !/^\d{10}$/.test(time) ||
    Math.abs(Date.now() / 1000 - Number(time)) > 300 ||
    !/^([a-f0-9]{64})$/.test(signature)
  )
    return false;
  const digest = createHmac("sha256", key)
    .update(time + ".")
    .update(raw)
    .digest();
  return timingSafeEqual(digest, Buffer.from(signature, "hex"));
}

export function automaticApproval(
  result: Record<string, unknown>,
  threshold: number,
  country: string,
) {
  return (
    Number.isFinite(threshold) &&
    threshold > 0 &&
    threshold <= 1 &&
    typeof result.confidence === "number" &&
    result.confidence >= threshold &&
    result.confidence <= 1 &&
    result.country === country &&
    result.decision === "approved" &&
    result.fraudDetected === false &&
    ["authentic", "intact", "faceMatch", "live", "complete"].every(
      (k) => result[k] === true,
    ) &&
    typeof result.expiresAt === "string" &&
    /^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d\.\d{3}Z$/.test(result.expiresAt) &&
    Date.parse(result.expiresAt) > Date.now() &&
    new Date(result.expiresAt).toISOString() === result.expiresAt
  );
}
