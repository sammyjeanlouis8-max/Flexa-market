import { Feather } from "@expo/vector-icons";
import { Image } from "expo-image";
import { useRouter } from "expo-router";
import React from "react";
import { Platform, Pressable, StatusBar, StyleSheet, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import colors from "@/constants/colors";
import { useAuth } from "@/context/AuthContext";
import { useCart } from "@/context/CartContext";
import { useNavigationChrome } from "@/context/NavigationContext";
import { resolveAndroidHeaderTopInset } from "@/lib/androidHeaderInset";
import { useScreenText } from "@/hooks/useScreenText";

type Props = {
  title?: string;
  light?: boolean;
  showBrand?: boolean;
  showBack?: boolean;
  /** When set with showBack, called instead of router.back(). */
  onBack?: () => void;
  showMenu?: boolean;
  showBell?: boolean;
  showCart?: boolean;
  showProfile?: boolean;
  rightExtra?: React.ReactNode;
};

/**
 * Top inset for the green chrome — apply once (no outer SafeAreaView).
 * Android: StatusBar.currentHeight is already dp; never divide by PixelRatio.
 * Prefer safe-area top so cutouts clear; floor prevents under-status overlap.
 */
function useHeaderTopInset(): number {
  const insets = useSafeAreaInsets();
  if (Platform.OS === "android") {
    return resolveAndroidHeaderTopInset(insets.top, StatusBar.currentHeight);
  }
  return insets.top;
}

export function AppHeader({
  title,
  light = false,
  showBrand = true,
  showBack = false,
  onBack,
  showMenu = true,
  showBell = true,
  showCart = true,
  // Account lives in bottom tabs / drawer — omit header Profile by default.
  showProfile = false,
  rightExtra,
}: Props) {
  const tr = useScreenText();
  const topInset = useHeaderTopInset();
  const iconColor = light ? colors.flexaGreen : "#FFFFFF";
  const router = useRouter();
  const { token } = useAuth();
  const { count } = useCart();
  const { openDrawer } = useNavigationChrome();

  const handleBack = () => {
    if (onBack) {
      onBack();
      return;
    }
    if (router.canGoBack()) router.back();
    else router.replace("/");
  };

  return (
    <View style={[styles.wrap, light && styles.light, { paddingTop: topInset }]} testID="app-header">
      <StatusBar
        barStyle={light ? "dark-content" : "light-content"}
        backgroundColor={light ? "#fff" : colors.flexaGreen}
        translucent={Platform.OS === "android"}
      />
      <View style={[styles.bar, light && styles.lightBar]}>
        <View style={styles.left}>
          {showBack ? (
            <Pressable
              onPress={handleBack}
              style={styles.iconBtn}
              accessibilityLabel={tr("Go back")}
              testID="app-header-back"
            >
              <Feather name={light ? "chevron-left" : "arrow-left"} size={light ? 25 : 22} color={light ? "#10131A" : "#FFFFFF"} />
            </Pressable>
          ) : showMenu ? (
            <Pressable
              onPress={openDrawer}
              style={styles.iconBtn}
              hitSlop={12}
              accessibilityRole="button"
              accessibilityLabel={tr("Open menu")}
              testID="nav-hamburger"
            >
              <Feather name="menu" size={22} color={iconColor} />
            </Pressable>
          ) : (
            <View style={styles.iconBtn} />
          )}

          {showBrand ? (
            <View style={styles.brand}>
              <Image
                source={require("../../assets/images/flexa-logo-v2.png")}
                style={styles.logo}
                contentFit="contain"
              />
              <View style={{ minWidth: 0, flexShrink: 1 }}>
                <Text style={[styles.brandTitle, light && styles.lightTitle]} numberOfLines={1}>
                  {title || "Flexa Market"}
                </Text>
              </View>
            </View>
          ) : title ? (
            <Text style={[styles.pageTitle, light && styles.lightTitle]} numberOfLines={light ? undefined : 1}>
              {title}
            </Text>
          ) : null}
        </View>

        <View style={styles.right}>
          {rightExtra}
          {showProfile ? (
            <Pressable testID="auto-appheader-7cb0f74f"
              onPress={() => router.push(token ? "/profile" : "/auth/login")}
              style={styles.iconBtn}
              accessibilityLabel={tr("Account")}
            >
              <Feather name="user" size={20} color={iconColor} />
            </Pressable>
          ) : null}
          {showBell ? (
            <Pressable
              onPress={() => router.push(token ? "/notifications" : "/auth/login")}
              style={styles.iconBtn}
              accessibilityLabel={tr("Notifications")}
              testID="nav-bell"
            >
              <Feather name="bell" size={20} color={iconColor} />
            </Pressable>
          ) : null}
          {showCart ? (
            <Pressable
              onPress={() => router.push("/cart")}
              style={styles.iconBtn}
              accessibilityLabel={tr("Cart")}
              testID="nav-cart"
            >
              <Feather name="shopping-cart" size={20} color={iconColor} />
              {count > 0 ? (
                <View style={styles.badge}>
                  <Text style={styles.badgeText}>{count > 99 ? "99+" : String(count)}</Text>
                </View>
              ) : null}
            </Pressable>
          ) : null}
        </View>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  light: { backgroundColor: "#fff" },
  lightBar: { height: "auto", minHeight: 54 },
  lightTitle: { flex: 1, textAlign: "center", color: "#10131A", fontSize: 18, fontWeight: "800" },
  wrap: {
    backgroundColor: colors.flexaGreen,
  },
  // Compact toolbar — matches mobile-web chrome height under the status bar.
  bar: {
    height: 48,
    paddingHorizontal: 6,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 4,
  },
  left: { flexDirection: "row", alignItems: "center", flex: 1, gap: 2, minWidth: 0 },
  right: { flexDirection: "row", alignItems: "center" },
  // Spec: 48×48 touch target; Feather menu icon stays 22dp
  iconBtn: {
    width: 48,
    height: 48,
    borderRadius: 24,
    alignItems: "center",
    justifyContent: "center",
  },
  brand: { flexDirection: "row", alignItems: "center", gap: 6, flexShrink: 1, minWidth: 0 },
  logo: { width: 26, height: 26, borderRadius: 7 },
  brandTitle: {
    color: "#FFFFFF",
    fontSize: 17,
    fontWeight: "800",
    letterSpacing: 0.2,
    maxWidth: 220,
  },
  pageTitle: { color: "#FFFFFF", fontSize: 17, fontWeight: "700", marginLeft: 2, flexShrink: 1 },
  badge: {
    position: "absolute",
    top: 4,
    right: 2,
    minWidth: 16,
    height: 16,
    borderRadius: 8,
    backgroundColor: colors.flexaOrange,
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: 3,
  },
  badgeText: { color: "#FFFFFF", fontSize: 9, fontWeight: "800" },
});
