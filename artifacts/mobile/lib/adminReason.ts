export const REASON_MIN = 5;
export const REASON_MAX = 450;

export function reasonReady(text: string) {
  const length = text.trim().length;
  return length >= REASON_MIN && length <= REASON_MAX;
}
