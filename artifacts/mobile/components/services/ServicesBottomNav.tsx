import { Feather } from "@expo/vector-icons";
import { useLocalSearchParams, usePathname, useRouter } from "expo-router";
import React from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useAuth } from "@/context/AuthContext";
import { useLanguage } from "@/context/LanguageContext";

const C = {
  green: "#00A86B",
  ink: "#101020",
  muted: "#626877",
  border: "#DFE4E8",
  white: "#FFFFFF",
};

type NavKey = "home" | "bookings" | "myservices" | "safety" | "profile";

const ITEMS: {
  key: NavKey;
  labelKey: string;
  fallback: string;
  icon: React.ComponentProps<typeof Feather>["name"];
}[] = [
  { key: "home", labelKey: "services_tabHome", fallback: "Accueil", icon: "home" },
  { key: "bookings", labelKey: "services_tabBookings", fallback: "Réservations", icon: "calendar" },
  { key: "myservices", labelKey: "services_navMyServices", fallback: "Mes services", icon: "briefcase" },
  { key: "safety", labelKey: "services_tabSafety", fallback: "Sécurité", icon: "shield" },
  { key: "profile", labelKey: "services_navProfile", fallback: "Profil", icon: "user" },
];

function activeKey(pathname: string, tab?: string): NavKey {
  if (pathname.startsWith("/services/my-bookings") || pathname.startsWith("/services/book")) {
    return "bookings";
  }
  if (
    pathname.startsWith("/services/safety") ||
    pathname.startsWith("/services/pins") ||
    pathname.startsWith("/services/incident")
  ) {
    return "safety";
  }
  if (pathname.startsWith("/services/provider")) {
    return tab === "services" ? "myservices" : "profile";
  }
  if (pathname === "/services" || pathname === "/services/") return "home";
  return "home";
}

export function ServicesBottomNav({ forceActive }: { forceActive?: NavKey } = {}) {
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const pathname = usePathname();
  const params = useLocalSearchParams<{ tab?: string }>();
  const { t } = useLanguage();
  const { token, user } = useAuth();
  const current = forceActive || activeKey(pathname, String(params.tab || ""));

  function goOwnerProfile(tab?: "services") {
    if (!token || !user?.id) {
      router.push("/auth/login" as any);
      return;
    }
    const q = tab === "services" ? "?tab=services" : "";
    router.push(`/services/provider/${user.id}${q}` as any);
  }

  function onPress(key: NavKey) {
    switch (key) {
      case "home":
        router.push("/services" as any);
        break;
      case "bookings":
        router.push("/services/my-bookings" as any);
        break;
      case "myservices":
        goOwnerProfile("services");
        break;
      case "safety":
        router.push("/services/safety" as any);
        break;
      case "profile":
        goOwnerProfile();
        break;
    }
  }

  return (
    <View
      style={[styles.wrap, { paddingBottom: Math.max(insets.bottom, 8) }]}
      testID="services-bottom-nav"
    >
      {ITEMS.map((item) => {
        const on = current === item.key;
        return (
          <Pressable
            key={item.key}
            style={styles.item}
            onPress={() => onPress(item.key)}
            accessibilityRole="button"
            accessibilityState={{ selected: on }}
            testID={`services-nav-${item.key}`}
          >
            <Feather name={item.icon} size={22} color={on ? C.green : C.ink} />
            <Text style={[styles.label, on && styles.labelOn]} numberOfLines={1}>
              {t(item.labelKey) || item.fallback}
            </Text>
          </Pressable>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: {
    flexDirection: "row",
    backgroundColor: C.white,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: C.border,
    paddingTop: 8,
    paddingHorizontal: 4,
  },
  item: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    gap: 3,
    minHeight: 44,
  },
  label: { fontSize: 11, fontWeight: "600", color: C.ink },
  labelOn: { color: C.green, fontWeight: "800" },
});
