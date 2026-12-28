/**
 * AI Guardian: risk detection and proposals for human review only.
 * Neither scheduled scans nor model responses change account access.
 */
import Anthropic from "@anthropic-ai/sdk";
import { db } from "@workspace/db";
import {
  usersTable,
  reportsTable,
} from "@workspace/db";
import { eq, and, gte, sql, inArray, count } from "drizzle-orm";
import { logger } from "./logger";
import { createFraudAlert } from "./fraudEngine";
import { isIsolatedQaEmail } from "./isoQa";
import { GUARDIAN_INDEPENDENT_RISK_MINIMUM, hasIndependentRiskEvidence } from "./accountSharingPolicy";

export { isIsolatedQaEmail } from "./isoQa";

// ── Anthropic client ──────────────────────────────────────────────────────────
const baseURL = process.env.AI_INTEGRATIONS_ANTHROPIC_BASE_URL;
const apiKey  = process.env.AI_INTEGRATIONS_ANTHROPIC_API_KEY;
const ai = baseURL && apiKey ? new Anthropic({ baseURL, apiKey }) : null;

// ── Shared helpers ────────────────────────────────────────────────────────────
async function recordReview(
  userId: number,
  reason: string,
  triggeredBy: "high_risk_score" | "ai_monitor",
  aiAnalysis?: string,
) {
  // Serialize scans for each account, keep an unresolved identical signal once,
  // and never overwrite a manual block/suspension or its reason.
  const created = await db.transaction(async (tx) => {
    const [user] = await tx.select().from(usersTable).where(eq(usersTable.id, userId)).for("update");
    if (!user || user.isBanned || user.isRestricted || user.isTrusted || user.isAdmin || user.isSuperAdmin || ["moderator", "support", "admin", "superadmin"].includes(user.role || "") || isIsolatedQaEmail(user.email)) return false;
    const prior = await tx.execute(sql`
      SELECT 1 FROM ai_guardian_decisions
      WHERE user_id = ${userId} AND action = 'flag'
        AND triggered_by = ${triggeredBy} AND reason = ${reason}
        AND (admin_reviewed = false OR created_at >= NOW() - INTERVAL '24 hours')
      LIMIT 1
    `);
    if (prior.rows.length) return false;
    await tx.update(usersTable).set({
      isFlagged: true,
      flagReason: user.flagReason || reason,
    }).where(eq(usersTable.id, userId));
    await tx.execute(sql`
      INSERT INTO ai_guardian_decisions (user_id, action, reason, triggered_by, ai_analysis)
      VALUES (${userId}, 'flag', ${reason}, ${triggeredBy}, ${aiAnalysis ?? null})
    `);
    return true;
  });
  if (created) {
    await createFraudAlert(userId, `guardian_${triggeredBy}`, "high",
      "Account review requested", reason, { triggeredBy });
  }
  return created;
}

// ─────────────────────────────────────────────────────────────────────────────
// JOB 1 — High Risk Review (legacy exported name retained for callers)
// ─────────────────────────────────────────────────────────────────────────────
export async function runHighRiskAutoBlock(): Promise<void> {
  // Shared devices/networks are not proof of abuse. Use actual recorded
  // behavioral, payment or content risk, never count household members.
  const { rows } = await db.execute(sql`
    SELECT frs.user_id, frs.score, frs.behavior_score, frs.payment_score, frs.content_score
    FROM fraud_risk_scores frs
    JOIN users u ON u.id = frs.user_id
    WHERE frs.score >= 60
      AND COALESCE(frs.behavior_score, 0) + COALESCE(frs.payment_score, 0) + COALESCE(frs.content_score, 0)
          >= ${GUARDIAN_INDEPENDENT_RISK_MINIMUM}
      AND u.is_banned = false AND u.is_restricted = false AND u.is_trusted = false
      AND u.is_admin = false AND u.is_super_admin = false
    ORDER BY frs.score DESC, frs.user_id LIMIT 500
  `);
  const risks = new Map(rows.map(row => [Number(row.user_id), {
    score: Number(row.score ?? 0),
    behaviorScore: Number(row.behavior_score ?? 0),
    paymentScore: Number(row.payment_score ?? 0),
    contentScore: Number(row.content_score ?? 0),
  }]));
  const candidateIds = [...risks.keys()].filter(id => hasIndependentRiskEvidence(risks.get(id)!));
  if (candidateIds.length === 0) return;

  const candidates = await db
    .select({
      id:           usersTable.id,
      name:         usersTable.name,
      email:        usersTable.email,
      isFlagged:    usersTable.isFlagged,
      isBanned:     usersTable.isBanned,
      isTrusted:    usersTable.isTrusted,
      isAdmin:      usersTable.isAdmin,
      isSuperAdmin: usersTable.isSuperAdmin,
    })
    .from(usersTable)
    .where(
      and(
        eq(usersTable.isBanned,     false),
        eq(usersTable.isTrusted,    false),
        eq(usersTable.isRestricted, false),
        eq(usersTable.isAdmin,      false),
        eq(usersTable.isSuperAdmin, false),
        inArray(usersTable.id, candidateIds),
      )
    )
    .limit(500);

  let flagged = 0;

  for (const user of candidates) {
    // Skip admins just in case
    if (user.isAdmin || user.isSuperAdmin) continue;

    // Skip isolated QA harness accounts (shared Cloud Agent IP is expected).
    if (isIsolatedQaEmail(user.email)) continue;

    const risk = risks.get(user.id);
    if (risk && hasIndependentRiskEvidence(risk)) {
      const reasons: string[] = [];
      if (risk.behaviorScore > 0) reasons.push(`siyal konpòtman ${risk.behaviorScore}/20`);
      if (risk.paymentScore > 0) reasons.push(`siyal peman ${risk.paymentScore}/20`);
      if (risk.contentScore > 0) reasons.push(`siyal kontni ${risk.contentScore}/20`);

      if (await recordReview(
        user.id,
        `Risk leve (skor ${risk.score}/100) — ${reasons.join("; ")}; human review required`,
        "high_risk_score",
      )) {
        flagged++;
        logger.info({ userId: user.id, score: risk.score }, "ai-guardian: account flagged for admin review");
      }
    }
  }

  if (flagged > 0) {
    logger.info({ flagged }, "ai-guardian: high-risk review complete");
  }
}

