/** Preserve Flexa Auto Parts browse context across Market chat round-trips. */

const KEY = "flexa_autoparts_nav_ctx_v1";
const CHAT_RETURN_KEY = "flexa_autoparts_chat_return_v1";

export type AutopartsNavContext = {
  /** Full path (+ search) to restore, e.g. /autoparts/product/1 */
  path: string;
  scrollY?: number;
  listingId?: number;
  q?: string;
  country?: string;
  category?: string;
  savedAt: number;
};

function isAutopartsPath(path: string): boolean {
  return path === "/autoparts" || path.startsWith("/autoparts/") || path === "/smart-scan" || path.startsWith("/smart-scan/");
}

export function saveAutopartsNavContext(
  partial: Omit<AutopartsNavContext, "savedAt"> & { savedAt?: number },
  opts?: { markChatReturn?: boolean },
): void {
  if (typeof window === "undefined") return;
  const path = partial.path.startsWith("/") ? partial.path : `/${partial.path}`;
  if (!isAutopartsPath(path.split("?")[0] || path)) return;
  const ctx: AutopartsNavContext = {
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

export function readAutopartsNavContext(): AutopartsNavContext | null {
  if (typeof window === "undefined") return null;
  try {
    const raw = sessionStorage.getItem(KEY);
    if (!raw) return null;
    const ctx = JSON.parse(raw) as AutopartsNavContext;
    if (!ctx?.path || !isAutopartsPath(String(ctx.path).split("?")[0] || "")) return null;
    return ctx;
  } catch {
    return null;
  }
}

export function peekAutopartsChatReturn(): string | null {
  if (typeof window === "undefined") return null;
  try {
    const path = sessionStorage.getItem(CHAT_RETURN_KEY);
    if (path && isAutopartsPath(path.split("?")[0] || "")) return path;
    return null;
  } catch {
    return null;
  }
}

export function consumeAutopartsChatReturn(): string | null {
  const path = peekAutopartsChatReturn();
  if (typeof window !== "undefined") {
    try {
      sessionStorage.removeItem(CHAT_RETURN_KEY);
    } catch {
      /* ignore */
    }
  }
  return path;
}

export function clearAutopartsChatReturn(): void {
  if (typeof window === "undefined") return;
  try {
    sessionStorage.removeItem(CHAT_RETURN_KEY);
  } catch {
    /* ignore */
  }
}

/** Capture current Auto Parts page before opening Market chat. */
export function captureAutopartsPageForChat(
  extra?: Partial<AutopartsNavContext>,
): AutopartsNavContext | null {
  if (typeof window === "undefined") return null;
  const path = `${window.location.pathname}${window.location.search || ""}`;
  if (!isAutopartsPath(window.location.pathname)) return null;
  const ctx = {
    path,
    scrollY: window.scrollY || window.pageYOffset || 0,
    ...extra,
  };
  saveAutopartsNavContext(ctx, { markChatReturn: true });
  return { ...ctx, savedAt: Date.now() };
}

export function restoreAutopartsScroll(ctx: AutopartsNavContext | null | undefined): void {
  if (typeof window === "undefined" || ctx?.scrollY == null) return;
  const y = ctx.scrollY;
  requestAnimationFrame(() => {
    window.scrollTo(0, y);
    setTimeout(() => window.scrollTo(0, y), 50);
  });
}
