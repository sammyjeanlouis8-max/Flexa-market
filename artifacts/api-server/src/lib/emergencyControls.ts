/**
 * Super-admin emergency kill switches stored in platform_settings.
 * Flags are soft-cached for a few seconds to avoid hammering the DB on hot paths.
 */

import { db, platformSettingsTable } from "@workspace/db";
import { inArray, sql } from "drizzle-orm";
import { logger } from "./logger";

export const EMERGENCY_KEYS = [
  "emergency_freeze_boosts",
  "emergency_freeze_payouts",
  "emergency_freeze_new_listings",
  "emergency_freeze_logins",
  "emergency_maintenance_message",
] as const;

export type EmergencyKey = (typeof EMERGENCY_KEYS)[number];

export type EmergencyFlags = {
  freezeBoosts: boolean;
  freezePayouts: boolean;
  freezeNewListings: boolean;
  freezeLogins: boolean;
  maintenanceMessage: string;
  updatedAt: string | null;
};

const BOOL_KEYS: EmergencyKey[] = [
  "emergency_freeze_boosts",
  "emergency_freeze_payouts",
  "emergency_freeze_new_listings",
  "emergency_freeze_logins",
];

let cache: { at: number; flags: EmergencyFlags } | null = null;
const CACHE_TTL_MS = 5_000;

function asBool(raw: string | undefined | null): boolean {
  const v = String(raw ?? "").trim().toLowerCase();
  return v === "1" || v === "true" || v === "yes" || v === "on";
}

export function emptyEmergencyFlags(): EmergencyFlags {
  return {
    freezeBoosts: false,
    freezePayouts: false,
    freezeNewListings: false,
    freezeLogins: false,
    maintenanceMessage: "",
    updatedAt: null,
  };
}

export function mapSettingsToFlags(
  rows: Array<{ key: string; value: string; updatedAt?: Date | string | null }>,
): EmergencyFlags {
  const m = new Map(rows.map((r) => [r.key, r]));
  let updatedAt: string | null = null;
  for (const r of rows) {
    if (!r.updatedAt) continue;
    const iso = r.updatedAt instanceof Date ? r.updatedAt.toISOString() : String(r.updatedAt);
    if (!updatedAt || iso > updatedAt) updatedAt = iso;
  }
  return {
    freezeBoosts: asBool(m.get("emergency_freeze_boosts")?.value),
    freezePayouts: asBool(m.get("emergency_freeze_payouts")?.value),
    freezeNewListings: asBool(m.get("emergency_freeze_new_listings")?.value),
    freezeLogins: asBool(m.get("emergency_freeze_logins")?.value),
    maintenanceMessage: String(m.get("emergency_maintenance_message")?.value ?? "").trim(),
    updatedAt,
  };
}

export async function getEmergencyFlags(opts?: { bypassCache?: boolean }): Promise<EmergencyFlags> {
  if (!opts?.bypassCache && cache && Date.now() - cache.at < CACHE_TTL_MS) {
    return cache.flags;
  }
  try {
    // Use drizzle inArray — raw `ANY(${jsArray})` breaks under node-pg and
    // 500s every successful /auth/login (getEmergencyBlock) plus admin emergency UIs.
    const keyList = [...EMERGENCY_KEYS];
    const rows = await db
      .select({
        key: platformSettingsTable.key,
        value: platformSettingsTable.value,
        updatedAt: platformSettingsTable.updatedAt,
      })
      .from(platformSettingsTable)
      .where(inArray(platformSettingsTable.key, keyList));
    const flags = mapSettingsToFlags(rows);
    cache = { at: Date.now(), flags };
    return flags;
  } catch (err) {
    // Fail open: never block login/payout/listing paths because kill-switch
    // storage is unavailable. Ops still see errors in logs.
    logger.error({ err }, "getEmergencyFlags failed — failing open (all freezes off)");
    const flags = emptyEmergencyFlags();
    cache = { at: Date.now(), flags };
    return flags;
  }
}

export function invalidateEmergencyCache(): void {
  cache = null;
}

export async function setEmergencyFlag(
  key: EmergencyKey,
  value: boolean | string,
): Promise<EmergencyFlags> {
  if (!EMERGENCY_KEYS.includes(key)) {
    throw new Error("INVALID_EMERGENCY_KEY");
  }
  const stored =
    key === "emergency_maintenance_message"
      ? String(value ?? "").slice(0, 500)
      : value === true || value === "true" || value === "1" || value === "on"
        ? "true"
        : "false";
  await db.execute(sql`
    INSERT INTO platform_settings (key, value, updated_at)
    VALUES (${key}, ${stored}, NOW())
    ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value, updated_at = NOW()
  `);
  invalidateEmergencyCache();
  return getEmergencyFlags({ bypassCache: true });
}

export function isBoolEmergencyKey(key: string): key is Exclude<EmergencyKey, "emergency_maintenance_message"> {
  return (BOOL_KEYS as string[]).includes(key);
}

export type EmergencyFreezeKind = "boosts" | "payouts" | "listings" | "logins";

export type EmergencyBlock = {
  code: string;
  error: string;
  message?: string;
};

export async function getEmergencyBlock(
  kind: EmergencyFreezeKind,
): Promise<EmergencyBlock | null> {
  // getEmergencyFlags already fails open; keep a second guard so callers never 500.
  const flags = await getEmergencyFlags().catch((err) => {
    logger.error({ err, kind }, "getEmergencyBlock flags read failed — failing open");
    return emptyEmergencyFlags();
  });
  const msg = flags.maintenanceMessage || undefined;
  if (kind === "boosts" && flags.freezeBoosts) {
    return {
      code: "EMERGENCY_FREEZE_BOOSTS",
      error: "Emergency freeze: boost approvals are locked by Super Admin.",
      message: msg,
    };
  }
  if (kind === "payouts" && flags.freezePayouts) {
    return {
      code: "EMERGENCY_FREEZE_PAYOUTS",
      error: "Emergency freeze: payouts and cashouts are locked by Super Admin.",
      message: msg,
    };
  }
  if (kind === "listings" && flags.freezeNewListings) {
    return {
      code: "EMERGENCY_FREEZE_LISTINGS",
      error: "Emergency freeze: new listing publish is locked by Super Admin.",
      message: msg,
    };
  }
  if (kind === "logins" && flags.freezeLogins) {
    return {
      code: "EMERGENCY_FREEZE_LOGINS",
      error: "Emergency freeze: customer logins are locked by Super Admin.",
      message: msg,
    };
  }
  return null;
}

/** Staff (admin/moderator/support/superadmin) may still sign in during login freeze. */
export function isStaffLoginExempt(user: {
  isAdmin?: boolean | null;
  isSuperAdmin?: boolean | null;
  role?: string | null;
}): boolean {
  if (user.isSuperAdmin || user.isAdmin) return true;
  const role = String(user.role ?? "")
    .trim()
    .toLowerCase()
    .replace(/[\s_-]+/g, "");
  return role === "superadmin" || role === "admin" || role === "moderator" || role === "support";
}
