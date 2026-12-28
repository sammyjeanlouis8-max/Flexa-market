import { afterEach, describe, expect, it, vi } from "vitest";
import { db } from "@workspace/db";
import { PgDialect } from "drizzle-orm/pg-core";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import * as review from "../lib/deliveryForceReview";
import deliveryRouter from "../routes/delivery";
import { requireAdmin, requireSuperAdmin } from "../middlewares/auth";

const target = {id: 81, country: "Haiti", deliveryCity: "Delmas", status:"arrived", sellerPaymentReleased:false, codeVerifiedAt:null};
const staff = (id: number, role: string, fields = {}) => ({id, role, preferredLanguage:"ht", ...fields}) as any;
const route = (action: string) => deliveryRouter.stack.find(layer => layer.route?.path === "/admin/deliveries/:id/" + action)!.route!.stack;
const response = () => ({status: vi.fn().mockReturnThis(), json: vi.fn()});
const query = (statement: any) => new PgDialect().sqlToQuery(statement);
afterEach(() => vi.restoreAllMocks());

describe("staff forced-delivery review", () => {
  it("only eligible Admin and Super Admin recipients can receive the review notices", () => {
    const candidates = [
      staff(1,"superadmin"), staff(2,"admin",{adminScopeCountry:"Haiti"}),
      staff(3,"admin",{adminScopeCountry:"USA"}), staff(4,"support",{isSuperAdmin:true}),
      staff(5,"moderator",{isAdmin:true}), staff(6,"admin",{isAdminSuspended:true}),
      staff(7,"superadmin",{isBanned:true}), staff(8,"user"),
    ];
    expect(candidates.filter(s => review.isForceReviewRecipient(s,target)).map(s=>s.id)).toEqual([1,2]);
  });
  it("durably notifies every eligible staff member once per stage, including the actor", async () => {
    const candidates = [staff(1,"superadmin"),staff(2,"superadmin"),staff(3,"admin",{adminScopeCountry:"Haiti"}),staff(4,"admin",{adminScopeCountry:"USA"})];
    const seen = new Set<string>(), notices: any[] = [];
    const tx = {
      select: () => ({from:()=>({where:async()=>candidates})}),
      execute: vi.fn(async (statement:any) => {
        const {sql,params} = query(statement);
        if (!sql.startsWith("INSERT INTO delivery_force_review_events")) return {rows:[]};
        const key = params.slice(0,3).join(":");
        if(seen.has(key)) return {rows:[]};
        seen.add(key); return {rows:[{id:seen.size}]};
      }),
      insert:()=>({values:(n:any)=>({returning:async()=>{notices.push(n);return [{id:notices.length}];}})}),
    };
    for (const event of ["requested","requested","processing","completed"] as const) {
      await review.enqueueForceReviewAlerts(tx as any,target,1,event);
    }
    expect(notices).toHaveLength(9);
    expect(notices.map(n=>n.userId)).toEqual([1,2,3,1,2,3,1,2,3]);
    expect(notices.every(n=>n.referenceId===81 && n.type===review.DELIVERY_FORCE_REVIEW_TYPE && !n.isRead)).toBe(true);
    expect(review.forceReviewSchema).toContain("UNIQUE(delivery_id, recipient, event)");
    expect(review.forceReviewHref(81)).toBe("/admin/deliveries?reviewId=81");
  });
  it("separates review access from financial finalization at the API boundary", () => {
    expect(route("force-review")[0].handle).toBe(requireAdmin);
    expect(route("force-complete")[0].handle).toBe(requireSuperAdmin);
    const src=readFileSync(resolve(__dirname,"../routes/delivery.ts"),"utf8");
    expect(src).toContain("r.status='requested'");
    expect(src).toContain("SET status='processing', claimed_by=");
    expect(src).toContain("status='processing' AND claimed_by=");
  });
  it("rejects missing reason without a database write", async () => {
    const tx=vi.spyOn(db,"transaction");
    const res=response();
    await route("force-review").at(-1)!.handle({params:{id:"81"},body:{reason:"  "}} as any,res as any,(()=>{}) as any);
    expect(res.status).toHaveBeenCalledWith(400);
    expect(tx).not.toHaveBeenCalled();
  });
  it.each([
    {scope:"USA",status:"arrived",expected:403},
    {scope:"Haiti",status:"delivered",expected:409},
  ])("rejects a $status delivery outside eligibility or scope without mutation",async ({scope,status,expected})=>{
    const execute=vi.fn();
    const tx={execute,select:()=>({from:()=>({where:()=>({for:async()=>[{...target,status}]})})})};
    vi.spyOn(db,"transaction").mockImplementation((async (callback:any)=>callback(tx)) as any);
    const res=response();
    await route("force-review").at(-1)!.handle({params:{id:"81"},body:{reason:"Reviewed evidence"},user:staff(3,"admin",{adminScopeCountry:scope}),userId:3} as any,res as any,(()=>{}) as any);
    expect(res.status).toHaveBeenCalledWith(expected);
    expect(execute).not.toHaveBeenCalled();
  });
  it("creates one review after locking the delivery; retries do not re-notify or release funds",async ()=>{
    let created=false;
    const tx={
      select:()=>({from:()=>({where:()=>({for:async()=>[target]})})}),
      execute:vi.fn(async (statement:any)=>{
        const {sql}=query(statement);
        expect(sql).toMatch(/INSERT INTO delivery_force_reviews/);
        if(created) return {rows:[]};
        created=true;return {rows:[{delivery_id:81}]};
      }),
    };
    vi.spyOn(db,"transaction").mockImplementation((async (callback:any)=>callback(tx)) as any);
    const notify=vi.spyOn(review,"enqueueForceReviewAlerts").mockResolvedValue(undefined);
    const dispatch=vi.spyOn(review,"flushForceReviewEvents").mockImplementation(()=>{});
    const update=vi.spyOn(db,"update");
    const req={params:{id:"81"},body:{reason:"Reviewed proof and called buyer"},user:staff(3,"admin"),userId:3};
    const first=response(),again=response();
    await route("force-review").at(-1)!.handle(req as any,first as any,(()=>{}) as any);
    await route("force-review").at(-1)!.handle(req as any,again as any,(()=>{}) as any);
    expect(first.status).toHaveBeenCalledWith(201);
    expect(again.status).toHaveBeenCalledWith(200);
    expect(again.json).toHaveBeenCalledWith({success:true,existing:true});
    expect(notify).toHaveBeenCalledTimes(1);
    expect(dispatch).toHaveBeenCalledTimes(1);
    expect(update).not.toHaveBeenCalled();
  });
});
