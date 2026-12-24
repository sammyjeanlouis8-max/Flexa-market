import { db, adminLogsTable, digitalServiceListingsTable, usersTable } from "@workspace/db";
import { eq, inArray } from "drizzle-orm";
import { expect, it, vi } from "vitest";
import { listDigitalCatalog, moderateDigitalListing } from "../lib/digitalCatalogModeration";
import { mayManageCatalog } from "../lib/catalogScope";
import digitalServices from "../routes/digitalServices";

it.runIf(process.env.CATALOG_DB_TEST === "1")("digital admin scopes to the actual owner country, rejects, restores and soft-deletes atomically", async () => {
  const suffix = `${process.pid}-${Date.now()}`;
  const users = await db.insert(usersTable).values([
    { name: "QA HT owner", email: `qa-digital-ht-${suffix}@example.invalid`, passwordHash: "test-only", country: "Haiti" },
    { name: "QA CA owner", email: `qa-digital-ca-${suffix}@example.invalid`, passwordHash: "test-only", country: "Canada" },
    { name: "QA admin", email: `qa-digital-admin-${suffix}@example.invalid`, passwordHash: "test-only", country: "Haiti" },
  ]).returning({ id: usersTable.id });
  const [ht, ca, actor] = users.map(r => r.id);
  let ids: number[] = [];
  try {
    ids = (await db.insert(digitalServiceListingsTable).values([
      { sellerId: ht, title: "QA logo", country: "Canada", status: "published", coverImage: "https://example.invalid/logo.jpg" },
      { sellerId: ca, title: "QA video edit", country: "Haiti", status: "published", coverImage: "https://example.invalid/edit.jpg" },
    ]).returning({ id: digitalServiceListingsTable.id })).map(r => r.id);
    const [own, other] = ids;
    const regional = { role: "admin", adminScopeCountry: "Haiti" };
    expect(await mayManageCatalog(regional, "services", "digital_service_listings", own)).toBe(true);
    expect(await mayManageCatalog(regional, "services", "digital_service_listings", other)).toBe(false);
    expect(await mayManageCatalog(regional, "services", "digital_service_listings", own, "Canada")).toBe(false);
    const listed = await listDigitalCatalog({ countries: ["Haiti"], status: "approved", limit: 300 });
    expect(listed.find(r => r.entityId === own)?.country).toBe("Haiti");
    expect(listed.some(r => r.entityId === other)).toBe(false);
    expect((await moderateDigitalListing({id: other, actor, decision:"reject", reason:"QA", countries:["Haiti"]})).ok).toBe(false);
    expect((await moderateDigitalListing({id: own, actor, decision:"reject", reason:"QA audit reason", countries:["Haiti"]})).ok).toBe(true);
    const rejected = await listDigitalCatalog({ countries: ["Haiti"], status: "rejected", limit: 300 });
    expect(rejected.find(r => r.entityId === own)).toMatchObject({ status:"rejected", rejectionReason:"QA audit reason", rejectedBy:actor });
    const route = digitalServices.stack.find(l => l.route?.path === "/services/digital/listings/:id" && l.route.stack.some((s:any) => s.method === "patch"))!;
    async function sellerPatch(body: Record<string,unknown>) {
      const res = {status: vi.fn().mockReturnThis(),json:vi.fn()};
      await (route.route!.stack.at(-1)!.handle as any)({params:{id:String(own)},userId:ht,body},res);
      return res.status.mock.calls[0]?.[0] ?? 200;
    }
    expect(await sellerPatch({status:"published"})).toBe(409);
    expect(await sellerPatch({status:"draft",title:"QA corrected logo"})).toBe(200);
    const [stillRejected] = await db.select().from(digitalServiceListingsTable).where(eq(digitalServiceListingsTable.id,own));
    expect(stillRejected).toMatchObject({status:"rejected",title:"QA corrected logo"});
    expect((await moderateDigitalListing({id: own, actor, decision:"approve", reason:"QA review", countries:["Haiti"]})).ok).toBe(true);
    const [approved] = await db.select().from(digitalServiceListingsTable).where(eq(digitalServiceListingsTable.id,own));
    expect(approved).toMatchObject({status:"published",checkoutEnabled:false});
    expect((await moderateDigitalListing({id: own, actor, decision:"delete", reason:"QA archive", countries:["Haiti"]})).ok).toBe(true);
    const [deleted] = await db.select().from(digitalServiceListingsTable).where(eq(digitalServiceListingsTable.id,own));
    expect(deleted.status).toBe("deleted");
    expect((await listDigitalCatalog({countries:["Haiti"],limit:300})).some(r=>r.entityId===own)).toBe(false);
    const audit = await db.select().from(adminLogsTable).where(eq(adminLogsTable.adminId,actor));
    expect(audit.map(r=>r.action).sort()).toEqual(["digital_service_listing_approve","digital_service_listing_delete","digital_service_listing_reject"]);
  } finally {
    await db.delete(adminLogsTable).where(eq(adminLogsTable.adminId,actor));
    if(ids.length) await db.delete(digitalServiceListingsTable).where(inArray(digitalServiceListingsTable.id,ids));
    await db.delete(usersTable).where(inArray(usersTable.id,[ht,ca,actor]));
  }
});
