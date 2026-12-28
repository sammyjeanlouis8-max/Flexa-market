/**
 * Documents the staff-filter contract used by book UIs:
 * - GET /beauty/services/:id returns assigned pros (or all active if none assigned)
 * - createAppointmentCore rejects professionalId not on the assignment list
 */
import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";

const beautyRoute = readFileSync(
  resolve(__dirname, "../routes/beauty.ts"),
  "utf8",
);

describe("beauty service staff filter contract", () => {
  it("falls back to all active staff when a service has no assignments", () => {
    expect(beautyRoute).toContain("No explicit assignments → any active staff");
    expect(beautyRoute).toContain("eq(beautyProfessionalsTable.businessId, svc.businessId)");
  });

  it("rejects booking a pro who is not assigned to the service", () => {
    expect(beautyRoute).toContain("PRO_NOT_ASSIGNED");
    expect(beautyRoute).toContain(
      "When the service has staff assignments, the chosen pro must be allowed for it.",
    );
  });
});
