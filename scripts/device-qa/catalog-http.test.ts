import express from "express";
import { once } from "node:events";
import { randomUUID } from "node:crypto";
import { it, expect } from "vitest";
import { pool } from "@workspace/db";
import { generateToken } from "../lib/auth";
import catalog from "../routes/modulePublicationReviews";
import digital from "../routes/digitalServices";

it.runIf(process.env.CATALOG_DB_TEST === "1")("regional admin and seller HTTP lifecycle with disposable PostgreSQL", async () => {
  const db = new URL(process.env.DATABASE_URL!);
  expect([db.hostname,db.pathname]).toEqual(["127.0.0.1","/flexa_vitest"]);
  const server = express().use(express.json()).use(digital, catalog).listen(0,"127.0.0.1");
  await once(server,"listening");
  const addr=server.address();
  if (!addr || typeof addr==="string") throw Error("No HTTP port");
  const ids:number[]=[];
  const user=async(country:string,role="user")=>{
    const id=(await pool.query("INSERT INTO users(name,email,password_hash,country,role,is_admin,admin_scope_country) VALUES ('QA',$1,'test-only',$2,$3,$4,$5) RETURNING id",
      [randomUUID()+"@example.invalid",country,role,role==="admin",role==="admin"?country:null])).rows[0].id;
    ids.push(id);
    return id;
  };
  const request=async(uid:number|null,route:string,status=200,body?:object,method=body?"POST":"GET")=>{
    const res=await fetch("http://127.0.0.1:"+addr.port+route,{
      method, headers:{"Content-Type":"application/json",...(uid?{Authorization:"Bearer "+generateToken(uid)}:{})},
      body:body?JSON.stringify(body):undefined,signal:AbortSignal.timeout(6000)});
    expect(res.status,method+" "+route).toBe(status);
    return await res.json() as any;
  };
  try {
    const owner=await user("Haiti"), other=await user("Canada"), admin=await user("Haiti","admin");
    const base="/services/digital/listings", review="/admin/module-reviews/services";
    const form={title:"QA graphic design",status:"published",country:"Canada",category:"Graphic Design",coverImage:"https://example.invalid/image.jpg"};
    await request(null,base+"?mine=1",401);
    const {id}=await request(owner,base,201,form);
    const foreign=(await request(other,base,201,{...form,country:"Haiti"})).id;
    const detail=base+"/"+id;
    expect((await request(owner,base+"?mine=1")).listings.map((x:any)=>x.id)).toEqual([id]);
    expect((await request(null,detail)).listing.checkoutEnabled).toBe(false);
    await request(other,detail,404,{title:"QA change"},"PATCH");
    const queue=review+"/items?catalog=digital&country=Haiti";
    await request(null,queue,401);
    await request(owner,queue,403);
    const items=(await request(admin,queue)).items.map((x:any)=>x.entityId);
    expect(items).toContain(id);
    expect(items).not.toContain(foreign);
    const action=(listing:number,verb:string)=>review+"/digital_service_listings/"+listing+"/"+verb;
    const reason={reason:"QA corrections needed",country:"Haiti"};
    await request(admin,action(foreign,"reject"),403,reason);
    await request(admin,action(id,"reject"),400,{country:"Haiti"});
    await request(admin,action(id,"reject"),200,reason);
    expect((await request(owner,detail)).listing.rejectionReason).toBe(reason.reason);
    await request(null,detail,404);
    expect((await request(null,detail+"/packages")).packages).toEqual([]);
    await request(owner,detail,409,{status:"published"},"PATCH");
    await request(owner,detail,200,{status:"draft",title:"QA corrected design"},"PATCH");
    await request(null,detail,404);
    await request(admin,action(id,"approve"),200,reason);
    expect((await request(null,detail)).listing.title).toBe("QA corrected design");
    await pool.query("UPDATE users SET is_admin_suspended=true WHERE id=$1",[admin]);
    await request(admin,action(id,"delete"),403,reason);
    await pool.query("UPDATE users SET is_admin_suspended=false WHERE id=$1",[admin]);
    await request(admin,action(id,"delete"),200,reason);
    await request(owner,detail,404);
    expect((await request(owner,base+"?mine=1")).listings).toEqual([]);
    expect((await pool.query("SELECT action FROM admin_logs WHERE admin_id=$1 ORDER BY id",[admin])).rows.map(r=>r.action))
      .toEqual(["digital_service_listing_reject","digital_service_listing_approve","digital_service_listing_delete"]);
  } finally {
    server.close();
    await pool.query("DELETE FROM admin_logs WHERE admin_id=ANY($1::int[])",[ids]);
    await pool.query("DELETE FROM users WHERE id=ANY($1::int[])",[ids]);
  }
},30000);
