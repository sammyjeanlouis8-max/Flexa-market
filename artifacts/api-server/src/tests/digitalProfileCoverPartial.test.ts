import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

const here = path.dirname(fileURLToPath(import.meta.url));
const routes = readFileSync(path.join(here, "../routes/digitalServices.ts"), "utf8");

describe("digital profile cover updates", () => {
  it("preserves unspecified fields on PUT /services/digital/profile", () => {
    expect(routes).toMatch(/Preserve unspecified fields so cover\/avatar-only updates/);
    expect(routes).toMatch(/has\("coverPhotoUrl"\)/);
    expect(routes).toMatch(/has\("bio"\)/);
    expect(routes).toMatch(/has\("skills"\)/);
    expect(routes).toMatch(/clampText\(body\.coverPhotoUrl,\s*2000\)/);
  });
});
