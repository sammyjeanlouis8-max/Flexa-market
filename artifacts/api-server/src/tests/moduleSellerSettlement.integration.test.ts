import { expect,it,vi } from "vitest";
import { randomInt,randomUUID } from "node:crypto";
import { db,pool } from "@workspace/db";
import Stripe from "stripe";
import { authorizeModulePayout, prepareModulePayout,settleVerifiedModulePayout,storeModulePayout,queueModuleRefund,recoverModuleRefund,refundWholesaleFmCardInTx,recoverWholesaleFmCardRefund,moduleWalletRecoveryOutstanding } from "../lib/moduleSellerSettlement";
import { modulePayoutReference } from "../lib/moduleSellerPayoutPolicy";
import { sql } from "drizzle-orm";

it.each([false,true])("Angro FM Card refund (seller released=%s) restores buyer funds once and recovers seller funds without a negative wallet", async (released) => {
  const url=new URL(process.env.DATABASE_URL??"");
  if(url.hostname!=="127.0.0.1"||url.pathname!=="/flexa_qa") throw new Error("Disposable DB required");
  const users:number[]=[];
  let quoteId:number|undefined,paymentId:number|undefined,orderId:number|undefined;
  const provider={paymentIntents:{retrieve:vi.fn()},transfers:{list:vi.fn(),create:vi.fn()}} as unknown as Stripe;
  vi.stubEnv("MODULE_SELLER_PAYOUTS_ENABLED","true");
  vi.stubEnv("MODULE_SELLER_RELEASE_ENABLED","true");
  try {
    async function user() {
      const r=await pool.query("INSERT INTO users(name,email,password_hash,country) VALUES ('QA',$1,'disabled','Haiti') RETURNING id",[randomUUID()+"@example.invalid"]);
      users.push(Number(r.rows[0].id)); return users.at(-1)!;
    }
    const buyer=await user(), seller=await user();
    const q=await pool.query("INSERT INTO wholesale_quotations(public_ref,buyer_id,seller_id,status,currency,total,total_minor,subtotal,version) VALUES ($1,$2,$3,'accepted','USD',100,10000,100,1) RETURNING id",["WQ-"+randomUUID(),buyer,seller]);
    quoteId=Number(q.rows[0].id);
    const ref="WPR-"+randomUUID();
    const p=await pool.query("INSERT INTO wholesale_payment_requests(public_ref,quotation_id,buyer_id,seller_id,amount_minor,platform_commission_minor,currency,status,allowed_methods,payment_method_used,paid_at) VALUES ($1,$2,$3,$4,10000,1000,'USD','paid','stripe,fm_card','fm_card',now()) RETURNING id",[ref,quoteId,buyer,seller]);
    const payment=Number(p.rows[0].id); paymentId=payment;
    const o=await pool.query("INSERT INTO wholesale_orders(public_ref,quotation_id,payment_request_id,buyer_id,seller_id,status,total_minor,currency,paid_at) VALUES ($1,$2,$3,$4,$5,'payment_confirmed',10000,'USD',now()) RETURNING id",["WO-"+randomUUID(),quoteId,payment,buyer,seller]);
    orderId=Number(o.rows[0].id);
    await pool.query("UPDATE wholesale_payment_requests SET order_id=$1 WHERE id=$2",[orderId,payment]);
    await db.transaction(async tx=>{
      const snap=await prepareModulePayout(tx,"wholesale",payment,10000,"USD");
      expect(snap?.sellerMinor).toBe(9000);
      expect(snap?.route).toBe("fm_wallet");
      await tx.execute(sql`INSERT INTO wallet_transactions(user_id,type,amount_usd,status,payment_ref) VALUES(${buyer},'wholesale_fm_card_debit',-100,'completed',${ref})`);
      await storeModulePayout(tx,snap,"fm_card",ref);
      await storeModulePayout(tx,snap,"fm_card",ref);
    });
    const load=async()=> (await pool.query("SELECT * FROM module_seller_settlements WHERE module='wholesale' AND order_id=$1",[payment])).rows[0];
    const balance=async()=>Number((await pool.query("SELECT COALESCE((SELECT balance_usd FROM promo_wallets WHERE user_id=$1),0) AS balance",[seller])).rows[0].balance);
    const attempt=async()=>db.transaction(async tx=>settleVerifiedModulePayout(tx,await load(),provider));
    expect(await balance()).toBe(0);
    await expect(db.transaction(tx=>authorizeModulePayout(tx,"wholesale",payment,buyer))).rejects.toThrow();
    await expect(attempt()).rejects.toThrow();
    if(!released){
      await db.transaction(async tx=>{
        expect(await refundWholesaleFmCardInTx(tx,payment,orderId!,"payment_confirmed")).toBe(true);
        await tx.execute(sql`UPDATE wholesale_orders SET status='refunded' WHERE id=${orderId!}`);
      });
      expect((await load()).status).toBe("cancelled");
      expect(await balance()).toBe(0);
      expect(Number((await pool.query("SELECT balance_usd FROM promo_wallets WHERE user_id=$1",[buyer])).rows[0].balance_usd)).toBe(100);
      await expect(db.transaction(tx=>refundWholesaleFmCardInTx(tx,payment,orderId!,"refunded"))).rejects.toThrow();
      await expect(attempt()).rejects.toThrow();
      return;
    }
    await pool.query("UPDATE wholesale_orders SET status='delivered', delivered_at=now() WHERE id=$1",[orderId]);
    await expect(db.transaction(tx=>authorizeModulePayout(tx,"wholesale",payment,seller))).rejects.toThrow();
    await db.transaction(tx=>authorizeModulePayout(tx,"wholesale",payment,buyer));
    const claims=await Promise.allSettled([attempt(),attempt()]);
    expect(claims.filter(x=>x.status==="fulfilled")).toHaveLength(1);
    expect(await balance()).toBe(90);
    expect((await load()).status).toBe("paid");
    const ledger=await pool.query("SELECT * FROM wallet_transactions WHERE payment_ref=$1",[modulePayoutReference({module:"wholesale",orderId:payment})]);
    expect(ledger.rowCount).toBe(1);
    expect(Number(ledger.rows[0].amount_usd)).toBe(90);
    expect(provider.paymentIntents.retrieve).not.toHaveBeenCalled();
    expect(provider.transfers.create).not.toHaveBeenCalled();
    // Simulate a previous spend/withdrawal so only $20 of the $90 seller credit remains.
    await pool.query("UPDATE promo_wallets SET balance_usd=20 WHERE user_id=$1",[seller]);
    await db.transaction(async tx=>{
      expect(await refundWholesaleFmCardInTx(tx,payment,orderId!,"delivered")).toBe(true);
      await tx.execute(sql`UPDATE wholesale_orders SET status='refunded' WHERE id=${orderId!}`);
    });
    expect(await balance()).toBe(0);
    expect((await load())).toMatchObject({recovery_target_minor:9000,recovered_minor:2000,recovery_pending:1});
    expect(await db.transaction(tx=>moduleWalletRecoveryOutstanding(tx,seller))).toBe(true);
    expect(Number((await pool.query("SELECT balance_usd FROM promo_wallets WHERE user_id=$1",[buyer])).rows[0].balance_usd)).toBe(100);
    await expect(db.transaction(tx=>refundWholesaleFmCardInTx(tx,payment,orderId!,"refunded"))).rejects.toThrow();
    await recoverWholesaleFmCardRefund(ref);
    expect((await load()).recovered_minor).toBe(2000);
    // Later incoming seller earnings cover the outstanding amount.
    await pool.query("UPDATE promo_wallets SET balance_usd=80 WHERE user_id=$1",[seller]);
    await Promise.all([recoverWholesaleFmCardRefund(ref),recoverWholesaleFmCardRefund(ref)]);
    expect(await balance()).toBe(10);
    expect((await load())).toMatchObject({recovery_target_minor:9000,recovered_minor:9000,recovery_pending:0});
    expect(await db.transaction(tx=>moduleWalletRecoveryOutstanding(tx,seller))).toBe(false);
    expect(Number((await pool.query("SELECT SUM(amount_usd) AS total FROM wallet_transactions WHERE user_id=$1 AND type='module_refund_recovery'",[seller])).rows[0].total)).toBe(-90);
    expect(Number((await pool.query("SELECT SUM(amount_usd) AS total FROM wallet_transactions WHERE user_id=$1 AND type='wholesale_fm_card_refund'",[buyer])).rows[0].total)).toBe(100);
  } finally {
    vi.unstubAllEnvs();
    if(paymentId) await pool.query("DELETE FROM module_seller_settlements WHERE module='wholesale' AND order_id=$1",[paymentId]);
    if(orderId) await pool.query("DELETE FROM wholesale_orders WHERE id=$1",[orderId]);
    if(paymentId) await pool.query("DELETE FROM wholesale_payment_requests WHERE id=$1",[paymentId]);
    if(quoteId) await pool.query("DELETE FROM wholesale_quotations WHERE id=$1",[quoteId]);
    if(users.length) {
      await pool.query("DELETE FROM wallet_transactions WHERE user_id=ANY($1::int[])",[users]);
      await pool.query("DELETE FROM promo_wallets WHERE user_id=ANY($1::int[])",[users]);
      await pool.query("DELETE FROM users WHERE id=ANY($1::int[])",[users]);
    }
  }
},120000);

