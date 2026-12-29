import { Feather } from "@expo/vector-icons";
import { Image } from "expo-image";
import React from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { useGigFavorites } from "@/components/services/GigFavorites";
import { useLanguage } from "@/context/LanguageContext";
import { useScreenText } from "@/hooks/useScreenText";

const C = {
  green: "#00583B",
  ink: "#101020",
  muted: "#626877",
  border: "#DFE4E8",
  white: "#FFFFFF",
  soft: "#F7FAF8",
};

export type ServicesFeedCardProps = {
  id: string | number;
  title: string;
  imageUrl?: string | null;
  /** Full price string already formatted (e.g. "50,00 $ US") */
  formattedPrice?: string | null;
  providerName?: string | null;
  providerAvatarUrl?: string | null;
  location?: string | null;
  rating?: number | null;
  reviewCount?: number | null;
  verified?: boolean;
  /** When true, omit provider header row (owner profile services list). */
  hideProviderHeader?: boolean;
  /** Full-width card (homepage single column). Ignored when width set for grids. */
  width?: number;
  onOpen: () => void;
  onProviderPress?: () => void;
  digitalFavoriteId?: number;
  /** Owner management menu (overflow) */
  onMenu?: () => void;
  /** Owner: visible Edit on the post */
  onEdit?: () => void;
  /** Owner: visible Delete on the post */
  onDelete?: () => void;
  testID?: string;
};

/**
 * Reference feed card: provider row → landscape cover → title → À partir de / price.
 */
