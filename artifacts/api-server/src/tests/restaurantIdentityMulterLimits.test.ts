import { describe, expect, it } from "vitest";
import fs from "node:fs";
import path from "node:path";

describe("restaurant identity multer limits", () => {
  it("allows at least 3 files (front + back + selfie)", () => {
    const src = fs.readFileSync(
      path.join(__dirname, "../lib/restaurantDocAccess.ts"),
      "utf8",
    );
    expect(src).toMatch(/files:\s*[3-9]/);
    expect(src).not.toMatch(/limits:\s*\{\s*fileSize:[^}]*files:\s*1\s*\}/);
  });

  it("identity route uploads three named fields", () => {
    const src = fs.readFileSync(
      path.join(__dirname, "../routes/restaurants.ts"),
      "utf8",
    );
    expect(src).toMatch(/name:\s*"documentFront"/);
    expect(src).toMatch(/name:\s*"documentBack"/);
    expect(src).toMatch(/name:\s*"selfie"/);
  });
});
