import { createHmac, randomUUID } from "node:crypto";
import { db, notificationsTable } from "@workspace/db";
import { sql } from "drizzle-orm";

import { Router } from "express";
import rateLimit from "express-rate-limit";
import multer from "multer";
import { normalizeEvidence } from "../lib/identityImage";
import {
  automaticApproval,
  providerPolicy,
  validatedAutomation,
  validSignature,
} from "../lib/identityProvider";
import { countryPolicy } from "../lib/identityRetention";
import {
  identityLimit as limit,
  reviewer,
  stepUp,
} from "../lib/identityReviewAccess";
import { delegationEnabled } from "../lib/personalDelivery";
import { userHasVerifiedIdentity } from "../lib/userIdentityEligibility";
import {
  getSignedStreamUrl,
  privateIdentityStorage,
  removeIdentityImage,
  storeIdentityImage,
} from "../lib/wasabi";
import { requireAdmin, requireAuth } from "../middlewares/auth";

const router = Router();
const upload = multer({
  storage: multer.memoryStorage(),
  limits: { files: 3, fields: 5, fileSize: 8 * 1024 * 1024, fieldSize: 128 },
});
const statuses: Record<string, string> = {
  not_submitted: "NOT_VERIFIED",
  in_progress: "IN_PROGRESS",
  pending: "PENDING_REVIEW",
  approved: "VERIFIED",
  rejected: "REJECTED",
  expired: "EXPIRED",
  revoked: "REVOKED",
  additional_information_required: "ADDITIONAL_INFORMATION_REQUIRED",
};
const effective = sql`CASE WHEN kyc_status='approved' AND (kyc_expires_at<=now() OR (kyc_country IS NOT NULL AND kyc_country IS DISTINCT FROM country)) THEN 'expired' ELSE kyc_status END`;
const audit = (
  subject: number,
  actor: number | null,
  event: string,
  reason: string | null = null,
) =>
  sql`INSERT INTO identity_history(subject,actor,event,reason) VALUES(${subject},${actor},${event},${reason})`;
const manual = (country: string) =>
  !!country &&
  process.env.IDV_MANUAL_COUNTRIES?.split("|").includes(country) &&
  !!countryPolicy(country) &&
  (process.env.IDV_EVIDENCE_SECRET?.length ?? 0) >= 32 &&
  privateIdentityStorage();
// A stored URL alone cannot authorize access. Bind each side to the current
// submission, account and retention window before signing or approving it.
const retainedSet = sql`kyc_document_url<>kyc_selfie_url AND
 (kyc_document_type='passport' AND kyc_back_key IS NULL OR
  kyc_document_type IN ('national_id','driving_license') AND kyc_back_key NOT IN (kyc_document_url,kyc_selfie_url))
 AND (SELECT count(*) FROM identity_evidence e WHERE e.subject=users.id
 AND e.delete_after>now() AND e.object_key IN (kyc_document_url,kyc_selfie_url,kyc_back_key))
 = CASE WHEN kyc_document_type='passport' THEN 2 ELSE 3 END`;
const canStart = [
  "not_submitted",
  "rejected",
  "expired",
  "additional_information_required",
];
router.use(["/kyc", "/admin/kyc"], (_req, res, next) => {
  res.set("Cache-Control", "private, no-store");
  next();
});

router.get("/kyc/status", requireAuth, async (req, res) => {
  const id = Number(req.userId);
  const {
    rows: [u],
  } = await db.execute(
    sql`SELECT ${effective} AS status,country,kyc_draft_type AS "draftType",kyc_delete_after IS NOT NULL AS "hasEvidence",kyc_document_type AS "documentType",kyc_rejection_reason AS "rejectionReason",kyc_submitted_at AS "submittedAt",kyc_reviewed_at AS "reviewedAt",personal_delivery_suspended AS suspended,representative_for AS "representativeFor" FROM users WHERE id=${id}`,
  );
  if (!u) {
    res.sendStatus(404);
    return;
  }
  const prior = await userHasVerifiedIdentity(id);
  const history = await db.execute(
    sql`SELECT id,event,occurred_at FROM identity_history WHERE subject=${id} AND event NOT IN ('kyc_document_access','module_document_access') AND event NOT LIKE 'driver_%' ORDER BY id DESC LIMIT 25`,
  );
  res.json({
    ...u,
    history: history.rows,
    identityStatus: prior.ok ? "VERIFIED" : statuses[String(u.status)],
    identityEligible: prior.ok,
    identitySource: prior.source,
    canReuseAcrossModules: prior.ok,
    policy: countryPolicy(String(u.country)),
    delegation: delegationEnabled(),
    hosted:
      !!countryPolicy(String(u.country)) && !!providerPolicy(String(u.country)),
    manual: !!manual(String(u.country)),
  });
});

