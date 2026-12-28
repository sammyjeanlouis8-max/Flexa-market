/** Flexa Market premium chat tokens — orange text bubbles + emerald voice. */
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
  /** Voice message premium emerald (#065F46) */
  emerald: "#065F46",
  emeraldDark: "#064E3B",
  emeraldSoft: "#ECFDF5",
  emeraldTrack: "#D1FAE5",
  voiceBubbleMine: "#ECFDF5",
  tickSent: "rgba(255,255,255,0.85)",
  tickRead: "#FFFFFF",
  composerBg: "#FFFFFF",
  inputBg: "#F8FAFC",
  danger: "#DC2626",
  headerBg: "#FFFFFF",
} as const;

export type ChatTheme = typeof chatTheme;
