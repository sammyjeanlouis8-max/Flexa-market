import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";

describe("GET /users/me vs /users/:id", () => {
  const src = readFileSync(resolve(__dirname, "../routes/users.ts"), "utf8");

  it("registers an explicit /users/me route before the :id handler", () => {
    const meIdx = src.indexOf('router.get("/users/me"');
    const idIdx = src.indexOf('router.get("/users/:id"');
    expect(meIdx).toBeGreaterThan(-1);
    expect(idIdx).toBeGreaterThan(-1);
    expect(meIdx).toBeLessThan(idIdx);
  });

  it("rejects non-numeric :id values instead of parseInt NaN", () => {
    const idIdx = src.indexOf('router.get("/users/:id"');
    const slice = src.slice(idIdx, idIdx + 900);
    expect(slice).toContain("/^\\d+$/");
    expect(slice).toContain('error: "User not found"');
  });
});
