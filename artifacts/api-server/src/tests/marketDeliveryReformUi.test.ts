import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";

const read = (path: string) =>
  readFileSync(resolve(import.meta.dirname, "../../../../", path), "utf8");
describe("seller delivery settings platform wiring (source regression only)", () => {
  it("routes native settings to shared screen and private origin manager", () => {
    const screen = read("artifacts/mobile/app/settings/delivery.tsx");
    expect(read("artifacts/mobile/app/settings.tsx")).toContain(
      'href: "/settings/delivery"',
    );
    expect(screen).toContain('kind: "ship_from"');
    expect(screen).toContain("settingsPayload(form, data)");
    expect(screen).toContain("accessibilityLabel={label}");
    expect(screen).toContain('accessibilityRole="radio"');
  });
  it("routes web settings and origin manager without repurposing buyer addresses", () => {
    const routes = read("artifacts/marketplace/src/App.tsx");
    expect(routes).toContain('path="/settings/delivery"');
    expect(routes).toContain('<SettingsAddresses kind="ship_from"');
    expect(routes).toContain(
      'path="/settings/addresses">{() => <SettingsAddresses />',
    );
    const screen = read(
      "artifacts/marketplace/src/pages/MarketDeliverySettings.tsx",
    );
    expect(screen).toContain("settingsPayload(form, data)");
    expect(screen).toContain('role="alert"');
    expect(screen).toContain('type="submit"');
  });
  it("labels the draft preview and never invokes payment APIs from either seller settings screen", () => {
    for (const path of [
      "artifacts/marketplace/src/pages/MarketDeliverySettings.tsx",
      "artifacts/mobile/app/settings/delivery.tsx",
    ]) {
      const screen = read(path);
      expect(screen).toContain("c.preview");
      expect(screen).not.toMatch(
        /stripe\/checkout|payment-intent|cart\/checkout/,
      );
    }
  });
});
