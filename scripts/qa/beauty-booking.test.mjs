import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { stripTypeScriptTypes } from "node:module";
import vm from "node:vm";
import { calculateBeautyPayment } from "../../artifacts/api-server/src/lib/beautyPaymentPolicy.ts";
import * as mobile from "../../artifacts/mobile/lib/beautyBooking.ts";
import * as web from "../../artifacts/marketplace/src/lib/beautyBooking.ts";

const read = p => readFileSync(new URL("../../artifacts/"+p, import.meta.url), "utf8").replaceAll("\r\n","\n");
const routes = read("api-server/src/routes/beauty.ts");
const stripe = read("api-server/src/lib/beautyStripe.ts");
function section(text, from, to) {
  const i = text.indexOf(from), j = text.indexOf(to,i+1);
  assert.ok(i >= 0 && j > i,from);
  return text.slice(i,j);
}
function run(code, context={}) {
  return vm.runInNewContext(stripTypeScriptTypes(code), { calculateBeautyPayment, ...context });
}
const { resolveBeautyOption, computeDepositMinor } = run(
  section(routes,"function resolveBeautyOption","async function loadHoursForSlot")+
  "\n({ resolveBeautyOption, computeDepositMinor })");
const base = {id:1, priceMinor:10000, price:100, name:"Cut", currency:"USD", durationMinutes:30,
  acceptedPaymentModes:["full","deposit"], depositRequired:true, depositType:"percent", depositMinor:20,
  variations:[{id:"long",name:"Long",priceMinor:15000,durationMinutes:55}]};
