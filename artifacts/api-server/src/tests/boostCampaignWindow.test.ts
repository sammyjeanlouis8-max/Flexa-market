import { describe, expect, it } from "vitest";
import {
  resolveBoostCampaignEnd,
  resolveBoostCampaignStart,
} from "../lib/boostCampaignWindow";

describe("boost campaign end date and time", () => {
  it("keeps a date-only video boost live for the full duration", () => {
    const now = new Date("2026-12-08T10:42:22.812Z");
    const startsAt = resolveBoostCampaignStart("2026-12-08", now);
    const expiresAt = resolveBoostCampaignEnd("2026-12-11", startsAt, 3);

    expect(startsAt.toISOString()).toBe("2026-12-08T10:42:22.812Z");
    expect(expiresAt.toISOString()).toBe("2026-12-11T10:42:22.812Z");
    expect(expiresAt.getTime()).toBeGreaterThan(new Date("2026-12-11T00:00:00.000Z").getTime());
  });

  it("honors an explicit end date and time", () => {
    const startsAt = new Date("2026-12-08T10:42:22.812Z");
    const expiresAt = resolveBoostCampaignEnd("2026-12-11T18:30:00.000Z", startsAt, 3);
    expect(expiresAt.toISOString()).toBe("2026-12-11T18:30:00.000Z");
  });

  it("starts a future date-only campaign at the beginning of that date", () => {
    const now = new Date("2026-12-08T10:42:22.812Z");
    const startsAt = resolveBoostCampaignStart("2026-12-10", now);
    expect(startsAt.toISOString()).toBe("2026-12-10T00:00:00.000Z");
  });
});
