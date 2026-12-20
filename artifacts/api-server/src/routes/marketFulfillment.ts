import { userHasVerifiedIdentity } from "../lib/userIdentityEligibility";
import { randomUUID } from "node:crypto";
import { Router, type Request, type RequestHandler } from "express";
import rateLimit from "express-rate-limit";
import multer from "multer";
import { z } from "zod";
import { pool } from "@workspace/db";
import {
  requireAuth,
  requireAdmin,
  requireSuperAdmin,
  getRole,
} from "../middlewares/auth";
import { getAdminScopeCountries } from "../lib/adminScope";
import {
  MarketError,
  check,
  iso,
  selection,
  termsSchema,
  country,
  region,
  text,
  transition,
  buyerPin,
  issuePin,
  verifyPin,
  tracking,
} from "../lib/marketFulfillment";
import {
  atomic,
  audit,
  makeQuote,
  notify,
  requirePersonalIdentity,
  sellerTerms,
  startPayment,
  type Client,
} from "../lib/marketCheckout";
import { configuration } from "../lib/marketTax";
import { proofReady, readPhoto, savePhoto } from "../lib/marketProof";
const router = Router();
const id = z.string().uuid();
const version = z.number().int().positive();
const limit = rateLimit({
  windowMs: 60000,
  limit: 20,
  keyGenerator: (req) => String(req.userId),
});
const upload = multer({
  storage: multer.memoryStorage(),
  limits: { files: 1, fileSize: 5 * 1024 * 1024, fields: 2 },
});
function run(
  work: (req: Request, actor: number) => Promise<unknown>,
): RequestHandler {
  return async (req, res) => {
    res.set("Cache-Control", "private, no-store");
    try {
      res.json(await work(req, req.userId!));
    } catch (e) {
      if (e instanceof z.ZodError) {
        res.status(400).json({ error: "INVALID_INPUT" });
        return;
      }
      if (e instanceof MarketError) {
        res
          .status(e.message === "FORBIDDEN" ? 403 : 409)
          .json({ error: e.message });
        return;
      }
      res.status(503).json({ error: "UNAVAILABLE" });
    }
  };
}
// Old clients cannot prove consent, location, tax or the reviewed total.
// Existing orders, callbacks, subscription and store purchase routes stay intact.
export const legacyCheckoutGate: RequestHandler = (_req, res) => {
  res.status(409).json({
    code: "FULFILLMENT_REQUIRED",
    error: "Select pickup or delivery and review taxes before paying.",
  });
};
function adminScope(req: Request) {
  const user = req.user!;
  if (getRole(user) === "superadmin") return [];
  check(!user.adminScopeCity && !user.adminScopeDepartment, "FORBIDDEN");
  const names = getAdminScopeCountries(user);
  check(
    !user.adminScopeCountries ||
      names.length ||
      user.adminScopeCountries === "[]",
    "FORBIDDEN",
  );
  return names.map(iso);
}
router.use(requireAuth);
router.get(
  "/settings",
  run(async (_req, actor) => {
    const {
      rows: [r],
    } = await pool.query(
      "SELECT u.country,t.terms,t.revision FROM users u LEFT JOIN market_seller_terms t ON t.seller=u.id WHERE u.id=$1",
      [actor],
    );
    return {
      country: iso(r.country),
      personalEligible: (await userHasVerifiedIdentity(actor)).ok,
      terms: r.terms,
      revision: r.revision ?? 0,
    };
  }),
);
router.put(
  "/settings",
  limit,
  run(async (req, actor) => {
    const { terms, revision } = z
      .object({ terms: termsSchema, revision: z.number().int().nonnegative() })
      .strict()
      .parse(req.body);
    return atomic(async (c) => {
      const {
        rows: [u],
      } = await c.query("SELECT country FROM users WHERE id=$1 FOR UPDATE", [
        actor,
      ]);
      check(iso(u.country) === terms.location.country, "COUNTRY");
      const identitySource = terms.personal
        ? await requirePersonalIdentity(actor, c)
        : null;
      const result = await c.query(
        `INSERT INTO market_seller_terms(seller,country,terms)
 SELECT $1,$2,$3 WHERE $4::integer=0 OR EXISTS(SELECT 1 FROM market_seller_terms WHERE seller=$1)
 ON CONFLICT(seller) DO UPDATE SET terms=excluded.terms,country=excluded.country,revision=market_seller_terms.revision+1
 WHERE market_seller_terms.revision=$4 RETURNING revision`,
        [actor, terms.location.country, terms, revision],
      );
      check(result.rowCount, "STALE");
      await audit(c, null, actor, "terms", {
        ...result.rows[0],
        identitySource,
      });
      return result.rows[0];
    });
  }),
);
router.get(
  "/options/:seller",
  run(async (req, actor) => {
    const {
      terms: t,
      country,
      account,
    } = await sellerTerms(
      actor,
      z.coerce.number().int().positive().parse(req.params.seller),
    );
    const { rows } = await pool.query(
      "SELECT * FROM market_jurisdictions WHERE country=$1 AND enabled",
      [country],
    );
    const ids =
      z
        .string()
        .regex(/^\d+(,\d+){0,39}$/)
        .optional()
        .parse(req.query.items)
        ?.split(",")
        .map(Number) ?? [];
    const products = ids.length
      ? (
          await pool.query(
            "SELECT id,title,country,coalesce(subcategory_id,category_id) AS category FROM listings WHERE id=ANY($1::int[]) AND seller_id=$2 AND status='available' AND moderation_status='approved' AND currency='USD' AND coalesce(stock_quantity,1)>0",
            [ids, Number(req.params.seller)],
          )
        ).rows
      : [];
    check(
      products.length === ids.length &&
        products.every((p) => iso(p.country) === country),
      "LISTING",
    );
    const allowedProof = rows.some((j) => {
      const a = configuration(j, account).approval;
      return (
        a && products.every((p) => a.products[String(p.category)]?.unattended)
      );
    });
    const personalEligible =
      t.personal &&
      (await userHasVerifiedIdentity(Number(req.params.seller))).ok;
    const available = rows.flatMap((j) => {
      const { approval, errors } = configuration(j, account);
      return !account ||
        !products.length ||
        errors.length ||
        !approval ||
        !products.every((p) =>
          approval.products[String(p.category)]?.listings.includes(p.id),
        )
        ? []
        : approval.methods.filter(
            (m) =>
              t[m] &&
              (m !== "personal" || personalEligible) &&
              (m === "pickup"
                ? t.location.region === j.region
                : t.areas.some((a: string) =>
                    a.toUpperCase().startsWith(j.region + "/"),
                  ) && t.radiusKm === null),
          );
    });
    return {
      key: randomUUID(),
      titles: Object.fromEntries(products.map((p) => [p.id, p.title])),
      country,
      methods: [...new Set(available)],
      hours: t.hours,
      city: t.location.city,
      areas: t.areas,
      restrictions: t.restrictions,
      estimate: t.estimate,
      preparation: t.preparation,
      proof: !!allowedProof && proofReady(),
    };
  }),
);
router.post(
  "/quote",
  limit,
  run(async (req, actor) => {
    const body = z.object({ selection, key: id }).strict().parse(req.body);
    const r = await makeQuote(actor, body.selection, body.key);
    const { subtotal, buyerFee, delivery, pricing, items } = r.snapshot;
    return {
      id: r.id,
      items,
      subtotal,
      buyerFee,
      delivery,
      tax: r.tax_minor,
      pricing,
      total: r.total_minor,
      currency: r.currency,
    };
  }),
);
router.post(
  "/:id/pay",
  limit,
  run(async (req, actor) => ({
    url: await startPayment(actor, id.parse(req.params.id)),
  })),
);

