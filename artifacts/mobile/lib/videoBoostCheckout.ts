export type Activation = { boostId: number; productId: string };
type Storage = {
  getItem(key: string): Promise<string | null>;
  setItem(key: string, value: string): Promise<void>;
  removeItem(key: string): Promise<void>;
};

const pending = new Map<number, Activation>();
const busy = new Set<number>();
const key = (id: number) => "videoBoost.pending.v1." + id;

export async function pendingActivation(storage: Storage, id: number): Promise<Activation | null> {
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
  purchase: () => Promise<Activation | null>,
  activate: (record: Activation) => Promise<unknown>,
) {
  if (busy.has(id)) return null;
  busy.add(id);
  try {
    const record = await pendingActivation(storage, id) ?? await purchase();
    if (!record) return null;
    pending.set(id, record);
    // Keep a memory fallback if the device is out of storage.
    await storage.setItem(key(id), JSON.stringify(record)).catch(() => undefined);
    await activate(record);
    await storage.removeItem(key(id));
    pending.delete(id);
    return record;
  } finally {
    busy.delete(id);
  }
}
