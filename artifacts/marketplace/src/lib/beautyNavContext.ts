/** Preserve Séduire Beauty browse context across Market chat round-trips. */

const KEY = "flexa_beauty_nav_ctx_v1";
const CHAT_RETURN_KEY = "flexa_beauty_chat_return_v1";

export type BeautyNavContext = {
  path: string;
  scrollY?: number;
  businessId?: number;
  serviceId?: number;
  q?: string;
  country?: string;
  savedAt: number;
};

function isBeautyPath(path: string): boolean {
  return path === "/beauty" || path.startsWith("/beauty/");
}

export function saveBeautyNavContext(
  partial: Omit<BeautyNavContext, "savedAt"> & { savedAt?: number },
  opts?: { markChatReturn?: boolean },
): void {
  if (typeof window === "undefined") return;
  const path = partial.path.startsWith("/") ? partial.path : `/${partial.path}`;
  if (!isBeautyPath(path.split("?")[0] || path)) return;
  const ctx: BeautyNavContext = {
    ...partial,
    path,
    savedAt: partial.savedAt ?? Date.now(),
  };
  try {
    sessionStorage.setItem(KEY, JSON.stringify(ctx));
    if (opts?.markChatReturn) {
      sessionStorage.setItem(CHAT_RETURN_KEY, path);
    }
  } catch {
    /* ignore quota */
  }
}

export function peekBeautyChatReturn(): string | null {
  if (typeof window === "undefined") return null;
  try {
    const path = sessionStorage.getItem(CHAT_RETURN_KEY);
    if (!path) return null;
    return isBeautyPath(path.split("?")[0] || "") ? path : null;
  } catch {
    return null;
  }
}

export function consumeBeautyChatReturn(): string | null {
  const path = peekBeautyChatReturn();
  try {
    sessionStorage.removeItem(CHAT_RETURN_KEY);
  } catch {
    /* ignore */
  }
  return path;
}