router.put("/kyc/draft", requireAuth, limit, async (req, res) => {
  const type = req.body?.docType;
  if (
    !["national_id", "passport", "driving_license"].includes(type) ||
    !manual(req.user?.country ?? "")
  ) {
    res.sendStatus(400);
    return;
  }
  await db.execute(
    sql`UPDATE users SET kyc_draft_type=${type} WHERE id=${req.userId} AND kyc_status NOT IN ('pending','in_progress','revoked')`,
  );
  res.sendStatus(204);
});
router.put("/kyc/representative", requireAuth, limit, async (req, res) => {
  const id = Number(req.userId),
    merchant = req.body?.merchantId;
  if (
    merchant !== null &&
    (!delegationEnabled() ||
      !Number.isSafeInteger(merchant) ||
      merchant <= 0 ||
      merchant === id ||
      !(await userHasVerifiedIdentity(id)).ok)
  ) {
    res.sendStatus(403);
    return;
  }
  const changed = await db.transaction(async (tx) => {
    await tx.execute(
      sql`SELECT id FROM users WHERE id IN (${id},${merchant}) ORDER BY id FOR UPDATE`,
    );
    if (merchant !== null && !(await userHasVerifiedIdentity(id, tx)).ok)
      return false;
    const result = await tx.execute(
      sql`UPDATE users SET representative_for=${merchant} WHERE id=${id} AND (${merchant === null} OR (NOT personal_delivery_suspended AND EXISTS(SELECT 1 FROM users m WHERE m.id=${merchant} AND NOT m.is_banned AND m.country=users.country))) RETURNING id`,
    );
    if (result.rows.length)
      await tx.execute(
        audit(
          id,
          id,
          merchant === null
            ? "representation_removed"
            : "representation_granted",
        ),
      );
    return result.rows.length === 1;
  });
  res.sendStatus(changed ? 204 : 400);
});

router.post("/kyc/session", requireAuth, limit, async (req, res) => {
  const id = Number(req.userId),
    country = req.user?.country || "";
  const policy = providerPolicy(country);
  const rules = countryPolicy(country);
  if (
    !rules ||
    req.body?.version !== rules.version ||
    !policy ||
    req.body?.consent !== true ||
    req.body.country !== country
  ) {
    res.sendStatus(403);
    return;
  }
  if ((await userHasVerifiedIdentity(id)).ok) {
    res.sendStatus(409);
    return;
  }
  const session = await db.transaction(async (tx) => {
    const {
      rows: [u],
    } = await tx.execute(
      sql`SELECT ${effective} AS state,kyc_session,kyc_policy_version,kyc_country,kyc_delete_after>now() AS active FROM users WHERE id=${id} AND country=${country} FOR UPDATE`,
    );
    if (!u) return null;
    if ((await userHasVerifiedIdentity(id, tx)).ok) return null;
    if (u.state === "in_progress")
      return u.kyc_country === country &&
        u.active &&
        u.kyc_policy_version === rules.version
        ? u.kyc_session
        : null;
    if (!canStart.includes(String(u.state))) return null;
    const key = randomUUID();
    await tx.execute(
      sql`UPDATE users SET kyc_status='in_progress',kyc_country=${country},kyc_policy_version=${rules.version},kyc_delete_after=now()+make_interval(days=>${rules.retentionDays}),kyc_session=${key},kyc_consent_at=now(),kyc_rejection_reason=NULL,kyc_provider_result=NULL,kyc_submitted_at=NULL,kyc_reviewed_at=NULL,kyc_decision_mode=NULL WHERE id=${id}`,
    );
    await tx.execute(audit(id, id, "in_progress"));
    return key;
  });
  if (!session) {
    res.sendStatus(409);
    return;
  }
  try {
    const response = await fetch(
      new URL(
        "sessions",
        policy.endpoint.endsWith("/") ? policy.endpoint : policy.endpoint + "/",
      ),
      {
        method: "POST",
        headers: {
          Authorization: "Bearer " + policy.token,
          "Content-Type": "application/json",
          "Idempotency-Key": String(session),
        },
        redirect: "error",
        signal: AbortSignal.timeout(10000),
        body: JSON.stringify({
          session,
          country,
          requireLiveSelfie: true,
          requireDocumentIntegrity: true,
        }),
      },
    );
    if (!response.ok) throw Error();
    const data = (await response.json()) as { url: string };
    const url = new URL(data.url);
    if (url.origin !== policy.origin || url.username || url.password)
      throw Error();
    res.json({ url: url.href });
  } catch {
    res
      .status(503)
      .json({ error: "Verification unavailable. Retry to resume." });
  }
});

