/** Flexa Wholesale native theme — Flexa green B2B marketplace. */

export const WHOLESALE_COLORS = {
  primary: "#005C40",
  primaryDark: "#004731",
  secondary: "#00875A",
  mint: "#E1F5EB",

  background: "#FFFFFF",
  surface: "#FFFFFF",
  softBackground: "#F5F7F8",

  text: "#101828",
  secondaryText: "#667085",

  border: "#E4E7EC",

  success: "#039855",
  warning: "#F79009",
  danger: "#D92D20",
  likeActive: "#E5484D",

  white: "#FFFFFF",
} as const;

/** Legacy token map used across Wholesale screens — keep keys stable. */
export const wholesaleTheme = {
  forest: WHOLESALE_COLORS.primary,
  forestDeep: WHOLESALE_COLORS.primaryDark,
  forestMid: WHOLESALE_COLORS.secondary,
  mint: WHOLESALE_COLORS.mint,
  mintSoft: WHOLESALE_COLORS.softBackground,
  accent: WHOLESALE_COLORS.primary,
  accentSoft: WHOLESALE_COLORS.mint,
  yellow: WHOLESALE_COLORS.text,
  yellowDeep: WHOLESALE_COLORS.text,
  white: WHOLESALE_COLORS.white,
  ink: WHOLESALE_COLORS.text,
  muted: WHOLESALE_COLORS.secondaryText,
  line: WHOLESALE_COLORS.border,
  danger: WHOLESALE_COLORS.danger,
  warn: WHOLESALE_COLORS.warning,
  verified: WHOLESALE_COLORS.success,
  cardShadow: "transparent",
} as const;

/** Compact primary CTA — fit-content style height for native buttons. */
export const wholesaleBtn = {
  height: 40,
  paddingHorizontal: 16,
  borderRadius: 10,
} as const;