it.each(["wholesale","restaurant","restaurant_reservation","beauty","services","autoparts"] as const)(
  "%s: pays the seller from a verified Stripe platform charge after module completion only",async module=>{
    const url=new URL(process.env.DATABASE_URL??"");
    if(url.hostname!=="127.0.0.1"||url.pathname!=="/flexa_qa") throw new Error("Disposable DB required");
    const cleanup:Array<{table:string;id:number}>=[];
    const users:number[]=[];
    let id=0;
    let ref="pi_qa_"+randomUUID();
    const qa=randomUUID();
    const sandbox=process.env.FLEXA_MODULE_SANDBOX==="1";
    const key=process.env.STRIPE_TEST_SECRET_KEY??"";
    if(sandbox && !key.startsWith("sk_test_")) throw new Error("Test-mode Stripe key required");
    const realStripe=sandbox?new Stripe(key,{apiVersion:"2024-06-20" as any}):null;
    const destination="acct_1UrzDlBmGhy1npmF";
    const country=sandbox?"United States":"Haiti";
    let createdPayment:string|undefined;
    if(realStripe){
      expect((await realStripe.accounts.retrieve()).id).toBe("acct_1UryedBmGhz0vgbw");
      expect((await realStripe.balance.retrieve()).livemode).toBe(false);
      const account=await realStripe.accounts.retrieve(destination);
      expect(account.country).toBe("US");
      expect(account.capabilities?.transfers).toBe("active");
      expect(account.payouts_enabled).toBe(true);
      // Only guarded test mode is passed to the existing Stripe client helper.
      vi.stubEnv("STRIPE_SECRET_KEY",key);
      vi.stubEnv("STRIPE_PUBLISHABLE_KEY","pk_test_qa_unused");
    }
    vi.stubEnv("MODULE_SELLER_PAYOUTS_ENABLED","true");
    vi.stubEnv("MODULE_SELLER_RELEASE_ENABLED","true");
    try{
      async function seed(table:string,columns:string,values:unknown[]) {
        // Table and columns are hardcoded fixture identifiers only.
        if(sandbox && ["wholesale_payment_requests","restaurant_orders","restaurant_reservations","beauty_appointments","services_bookings","autoparts_orders"].includes(table)){
          columns="id,"+columns; values=[randomInt(1000000000,2000000000),...values];
        }
        const params=values.map((_,i)=>"$"+(i+1)).join(",");
        const result=await pool.query(`INSERT INTO ${table} (${columns}) VALUES (${params}) RETURNING id`,values);
        const id=Number(result.rows[0].id);cleanup.push({table,id});return id;
      }
      const buyer=await seed("users","name,email,password_hash,country",["QA",randomUUID()+"@example.invalid","disabled",country]);
      const seller=await seed("users","name,email,password_hash,country",["QA",randomUUID()+"@example.invalid","disabled",country]);
      users.push(buyer,seller);
      if(realStripe) await pool.query("UPDATE users SET stripe_account_id=$2,stripe_account_status='active' WHERE id=$1",[seller,destination]);
      let completeSql:string;
      let sourceTable:string;
      const currency=realStripe && module==="restaurant"?"CAD":"USD";
      let gross=10000,mode:"full"|"deposit"="full";
      if(module==="wholesale"){
        const quoteId=await seed("wholesale_quotations","public_ref,buyer_id,seller_id,status,currency,subtotal,total,total_minor",["WQ-"+randomUUID(),buyer,seller,"accepted","USD",100,100,10000]);
        id=await seed("wholesale_payment_requests","public_ref,quotation_id,buyer_id,seller_id,amount_minor,platform_commission_minor,currency,status,allowed_methods,payment_method_used,stripe_payment_intent_id,paid_at",["WPR-"+randomUUID(),quoteId,buyer,seller,10000,1000,"USD","paid","stripe","stripe",ref,new Date()]);
        const order=await seed("wholesale_orders","public_ref,quotation_id,payment_request_id,buyer_id,seller_id,status,total_minor,currency,paid_at",["WO-"+randomUUID(),quoteId,id,buyer,seller,"payment_confirmed",10000,"USD",new Date()]);
        await pool.query("UPDATE wholesale_payment_requests SET order_id=$1 WHERE id=$2",[order,id]);
        sourceTable="wholesale_payment_requests";
        completeSql="UPDATE wholesale_orders SET status='delivered',delivered_at=now() WHERE payment_request_id=$1";
      }else if(module==="restaurant"||module==="restaurant_reservation"){
        const business=await seed("restaurants","owner_id,name,country,city",[seller,"QA",country,"Delmas"]);
        if(module==="restaurant"){
          id=await seed("restaurant_orders","restaurant_id,customer_id,status,payment_status,currency,total_minor,subtotal_minor,platform_commission_minor,stripe_payment_intent_id",[business,buyer,"confirmed","paid",currency,10000,10000,1000,ref]);
          sourceTable="restaurant_orders";
          completeSql="UPDATE restaurant_orders SET status='delivered',pin_confirmed_at=now() WHERE id=$1";
        }else{
          gross=2000;mode="deposit";
          id=await seed("restaurant_reservations","restaurant_id,customer_id,dish_name,reservation_date,reservation_time,status,payment_status,currency,amount_due_minor,commission_base_minor,platform_commission_minor,stripe_payment_intent_id",[business,buyer,"QA","2027-01-02","14:00","confirmed","paid","USD",2000,10000,1000,ref]);
          sourceTable="restaurant_reservations";
          completeSql="UPDATE restaurant_reservations SET status='completed' WHERE id=$1";
        }
      }else if(module==="beauty"){
        const business=await seed("beauty_businesses","owner_id,business_type,name,country,city",[seller,"beauty_studio","QA",country,"Delmas"]);
        const service=await seed("beauty_services","business_id,name,price_minor",[business,"QA",10000]);
        gross=2000;mode="deposit";
        id=await seed("beauty_appointments","business_id,customer_id,service_id,status,payment_status,starts_at,ends_at,service_name_snapshot,duration_minutes_snapshot,price_minor_snapshot,deposit_minor_snapshot,flexa_fee_minor_snapshot,payment_mode,currency,total_minor,stripe_payment_intent_id",[business,buyer,service,"in_progress","deposit_paid",new Date("2027-01-01T10:00Z"),new Date("2027-01-01T11:00Z"),"QA",60,10000,2000,1000,"deposit","USD",10000,ref]);
        sourceTable="beauty_appointments";
          completeSql="UPDATE beauty_appointments SET status='completed',completed_at=now() WHERE id=$1";
      }else if(module==="services"){
        const business=await seed("services_businesses","owner_id,business_type,name,country,city",[seller,"service_company","QA",country,"Delmas"]);
        const service=await seed("services_offerings","business_id,name,price_minor",[business,"QA",10000]);
        gross=2000;mode="deposit";
        id=await seed("services_bookings","business_id,customer_id,offering_id,status,payment_status,starts_at,ends_at,service_name_snapshot,duration_minutes_snapshot,price_minor_snapshot,deposit_minor_snapshot,platform_commission_minor,currency,total_minor,stripe_payment_intent_id",[business,buyer,service,"in_progress","deposit_paid",new Date("2027-01-01T10:00Z"),new Date("2027-01-01T11:00Z"),"QA",60,10000,2000,1000,"USD",10000,ref]);
        sourceTable="services_bookings";
          completeSql="UPDATE services_bookings SET status='completed',completed_at=now() WHERE id=$1";
      }else{
        const store=await seed("autoparts_stores","owner_id,name,country,city",[seller,"QA",country,"Delmas"]);
        const listing=await seed("autoparts_listings","store_id,title,price_minor",[store,"QA",10000]);
        id=await seed("autoparts_orders","buyer_id,seller_id,store_id,listing_id,unit_price_minor,total_minor,platform_commission_minor,currency,payment_status,stripe_payment_intent_id,status",[buyer,seller,store,listing,10000,10000,1000,"USD","paid",ref,"shipped"]);
        sourceTable="autoparts_orders";
          completeSql="UPDATE autoparts_orders SET status='delivered',delivered_at=now() WHERE id=$1";
      }
      const snapshot=await prepareModulePayout(db,module,id,gross,currency,mode);
      expect(snapshot?.sellerMinor).toBe(gross-1000);
      if(!snapshot) throw new Error("No settlement snapshot");
      const {modulePayoutMetadata,modulePayoutTransferGroup}=await import("../lib/moduleSellerPayoutPolicy");
      if(realStripe){
        const group=modulePayoutTransferGroup(snapshot);
        const prior=await realStripe.transfers.list({transfer_group:group,limit:2});
        expect(prior.data).toHaveLength(0);
        expect(prior.has_more).toBe(false);
        const payment=await realStripe.paymentIntents.create({amount:gross,currency:currency.toLowerCase(),payment_method:"pm_card_bypassPending",
          payment_method_types:["card"],capture_method:"automatic",confirm:true,metadata:{...modulePayoutMetadata(snapshot),qa_run:qa}},
          {idempotencyKey:qa+"-charge"});
        createdPayment=payment.id;
        expect(payment.livemode).toBe(false);
        expect(payment.status).toBe("succeeded");
        expect(payment.amount_received).toBe(gross);
        ref=payment.id;
        await pool.query(`UPDATE ${sourceTable} SET stripe_payment_intent_id=$1 WHERE id=$2`,[ref,id]);
      }
      await storeModulePayout(db,snapshot,"stripe",ref);
      const retrieve=vi.fn().mockResolvedValue({id:ref,status:"succeeded",currency:"usd",amount:gross,amount_received:gross,livemode:false,
        metadata:modulePayoutMetadata(snapshot),latest_charge:{id:"ch_qa_"+randomUUID(),livemode:false,currency:"usd",amount:gross,amount_captured:gross,paid:true,captured:true,disputed:false,amount_refunded:0,refunded:false}});
      const provider=realStripe??({paymentIntents:{retrieve},transfers:{create:vi.fn(),list:vi.fn()}} as unknown as Stripe);
      const load=async()=> (await pool.query("SELECT * FROM module_seller_settlements WHERE module=$1 AND order_id=$2",[module,id])).rows[0];
      const run=async()=>db.transaction(async tx=>settleVerifiedModulePayout(tx,await load(),provider));
      await expect(run()).rejects.toThrow();
      if(realStripe) expect((await realStripe.transfers.list({transfer_group:modulePayoutTransferGroup(snapshot),limit:2})).data).toHaveLength(0);
      else expect(retrieve).not.toHaveBeenCalled();
      await pool.query(completeSql,[id]);
      if(module==="restaurant_reservation"||module==="autoparts"||module==="wholesale") await db.transaction(tx=>authorizeModulePayout(tx,module,id,buyer));
      if(realStripe && currency!=="USD"){
        // Stripe may attach the authoritative FX balance transaction after the
        // payment succeeds. Keep funds held until it actually exists.
        let available=false;
        for(let i=0;i<20;i++){
          const pi=await realStripe.paymentIntents.retrieve(ref,{expand:["latest_charge"]});
          const charge=pi.latest_charge as Stripe.Charge;
          if(charge.balance_transaction){available=true;break;}
          await new Promise(resolve=>setTimeout(resolve,1500));
        }
        expect(available).toBe(true);
      }
      await run();
      await expect(run()).rejects.toThrow();
      expect((await load()).status).toBe("paid");
      const wallet=await pool.query("SELECT COALESCE((SELECT balance_usd FROM promo_wallets WHERE user_id=$1),0) balance_usd",[seller]);
      expect(Number(wallet.rows[0].balance_usd)).toBe(realStripe?0:(gross-1000)/100);
      if(realStripe){
        const transfers=await realStripe.transfers.list({transfer_group:modulePayoutTransferGroup(snapshot),limit:2});
        expect(transfers.has_more).toBe(false);
        expect(transfers.data).toHaveLength(1);
        expect(transfers.data[0]).toMatchObject({amount:(await load()).settlement_seller_minor,currency:"usd",livemode:false,destination,amount_reversed:0});
        if(currency!=="USD") expect((await load()).settlement_gross_minor).not.toBe(gross);
      }
      const ledger=await pool.query("SELECT * FROM wallet_transactions WHERE payment_ref=$1",[modulePayoutReference({module,orderId:id})]);
      expect(ledger.rowCount).toBe(1);
      if(!realStripe) {
        expect(provider.transfers.create).not.toHaveBeenCalled();
        const original=await retrieve();
        const refundAmount=Math.floor(gross/2);
        retrieve.mockResolvedValue({...original,latest_charge:{...original.latest_charge,amount_refunded:refundAmount}});
        const refundProvider={...provider,refunds:{list:()=>[{charge:original.latest_charge.id,currency:"usd",amount:refundAmount,status:"succeeded"}]}} as unknown as Stripe;
        await queueModuleRefund(ref);
        await recoverModuleRefund(ref,refundProvider);
        const recovered=Math.round((gross-1000)*refundAmount/gross);
        expect((await load()).recovered_minor).toBe(recovered);
        await queueModuleRefund(ref);
        await recoverModuleRefund(ref,refundProvider);
        expect((await load()).recovered_minor).toBe(recovered);
        expect(Number((await pool.query("SELECT balance_usd FROM promo_wallets WHERE user_id=$1",[seller])).rows[0].balance_usd)).toBeCloseTo((gross-1000-recovered)/100);
      } else if(module==="restaurant") {
        const refund=await realStripe.refunds.create({payment_intent:ref,amount:Math.floor(gross/2)},{idempotencyKey:qa+"-partial"});
        expect(refund.status).toBe("succeeded");
        await queueModuleRefund(ref);
        await recoverModuleRefund(ref,realStripe);
        const target=Math.round((await load()).settlement_seller_minor*0.5);
        expect((await load()).recovered_minor).toBe(target);
        await queueModuleRefund(ref);
        await recoverModuleRefund(ref,realStripe);
        expect((await load()).recovered_minor).toBe(target);
      }
    }finally{
      // Reverse and refund only uniquely tagged sandbox objects owned by this run.
      try{
        if(realStripe && createdPayment){
          const {modulePayoutTransferGroup}=await import("../lib/moduleSellerPayoutPolicy");
          const payment=await realStripe.paymentIntents.retrieve(createdPayment);
          expect(payment.livemode).toBe(false);
          expect(payment.metadata.qa_run).toBe(qa);
          const source=typeof payment.latest_charge==="string"?payment.latest_charge:payment.latest_charge?.id;
          const transfers=await realStripe.transfers.list({transfer_group:modulePayoutTransferGroup({module,orderId:id}),limit:10});
          expect(transfers.has_more).toBe(false);
          for(const transfer of transfers.data){
            expect(transfer.livemode).toBe(false);
            expect(transfer.destination).toBe(destination);
            expect(transfer.metadata.modulePayoutOrderId).toBe(String(id));
            expect(transfer.metadata.modulePayoutModule).toBe(module);
            expect(transfer.source_transaction).toBe(source);
            if(transfer.amount>transfer.amount_reversed) await realStripe.transfers.createReversal(transfer.id,{amount:transfer.amount-transfer.amount_reversed},{idempotencyKey:qa+"-reverse-"+transfer.id});
          }
        }
      }finally{
        if(realStripe && createdPayment){
          const payment=await realStripe.paymentIntents.retrieve(createdPayment);
          expect(payment.livemode).toBe(false);
          expect(payment.metadata.qa_run).toBe(qa);
          if(payment.status==="succeeded"){
            const refund=await realStripe.refunds.create({payment_intent:createdPayment},{idempotencyKey:qa+"-refund"});
            expect(refund.status).toBe("succeeded");
          }
        }
        vi.unstubAllEnvs();
      }
      if(id) await pool.query("DELETE FROM module_seller_settlements WHERE module=$1 AND order_id=$2",[module,id]);
      if(users.length){
        await pool.query("DELETE FROM wallet_transactions WHERE user_id=ANY($1::int[])",[users]);
        await pool.query("DELETE FROM promo_wallets WHERE user_id=ANY($1::int[])",[users]);
      }
      for(const row of cleanup.reverse()) await pool.query(`DELETE FROM ${row.table} WHERE id=$1`,[row.id]);
    }
},120000);
