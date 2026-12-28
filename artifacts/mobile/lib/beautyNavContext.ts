import AsyncStorage from "@react-native-async-storage/async-storage";

const KEY = "flexa_beauty_nav_ctx_v1";
const CHAT_RETURN_KEY = "flexa_beauty_chat_return_v1";

export type BeautyNavContext = {
  path: string;
  businessId?: number;
  serviceId?: number;
  q?: string;
  country?: string;
  savedAt: number;
};

function isBeautyPath(path: string | null | undefined): path is string {
  return !!path && (path === "/beauty" || path.startsWith("/beauty/"));
}

export async function saveBeautyNavContext(
  partial: Omit<BeautyNavContext, "savedAt"> & { savedAt?: number },
  opts?: { markChatReturn?: boolean },
): Promise<void> {
  const path = partial.path.startsWith("/") ? partial.path : `/${partial.path}`;
  const ctx: BeautyNavContext = {
    ...partial,
    path,
    savedAt: partial.savedAt ?? Date.now(),
  };
  await AsyncStorage.setItem(KEY, JSON.stringify(ctx));
  if (opts?.markChatReturn && isBeautyPath(path)) {
    await AsyncStorage.setItem(CHAT_RETURN_KEY, path);
  }
}

export async function readBeautyNavContext(): Promise<BeautyNavContext | null> {
  try {
    const raw = await AsyncStorage.getItem(KEY);
    if (!raw) return null;
    return JSON.parse(raw) as BeautyNavContext;
  } catch {
    return null;
  }
}

export async function peekBeautyChatReturn(): Promise<string | null> {
  try {
    const path = await AsyncStorage.getItem(CHAT_RETURN_KEY);
    return isBeautyPath(path) ? path : null;
  } catch {
    return null;
  }
}

export async function consumeBeautyChatReturn(): Promise<string | null> {
  const path = await peekBeautyChatReturn();
  try {
    await AsyncStorage.removeItem(CHAT_RETURN_KEY);
  } catch {
    /* ignore */
  }
  return path;
}