router.post(
  "/kyc/provider-event",
  rateLimit({ windowMs: 60000, limit: 180 }),
  async (req, res) => {
    const body = req.body;
    const policy =
      req.is("application/json") &&
      typeof body?.country === "string" &&
      providerPolicy(body.country);
    if (
      !policy ||
      !validSignature(
        (req as typeof req & { rawBody?: Buffer }).rawBody,
        req.get("x-idv-time") || "",
        req.get("x-idv-signature") || "",
        policy.secret,
      ) ||
      typeof body.session !== "string" ||
      !body.session ||
      body.final !== true
    ) {
      res.sendStatus(403);
      return;
    }
    const approved =
      validatedAutomation(policy.origin) &&
      body.governmentIssued === true &&
      body.duplicateIdentity === false &&
      body.manualReviewRequired === false &&
      automaticApproval(
        body,
        Number(process.env.IDV_MIN_CONFIDENCE),
        body.country,
      );
    await db.transaction(async (tx) => {
      const {
        rows: [u],
      } =
        await tx.execute(sql`UPDATE users SET kyc_status=${approved ? "approved" : "pending"},kyc_submitted_at=now(),kyc_reviewed_at=${approved ? new Date() : null},kyc_reviewed_by=NULL,kyc_expires_at=${approved ? body.expiresAt : null},kyc_decision_mode=${approved ? "automatic" : null},kyc_provider_result=${approved ? "passed" : "review_required"},is_verified=${approved}
 WHERE kyc_session=${body.session} AND country=${body.country} AND kyc_country=country AND kyc_delete_after>now() AND kyc_policy_version=${countryPolicy(body.country)?.version ?? null} AND kyc_status='in_progress' AND NOT is_banned RETURNING id`);
      if (!u) return;
      await tx.execute(
        audit(Number(u.id), null, approved ? "automatic_approval" : "pending"),
      );
      await tx.insert(notificationsTable).values({
        userId: Number(u.id),
        actorId: Number(u.id),
        type: "kyc_update",
        message: approved ? "Identity verified" : "Identity under review",
      });
    });
    res.sendStatus(204);
  },
);

