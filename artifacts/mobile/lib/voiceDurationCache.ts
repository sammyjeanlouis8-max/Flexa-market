/**
 * Client-side voice-note durations. The chat API does not persist durationMs,
 * so native bubbles would otherwise show 0:00 after reload / silent poll.
 */
import AsyncStorage from "@react-native-async-storage/async-storage";
import type { ChatMessage } from "./chatApi";

const INDEX_KEY = "flexa.chat.voiceDurations.v1";
const MAX_ENTRIES = 600;
const memory = new Map<string, number>();
let loading: Promise<void> | null = null;
let persistTimer: ReturnType<typeof setTimeout> | null = null;

type VoiceKey = {
  id?: number;
  clientMessageId?: string | null;
  mediaUrl?: string | null;
  imageUrl?: string | null;
  localUri?: string | null;
};

function keysFor(msg: VoiceKey): string[] {
  const keys: string[] = [];
  if (msg.id && msg.id > 0) keys.push(`id:${msg.id}`);
  if (msg.clientMessageId) keys.push(`cid:${msg.clientMessageId}`);
  const url = msg.mediaUrl || msg.imageUrl || msg.localUri;
  if (url) keys.push(`url:${url}`);
  return keys;
}

function schedulePersist() {
  if (persistTimer) return;
  persistTimer = setTimeout(() => {
    persistTimer = null;
    const entries = [...memory.entries()].slice(-MAX_ENTRIES);
    void AsyncStorage.setItem(INDEX_KEY, JSON.stringify(Object.fromEntries(entries))).catch(() => {});
  }, 400);
}

export function loadVoiceDurationCache(): Promise<void> {
  loading ??= (async () => {
    try {
      const raw = await AsyncStorage.getItem(INDEX_KEY);
      if (!raw) return;
      const parsed = JSON.parse(raw);
      if (!parsed || typeof parsed !== "object") return;
      for (const [k, v] of Object.entries(parsed)) {
        const n = Number(v);
        if (k && Number.isFinite(n) && n > 0 && !memory.has(k)) memory.set(k, n);
      }
    } catch {
      /* cache is best-effort */
    }
  })();
  return loading;
}

export function rememberVoiceDuration(msg: VoiceKey, durationMs: number): void {
  const ms = Math.round(Number(durationMs) || 0);
  if (ms < 200) return;
  let changed = false;
  for (const key of keysFor(msg)) {
    if (memory.get(key) === ms) continue;
    memory.set(key, ms);
    changed = true;
  }
  if (changed) schedulePersist();
}

export function lookupVoiceDuration(msg: VoiceKey): number | undefined {
  for (const key of keysFor(msg)) {
    const n = memory.get(key);
    if (n && n > 0) return n;
  }
  return undefined;
}

export function hydrateVoiceDurations(rows: ChatMessage[], previous?: ChatMessage[] | null): ChatMessage[] {
  if (!rows.some((r) => r.messageType === "audio")) return rows;
  const prevById = new Map<number, ChatMessage>();
  const prevByCid = new Map<string, ChatMessage>();
  for (const m of previous ?? []) {
    if (m.messageType !== "audio") continue;
    prevById.set(m.id, m);
    if (m.clientMessageId) prevByCid.set(m.clientMessageId, m);
  }
  return rows.map((row) => {
    if (row.messageType !== "audio") return row;
    const prev = prevById.get(row.id) || (row.clientMessageId ? prevByCid.get(row.clientMessageId) : undefined);
    const durationMs = row.durationMs || prev?.durationMs || lookupVoiceDuration(row) || 0;
    if (!durationMs) return row;
    rememberVoiceDuration(row, durationMs);
    return row.durationMs === durationMs ? row : { ...row, durationMs };
  });
}
