export type Activation = { boostId: number; productId: string; transactionId?: string };
type Storage = {
  getItem(key: string): Promise<string | null>;
  setItem(key: string, value: string): Promise<void>;
  removeItem(key: string): Promise<void>;
};

type Pending = Activation & { startedAt?: number };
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
) {
  if (busy.has(id)) return null;
  busy.add(id);
  try {
    let record = await pendingActivation(storage, id);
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
        record = { boostId: record.boostId, productId: record.productId, transactionId: receipt.transactionId.trim() };
      }
    }
    if (!record.transactionId && recover && record.startedAt) {
      const transactionId = await recover(record.productId, record.startedAt);
      if (transactionId) record = { boostId: record.boostId, productId: record.productId, transactionId };
    }
    if (record.transactionId) {
      pending.set(id, record);
      await storage.setItem(key(id), JSON.stringify(record)).catch(() => undefined);
    }
    if (!record.transactionId) throw new Error("Purchase requires reconciliation");
    const result = await activate({ ...record, transactionId: record.transactionId });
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