router.post(
  "/kyc/submit",
  requireAuth,
  limit,
  (req, res, next) => {
    if (!manual(req.user?.country ?? "")) {
      res.sendStatus(403);
      return;
    }
    next();
  },
  upload.fields(
    ["document", "back", "selfie"].map((name) => ({ name, maxCount: 1 })),
  ),
  async (req, res) => {
    const id = Number(req.userId),
      country = req.user?.country || "",
      type = req.body?.docType;
    const rules = countryPolicy(country);
    if (
      !rules ||
      req.body.version !== rules.version ||
      !manual(country) ||
      req.body.consent !== "true" ||
      req.body.country !== country
    ) {
      res.sendStatus(403);
      return;
    }
    if (!["national_id", "passport", "driving_license"].includes(type)) {
      res.sendStatus(400);
      return;
    }
    if ((await userHasVerifiedIdentity(id)).ok) {
      res.sendStatus(409);
      return;
    }
    const files = req.files as Record<string, Express.Multer.File[]>;
    const images: Buffer[] = [];
    for (const name of type === "passport"
      ? ["document", "selfie"]
      : ["document", "selfie", "back"]) {
      const file = files?.[name]?.[0];
      try {
        if (!file) throw Error();
        images.push(await normalizeEvidence(file));
      } catch {
        res.status(400).json({ error: "Valid JPEG or PNG required" });
        return;
      }
    }
    const fingerprints = images.map((image) =>
      createHmac("sha256", String(process.env.IDV_EVIDENCE_SECRET))
        .update(image)
        .digest("hex"),
    );
    if (new Set(fingerprints).size !== images.length) {
      res.sendStatus(409);
      return;
    }
    const keys: string[] = [];
    try {
      const saved = await db.transaction(async (tx) => {
        const {
          rows: [u],
        } = await tx.execute(
          sql`SELECT ${effective} AS state FROM users WHERE id=${id} AND country=${country} FOR UPDATE`,
        );
        if (
          !u ||
          !canStart.includes(String(u.state)) ||
          (await userHasVerifiedIdentity(id, tx)).ok
        )
          return false;
        for (const hash of [...fingerprints].sort()) {
          await tx.execute(
            sql`SELECT pg_advisory_xact_lock(hashtextextended(${hash},0))`,
          );
          const duplicate = await tx.execute(
            sql`SELECT 1 FROM identity_evidence WHERE fingerprint=${hash} AND subject IS DISTINCT FROM ${id} LIMIT 1`,
          );
          if (duplicate.rows.length) return false;
        }
        for (const [i, image] of images.entries()) {
          const key = await storeIdentityImage(image, "image/jpeg");
          keys.push(key);
          await tx.execute(
            sql`INSERT INTO identity_evidence(object_key,subject,fingerprint,delete_after) VALUES(${key},${id},${fingerprints[i]},now()+make_interval(days=>${rules.retentionDays}))`,
          );
        }
        await tx.execute(
          sql`UPDATE users SET kyc_draft_type=NULL,kyc_status='pending',kyc_country=${country},kyc_policy_version=${rules.version},kyc_delete_after=now()+make_interval(days=>${rules.retentionDays}),kyc_document_url=${keys[0]},kyc_selfie_url=${keys[1]},kyc_back_key=${keys[2] ?? null},kyc_document_type=${type},kyc_session=NULL,kyc_provider_result=NULL,kyc_submitted_at=now(),kyc_consent_at=now(),kyc_reviewed_at=NULL,kyc_reviewed_by=NULL,kyc_rejection_reason=NULL,kyc_decision_mode=NULL WHERE id=${id}`,
        );
        await tx.execute(audit(id, id, "pending"));
        return true;
      });
      if (!saved) {
        res.sendStatus(409);
        return;
      }
      res.json({ ok: true, status: "pending" });
    } catch {
      await Promise.allSettled(keys.map(removeIdentityImage));
      res.status(503).json({ error: "Private upload unavailable" });
    }
  },
);

router.delete("/kyc/evidence", requireAuth, limit, async (req, res) => {
  const id = Number(req.userId);
  await db.transaction(async (tx) => {
    const changed =
      await tx.execute(sql`UPDATE users SET kyc_draft_type=NULL,kyc_document_url=NULL,kyc_back_key=NULL,kyc_selfie_url=NULL,kyc_session=NULL,kyc_delete_after=NULL,
 kyc_status=CASE WHEN kyc_status IN ('pending','in_progress') THEN 'additional_information_required' ELSE kyc_status END WHERE id=${id} AND kyc_delete_after IS NOT NULL RETURNING id`);
    await tx.execute(
      sql`UPDATE identity_evidence SET delete_after=now() WHERE subject=${id}`,
    );
    if (changed.rows.length)
      await tx.execute(audit(id, id, "deletion_requested"));
  });
  res.sendStatus(204);
});
router.post("/kyc/appeal", requireAuth, limit, async (req, res) => {
  const id = Number(req.userId);
  const changed = await db.transaction(async (tx) => {
    const r = await tx.execute(
      sql`UPDATE users SET kyc_status='pending' WHERE id=${id} AND kyc_status='rejected' AND kyc_delete_after>now() AND NOT EXISTS(SELECT 1 FROM identity_history WHERE subject=${id} AND event='appeal' AND occurred_at>=users.kyc_submitted_at) RETURNING id`,
    );
    if (r.rows.length) await tx.execute(audit(id, id, "appeal"));
    return r.rows.length;
  });
  res.sendStatus(changed ? 204 : 409);
});
router.get("/admin/kyc", requireAdmin, reviewer, async (req, res) => {
  const {
    status = "pending",
    q = "",
    country = "",
    date = "",
    sort,
    module = "",
  } = req.query;
  const page = Math.max(
    1,
    Math.min(100000, Number.parseInt(String(req.query.page), 10) || 1),
  );
  if (
    ![status, q, country, date].every(
      (v) => typeof v === "string" && v.length <= 120,
    ) ||
    !Object.hasOwn(statuses, String(status)) ||
    (date && !/^\d{4}-\d\d-\d\d$/.test(String(date)))
  ) {
    res.sendStatus(400);
    return;
  }
  const pattern = "%" + q + "%";
  const modules: Record<string, ReturnType<typeof sql>> = {
    "": sql`TRUE`,
    market: sql`EXISTS(SELECT 1 FROM listings WHERE seller_id=users.id)`,
    restaurant: sql`EXISTS(SELECT 1 FROM restaurants WHERE owner_id=users.id)`,
    beauty: sql`EXISTS(SELECT 1 FROM beauty_businesses WHERE owner_id=users.id)`,
    services: sql`EXISTS(SELECT 1 FROM services_businesses WHERE owner_id=users.id)`,
    wholesale: sql`EXISTS(SELECT 1 FROM wholesale_warehouses WHERE seller_id=users.id)`,
    autoparts: sql`EXISTS(SELECT 1 FROM autoparts_stores WHERE owner_id=users.id)`,
  };
  if (typeof module !== "string" || !Object.hasOwn(modules, module)) {
    res.sendStatus(400);
    return;
  }
  const result =
    await db.execute(sql`SELECT id,name,email,country,role,${effective} AS kyc_status,kyc_submitted_at,kyc_reviewed_at,kyc_document_type,kyc_provider_result,kyc_decision_mode,personal_delivery_suspended,kyc_rejection_reason,kyc_session IS NOT NULL AS hosted
 FROM users WHERE ${modules[module]} AND ${effective}=${status} AND (${!q} OR id::text=${q} OR name ILIKE ${pattern} OR email ILIKE ${pattern})
 AND (${!country} OR country=${country}) AND (${!date} OR kyc_submitted_at::date=${date || null}::date)
 ORDER BY kyc_submitted_at ${sort === "asc" ? sql`ASC` : sql`DESC`},id LIMIT 26 OFFSET ${(page - 1) * 25}`);
  const totals = await db.execute(
    sql`SELECT ${effective} AS state,count(*)::int AS total FROM users WHERE kyc_status!='not_submitted' GROUP BY 1`,
  );
  const summary = await db.execute(sql`SELECT
 (SELECT count(*)::int FROM users WHERE kyc_submitted_at IS NOT NULL) AS submitted,
 (SELECT count(distinct driver_user_id)::int FROM deliveries WHERE status IN ('seller_delivering','seller_arrived') OR (delivery_method='self_delivery' AND status='on_the_way')) AS assigned`);
  res.json({
    summary: summary.rows[0],
    applications: result.rows.slice(0, 25),
    more: result.rows.length > 25,
    page,
    totals: totals.rows,
    documentsVisible: true,
  });
});

