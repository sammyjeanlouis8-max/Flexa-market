// Keep customer instructions out of URLs, analytics and persistent storage.
let pending: { userId: number; conversationId: number; text: string; expires: number } | undefined;

export function stageServiceDraft(userId: number, conversationId: number, text: string) {
  pending = text.trim() ? { userId, conversationId, text: text.trim(), expires: Date.now() + 30000 } : undefined;
}

export function takeServiceDraft(userId: number, conversationId: number) {
  if (!pending || pending.conversationId !== conversationId) return "";
  const draft = pending;
  pending = undefined;
  return draft.userId === userId && draft.expires > Date.now() ? draft.text : "";
}
