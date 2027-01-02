/**
 * Flexa Chat — conversations + messages against DigitalOcean APIs.
 * Realtime is handled separately via socket.io (/api/socket.io).
 */
import { getApiBase } from "./api";
import { ApiError } from "./request";

export type Conversation = {
  id: number;
  listingId: number | null;
  listingTitle: string;
  listingImage: string | null;
  listingPrice: number;
  listingIsVideoOnly?: boolean;
  restaurantId?: number | null;
  beautyBusinessId?: number | null;
  servicesBusinessId?: number | null;
  autopartsListingId?: number | null;
  autopartsStoreId?: number | null;
  sourceLabel?: string | null;
  otherUserId: number | null;
  otherUserName: string;
  otherUserAvatar: string | null;
  otherUserIsVerified?: boolean;
  conversationType?: string | null;
  myRole?: "buyer" | "seller";
  lastMessage: string | null;
  lastMessageAt: string | null;
  unreadCount: number;
};

export type ChatMessage = {
  id: number;
  conversationId: number;
  senderId: number;
  senderName: string;
  senderAvatar: string | null;
  senderIsAdmin?: boolean;
  content: string;
  messageType: "text" | "image" | "video" | "audio" | string;
  mediaUrl: string | null;
  imageUrl: string | null;
  isRead: boolean;
  isListened?: boolean;
  isDeleted?: boolean;
  clientMessageId?: string | null;
  replyToMessageId?: number | null;
  createdAt: string;
  duplicate?: boolean;
  /** Client-only pending voice upload fields (never persisted by API). */
  localUri?: string | null;
  uploadStatus?: "uploading" | "failed" | null;
  uploadProgress?: number;
  durationMs?: number;
  waveform?: number[];
};

type AuthOpts = { token: string; signal?: AbortSignal };

async function authedFetch(
  path: string,
  opts: AuthOpts & { method?: string; body?: unknown },
): Promise<Response> {
  const headers: Record<string, string> = {
    Accept: "application/json",
    Authorization: `Bearer ${opts.token}`,
  };
  if (opts.body !== undefined) headers["Content-Type"] = "application/json";
  return fetch(`${getApiBase()}${path}`, {
    method: opts.method ?? (opts.body !== undefined ? "POST" : "GET"),
    headers,
    body: opts.body !== undefined ? JSON.stringify(opts.body) : undefined,
    signal: opts.signal,
  });
}

async function readJson(res: Response): Promise<any> {
  try {
    return await res.json();
  } catch {
    return {};
  }
}

export async function fetchConversations(opts: AuthOpts): Promise<Conversation[]> {
  const res = await authedFetch("/conversations", opts);
  const data = await readJson(res);
  if (!res.ok) throw new Error(data.error || `Conversations failed (${res.status})`);
  return Array.isArray(data) ? data : [];
}

export async function fetchUnreadCount(opts: AuthOpts): Promise<number> {
  const res = await authedFetch("/conversations/unread-count", opts);
  const data = await readJson(res);
  if (!res.ok) return 0;
  return Number(data.count ?? 0);
}

export async function createConversation(
  input: { listingId: number; sellerId: number; orderId?: number },
  opts: AuthOpts,
): Promise<Conversation> {
  const res = await authedFetch("/conversations", {
    ...opts,
    method: "POST",
    body: input,
  });
  const data = await readJson(res);
  if (!res.ok) throw new Error(data.error || `Could not start chat (${res.status})`);
  return data as Conversation;
}

export async function fetchMessages(
  conversationId: number,
  opts: AuthOpts,
): Promise<ChatMessage[]> {
  const res = await authedFetch(`/conversations/${conversationId}/messages`, opts);
  const data = await readJson(res);
  if (!res.ok) throw new Error(data.error || `Messages failed (${res.status})`);
  return Array.isArray(data) ? data : [];
}

