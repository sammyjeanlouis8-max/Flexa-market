export type Activation = { boostId: number; productId: string; transactionId?: string };
type Storage = {
  getItem(key: string): Promise<string | null>;
  setItem(key: string, value: string): Promise<void>;
  removeItem(key: string): Promise<void>;
};

export type Pending = Activation & { startedAt?: number; alreadyAppliedTo?: number };
const pending = new Map<number, Pending>();
const busy = new Set<number>();
const key = (id: number) => "videoBoost.pending.v1." + id;

export async function pendingActivation(storage: Storage, id: number): Promise<Pending | null> {
  const cached = pending.get(id);
  if (cached) return cached;
  const raw = await storage.getItem(key(id));
  if (!raw) return null;
  const saved = JSON.parse(raw);
  if (!Number.isSafeInteger(saved?.boostId) || saved.boostId <= 0 || !saved.productId) {
    throw new Error("Invalid activation record");
  }
  return saved;
}

export async function checkoutVideoBoost(
  storage: Storage,
  id: number,
  prepare: () => Promise<(Activation & { buy: () => Promise<"cancelled" | "unavailable" | { transactionId: string }> }) | null>,
  activate: (record: Required<Activation>) => Promise<unknown>,
  recover?: (productId: string, startedAt: number) => Promise<string | null>,
  expectedPendingBoostId?: number,
) {
  if (busy.has(id)) return null;
  busy.add(id);
  try {
    let record = await pendingActivation(storage, id);
    if (expectedPendingBoostId !== undefined && record?.boostId !== expectedPendingBoostId) {
      return null;
    }
    if (!record) {
      const draft = await prepare();
      if (!draft) return null;
      record = { boostId: draft.boostId, productId: draft.productId, startedAt: Date.now() };
      // Never open the store unless an interrupted purchase can be detected on restart.
      await storage.setItem(key(id), JSON.stringify(record));
      pending.set(id, record);
      const receipt = await draft.buy();
      if (receipt === "cancelled" || receipt === "unavailable") {
        await storage.removeItem(key(id));
        pending.delete(id);
        if (receipt === "unavailable") throw new Error("Store purchase unavailable");
        return null;
      }
      if (receipt.transactionId?.trim()) {
        record = { ...record, transactionId: receipt.transactionId.trim() };
      }
    }
    // A confirmed duplicate must never open the store or retry the same receipt.
    // Look only for a distinct purchase from this draft's time window.
    if (record.alreadyAppliedTo) {
      const recovered = recover && record.startedAt ? await recover(record.productId, record.startedAt) : null;
      if (!recovered?.trim() || recovered.trim() === record.transactionId) return { ...record, duplicate: true as const };
      record = { ...record, transactionId: recovered.trim(), alreadyAppliedTo: undefined };
    }
    if (!record.transactionId && recover && record.startedAt) {
      const transactionId = await recover(record.productId, record.startedAt);
      if (transactionId) record = { ...record, transactionId };
    }
    if (record.transactionId) {
      pending.set(id, record);
      await storage.setItem(key(id), JSON.stringify(record)).catch(() => undefined);
    }
    if (!record.transactionId) throw new Error("Purchase requires reconciliation");
    let result: unknown;
    try {
      result = await activate({ boostId: record.boostId, productId: record.productId, transactionId: record.transactionId });
    } catch (error) {
      const e = error as { status?: number; code?: string; data?: { previousBoostId?: number; draftCreatedAt?: number } };
      const previous = e?.data?.previousBoostId;
      if (e?.status !== 409 || e.code !== "STORE_PURCHASE_ALREADY_USED" ||
          typeof previous !== "number" || !Number.isSafeInteger(previous) || previous <= 0 || previous === record.boostId) throw error;
      const created = e.data?.draftCreatedAt;
      record = { ...record, alreadyAppliedTo: previous,
        startedAt: record.startedAt ?? (typeof created === "number" && Number.isSafeInteger(created) && created > 0 ? created : undefined) };
      pending.set(id, record);
      await storage.setItem(key(id), JSON.stringify(record)).catch(() => undefined);
      return { ...record, duplicate: true as const };
    }
    await storage.removeItem(key(id));
    pending.delete(id);
    if (result && typeof result === "object" && "status" in result && result.status === "sandbox") {
      return { ...record, sandbox: true };
    }
    return record;
  } finally {
    busy.delete(id);
  }
}
