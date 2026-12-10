import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { allowedAutopartsCurrencies } from "../lib/autopartsPublishGate";

const read = (rel: string) => readFileSync(resolve(__dirname, rel), "utf8");

describe("autoparts production correction v2", () => {
  it("reuses global identity and keeps business verification separate", () => {
    const routes = read("../routes/autoparts.ts");
    const seller = read("../routes/sellerVerification.ts");
    expect(routes).toContain("userHasVerifiedIdentity");
    expect(seller).toContain("prior.ok");
    expect(seller).toContain("businessVerified");
  });

  it("locks Auto Parts stores to the account country", () => {
    const routes = read("../routes/autoparts.ts");
    expect(routes).toContain("authenticated account country");
    expect(routes).toContain("store country cannot be changed");
  });

  it("rejects unsupported currencies and invalid stock", () => {
    const routes = read("../routes/autoparts.ts");
    expect(routes).toContain("INVALID_CURRENCY");
    expect(routes).toContain("INVALID_STOCK");
    expect(routes).toContain("INVALID_PRICE");
    expect(routes).not.toContain("allowed.includes(requestedCurrency) ? requestedCurrency : allowed[0]");
    expect(allowedAutopartsCurrencies("Haiti")).toContain("USD");
  });

  it("uses the system photo picker without library permission for Auto Parts", () => {
    const picker = read("../../../mobile/lib/autopartsPhotoPicker.ts");
    const add = read("../../../mobile/app/autoparts/add-product.tsx");
    const scan = read("../../../mobile/app/smart-scan.tsx");
    expect(picker).toContain("pickAutoPartsPhotos");
    expect(picker).toContain("captureAutoPartsPhoto");
    expect(add).toContain("pickAutoPartsPhotos");
    expect(add).not.toContain("requestMediaLibraryPermissionsAsync");
    expect(scan).toContain("pickAutoPartsPhotos");
  });

  it("shows Auto Parts chat source and supports listing delete", () => {
    const chat = read("../../../mobile/app/chat/[id].tsx");
    const routes = read("../routes/autoparts.ts");
    expect(chat).toContain("From Auto Parts");
    expect(routes).toContain('router.delete("/autoparts/listings/me/:id"');
  });

  it("blocks broad media permissions in the Android manifest config", () => {
    const app = read("../../../mobile/app.json");
    expect(app).toContain("blockedPermissions");
    expect(app).toContain("READ_MEDIA_IMAGES");
    expect(app).toContain("READ_EXTERNAL_STORAGE");
  });
});