export async function sendMessage(
  conversationId: number,
  body: {
    content?: string;
    messageType?: "text" | "image" | "video" | "audio";
    mediaUrl?: string;
    imageUrl?: string;
    clientMessageId?: string;
    replyToMessageId?: number;
  },
  opts: AuthOpts,
): Promise<ChatMessage> {
  const res = await authedFetch(`/conversations/${conversationId}/messages`, {
    ...opts,
    method: "POST",
    body: {
      content: body.content ?? "",
      messageType: body.messageType ?? "text",
      mediaUrl: body.mediaUrl,
      imageUrl: body.imageUrl,
      clientMessageId: body.clientMessageId,
      replyToMessageId: body.replyToMessageId,
    },
  });
  const data = await readJson(res);
  if (!res.ok) throw new ApiError(res.status, data.error || `Send failed (${res.status})`, data);
  return data as ChatMessage;
}

export async function markVoiceListened(conversationId: number, messageId: number, opts: AuthOpts): Promise<void> {
  await authedFetch(`/conversations/${conversationId}/messages/${messageId}/listened`, { ...opts, method: "PATCH" });
}

export async function translateMessage(
  messageId: number,
  targetLanguage: string,
  opts: AuthOpts & { aiConsent: "translation-v1" },
): Promise<{ translatedText: string; detectedLanguage?: string } | null> {
  const res = await authedFetch(`/messages/${messageId}/translate`, {
    ...opts,
    method: "POST",
    body: { targetLanguage, aiConsent: opts.aiConsent },
  });
  const data = await readJson(res);
  if (!res.ok) return null;
  if (!data.translatedText) return null;
  return {
    translatedText: String(data.translatedText),
    detectedLanguage: data.detectedLanguage,
  };
}

/** Upload image/audio for chat attachment via existing Wasabi put-proxy flow (with timeout). */
export async function uploadChatImage(
  localUri: string,
  opts: AuthOpts & {
    contentType?: string;
    fileName?: string;
    onProgress?: (p: { loaded: number; total: number; percent: number }) => void;
    timeoutMs?: number;
  },
): Promise<string> {
  // Route through mediaUpload XHR path so hung PUTs cannot spin forever.
  const { uploadLocalFile } = await import("./mediaUpload");
  const result = await uploadLocalFile(localUri, {
    token: opts.token,
    signal: opts.signal,
    contentType: opts.contentType || "image/jpeg",
    fileName: opts.fileName || "chat.jpg",
    onProgress: opts.onProgress,
    timeoutMs: opts.timeoutMs ?? 45_000,
  });
  return result.url;
}

/**
 * Upload a recorded voice note for chat.
 * Always request + PUT as audio/mp4 so Wasabi token and Content-Type stay aligned
 * (legacy audio/m4a labels caused silent PUT mismatches / hung clients waiting forever).
 */
export async function uploadChatAudio(
  localUri: string,
  opts: AuthOpts & {
    contentType?: string;
    fileName?: string;
    onProgress?: (p: { loaded: number; total: number; percent: number }) => void;
    timeoutMs?: number;
  },
): Promise<string> {
  const raw = (opts.contentType || "audio/mp4").split(";")[0].trim().toLowerCase();
  const contentType =
    raw === "audio/m4a" || raw === "audio/x-m4a" || raw === "audio/aac" || raw === "video/mp4"
      ? "audio/mp4"
      : raw || "audio/mp4";
  return uploadChatImage(localUri, {
    ...opts,
    contentType,
    fileName: opts.fileName || `voice-${Date.now()}.m4a`,
    timeoutMs: opts.timeoutMs ?? 60_000,
  });
}

export function formatMessageTime(iso: string | null | undefined): string {
  if (!iso) return "";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  const now = new Date();
  const sameDay =
    d.getFullYear() === now.getFullYear() &&
    d.getMonth() === now.getMonth() &&
    d.getDate() === now.getDate();
  if (sameDay) {
    return d.toLocaleTimeString(undefined, { hour: "2-digit", minute: "2-digit" });
  }
  return d.toLocaleDateString(undefined, { month: "short", day: "numeric" });
}
