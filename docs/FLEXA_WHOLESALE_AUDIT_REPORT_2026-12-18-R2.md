# Flexa Wholesale — Audit Round 2

**Date:** 2026-12-18 (America/New_York)  
**Baseline:** `main` @ `aaf20e498` (PR #789 merged)  
**Scope:** API (`wholesale.ts`, `wholesaleQuotes.ts`, `wholesaleStripe.ts`, warehouse verification), marketplace web, mobile wholesale surfaces  
**Method:** Static code review with line-level evidence (no live Stripe/DB exploit attempts)

---

## Executive summary

PR #789 closed the Round‑1 P0/P1 set (inquiry stock oracle, `?city=`, public contact redaction, commerce AuthZ, earnings settlement, web seller parity). Round 2 finds **3 remaining P0** issues — two AuthZ design bugs around team invites, and one quote/chat IDOR — plus order-state and stock-oracle residuals in payment/status paths.

| Severity | Count | Theme |
|----------|------:|-------|
| P0       | 3     | Team ACL via `isRead`, missing accept UI, quote `conversationId` IDOR |
| P1       | 6     | Unpaid ship via status PATCH, payment stock oracle, quote-request gates, auto-verify, web pay/qty, admin UI gates |
| P2       | 8     | ILIKE wildcards, confidential warehouse detail, rate limits, stubs, i18n, discovery |

**Verdict:** Do not treat wholesale team invites or order status as production-safe until R1–R3 are fixed. Buyer browse → quote → pay for solo sellers remains largely sound post-#789.

---

## Round 1 status (still hold)

| Prior ID | Finding | Status |
|----------|---------|--------|
| W1 | Inquiry stock oracle when `showStock=false` | Fixed |
| W2 | Products `?city=` ignored | Fixed |
| W3 | Public warehouse email/phone leaked | Fixed (`serializePublicWarehouse`) |
| W4 | Team invite immediate grant | **Partially fixed** — accept endpoint exists, but ACL still keyed on `isRead` (see R2) |
| W5 | Moderators mutating commerce as admin | Fixed (`isCommerceAdmin`) |
| W6 | Earnings `payoutsClaimed` undercount | Fixed |
| W7 | Store `verificationStatus` | Fixed |
| W8 | Admin country product counts | Fixed |
| W9 | Seller featured scoped | Fixed |
| W10–W15 | Web city/notifications/blocked/disputes/team + media/hours/boost/availability + help/i18n | Fixed |
| W16 | Compare / seller documents stubs | Still open |

---

## P0 findings

### R1 — Quote `conversationId` IDOR (cross-buyer chat injection)

**Impact:** A seller (or commerce admin) can pass any existing `conversationId` when creating a quotation. Quote and payment cards post into that thread, leaking commercial terms to the wrong buyer.

**Evidence:** `ensureConversation` returns a provided conversation without checking `buyerId` / `sellerId` / type:

```210:237:artifacts/api-server/src/routes/wholesaleQuotes.ts
async function ensureConversation(buyerId: number, sellerId: number, conversationId?: number | null) {
  ...
  if (conversationId) {
    const [existing] = await db
      .select()
      .from(conversationsTable)
      .where(eq(conversationsTable.id, conversationId))
      .limit(1);
    if (existing) {
      if (Number(existing.buyerId) === Number(existing.sellerId)) {
        throw Object.assign(new Error("Cannot chat with yourself"), { ... });
      }
      return existing.id; // no party match
    }
  }
```

Called from create quotation with client-supplied id (`wholesaleQuotes.ts` ~640–644).

**Fix:** Require `existing.buyerId === buyerId && existing.sellerId === sellerId && conversationType === "wholesale"`; otherwise 404 / create new.

---

### R2 — Team invite ACL = `isRead` (mark-as-read grants catalog write)

**Impact:** Pending invitees gain managed inventory/warehouse write access by marking wholesale notifications read — including “Mark all read” — without calling `POST /seller/team/accept`. Empty `ids` marks all `wholesale%` notifications read.

**Evidence:**

```4002:4011:artifacts/api-server/src/routes/wholesale.ts
async function wholesaleManagedSellerIds(userId: number): Promise<number[]> {
  // Only accepted team invites grant inventory/catalog write (isRead = accepted).
  const invites = await db
    .select({ actorId: notificationsTable.actorId })
    .from(notificationsTable)
    .where(and(
      eq(notificationsTable.userId, userId),
      eq(notificationsTable.type, WHOLESALE_TEAM_INVITE),
      eq(notificationsTable.isRead, true),
    ));
```

```4263:4272:artifacts/api-server/src/routes/wholesale.ts
router.post("/wholesale/notifications/read", ...
  const conds = [
    eq(notificationsTable.userId, req.userId!),
    sql`${notificationsTable.type} LIKE 'wholesale%'`,
  ];
  if (ids.length) conds.push(inArray(notificationsTable.id, ids));
  await db.update(notificationsTable).set({ isRead: true }).where(and(...conds));
```

Accept path only flips `isRead` (`wholesale.ts` ~4364–4388).

**Fix:** Dedicated membership / `acceptedAt` (or distinct type); exclude `wholesale_team_invite` from bulk read; never treat notification `isRead` as ACL.

---

### R3 — No client Accept path for team invites

**Impact:** Invitees cannot intentionally accept. Combined with R2, the only practical “accept” is accidental mark-read. Invite notification `href` loops to `/wholesale/notifications` with no CTA.

**Evidence:**
- API accept exists: `POST /wholesale/seller/team/accept` (`wholesale.ts` ~4364)
- Mobile: invite / list / remove only (`wholesaleApi.ts` ~1125–1156; `seller/team.tsx`)
- Web: list-only (`WholesaleSellerTeam.tsx`); invite notification href (`wholesale.ts` ~4219–4222)

**Fix:** Wire Accept CTA on web + mobile notifications; call `team/accept`; only then grant membership (after R2 schema fix).

---

## P1 findings

### R4 — Order status PATCH bypasses paid / ship guards

Seller can set `shipped` / `processing` on unpaid `awaiting_payment` via `PATCH /wholesale/orders/:id/status`. `isWholesaleOrderPaid` then treats non-`awaiting_payment`/`cancelled` as paid even with `paidAt=null`, weakening `/ship` and confirm-delivered.

**Evidence:** `wholesaleQuotes.ts` ~129–132, ~1687–1726. Dedicated `/ship` correctly requires paid (~1480).

**Fix:** Transition matrix + require `paidAt` for ship-like states; define paid as `paidAt != null`.

---

### R5 — Payment failure discloses exact stock (`showStock=false` oracle)

FM Card checkout returns `have ${stockQuantity}` to the buyer (`wholesaleStripe.ts` ~188–192, surfaced ~658–710).

**Fix:** Opaque `INSUFFICIENT_WHOLESALE_STOCK` for buyers; log counts server-side only.

---

### R6 — `POST /wholesale/quote-requests` skips verified-depot / country gates

Unlike inquiries/conversations, any auth user can open inquiry+chat for products outside their market / unverified depots (`wholesaleQuotes.ts` ~457–467).

**Fix:** Mirror `isWarehouseBuyerVisible` / country checks before `ensureConversation`.

---

### R7 — Verified depot auto-approves on form completeness

With public launch, complete name/country/city/address/email/phone → `verified` immediately (`wholesaleWarehouseVerification.ts` `decideWarehouseCreateStatus`; create path ~751–763). Evidence flags (`ownershipOrUsageVerified`, etc.) ignored.

**Fix:** Keep form-complete as `manual_review` / `auto_review` until KYC or admin approval.

---

### R8 — Web Accept Quote / Pay Now not gated on terms checkbox

Mobile pay alerts if terms unchecked; web does not (`WholesaleQuoteDetail.tsx`, `WholesalePaymentCheckout.tsx` vs mobile `payments/[id].tsx`).

---

### R9 — Web PDP ignores `quantityIncrement`

Web always ±1; mobile clamps correctly → failed quotes / chat qty mismatch (`WholesaleProduct.tsx` vs mobile `products/[id].tsx`).

---

## P2 findings

| ID | Finding | Evidence / direction |
|----|---------|----------------------|
| R10 | Search `q` ILIKE wildcards (`%`,`_`) injectable | Escape wildcards (`wholesale.ts` search) |
| R11 | `GET /warehouses/:id` never `{ confidential: true }` for owners | Pass confidential for owner/admin |
| R12 | Rate limits thin (address-search + social only) | Limit inquiries, quote-requests, team invite, conversations |
| R13 | Staff country-browse can see stock when `showStock=false` | Tighten to Super Admin or document |
| R14 | Team can PATCH inventory but not products | Use `wholesaleManagedSellerIds` consistently on product mutate |
| R15 | Compare + seller documents still stubs | Prior W16 |
| R16 | Most admin subpages client-AuthZ only (`requireAuth`); Flags ungated | Apply `canAccessWholesaleAdmin` |
| R17 | Seller hub omits media/hours/boost/availability/team quick actions; hours day labels hardcoded | Discovery + i18n |

---

## What looks solid post-#789

- Buyer quote/order/inquiry list+detail party checks
- Message read/write party-scoped
- Warehouse mutate: owner or admin/superadmin; sellers cannot self-verify
- Seller settings keyed to `req.userId`
- Inquiry + chat quantity paths honor `showStock=false`
- Public warehouse serializer forces email/phone null; map pins round coords
- Product list/detail/favorites stock redaction for non-owners (aside from staff browse)
- Payment checkout buyer-only; Connect settlement via `getWholesaleSellerSettlementStatus`
- `WHOLESALE_PUBLIC_LAUNCH=true` consistent web/mobile
- Country + verified-depot filters on browse/products/inquiries/conversations (except R6)
- Hours JSONB + live seller media/hours/boost/availability pages

---

## Recommended fix order

1. **R1** — conversation ownership check on quote create  
2. **R2 + R3** — decouple team ACL from `isRead`; ship Accept CTA web+mobile  
3. **R4** — order state machine + real paid definition  
4. **R5** — opaque payment inventory errors  
5. **R6** — quote-request visibility parity  
6. **R7** — stop form-complete auto-verify  
7. **R8–R9** — web terms + quantityIncrement  
8. **R10–R17** — as capacity allows

---

## Out of scope / not verified live

- Stripe webhook replay / Connect payouts against production keys  
- Load / abuse testing of rate limits  
- App Store / Play binary fingerprint vs OTA (separate ops track; multi-runtime OTA #789 already published)
