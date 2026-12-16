/** Flexa Restaurant — design tokens (native). Flexa green identity. */
export const RESTAURANT_COLORS = {
  primary: "#008A36",
  darkGreen: "#005C2D",
  secondary: "#008A36",
  background: "#FFFFFF",
  surface: "#F5F7F6",
  softBackground: "#F5F7F6",
  text: "#111827",
  secondaryText: "#667085",
  border: "#E4E7EC",
  success: "#008A36",
  danger: "#D92D20",
  warning: "#F79009",
  white: "#FFFFFF",
  gold: "#F5C518",
};

/** Back-compat theme used by existing restaurant screens. */
export const restaurantTheme = {
  primary: RESTAURANT_COLORS.primary,
  dark: RESTAURANT_COLORS.darkGreen,
  light: "#E7F8E9",
  white: RESTAURANT_COLORS.white,
  background: RESTAURANT_COLORS.softBackground,
  text: RESTAURANT_COLORS.text,
  muted: RESTAURANT_COLORS.secondaryText,
  border: RESTAURANT_COLORS.border,
  danger: RESTAURANT_COLORS.danger,
  gold: RESTAURANT_COLORS.gold,
  // Back-compat aliases used by older restaurant screens
  forest: RESTAURANT_COLORS.primary,
  forestDeep: RESTAURANT_COLORS.darkGreen,
  forestDark: RESTAURANT_COLORS.darkGreen,
  mintSoft: RESTAURANT_COLORS.softBackground,
  mint: "#E7F8E9",
  accent: RESTAURANT_COLORS.primary,
  yellow: RESTAURANT_COLORS.gold,
  yellowHot: RESTAURANT_COLORS.gold,
  ink: RESTAURANT_COLORS.text,
  line: RESTAURANT_COLORS.border,
  star: RESTAURANT_COLORS.gold,
};

export const C = restaurantTheme;
