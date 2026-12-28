import { db, notificationsTable, usersTable } from "@workspace/db";
import { eq, or, inArray, sql } from "drizzle-orm";
import { operationalTargetAllowed } from "./adminOperationalScope";
import { getRole, isAdminAccessSuspended } from "../middlewares/auth";
import { sendPushToUser } from "./push";
import { sendExpoPushToUser } from "./expo-push";
import { reserveStaffAlert } from "./staffSupportAlerts";
import { logger } from "./logger";

type Tx = Parameters<Parameters<typeof db.transaction>[0]>[0];
type Delivery = { id: number; country: string; deliveryCity: string | null };
type StaffEvent = "requested" | "processing" | "completed";
export const DELIVERY_FORCE_REVIEW_TYPE = "admin_delivery_force_review";
export const forceReviewSchema = `
CREATE TABLE IF NOT EXISTS delivery_force_reviews (
  delivery_id INTEGER PRIMARY KEY REFERENCES deliveries(id) ON DELETE CASCADE,
  requested_by INTEGER REFERENCES users(id) ON DELETE SET NULL,
  requested_at TIMESTAMPTZ,
  reason TEXT,
  claimed_by INTEGER REFERENCES users(id) ON DELETE SET NULL,
  claimed_at TIMESTAMPTZ,
  completed_at TIMESTAMPTZ,
  status TEXT NOT NULL CHECK (status IN ('requested','processing','completed')),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE TABLE IF NOT EXISTS delivery_force_review_events (
  id SERIAL PRIMARY KEY,
  delivery_id INTEGER NOT NULL REFERENCES deliveries(id) ON DELETE CASCADE,
  recipient INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  notification_id INTEGER,
  event TEXT NOT NULL,
  body TEXT NOT NULL,
  lease_until TIMESTAMPTZ,
  sent_at TIMESTAMPTZ,
  UNIQUE(delivery_id, recipient, event)
);
CREATE INDEX IF NOT EXISTS delivery_force_review_pending_idx ON delivery_force_review_events(id) WHERE sent_at IS NULL;`;

export function forceReviewHref(deliveryId: number) {
  return `/admin/deliveries?reviewId=${deliveryId}`;
}

/** Recipient decisions use canonical roles and assigned geography, never legacy flags alone. */
export function isForceReviewRecipient(staff: typeof usersTable.$inferSelect, delivery: Delivery): boolean {
  const role = getRole(staff);
  return !staff.isBanned && !isAdminAccessSuspended(staff) &&
    (role === "superadmin" || role === "admin") &&
    operationalTargetAllowed(staff, delivery.country, delivery.deliveryCity);
}

function eventBody(event: StaffEvent, lang: string | null | undefined, deliveryId: number) {
  const words = {
    en: ["A forced completion request needs review", "A staff member is processing forced completion", "Forced completion was recorded; verify settlement separately"],
    ht: ["Yon demann pou fòse fini livrezon mande verifikasyon", "Yon manm ekip la ap trete konfimasyon fòse a", "Konfimasyon fòse a anrejistre; verifye peman apa"],
    fr: ["Une demande de clôture forcée est à examiner", "Un membre de l’équipe traite la clôture forcée", "Clôture forcée enregistrée ; vérifier le règlement séparément"],
    es: ["Hay una solicitud de finalización forzada", "Un administrador está procesando la finalización forzada", "Finalización forzada registrada; verificar el pago aparte"],
    pt: ["Há uma solicitação de conclusão forçada", "Um administrador está processando a conclusão forçada", "Conclusão forçada registrada; verificar pagamento separadamente"],
  };
  const key = String(lang || "en").toLowerCase().split("-")[0] as keyof typeof words;
  return `${(words[key] || words.en)[event === "requested" ? 0 : event === "processing" ? 1 : 2]} · #${deliveryId}`;
}

/** Durable in-app notices and outbox are committed together with review state.
 * Only staff authorized for this delivery receive notices. */
