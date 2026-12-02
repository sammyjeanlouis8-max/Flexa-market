/** Preserve Services return path when opening chat from Flexa Services. */

const KEY = "flexa_services_chat_return";

export type ServicesChatReturn = {
  href: string;
  scrollY?: number;
  label?: string;
};

export function stashServicesChatReturn(payload: ServicesChatReturn): void {
  try {
    sessionStorage.setItem(KEY, JSON.stringify(payload));
  } catch {
    /* ignore */
  }
}

export function peekServicesChatReturn(): ServicesChatReturn | null {
  try {
    const raw = sessionStorage.getItem(KEY);
    if (!raw) return null;
    const data = JSON.parse(raw) as ServicesChatReturn;
    if (!data?.href) return null;
    return data;
  } catch {
    return null;
  }
}

export function consumeServicesChatReturn(): ServicesChatReturn | null {
  const data = peekServicesChatReturn();
  try {
    sessionStorage.removeItem(KEY);
  } catch {
    /* ignore */
  }
  return data;
}
