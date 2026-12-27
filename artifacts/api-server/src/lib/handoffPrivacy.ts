import { createCipheriv, createDecipheriv, randomBytes } from "node:crypto";

export function gateKey(): Buffer | null {
  const key = process.env.MARKET_HANDOFF_GATE_KEY;
  return key && /^[a-fA-F0-9]{64}$/.test(key) ? Buffer.from(key, "hex") : null;
}

export function encryptGateCode(code: string, orderId: number, key: Buffer): string {
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", key, iv);
  cipher.setAAD(Buffer.from("market-handoff:" + orderId));
  return Buffer.concat([iv, cipher.update(code, "utf8"), cipher.final(), cipher.getAuthTag()]).toString("base64url");
}

export function decryptGateCode(value: string, orderId: number, key: Buffer): string | undefined {
  try {
    const data = Buffer.from(value, "base64url");
    if (data.length < 29) return;
    const cipher = createDecipheriv("aes-256-gcm", key, data.subarray(0, 12));
    cipher.setAAD(Buffer.from("market-handoff:" + orderId));
    cipher.setAuthTag(data.subarray(-16));
    return Buffer.concat([cipher.update(data.subarray(12, -16)), cipher.final()]).toString("utf8");
  } catch { return; }
}

export function mayReadGateCode(input: { buyer: boolean; seller: boolean; active: boolean; stage: string; delivered: boolean; claim: boolean }): boolean {
  return input.active && !input.delivered && !input.claim && input.stage !== "delivered" &&
    (input.buyer || (input.seller && ["enroute", "arrived"].includes(input.stage)));
}

export function deliveryWindow(start: unknown, end: unknown, now: Date) {
  const iso = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{3})?Z$/;
  if (typeof start !== "string" || typeof end !== "string" || !iso.test(start) || !iso.test(end)) return null;
  const a = new Date(start), b = new Date(end);
  if (!Number.isFinite(+a) || !Number.isFinite(+b) || +a < +now || +b <= +a || +b - +a > 86400000 || +a - +now > 30 * 86400000) return null;
  if (a.toISOString().replace(".000Z", "Z") !== start.replace(".000Z", "Z") || b.toISOString().replace(".000Z", "Z") !== end.replace(".000Z", "Z")) return null;
  return { start: a, end: b };
}
