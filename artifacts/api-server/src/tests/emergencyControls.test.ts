import { describe, expect, it } from "vitest";
import {
  emptyEmergencyFlags,
  isBoolEmergencyKey,
  isStaffLoginExempt,
  mapSettingsToFlags,
  EMERGENCY_KEYS,
} from "../lib/emergencyControls";
import {
  globalSearchIlikePattern,
  looksLikeIdQuery,
  normalizeGlobalSearchQuery,
  rankSearchHit,
} from "../lib/adminGlobalSearch";

describe("emergencyControls", () => {
  it("exposes the kill-switch key set", () => {
    expect(EMERGENCY_KEYS).toContain("emergency_freeze_boosts");
    expect(EMERGENCY_KEYS).toContain("emergency_maintenance_message");
  });

  it("maps platform_settings rows to flags", () => {
    const flags = mapSettingsToFlags([
      { key: "emergency_freeze_boosts", value: "true", updatedAt: "2026-12-06T12:00:00.000Z" },
      { key: "emergency_freeze_payouts", value: "0" },
      { key: "emergency_maintenance_message", value: " Hold tight " },
    ]);
    expect(flags.freezeBoosts).toBe(true);
    expect(flags.freezePayouts).toBe(false);
    expect(flags.maintenanceMessage).toBe("Hold tight");
    expect(flags.updatedAt).toBe("2026-12-06T12:00:00.000Z");
  });

  it("starts empty", () => {
    expect(emptyEmergencyFlags().freezeLogins).toBe(false);
  });

  it("detects boolean keys", () => {
    expect(isBoolEmergencyKey("emergency_freeze_boosts")).toBe(true);
    expect(isBoolEmergencyKey("emergency_maintenance_message")).toBe(false);
  });

  it("exempts staff from login freeze", () => {
    expect(isStaffLoginExempt({ isSuperAdmin: true })).toBe(true);
    expect(isStaffLoginExempt({ role: "moderator" })).toBe(true);
    expect(isStaffLoginExempt({ role: "user" })).toBe(false);
  });

  it("maps missing freeze keys as false (fail-open semantics)", () => {
    const flags = mapSettingsToFlags([]);
    expect(flags.freezeBoosts).toBe(false);
    expect(flags.freezePayouts).toBe(false);
    expect(flags.freezeNewListings).toBe(false);
    expect(flags.freezeLogins).toBe(false);
    expect(flags.maintenanceMessage).toBe("");
  });
});

describe("adminGlobalSearch helpers", () => {
  it("normalizes and detects id queries", () => {
    expect(normalizeGlobalSearchQuery("  hello  ")).toBe("hello");
    expect(looksLikeIdQuery("42")).toBe(true);
    expect(looksLikeIdQuery("user@x.com")).toBe(false);
  });

  it("builds ilike patterns and ranks hits", () => {
    expect(globalSearchIlikePattern("a%b")).toBe("%a\\%b%");
    expect(rankSearchHit({ query: "12", id: 12, title: "x" })).toBe(100);
    expect(rankSearchHit({ query: "phone", id: 1, title: "Phone case" })).toBe(70);
  });
});