const quoteBlock = section(routes,"const totalMinor = service.priceMinor + travelFeeMinor;", "await expireAbandonedBeautyAppointments({");
function book(service,paymentMode,travelFeeMinor,expectedQuote) {
  return run(quoteBlock+"\n({totalMinor,depositMinor,flexaFeeMinor,balanceAtLocationMinor})",
    {service, travelFeeMinor, input:{paymentMode,expectedQuote}, computeDepositMinor});
}
test("20% on $100 means $20 due, $6 fee and $80 remaining",()=>{
  const q=book(base,"deposit",0);
  assert.equal(q.depositMinor,2000);
  assert.equal(q.flexaFeeMinor,600);
  assert.equal(q.balanceAtLocationMinor,8000);
});
test("configured deposit, fixed amounts, rounding, and travel match both clients",()=>{
  for(const [depositType,depositMinor,due,fee] of [
    ["percent",30,3000,900],["fixed",1235,1235,371],["fixed",12000,10000,3000],
    ["percent",0,2000,600],["fixed",1,1,0]]) {
    const s={...base,depositType,depositMinor};
    for(const client of [mobile,web]) {
      const view=client.bookingAmounts(s,"deposit",500);
      assert.equal(view.onlinePaymentMinor,due);
      const appt=book(s,"deposit",500,view.expectedQuote);
      assert.equal(appt.flexaFeeMinor,fee);
      assert.equal(appt.balanceAtLocationMinor,10500-due);
      assert.equal(view.balanceAtLocationMinor,appt.balanceAtLocationMinor);
    }
  }
});
test("full payment includes travel, on-site collects nothing online",()=>{
  for(const mode of ["full","pay_at_location"]){
    const q=web.bookingAmounts(base,mode,1000);
    assert.equal(q.onlinePaymentMinor,mode==="full"?11000:0);
    assert.equal(book(base,mode,1000,q.expectedQuote).flexaFeeMinor,mode==="full"?660:0);
  }
});
test("web and mobile show only accepted modes, filter zero deposits",()=>{
  for(const c of [web,mobile]){
    assert.deepEqual(c.offeredPayments(base),["deposit","full"]);
    assert.deepEqual(c.offeredPayments({...base,acceptedPaymentModes:["full"]}),["full"]);
    assert.deepEqual(c.offeredPayments({...base,depositDueMinor:0}),["full"]);
    assert.deepEqual(c.offeredPayments({...base,acceptedPaymentModes:[]}),[]);
  }
});
test("variation changes price and duration, unknown or duplicate ID rejected",()=>{
  const s=resolveBeautyOption(base,"long");
  assert.equal(s.durationMinutes,55);
  assert.equal(s.priceMinor,15000);
  assert.equal(computeDepositMinor(s),3000);
  assert.equal(resolveBeautyOption(base,"none"),null);
  assert.equal(resolveBeautyOption({...base,variations:base.variations.concat(base.variations)},"long"),null);
  assert.equal(resolveBeautyOption(base,null),base);
  for(const c of [web,mobile]){
    assert.equal(c.bookingOptions(base).length,1);
    const opt=c.bookingOptions({...base,variations:[{...base.variations[0],depositDueMinor:3000}]})[1];
    assert.equal(opt.durationMinutes,55);
    assert.equal(opt.variationId,"long");
    assert.equal(book(s,"deposit",0,c.bookingAmounts(opt,"deposit",0).expectedQuote).depositMinor,3000);
  }
});
test("stale or altered quote stops booking",()=>{
  const q=mobile.bookingAmounts(base,"deposit",0).expectedQuote;
  for(const mismatch of [{onlineMinor:1},{durationMinutes:60},{totalMinor:1},{currency:"HTG"}]){
    assert.throws(()=>book(base,"deposit",0,{...q,...mismatch}),/QUOTE_CHANGED/);
  }
});
test("model creation never updates template and reports moderation",()=>{
  const m=read("mobile/app/beauty/center-add-model.tsx");
  const w=read("marketplace/src/pages/beauty/center/Services.tsx");
  assert.doesNotMatch(m,/updateBeautyService\(/);
  assert.doesNotMatch(w,/updateBeautyService\(id, baseServiceId/);
  assert.match(w,/updateBeautyService\(id, editingId/);
  for(const src of [m,w]){
    assert.match(src,/await createBeautyService\(/);
    assert.match(src,/reviewStatus === "approved"/);
  }
});
async function retry(appt) {
  const fragment=section(routes,'router.post("/beauty/appointments/:id/pay"',"/** Authoritative payment status");
  let cb,result,called=false;
  const query={from(){return this},where(){return this},limit(){return [appt]}};
  run(fragment,{router:{post:(_path,_auth,handler)=>cb=handler},requireBeautyAuthAccess(){},
    db:{select:()=>query},eq(){},beautyAppointmentsTable:{},
    createBeautyPaymentIntent:async data=>{called=data;return {}}});
  await cb({params:{id:"1"},userId:7,body:{mode:"full"}},{status(){return this},json(data){result=data}});
  return {result,called};
}
const appt={id:1,customerId:7,status:"pending_confirmation",paymentMode:"deposit",paymentStatus:"unpaid",totalMinor:10000,depositMinorSnapshot:2000};
test("retry uses stored deposit even when an older client asks for full",async()=>{
  const {called}=await retry(appt);
  assert.equal(called.amountMinor,2000);
  assert.equal(called.mode,"deposit");
});
test("no second Stripe charge after deposit, expiry, cancellation or pending processing",async()=>{
  for(const patch of [{paymentStatus:"deposit_paid"},{paymentStatus:"paid"},{paymentStatus:"processing"},
    {status:"canceled"},{reservationExpiresAt:new Date(0)},{paymentMode:"pay_at_location"}]){
    const r=await retry({...appt,...patch});
    assert.equal(r.called,false);
    if(patch.paymentStatus==="deposit_paid")assert.equal(r.result.balanceMinor,8000);
  }
});
test("unavailable, processing and successful Stripe intents are never replaced",async()=>{
  const code=section(stripe,"export async function createBeautyPaymentIntent","/** Retrieve client_secret").replace("export ","");
  for(const state of ["unreachable","processing","succeeded","requires_action"]){
    let calls=0;
    const query={from(){return this},where(){return this},limit(){return [{...appt,stripePaymentIntentId:"pi_test"}]}};
    const fn=run(code+"\ncreateBeautyPaymentIntent",{db:{select:()=>query},eq(){},beautyAppointmentsTable:{},logger:{warn(){}},
      getStripeClient:()=>({paymentIntents:{retrieve(){if(state==="unreachable")throw Error("timeout");
        return {id:"pi_test",amount:2000,currency:"usd",status:state,client_secret:"fixture"}},create(){calls++}}})});
    const result=await fn({appointmentId:1,mode:"deposit",currency:"USD",amountMinor:2000});
    assert.equal(calls,0);
    assert.equal(result.clientSecret,state==="requires_action"?"fixture":null);
    assert.equal(result.paymentIntentId,"pi_test");
  }
});
test("public quote endpoint and booking record agree on commission for a custom option",async()=>{
  const fragment=section(routes,'router.get("/beauty/services/:id/payment-quotes"','router.get("/beauty/countries"');
  let cb,result;
  const query={from(){return this},where(){return this},limit(){return [base]}};
  run(fragment,{router:{get:(_path,_auth,handler)=>cb=handler},requireBeautyAccess(){},
    db:{select:()=>query},eq(){},and(){},beautyServicesTable:{},resolveBeautyOption,computeDepositMinor});
  await cb({params:{id:"1"},query:{variationId:"long"}},{json(data){result=data}});
  const deposit=result.quotes.find(q=>q.mode==="deposit");
  assert.equal(deposit.onlinePaymentMinor,3000);
  assert.equal(deposit.flexaFeeMinor,900);
  assert.equal(deposit.flexaFeeMinor,book(resolveBeautyOption(base,"long"),"deposit",0).flexaFeeMinor);
});
test("availability and booking both resolve server-side option before slot calculation",()=>{
  const availability=section(routes,'router.get("/beauty/availability"','router.post("/beauty/businesses"');
  const booking=section(routes,"async function createAppointmentCore",'router.post("/beauty/appointments"');
  for(const block of [availability,booking]){
    assert.match(block,/resolveBeautyOption\(baseService, [^)]+variationId\)[\s\S]*durationMinutes: service.durationMinutes/);
  }
  assert.match(booking,/durationMinutesSnapshot: service.durationMinutes/);
  assert.match(booking,/priceMinorSnapshot: service.priceMinor/);
  assert.match(booking,/if \(!acceptedModes.includes\(input.paymentMode\)\)/);
});