router.get(
  "/admin/kyc/:userId/history",
  requireAdmin,
  reviewer,
  async (req, res) => {
    const id = Number(req.params.userId);
    if (!Number.isSafeInteger(id)) {
      res.sendStatus(400);
      return;
    }
    const history = await db.execute(
      sql`SELECT id,event,actor,reason,occurred_at FROM identity_history WHERE subject=${id} ORDER BY id DESC LIMIT 100`,
    );
    res.json({
      history: history.rows,
      identity: await userHasVerifiedIdentity(id),
    });
  },
);

router.get(
  "/admin/kyc/:userId/documents",
  requireAdmin,
  reviewer,
  limit,
  stepUp,
  async (req, res) => {
    const id = Number(req.params.userId);
    if (
      !Number.isSafeInteger(id) ||
      id === req.userId ||
      !privateIdentityStorage()
    ) {
      res.sendStatus(403);
      return;
    }
    const {
      rows: [u],
    } = await db.execute(
      sql`SELECT country,kyc_policy_version,kyc_submitted_at,kyc_document_url,kyc_selfie_url,kyc_back_key FROM users WHERE id=${id} AND country=kyc_country AND kyc_delete_after>now() AND kyc_session IS NULL AND kyc_status='pending' AND ${retainedSet}`,
    );
    if (!u) {
      res.sendStatus(404);
      return;
    }

    if (
      !manual(String(u.country)) ||
      countryPolicy(String(u.country))?.version !== u.kyc_policy_version
    ) {
      res.sendStatus(403);
      return;
    }
    async function sign(raw: unknown) {
      if (typeof raw !== "string") return null;
      const key = raw;
      if (!/^kyc\/[a-zA-Z0-9_-]+\.(jpg|jpeg|png)$/.test(key)) return null;
      return getSignedStreamUrl(key, 90);
    }
    const [documentUrl, selfieUrl, backUrl] = await Promise.all([
      sign(u.kyc_document_url),
      sign(u.kyc_selfie_url),
      sign(u.kyc_back_key),
    ]);
    if (!documentUrl || !selfieUrl || (u.kyc_back_key && !backUrl)) {
      res.sendStatus(409);
      return;
    }
    const access = await db.execute(
      sql`INSERT INTO identity_history(subject,actor,event) SELECT id,${req.userId},'kyc_document_access' FROM users WHERE id=${id} AND kyc_status='pending' AND kyc_document_url=${u.kyc_document_url} AND kyc_selfie_url=${u.kyc_selfie_url} AND kyc_back_key IS NOT DISTINCT FROM ${u.kyc_back_key} AND country=kyc_country AND kyc_policy_version=${u.kyc_policy_version} AND ${retainedSet} AND kyc_delete_after>now() RETURNING id`,
    );
    if (!access.rows.length) {
      res.sendStatus(409);
      return;
    }
    res.json({ documentUrl, selfieUrl, backUrl });
  },
);

