/**
 * Client-side voice-note durations. The chat API does not persist durationMs,
 * so native bubbles would otherwise show 0:00 after reload / silent poll.
 */
import AsyncStorage from "@react-native-async-storage/async-storage";
import type { ChatMessage } from "./chatApi";

const INDEX_KEY = "flexa.chat.voiceDurations.v1";
const memory = new Map<string, number>();
let loaded = false;
let persistTimer: ReturnType<typeof setTimeout> | null = null;

function keysFor(msg: {
  id?: number;
  clientMessageId?: string | null;
  mediaUrl?: string | null;
  imageUrl?: string | null;
  localUri?: string | null;
}): string[] {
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
    const obj: Record<string, number> = {};
    for (const [k, v] of memory) obj[k] = v;
    void AsyncStorage.setItem(INDEX_KEY, JSON.stringify(obj)).catch(() => {});
  }, 250);
}

export async function loadVoiceDurationCache(): Promise<void> {
  if (loaded) return;
  loaded = true;
  try {
    const raw = await AsyncStorage.getItem(INDEX_KEY);
    if (!raw) return;
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== "object") return;
    for (const [k, v] of Object.entries(parsed)) {
      const n = Number(v);
      if (k && Number.isFinite(n) && n > 0) memory.set(k, n);
    }
  } catch {
    /* cache is best-effort */
  }
}

export function rememberVoiceDuration(
  msg: {
    id?: number;
    clientMessageId?: string | null;
    mediaUrl?: string | null;
    imageUrl?: string | null;
    localUri?: string | null;
  },
  durationMs: number,
): void {
  const ms = Math.max(0, Math.round(Number(durationMs) || 0));
  if (ms < 200) return;
  for (const key of keysFor(msg)) memory.set(key, ms);
  schedulePersist();
}

export function lookupVoiceDuration(msg: {
  id?: number;
  clientMessageId?: string | null;
  mediaUrl?: string | null;
  imageUrl?: string | null;
  localUri?: string | null;
}): number | undefined {
  for (const key of keysFor(msg)) {
    const n = memory.get(key);
    if (n && n > 0) return n;
  }
  return undefined;
}

export function hydrateVoiceDurations(
  rows: ChatMessage[],
  previous?: ChatMessage[] | null,
): ChatMessage[] {
  const prevById = new Map<number, ChatMessage>();
  const prevByCid = new Map<string, ChatMessage>();
  for (const m of previous ?? []) {
    if (m.id) prevById.set(m.id, m);
    if (m.clientMessageId) prevByCid.set(m.clientMessageId, m);
  }
  return rows.map((row) => {
    if (row.messageType !== "audio" && !row.durationMs) return row;
    const prev =
      (row.clientMessageId && prevByCid.get(row.clientMessageId)) ||
      prevById.get(row.id);
    const durationMs =
      (row.durationMs && row.durationMs > 0 ? row.durationMs : 0) ||
      (prev?.durationMs && prev.durationMs > 0 ? prev.durationMs : 0) ||
      lookupVoiceDuration(row) ||
      lookupVoiceDuration(prev ?? {}) ||
      0;
    if (!durationMs) return row;
    rememberVoiceDuration(row, durationMs);
    return {
      ...row,
      durationMs,
      waveform: row.waveform || prev?.waveform,
    };
  });
}
