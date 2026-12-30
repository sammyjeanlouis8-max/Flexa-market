/**
 * Native auth shell matching marketplace AuthShell:
 * navy brand panel (wordmark + worldwide headline + rotating globe)
 * over a white form card with soft top overlap on phones.
 */
import { DMSans_400Regular, DMSans_500Medium, DMSans_700Bold } from "@expo-google-fonts/dm-sans";
import {
  SpaceGrotesk_500Medium,
  SpaceGrotesk_700Bold,
} from "@expo-google-fonts/space-grotesk";
import { useFonts } from "expo-font";
import { LinearGradient } from "expo-linear-gradient";
import { useFocusEffect, useRouter } from "expo-router";
import React, { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import {
  Image,
  Keyboard,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  useWindowDimensions,
  View,
  type ScrollView,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { KeyboardAwareScrollViewCompat } from "../KeyboardAwareScrollViewCompat";
import { LANGUAGES, useLanguage } from "../../context/LanguageContext";
import { prefetchFlagAtlas } from "../../lib/globeAssetCache";
import AuthGlobe from "./AuthGlobe";
import { useScreenText } from "@/hooks/useScreenText";

export const AUTH = {
  fg: "#0f1b33",
  muted: "#6b7280",
  border: "#e5e7eb",
  accent: "#f97316",
  accentHover: "#ea6c0f",
  white: "#ffffff",
  navyTop: "#071428",
  navyMid: "#0c1c38",
  navyBot: "#081225",
} as const;

type AuthShellProps = {
  title: string;
  subtitle?: string;
  children: ReactNode;
  footer?: ReactNode;
  brandTitle?: string;
  brandSubtitle?: string;
  globeActive?: boolean;
};

export default function AuthShell({
  title,
  subtitle,
  children,
  footer,
  brandTitle,
  brandSubtitle,
  globeActive = true,
}: AuthShellProps) {
  const tr = useScreenText();
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const { lang, t } = useLanguage();
  const resolvedBrandTitle = brandTitle ?? t("auth_brandTitle");
  const resolvedBrandSubtitle = brandSubtitle ?? t("auth_brandSubtitle");
  const { width, height } = useWindowDimensions();
  const isWide = width >= 900;
  const scrollRef = useRef<ScrollView>(null);
  const [keyboardOpen, setKeyboardOpen] = useState(false);
  const [focused, setFocused] = useState(false);

  // A screen can stay mounted under another route for the whole session.
  // Release its GL context and keyboard listeners until the user returns.
  useFocusEffect(useCallback(() => {
    setFocused(true);
    return () => {
      setFocused(false);
      setKeyboardOpen(false);
    };
  }, []));
  // Short phones (e.g. 360×640): tighten hero so Sign In clears the gesture bar on first paint.
  const shortViewport = !isWide && height <= 680;
  // Web CSS: .auth-globe-wrap is 7.75rem (124) below lg; 5.75rem (92) under 360px.
  const globeSize = isWide
    ? 220
    : width < 360
      ? 92
      : shortViewport
        ? 96
        : 124;
  const langMeta = LANGUAGES.find((l) => l.code === lang) ?? LANGUAGES.find((l) => l.code === "en");
  // Short viewports: collapse brand chrome while keyboard is open so fields stay usable.
  const compactBrand = keyboardOpen && !isWide && height < 720;
  const brandBodyMt = isWide ? 56 : shortViewport ? 10 : 28;
  const brandPadBottom = isWide ? 48 : compactBrand ? 10 : shortViewport ? 18 : 28;
  const formPadTop = shortViewport ? 14 : 24;
  // Always clear the Android gesture / home indicator; short phones need a bit more air.
  const formPadBottom =
    Math.max(insets.bottom, shortViewport ? 20 : 16) + (shortViewport ? 16 : 12);
  // Keep a gap below the last subtitle line, including when the keyboard
  // collapses the hero. A fixed 22px overlap covered 4px on short phones.
  const formOverlapY = -Math.min(22, Math.max(0, brandPadBottom - 8));

  const [fontsLoaded] = useFonts({
    SpaceGrotesk_500Medium,
    SpaceGrotesk_700Bold,
    DMSans_400Regular,
    DMSans_500Medium,
    DMSans_700Bold,
  });

  // Warm the flag atlas while the form paints — globe mounts deferred.
  useEffect(() => {
    prefetchFlagAtlas();
  }, []);

  useEffect(() => {
    if (!focused) return;
    let scrollTimer: ReturnType<typeof setTimeout> | undefined;
    const showEvt = Platform.OS === "ios" ? "keyboardWillShow" : "keyboardDidShow";
    const hideEvt = Platform.OS === "ios" ? "keyboardWillHide" : "keyboardDidHide";
    const show = Keyboard.addListener(showEvt, () => {
      setKeyboardOpen(true);
      // Scroll past brand chrome so Create Account / Sign In CTAs clear the keyboard.
      clearTimeout(scrollTimer);
      scrollTimer = setTimeout(() => {
        scrollRef.current?.scrollTo({ y: Math.max(0, globeSize * 0.85), animated: true });
      }, Platform.OS === "android" ? 140 : 80);
    });
    const hide = Keyboard.addListener(hideEvt, () => {
      clearTimeout(scrollTimer);
      setKeyboardOpen(false);
    });
    return () => {
      clearTimeout(scrollTimer);
      show.remove();
      hide.remove();
    };
  }, [focused, globeSize]);

  const titleFont = fontsLoaded ? "SpaceGrotesk_700Bold" : undefined;
  const bodyFont = fontsLoaded ? "DMSans_400Regular" : undefined;
  const bodyMedium = fontsLoaded ? "DMSans_500Medium" : undefined;
  const bodyBold = fontsLoaded ? "DMSans_700Bold" : undefined;

  return (
    <View style={[styles.root, { minHeight: height }]}>
      <KeyboardAvoidingView
        style={styles.flex}
        behavior={Platform.OS === "ios" ? "padding" : undefined}
        keyboardVerticalOffset={0}
      >
        <KeyboardAwareScrollViewCompat
          ref={scrollRef}
          bounces={false}
          bottomOffset={48}
          contentContainerStyle={styles.scrollContent}
          showsVerticalScrollIndicator={false}
          testID="auth-shell-scroll"
        >
          <View style={[styles.grid, isWide && styles.gridWide]}>
            <LinearGradient
              colors={[AUTH.navyTop, AUTH.navyMid, AUTH.navyBot]}
              start={{ x: 0.1, y: 0 }}
              end={{ x: 0.9, y: 1 }}
              style={[
                styles.brandPanel,
                {
                  // Web: pt-[calc(0.85rem+safe)] pb-7 (28); tighter on short phones.
                  paddingTop: Math.max(insets.top, 12) + (shortViewport ? 0 : 2),
                  paddingBottom: brandPadBottom,
                },
                isWide && styles.brandPanelWide,
              ]}
            >
              {/* Subtle starfield dots — matches web atmosphere without glow */}
              <View pointerEvents="none" style={styles.stars}>
                {[
                  [12, 28],
                  [28, 62],
                  [48, 18],
                  [66, 54],
                  [78, 34],
                  [18, 78],
                ].map(([x, y], i) => (
                  <View
                    key={i}
                    style={[
                      styles.star,
                      {
                        left: `${x}%` as any,
                        top: `${y}%` as any,
                        opacity: 0.12 - i * 0.01,
                      },
                    ]}
                  />
                ))}
              </View>

              <View style={styles.brandTopRow}>
                <View style={styles.logoRow}>
                  <Image
                    source={require("../../assets/images/flexa-logo-v2.png")}
                    style={styles.logo}
                    accessibilityLabel="Flexa Market"
                  />
                  <Text style={[styles.wordmark, titleFont ? { fontFamily: titleFont } : null]}>
                    Flexa Market
                  </Text>
                </View>
                {!isWide ? (
                  <Pressable
                    testID="auth-language"
                    accessibilityRole="button"
                    accessibilityLabel={tr("Language")}
                    onPress={() => router.push("/language-picker")}
                    style={styles.langChip}
                    hitSlop={8}
                  >
                    <Text style={styles.langFlag}>{langMeta?.flag ?? "🇺🇸"}</Text>
                  </Pressable>
                ) : null}
              </View>

              {!compactBrand ? (
                <View
                  style={[
                    styles.brandBody,
                    { marginTop: brandBodyMt },
                    // Web: items-end + globe self-center → center globe beside copy (not below it).
                    !isWide && { alignItems: "center" },
                    isWide && styles.brandBodyWide,
                  ]}
                >
                  <View style={[styles.brandCopy, shortViewport && { paddingBottom: 0 }]}>
                    <Text
                      style={[
                        styles.brandTitle,
                        titleFont ? { fontFamily: titleFont } : null,
                        width < 360 && { fontSize: 21.6 },
                        shortViewport && { fontSize: 22, lineHeight: 26 },
                      ]}
                    >
                      {resolvedBrandTitle}
                    </Text>
                    <Text
                      style={[
                        styles.brandSubtitle,
                        bodyFont ? { fontFamily: bodyFont } : null,
                        shortViewport && { marginTop: 6, lineHeight: 17, fontSize: 12 },
                      ]}
                    >
                      {resolvedBrandSubtitle}
                    </Text>
                  </View>
                  {focused ? (
                    <AuthGlobe size={globeSize} active={globeActive && !keyboardOpen} deferMount />
                  ) : (
                    <View style={{ width: globeSize, height: globeSize }} />
                  )}
                </View>
              ) : null}
            </LinearGradient>

            <View
              style={[
                styles.formPanel,
                !isWide && styles.formOverlap,
                !isWide && { marginTop: formOverlapY, paddingTop: formPadTop },
                {
                  paddingBottom: formPadBottom,
                },
                isWide && styles.formPanelWide,
              ]}
            >
              <View style={styles.formInner}>
                <Text
                  style={[
                    styles.formTitle,
                    titleFont ? { fontFamily: titleFont } : null,
                    shortViewport && { fontSize: 24 },
                  ]}
                >
                  {title}
                </Text>
                {subtitle ? (
                  <Text
                    style={[
                      styles.formSubtitle,
                      bodyFont ? { fontFamily: bodyFont } : null,
                      shortViewport && { marginTop: 4, lineHeight: 20 },
                    ]}
                  >
                    {subtitle}
                  </Text>
                ) : null}

                <View style={[styles.formSurface, shortViewport && { marginTop: 12, gap: 12 }]}>
                  {children}
                </View>

                {footer ? (
                  <View style={[styles.footer, shortViewport && { marginTop: 14, gap: 8 }]}>
                    {typeof footer === "string" ? (
                      <Text
                        style={[
                          styles.footerText,
                          bodyFont ? { fontFamily: bodyFont } : null,
                        ]}
                      >
                        {footer}
                      </Text>
                    ) : (
                      footer
                    )}
                  </View>
                ) : null}
              </View>
            </View>
          </View>
        </KeyboardAwareScrollViewCompat>
      </KeyboardAvoidingView>

      {/* Expose font family helpers via context-free statics for child screens */}
      <View style={styles.fontProbe} accessibilityElementsHidden>
        <Text style={{ fontFamily: bodyMedium }} />
        <Text style={{ fontFamily: bodyBold }} />
      </View>
    </View>
  );
}

type AuthPrimaryButtonProps = {
  title: string;
  onPress: () => void;
  disabled?: boolean;
  loading?: boolean;
  testID?: string;
};

export function AuthPrimaryButton({
  title,
  onPress,
  disabled,
  loading,
  testID,
}: AuthPrimaryButtonProps) {
  return (
    <Pressable
      testID={testID}
      accessibilityRole="button"
      disabled={disabled || loading}
      onPress={onPress}
      style={({ pressed }) => [
        styles.cta,
        (disabled || loading) && styles.ctaDisabled,
        pressed && !disabled && !loading && styles.ctaPressed,
      ]}
    >
      <Text style={styles.ctaText}>{loading ? "…" : title}</Text>
    </Pressable>
  );
}

export function AuthLink({
  label,
  onPress,
  testID,
}: {
  label: string;
  onPress: () => void;
  testID?: string;
}) {
  return (
    <Pressable
      testID={testID}
      accessibilityRole="link"
      onPress={onPress}
      hitSlop={8}
    >
      <Text style={styles.link}>{label}</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
    backgroundColor: AUTH.white,
  },
  flex: { flex: 1 },
  scrollContent: {
    flexGrow: 1,
  },
  grid: {
    flexGrow: 1,
  },
  gridWide: {
    flexDirection: "row",
    minHeight: "100%",
  },
  brandPanel: {
    paddingHorizontal: 20,
    overflow: "hidden",
  },
  brandPanelWide: {
    flex: 1,
    justifyContent: "center",
    paddingHorizontal: 48,
  },
  stars: {
    ...StyleSheet.absoluteFillObject,
  },
  star: {
    position: "absolute",
    width: 2,
    height: 2,
    borderRadius: 1,
    backgroundColor: "rgba(125, 211, 252, 1)",
  },
  brandTopRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
  },
  logoRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    minWidth: 0,
  },
  logo: {
    width: 36,
    height: 36,
    borderRadius: 10,
  },
  wordmark: {
    color: AUTH.white,
    fontSize: 13,
    fontWeight: "700",
    letterSpacing: 1.8,
    textTransform: "uppercase",
  },
  brandBody: {
    // marginTop applied inline (28 default / tighter on short viewports)
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
  },
  brandBodyWide: {
    marginTop: 56,
    alignItems: "center",
    gap: 20,
  },
  brandCopy: {
    flex: 1,
    minWidth: 0,
    paddingBottom: 2,
  },
  brandTitle: {
    color: AUTH.white,
    fontSize: 26.4,
    fontWeight: "700",
    lineHeight: 30.4,
    letterSpacing: -0.4,
  },
  brandSubtitle: {
    marginTop: 10,
    color: "rgba(255,255,255,0.75)",
    fontSize: 13,
    lineHeight: 21,
    maxWidth: 280,
  },
  langChip: {
    width: 36,
    height: 36,
    borderRadius: 999,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: "rgba(255,255,255,0.1)",
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: "rgba(255,255,255,0.15)",
  },
  langFlag: {
    fontSize: 18,
  },
  formPanel: {
    backgroundColor: AUTH.white,
    paddingHorizontal: 20,
    paddingTop: 24,
  },
  formOverlap: {
    // Web: margin-top -1.35rem ≈ -21.6
    marginTop: -22,
    borderTopLeftRadius: 28,
    borderTopRightRadius: 28,
    shadowColor: "#071428",
    shadowOpacity: 0.18,
    shadowRadius: 18,
    shadowOffset: { width: 0, height: -8 },
    elevation: 8,
  },
  formPanelWide: {
    flex: 1,
    justifyContent: "center",
    marginTop: 0,
    borderTopLeftRadius: 0,
    borderTopRightRadius: 0,
    paddingHorizontal: 40,
    elevation: 0,
    shadowOpacity: 0,
  },
  formInner: {
    width: "100%",
    maxWidth: 440,
    alignSelf: "center",
  },
  formTitle: {
    color: AUTH.fg,
    // Web: text-[1.7rem] ≈ 27.2
    fontSize: 27,
    fontWeight: "700",
    letterSpacing: -0.4,
  },
  formSubtitle: {
    marginTop: 6,
    color: AUTH.muted,
    fontSize: 14,
    lineHeight: 23,
  },
  formSurface: {
    marginTop: 20,
    // Web form space-y-4 ≈ 16
    gap: 16,
  },
  footer: {
    marginTop: 20,
    alignItems: "center",
    gap: 10,
  },
  footerText: {
    color: AUTH.muted,
    fontSize: 14,
    textAlign: "center",
  },
  cta: {
    height: 52,
    borderRadius: 999,
    backgroundColor: AUTH.accent,
    alignItems: "center",
    justifyContent: "center",
    shadowColor: AUTH.accent,
    shadowOpacity: 0.35,
    shadowRadius: 14,
    shadowOffset: { width: 0, height: 10 },
    elevation: 4,
  },
  ctaPressed: {
    backgroundColor: AUTH.accentHover,
    transform: [{ scale: 0.985 }],
  },
  ctaDisabled: {
    opacity: 0.6,
  },
  ctaText: {
    color: AUTH.white,
    fontSize: 15,
    fontWeight: "700",
    letterSpacing: 0.3,
  },
  link: {
    color: AUTH.accent,
    fontSize: 14,
    fontWeight: "700",
  },
  fontProbe: {
    width: 0,
    height: 0,
    opacity: 0,
    position: "absolute",
  },
});
