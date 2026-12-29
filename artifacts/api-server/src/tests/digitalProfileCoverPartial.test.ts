import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { runInNewContext } from "node:vm";
import { describe, expect, it } from "vitest";
import ts from "typescript";

const here = path.dirname(fileURLToPath(import.meta.url));
const routes = readFileSync(path.join(here, "../routes/digitalServices.ts"), "utf8");
const patchSource = routes.slice(routes.indexOf('router.patch("/services/digital/profile/cover"'), routes.indexOf("/** Persist provider favorites"));
const js = ts.transpileModule(patchSource, { compilerOptions: { target: ts.ScriptTarget.ES2022 } }).outputText;

function harness(row: object | null = { user_id: 17 }, fail = false) {
  let handler: (req: object, res: object) => Promise<void>;
  const queries: { text: string; params: unknown[] }[] = [];
  const auth = {};
  runInNewContext(js, {
    router: { patch(route: string, guard: object, fn: typeof handler) {
      expect(route).toBe("/services/digital/profile/cover");
      expect(guard).toBe(auth);
      handler = fn;
    } },
    requireAuth: auth,
    URL,
    sql: (parts: TemplateStringsArray, ...params: unknown[]) => ({ text: parts.join("?"), params }),
    db: { async execute(query: {text: string; params: unknown[]}) {
      queries.push(query);
      if (fail) throw new Error("db unavailable");
      return row;
    } },
    rowOne: (v: unknown) => v,
    logger: { warn() {} },
  });
  async function send(body: object) {
    let status = 200, data: unknown;
    const res = { status(code: number) { status = code; return res; }, json(value: unknown) { data = value; } };
    await handler!({ userId: 17, body }, res);
    return { status, data };
  }
  return { send, queries };
}

describe("digital profile cover updates", () => {
  it("preserves unspecified fields atomically during PUT upsert", () => {
    for (const [column,key] of [["bio","bio"],["skills","skills"],["display_name","displayName"],["is_public","isPublic"],["cover_photo_url","coverPhotoUrl"]]) {
      expect(routes).toContain(column + ' = CASE WHEN ${has("' + key + '")} THEN EXCLUDED.' + column + ' ELSE digital_freelancer_profiles.' + column + ' END');
    }
    expect(routes).toMatch(/clampText\(body\.coverPhotoUrl,\s*2000\)/);
  });
  it("authenticates and changes only the logged-in owner's cover, ignoring forged profile fields", async () => {
    const h = harness();
    const result = await h.send({ coverPhotoUrl: "https://flexamarket.com/api/storage/cover.jpg", userId: 99, bio: "overwrite", isPublic: true });
    expect(result.status).toBe(200);
    expect(h.queries).toHaveLength(1);
    expect(h.queries[0].params).toEqual(["https://flexamarket.com/api/storage/cover.jpg", 17]);
    expect(h.queries[0].text).toMatch(/SET cover_photo_url = \?, cover_position = 0\.5, updated_at = NOW\(\)\s+WHERE user_id = \?/);
    expect(h.queries[0].text).not.toMatch(/SET.*(bio|skills|is_public|display_name)/s);
  });
  it.each(["", "https://", "https://user:pass@example.com/a", "/api/storage/../../other", "file:///private/a.jpg", "data:image/png;x", "//evil.example/a", "https://x.test/"+"a".repeat(2001)])("refuses an invalid photo without writing: %s", async (coverPhotoUrl) => {
    const h = harness();
    expect((await h.send({ coverPhotoUrl })).status).toBe(400);
    expect(h.queries).toHaveLength(0);
  });
  it("fails safely if no profile exists or database fails", async () => {
    expect((await harness(null).send({ coverPhotoUrl: "/api/storage/cover.jpg" })).status).toBe(404);
    expect((await harness(null,true).send({ coverPhotoUrl: "/api/storage/cover.jpg" })).status).toBe(500);
  });
});
