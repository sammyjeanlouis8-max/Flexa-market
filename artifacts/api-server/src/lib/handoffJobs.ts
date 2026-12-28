import { db } from "@workspace/db";
import { sql } from "drizzle-orm";
import { sendOrderPush } from "./orderNotificationPush";
import { logger } from "./logger";

export async function claimOrderPush(seller: number, order: number) {
  return db.transaction(async (q) => {
    const sent = await q.execute(
      sql`insert into market_order_push_sent(order_id,seller_id) values(${order},${seller}) on conflict do nothing returning order_id`,
    );
    if (!sent.rows.length) return false;
    const r = await q.execute(
      sql`insert into market_order_alerts(seller_id,unopened) values (${seller},1) on conflict(seller_id) do update set unopened=market_order_alerts.unopened+1 where market_order_alerts.unopened<5 returning unopened`,
    );
    return !!r.rows.length;
  });
}
export async function openSellerAlert(seller: number, order: number) {
  await db.transaction(async (q) => {
    const once = await q.execute(
      sql`update market_order_push_sent set opened=true where seller_id=${seller} and order_id=${order} and not opened returning order_id`,
    );
    if (once.rows.length)
      await q.execute(
        sql`update market_order_alerts set unopened=0,last_opened_at=now() where seller_id=${seller}`,
      );
  });
}
export async function dispatchHandoffEvents() {
  // Claim across API replicas. A failed worker leaves a short retry lease.
  await db.execute(sql`with due as (
 update market_handoffs set reminded_at=now() where follow_at<=now() and reminded_at is null and decision is null and claim is null
 and exists(select 1 from transactions t where t.id=order_id and not t.escrow_released and t.payment_status='completed' and t.order_status='delivered')
 returning order_id, buyer_id, seller_id)
 insert into market_handoff_events(order_id,recipient,actor,event,body)
 select order_id,buyer_id,seller_id,'follow','Èske w toujou satisfè ak kòmann #'||order_id||'?' from due on conflict do nothing`);
  const pending =
    await db.execute(sql`update market_handoff_events set lease_until=now()+interval '3 minutes' where id in (
 select id from market_handoff_events where sent_at is null and (lease_until is null or lease_until<now()) order by id limit 40 for update skip locked)
 returning *`);
  await Promise.all(
    pending.rows.map(async (e: Record<string, unknown>) => {
      const id = Number(e.order_id),
        uid = Number(e.recipient);
      await sendOrderPush(uid, {
        title: "Flexa Market · #" + id,
        body: String(e.body),
        url: "/orders/" + id,
        tag: "order-" + id + "-" + e.event,
      });
      await db.transaction(async (q) => {
        await q.execute(sql`insert into notifications(user_id,actor_id,type,reference_id,message)
 values(${uid},${e.actor},'order_shipped',${id},${e.body})`);
        await q.execute(
          sql`update market_handoff_events set sent_at=now() where id=${e.id}`,
        );
      });
    }),
  );
}
export function flushHandoffs() {
  void dispatchHandoffEvents().catch((err) =>
    logger.error({ err }, "Delivery event dispatch failed"),
  );
}
