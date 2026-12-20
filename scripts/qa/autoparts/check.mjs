import assert from "node:assert/strict";
import {offers,assign,recordAutopartsRefund as refund,setup,client,handlers,api,createAutopartsPaymentIntent as pay,markAutopartsOrderPaidFromStripe as paid,markAutopartsOrderPaymentFailed as failed} from "./fixture.ts";
await setup();
const exec=s=>client.exec(s), one=async s=>(await client.query(s)).rows[0];
await exec(`insert into autoparts_stores(id,owner_id,country,status) values (1,8,'HT','approved');
insert into autoparts_listings(id,store_id,country,status,quantity,currency,price_minor) values (1,1,'HT','published',1,'USD',1000);
insert into autoparts_part_requests(id,user_id,status) values (1,2,'open');
insert into autoparts_part_offers(id,request_id,store_id,merchant_id,listing_id,status,price_minor,currency)
values (1,1,1,8,1,'pending',1000,'USD'),(2,1,1,8,1,'pending',1000,'HTG');`);
async function call(path,body,id=1,userId=2){
 const res={status(n){this.code=n;return this},json(data){this.data=data},code:200};
 await handlers['/autoparts/'+path]({body,params:{id},userId},res);
 return res;
}
const accept=(id,body={})=>call("part-offers/:id/accept",body,id);
assert.equal((await accept(2)).code,409);
assert.equal((await accept(1,{quantity:0})).code,400);
assert.equal((await accept(1,{fulfillmentMode:"delivery"})).code,400);
await exec("alter table autoparts_orders add constraint simulate_failure check (quantity < 0)");
await assert.rejects(accept(1));
assert.equal((await one("select status from autoparts_part_requests")).status,"open");
assert.equal((await one("select count(*) from autoparts_part_offers where status='pending'")).count,2);
await exec("alter table autoparts_orders drop constraint simulate_failure");
const winner=await accept(1);
assert.equal(winner.code,201);
assert.equal((await accept(1)).code,409);
console.log("PASS currency, quantity, delivery, rollback, single acceptance");
const purchase={listingId:1,checkoutKey:"key_1",fulfillmentMode:"delivery",shippingAddress:"A",shippingCity:"Town"};
const buy=async (change={})=>call("orders",{...purchase,...change},1,3);
const order=(await buy()).data.order;
assert.equal((await buy()).data.order.id,order.id);
assert.equal((await buy({shippingAddress:"B"})).code,409);
assert.equal((await buy({fulfillmentMode:"pickup"})).code,409);
assert.equal((await buy({checkoutKey:"key_2",shippingAddress:"B"})).data.order.shippingAddress,"B");
console.log("PASS checkout retry, changed address, pickup, new key");
let intents=[],keys=[];
api.create=async(p,opts)=>{keys.push(opts.idempotencyKey);const pi={...p,id:"pi_"+intents.length,client_secret:"secret",status:"requires_payment_method"};intents.push(pi);return pi};
api.retrieve=async id=>intents.find(x=>x.id===id);
api.cancel=async id=>{const pi=await api.retrieve(id);pi.status="canceled";return pi};
const a={orderId:winner.data.order.id,listingId:1,buyerId:2},b={orderId:order.id,listingId:1,buyerId:3};
await exec("update autoparts_stores set status='suspended'");
assert.equal((await pay(a)).error,"STORE_UNAVAILABLE");
assert.equal(intents.length,0);
await exec("update autoparts_stores set status='approved'");
const first=await pay(a);
await exec("update autoparts_stores set status='suspended'");
assert.equal((await pay(a)).error,"STORE_UNAVAILABLE");
await exec("update autoparts_stores set status='approved'");
console.log("PASS suspended store blocks new and resumed payment requests");
assert.equal(first.paymentIntentId,"pi_0");
assert.equal((await pay(a)).paymentIntentId,"pi_0");
assert.equal((await pay(b)).error,"INSUFFICIENT_STOCK");
intents[0].status="processing";
assert.equal((await pay(a)).error,"PAYMENT_PENDING");
assert.equal(intents.length,1);
await exec("update autoparts_orders set updated_at=now()-interval '1 hour' where stripe_payment_intent_id='pi_0'");
assert.equal((await pay(b)).error,"INSUFFICIENT_STOCK");
intents[0].status="requires_payment_method";
assert.equal((await pay(b)).paymentIntentId,"pi_1");
assert.equal(intents[0].status,"canceled");
console.log("PASS intent reuse, stock reservation, processing hold, expired hold");
const stock=async()=> (await one("select quantity from autoparts_listings")).quantity;
await paid("pi_1",1000,"htg");
await paid("pi_1",900,"usd");
assert.equal(await stock(),1);
intents[1].status="succeeded";intents[1].amount_received=1000;
await pay(b);
await paid("pi_1",1000,"usd");
await failed("pi_1");
assert.equal(await stock(),0);
assert.equal((await one("select payment_status from autoparts_orders where stripe_payment_intent_id='pi_1'")).payment_status,"paid");
assert.equal((await pay(a)).error,"INSUFFICIENT_STOCK");
assert.equal(intents.length,2);
console.log("PASS currency/amount mismatch, settlement, duplicate webhook, late failure, stock");
assert.equal((await buy()).data.order.id,order.id);
await exec("update autoparts_listings set price_minor=1200");
const receipt=await buy();
assert.equal(receipt.code,200);
assert.equal(receipt.data.order.id,order.id);
assert.equal(receipt.data.order.totalMinor,1000);
assert.equal(receipt.data.order.paymentStatus,"paid");
await exec("update autoparts_listings set price_minor=1000");
assert.equal((await buy({checkoutKey:"empty"})).code,400);
console.log("PASS settled receipt retains historical price");
console.log("PASS paid last-unit retry and stock rejection for a new purchase");
await exec("update autoparts_listings set quantity=1");
const old=(await buy({checkoutKey:"first"})).data.order;
const oldPay={orderId:old.id,listingId:1,buyerId:3};
assert.equal((await pay(oldPay)).paymentIntentId,"pi_2");
const replacement={checkoutKey:"replacement",replacesCheckoutKey:"first",shippingAddress:"B"};
intents[2].status="processing";
assert.equal((await buy(replacement)).code,409);
for (const replacesCheckoutKey of ["replacement","first"]) {
  const third=await buy({checkoutKey:"third",replacesCheckoutKey,shippingAddress:"C"});
  assert.equal(third.code,409);
}
assert.equal(intents.length,3);
console.log("PASS repeated address edits cannot skip an unresolved intent");
intents[2].status="requires_payment_method";
const next=await buy(replacement);
assert.equal(next.code,201);
assert.equal(next.data.order.shippingAddress,"B");
assert.equal((await buy(replacement)).data.order.id,next.data.order.id);
assert.equal(intents[2].status,"canceled");
assert.equal((await pay(oldPay)).error,"ORDER_NOT_PAYABLE");
assert.equal((await pay({...oldPay,orderId:next.data.order.id})).paymentIntentId,"pi_3");
console.log("PASS replacing a reserved order, processing refusal, replay");


