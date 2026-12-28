import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import vm from "node:vm";
import ts from "typescript";

const source = readFileSync(resolve(__dirname, "../routes/users.ts"), "utf8");
const start = source.indexOf('router.put("/users/:id"');
const end = source.indexOf("\nasync function respondWithUserListings", start);
const handler = ts.transpileModule(source.slice(start, end), {compilerOptions: {target: ts.ScriptTarget.ES2022}}).outputText;

async function request(body: Record<string, unknown>, caller = 1) {
  let route: any;
  let status = 200;
  let response: any;
  const writes: any[] = [];
  const existing = { id: 1, name: "Name", phone: "+15005550000", avatar: null };
  const db = {
    select: () => ({from: () => ({where: () => ({limit: async () => [existing]})})}),
    update: () => ({set: (patch: any) => { writes.push({...patch}); return {where: () => ({returning: async () => [{...existing, ...patch}]})}; }}),
  };
  const res = {status(code: number) { status = code; return this; }, json(value: any) {response = value;}};
  vm.runInNewContext(handler, {
    router: {put: (_: string, __: any, cb: any) => { route = cb; }},
    requireAuth: () => {}, db, UpdateUserBody: {safeParse: (value: any) => ({success: true, data: value})},
    usersTable: {id: 1, avatar: null}, eq: () => {}, formatUser: (value: any) => value,
  });
  await route({params: {id: "1"}, userId: caller, body}, res);
  return {status, response, writes};
}
describe("profile phone gate", () => {
  it("blocks a new phone even when combined with normal edits", async () => {
    const result = await request({name: "New", phone: "+15005550001"});
    expect(result.status).toBe(409);
    expect(result.response.code).toBe("PHONE_VERIFICATION_REQUIRED");
    expect(result.writes).toEqual([]);
  });
  it("allows legacy clients sending their unchanged number without writing it", async () => {
    const result = await request({name: "New", phone: "+15005550000"});
    expect(result.status).toBe(200);
    expect(result.writes).toEqual([{name: "New"}]);
    expect((await request({phone: "+15005550000"})).writes).toEqual([]);
  });
  it("still rejects edits by another account", async () => {
    const result = await request({name: "New"}, 2);
    expect(result.status).toBe(403);
    expect(result.writes).toEqual([]);
  });
});
