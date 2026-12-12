/** Flexa Restaurant — design tokens (native). Flexa green identity. */
export const RESTAURANT_COLORS = {
  primary: "#00583B",
  secondary: "#00875A",
  background: "#FFFFFF",
  surface: "#FFFFFF",
  softBackground: "#F5F8F6",
  text: "#101828",
  secondaryText: "#667085",
  border: "#E4E7EC",
  success: "#039855",
  danger: "#D92D20",
  warning: "#F79009",
  white: "#FFFFFF",
  gold: "#EAA400",
};

/** Back-compat theme used by existing restaurant screens. */
export const restaurantTheme = {
  primary: RESTAURANT_COLORS.primary,
  dark: "#003D29",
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
  forestDeep: "#003D29",
  forestDark: "#003D29",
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