const action=(name,userId,body={})=>call("orders/:id/"+name,body,order.id,userId);
assert.equal((await action("confirm-delivered",8)).code,403);
assert.equal((await action("confirm-delivered",3)).code,409);
assert.equal((await action("review",3,{overallRating:5})).code,400);
await exec("update autoparts_orders set fulfillment_mode='carrier' where stripe_payment_intent_id='pi_1'");
assert.equal((await action("ship",8)).code,400);
assert.equal((await action("ship",8,{carrier:"test",trackingNumber:"ABC"})).code,200);
assert.equal((await action("confirm-delivered",3)).code,200);
assert.equal((await action("ship",8,{carrier:"test",trackingNumber:"ABC"})).code,409);
assert.equal((await action("review",3,{overallRating:7})).code,400);
assert.equal((await action("review",3,{overallRating:5})).code,201);
assert.equal((await action("review",3,{overallRating:5})).code,409);
console.log("PASS delivery authority, tracking, terminal state and review eligibility");

await exec(`update autoparts_orders set created_at='2025-01-31',paid_at='2025-02-01' where stripe_payment_intent_id='pi_1';
insert into autoparts_orders(store_id,currency,total_minor,status,payment_status,paid_at)
values(1,'HTG',55000,'delivered','paid','2025-02-02');`);
async function report(from="2025-02-01"){
  const res={status(n){this.code=n;return this},json(data){this.data=data},code:200};
  await handlers["/autoparts/center/:storeId/revenue"]({params:{storeId:1},userId:8,query:{from,to:"2025-03-01"}},res);
  return res;
}
assert.equal((await report("invalid")).code,400);
const revenue=(await report()).data;
assert.equal(revenue.byCurrency.length,2);
assert.equal(revenue.byCurrency.find(x=>x.currency==="HTG").totalMinor,55000);
assert.equal(revenue.totalMinor,1000);
assert.equal(revenue.breakdown.collectedMinor,1000);
assert.equal(revenue.series[0].day,"2025-02-01");
await refund("pi_1","re_1",300,"usd");
await refund("pi_1","re_1",300,"usd");
const partial=(await report()).data;
assert.equal(partial.breakdown.refundedMinor,300);
assert.equal(partial.totalMinor,700);
assert.equal(partial.series[0].totalMinor,700);
await refund("pi_1","re_2",700,"usd");
const full=(await report()).data;
assert.equal(full.totalMinor,0);
assert.equal(full.breakdown.refundedMinor,1000);
assert.equal((await pay(b)).error,"ORDER_NOT_PAYABLE");
console.log("PASS UTC payment period, per-currency totals, partial and full refunds, duplicate events");

