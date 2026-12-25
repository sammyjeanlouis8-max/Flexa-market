// Run the actual web bundle against disposable fixtures. Do not contact production.
const { chromium } = require(process.env.PW_MODULE || "playwright");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const base = "http://127.0.0.1:5173";
const path = require("node:path");
const proof = path.resolve("proof-web");
fs.mkdirSync(proof, { recursive: true });
const photo = color => "data:image/svg+xml," + encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" width="480" height="360"><rect width="480" height="360" fill="' + color + '"/></svg>');
const restaurant = { id:42, ownerId:79, name:"QA Restaurant", city:"Port-au-Prince", country:"Haiti", description:"Disposable QA fixture", cuisineTags:["Haitian"], businessType:"traditional", status:"published", identityStatus:"verified", openNow:true, isOpenNow:true, acceptsReservations:true, avgRating:4.5, ratingCount:2, timezone:"America/Port-au-Prince", hours:[], deliveryFee:0, logoUrl:photo("#187B4B"), coverUrl:photo("#F8A94A") };
const dish = { id:7, dailyMenuId:4, restaurantId:42, restaurantName:restaurant.name, dishModelId:null, name:"QA test dish", description:"Full test dish description, visible without truncation. Prepared only for the isolated browser test.", photos:[photo("#EBB45D"),photo("#48996C")], ingredients:"Rice and vegetables", allergens:"None in fixture", price:12, currency:"USD", category:"Lunch", soldOut:false, paused:false, acceptsReservations:true, availableFrom:"08:00", availableUntil:"23:00", availability:"available_now", orderableNow:true };
async function fixtures(route) {
  const u = new URL(route.request().url());
  if (u.origin !== base) { await route.abort(); return; }
  if (!u.pathname.startsWith("/api/")) { await route.continue(); return; }
  if (route.request().method() !== "GET") { await route.fulfill({status:403,json:{error:"QA forbids external writes"}}); return; }
  const p = u.pathname;
  let data;
  if (p === "/api/auth/detect-country") data = { country:"Haiti",city:"Port-au-Prince" };
  else if (p === "/api/restaurants/home-feed") data = { restaurants:[restaurant],dailyMenu:[dish] };
  else if (p === "/api/restaurants/42") data = {restaurant};
  else if (p === "/api/restaurants/42/daily-menu") data = {menuDate:"2026-12-24",items:[dish]};
  else if (p === "/api/services/digital/listings") data = { listings:[{id:88,title:"QA logo design",description:"Test digital listing",sellerName:"QA Designer",category:"Graphic design",coverImage:photo("#48996C"),startingPriceCents:799,startingCurrency:"USD",avgRating:4.5,reviewCount:2,status:"published"}],limit:40,hasMore:false };
  else if (p.endsWith("/launch")) data = {publicLaunch:true,native:true,freeLaunch:true,countries:[]};
  else if (p.endsWith("/me") || p.includes("/auth/me")) { await route.fulfill({status:401,json:{error:"Guest QA session"}});return; }
  else data = {items:[],products:[],listings:[],stores:[],restaurants:[],businesses:[],categories:[],services:[],offerings:[],favorites:[],countries:[],orders:[],rows:[],results:[],videos:[],notifications:[],total:0};
  await route.fulfill({json:data});
}
(async () => {
  const browser = await chromium.launch({headless:true});
  try {
    for (const width of [390,1440]) {
      const context = await browser.newContext({viewport:{width,height:width===390?844:900}});
      await context.addInitScript(() => localStorage.setItem("flexamarket_shopping_location",JSON.stringify({country:"Haiti",city:"Port-au-Prince",manual:true})));
      await context.route("**/*",fixtures);
      const page = await context.newPage();
      const errors=[];
      page.on("pageerror",e=>errors.push(e.message));
      await page.goto(base+"/restaurant",{waitUntil:"domcontentloaded"});
      const card = page.getByTestId("restaurant-home-dish-7");
      await card.waitFor({state:"visible",timeout:20000});
      await card.click();
      const detail=page.getByTestId("restaurant-dish-detail");
      await detail.waitFor({state:"visible",timeout:20000});
      assert.ok((await detail.innerText()).includes(dish.description));
      assert.ok((await detail.innerText()).includes(dish.ingredients));
      const gallery=page.getByTestId("restaurant-dish-gallery");
      assert.equal(await gallery.locator("img").count(),2);
      await gallery.evaluate(el=>el.scrollTo({left:el.clientWidth,behavior:"instant"}));
      await page.waitForFunction(()=>document.querySelector('[data-testid="restaurant-dish-detail"]')?.textContent?.includes("2 / 2"));
      await page.screenshot({path:path.join(proof,`restaurant-dish-${width}.png`),fullPage:true,animations:'disabled'});
      assert.equal(await detail.getByTestId("restaurant-dish-detail-add").isEnabled(),true);
      for(const module of ["autoparts","wholesale","beauty","services","services/digital"]) {
        await page.goto(base+"/"+module,{waitUntil:"domcontentloaded"});
        await page.locator("body").waitFor({state:"visible"});
        await page.waitForTimeout(1200);
        assert.ok(!page.url().includes("/auth/login"),`${module}: guest unexpectedly redirected to login`);
        assert.ok((await page.locator("body").innerText()).trim().length>40,`${module}: empty content`);
        const overflow=await page.evaluate(()=>document.documentElement.scrollWidth>window.innerWidth+4);
        assert.equal(overflow,false,`${module}: horizontal page overflow at ${width}`);
        if(module==="autoparts"||module==="beauty"){
          const folder=module+"/categories/";
          const mobile="artifacts/mobile/assets/"+folder;
          const pics=fs.readdirSync(mobile).filter(n=>n.endsWith(".jpg"));
          assert.equal(pics.length,module==="beauty"?12:20);
          for (const name of pics){
            const original=fs.readFileSync(mobile+name);
            assert.ok(original.equals(fs.readFileSync("artifacts/marketplace/public/images/"+folder+name)),name);
            if(module==="autoparts") assert.ok(original.equals(fs.readFileSync("artifacts/marketplace/public/"+folder+name)),name);
          }
          const count=await page.evaluate(async paths=>{
            for (const src of paths) {
              const img=new Image(); img.src=src; await img.decode();
              if(img.naturalWidth<200||img.naturalHeight<200) throw Error("Invalid: "+src);
            }
            return paths.length;
          },pics.map(name=>"/images/"+folder+name));
          assert.equal(count,pics.length);
          console.log("PASS", width, module, count, "decoded photos, identical on web and mobile");
        }
        if(module==="autoparts"){
          const account=width===390?page.getByTestId("autoparts-mobile-account"):page.locator(".ap-navigation .ap-seller");
          await account.waitFor({state:"visible"});
          const b=await account.boundingBox();
          assert.ok(b&&b.x>=0&&b.x+b.width<=width+1&&b.y<200, "Account must be visible above the fold");
          assert.equal(await account.getAttribute("href"),"/autoparts/merchant");
        }
        if(module==="services/digital"){
          const response=page.waitForResponse(r=>r.url().includes("/api/services/digital/listings?")&&new URL(r.url()).searchParams.get("q")==="logo");
          await page.goto(base+"/services/digital?q=logo",{waitUntil:"domcontentloaded"});
          await response;
          const card=page.getByTestId("digital-listing-88");
          await card.waitFor({state:"visible"});
          assert.ok((await card.innerText()).includes("QA Designer"));
          const cardText = await card.innerText();
          assert.match(cardText, /From\s+\$7\.99/);
          assert.doesNotMatch(cardText, /\{\{|\}\}/);
          assert.equal((cardText.match(/7\.99/g)||[]).length, 1);
          assert.equal(await card.getAttribute("href"),"/services/digital/88");
          const create=page.getByTestId("digital-create-gig");
          assert.ok((await create.getAttribute("href")).includes("/auth/login?next="));
          assert.equal(await create.isVisible(),true);
          const fail=/\/api\/services\/digital\/listings\?/;
          await page.route(fail,route=>route.fulfill({status:500,json:{error:"Isolated test outage"}}));
          await page.reload({waitUntil:"domcontentloaded"});
          await page.getByRole("alert").waitFor({state:"visible"});
          await page.unroute(fail);
          await page.getByRole("button",{name:"Retry",exact:true}).click();
          await page.getByTestId("digital-listing-88").waitFor({state:"visible"});
        }
        if(module==="beauty"){
          const images=page.getByTestId("beauty-home-categories").locator("img");
          assert.equal(await images.count(),12);
          await images.evaluateAll(list=>{for(const img of list) img.loading="eager";});
          await page.waitForFunction(()=>Array.from(document.querySelectorAll('[data-testid="beauty-home-categories"] img')).every(img=>img.complete&&img.naturalWidth>0));
          for(const src of await images.evaluateAll(list=>list.map(img=>img.getAttribute("src")))) assert.ok(src.startsWith("/images/beauty/categories/"),"Photo must be bundled");
        }
        await page.screenshot({path:path.join(proof,`${module.replaceAll("/","-")}-${width}.png`),fullPage:true,animations:'disabled'});
        if(module==="beauty"){
          const failed="**/images/beauty/categories/beauty-studio.jpg";
          await page.route(failed,route=>route.abort());
          await page.reload({waitUntil:"domcontentloaded"});
          await page.waitForFunction(()=>document.querySelector('img[src="/images/beauty/categories/beauty-studio.jpg"]')?.style.visibility==="hidden");
          assert.ok(await page.getByTestId("beauty-category--beauty-c-beauty-studio").locator("svg").first().isVisible());
          await page.unroute(failed);
        }
      }
      assert.deepEqual(errors,[],`Uncaught browser exceptions at ${width}`);
      await context.close();
      const adminContext=await browser.newContext({viewport:{width,height:width===390?844:900}});
      await adminContext.addInitScript(()=>{
        localStorage.setItem("flexamarket_token","qa-fake-admin-token");
        localStorage.setItem("flexamarket_lang","en");
        localStorage.setItem("flexamarket_lang_modal_dismissed","1");
        localStorage.setItem("flexamarket_shopping_location",JSON.stringify({country:"Haiti",city:"Port-au-Prince",manual:true}));
      });
      const decisions=[];
      let state="approved";
      await adminContext.route("**/*",async route=>{
        const u=new URL(route.request().url());
        if(u.origin!==base)return route.abort();
        const p=u.pathname;
        if(p==="/api/auth/me"){
          return route.fulfill({json:{id:99,name:"QA Regional Admin",email:"qa@example.invalid",country:"Haiti",adminScopeCountry:"Haiti",role:"admin",isAdmin:true,isSuperAdmin:false,isPhoneVerified:true,isVerified:true,isBanned:false,isRestricted:false,profileCompleted:true,preferredLanguage:"en",createdAt:"2026-12-24T00:00:00Z"}});
        }
        if(p==="/api/admin/module-reviews/services/items"){
          assert.equal(route.request().headers().authorization,"Bearer qa-fake-admin-token");
          const eligible=u.searchParams.get("catalog")==="digital"&&state!=="deleted"&&(!u.searchParams.get("reviewStatus")||u.searchParams.get("reviewStatus")===state);
          return route.fulfill({json:{module:"services",items:eligible?[{module:"services",entityKind:"item",entityTable:"digital_service_listings",entityId:88,ownerId:7,country:"Haiti",title:"QA moderated gig",description:"Disposable moderation test",coverImage:photo("#48996C"),status:state,rejectionReason:state==="rejected"?"QA reason":null}]:[]}});
        }
        if(p.startsWith("/api/admin/module-reviews/services/digital_service_listings/88/")&&route.request().method()==="POST"){
          const action=p.split("/").pop();
          const body=route.request().postDataJSON();
          assert.equal(route.request().headers().authorization,"Bearer qa-fake-admin-token");
          assert.equal(body.country,"Haiti"); assert.ok(body.reason);
          decisions.push(action);
          state=action==="reject"?"rejected":action==="approve"?"approved":"deleted";
          return route.fulfill({json:{ok:true}});
        }
        if(p==="/api/admin/module-reviews/counters")return route.fulfill({json:{counters:[{module:"services",totalSubmitted:1,underReview:0,approved:state==="approved"?1:0,rejected:state==="rejected"?1:0}]}});
        return fixtures(route);
      });
      const adminPage=await adminContext.newPage();
      adminPage.on("dialog", d=>d.type()==="prompt"?d.accept("QA moderation reason"):d.accept());
      await adminPage.goto(base+"/admin/services?country=Haiti",{waitUntil:"domcontentloaded"});
      await adminPage.getByTestId("admin-services-catalog-kind").selectOption("digital",{timeout:20000});
      await adminPage.getByText("QA moderated gig",{exact:true}).waitFor({state:"visible"});
      await adminPage.screenshot({path:path.join(proof,`admin-digital-${width}.png`),fullPage:true,animations:"disabled"});
      await adminPage.getByTestId("admin-catalog-reject-88").click();
      await adminPage.getByTestId("admin-catalog-approve-88").waitFor({state:"visible"});
      await adminPage.getByTestId("admin-catalog-approve-88").click();
      await adminPage.getByTestId("admin-catalog-approve-88").waitFor({state:"hidden"});
      await adminPage.getByTestId("admin-catalog-delete-88").click();
      await adminPage.getByText("QA moderated gig",{exact:true}).waitFor({state:"hidden"});
      assert.deepEqual(decisions,["reject","approve","delete"]);
      await adminContext.close();

      // Actual web profile button -> API payload -> messages or identity gate.
      // Every request remains intercepted; no customer accounts or production endpoint.
      const beautyContext=await browser.newContext({viewport:{width,height:width===390?844:900}});
      await beautyContext.addInitScript(()=>{
        localStorage.setItem("flexamarket_token","qa-fake-buyer-token");
        localStorage.setItem("flexamarket_lang","en");
        localStorage.setItem("flexamarket_lang_modal_dismissed","1");
        localStorage.setItem("flexamarket_shopping_location",JSON.stringify({country:"Haiti",city:"Port-au-Prince",manual:true}));
      });
      const service=(id,serviceLocation,name)=>({id,businessId:71,name,description:"Disposable QA service",imageUrl:photo("#48996C"),priceType:"fixed",priceMinor:1500,price:15,currency:"USD",durationMinutes:30,serviceLocation,status:"active",reviewStatus:"approved"});
      const barbershop={id:71,ownerId:7,businessType:"barbershop",name:"QA Barbershop",description:"Disposable profile",logoUrl:photo("#187B4B"),coverUrl:photo("#F8A94A"),country:"Haiti",city:"Port-au-Prince",status:"approved",identityStatus:"verified",serviceLocationMode:"at_customer",openNow:true,avgRating:4.5,ratingCount:2,services:[service(501,"at_business","QA Shop haircut"),service(502,"at_customer","QA Home haircut")],professionals:[],hours:[],currency:"USD"};
      const requests=[];
      await beautyContext.route("**/*",async route=>{
        const u=new URL(route.request().url());
        if(u.origin!==base)return route.abort();
        if(u.pathname==="/api/auth/me")return route.fulfill({json:{id:99,name:"QA Buyer",email:"buyer@example.invalid",country:"Haiti",role:"user",isAdmin:false,isSuperAdmin:false,isPhoneVerified:true,isVerified:false,isBanned:false,isRestricted:false,profileCompleted:true,preferredLanguage:"en",createdAt:"2026-12-24T00:00:00Z"}});
        if(u.pathname==="/api/beauty/businesses/71")return route.fulfill({json:{business:barbershop}});
        if(u.pathname==="/api/beauty/businesses/71/portfolio")return route.fulfill({json:{items:[],pagination:{total:0,hasMore:false}}});
        if(u.pathname==="/api/beauty/businesses/71/reviews")return route.fulfill({json:{reviews:[],avgRating:4.5,ratingCount:2}});
        if(u.pathname==="/api/beauty/conversations"&&route.request().method()==="POST"){
          assert.equal(route.request().headers().authorization,"Bearer qa-fake-buyer-token");
          const payload=route.request().postDataJSON(); requests.push(payload);
          if(payload.serviceLocation==="at_customer")return route.fulfill({status:403,json:{error:"Identity verification is required before requesting a home service",code:"CUSTOMER_IDENTITY_REQUIRED",requiresVerification:true}});
          return route.fulfill({status:201,json:{id:19,cardInserted:true}});
        }
        return fixtures(route);
      });
      const beautyPage=await beautyContext.newPage();
      await beautyPage.goto(base+"/beauty/71",{waitUntil:"domcontentloaded"});
      await beautyPage.getByTestId("beauty-business-identity").waitFor({state:"visible",timeout:20000});
      await beautyPage.getByTestId("beauty-service-message-501").click();
      await beautyPage.waitForURL("**/messages/19",{timeout:15000});
      assert.deepEqual(requests[0],{businessId:71,serviceId:501,serviceLocation:"at_business"});
      await beautyPage.goto(base+"/beauty/71",{waitUntil:"domcontentloaded"});
      await beautyPage.getByTestId("beauty-service-message-502").click();
      const gate=beautyPage.getByRole("dialog").filter({hasText:"Verify your identity"});
      await gate.waitFor({state:"visible",timeout:15000});
      assert.deepEqual(requests[1],{businessId:71,serviceId:502,serviceLocation:"at_customer"});
      assert.equal((await beautyPage.evaluate(()=>JSON.parse(sessionStorage.getItem("flexa_home_service_idv_resume_v1")))).serviceId,502);
      await beautyPage.screenshot({path:path.join(proof,`barbershop-identity-${width}.png`),fullPage:true,animations:"disabled"});
      await gate.getByRole("button",{name:"Verify my identity"}).click();
      await beautyPage.waitForURL("**/kyc?resume=home-service",{timeout:15000});
      assert.equal((await beautyPage.evaluate(()=>JSON.parse(sessionStorage.getItem("flexa_home_service_idv_resume_v1")))).serviceId,502);
      await beautyContext.close();
      console.log("PASS",width,"Barbershop message button, shop navigation and home-service identity resume");
      console.log("PASS",width,"restaurant photo gallery + five-module guest snapshots");
    }
  } finally { await browser.close(); }
})().catch(err=>{console.error(err);process.exitCode=1;});
