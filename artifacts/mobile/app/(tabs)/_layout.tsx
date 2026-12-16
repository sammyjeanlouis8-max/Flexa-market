import { useMusicEnabled } from "@/lib/musicFeature";
import { Feather } from "@expo/vector-icons";
import { Tabs } from "expo-router";
import React, { useEffect, useMemo, useState } from "react";
import { Dimensions, Text, View } from "react-native";
import colors from "@/constants/colors";
import { useAuth } from "@/context/AuthContext";
import { useLanguage } from "@/context/LanguageContext";
import {
  TAB_BAR_CONTENT_HEIGHT,
  TAB_BAR_TOP_PAD,
  useBottomSafeInset,
} from "@/hooks/useTabContentInsets";
import { fetchUnreadCount } from "@/lib/chatApi";

const NARROW = Dimensions.get("window").width < 360;

function TabLabel({ label, color }: { label: string; color: string }) {
  return (
    <Text
      style={{
        color,
        fontSize: NARROW ? 9 : 10,
        fontWeight: "700",
        textAlign: "center",
        maxWidth: NARROW ? 64 : 72,
      }}
      numberOfLines={1}
      adjustsFontSizeToFit
      minimumFontScale={0.75}
    >
      {label}
    </Text>
  );
}

export default function TabLayout() {
  const enabled = useMusicEnabled();
  const { token } = useAuth();
  const { t } = useLanguage();
  const [unread, setUnread] = useState(0);

  // Safe-area applied once via tabBarStyle — never double-count with Tabs insets.
  const tabBarPaddingBottom = useBottomSafeInset();
  const tabBarHeight = TAB_BAR_CONTENT_HEIGHT + TAB_BAR_TOP_PAD + tabBarPaddingBottom;

  const tabBarStyle = useMemo(
    () => ({
      backgroundColor: "#FFFFFF",
      borderTopColor: "#E2E8F0",
      borderTopWidth: 1,
      height: tabBarHeight,
      paddingTop: TAB_BAR_TOP_PAD,
      paddingBottom: tabBarPaddingBottom,
    }),
    [tabBarHeight, tabBarPaddingBottom],
  );

  useEffect(() => {
    if (!token) {
      setUnread(0);
      return;
    }
    let cancelled = false;
    const tick = async () => {
      try {
        const n = await fetchUnreadCount({ token });
        if (!cancelled) setUnread(n);
      } catch {
        /* keep previous badge */
      }
    };
    void tick();
    const id = setInterval(tick, 30000);
    return () => {
      cancelled = true;
      clearInterval(id);
    };
  }, [token]);

  return (
    <Tabs
      safeAreaInsets={{ bottom: 0 }}
      screenOptions={{
        headerShown: false,
        tabBarActiveTintColor: colors.flexaGreen,
        tabBarInactiveTintColor: "#94A3B8",
        tabBarStyle,
        tabBarAllowFontScaling: false,
        tabBarItemStyle: { paddingVertical: 2 },
      }}
    >
      <Tabs.Screen
        name="index"
        options={{
          title: t("tabHome"),
          tabBarLabel: ({ color }) => <TabLabel label={t("tabHome")} color={color} />,
          tabBarIcon: ({ color, size }) => <Feather name="home" color={color} size={size} />,
        }}
      />
      <Tabs.Screen
        name="search"
        options={{
          title: t("tabCategories"),
          tabBarLabel: ({ color }) => <TabLabel label={t("tabCategories")} color={color} />,
          tabBarIcon: ({ color, size }) => <Feather name="grid" color={color} size={size} />,
        }}
      />
      <Tabs.Screen
        name="inbox"
        options={{
          title: t("tabMessages"),
          tabBarLabel: ({ color }) => <TabLabel label={t("tabMessages")} color={color} />,
          tabBarBadge: unread > 0 ? (unread > 99 ? "99+" : unread) : undefined,
          tabBarBadgeStyle: {
            backgroundColor: colors.flexaOrange,
            color: "#FFFFFF",
            fontSize: 10,
            fontWeight: "800",
          },
          tabBarIcon: ({ color, size }) => (
            <View>
              <Feather name="message-circle" color={color} size={size} />
            </View>
          ),
        }}
      />
      <Tabs.Protected guard={enabled}>
      <Tabs.Screen
        name="music"
        options={{
          title: t("tabMusic"),
          // Music owns its chrome — hide Market tabs while Music is focused.
          tabBarStyle: { display: "none" },
          tabBarLabel: ({ color }) => <TabLabel label={t("tabMusic")} color={color} />,
          tabBarIcon: ({ color, size }) => <Feather name="music" color={color} size={size} />,
        }}
      />
      </Tabs.Protected>
      <Tabs.Screen
        name="profile"
        options={{
          title: t("tabAccount"),
          tabBarLabel: ({ color }) => <TabLabel label={t("tabAccount")} color={color} />,
          tabBarIcon: ({ color, size }) => <Feather name="user" color={color} size={size} />,
        }}
      />
      {/* Cart + Sell stay reachable from header / drawer — not bottom tabs. */}
      <Tabs.Screen name="cart" options={{ href: null, title: t("tabCart") }} />
      <Tabs.Screen name="sell" options={{ href: null, title: t("tabSell") }} />
    </Tabs>
  );
}
