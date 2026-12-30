import { Feather } from "@expo/vector-icons";
import { Image } from "expo-image";
import React from "react";
import {
  type ImageSourcePropType,
  Pressable,
  StyleSheet,
  Text,
  View,
} from "react-native";
import { chatTheme as T } from "./chatTheme";
import { useScreenText } from "@/hooks/useScreenText";

type Props = {
  title: string;
  subtitle?: string | null;
  avatarUrl?: string | null;
  /** Prefer this when available (local Message System logo, etc.). */
  avatarSource?: ImageSourcePropType | null;
  onBack: () => void;
  onOpenProduct?: (() => void) | null;
  onMore?: () => void;
  testIDPrefix?: string;
  /** Optional override — keeps FINAL QA catalog auto-ids from main. */
  backTestID?: string;
  productTestID?: string;
};

export function ChatHeader({
  title,
  subtitle,
  avatarUrl,
  avatarSource,
  onBack,
  onOpenProduct,
  onMore,
  testIDPrefix = "chat",
  backTestID,
  productTestID,
}: Props) {
  const tr = useScreenText();
  const source = avatarSource ?? (avatarUrl ? { uri: avatarUrl } : null);

  return (
    <View style={styles.bar}>
      <Pressable
        testID={backTestID || `${testIDPrefix}-back`}
        accessibilityRole="button"
        accessibilityLabel={tr("Back")}
        style={styles.iconBtn}
        onPress={onBack}
        hitSlop={8}
      >
        <Feather name="arrow-left" size={22} color={T.ink} />
      </Pressable>

      <View style={styles.avatarWrap} testID={`${testIDPrefix}-avatar`}>
        {source ? (
          <Image source={source} style={styles.avatar} contentFit="cover" />
        ) : (
          <View style={[styles.avatar, styles.avatarFallback]}>
            <Text style={styles.avatarLetter}>{title.trim().charAt(0).toUpperCase() || "?"}</Text>
          </View>
        )}
      </View>

      <View style={styles.meta}>
        <Text style={styles.title} numberOfLines={1}>
          {title}
        </Text>
        {subtitle ? (
          <Text style={styles.subtitle} numberOfLines={1}>
            {subtitle}
          </Text>
        ) : null}
      </View>

      <View style={styles.rightActions}>
        {onOpenProduct ? (
          <Pressable
            testID={productTestID || `${testIDPrefix}-product`}
            accessibilityRole="button"
            accessibilityLabel={tr("Open product")}
            style={styles.iconBtn}
            onPress={onOpenProduct}
            hitSlop={8}
          >
            <Feather name="shopping-bag" size={18} color={T.orange} />
          </Pressable>
        ) : null}
        {onMore ? (
          <Pressable
            testID="chat-more"
            accessibilityRole="button"
            accessibilityLabel={tr("More options")}
            style={styles.iconBtn}
            onPress={onMore}
            hitSlop={8}
          >
            <Feather name="more-vertical" size={20} color={T.ink} />
          </Pressable>
        ) : !onOpenProduct ? (
          <View style={{ width: 40 }} />
        ) : null}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  bar: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    paddingHorizontal: 8,
    paddingVertical: 8,
    backgroundColor: T.headerBg,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: T.line,
  },
  iconBtn: {
    width: 40,
    height: 40,
    borderRadius: 20,
    alignItems: "center",
    justifyContent: "center",
  },
  avatarWrap: { marginRight: 2 },
  avatar: {
    width: 38,
    height: 38,
    borderRadius: 19,
    backgroundColor: T.orangeSoft,
  },
  avatarFallback: {
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: T.orange,
  },
  avatarLetter: { color: T.white, fontWeight: "800", fontSize: 15 },
  meta: { flex: 1, minWidth: 0 },
  rightActions: { flexDirection: "row", alignItems: "center" },
  title: { fontSize: 16, fontWeight: "800", color: T.ink },
  subtitle: { fontSize: 12, color: T.orange, fontWeight: "600", marginTop: 1 },
});
