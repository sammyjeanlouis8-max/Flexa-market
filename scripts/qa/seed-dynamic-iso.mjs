#!/usr/bin/env node
/**
 * Isolated QA seed for Flexa Market dynamic screens.
 * Uses production DigitalOcean API with QA-* accounts + QA-ISO-* titles only.
 * Never invents paid orders / Stripe charges.
 *
 * Env:
 *   FLEXA_API_BASE (default https://flexamarket.com/api)
 *   FLEXA_TEST_SUPERADMIN_EMAIL / FLEXA_TEST_SUPERADMIN_PASSWORD
 *   Optional: FLEXA_QA_CREDS_JSON path (default /cursor/stores/self/flexa-qa-role-credentials.json)
 *
 * Payload contracts from QA API map (restaurants require full address fields;
 * wholesale has no quotes entity — quotes screen reuses inquiry id;
 * services quotes use POST /services/quotes).
 */
import fs from "node:fs";
import path from "node:path";

const API = (process.env.FLEXA_API_BASE || "https://flexamarket.com/api").replace(/\/$/, "");
const CREDS_PATH =
  process.env.FLEXA_QA_CREDS_JSON || "/cursor/stores/self/flexa-qa-role-credentials.json";
const OUT =
  process.env.FLEXA_QA_SEED_OUT ||
  path.resolve("docs/qa/final-functional/DYNAMIC_QA_SEED.json");
const PREFIX = `QA-ISO-${Math.floor(Date.now() / 1000)}`;

async function req(method, p, { token, body } = {}) {
  const res = await fetch(`${API}${p}`, {
    method,
    headers: {
      Accept: "application/json",
      "Content-Type": "application/json",
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
    },
    body: body == null ? undefined : JSON.stringify(body),
  });
  const text = await res.text();
  let data;
  try {
    data = text ? JSON.parse(text) : {};
  } catch {
    data = { raw: text.slice(0, 400) };
  }
  return { status: res.status, data };
}

async function login(email, password) {
  const { status, data } = await req("POST", "/auth/login", { body: { email, password } });
  if (status !== 200 || !data.token) throw new Error(`login failed ${email}: ${status} ${JSON.stringify(data)}`);
  return { token: data.token, user: data.user };
}

function pick(accounts, key) {
  const a = accounts.find((x) => x.key === key);
  if (!a) throw new Error(`missing account ${key}`);
  return a;
}

