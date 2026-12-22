/**
 * AI moderation workflow — integration tests against a real Postgres (DATABASE_URL).
 *
 * IMPORTANT: the AI provider is MOCKED here through `setListingAiVerdictOverride`
 * (deterministic verdicts). These tests prove the DECISION LOGIC, retry, race-guards and
 * notification dedup. They do NOT prove model quality: that needs a real-AI evaluation run.
 */
import { afterAll, afterEach, beforeAll, describe, expect, it } from "vitest";
import { and, eq, inArray } from "drizzle-orm";
import {
  db,
  usersTable,
  categoriesTable,
  listingsTable,
  notificationsTable,
  messagesTable,
  conversationsTable,
  listingModerationEventsTable,
  adminReviewQueueNoticeTable,
} from "@workspace/db";
import { sweepListingAiAutoReviews as sweepOnce } from "../lib/listingAiAutoReviewSweep";
import { setListingAiVerdictOverride } from "../lib/listingAiVerdict";
import { setListingAiReviewClock, resetListingAiReviewClock } from "../lib/listingAiAutoReview";
import {
  syncAdminReviewQueueNotice,
  ADMIN_REVIEW_QUEUE_NOTIFICATION_TYPE,
  ADMIN_REVIEW_QUEUE_SCOPE,
} from "../lib/adminReviewQueueNotice";
import { AI_REVIEW_MAX_ATTEMPTS } from "../lib/aiModerationVerdict";

const run = `${Date.now()}${Math.floor(Math.random() * 1000)}`;
const created = { users: [] as number[], listings: [] as number[], category: 0 };
let categoryId = 0;
let now = new Date();

type Verdict = {
  decision: "approve" | "reject" | "manual_review";
  category: string;
  evidence?: string[];
  flaggedImages?: number[];
  explanation?: string;
  recommendedAction?: "publish" | "reject" | "manual_review";
};
const ok = (v: Verdict) => async () => ({ ok: true as const, provider: "mock", verdict: { evidence: [], flaggedImages: [], explanation: "", ...v } as any });
const technical = (kind = "timeout") => async () => ({ ok: false as const, kind: kind as any, message: "mock outage" });

async function makeUser(label: string, extra: Record<string, unknown> = {}) {
  const [u] = await db
    .insert(usersTable)
    .values({
      name: `mod-${label}`,
      email: `mod-${label}-${run}@example.test`,
      passwordHash: "x",
      country: "Haiti",
      ...extra,
    } as any)
    .returning({ id: usersTable.id });
  created.users.push(u.id);
  return u.id;
}

async function makeListing(sellerId: number, over: Record<string, unknown> = {}) {
  const [l] = await db
    .insert(listingsTable)
    .values({
      title: "Blue cotton shirt",
      description: "Soft everyday shirt, size M",
      price: 10,
      categoryId,
      location: "Port-au-Prince",
      country: "Haiti",
      sellerId,
      images: ["/objects/a.jpg"],
      moderationStatus: "pending",
      status: "available",
      lifecycleStatus: "pending_review",
      eligibilityClass: "requires_review",
      autoApproveAt: new Date(now.getTime() - 1000),
      ...over,
    } as any)
    .returning();
  created.listings.push(l.id);
  return l.id;
}

/**
 * The sweep takes at most 25 rows per pass. Other suites may leave due rows in a shared test DB,
 * so drain until nothing is due (rows re-scheduled by retry/manual review leave the due set).
 */
async function sweepListingAiAutoReviews() {
  const total = { scanned: 0, approved: 0, rejected: 0, manualReview: 0, retried: 0, skippedQuota: 0, races: 0 };
  for (let i = 0; i < 40; i++) {
    const out = await sweepOnce();
    for (const k of Object.keys(total) as (keyof typeof total)[]) total[k] += out[k];
    if (out.scanned === 0) break;
  }
  return total;
}

const get = async (id: number) => (await db.select().from(listingsTable).where(eq(listingsTable.id, id)))[0];

beforeAll(async () => {
  const [c] = await db
    .insert(categoriesTable)
    .values({ name: `modcat-${run}`, slug: `modcat-${run}`, icon: "x" } as any)
    .returning({ id: categoriesTable.id });
  categoryId = c.id;
  created.category = c.id;
});

afterEach(() => {
  setListingAiVerdictOverride(null);
  resetListingAiReviewClock();
  now = new Date(); // tests that fast-forward the clock must not leak into the next test
});

