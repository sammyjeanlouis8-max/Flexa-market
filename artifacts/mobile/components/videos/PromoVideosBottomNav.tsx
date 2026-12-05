/**
 * Promotional Videos bottom nav — matches approved reference:
 * Home · Products · Add Video · Messages · Profile
 * White bar, Flexa green active state, green center Add button.
 */
import { Feather } from "@expo/vector-icons";
import { useRouter } from "expo-router";
import React, { useEffect, useState } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import colors from "@/constants/colors";
import { useAuth } from "@/context/AuthContext";
import { useLanguage } from "@/context/LanguageContext";
import { fetchUnreadCount } from "@/lib/chatApi";

export type PromoNavTab = "home" | "products" | "add" | "messages" | "profile";

type Props = {
  active?: PromoNavTab;
  onAdd?: () => void;
};

export default function PromoVideosBottomNav({ active = "home", onAdd }: Props) {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { token, user } = useAuth();
  const { t } = useLanguage();
  const [unread, setUnread] = useState(0);

  useEffect(() => {
    if (!token) {
      setUnread(0);
      return;
    }
    let cancelled = false;
    void fetchUnreadCount({ token })
      .then((n) => {
        if (!cancelled) setUnread(n);
      })
      .catch(() => {
        if (!cancelled) setUnread(0);
      });
    return () => {
      cancelled = true;
    };
  }, [token]);

  const requireAuth = (next: string) => {
    if (!token) {
      router.push({ pathname: "/auth/login", params: { next } } as any);
      return false;
    }
    return true;
  };

  const goHome = () => router.push("/" as any);
  const goProducts = () => router.push("/(tabs)/search" as any);
  const goMessages = () => {
    if (!requireAuth("/(tabs)/inbox")) return;
    router.push("/(tabs)/inbox" as any);
  };
  const goProfile = () => {
    if (!requireAuth("/(tabs)/account")) return;
    if (user?.id) {
      router.push(`/shop/${user.id}` as any);
      return;
    }
    router.push("/(tabs)/account" as any);
  };
  const goAdd = () => {
    if (onAdd) {
      onAdd();
      return;
    }
    if (!requireAuth("/boost-video")) return;
    router.push("/boost-video" as any);
  };

  const itemColor = (isActive: boolean) => (isActive ? colors.flexaGreen : "#0F172A");

  return (
    <View
      style={[styles.wrap, { paddingBottom: Math.max(insets.bottom, 8) }]}
      testID="promo-videos-bottom-nav"
    >
      <View style={styles.row}>
        <Pressable
          style={styles.item}
          onPress={goHome}
          accessibilityLabel={t("tabHome")}
          testID="nav-promo-home"
        >
          <Feather name="home" size={22} color={itemColor(active === "home")} />
          <Text style={[styles.label, active === "home" && styles.labelActive]}>
            {t("tabHome")}
          </Text>
        </Pressable>

        <Pressable
          style={styles.item}
          onPress={goProducts}
          accessibilityLabel={t("pvProducts")}
          testID="nav-promo-products"
        >
          <Feather name="shopping-bag" size={22} color={itemColor(active === "products")} />
          <Text style={[styles.label, active === "products" && styles.labelActive]}>
            {t("pvProducts")}
          </Text>
        </Pressable>

        <View style={styles.addSlot}>
          <Pressable
            style={styles.addBtn}
            onPress={goAdd}
            accessibilityLabel={t("pvAddVideo")}
            testID="nav-promo-add"
          >
            <Feather name="plus" size={28} color="#FFFFFF" />
          </Pressable>
        </View>

        <Pressable
          style={styles.item}
          onPress={goMessages}
          accessibilityLabel={t("tabMessages")}
          testID="nav-promo-messages"
        >
          <View>
            <Feather name="message-circle" size={22} color={itemColor(active === "messages")} />
            {unread > 0 ? (
              <View style={styles.badge}>
                <Text style={styles.badgeText}>{unread > 99 ? "99+" : String(unread)}</Text>
              </View>
            ) : null}
          </View>
          <Text style={[styles.label, active === "messages" && styles.labelActive]}>
            {t("tabMessages")}
          </Text>
        </Pressable>

        <Pressable
          style={styles.item}
          onPress={goProfile}
          accessibilityLabel={t("tabProfile")}
          testID="nav-promo-profile"
        >
          <Feather name="user" size={22} color={itemColor(active === "profile")} />
          <Text style={[styles.label, active === "profile" && styles.labelActive]}>
            {t("tabProfile")}
          </Text>
        </Pressable>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: {
    backgroundColor: "#FFFFFF",
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: "#E2E8F0",
  },
  row: {
    height: 56,
    flexDirection: "row",
    alignItems: "center",
    paddingHorizontal: 4,
  },
  item: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    gap: 2,
    minHeight: 44,
  },
  label: {
    fontSize: 10,
    fontWeight: "600",
    color: "#0F172A",
  },
  labelActive: {
    color: colors.flexaGreen,
    fontWeight: "800",
  },
  addSlot: {
    width: 64,
    alignItems: "center",
    justifyContent: "center",
  },
  addBtn: {
    width: 52,
    height: 52,
    borderRadius: 26,
    backgroundColor: colors.flexaGreen,
    alignItems: "center",
    justifyContent: "center",
    marginTop: -18,
    shadowColor: "#000",
    shadowOpacity: 0.18,
    shadowRadius: 6,
    shadowOffset: { width: 0, height: 3 },
    elevation: 4,
  },
  badge: {
    position: "absolute",
    top: -6,
    right: -10,
    minWidth: 16,
    height: 16,
    borderRadius: 8,
    backgroundColor: "#EF4444",
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: 3,
  },
  badgeText: { color: "#fff", fontSize: 9, fontWeight: "800" },
});