export function ServicesFeedCard({
  id,
  title,
  imageUrl,
  formattedPrice,
  providerName,
  providerAvatarUrl,
  location,
  hideProviderHeader = false,
  width,
  onOpen,
  onProviderPress,
  digitalFavoriteId,
  onMenu,
  onEdit,
  onDelete,
  testID,
}: ServicesFeedCardProps) {
  const tr = useScreenText();
  const hasOwnerActions = !!(onEdit || onDelete || onMenu);
  const { t } = useLanguage();
  const { favorites, toggleFavorite } = useGigFavorites();
  const uri = imageUrl?.trim() || undefined;
  const avatar = providerAvatarUrl?.trim() || undefined;
  const initials = (providerName || "?").slice(0, 2).toUpperCase();
  const favorited = digitalFavoriteId != null ? !!favorites[digitalFavoriteId] : false;
  const compact = width != null;

  return (
    <Pressable
      style={[styles.card, width != null ? { width } : styles.cardFull]}
      onPress={onOpen}
      accessibilityRole="button"
      accessibilityLabel={title}
      testID={testID || `services-feed-card-${id}`}
    >
      {!hideProviderHeader ? (
        <View style={styles.providerRow}>
          <Pressable
            style={styles.providerLeft}
            onPress={(e) => {
              e.stopPropagation?.();
              (onProviderPress || onOpen)();
            }}
            hitSlop={4}
          >
            {avatar ? (
              <Image source={{ uri: avatar }} style={styles.avatar} contentFit="cover" />
            ) : (
              <View style={[styles.avatar, styles.avatarFallback]}>
                <Text style={styles.initials}>{initials}</Text>
              </View>
            )}
            <View style={styles.providerMeta}>
              <Text style={styles.providerName} numberOfLines={1}>
                {providerName || "—"}
              </Text>
              {location ? (
                <View style={styles.locRow}>
                  <Feather name="map-pin" size={11} color={C.muted} />
                  <Text style={styles.location} numberOfLines={1}>
                    {location}
                  </Text>
                </View>
              ) : null}
            </View>
          </Pressable>
          {digitalFavoriteId != null ? (
            <Pressable
              style={styles.heartWrap}
              onPress={(e) => {
                e.stopPropagation?.();
                toggleFavorite(digitalFavoriteId);
              }}
              hitSlop={8}
              accessibilityRole="button"
              accessibilityLabel={t("services_tabFavorites") || "Favorite"}
              testID={`feed-fav-${digitalFavoriteId}`}
            >
              <Feather name="heart" size={20} color={favorited ? C.green : C.ink} />
            </Pressable>
          ) : hasOwnerActions ? (
            <View style={styles.ownerBtnRow}>
              {onEdit ? (
                <Pressable
                  onPress={(e) => {
                    e.stopPropagation?.();
                    onEdit();
                  }}
                  style={styles.ownerBtn}
                  testID={`services-feed-edit-${id}`}
                  accessibilityLabel={tr("Edit")}
                >
                  <Feather name="edit-2" size={14} color={C.green} />
                  <Text style={styles.ownerBtnText}>{t("common_edit") || "Edit"}</Text>
                </Pressable>
              ) : null}
              {onDelete ? (
                <Pressable
                  onPress={(e) => {
                    e.stopPropagation?.();
                    onDelete();
                  }}
                  style={[styles.ownerBtn, styles.ownerBtnDanger]}
                  testID={`services-feed-delete-${id}`}
                  accessibilityLabel={tr("Delete")}
                >
                  <Feather name="trash-2" size={14} color="#b91c1c" />
                  <Text style={styles.ownerBtnDangerText}>{t("common_delete") || "Delete"}</Text>
                </Pressable>
              ) : null}
              {onMenu && !onEdit && !onDelete ? (
                <Pressable accessibilityRole="button" accessibilityLabel={tr("More options")}
                  onPress={(e) => {
                    e.stopPropagation?.();
                    onMenu();
                  }}
                  hitSlop={8}
                  style={styles.menuBtn}
                  testID={`services-feed-menu-${id}`}
                >
                  <Feather name="more-vertical" size={18} color={C.ink} />
                </Pressable>
              ) : null}
            </View>
          ) : null}
        </View>
      ) : hasOwnerActions ? (
        <View style={styles.ownerActions}>
          <View style={styles.ownerBtnRow}>
            {onEdit ? (
              <Pressable
                onPress={(e) => {
                  e.stopPropagation?.();
                  onEdit();
                }}
                style={styles.ownerBtn}
                testID={`services-feed-edit-${id}`}
              >
                <Feather name="edit-2" size={14} color={C.green} />
                <Text style={styles.ownerBtnText}>{t("common_edit") || "Edit"}</Text>
              </Pressable>
            ) : null}
            {onDelete ? (
              <Pressable
                onPress={(e) => {
                  e.stopPropagation?.();
                  onDelete();
                }}
                style={[styles.ownerBtn, styles.ownerBtnDanger]}
                testID={`services-feed-delete-${id}`}
              >
                <Feather name="trash-2" size={14} color="#b91c1c" />
                <Text style={styles.ownerBtnDangerText}>{t("common_delete") || "Delete"}</Text>
              </Pressable>
            ) : null}
            {onMenu && !onEdit && !onDelete ? (
              <Pressable accessibilityRole="button" accessibilityLabel={tr("More options")}
                onPress={(e) => {
                  e.stopPropagation?.();
                  onMenu();
                }}
                hitSlop={8}
                style={styles.menuBtn}
              >
                <Feather name="more-vertical" size={18} color={C.ink} />
              </Pressable>
            ) : null}
          </View>
        </View>
      ) : null}

      <View style={styles.imageContainer}>
        {uri ? (
          <Image
            source={{ uri }}
            style={styles.image}
            contentFit="cover"
            cachePolicy="memory-disk"
            transition={150}
            recyclingKey={`services-feed-${id}`}
          />
        ) : (
          <View style={styles.fallback}>
            <Feather name="image" size={28} color="#94a3b8" />
          </View>
        )}
      </View>

      <View style={styles.info}>
        <Text style={[styles.title, compact && styles.titleCompact]} numberOfLines={2}>{title}</Text>
        {formattedPrice ? (
          <>
            <Text style={styles.fromLabel}>{t("services_fromPrice") || "À partir de"}</Text>
            <Text style={styles.price}>{formattedPrice}</Text>
          </>
        ) : (
          <Text style={styles.priceMuted}>
            {t("services_quoteOnRequest") || "Quote on request"}
          </Text>
        )}
      </View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  card: {
    borderWidth: 1,
    borderColor: C.border,
    borderRadius: 16,
    overflow: "hidden",
    backgroundColor: C.white,
    marginBottom: 16,
    padding: 12,
  },
  cardFull: { width: "100%", alignSelf: "stretch" },
  providerRow: {
    flexDirection: "row",
    alignItems: "flex-start",
    justifyContent: "space-between",
    marginBottom: 10,
    gap: 8,
  },
  providerLeft: { flexDirection: "row", alignItems: "center", gap: 10, flex: 1, minWidth: 0 },
  avatar: { width: 42, height: 42, borderRadius: 21, backgroundColor: C.soft },
  avatarFallback: { alignItems: "center", justifyContent: "center", backgroundColor: "#F5C542" },
  initials: { fontSize: 13, fontWeight: "900", color: C.white },
  providerMeta: { flex: 1, minWidth: 0, gap: 2 },
  providerName: { fontSize: 15, fontWeight: "800", color: C.ink },
  locRow: { flexDirection: "row", alignItems: "center", gap: 4 },
  location: { flex: 1, fontSize: 12, color: C.muted, fontWeight: "600" },
  heartWrap: { marginTop: 2 },
  ownerActions: { alignItems: "flex-end", marginBottom: 8 },
  ownerBtnRow: { flexDirection: "row", flexWrap: "wrap", gap: 8, justifyContent: "flex-end" },
  ownerBtn: {
    flexDirection: "row",
    alignItems: "center",
    gap: 5,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: C.border,
    backgroundColor: C.white,
    paddingHorizontal: 10,
    paddingVertical: 7,
  },
  ownerBtnText: { fontSize: 12, fontWeight: "800", color: C.green },
  ownerBtnDanger: { borderColor: "#FECACA", backgroundColor: "#FEF2F2" },
  ownerBtnDangerText: { fontSize: 12, fontWeight: "800", color: "#b91c1c" },
  menuBtn: { padding: 4 },
  imageContainer: {
    width: "100%",
    aspectRatio: 16 / 10,
    borderRadius: 12,
    overflow: "hidden",
    backgroundColor: C.soft,
  },
  image: { width: "100%", height: "100%" },
  fallback: { flex: 1, alignItems: "center", justifyContent: "center" },
  info: { marginTop: 12, gap: 2 },
  title: { fontSize: 18, fontWeight: "800", color: C.ink, lineHeight: 24 },
  titleCompact: { fontSize: 13, lineHeight: 17 },
  fromLabel: { marginTop: 6, fontSize: 13, color: C.muted, fontWeight: "600" },
  price: { fontSize: 21, fontWeight: "900", color: C.ink },
  priceMuted: { marginTop: 6, fontSize: 14, fontWeight: "600", color: C.muted },
});
