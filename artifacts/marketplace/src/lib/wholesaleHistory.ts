import { useLayoutEffect, useMemo } from "react";
import { wholesaleScrollOffset } from "./wholesaleNavContext";

type Snapshot = {
  y?: number; qty?: number; slide?: number; tab?: string;
  search?: {
    q: string; submitted: string; selectedCountry: string; city: string;
    category: string; supplier: string; warehouse: string; minPrice: string;
    maxPrice: string; maxMoq: string; inStockOnly: boolean;
  };
};
const entryKey = "flexaWholesaleEntry";
const isBrowse = () => /^\/wholesale(?:\/|$)/.test(location.pathname);

// Wouter emits pushState after creating a new entry. Unlike history.length,
// this marker distinguishes an in-app visit from a direct external link.
function markEntry(hasPrevious: boolean) {
  if (!isBrowse()) return;
  const id = Date.now().toString(36) + Math.random().toString(36).slice(2);
  history.replaceState({ ...history.state, [entryKey]: { id, hasPrevious } }, "");
}
if (typeof window !== "undefined") {
  if (!history.state?.[entryKey]) markEntry(false);
  window.addEventListener("pushState", () => markEntry(true), true);
}

export function hasWholesaleParent() {
  return !!window.history.state?.[entryKey]?.hasPrevious;
}

export function useWholesaleVisit(scope: string, ready: boolean) {
  const visit = useWholesaleVisitState(scope);
  useWholesaleVisitScroll(visit, ready);
  return visit;
}

export function useWholesaleVisitState(scope: string) {
  const id = history.state?.[entryKey]?.id;
  const visit = useMemo(() => {
    const key = "flexa:visit:" + id + ":" + scope;
    let saved: Snapshot = {};
    try {
      if (id) saved = JSON.parse(sessionStorage.getItem(key) || "{}") || {};
    } catch { /* Private browsing can disable storage. */ }
    function save(patch: Snapshot) {
      Object.assign(saved, patch);
      try {
        if (id) sessionStorage.setItem(key, JSON.stringify(saved));
      } catch { /* Remain usable without persistence. */ }
    }
    return { saved, save, id };
  }, [scope, id]);
  return visit;
}

export function useWholesaleVisitScroll(visit: ReturnType<typeof useWholesaleVisitState>, ready: boolean) {
  useLayoutEffect(() => {
    if (!ready) return;
    const panel = document.querySelector<HTMLElement>("[data-wholesale-scroll]");
    const target = panel?.clientHeight ? panel : window;
    const y = visit.saved.y;
    // The global route effect resets window scroll after layout.
    const frame = y == null ? null : requestAnimationFrame(() => target.scrollTo(0, y));
    let latest = y ?? wholesaleScrollOffset();
    // The scroll owner changes at the desktop breakpoint without remounting.
    const remember = (event: Event) => {
      if (event.target === panel || event.target === document) latest = wholesaleScrollOffset();
    };
    const flush = () => visit.save({ y: latest });
    window.addEventListener("scroll", remember, { capture: true, passive: true });
    window.addEventListener("pagehide", flush);
    return () => {
      if (frame != null) cancelAnimationFrame(frame);
      window.removeEventListener("scroll", remember, true);
      window.removeEventListener("pagehide", flush);
      flush();
    };
  }, [visit, ready]);
}