router.patch(
  "/admin/kyc/:userId/decide",
  requireAdmin,
  reviewer,
  limit,
  stepUp,
  async (req, res) => {
    const id = Number(req.params.userId);
    const { decision, rejectionReason, expiresAt, submittedAt } =
      req.body ?? {};
    const reason =
      typeof rejectionReason === "string" ? rejectionReason.trim() : null;
    const states: Record<string, string> = {
      approve: "approved",
      reject: "rejected",
      request: "additional_information_required",
      revoke: "revoked",
      suspend: "suspend",
      restore: "restore",
    };
    if (
      !Number.isSafeInteger(id) ||
      id === req.userId ||
      typeof decision !== "string" ||
      !Object.hasOwn(states, decision) ||
      !reason ||
      reason.length > 500
    ) {
      res.sendStatus(400);
      return;
    }
    if (
      decision === "approve" &&
      !(
        typeof expiresAt === "string" &&
        /^\d{4}-\d\d-\d\d$/.test(expiresAt) &&
        Date.parse(expiresAt) > Date.now() &&
        new Date(expiresAt).toISOString().startsWith(expiresAt)
      )
    ) {
      res.status(400).json({ error: "Valid document expiry required" });
      return;
    }
    const changed = await db.transaction(async (tx) => {
      const {
        rows: [u],
      } = await tx.execute(
        sql`SELECT country,kyc_country,kyc_policy_version,(kyc_delete_after>now() AND ${retainedSet}) AS active,kyc_status,kyc_document_url,kyc_selfie_url,kyc_session,kyc_submitted_at,personal_delivery_suspended FROM users WHERE id=${id} FOR UPDATE`,
      );
      if (!u) return false;
      if (decision === "suspend" || decision === "restore") {
        if (u.personal_delivery_suspended === (decision === "suspend"))
          return false;
        await tx.execute(
          sql`UPDATE users SET personal_delivery_suspended=${decision === "suspend"} WHERE id=${id}`,
        );
      } else {
        if (
          decision !== "revoke" &&
          (u.kyc_status !== "pending" ||
            !u.kyc_submitted_at ||
            new Date(String(u.kyc_submitted_at)).getTime() !==
              Date.parse(submittedAt))
        )
          return false;
        if (decision === "approve") {
          if (
            !u.active ||
            u.country !== u.kyc_country ||
            countryPolicy(String(u.country))?.version !==
              u.kyc_policy_version ||
            !manual(String(u.country)) ||
            u.kyc_session ||
            !u.kyc_document_url ||
            !u.kyc_selfie_url
          )
            return false;
          const access = await tx.execute(
            sql`SELECT 1 FROM identity_history WHERE subject=${id} AND actor=${req.userId} AND event='kyc_document_access' AND occurred_at>=${u.kyc_submitted_at} LIMIT 1`,
          );
          if (!access.rows.length) return false;
        }
        await tx.execute(
          sql`UPDATE users SET kyc_status=${states[decision]},kyc_rejection_reason=${decision === "approve" ? null : reason},kyc_reviewed_at=now(),kyc_reviewed_by=${req.userId},kyc_decision_mode='manual',kyc_expires_at=${decision === "approve" ? new Date(expiresAt) : null},is_verified=${decision === "approve"} WHERE id=${id}`,
        );
      }
      await tx.execute(audit(id, Number(req.userId), decision));
      await tx.insert(notificationsTable).values({
        userId: id,
        actorId: Number(req.userId),
        type: "kyc_update",
        message:
          decision === "approve"
            ? "Identity verified"
            : "Review your identity and delivery status",
      });
      return true;
    });
    if (!changed) {
      res.status(409).json({ error: "Review unavailable or evidence missing" });
      return;
    }
    res.json({ ok: true, status: states[decision] });
  },
);
export default router;