// ─────────────────────────────────────────────────────────────────────────────
// JOB 2 — AI Activity Monitor
// ─────────────────────────────────────────────────────────────────────────────
export async function runAiActivityMonitor(): Promise<void> {
  if (!ai) {
    logger.warn("ai-guardian: Anthropic not configured — skipping AI monitor");
    return;
  }

  const since = new Date(Date.now() - 24 * 60 * 60 * 1000); // last 24 h

  // ── Collect suspects ───────────────────────────────────────────────────────

  // 1. Users reported 2+ times in last 24 h (by target_type='user')
  const reportedUsers = await db
    .select({ targetId: reportsTable.targetId, c: count() })
    .from(reportsTable)
    .where(
      and(
        eq(reportsTable.targetType, "user"),
        gte(reportsTable.createdAt, since),
      )
    )
    .groupBy(reportsTable.targetId)
    .having(sql`count(*) >= 2`);

  // 2. Users with 10+ logins in 1 h (brute-force / account sharing)
  const rapidLoginRows = await db.execute(sql.raw(`
    SELECT user_id, COUNT(*) AS login_count
    FROM login_logs
    WHERE created_at >= NOW() - INTERVAL '1 hour'
    GROUP BY user_id
    HAVING COUNT(*) >= 10
  `));
  const rapidLoginUsers = (rapidLoginRows.rows as any[]).map(r => ({
    userId: Number(r.user_id), loginCount: Number(r.login_count),
  }));

  // 3. Users with flagged listings in last 24h
  const flaggedListingRows = await db.execute(sql.raw(`
    SELECT DISTINCT seller_id AS user_id
    FROM listings
    WHERE (moderation_status = 'rejected' OR moderation_risk_level = 'high')
      AND created_at >= NOW() - INTERVAL '24 hours'
  `));
  const flaggedListingUsers = (flaggedListingRows.rows as any[]).map(r => Number(r.user_id));

  // 4. Users who sent $500+ in transfers in last 24h (velocity check)
  const highTransferRows = await db.execute(sql.raw(`
    SELECT from_user_id, SUM(amount_usd) AS total
    FROM wallet_transfers
    WHERE created_at >= NOW() - INTERVAL '24 hours'
    GROUP BY from_user_id
    HAVING SUM(amount_usd) >= 500
  `));
  const highTransferUsers = (highTransferRows.rows as any[]).map(r => ({
    userId: Number(r.from_user_id), totalUsd: Number(r.total),
  }));

  // ── Build suspect set ──────────────────────────────────────────────────────
  type Suspect = {
    userId: number;
    signals: string[];
  };
  const suspectMap = new Map<number, Suspect>();

  const addSignal = (uid: number, signal: string) => {
    if (!suspectMap.has(uid)) suspectMap.set(uid, { userId: uid, signals: [] });
    suspectMap.get(uid)!.signals.push(signal);
  };

  for (const r of reportedUsers) addSignal(r.targetId, `${r.c} signalman an 24h`);
  for (const r of rapidLoginUsers) addSignal(r.userId, `${r.loginCount} login nan 1 èdtan (potansyèl partaj kont)`);
  for (const uid of flaggedListingUsers) addSignal(uid, "lis flagged pa moderasyon");
  for (const r of highTransferUsers) addSignal(r.userId, `$${r.totalUsd.toFixed(2)} transfere nan 24h`);

  if (suspectMap.size === 0) return;

  // ── Fetch user details for suspects ───────────────────────────────────────
  const suspectIds = [...suspectMap.keys()];
  const suspectUsers = await db
    .select({
      id:          usersTable.id,
      name:        usersTable.name,
      email:       usersTable.email,
      isBanned:    usersTable.isBanned,
      isRestricted:usersTable.isRestricted,
      isTrusted:   usersTable.isTrusted,
      isAdmin:     usersTable.isAdmin,
      isSuperAdmin: usersTable.isSuperAdmin,
      isFlagged:   usersTable.isFlagged,
      createdAt:   usersTable.createdAt,
    })
    .from(usersTable)
    .where(inArray(usersTable.id, suspectIds));

  // Filter out already-banned / admins / trusted / isolated QA harness accounts
  const actionable = suspectUsers.filter(
    u =>
      !u.isBanned &&
      !u.isTrusted &&
      !u.isAdmin &&
      !u.isSuperAdmin &&
      !u.isRestricted &&
      !isIsolatedQaEmail(u.email),
  );
  if (actionable.length === 0) return;

  // ── Build prompt ───────────────────────────────────────────────────────────
  const suspectList = actionable.map(u => {
    const s = suspectMap.get(u.id);
    const daysSinceReg = Math.floor((Date.now() - new Date(u.createdAt).getTime()) / 86400000);
    return `- ID ${u.id} | ${u.name} | registered ${daysSinceReg}d ago | flagged=${u.isFlagged} | signals: ${s?.signals.join(", ")}`;
  }).join("\n");

  let rawResponse = "";
  try {
    const msg = await ai.messages.create({
      model:      "claude-haiku-4-5",
      max_tokens: 1024,
      messages: [{
        role: "user",
        content: `You are FlexaMarket's AI Security Guardian. Analyze these suspicious users and decide on an action.

SUSPECTS (last 24h signals):
${suspectList}

For each suspect, respond with ONLY a JSON array (no markdown):
[
  {
    "userId": <number>,
    "action": "flag" | "warn" | "clear",
    "confidence": "high" | "medium" | "low",
    "reason": "<short English reason, max 20 words>"
  }
]

Rules:
- "flag": suspicious but not certain — marks account for admin review  
- "warn": mild concern — no action, just log
- "clear": signals are not actually suspicious — no action
- All suspicious activity is a proposal for human review, never account enforcement
- Describe evidence from the supplied signals; do not invent facts`,
      }],
    });

    rawResponse = msg.content[0].type === "text" ? msg.content[0].text.trim() : "";
    const match = rawResponse.match(/\[[\s\S]*\]/);
    const decisions: Array<{ userId: number; action: string; confidence: string; reason: string }> =
      JSON.parse(match?.[0] ?? "[]");

    for (const d of Array.isArray(decisions) ? decisions : []) {
      if (!d || !Number.isSafeInteger(d.userId) || !["flag", "restrict", "warn", "clear"].includes(d.action)) continue;
      const user = actionable.find(u => u.id === d.userId);
      const evidence = suspectMap.get(d.userId)?.signals;
      if (!user || !evidence?.length) continue;
      const reason = typeof d.reason === "string" ? d.reason.trim().slice(0, 350) : "";
      const confidence = ["high", "medium", "low"].includes(d.confidence) ? d.confidence : "unknown";
      // Even a legacy or unexpected model "restrict" verdict is review-only.
      if (d.action === "flag" || d.action === "restrict") {
        await recordReview(d.userId, `Signals: ${evidence.join("; ")}`.slice(0, 500), "ai_monitor", `AI confidence: ${confidence}. ${reason}`);
        logger.info({ userId: d.userId, confidence }, "ai-guardian: AI requested account review");
      } else {
        await db.execute(sql`
          INSERT INTO ai_guardian_decisions (user_id, action, reason, triggered_by, ai_analysis)
          VALUES (${d.userId}, ${d.action}, ${reason || evidence.join("; ").slice(0, 500)}, 'ai_monitor', ${`confidence: ${confidence}`})
        `);
      }
    }

    logger.info({ suspects: suspectIds.length, decisions: decisions.length }, "ai-guardian: AI monitor complete");
  } catch (err) {
    logger.error({ err, rawResponse }, "ai-guardian: AI monitor error");
  }
}
