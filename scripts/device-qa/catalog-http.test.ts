import express from "express";
import { once } from "node:events";
import { randomUUID } from "node:crypto";
import { it, expect, vi } from "vitest";
import { pool } from "@workspace/db";
import { generateToken } from "../lib/auth";
import catalog from "../routes/modulePublicationReviews";
import autoparts from "../routes/autoparts";
import digital from "../routes/digitalServices";

import sharp from "sharp";
import handoff from "../routes/handoff";
import { handoffSchema } from "../lib/handoffSchema";
// No delivery of notifications or release of funds outside the test database.
vi.mock("../lib/handoffJobs", () => ({flushHandoffs: vi.fn(), openSellerAlert: vi.fn()}));
vi.mock("../routes/transactions", () => ({releaseEscrow: vi.fn(() => { throw Error("Unexpected transfer"); })}));

const cases = it.runIf(process.env.CATALOG_DB_TEST === "1").each(["Digital Services","Auto Parts","PIN handoff","Doorstep handoff","beauty_services","services_offerings","restaurant_dish_models","restaurant_daily_menu_items","autoparts_listings","wholesale_products"]);
cases("%s regional admin and seller HTTP lifecycle with disposable PostgreSQL", async (module) => {
  const db = new URL(process.env.DATABASE_URL!);
  expect([db.hostname,db.pathname]).toEqual(["127.0.0.1","/flexa_vitest"]);
  const server = express().use(express.json()).use(digital, catalog, autoparts, handoff).listen(0,"127.0.0.1");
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
    if (module.includes("_")) {
      const add=async(q:string,args:unknown[])=>(await pool.query(q+" RETURNING id",args)).rows[0].id as number;
      const seed=async(uid:number,country:string)=>{
        switch(module) {
          case "beauty_services": {
            const shop=await add("INSERT INTO beauty_businesses(owner_id,business_type,name,country,city) VALUES($1,'salon','QA',$2,'QA')",[uid,country]);
            return add("INSERT INTO beauty_services(business_id,name,price_minor,review_status) VALUES($1,'QA haircut',1250,'approved')",[shop]);
          }
          case "services_offerings": {
            const shop=await add("INSERT INTO services_businesses(owner_id,business_type,name,country,city) VALUES($1,'local','QA',$2,'QA')",[uid,country]);
            return add("INSERT INTO services_offerings(business_id,name,review_status) VALUES($1,'QA service','approved')",[shop]);
          }
          case "restaurant_dish_models":
          case "restaurant_daily_menu_items": {
            const shop=await add("INSERT INTO restaurants(owner_id,name,country,city) VALUES($1,'QA',$2,'QA')",[uid,country]);
            if(module==="restaurant_dish_models") return add("INSERT INTO restaurant_dish_models(restaurant_id,name,price,review_status) VALUES($1,'QA soup',9,'approved')",[shop]);
            const menu=await add("INSERT INTO restaurant_daily_menus(restaurant_id,menu_date) VALUES($1,'2026-12-24')",[shop]);
            return add("INSERT INTO restaurant_daily_menu_items(restaurant_id,daily_menu_id,name,price,available_from,available_until,review_status) VALUES($1,$2,'QA soup',9,'11:00','18:00','approved')",[shop,menu]);
          }
          case "autoparts_listings": {
            const shop=await add("INSERT INTO autoparts_stores(owner_id,name,country,city) VALUES($1,'QA',$2,'QA')",[uid,country]);
            return add("INSERT INTO autoparts_listings(store_id,title,country,status,review_status) VALUES($1,'QA filter',$2,'published','approved')",[shop,country]);
          }
          case "wholesale_products":
            return add("INSERT INTO wholesale_products(seller_id,title,country,unit_price,review_status) VALUES($1,'QA case',$2,7,'approved')",[uid,country]);
          default: throw Error("Unexpected test fixture");
        }
      };
      const own=await seed(owner,"Haiti"), foreign=await seed(other,"Canada");
      const scope="/admin/module-reviews/"+module.split("_")[0];
      const list=async(country:string)=> (await request(admin,scope+"/items?catalog=local&country="+country)).items.filter((item:any)=>item.entityTable===module).map((item:any)=>item.entityId);
      const reason={country:"Haiti", reason:"QA review"};
      const action=(id:number,name:string)=>scope+"/"+module+"/"+id+"/"+name;
      const queue=await list("Haiti");
      expect(queue).toContain(own);
      expect(queue).not.toContain(foreign);
      expect(await list("Canada")).toEqual([]);
      await request(owner,action(own,"reject"),403,reason);
      await request(admin,action(foreign,"reject"),403,reason);
      await request(admin,action(foreign,"delete"),403,reason);
      await request(admin,action(own,"reject"),400,{country:"Haiti"});
      await request(admin,action(own,"reject"),200,reason);
      expect((await pool.query("SELECT review_status FROM "+module+" WHERE id=$1",[own])).rows[0].review_status).toBe("rejected");
      await request(admin,action(own,"delete"),200,reason);
      expect(await list("Haiti")).not.toContain(own);
      expect((await pool.query("SELECT review_status FROM "+module+" WHERE id=$1",[foreign])).rows[0].review_status).toBe("approved");
      return;
    }
    if (module.endsWith("handoff")) {
      await pool.query(handoffSchema);
      await pool.query("ALTER TABLE users ADD COLUMN IF NOT EXISTS kyc_status TEXT NOT NULL DEFAULT 'not_submitted'");
      const buyer=await user("Haiti");
      const order=(await pool.query(
        "INSERT INTO transactions (user_id,seller_user_id,type,amount,payment_method,payment_status,delivery_method,listing_country,shipping_city,shipping_street) VALUES ($1,$2,'purchase',12,'qa','completed','self_delivery','Haiti','Port-au-Prince','Test address') RETURNING id",
        [buyer,owner])).rows[0].id;
      const url="/handoffs/"+order, door=module==="Doorstep handoff";
      const act=(action:string,status=200,body={})=>request(owner,url,status,{action,...body});
      await request(null,url,401);
      await request(other,url,404);
      await request(buyer,url,200,{action:"preference",doorstep:door,instructions:"QA private instructions"});
      expect((await act("accept",403)).error).toBe("VERIFY_IDENTITY");
      await pool.query("UPDATE users SET kyc_status='approved' WHERE id=$1",[owner]);
      await act("accept");
      await act("depart",409);
      await act("prepare");
      await act("depart");
      await act("arrive");
      const view=await request(buyer,url);
      expect(view.stage).toBe("arrived");
      expect((await request(owner,url)).pin).toBeUndefined();
      expect((await request(admin,"/admin"+url)).pin).toBeUndefined();
      if (door) {
        expect(view.doorstep).toBe(true);
        expect(view).not.toHaveProperty('pin');
        const proof={place:"front",checked:true};
        await act("finish",409,proof);
        const picture=async(background:string)=>(await sharp({create:{width:200,height:200,channels:3,background}}).jpeg().toBuffer()).toString("base64");
        const photo=await picture("#009944");
        await act("photo",200,{kind:"building",photo});
        await act("photo",200,{kind:"door",photo});
        await act("finish",409,proof);
        await act("photo",200,{kind:"door",photo:await picture("#2255bb")});
        await act("finish",200,proof);
        for (const evidence of [await request(buyer,url),await request(admin,"/admin"+url)]) {
          expect(Object.keys(evidence.photos).sort()).toEqual(["building","door"]);
        }
      } else {
        expect(view.pin).toMatch(/^\d{6}$/);
        await act("finish",400,{pin:"000000"});
        await act("finish",200,{pin:view.pin});
      }
      const result=await request(buyer,url);
      expect(result.stage).toBe("delivered");
      expect(result.instructions).toBeUndefined();
      expect(result.pin==null).toBe(true);
      expect(result.paid).toBe(false);
      expect((await pool.query("SELECT event FROM market_handoff_events WHERE order_id=$1 AND recipient=$2 ORDER BY id",[order,buyer])).rows.map(r=>r.event)).toEqual(["accept","prepare","depart","arrive","finish"]);
      await act("finish",409);
      return;
    }
    if (module==="Auto Parts") {
      const shop="/autoparts/stores/me", inventory="/autoparts/listings/me";
      const registration={name:"QA Parts "+owner,country:"Haiti",city:"Port-au-Prince",streetAddress:"QA test street",phone:"+15005550123",email:"qa@example.invalid"};
      await request(null,shop,401,registration);
      await pool.query("UPDATE users SET subscription_plan='native_business',subscription_expires_at=now()+interval '1 day' WHERE id=$1",[owner]);
      await request(owner,shop,403,{...registration,country:"Canada"});
      const {store}=await request(owner,shop,201,registration);
      expect(store.status).toBe("draft");
      const product={title:"QA test filter",quantity:4,priceMinor:2500};
      expect((await request(owner,inventory,403,product)).error).toBe("STORE_NOT_APPROVED");
      // Fixture approval only. No remote account, uploaded docs or moderation jobs.
      await pool.query("UPDATE autoparts_stores SET status='approved' WHERE id=$1",[store.id]);
      const {listing}=await request(owner,inventory,201,product);
      const manage=inventory+"/"+listing.id, detail="/autoparts/listings/"+listing.id;
      expect(listing.status).toBe("draft");
      await request(null,detail+"?country=Haiti",404);
      await request(owner,detail);
      await request(other,manage,403,{title:"QA change"},"PATCH");
      expect((await request(owner,manage,200,{title:"QA edited filter",quantity:7},"PATCH")).listing.stockQuantity).toBe(7);
      await pool.query("UPDATE autoparts_listings SET status='published',review_status='approved' WHERE id=$1",[listing.id]);
      await request(null,detail,400);
      expect((await request(null,detail+"?country=Haiti")).listing.title).toBe("QA edited filter");
      await request(other,detail+"?country=Haiti",404);
      await request(admin,detail+"?country=Canada",404);
      await request(admin,detail+"?country=Haiti");
      await request(other,manage,403,undefined,"DELETE");
      expect((await request(owner,manage,200,undefined,"DELETE")).deletedId).toBe(listing.id);
      await request(owner,detail,404);
      return;
    }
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
    await pool.query("DELETE FROM wholesale_products WHERE seller_id=ANY($1::int[])",[ids]);
    for (const business of ["beauty_businesses","restaurants","services_businesses"]) {
      await pool.query("DELETE FROM "+business+" WHERE owner_id=ANY($1::int[])",[ids]);
    }
    await pool.query("DELETE FROM transactions WHERE seller_user_id=ANY($1::int[])",[ids]);
    await pool.query("DELETE FROM autoparts_admin_audit_logs WHERE actor_id=ANY($1::int[])",[ids]);
    await pool.query("DELETE FROM autoparts_stores WHERE owner_id=ANY($1::int[])",[ids]);
    await pool.query("DELETE FROM admin_logs WHERE admin_id=ANY($1::int[])",[ids]);
    await pool.query("DELETE FROM users WHERE id=ANY($1::int[])",[ids]);
  }
},30000);
