import { createCipheriv, createDecipheriv, randomBytes } from "node:crypto";

function key(id: string) {
  if (!/^[a-zA-Z0-9_-]{1,32}$/.test(id))
    throw Error("Invalid MFA key identifier");
  let keys: Record<string, unknown>;
  try {
    keys = JSON.parse(process.env.ADMIN_MFA_KEYS_JSON ?? "{}");
  } catch {
    throw Error("Invalid MFA key configuration");
  }
  const value = keys && Object.hasOwn(keys, id) ? keys[id] : null;
  if (typeof value !== "string" || !/^[A-Za-z0-9+/]{43}=$/.test(value))
    throw Error("MFA key unavailable");
  const bytes = Buffer.from(value, "base64");
  if (bytes.length !== 32 || bytes.toString("base64") !== value)
    throw Error("Invalid MFA key");
  return bytes;
}

function context(userId: number, id: string) {
  if (!Number.isSafeInteger(userId) || userId <= 0)
    throw Error("Invalid MFA account");
  return Buffer.from(`flexa:admin:totp:v1:${id}:${userId}`);
}
export function sealMfaSecret(userId: number, secret: string) {
  if (!/^[A-Z2-7]{32}$/.test(secret)) throw Error("Invalid MFA enrollment");
  const id = process.env.ADMIN_MFA_ACTIVE_KEY_ID ?? "";
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", key(id), iv);
  cipher.setAAD(context(userId, id));
  const body = Buffer.concat([cipher.update(secret, "utf8"), cipher.final()]);
  return [
    "v1",
    id,
    iv.toString("base64url"),
    body.toString("base64url"),
    cipher.getAuthTag().toString("base64url"),
  ].join(".");
}
export function openMfaSecret(userId: number, stored: string) {
  const match =
    /^v1\.([A-Za-z0-9_-]{1,32})\.([\w-]{16})\.([\w-]{43})\.([\w-]{22})$/.exec(
      stored,
    );
  if (!match) throw Error("Unrecognized MFA ciphertext");
  const [, id, iv, body, tag] = match;
  const decipher = createDecipheriv(
    "aes-256-gcm",
    key(id),
    Buffer.from(iv, "base64url"),
  );
  decipher.setAAD(context(userId, id));
  decipher.setAuthTag(Buffer.from(tag, "base64url"));
  return Buffer.concat([
    decipher.update(Buffer.from(body, "base64url")),
    decipher.final(),
  ]).toString("utf8");
}
