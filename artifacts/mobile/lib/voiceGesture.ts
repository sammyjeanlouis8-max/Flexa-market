/** Pure rules for hold-to-record voice notes. */

export const VOICE_MIN_MS = 1000;
export const VOICE_MAX_MS = 15 * 60_000;
export const VOICE_SLIDE_CANCEL_PX = 110;
export const VOICE_SLIDE_LOCK_PX = 80;

export type VoiceDrag = {
  dx: number;
  dy: number;
  cancelProgress: number;
  lockProgress: number;
  action: "none" | "cancel" | "lock";
};

/** Lock the drag to its dominant axis so a diagonal move cannot do both. */
export function resolveVoiceDrag(rawDx: number, rawDy: number): VoiceDrag {
  const left = Math.max(0, -rawDx);
  const up = Math.max(0, -rawDy);
  const horizontal = left >= up;
  const dx = horizontal ? -left : 0;
  const dy = horizontal ? 0 : -up;
  const cancelProgress = Math.min(1, -dx / VOICE_SLIDE_CANCEL_PX);
  const lockProgress = Math.min(1, -dy / VOICE_SLIDE_LOCK_PX);
  const action = cancelProgress >= 1 ? "cancel" : lockProgress >= 1 ? "lock" : "none";
  return { dx: Math.max(dx, -VOICE_SLIDE_CANCEL_PX), dy: Math.max(dy, -VOICE_SLIDE_LOCK_PX), cancelProgress, lockProgress, action };
}

export function formatVoiceDuration(ms?: number | null): string {
  const value = Number(ms) || 0;
  if (value <= 0) return "0:00";
  const s = Math.floor(value / 1000);
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
}

type VoiceRow = {
  id: number;
  senderId: number;
  messageType: string;
  mediaUrl?: string | null;
  isDeleted?: boolean;
  uploadStatus?: string | null;
};

/** Next consecutive voice note from the same sender, for continuous playback. */
export function nextVoiceNote<T extends VoiceRow>(rows: readonly T[], currentId: number): T | null {
  const idx = rows.findIndex((r) => r.id === currentId);
  if (idx < 0) return null;
  const current = rows[idx];
  const next = rows[idx + 1];
  if (!next || next.messageType !== "audio" || next.isDeleted || !next.mediaUrl || next.uploadStatus) return null;
  return next.senderId === current.senderId ? next : null;
}

export type VoiceTake = { uri: string; durationMs: number };

export type VoiceSessionState = "idle" | "starting" | "holding" | "locked" | "paused" | "finishing";

export type VoiceSessionDeps<T extends VoiceTake> = {
  /** Resolve false when permission was just requested or denied; recording then does not start. */
  prepare: () => Promise<boolean>;
  start: () => Promise<void>;
  stop: () => Promise<T | null>;
  cancel: () => Promise<void>;
  pause: () => Promise<boolean>;
  resume: () => Promise<boolean>;
  onState: (state: VoiceSessionState) => void;
  onSend: (take: T) => void;
  onPreview: (take: T) => void;
  onTooShort: () => void;
  onError: (error: unknown) => void;
  now?: () => number;
};

/**
 * Serializes hold / release / lock / cancel so a release that lands while the
 * microphone is still starting can never leave a stray recording behind.
 */
export function createVoiceSession<T extends VoiceTake>(deps: VoiceSessionDeps<T>) {
  const now = deps.now ?? Date.now;
  let state: VoiceSessionState = "idle";
  let pressedAt = 0;
  type Pending = "release" | "cancel" | "lock" | "interrupt" | null;
  const queue: { pending: Pending } = { pending: null };
  const readPending = (): Pending => queue.pending;
  let disposed = false;

  const set = (next: VoiceSessionState) => {
    state = next;
    if (!disposed) deps.onState(next);
  };

  const finish = async (mode: "send" | "preview" | "cancel", tooShort = false) => {
    if (state !== "holding" && state !== "locked" && state !== "paused") return;
    set("finishing");
    try {
      if (mode === "cancel") {
        await deps.cancel();
        if (tooShort && !disposed) deps.onTooShort();
        return;
      }
      const take = await deps.stop();
      if (disposed) return;
      if (!take || take.durationMs < VOICE_MIN_MS) {
        if (mode === "send") deps.onTooShort();
        return;
      }
      if (mode === "send") deps.onSend(take);
      else deps.onPreview(take);
    } catch (e) {
      await deps.cancel().catch(() => {});
      if (!disposed) deps.onError(e);
    } finally {
      set("idle");
    }
  };

  const release = async () => {
    if (state === "starting") {
      queue.pending ??= "release";
      return;
    }
    if (state !== "holding") return;
    if (now() - pressedAt < VOICE_MIN_MS) return finish("cancel", true);
    return finish("send");
  };

  const cancel = async () => {
    if (state === "starting") {
      queue.pending = "cancel";
      return;
    }
    return finish("cancel");
  };

  const lock = () => {
    if (state === "starting") {
      queue.pending ??= "lock";
      return;
    }
    if (state === "holding") set("locked");
  };

  const interrupt = async () => {
    if (state === "starting") {
      queue.pending = "interrupt";
      return;
    }
    return finish("preview");
  };

  const press = async (opts: { locked?: boolean } = {}) => {
    if (state !== "idle" || disposed) return;
    pressedAt = now();
    queue.pending = opts.locked ? "lock" : null;
    set("starting");
    try {
      const ready = await deps.prepare();
      if (!ready || disposed) {
        queue.pending = null;
        set("idle");
        return;
      }
      const early = readPending();
      if (early === "release" || early === "cancel" || early === "interrupt") {
        const hint = early === "release";
        queue.pending = null;
        set("idle");
        if (hint) deps.onTooShort();
        return;
      }
      await deps.start();
    } catch (e) {
      queue.pending = null;
      await deps.cancel().catch(() => {});
      set("idle");
      if (!disposed) deps.onError(e);
      return;
    }
    if (disposed) {
      await deps.cancel().catch(() => {});
      return;
    }
    const next = readPending();
    queue.pending = null;
    set("holding");
    if (next === "release") await release();
    else if (next === "cancel") await cancel();
    else if (next === "lock") lock();
    else if (next === "interrupt") await interrupt();
  };

  const togglePause = async () => {
    if (state === "locked") {
      const ok = await deps.pause().catch(() => false);
      if (state !== "locked") return;
      if (ok) set("paused");
      else await finish("preview");
    } else if (state === "paused") {
      const ok = await deps.resume().catch(() => false);
      if (state !== "paused") return;
      if (ok) set("locked");
      else await finish("preview");
    }
  };

  return {
    get state() {
      return state;
    },
    press,
    release,
    cancel,
    lock,
    interrupt,
    togglePause,
    send: () => finish("send"),
    attach: () => {
      disposed = false;
    },
    dispose: () => {
      disposed = true;
      if (state !== "idle") void deps.cancel().catch(() => {});
      state = "idle";
    },
  };
}