for(let i=0;i<12;i++){
  const id="hold_"+i;
  intents.push({id,status:i<9?"processing":"requires_payment_method"});
  await client.query("insert into autoparts_orders(listing_id,quantity,payment_status,stripe_payment_intent_id,updated_at) values(1,1,'unpaid',$1,now()-interval '2 hours')",[id]);
}
await pay(a);
assert.equal((await one("select count(*)::int as n from autoparts_orders where stripe_payment_intent_id like 'hold_%' and payment_status='canceled'")).n,3);
console.log("PASS stale reservation pagination past protected processing intents");
await exec(`update autoparts_listings set review_status='approved', catalog_product_id=42 where id=1;
insert into autoparts_listings(id,catalog_product_id,store_id,status,review_status) values(2,43,1,'published','approved');
insert into autoparts_fitment(catalog_product_id,make,model,year_from,year_to,engine,trim,status) values
(42,'Toyota','Camry',2018,2021,'V6','SE','verified'),
(42,'Toyota','Camry',2018,2021,'I4','LE','verified'),
(43,'Toyota','Camry',2018,2021,'V6','LE','possible');`);
async function find(params){
  const res={json(v){this.data=v}};
  await handlers["/autoparts/products/search"]({query:{vehicleMake:"toyota",vehicleModel:"CAMRY",vehicleYear:2019,...params}},res);
  return res.data.listings.map(x=>x.id);
}
assert.deepEqual(await find({vehicleEngine:"v6",vehicleTrim:"se"}),[1]);
assert.deepEqual(await find({vehicleEngine:"V6",vehicleTrim:"LE"}),[]);
assert.deepEqual(await find({listingId:2}),[]);
assert.deepEqual(await find({vehicleYear:2022}),[]);
assert.deepEqual(await find({}),[1]);
console.log("PASS engine and trim on one verified record, listing selection and year");
const linked=(await client.query(`insert into autoparts_orders
(store_id,listing_id,buyer_id,seller_id,payment_status,status,fulfillment_mode,delivery_id,stripe_payment_intent_id,total_minor,currency)
values(1,1,3,8,'paid','preparing','livrezon',77,'pi_ready',1000,'USD') returning id`)).rows[0].id;
await exec(`insert into deliveries(id,autoparts_order_id,status,package_ready) values
(77,${linked},'waiting',false),(78,null,'waiting',false)`);
const visible=async()=> (await offers()).map(d=>d.id).sort();
assert.deepEqual(await visible(),[78]);
assert.equal((await assign(77)).length,0);
await exec("update deliveries set status='preparing' where id=77");
assert.equal((await call("orders/:id/ship",{},linked,8)).code,200);
assert.deepEqual(await visible(),[77,78]);
await refund('pi_ready','re_partial',200,'usd');
assert.deepEqual(await visible(),[77,78]);
assert.equal((await assign(77)).length,1);
await refund('pi_ready','re_balance',800,'usd');
assert.equal((await one("select status from deliveries where id=77")).status,"cancelled");
await exec("update deliveries set status='waiting',package_ready=true where id=77");
assert.deepEqual(await visible(),[78]);
assert.equal((await assign(77)).length,0);
assert.equal((await assign(78)).length,1);
console.log("PASS dispatch filtering and conditional claims before readiness and after refunds");
await client.close();

const cart=await import("./fixture.ts");
const map=new Map();
Object.defineProperty(globalThis,"localStorage",{value:{getItem:k=>map.get(k),setItem:(k,v)=>map.set(k,v)},configurable:true});
const row={listingId:1,quantity:2},other={listingId:2,quantity:1};
cart.addAutopartsCartItem(row);
cart.addAutopartsCartItem(other);
const attempt=cart.beginCartCheckout(row,17);
assert.equal(cart.beginCartCheckout(row,17).key,attempt.key);
const cartOrder={...row,buyerId:17,buyerNote:"[ck:"+attempt.key+"]",paymentStatus:"unpaid"};
cart.settleCartCheckout(cartOrder);
assert.equal(cart.readAutopartsCart().length,2);
cartOrder.paymentStatus="paid";
cart.settleCartCheckout({...cartOrder,buyerId:18});
assert.equal(cart.readAutopartsCart().length,2);
cart.addAutopartsCartItem({...row,quantity:1});
cart.settleCartCheckout(cartOrder);
cart.settleCartCheckout(cartOrder);
assert.deepEqual(cart.readAutopartsCart(),[{listingId:1,quantity:1},other]);
console.log("PASS web cart confirmation, buyer isolation, replay and additional units");
const a1=cart.beginCartCheckout(other,17);
cart.acknowledgeCartCheckout(2,a1.key);
cart.updateAutopartsCartQty(2,2);
const a2=cart.beginCartCheckout({...other,quantity:2},17);
cart.updateAutopartsCartQty(2,3);
const a3=cart.beginCartCheckout({...other,quantity:3},17);
assert.equal(a2.replaces,a1.key);
assert.equal(a3.replaces,a1.key);
console.log("PASS web retries preserve the last acknowledged checkout");