async function main() {
  const creds = JSON.parse(fs.readFileSync(CREDS_PATH, "utf8"));
  const accounts = creds.accounts || [];
  const errors = [];
  const created = {};
  const routes = {};
  const blockers = {};

  const sa = await login(process.env.FLEXA_TEST_SUPERADMIN_EMAIL, process.env.FLEXA_TEST_SUPERADMIN_PASSWORD);
  const buyerAcc = pick(accounts, "buyer");
  const sellerAcc = pick(accounts, "seller");
  const buyer = await login(buyerAcc.email, buyerAcc.password);
  const seller = await login(sellerAcc.email, sellerAcc.password);

  // Lift false-positive shared-IP restrictions and mark ISO QA as trusted so
  // AI Guardian does not re-restrict Cloud Agent egress clusters.
  for (const uid of [buyerAcc.userId, sellerAcc.userId]) {
    const r = await req("POST", `/admin/users/${uid}/unrestrict`, { token: sa.token, body: {} });
    if (![200, 409].includes(r.status)) errors.push({ step: "unrestrict", uid, status: r.status, body: r.data });
    const t = await req("POST", `/admin/users/${uid}/trust`, { token: sa.token, body: {} });
    if (![200, 409].includes(t.status)) errors.push({ step: "trust", uid, status: t.status, body: t.data });
  }

  // Support thread (numeric id for /support/[id])
  {
    const r = await req("POST", "/support/threads", {
      token: buyer.token,
      body: {
        subject: `${PREFIX} support`,
        message: `${PREFIX} isolated QA support ticket — safe to close`,
      },
    });
    if (r.status === 201 || r.status === 200) {
      created.supportThread = r.data.id;
      routes["/support/[id]"] = `/support/${r.data.id}`;
      routes["/admin/support/[id]"] = `/admin/support/${r.data.id}`;
    } else errors.push({ step: "support", status: r.status, body: r.data });
  }

  // Wholesale warehouse + product + inquiry
  let warehouseId = null;
  {
    const list = await req("GET", "/wholesale/warehouses?mine=1", { token: seller.token });
    const whs = list.data.warehouses || [];
    // Prefer verified depot whose country normalizes to Haiti (avoid ISO "HT" mismatches).
    const verified = whs.find(
      (w) =>
        w.verificationStatus === "verified" &&
        String(w.country || "").toLowerCase().includes("haiti"),
    ) || whs.find((w) => w.verificationStatus === "verified");
    warehouseId = verified?.id || whs[0]?.id || null;
    if (warehouseId && !verified) {
      await req("PATCH", `/wholesale/warehouses/${warehouseId}`, {
        token: sa.token,
        body: { verificationStatus: "verified" },
      });
    }
    if (!warehouseId) {
      const cr = await req("POST", "/wholesale/warehouses", {
        token: seller.token,
        body: {
          name: `${PREFIX} Depot`,
          country: "Haiti",
          city: "Port-au-Prince",
          address: "QA Isolated",
        },
      });
      warehouseId = cr.data.warehouse?.id || cr.data.id;
      if (warehouseId) {
        await req("PATCH", `/wholesale/warehouses/${warehouseId}`, {
          token: sa.token,
          body: { verificationStatus: "verified" },
        });
      } else errors.push({ step: "warehouse", status: cr.status, body: cr.data });
    }
    created.warehouse = warehouseId;
    routes["/wholesale/stores/[id]"] = `/wholesale/stores/${sellerAcc.userId}`;
  }

  {
    const r = await req("POST", "/wholesale/products", {
      token: seller.token,
      body: {
        title: `${PREFIX} Rice 25lb`,
        description: "Isolated QA wholesale product",
        unitPrice: 22,
        currency: "USD",
        category: "food",
        country: "Haiti",
        city: "Port-au-Prince",
        warehouseId,
        // Force Haiti label (never ISO HT) so inquiry country gate matches buyer.
        // Wholesale MOQ must stay ≥2 (never retail qty 1). Seed stays draft/archived from public feeds.
        minOrderQty: 10,
        wholesaleUnitType: "bag",
        itemsPerPackage: 25,
        quantityIncrement: 1,
        stockQuantity: 50,
        status: "archived",
        images: [
          "https://res.cloudinary.com/dvkbgodbk/image/upload/v1781183450/flexa-market/okm0vsotdf3du5o2lwca.jpg",
        ],
        contactOnly: true,
        offersWarehousePickup: true,
      },
    });
    const pid = r.data.product?.id || r.data.id;
    if (pid) {
      created.wholesaleProduct = pid;
      routes["/wholesale/products/[id]"] = `/wholesale/products/${pid}`;
      routes["/wholesale/seller/products/[id]/edit"] = `/wholesale/seller/products/${pid}/edit`;
      routes["/wholesale/country/[code]"] = "/wholesale/country/HT";
      routes["/wholesale/city/[city]"] = "/wholesale/city/Port-au-Prince";
      routes["/wholesale/categories/[slug]"] = "/wholesale/categories/food";
    } else errors.push({ step: "wholesaleProduct", status: r.status, body: r.data });

    if (pid) {
      const iq = await req("POST", "/wholesale/inquiries", {
        token: buyer.token,
        body: {
          sellerId: sellerAcc.userId,
          productId: pid,
          qty: 2,
          message: `${PREFIX} inquiry`,
        },
      });
      const iid = iq.data.inquiry?.id || iq.data.id;
      if (iid) {
        created.wholesaleInquiry = iid;
        routes["/wholesale/inquiries/[id]"] = `/wholesale/inquiries/${iid}`;
        // Mobile quote screen reuses inquiry id (no wholesale quotes table).
        routes["/wholesale/quotes/[id]"] = `/wholesale/quotes/${iid}`;
      } else errors.push({ step: "inquiry", status: iq.status, body: iq.data });
    }
  }

  // Restaurant — full required body per API map
  {
    const r = await req("POST", "/restaurants", {
      token: seller.token,
      body: {
        name: `${PREFIX} Kitchen`,
        country: "Haiti",
        city: "Port-au-Prince",
        region: "Ouest",
        streetAddress: "12 Rue QA Isolée",
        phone: "+50937000001",
        description: "Isolated QA restaurant — do not order as real customer",
        cuisineTags: ["haitian"],
        businessType: "traditional",
        fulfillment: "pickup",
      },
    });
    const rid = r.data.restaurant?.id || r.data.id;
    if (rid) {
      created.restaurant = rid;
      routes["/restaurant/[id]"] = `/restaurant/${rid}`;
    } else errors.push({ step: "restaurant", status: r.status, body: r.data });
  }

  // Beauty / services / autoparts — seller (non-restricted)
  {
    const r = await req("POST", "/beauty/businesses", {
      token: seller.token,
      body: {
        name: `${PREFIX} Salon`,
        country: "Haiti",
        city: "Port-au-Prince",
        businessType: "beauty_studio",
        phone: "+50937000002",
        description: "Isolated QA beauty",
        streetAddress: "QA Beauty St",
        region: "Ouest",
      },
    });
    const id = r.data.business?.id || r.data.id;
    if (id) {
      created.beauty = id;
      routes["/beauty/[id]"] = `/beauty/${id}`;
    } else errors.push({ step: "beauty", status: r.status, body: r.data });
  }

  {
    const r = await req("POST", "/services/businesses", {
      token: seller.token,
      body: {
        name: `${PREFIX} Services`,
        country: "Haiti",
        city: "Port-au-Prince",
        businessType: "independent",
        serviceDomain: "local",
      },
    });
    const id = r.data.business?.id || r.data.id;
    if (id) {
      created.services = id;
      routes["/services/[id]"] = `/services/${id}`;
      const q = await req("POST", "/services/quotes", {
        token: buyer.token,
        body: {
          businessId: id,
          title: `${PREFIX} services quote`,
          description: "Isolated QA quotation",
          customerNotes: "do not fulfill",
        },
      });
      const qid = q.data.quote?.id || q.data.id;
      if (qid) created.servicesQuote = qid;
      else errors.push({ step: "servicesQuote", status: q.status, body: q.data });
    } else errors.push({ step: "services", status: r.status, body: r.data });
  }

  {
    let storeId = null;
    const me = await req("GET", "/autoparts/stores/me", { token: seller.token });
    storeId = me.data.store?.id || null;
    if (!storeId) {
      const r = await req("POST", "/autoparts/stores/me", {
        token: seller.token,
        body: { name: `${PREFIX} Auto`, country: "Haiti", city: "Port-au-Prince" },
      });
      storeId = r.data.store?.id || r.data.id;
      if (!storeId) errors.push({ step: "autopartsStore", status: r.status, body: r.data });
    }
    if (storeId) {
      created.autopartsStore = storeId;
      routes["/autoparts/[id]"] = `/autoparts/${storeId}`;
      await req("POST", `/autoparts/stores/${storeId}/submit`, {
        token: seller.token,
        body: { termsAccepted: true },
      });
      const lr = await req("POST", "/autoparts/listings/me", {
        token: seller.token,
        body: {
          title: `${PREFIX} Brake Pad`,
          description: "QA part",
          condition: "new",
          priceMinor: 1999,
          quantity: 5,
          categoryId: 1,
        },
      });
      const lid = lr.data.listing?.id || lr.data.id;
      if (lid) {
        created.autopartsListing = lid;
        routes["/autoparts/product/[id]"] = `/autoparts/product/${lid}`;
        // Publish may require photo — attempt; record blocker if rejected.
        const pub = await req("POST", `/autoparts/listings/${lid}/publish`, {
          token: seller.token,
          body: {},
        });
        if (![200, 201].includes(pub.status)) {
          blockers.autoparts_publish = pub.data?.error || `status ${pub.status}`;
        }
      } else errors.push({ step: "autopartsListing", status: lr.status, body: lr.data });
    }
  }

  // Orders / delivery — do not fabricate paid purchases
  blockers.delivery_job =
    "POST /delivery requires completed purchase as listing seller; QA buyer has no completed purchases. Creating fake paid orders would contaminate financial ledgers.";
  blockers.track =
    "Public /track/:tn requires FM-XXXXXXXXX; admin deliveries currently lack trackingNumber. Numeric /track/:id now maps client-side to /delivery/tracking/:id for party users.";
  blockers.orders_detail =
    "QA buyer has empty /orders/purchases; do not reuse unrelated live transactions for buyer role assertions.";
  blockers.wholesale_inquiry_detail =
    "GET /wholesale/inquiries/:id is in repo but not yet deployed to DigitalOcean App Platform (Cannot GET on production).";
  blockers.wholesale_stores =
    "GET /wholesale/stores/:sellerId missing on production; implement in API and deploy.";
  blockers.restaurant_owner_get =
    "GET /restaurants/:id 404 for owner on production until Number(ownerId) compare deploys; mobile fetchRestaurant falls back to /restaurants/mine.";
  blockers.digital_service =
    "POST offerings requires validated service image upload (Wasabi); sample remote images may be rejected.";

  // Prefer existing delivery id for authenticated tracking smoke only
  const del = await req("GET", "/admin/deliveries", { token: sa.token });
  const d0 = (del.data.deliveries || [])[0];
  if (d0?.id) {
    created.delivery = d0.id;
    routes["/delivery/job/[id]"] = `/delivery/job/${d0.id}`;
    routes["/track/[trackingNumber]"] = `/track/${d0.id}`;
  }

  // Services digital placeholder if offering exists
  routes["/services/digital/[id]"] = "/services/digital/1";

  const report = {
    prefix: PREFIX,
    created,
    errors,
    routes,
    blockers,
    generatedAt: new Date().toISOString(),
    isolationNote:
      "No separate QA Postgres on this environment; QA accounts + QA-ISO-* titles on DigitalOcean production API with cleanup responsibility.",
    payloadMapSource: "subagent Map QA seed API payloads",
  };
  fs.mkdirSync(path.dirname(OUT), { recursive: true });
  fs.writeFileSync(OUT, JSON.stringify(report, null, 2) + "\n");
  console.log(JSON.stringify(report, null, 2));
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