afterAll(async () => {
  resetListingAiReviewClock();
  setListingAiVerdictOverride(null);
  if (created.listings.length) {
    await db.delete(listingModerationEventsTable).where(inArray(listingModerationEventsTable.listingId, created.listings));
    await db.delete(notificationsTable).where(inArray(notificationsTable.listingId, created.listings));
    await db.delete(listingsTable).where(inArray(listingsTable.id, created.listings));
  }
  if (created.users.length) {
    await db.delete(notificationsTable).where(inArray(notificationsTable.userId, created.users));
    const convs = await db.select({ id: conversationsTable.id }).from(conversationsTable).where(inArray(conversationsTable.buyerId, created.users));
    if (convs.length) await db.delete(messagesTable).where(inArray(messagesTable.conversationId, convs.map((c) => c.id)));
    if (convs.length) await db.delete(conversationsTable).where(inArray(conversationsTable.id, convs.map((c) => c.id)));
    await db.delete(usersTable).where(inArray(usersTable.id, created.users));
  }
  if (created.category) await db.delete(categoriesTable).where(eq(categoriesTable.id, created.category));
  await db.delete(adminReviewQueueNoticeTable).where(eq(adminReviewQueueNoticeTable.scope, ADMIN_REVIEW_QUEUE_SCOPE));
});

