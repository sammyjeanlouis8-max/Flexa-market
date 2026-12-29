import { gateKey, encryptGateCode, decryptGateCode, mayReadGateCode, deliveryWindow } from "../lib/handoffPrivacy";
import { listingInAdminScope } from "../lib/adminScope";
import { Router, type Request, type Response } from "express";
import { randomInt } from "node:crypto";
import { db } from "@workspace/db";
import { sql, type SQL } from "drizzle-orm";
import sharp from "sharp";
import { requireAuth, requireAdmin } from "../middlewares/auth";
import { userHasVerifiedIdentity } from "../lib/userIdentityEligibility";
import {
  dueForCountry,
  canFollowUp,
  addressKey,
  validateProof,
} from "../lib/handoffPolicy";
import { flushHandoffs, openSellerAlert } from "../lib/handoffJobs";
import { releaseEscrow } from "./transactions";

const router = Router();
type Query = Pick<typeof db, "execute">;
type Row = Record<string, any>;
const row = async (q: Query, stmt: SQL): Promise<Row | undefined> =>
  (await q.execute(stmt)).rows[0];
const safe = (v: unknown, n = 200) =>
  typeof v === "string" ? v.trim().slice(0, n) : "";
function check(
  ok: unknown,
  msg = "Kòmann sa a pa disponib.",
  status = 409,
): asserts ok {
  if (!ok) throw Object.assign(new Error(msg), { http: status });
}
const date = (d: unknown) => (d ? new Date(String(d)) : null);
async function picture(raw: unknown) {
  check(
    typeof raw === "string" &&
      raw.length <= 1400000 &&
      /^[A-Za-z0-9+/]+=*$/.test(raw),
    "Foto pa valid",
    400,
  );
  const image = sharp(Buffer.from(raw, "base64"), {
    limitInputPixels: 16000000,
  });
  try {
    const meta = await image.metadata();
    check(
      meta.format === "jpeg" &&
        Math.min(meta.width ?? 0, meta.height ?? 0) >= 160,
    );
    // Reencode to prevent EXIF, location and device details from following the photo.
    return (
      await image
        .rotate()
        .resize({
          width: 1280,
          height: 1280,
          fit: "inside",
          withoutEnlargement: true,
        })
        .jpeg({ quality: 78 })
        .toBuffer()
    ).toString("base64");
  } catch {
    throw Object.assign(Error("Pran yon foto JPEG klè."), { http: 400 });
  }
}
async function access(
  q: Query,
  id: number,
  uid: number,
  admin = false,
  lock = false,
) {
  const t = await row(
    q,
    sql`select t.*,l.title,l.images,coalesce(t.seller_user_id,l.seller_id) as owner
 from transactions t left join listings l on t.listing_id=l.id where t.id=${id} and t.type='purchase'
 ${lock ? sql`for update of t` : sql.empty()}`,
  );
  check(
    t && (admin || t.user_id === uid || t.owner === uid),
    "Kòmann pa jwenn",
    404,
  );
  return t;
}
function allowed(t: Row) {
  return (
    t.payment_status === "completed" &&
    !t.escrow_released &&
    ["pending", "failed", "legacy_review"].includes(t.settlement_status) &&
    ["ready_to_ship", "shipped", "delivered"].includes(t.order_status)
  );
}
async function event(
  q: Query,
  t: Row,
  action: string,
  msg: string,
  toSeller = false,
) {
  await q.execute(sql`insert into market_handoff_events(order_id,actor,recipient,event,body) values
 (${t.id},${toSeller ? t.user_id : t.owner},${toSeller ? t.owner : t.user_id},${action},${msg}) on conflict do nothing`);
}
function run(
  fn: (req: Request, res: Response, id: number, uid: number) => Promise<void>,
) {
  return async (req: Request, res: Response) => {
    res.set("Cache-Control", "private, no-store");
    try {
      const id = Number(req.params.id ?? 1);
      check(Number.isSafeInteger(id) && id > 0, "ID pa valid", 400);
      await fn(req, res, id, req.userId!);
    } catch (err: any) {
      if (err.http) {
        res.status(err.http).json({ error: err.message });
        return;
      }
      req.log?.error({ code: err.code }, "Handoff action failed");
      res.status(500).json({ error: "Aksyon an poko konfime. Eseye ankò." });
    }
  };
}
router.get(
  "/handoffs/pending",
  requireAuth,
  run(async (_req, res, _id, uid) => {
    const h = await row(
      db,
      sql`select h.order_id, h.rating from market_handoffs h join transactions t on t.id=h.order_id
 where h.buyer_id=${uid} and h.delivered_at is not null and h.claim is null and h.decision is null
 and (h.rating is null or h.follow_at<=now()) and not t.escrow_released and t.order_status='delivered' and t.payment_status='completed'
 order by h.follow_at nulls last, h.delivered_at limit 1`,
    );
    res.json(h ?? null);
  }),
);
router.get(
  "/admin/handoffs",
  requireAdmin,
  run(async (req, res) => {
    const country = safe(req.query.country, 80);
    const list =
      await db.execute(sql`select h.order_id,h.stage,h.claim,h.delivered_at,h.country,t.shipping_city,t.listing_id,t.seller_user_id from market_handoffs h join transactions t on t.id=h.order_id
 where (${country}='' or country=${country}) and order_id<${Number(req.query.before) || 2147483647}
 order by order_id desc limit 50`);
    const visible = list.rows
      .filter((r: Row) =>
        listingInAdminScope(req.user!, {
          country: String(r.country),
          city: String(r.shipping_city ?? ""),
        }),
      );
    const { listingPreviews, userPreviews } = await import("../lib/adminPreviews");
    const listings = await listingPreviews(visible.map((r: Row) => Number(r.listing_id)));
    const sellerOf = (r: Row) => Number(r.seller_user_id) || listings.get(Number(r.listing_id))?.sellerId;
    const sellers = await userPreviews(visible.map(sellerOf));
    res.json(visible.map(({ shipping_city, listing_id, seller_user_id, ...fields }: Row) => {
      const listing = listings.get(Number(listing_id));
      const seller = sellers.get(Number(seller_user_id) || listing?.sellerId || 0);
      return { ...fields, listingTitle: listing?.title ?? null, listingImage: listing?.thumbnail ?? null,
        sellerName: seller?.name ?? null, sellerAvatar: seller?.avatar ?? null };
    }));
  }),
);
function read(admin: boolean) {
  return run(async (req, res, id, uid) => {
    const t = await access(db, id, uid, admin);
    if (admin)
      check(
        listingInAdminScope(req.user!, {
          country: t.listing_country,
          city: t.shipping_city,
        }),
        "Aksè refize",
        403,
      );
    if (!admin && uid === t.owner) await openSellerAlert(uid, id);
    const h = await row(
      db,
      sql`select * from market_handoffs where order_id=${id}`,
    );
    if (admin) check(h, "Prèv pa jwenn", 404);
    const seller = !admin && uid === t.owner,
      buyer = !admin && uid === t.user_id;
    const address = [
      t.shipping_street,
      t.shipping_city,
      t.shipping_region,
      t.shipping_zip,
      t.shipping_country ?? t.listing_country,
    ]
      .filter(Boolean)
      .join(", ");
    const photos: Record<string, string> = {};
    if (h) {
      const list = await db.execute(
        sql`select kind,encode(jpeg,'base64') as photo from market_proofs where order_id=${id} and kind<>'reference'`,
      );
      for (const p of list.rows)
        photos[String(p.kind)] =
          "data:image/jpeg;base64," + String(p.photo).replace(/\s/g, "");
      if (
        seller &&
        allowed(t) &&
        ["enroute", "arrived"].includes(h.stage) &&
        h.unit &&
        h.doorstep
      ) {
        const previous = await row(
          db,
          sql`select encode(p.jpeg,'base64') as photo from market_proofs p join market_handoffs old on old.order_id=p.order_id
 where p.kind='reference' and old.buyer_id=${t.user_id} and old.address_key=${h.address_key} and old.unit=${h.unit}
 and old.allow_reference and old.rating>=4 and old.claim is null and old.stage='delivered' and old.order_id<>${id}
 order by old.delivered_at limit 1`,
        );
        if (previous)
          photos.reference =
            "data:image/jpeg;base64," +
            String(previous.photo).replace(/\s/g, "");
      }
    }
    const key = gateKey();
    const gateCode = h?.gate_code_ciphertext && key && mayReadGateCode({
      buyer, seller, active: allowed(t), stage: h.stage, delivered: !!h.delivered_at, claim: !!h.claim,
    }) ? decryptGateCode(h.gate_code_ciphertext, id, key) : undefined;
    const profile = buyer && t.delivery_method === "self_delivery" && h && h.stage !== "ready"
      ? await row(db, sql`select name, avatar from users where id=${t.owner}`) : undefined;
    res.json({
      id,
      gateCode,
      gateCodeEnabled: !!key && buyer,
      deliveryWindowStart: h?.delivery_window_start,
      deliveryWindowEnd: h?.delivery_window_end,
      deliverySeller: profile ? { name: profile.name, avatar: profile.avatar } : undefined,
      buyer,
      seller,
      admin,
      active: allowed(t),
      method: t.delivery_method,
      title: t.title,
      image: t.images?.[0],
      amount: t.seller_earnings ?? t.amount,
      currency: t.currency,
      paid: t.escrow_released,
      address: h?.address ?? address,
      photos,
      stage: h?.stage ?? "ready",
      doorstep: h?.doorstep ?? t.handoff_door ?? false,
      unit: h?.unit ?? t.handoff_unit,
      instructions:
        !h?.delivered_at && allowed(t) && (buyer || (seller && ["enroute", "arrived"].includes(h?.stage)))
          ? (h?.instructions ?? t.handoff_instructions)
          : undefined,
      pin: buyer && !h?.doorstep ? h?.pin : undefined,
      place: h?.place,
      note: h?.note,
      hidden: h?.hidden,
      arrived: h?.arrived_at,
      delivered: h?.delivered_at,
      release: h?.release_at,
      rating: h?.rating,
      decision: h?.decision,
      claim: h?.claim,
      complaint: h?.complaint,
      shared: h?.allow_reference,
      review: h?.review_text,
      follow:
        !!h &&
        !h.decision &&
        canFollowUp(h.rating, date(h.rated_at), new Date()),
      gps:
        admin && h?.lat != null
          ? { lat: h.lat, lng: h.lng, accuracy: h.accuracy, time: h.gps_at }
          : null,
    });
  });
}
router.get("/handoffs/:id", requireAuth, read(false));
router.get("/admin/handoffs/:id", requireAdmin, read(true));
router.post(
  "/handoffs/:id",
  requireAuth,
  run(async (req, res, id, uid) => {
    const b = req.body ?? {},
      action = safe(b.action, 32);
    let now = new Date();
    let release = false,
      invalidPin = false;
    const t0 = await access(db, id, uid);
    if (["accept", "depart", "schedule"].includes(action)) {
      check(t0.owner === uid);
      check((await userHasVerifiedIdentity(uid)).ok, "VERIFY_IDENTITY", 403);
    }
    const jpeg =
      action === "photo" || (action === "report" && b.photo)
        ? await picture(b.photo)
        : null;
    await db.transaction(async (q) => {
      const t = await access(q, id, uid, false, true);
      now = new Date();
      const seller = t.owner === uid,
        buyer = t.user_id === uid;
      check(t.owner !== t.user_id);
      if (action === "share") {
        check(buyer);
        const h = await row(
          q,
          sql`select * from market_handoffs where order_id=${id} for update`,
        );
        check(h);
        if (b.enabled === true) {
          check(
            h.doorstep &&
              h.unit &&
              h.rating >= 4 &&
              !h.claim &&
              h.stage === "delivered" &&
              t.payment_status === "completed",
          );
          const copy = await row(
            q,
            sql`insert into market_proofs(order_id,kind,jpeg) select order_id,'reference',jpeg from market_proofs where order_id=${id} and kind='door' on conflict(order_id,kind) do update set jpeg=excluded.jpeg returning kind`,
          );
          check(copy);
        } else
          await q.execute(
            sql`delete from market_proofs where order_id=${id} and kind='reference'`,
          );
        await q.execute(
          sql`update market_handoffs set allow_reference=${b.enabled === true} where order_id=${id}`,
        );
        return;
      }
      check(allowed(t));
      const parts = [
        t.shipping_street,
        t.shipping_city,
        t.shipping_region,
        t.shipping_zip,
        t.shipping_country || t.listing_country,
      ];
      if (
        t.delivery_method === "self_delivery" &&
        t.order_status === "ready_to_ship" &&
        ["preference", "accept"].includes(action)
      ) {
        check(
          t.shipping_street && t.shipping_city,
          "Adrès livrezon an pa konplè.",
        );
        await q.execute(sql`insert into market_handoffs(order_id,buyer_id,seller_id,country,address_key,address,doorstep,unit,instructions)
 values(${id},${t.user_id},${t.owner},${t.listing_country},${addressKey(parts)},${parts.filter(Boolean).join(", ")},${t.handoff_door === true},${t.handoff_unit ?? ""},${t.handoff_instructions ?? ""}) on conflict do nothing`);
      }
      const h = await row(
        q,
        sql`select * from market_handoffs where order_id=${id} for update`,
      );
      check(
        h &&
          h.buyer_id === t.user_id &&
          h.seller_id === t.owner &&
          !h.final_at &&
          !h.claim,
      );
      if (action === "preference") {
        check(buyer && ["ready", "accepted"].includes(h.stage));
        const gate = b.gateCode;
        if (gate !== undefined) {
          check(typeof gate === "string" && gate.length <= 64 && !/[\r\n]/.test(gate), "Kòd baryè pa valid.", 400);
          const key = gateKey();
          check(!gate.trim() || key, "Kòd baryè pa disponib.", 503);
          const encrypted = gate.trim() && key ? encryptGateCode(gate.trim(), id, key) : null;
          await q.execute(sql`update market_handoffs set gate_code_ciphertext=${encrypted} where order_id=${id}`);
        }
        await q.execute(
          sql`update market_handoffs set doorstep=${b.doorstep === true},unit=${safe(b.unit, 40)},instructions=${safe(b.instructions, 320)} where order_id=${id}`,
        );
      } else if (action === "accept") {
        check(
          seller && h.stage === "ready" && t.order_status === "ready_to_ship",
        );
        await q.execute(
          sql`update market_handoffs set stage='accepted',accepted_at=now(),address=${parts.filter(Boolean).join(", ")},address_key=${addressKey(parts)} where order_id=${id}`,
        );
        const profile = await row(q, sql`select name from users where id=${t.owner}`);
        await event(q, t, action, `${safe(profile?.name, 100) || "Machann nan"} ap livre kòmann ou a pèsonèlman.`);
      } else if (action === "schedule") {
        check(seller && ["accepted", "preparing"].includes(h.stage) && !h.delivery_window_start);
        const window = deliveryWindow(b.start, b.end, now);
        check(window, "Fenèt livrezon pa valid.", 400);
        await q.execute(sql`update market_handoffs set delivery_window_start=${window.start},delivery_window_end=${window.end} where order_id=${id}`);
        const profile = await row(q, sql`select name from users where id=${t.owner}`);
        await event(q, t, action, `${safe(profile?.name, 100) || "Machann nan"} fikse livrezon: ${window.start.toISOString().slice(0,16).replace("T"," ")} rive ${window.end.toISOString().slice(0,16).replace("T"," ")} UTC. Gade lè lokal la nan kòmann nan.`);
      } else if (action === "prepare") {
        check(seller && h.stage === "accepted");
        await q.execute(
          sql`update market_handoffs set stage='preparing' where order_id=${id}`,
        );
        await event(q, t, action, "Machann nan ap prepare kòmann ou a.");
      } else if (action === "depart") {
        check(
          seller &&
            h.stage === "preparing" &&
            t.order_status === "ready_to_ship" &&
            h.address_key === addressKey(parts),
          "Verifye adrès la anvan ou pati.",
        );
        const pin = h.doorstep ? null : String(randomInt(100000, 1000000));
        await q.execute(
          sql`update market_handoffs set stage='enroute',pin=${pin} where order_id=${id}`,
        );
        await q.execute(
          sql`update transactions set order_status='shipped',shipped_at=now(),auto_release_at=null where id=${id}`,
        );
        await event(q, t, action, "Machann nan sou wout ak kòmann ou a.");
      } else if (action === "arrive") {
        check(seller && h.stage === "enroute");
        await q.execute(
          sql`update market_handoffs set stage='arrived',arrived_at=now() where order_id=${id}`,
        );
        await event(q, t, action, "Machann nan rive ak kòmann ou a.");
      } else if (action === "photo") {
        check(
          seller &&
            h.doorstep &&
            jpeg &&
            ["building", "door"].includes(b.kind) &&
            (h.stage === "arrived" ||
              (h.stage === "enroute" && b.kind === "building")),
        );
        await q.execute(
          sql`insert into market_proofs(order_id,kind,jpeg) values (${id},${b.kind},decode(${jpeg},'base64')) on conflict(order_id,kind) do update set jpeg=excluded.jpeg,taken_at=now()`,
        );
      } else if (action === "finish") {
        check(
          seller &&
            h.stage === "arrived" &&
            t.order_status === "shipped" &&
            h.address_key === addressKey(parts),
        );
        if (h.doorstep) {
          const proofs = await q.execute(
            sql`select kind, exists(select 1 from market_proofs b where b.order_id=p.order_id and b.kind='building' and b.jpeg=p.jpeg) as duplicate from market_proofs p where order_id=${id}`,
          );
          const door = proofs.rows.find((p: Row) => p.kind === "door"),
            building = proofs.rows.find((p: Row) => p.kind === "building");
          check(
            validateProof({
              authorized: h.doorstep,
              door: !!door,
              building: !!building,
              hidden: b.hidden === true,
              place: b.place,
              note: safe(b.note),
            }) && !door?.duplicate,
            "Verifye foto yo ak kote pakè a ye.",
          );
          check(b.checked === true, "Konfime nimewo pòt la.");
        } else {
          check(
            !h.locked_until || new Date(h.locked_until) <= now,
            "Tann 15 minit anvan ou eseye ankò.",
            429,
          );
          if (!h.pin || h.pin !== b.pin) {
            await q.execute(
              sql`update market_handoffs set attempts=(attempts+1)%5,locked_until=case when attempts>=4 then now()+interval '15 minutes' else null end where order_id=${id}`,
            );
            invalidPin = true;
            return;
          }
        }
        const gps = b.gps;
        const ok =
          Number.isFinite(gps?.lat) &&
          Math.abs(gps.lat) <= 90 &&
          Number.isFinite(gps?.lng) &&
          Math.abs(gps.lng) <= 180 &&
          Number.isFinite(gps?.accuracy) &&
          gps.accuracy >= 0 &&
          gps.accuracy < 100000;
        const due = dueForCountry(now, h.country);
        await q.execute(sql`update market_handoffs set stage='delivered',delivered_at=${now},release_at=${due},pin=null,instructions=null,gate_code_ciphertext=null,
 lat=${ok ? gps.lat : null},lng=${ok ? gps.lng : null},accuracy=${ok ? gps.accuracy : null},gps_at=${ok ? now : null},
 place=${h.doorstep ? b.place : "hand"},note=${safe(b.note)},hidden=${h.doorstep && b.hidden === true}
 where order_id=${id}`);
        await q.execute(
          sql`update transactions set order_status='delivered',delivered_at=${now},auto_release_at=${due},handoff_instructions=null where id=${id}`,
        );
        await event(
          q,
          t,
          action,
          "Kòmann ou a livre. Tcheke prèv la epi bay opinyon w.",
        );
      } else if (action === "rate") {
        check(
          buyer &&
            h.stage === "delivered" &&
            !h.rating &&
            [1, 2, 3, 4, 5].includes(b.rating),
        );
        await q.execute(
          sql`update market_handoffs set rating=${b.rating},rated_at=now(),follow_at=${b.rating >= 4 ? new Date(now.getTime() + 86400000) : null} where order_id=${id}`,
        );
      } else if (action === "decision") {
        check(
          buyer &&
            !h.decision &&
            canFollowUp(h.rating, date(h.rated_at), now) &&
            ["yes", "no", "ignore"].includes(b.choice),
        );
        release = b.choice === "yes";
        check(!release || b.consent === true, "Konfime kondisyon yo.");
        await q.execute(
          sql`update market_handoffs set decision=${b.choice},final_at=${release ? now : null} where order_id=${id}`,
        );
        if (release)
          await q.execute(
            sql`update transactions set buyer_confirmed_at=now(),auto_release_at=now() where id=${id}`,
          );
      } else if (action === "report") {
        check(buyer && h.stage === "delivered" && safe(b.reason, 600));
        await q.execute(
          sql`update market_handoffs set claim='open',complaint=${safe(b.reason, 600)},allow_reference=false where order_id=${id}`,
        );
        await q.execute(
          sql`delete from market_proofs where order_id=${id} and kind='reference'`,
        );
        if (jpeg)
          await q.execute(
            sql`insert into market_proofs(order_id,kind,jpeg) values(${id},'claim',decode(${jpeg},'base64'))`,
          );
        await event(
          q,
          t,
          action,
          "Yon reklamasyon ouvè. Peman an rete an atant.",
          true,
        );
      } else check(false, "Aksyon pa valid.", 400);
    });
    if (invalidPin) {
      res.status(400).json({ error: "Kòd la pa kòrèk." });
      return;
    }
    flushHandoffs();
    if (release) await releaseEscrow(id, "buyer");
    res.json({ ok: true });
  }),
);
router.post(
  "/admin/handoffs/:id/review",
  requireAdmin,
  run(async (req, res, id, uid) => {
    const reason = safe(req.body?.reason, 600),
      choice = req.body?.choice;
    check(
      reason.length >= 5 && ["dismissed", "refund_review"].includes(choice),
    );
    await db.transaction(async (q) => {
      const t = await access(q, id, uid, true, true);
      check(
        listingInAdminScope(req.user!, {
          country: t.listing_country,
          city: t.shipping_city,
        }),
        "Aksè refize",
        403,
      );
      check(t.owner !== uid && t.user_id !== uid && allowed(t));
      const r = await row(
        q,
        sql`update market_handoffs set claim=${choice},reviewed_by=${uid},review_text=${reason},reviewed_at=now() where order_id=${id} and claim='open' returning order_id`,
      );
      check(r);
      for (const seller of [true, false])
        await event(
          q,
          t,
          "review",
          "Desizyon sou reklamasyon an disponib nan kòmann nan.",
          seller,
        );
    });
    flushHandoffs();
    res.json({ ok: true });
  }),
);
export default router;
