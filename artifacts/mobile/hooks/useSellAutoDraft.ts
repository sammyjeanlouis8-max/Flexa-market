/**
 * Auto-save / restore hook for native Sell.
 * Debounce 500ms; flush on background; owner-scoped drafts.
 */
import { useCallback, useEffect, useRef, useState } from "react";
import { AppState, type AppStateStatus } from "react-native";
import {
  SELL_DRAFT_DEBOUNCE_MS,
  type SellDraftPayload,
  type SellDraftRecord,
  type SellDraftSaveState,
  getOrCreateActiveSellDraft,
  saveSellDraft,
  deleteSellDraft,
  getSellDraft,
} from "@/lib/sellDraftStore";

export type SellDraftStatusKey =
  | "sell_draftStatusSaving"
  | "sell_draftStatusSaved"
  | "sell_draftStatusSavedOffline"
  | "sell_draftStatusSyncing"
  | "sell_draftStatusInterrupted"
  | "sell_draftStatusError"
  | null;

function stateToKey(state: SellDraftSaveState): SellDraftStatusKey {
  switch (state) {
    case "saving":
      return "sell_draftStatusSaving";
    case "saved":
      return "sell_draftStatusSaved";
    case "saved_offline":
      return "sell_draftStatusSavedOffline";
    case "syncing":
      return "sell_draftStatusSyncing";
    case "interrupted":
      return "sell_draftStatusInterrupted";
    case "error":
      return "sell_draftStatusError";
    default:
      return null;
  }
}

export function useSellAutoDraft(opts: {
  ownerId: number | null | undefined;
  enabled: boolean;
  buildPayload: () => SellDraftPayload;
  getPublishIdempotencyKey: () => string | null;
  online?: boolean;
}) {
  const [draft, setDraft] = useState<SellDraftRecord | null>(null);
  const [saveState, setSaveState] = useState<SellDraftSaveState>("idle");
  const [restored, setRestored] = useState(false);
  const [ready, setReady] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const draftIdRef = useRef<string | null>(null);
  const writing = useRef(false);
  const buildPayloadRef = useRef(opts.buildPayload);
  const idemRef = useRef(opts.getPublishIdempotencyKey);
  buildPayloadRef.current = opts.buildPayload;
  idemRef.current = opts.getPublishIdempotencyKey;

  const flush = useCallback(async () => {
    if (!opts.enabled || !opts.ownerId || !draftIdRef.current) return false;
    if (writing.current) return false;
    writing.current = true;
    setSaveState("saving");
    setError(null);
    try {
      const saved = await saveSellDraft(opts.ownerId, draftIdRef.current, {
        payload: buildPayloadRef.current(),
        publishIdempotencyKey: idemRef.current(),
        bumpVersion: true,
      });
      setDraft(saved);
      setSaveState(opts.online === false ? "saved_offline" : "saved");
      return true;
    } catch (e) {
      setSaveState("error");
      setError(e instanceof Error ? e.message : "Unable to save");
      return false;
    } finally {
      writing.current = false;
    }
  }, [opts.enabled, opts.ownerId, opts.online]);

  const scheduleSave = useCallback(() => {
    if (!opts.enabled || !opts.ownerId) return;
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(() => {
      void flush();
    }, SELL_DRAFT_DEBOUNCE_MS);
  }, [flush, opts.enabled, opts.ownerId]);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      if (!opts.enabled || !opts.ownerId) {
        setReady(true);
        return;
      }
      try {
        const active = await getOrCreateActiveSellDraft({
          ownerId: opts.ownerId,
          country: buildPayloadRef.current().country,
          currency: buildPayloadRef.current().currency,
          city: buildPayloadRef.current().city,
          location: buildPayloadRef.current().location,
        });
        if (cancelled) return;
        draftIdRef.current = active.id;
        setDraft(active);
        const hasContent =
          !!active.payload.title.trim() ||
          active.payload.images.length > 0 ||
          !!active.payload.video.remoteUrl ||
          !!active.payload.video.localUri ||
          !!active.payload.price.trim();
        setRestored(hasContent);
        setReady(true);
      } catch {
        if (!cancelled) setReady(true);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [opts.enabled, opts.ownerId]);

  useEffect(() => {
    const onChange = (state: AppStateStatus) => {
      if (state === "background" || state === "inactive") {
        if (timer.current) clearTimeout(timer.current);
        void flush().then((ok) => {
          if (!ok) setSaveState((s) => (s === "error" ? s : "interrupted"));
        });
      }
    };
    const sub = AppState.addEventListener("change", onChange);
    return () => sub.remove();
  }, [flush]);

  useEffect(() => {
    return () => {
      if (timer.current) clearTimeout(timer.current);
    };
  }, []);

  const clearAfterPublish = useCallback(async () => {
    if (!opts.ownerId || !draftIdRef.current) return;
    await deleteSellDraft(opts.ownerId, draftIdRef.current);
    draftIdRef.current = null;
    setDraft(null);
    setRestored(false);
    setSaveState("idle");
  }, [opts.ownerId]);

  const reload = useCallback(async () => {
    if (!opts.ownerId || !draftIdRef.current) return null;
    const fresh = await getSellDraft(opts.ownerId, draftIdRef.current);
    if (fresh) setDraft(fresh);
    return fresh;
  }, [opts.ownerId]);

  return {
    ready,
    draft,
    draftId: draftIdRef.current,
    restored,
    saveState,
    statusKey: stateToKey(saveState),
    error,
    scheduleSave,
    flush,
    clearAfterPublish,
    reload,
    acknowledgeRestored: () => setRestored(false),
  };
}