describe("AI moderation workflow (MOCKED AI — logic only)", () => {
  it("approves ONLY on an explicit AI PASS", async () => {
    const seller = await makeUser("pass");
    const id = await makeListing(seller);
    setListingAiVerdictOverride(ok({ decision: "approve", category: "none" }));
    await sweepListingAiAutoReviews();
    const row = await get(id);
    expect(row.moderationStatus).toBe("approved");
    expect(row.aiReviewState).toBeNull();
  });

  it("uncertain AI (manual_review) stops for a human — not approved, not rejected, no clock", async () => {
    const seller = await makeUser("unsure", { preferredLanguage: "ht" });
    const id = await makeListing(seller, { title: "Lipstick nude shade" });
    setListingAiVerdictOverride(ok({ decision: "manual_review", category: "unclear", explanation: "Cannot tell" }));
    await sweepListingAiAutoReviews();
    const row = await get(id);
    expect(row.moderationStatus).toBe("pending");
    expect(row.aiReviewState).toBe("manual_review");
    expect(row.autoApproveAt).toBeNull();

    // Seller message: localized (ht), no rejection, no penalty wording.
    const notes = await db.select().from(notificationsTable).where(and(eq(notificationsTable.userId, seller), eq(notificationsTable.listingId, id)));
    expect(notes).toHaveLength(1);
    expect(notes[0].type).toBe("moderation_manual_review");
    expect(notes[0].message).toContain("Pwodui ou a");
    expect(notes[0].message).toContain("Ou pa bezwen soumèt li ankò.");
  });

  it("time elapsing NEVER approves a listing waiting for a human", async () => {
    const seller = await makeUser("elapsed");
    const id = await makeListing(seller);
    setListingAiVerdictOverride(ok({ decision: "manual_review", category: "unclear" }));
    await sweepListingAiAutoReviews();
    // A day later, with an AI that would now say "approve": the item is not re-swept.
    now = new Date(now.getTime() + 24 * 3600 * 1000);
    setListingAiReviewClock(() => now);
    setListingAiVerdictOverride(ok({ decision: "approve", category: "none" }));
    const out = await sweepListingAiAutoReviews();
    const row = await get(id);
    expect(row.moderationStatus).toBe("pending");
    expect(row.aiReviewState).toBe("manual_review");
    expect(out.approved).toBe(0);
  });

  it("clear visual evidence on a flagged image rejects", async () => {
    const seller = await makeUser("reject");
    const id = await makeListing(seller);
    setListingAiVerdictOverride(
      ok({
        decision: "reject",
        category: "real_firearm",
        evidence: ["A real handgun is visible on a table in image 1"],
        flaggedImages: [1],
        recommendedAction: "reject",
      }),
    );
    await sweepListingAiAutoReviews();
    const row = await get(id);
    expect(row.moderationStatus).toBe("rejected");
    const events = await db.select().from(listingModerationEventsTable).where(eq(listingModerationEventsTable.listingId, id));
    expect(events.map((e) => e.event)).toContain("ai_rejected");
  });

  it("a reject WITHOUT written evidence or a flagged image is downgraded to manual review", async () => {
    const seller = await makeUser("noevidence");
    const id = await makeListing(seller);
    setListingAiVerdictOverride(ok({ decision: "reject", category: "real_firearm", evidence: [], flaggedImages: [] }));
    await sweepListingAiAutoReviews();
    const row = await get(id);
    expect(row.moderationStatus).toBe("pending");
    expect(row.aiReviewState).toBe("manual_review");
  });

  it("a toy/kitchen-knife style (non clear-evidence) category can never reject", async () => {
    const seller = await makeUser("toy");
    const id = await makeListing(seller);
    setListingAiVerdictOverride(
      ok({ decision: "reject", category: "toy_weapon", evidence: ["Looks like a gun in image 1"], flaggedImages: [1] }),
    );
    await sweepListingAiAutoReviews();
    expect((await get(id)).moderationStatus).toBe("pending");
  });

  it("benign look-alike wording (Ford Escort part) is not flagged: AI PASS approves", async () => {
    const seller = await makeUser("escort");
    const id = await makeListing(seller, { title: "Ford Escort side mirror", description: "Left mirror for Ford Escort 1998" });
    setListingAiVerdictOverride(ok({ decision: "approve", category: "automotive_part" }));
    await sweepListingAiAutoReviews();
    const r = await get(id);
    expect([r.moderationStatus, r.aiReviewState, r.moderationReason]).toEqual(["approved", null, expect.anything()]);
  });

  it("keyword-only concern is manual review even if the AI says approve", async () => {
    const seller = await makeUser("keyword");
    const id = await makeListing(seller, { title: "Cocaine for sale", description: "High quality cocaine available now" });
    setListingAiVerdictOverride(ok({ decision: "approve", category: "none" }));
    await sweepListingAiAutoReviews();
    const row = await get(id);
    expect(row.moderationStatus).toBe("pending");
    expect(row.moderationStatus).not.toBe("rejected");
    expect(row.aiReviewState).toBe("manual_review");
  });

  it("technical error: bounded exponential retry, then manual review — never approve, never reject", async () => {
    const seller = await makeUser("tech");
    const id = await makeListing(seller);
    setListingAiVerdictOverride(technical());
    const delays: number[] = [];
    for (let attempt = 1; attempt < AI_REVIEW_MAX_ATTEMPTS; attempt++) {
      await sweepListingAiAutoReviews();
      const row = await get(id);
      expect(row.moderationStatus).toBe("pending");
      expect(row.aiReviewState).toBe("technical_retry");
      expect(row.aiReviewAttempts).toBe(attempt);
      expect(row.autoApproveAt!.getTime()).toBeGreaterThan(now.getTime());
      delays.push(row.autoApproveAt!.getTime() - now.getTime());
      now = new Date(row.autoApproveAt!.getTime() + 1000); // jump to when the retry is due
      setListingAiReviewClock(() => now);
    }
    // exponential, strictly growing
    expect(delays[1]).toBeGreaterThan(delays[0]);
    expect(delays[2]).toBeGreaterThan(delays[1]);

    await sweepListingAiAutoReviews(); // final attempt exhausts the budget
    const row = await get(id);
    expect(row.moderationStatus).toBe("pending");
    expect(row.aiReviewState).toBe("manual_review");
    expect(row.autoApproveAt).toBeNull();
    const events = (await db.select().from(listingModerationEventsTable).where(eq(listingModerationEventsTable.listingId, id))).map((e) => e.event);
    expect(events).toContain("ai_technical_retry");
    expect(events).toContain("ai_technical_manual_review");
  });

  it("stale AI result cannot overwrite newer seller content (content-hash guard)", async () => {
    const seller = await makeUser("stale");
    const id = await makeListing(seller);
    setListingAiVerdictOverride(async () => {
      // The seller edits the listing while the AI call is in flight.
      await db.update(listingsTable).set({ title: "Edited title during AI" }).where(eq(listingsTable.id, id));
      return (await ok({ decision: "approve", category: "none" })()) as any;
    });
    // ONE pass: the result for the OLD content is discarded. (A later pass would legitimately
    // review the new content.)
    const out = await sweepOnce();
    const row = await get(id);
    expect(row.moderationStatus).toBe("pending");
    expect(row.title).toBe("Edited title during AI");
    expect(out.approved).toBe(0);
    expect(out.races).toBeGreaterThanOrEqual(1);
  });

  it("an admin decision made during the AI call is never overwritten by the AI", async () => {
    const seller = await makeUser("adminwins");
    const id = await makeListing(seller);
    setListingAiVerdictOverride(async () => {
      await db.update(listingsTable).set({ moderationStatus: "rejected", moderationSource: "admin", status: "removed" }).where(eq(listingsTable.id, id));
      return (await ok({ decision: "approve", category: "none" })()) as any;
    });
    await sweepListingAiAutoReviews();
    const row = await get(id);
    expect(row.moderationStatus).toBe("rejected");
    expect(row.moderationSource).toBe("admin");
  });
});

