import AsyncStorage from "@react-native-async-storage/async-storage";

const KEY = "flexa_autoparts_nav_ctx_v1";
const CHAT_RETURN_KEY = "flexa_autoparts_chat_return_v1";

export type AutopartsNavContext = {
  path: string;
  listingId?: number;
  q?: string;
  country?: string;
  category?: string;
  savedAt: number;
};

function isAutopartsPath(path: string): boolean {
  return (
    path === "/autoparts" ||
    path.startsWith("/autoparts/") ||
    path === "/smart-scan" ||
    path.startsWith("/smart-scan")
  );
}

export async function saveAutopartsNavContext(
  partial: Omit<AutopartsNavContext, "savedAt"> & { savedAt?: number },
  opts?: { markChatReturn?: boolean },
): Promise<void> {
  const ctx: AutopartsNavContext = {
    ...partial,
    path: partial.path.startsWith("/") ? partial.path : `/${partial.path}`,
    savedAt: partial.savedAt ?? Date.now(),
  };
  await AsyncStorage.setItem(KEY, JSON.stringify(ctx));
  if (opts?.markChatReturn) {
    await AsyncStorage.setItem(CHAT_RETURN_KEY, ctx.path);
  }
}

export async function readAutopartsNavContext(): Promise<AutopartsNavContext | null> {
  try {
    const raw = await AsyncStorage.getItem(KEY);
    if (!raw) return null;
    return JSON.parse(raw) as AutopartsNavContext;
  } catch {
    return null;
  }
}

export async function peekAutopartsChatReturn(): Promise<string | null> {
  try {
    const path = await AsyncStorage.getItem(CHAT_RETURN_KEY);
    if (path && isAutopartsPath(path.split("?")[0] || "")) return path;
    return null;
  } catch {
    return null;
  }
}

export async function consumeAutopartsChatReturn(): Promise<string | null> {
  const path = await peekAutopartsChatReturn();
  try {
    await AsyncStorage.removeItem(CHAT_RETURN_KEY);
  } catch {
    /* ignore */
  }
  return path;
}

export async function captureAutopartsPageForChat(
  path: string,
  extra?: Partial<AutopartsNavContext>,
): Promise<void> {
  if (!isAutopartsPath(path.split("?")[0] || path)) return;
  await saveAutopartsNavContext({ path, ...extra }, { markChatReturn: true });
}
