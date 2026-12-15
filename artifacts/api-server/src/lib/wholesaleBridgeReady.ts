// Gate new requests only. Keep reconciliation available for earlier transfers.
export function wholesaleBridgeReady(env: Record<string, string | undefined>): boolean {
  if (env.FLEXA_WHOLESALE_TRANSFERS_DISABLED === "true" || !env.FLEXA_BRIDGE_SECRET?.trim()) return false;
  const raw = env.FLEXA_WHOLESALE_BASE_URL;
  if (!raw || raw !== raw.trim()) return false;
  try {
    const url = new URL(raw);
    return url.protocol === "https:" && !url.username && !url.password && !raw.includes("?") && !raw.includes("#");
  } catch {
    return false;
  }
}
