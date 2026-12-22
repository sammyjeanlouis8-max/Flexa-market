/**
 * Shared Premium Pro Max primitives for Flexa Restaurant (native).
 * Wired to real restaurant data — no fake production content.
 */
import { Ionicons } from "@expo/vector-icons";
import { Image } from "expo-image";
import React, { useEffect, useState, type ReactNode } from "react";
import { Pressable, StyleSheet, Text, View, type StyleProp, type ViewStyle } from "react-native";
import { C } from "@/lib/restaurantTheme";

export type IconName = React.ComponentProps<typeof Ionicons>["name"];

export function IconButton({
  icon,
  onPress,
  label,
  color = C.primary,
  filled = false,
  disabled = false,
}: {
  icon: IconName;
  onPress: () => void;
  label: string;
  color?: string;
  filled?: boolean;
  disabled?: boolean;
}) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      disabled={disabled}
      onPress={onPress}
      style={({ pressed }) => [
        S.iconButton,
        filled && { backgroundColor: C.primary, borderColor: C.primary },
        { opacity: disabled ? 0.4 : pressed ? 0.7 : 1 },
      ]}
    >
      <Ionicons name={icon} size={20} color={filled ? C.white : color} />
    </Pressable>
  );
}

export function StatusBadge({ active, label }: { active: boolean; label: string }) {
  return (
    <View style={[S.badge, { backgroundColor: active ? C.light : "#F0F1F0" }]}>
      <Ionicons
        name={active ? "checkmark-circle" : "time-outline"}
        size={13}
        color={active ? C.primary : C.muted}
      />
      <Text style={[S.badgeText, { color: active ? C.primary : C.muted }]}>{label}</Text>
    </View>
  );
}

export function FoodImage({
  uri,
  style,
}: {
  uri?: string | null;
  style: StyleProp<ViewStyle> & object;
}) {
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    setFailed(false);
  }, [uri]);

  if (!uri || failed) {
    return (
      <View style={[style, S.imageFallback]}>
        <Ionicons name="restaurant-outline" size={25} color={C.muted} />
      </View>
    );
  }

  return (
    <Image
      source={{ uri }}
      style={style as any}
      contentFit="cover"
      onError={() => setFailed(true)}
    />
  );
}

export function PremiumHeader({
  title,
  subtitle,
  logo,
  onBack,
  right,
}: {
  title: string;
  subtitle?: string;
  logo?: ReactNode;
  onBack: () => void;
  right?: ReactNode;
}) {
  return (
    <View style={S.header}>
      <Pressable accessibilityRole="button" onPress={onBack} style={S.touchTarget}>
        <Ionicons name="arrow-back" size={23} color={C.white} />
      </Pressable>
      {logo}
      <View style={{ flex: 1, minWidth: 0 }}>
        <Text style={S.headerTitle} numberOfLines={1}>
          {title}
        </Text>
        {!!subtitle && (
          <Text style={S.headerSubtitle} numberOfLines={1}>
            {subtitle}
          </Text>
        )}
      </View>
      {right}
    </View>
  );
}

export function RestaurantProfileCard({
  name,
  logoUrl,
  coverUrl,
  onOpenCover,
  address,
  cuisine,
  verified,
  rating,
  reviewCount,
  actions,
}: {
  name: string;
  logoUrl?: string | null;
  coverUrl?: string | null;
  onOpenCover?: () => void;
  address: string;
  cuisine: string;
  verified?: boolean;
  rating: number | null;
  reviewCount: number;
  actions?: ReactNode;
}) {
  return (
    <View style={S.profileCard}>
      {coverUrl && onOpenCover ? (
        <Pressable accessibilityRole="imagebutton" accessibilityLabel={name} onPress={onOpenCover}>
          <FoodImage uri={coverUrl} style={S.cover} />
        </Pressable>
      ) : <FoodImage uri={coverUrl} style={S.cover} />}
      <View style={S.profileBody}>
        <FoodImage uri={logoUrl} style={S.restaurantLogo} />
        <View style={S.profileInfo}>
          <View style={S.inline}>
            <Text style={S.restaurantName} numberOfLines={2}>
              {name}
            </Text>
            {verified ? (
              <Ionicons name="checkmark-circle" color={C.primary} size={19} />
            ) : null}
          </View>
          {!!cuisine && <Text style={S.secondary}>{cuisine}</Text>}
          {!!address && (
            <View style={S.inline}>
              <Ionicons name="location-outline" size={15} color={C.muted} />
              <Text style={[S.secondary, { flex: 1 }]} numberOfLines={2}>
                {address}
              </Text>
            </View>
          )}
          {rating != null && rating > 0 ? (
            <View style={S.inline}>
              <Ionicons name="star" size={16} color={C.gold} />
              <Text style={S.rating}>{rating.toFixed(1)}</Text>
              <Text style={S.secondary}>
                ({reviewCount})
              </Text>
            </View>
          ) : null}
        </View>
        {actions}
      </View>
    </View>
  );
}

export function FlexaMarketLogoMark({ size = 28 }: { size?: number }) {
  return (
    <Image
      source={require("../../../assets/images/flexa-logo-v2.png")}
      style={{ width: size, height: size, borderRadius: 6 }}
      contentFit="contain"
      onError={() => undefined}
    />
  );
}

const S = StyleSheet.create({
  iconButton: {
    width: 42,
    height: 42,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: C.border,
    backgroundColor: C.white,
    alignItems: "center",
    justifyContent: "center",
  },
  badge: {
    flexDirection: "row",
    alignItems: "center",
    gap: 5,
    borderRadius: 999,
    paddingHorizontal: 10,
    paddingVertical: 5,
  },
  badgeText: { fontSize: 12, fontWeight: "700" },
  imageFallback: {
    backgroundColor: C.light,
    alignItems: "center",
    justifyContent: "center",
  },
  header: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    backgroundColor: C.primary,
    paddingHorizontal: 12,
    paddingVertical: 12,
  },
  touchTarget: {
    width: 40,
    height: 40,
    alignItems: "center",
    justifyContent: "center",
  },
  headerTitle: { color: C.white, fontSize: 17, fontWeight: "800" },
  headerSubtitle: { color: "rgba(255,255,255,0.82)", fontSize: 12, marginTop: 1 },
  profileCard: {
    backgroundColor: C.white,
    borderRadius: 18,
    overflow: "hidden",
    borderWidth: 1,
    borderColor: C.border,
    marginBottom: 12,
  },
  cover: { width: "100%", height: 140 },
  profileBody: {
    flexDirection: "row",
    gap: 12,
    padding: 14,
    alignItems: "flex-start",
  },
  restaurantLogo: {
    width: 64,
    height: 64,
    borderRadius: 16,
    marginTop: -36,
    borderWidth: 3,
    borderColor: C.white,
    backgroundColor: C.light,
  },
  profileInfo: { flex: 1, minWidth: 0, gap: 4 },
  inline: { flexDirection: "row", alignItems: "center", gap: 6 },
  restaurantName: { flex: 1, fontSize: 18, fontWeight: "800", color: C.text },
  secondary: { fontSize: 13, color: C.muted, fontWeight: "500" },
  rating: { fontSize: 14, fontWeight: "800", color: C.text },
});
