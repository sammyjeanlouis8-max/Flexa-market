import fs from "node:fs";
const read=p=>fs.readFileSync(p,"utf8");
const routes=read("artifacts/api-server/src/routes/autoparts.ts");
const stripe=read("artifacts/api-server/src/lib/autopartsStripe.ts");
const delivery=read("artifacts/api-server/src/routes/delivery.ts");
const schema=read("lib/db/src/schema/autoparts.ts").replace('import { usersTable } from "./users";','const usersTable = pgTable("users", { id: serial("id").primaryKey() });');
const cut=(from,to)=>routes.slice(routes.indexOf(from),routes.indexOf(to,routes.indexOf(from)));
fs.writeFileSync(new URL("./fixture.ts", import.meta.url),[
schema,
`import { and, eq, inArray, sql, desc, ilike, or } from "drizzle-orm";
import { getTableConfig } from "drizzle-orm/pg-core";
import { PGlite } from "@electric-sql/pglite";
import { drizzle } from "drizzle-orm/pglite";
import type Stripe from "stripe";
export const client=new PGlite();
export const db=drizzle(client);
export const handlers:Record<string,Function>={};
const router={get(path:string,...args:((req:any,res:any)=>any)[]){ handlers[path]=args.at(-1)!; },post(path:string,...args:((req:any,res:any)=>any)[]){ handlers[path]=args.at(-1)!; }};
const optionalAuth=()=>{}, requireAutopartsAccess=()=>{}, shapePublicStore=(s:any)=>s, shapeListing=(l:any)=>l;
const trustedAutopartsCountry=(_req:any)=>"", ensureAutopartsCategories=async()=>{},normalizeIdentifier=(v:string)=>v;
const canonicalizeMarketplaceCountry=(c:string)=>c,marketplaceCountrySqlCondition=(...args:any[])=>sql\`true\`;
const safeNotify=async(..._args:any[])=>true;
const fromMinorUnits=(n:number,c:string)=>n/(c==="JPY"?1:100);
const getOwnedStore=async(_id:number)=>({id:1}), canAccessAutopartsStaff=(_u:any)=>false;
const deliveriesTable=pgTable("deliveries",{id:serial("id").primaryKey(),autopartsOrderId:integer("autoparts_order_id"),status:text("status"),verificationCode:text("verification_code"),packageReady:boolean("package_ready"),packageReadyAt:timestamp("package_ready_at"),updatedAt:timestamp("updated_at")});
const requireAutopartsAuthAccess=()=>{}, requireNotRestricted=()=>{};
const writeAudit=async(...args:any[])=>{}, normalizeCountry=(s:any)=>s, allowedAutopartsCurrencies=(s:any)=>["USD","HTG"];
const isPublicAutopartsListing=(l:any,s:any)=>l.status==="published" && s.status==="approved", shapeAutopartsOrder=(o:any)=>o;
const currencyForAutopartsCountry=(s:any)=>"USD"; const logger=console;
export const api:any={};
const getStripeClient=async()=>({paymentIntents:api} as Stripe);
const ensureAutopartsLivrezonDelivery=async(id:number):Promise<number|null>=>{
 const [row]=await db.select().from(deliveriesTable).where(eq(deliveriesTable.autopartsOrderId,id));
 return row?.id ?? null;
};
export async function setup(){
 for (const t of [deliveriesTable,autopartsOrdersTable,autopartsStoresTable,autopartsListingsTable,autopartsPartOffersTable,autopartsPartRequestsTable,autopartsReviewsTable,autopartsAdminAuditLogsTable,autopartsFitmentTable,autopartsCatalogProductsTable]){
 const cfg=getTableConfig(t);
 const defs=cfg.columns.map(c=>'"'+c.name+'" '+c.getSQLType()+(c.primary?' primary key':c.name==='updated_at'?' default now()':''));
 await client.exec('CREATE TABLE '+cfg.name+' ('+defs.join(',')+')');
 }
}`,
delivery.slice(delivery.indexOf("function autoPartsDispatchable()")),
`export async function offers(){
 return db.select().from(deliveriesTable).where(and(eq(deliveriesTable.status,"waiting"),autoPartsDispatchable()));
}
export async function assign(id:number){
 return db.update(deliveriesTable).set({status:"driver_assigned"}).where(and(eq(deliveriesTable.id,id),eq(deliveriesTable.status,"waiting"),autoPartsDispatchable())).returning();
}`,
stripe.slice(stripe.indexOf("export function isAutoparts"),stripe.indexOf("/** Haiti-only")),
stripe.slice(stripe.indexOf("export async function markAutopartsOrderPaidFromStripe")),
read("artifacts/marketplace/src/lib/autopartsCart.ts"),
cut('router.get("/autoparts/products/search"', '/* ─── Garage vehicles CRUD'),
cut('router.post("/autoparts/orders/:id/ship"', 'router.post("/autoparts/part-offers/:id/accept"'),
cut('router.get("/autoparts/center/:storeId/revenue"', 'router.get("/autoparts/admin/audit"'),
cut('router.post("/autoparts/orders",','router.post("/autoparts/orders/:id/pay"'),
cut('router.post("/autoparts/part-offers/:id/accept"','router.post("/autoparts/part-offers/:id/decline"')
].join("\n"));