function view(r: Record<string, any>, actor: number) {
  const paid = r.payment === "paid";
  return {
    id: r.id,
    version: r.version,
    seller: r.seller,
    buyer: r.buyer,
    role: actor === r.buyer ? "buyer" : actor === r.seller ? "seller" : "admin",
    status: r.status,
    method: r.method,
    eta: r.eta,
    tracking: r.tracking,
    proof: !!r.proof_key && r.proof_expiry > new Date(),
    payment: r.payment,
    refund: r.refund,
    dispute: r.dispute,
    verified: r.verified_at,
    ...(actor !== r.buyer
      ? {
          sellerNet: r.seller_net,
          settlementCurrency: r.settlement_currency,
          commission: r.snapshot.commission,
        }
      : {}),
    total: r.total_minor,
    currency: r.currency,
    tax: r.tax_minor,
    items: r.snapshot.items,
    location: paid ? r.snapshot.location : undefined,
    instructions: paid
      ? r.method === "pickup"
        ? r.snapshot.terms.instructions
        : r.snapshot.selection.instructions
      : undefined,
    unattended: r.snapshot.selection.unattended,
    hours: r.snapshot.terms.hours,
  };
}
router.get(
  "/orders",
  run(async (_req, actor) => {
    const result = await pool.query(
      "SELECT f.*,b.seller_net,b.currency AS settlement_currency FROM market_fulfillments f LEFT JOIN market_direct_balances b USING(account,intent) WHERE (buyer=$1 OR seller=$1) AND payment='paid' ORDER BY created_at DESC LIMIT 100",
      [actor],
    );
    return result.rows.map((r) => view(r, actor));
  }),
);
async function locked(c: Client, req: Request, actor: number, admin = false) {
  const {
    rows: [r],
  } = await c.query(
    "SELECT * FROM market_fulfillments WHERE id=$1 FOR UPDATE",
    [id.parse(req.params.id)],
  );
  check(r, "FORBIDDEN");
  if (admin) {
    const countries = adminScope(req);
    check(
      (!countries.length || countries.includes(r.country)) &&
        actor !== r.seller &&
        actor !== r.buyer,
      "FORBIDDEN",
    );
  } else check(r.buyer === actor || r.seller === actor, "FORBIDDEN");
  return r;
}
router.post(
  "/:id/pin",
  limit,
  run(async (req, actor) =>
    atomic(async (c) => {
      const r = await locked(c, req, actor);
      const pin = buyerPin(r, actor);
      if (r.method === "personal") await requirePersonalIdentity(r.seller, c);
      await audit(c, r.id, actor, "pin_view");
      return { pin, expiry: r.pin_expiry };
    }),
  ),
);
const action = z
  .object({
    version,
    to: text,
    pin: z.string().optional(),
    eta: z.string().datetime().optional(),
    carrier: text.max(60).optional(),
    number: text.optional(),
    reason: z
      .enum([
        "missing",
        "wrong",
        "damaged",
        "pickup",
        "failed",
        "unauthorized",
        "fraud",
        "cancel",
        "return",
        "refund",
        "dispute",
      ])
      .optional(),
    note: text.optional(),
  })
  .strict();
