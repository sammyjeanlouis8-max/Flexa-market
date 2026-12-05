/** Flexa Market premium chat tokens — orange / white WhatsApp-inspired. */
export const chatTheme = {
  orange: "#F97316",
  orangeDeep: "#EA580C",
  orangeSoft: "#FFEDD5",
  cream: "#FFF8F1",
  creamDeep: "#FFF1E6",
  white: "#FFFFFF",
  ink: "#0F172A",
  muted: "#64748B",
  line: "#E2E8F0",
  bubbleMine: "#F97316",
  bubbleTheirs: "#FFFFFF",
  tickSent: "rgba(255,255,255,0.85)",
  tickRead: "#FFFFFF",
  composerBg: "#FFFFFF",
  inputBg: "#F8FAFC",
  danger: "#DC2626",
  headerBg: "#FFFFFF",
} as const;

export type ChatTheme = typeof chatTheme;
