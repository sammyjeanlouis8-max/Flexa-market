export interface BlockedUser {
  id: number;
  name: string;
  avatar: string | null;
  blockedAt: string | null;
}

export type BlockListResult =
  | { status: "ready"; rows: BlockedUser[] }
  | { status: "error" };

function isBlock(row: unknown): row is BlockedUser {
  if (!row || typeof row !== "object") return false;
  const item = row as Partial<BlockedUser>;
  return typeof item.id === "number" && Number.isSafeInteger(item.id) && item.id > 0
    && typeof item.name === "string"
    && (item.avatar === null || typeof item.avatar === "string")
    && (item.blockedAt === null || typeof item.blockedAt === "string");
}

export async function loadBlockedUsers(
  token: string,
  signal: AbortSignal,
  request: typeof fetch = fetch,
): Promise<BlockListResult> {
  try {
    const response = await request("/api/users/me/blocks", {
      headers: { Authorization: `Bearer ${token}` },
      cache: "no-store",
      signal,
    });
    if (!response.ok) return { status: "error" };
    const data = await response.json();
    if (!Array.isArray(data?.blocks) || !data.blocks.every(isBlock)) return { status: "error" };
    return { status: "ready", rows: data.blocks };
  } catch {
    return { status: "error" };
  }
}