router.post(
  "/:id/action",
  limit,
  run(async (req, actor) =>
    atomic(async (c) => {
      const a = action.parse(req.body),
        r = await locked(c, req, actor);
      check(r.version === a.version && r.payment === "paid", "STALE");
      const recipient = actor === r.buyer ? r.seller : r.buyer;
      if (a.to === "report") {
        check(a.reason && a.note, "REASON");
        await c.query(
          "UPDATE market_fulfillments SET dispute='open',version=version+1 WHERE id=$1",
          [r.id],
        );
        await audit(c, r.id, actor, "report", {
          reason: a.reason,
          note: a.note,
        });
        await notify(c, r.id, recipient, actor, "dispute");
        return { ok: true };
      }
      if (
        r.method === "personal" &&
        actor === r.seller &&
        !["failed", "returned"].includes(a.to)
      ) {
        await requirePersonalIdentity(actor, c);
      }
      let next: string;
      if (a.to === "handover") {
        const attempt = verifyPin(r, actor, a.pin ?? "");
        await audit(c, r.id, actor, attempt.ok ? "pin_verified" : "pin_failed");
        if (!attempt.ok) {
          await c.query(
            "UPDATE market_fulfillments SET attempts=$2,locked_until=$3 WHERE id=$1",
            [r.id, attempt.attempts, attempt.locked],
          );
          return { ok: false, error: "INVALID_PIN" };
        }
        next = r.method === "pickup" ? "picked_up" : "delivered";
      } else if (a.to === "received") {
        check(
          actor === r.buyer &&
            r.status === "shipped" &&
            r.method === "carrier" &&
            r.dispute !== "open" &&
            r.refund === "none",
          "FORBIDDEN",
        );
        next = "delivered";
      } else next = transition(r, actor, a.to);
      if (["out", "rescheduled", "shipped"].includes(next))
        check(a.eta && Date.parse(a.eta) > Date.now(), "ETA");
      const track =
        next === "shipped"
          ? {
              ...tracking(text.parse(a.carrier), text.parse(a.number)),
              shippedAt: new Date(),
            }
          : null;
      const pin = ["ready", "out"].includes(next) ? issuePin(r.id) : null;
      await c.query(
        `UPDATE market_fulfillments SET status=$2,version=version+1,pin_box=$3,pin_expiry=$4,attempts=0,locked_until=NULL,
 tracking=coalesce($5,tracking),eta=coalesce($6,eta),verified_at=CASE WHEN $2 IN ('delivered','picked_up') THEN now() ELSE verified_at END WHERE id=$1`,
        [r.id, next, pin?.pin_box, pin?.pin_expiry, track, a.eta],
      );
      await audit(c, r.id, actor, next);
      await notify(c, r.id, recipient, actor, next);
      return { ok: true };
    }),
  ),
);
router.post(
  "/:id/photo",
  limit,
  upload.single("photo"),
  run(async (req, actor) =>
    atomic(async (c) => {
      const r = await locked(c, req, actor);
      check(
        r.seller === actor &&
          r.method === "personal" &&
          r.status === "out" &&
          r.payment === "paid" &&
          r.refund === "none" &&
          r.dispute !== "open" &&
          r.snapshot.selection.unattended &&
          !r.proof_key,
        "FORBIDDEN",
      );
      await requirePersonalIdentity(actor, c);
      check(
        req.file?.mimetype === "image/jpeg" &&
          req.body.confirmed === "true" &&
          Number(req.body.version) === r.version,
        "EVIDENCE_REQUIRED",
      );
      const photo = await savePhoto(r.id, req.file.buffer);
      await c.query(
        "UPDATE market_fulfillments SET proof_key=$2,proof_expiry=$3,verified_at=now(),status='delivered',pin_box=NULL,pin_expiry=NULL,version=version+1 WHERE id=$1",
        [r.id, photo.key, photo.expiry],
      );
      await audit(c, r.id, actor, "location_confirmed_photo");
      await notify(c, r.id, r.buyer, actor, "delivered");
      return { ok: true };
    }),
  ),
);
function evidence(admin: boolean) {
  return run(async (req, actor) =>
    atomic(async (c) => {
      const r = await locked(c, req, actor, admin);
      check(r.proof_key && r.proof_expiry, "EVIDENCE_UNAVAILABLE");
      const url = await readPhoto(r.proof_key, r.proof_expiry);
      await audit(c, r.id, actor, "photo_view");
      return { url };
    }),
  );
}
router.get("/:id/evidence", limit, evidence(false));
router.get("/admin/:id/evidence", requireAdmin, limit, evidence(true));
router.get(
  "/admin/monitor",
  requireAdmin,
  run(async (req) => {
    const scope = adminScope(req);
    const args = [scope.length ? scope : null];
    const { rows } = await pool.query(
      `SELECT j.*,
 sum(f.tax_minor) AS collected,sum(f.tax_refunded) AS refunded,
 CASE WHEN NOT bool_or(f.refund='partial_review') THEN sum(f.tax_minor-f.tax_refunded) END AS net
 FROM market_jurisdictions j LEFT JOIN market_fulfillments f ON (f.country,f.region)=(j.country,j.region) AND f.payment='paid'
 WHERE ($1::text[] IS NULL OR j.country=ANY($1)) GROUP BY j.country,j.region ORDER BY j.country,j.region`,
      args,
    );
    const orders = await pool.query(
      `SELECT f.*,b.seller_net,b.currency AS settlement_currency, (SELECT json_agg(json_build_object('at',a.created_at,'actor',a.actor,'action',a.action,'detail',a.detail) ORDER BY a.id DESC) FROM market_fulfillment_audit a WHERE a.order_id=f.id) AS history
 FROM market_fulfillments f LEFT JOIN market_direct_balances b USING(account,intent) WHERE ($1::text[] IS NULL OR country=ANY($1)) AND checkout_started IS NOT NULL ORDER BY (dispute='open') DESC,created_at DESC LIMIT 100`,
      args,
    );
    return {
      tax: rows.map((j) => ({ ...j, errors: configuration(j).errors })),
      orders: orders.rows.map((r) => ({
        ...view(r, 0),
        history: r.history,
        settings: r.snapshot.terms,
        accountStatus: r.payment === "paid" ? "direct" : "pending",
      })),
    };
  }),
);
router.post(
  "/admin/region",
  requireSuperAdmin,
  limit,
  run(async (req, actor) => {
    const entry = z.object({ country, region }).strict().parse(req.body);
    return atomic(async (c) => {
      const inserted = await c.query(
        "INSERT INTO market_jurisdictions(country,region) VALUES($1,$2) ON CONFLICT DO NOTHING",
        [entry.country, entry.region],
      );
      check(inserted.rowCount, "DUPLICATE");
      await audit(c, null, actor, "region_registered", entry);
      return { enabled: false };
    });
  }),
);
router.put(
  "/admin/jurisdiction",
  requireSuperAdmin,
  limit,
  run(async (req, actor) => {
    const a = z
      .object({
        country,
        region: region.or(z.literal("*")),
        revision: z.number().int().min(0),
        liability: z.enum(["seller", "platform"]),
        pricing: z.enum(["inclusive", "exclusive"]),
        enabled: z.boolean(),
      })
      .strict()
      .parse(req.body);
    return atomic(async (c) => {
      const {
        rows: [j],
      } = await c.query(
        "SELECT * FROM market_jurisdictions WHERE country=$1 AND region=$2 FOR UPDATE",
        [a.country, a.region],
      );
      check((j?.revision ?? 0) === a.revision, "STALE");
      const revision = a.revision + 1;
      if (a.enabled)
        check(
          !configuration({ ...j, ...a, revision }).errors.length,
          "TAX_UNVERIFIED",
        );
      await c.query(
        `INSERT INTO market_jurisdictions(country,region,liability,pricing,enabled,revision) VALUES($1,$2,$3,$4,$5,$6)
 ON CONFLICT(country,region) DO UPDATE SET liability=$3,pricing=$4,enabled=$5,revision=$6`,
        [a.country, a.region, a.liability, a.pricing, a.enabled, revision],
      );
      await audit(c, null, actor, "jurisdiction", { ...a, revision });
      return { revision };
    });
  }),
);
router.post(
  "/admin/:id/review",
  requireAdmin,
  limit,
  run(async (req, actor) =>
    atomic(async (c) => {
      const a = z
        .object({
          version,
          note: text,
          decision: z.enum(["resolve", "refund_pending", "return", "cancel"]),
        })
        .strict()
        .parse(req.body);
      const r = await locked(c, req, actor, true);
      check(r.version === a.version && r.dispute === "open", "STALE");
      check(a.decision === "resolve" || r.refund === "none", "REFUND_REVIEW");
      if (a.decision === "cancel")
        check(
          [
            "paid",
            "confirmed",
            "preparing",
            "ready",
            "failed",
            "rescheduled",
          ].includes(r.status),
          "INVALID_TRANSITION",
        );
      if (a.decision === "return")
        check(
          ["shipped", "delivered", "picked_up", "completed", "failed"].includes(
            r.status,
          ),
          "INVALID_TRANSITION",
        );
      await c.query(
        `UPDATE market_fulfillments SET dispute='reviewed',version=version+1,
 status=CASE WHEN $2='cancel' THEN 'cancelled' WHEN $2='return' THEN 'returned' ELSE status END,
 refund=CASE WHEN $2 IN ('refund_pending','cancel') THEN 'pending' ELSE refund END WHERE id=$1`,
        [r.id, a.decision],
      );
      await audit(c, r.id, actor, a.decision, { note: a.note });
      await notify(c, r.id, r.buyer, actor, a.decision);
      await notify(c, r.id, r.seller, actor, a.decision);
      return { ok: true };
    }),
  ),
);
// Paginated filing input. Deliberately excludes identities, PINs and street addresses.
// Receipts and adjustments are separate dated records, not lifetime net totals.
router.get(
  "/admin/tax-records",
  requireAdmin,
  limit,
  run(async (req, actor) => {
    const countries = adminScope(req);
    const { from, to, page } = z
      .object({
        from: z.string().datetime(),
        to: z.string().datetime(),
        page: z.coerce.number().int().min(1).max(10000).default(1),
      })
      .strict()
      .parse(req.query);
    const duration = Date.parse(to) - Date.parse(from);
    check(duration > 0 && duration <= 366 * 86400000, "INVALID_PERIOD");
    return atomic(async (c) => {
      const { rows } = await c.query(
        `WITH records AS (
 SELECT f.id, f.country,f.region,f.currency, f.tax_transaction AS reference, f.paid_at AS occurred,
 'sale' AS kind, f.total_minor AS gross, f.tax_minor AS tax, f.snapshot->'taxCodes' AS categories,
 f.snapshot->>'pricing' AS pricing, f.account
 FROM market_fulfillments f WHERE f.payment='paid'
 UNION ALL
 SELECT f.id,f.country,f.region,f.currency,a.refund_id,a.created_at,'refund',-a.amount_minor,-a.tax_minor,
 f.snapshot->'taxCodes',f.snapshot->>'pricing',f.account FROM market_tax_adjustments a JOIN market_fulfillments f ON f.id=a.order_id)
 SELECT * FROM records WHERE occurred >= $1 AND occurred < $2 AND ($3::text[] IS NULL OR country=ANY($3))
 ORDER BY occurred,reference LIMIT 201 OFFSET $4`,
        [from, to, countries.length ? countries : null, (page - 1) * 200],
      );
      await audit(c, null, actor, "tax_export", { countries, from, to, page });
      return { records: rows.slice(0, 200), more: rows.length > 200 };
    });
  }),
);

export default router;
