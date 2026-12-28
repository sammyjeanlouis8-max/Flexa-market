export type VoiceGestureAction = "cancel" | "lock" | "hold";
export function classifyVoiceDrag(dx: number, dy: number): VoiceGestureAction {
  if (dx <= -75 && Math.abs(dx) >= Math.abs(dy)) return "cancel";
  if (dy <= -65 && Math.abs(dy) > Math.abs(dx)) return "lock";
  return "hold";
}
export function voiceReleaseAction(heldMs: number): "lock" | "send" {
  return heldMs < 250 ? "lock" : "send";
}
