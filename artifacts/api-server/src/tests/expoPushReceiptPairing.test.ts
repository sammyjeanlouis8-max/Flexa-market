import { describe, expect, it } from "vitest";
import { expoReceiptTargets, newestPushRowsPerDevice } from "../lib/expo-push";

describe("push receipt and device dedupe", () => {
  it("keeps the receipt token aligned when an earlier ticket fails", () => {
    const paired = expoReceiptTargets(
      [
        { status: "error" },
        { status: "ok", id: "ticket-live" },
      ],
      ["ExponentPushToken[dead]", "ExponentPushToken[live]"],
    );
    expect(paired).toEqual({
      ticketIds: ["ticket-live"],
      tokens: ["ExponentPushToken[live]"],
    });
  });

  it("sends only the newest token of each kind for one device", () => {
    const rows = newestPushRowsPerDevice([
      { token: "ExponentPushToken[old]", deviceId: "phone-1", updatedAt: "2026-12-01T00:00:00Z" },
      { token: "ExponentPushToken[new]", deviceId: "phone-1", updatedAt: "2026-12-26T00:00:00Z" },
      { token: "apns:aaa", deviceId: "phone-1", updatedAt: "2026-12-20T00:00:00Z" },
      { token: "ExponentPushToken[other]", deviceId: null, updatedAt: "2026-12-02T00:00:00Z" },
    ]);
    expect(rows.map((row) => row.token).sort()).toEqual([
      "ExponentPushToken[new]",
      "ExponentPushToken[other]",
      "apns:aaa",
    ]);
  });
});