describe("grouped admin queue notification (anti-spam)", () => {
  async function adminNoticeCount(adminId: number) {
    const rows = await db
      .select()
      .from(notificationsTable)
      .where(and(eq(notificationsTable.userId, adminId), eq(notificationsTable.type, ADMIN_REVIEW_QUEUE_NOTIFICATION_TYPE)));
    return rows.length;
  }

  it("sends ONE notification per active queue, stays silent while it grows, and re-arms when emptied", async () => {
    const admin = await makeUser("queue-admin", { role: "admin", isAdmin: true });
    const seller = await makeUser("queue-seller");
    await db.delete(adminReviewQueueNoticeTable).where(eq(adminReviewQueueNoticeTable.scope, ADMIN_REVIEW_QUEUE_SCOPE));
    // Make sure no stale manual-review rows from other tests keep the queue non-empty.
    await db
      .update(listingsTable)
      .set({ aiReviewState: null })
      .where(and(eq(listingsTable.aiReviewState, "manual_review"), inArray(listingsTable.id, created.listings)));

    const a = await makeListing(seller, { aiReviewState: "manual_review", autoApproveAt: null });
    const first = await syncAdminReviewQueueNotice();
    expect(first.notified).toBe(true);
    expect(await adminNoticeCount(admin)).toBe(1);

    // More products join the queue → no additional notification.
    const b = await makeListing(seller, { aiReviewState: "manual_review", autoApproveAt: null });
    const c = await makeListing(seller, { aiReviewState: "manual_review", autoApproveAt: null });
    const again = await syncAdminReviewQueueNotice();
    expect(again.notified).toBe(false);
    expect(await adminNoticeCount(admin)).toBe(1);

    // Many concurrent instances racing → still no extra notification.
    const raced = await Promise.all(Array.from({ length: 8 }, () => syncAdminReviewQueueNotice()));
    expect(raced.filter((r) => r.notified)).toHaveLength(0);
    expect(await adminNoticeCount(admin)).toBe(1);

    // Queue empties → state resets.
    await db.update(listingsTable).set({ aiReviewState: null }).where(inArray(listingsTable.id, [a, b, c]));
    const emptied = await syncAdminReviewQueueNotice();
    expect(emptied.pending).toBe(0);
    const [state] = await db.select().from(adminReviewQueueNoticeTable).where(eq(adminReviewQueueNoticeTable.scope, ADMIN_REVIEW_QUEUE_SCOPE));
    expect(state.active).toBe(false);

    // A new arrival after reset notifies again (exactly once more).
    await db.update(listingsTable).set({ aiReviewState: "manual_review" }).where(eq(listingsTable.id, a));
    const rearmed = await syncAdminReviewQueueNotice();
    expect(rearmed.notified).toBe(true);
    expect(await adminNoticeCount(admin)).toBe(2);
  });

  it("concurrent first-time syncs from several instances notify exactly once", async () => {
    const admin = await makeUser("race-admin", { role: "admin", isAdmin: true });
    const seller = await makeUser("race-seller");
    await db.update(listingsTable).set({ aiReviewState: null }).where(inArray(listingsTable.id, created.listings));
    await syncAdminReviewQueueNotice(); // reset to inactive (queue empty)
    await makeListing(seller, { aiReviewState: "manual_review", autoApproveAt: null });
    const results = await Promise.all(Array.from({ length: 10 }, () => syncAdminReviewQueueNotice()));
    expect(results.filter((r) => r.notified)).toHaveLength(1);
    expect(await adminNoticeCount(admin)).toBe(1);
  });
});