export async function enqueueForceReviewAlerts(tx: Tx, delivery: Delivery, actorId: number, event: StaffEvent) {
  const candidates = await tx.select().from(usersTable).where(or(
    inArray(usersTable.role, ["admin", "superadmin"]), eq(usersTable.isAdmin, true), eq(usersTable.isSuperAdmin, true),
  ));
  for (const staff of candidates.sort((a,b)=>a.id-b.id)) {
    if (!isForceReviewRecipient(staff, delivery)) continue;
    const body = eventBody(event, staff.preferredLanguage, delivery.id);
    const inserted = await tx.execute(sql`INSERT INTO delivery_force_review_events(delivery_id,recipient,event,body)
      VALUES(${delivery.id},${staff.id},${event},${body}) ON CONFLICT DO NOTHING RETURNING id`);
    if (!inserted.rows.length) continue;
    const audible = await reserveStaffAlert(tx, staff.id);
    const [notice] = await tx.insert(notificationsTable).values({
      userId: staff.id, actorId, type: DELIVERY_FORCE_REVIEW_TYPE,
      referenceId: delivery.id, message: body, isRead: false,
    }).returning({ id: notificationsTable.id });
    await tx.execute(sql`UPDATE delivery_force_review_events SET notification_id=${notice.id},audible=${audible} WHERE id=${inserted.rows[0].id}`);
  }
}

export async function dispatchForceReviewEvents() {
  const batch = await db.execute(sql`UPDATE delivery_force_review_events SET lease_until=now()+interval '2 minutes'
    WHERE id IN (SELECT id FROM delivery_force_review_events WHERE sent_at IS NULL
      AND (lease_until IS NULL OR lease_until<now()) ORDER BY id LIMIT 40 FOR UPDATE SKIP LOCKED)
    RETURNING *`);
  await Promise.all(batch.rows.map(async row => {
    const id = Number(row.id), uid = Number(row.recipient), deliveryId = Number(row.delivery_id);
    // Revalidate staff access before push; revoked/suspended staff receive no push.
    const [staff] = await db.select().from(usersTable).where(eq(usersTable.id, uid));
    const target = await db.execute(sql`SELECT id,country,delivery_city FROM deliveries WHERE id=${deliveryId}`);
    const d = target.rows[0];
    if (row.audible === true && staff && d && isForceReviewRecipient(staff, {id:deliveryId,country:String(d.country),deliveryCity:d.delivery_city == null ? null : String(d.delivery_city)})) {
      const url = forceReviewHref(deliveryId);
      await Promise.all([
        sendPushToUser(uid, {title:"Flexa Control",body:String(row.body),url,tag:`force-review-${deliveryId}-${row.event}`}),
        sendExpoPushToUser(uid, {title:"Flexa Control",body:String(row.body),priority:"high",sound:"default",channelId:"flexa-messages",data:{url,notificationId:row.notification_id,intendedUserId:uid}}),
      ]);
    }
    await db.execute(sql`UPDATE delivery_force_review_events SET sent_at=now(),lease_until=NULL WHERE id=${id}`);
  }));
}

export function flushForceReviewEvents() {
  void dispatchForceReviewEvents().catch(err => logger.warn({err}, "Delivery force review push dispatch failed"));
}

export async function withForceReviewInfo<T extends {id: number; status: string}>(rows: T[]) {
  if (!rows.length) return [];
  const records = await db.execute(sql`SELECT r.*, requester.name AS requested_name, claimant.name AS claimed_name
    FROM delivery_force_reviews r
    LEFT JOIN users requester ON requester.id=r.requested_by
    LEFT JOIN users claimant ON claimant.id=r.claimed_by
    WHERE r.delivery_id IN (${sql.join(rows.map(row => sql`${row.id}`), sql`, `)})`);
  const byDelivery = new Map(records.rows.map(r => [Number(r.delivery_id), {
    status: r.status, requestedBy: r.requested_name, requestedAt: r.requested_at,
    reason: r.reason, claimedBy: r.claimed_name, claimedAt: r.claimed_at, completedAt: r.completed_at,
  }]));
  return rows.map(row => {
    const review = byDelivery.get(row.id);
    return {...row, forceReview: review && review.status === "requested" && ["delivered","cancelled"].includes(row.status)
      ? {...review,status:"closed"} : review ?? null};
  });
}
