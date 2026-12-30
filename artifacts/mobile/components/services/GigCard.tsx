import { Feather } from "@expo/vector-icons";
import { Image } from "expo-image";
import React from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { useGigFavorites } from "@/components/services/GigFavorites";
import { useLanguage } from "@/context/LanguageContext";
import {
  formatDigitalStartingPrice,
  type DigitalListing,
} from "@/lib/digitalServicesApi";
import { servicesTheme as T } from "@/lib/servicesTheme";
import { useScreenText } from "@/hooks/useScreenText";

type FilterKey = "all" | "published" | "draft" | "paused";

function normalizeStatus(raw?: string | null): FilterKey {
  const s = String(raw || "draft").toLowerCase();
  if (s === "published") return "published";
  if (s === "paused" || s === "suspended") return "paused";
  return "draft";
}

function StatusBadge({ status }: { status: FilterKey }) {
  const { t } = useLanguage();
  const label =
    status === "published"
      ? t("services_gigStatusPublished") || "Published"
      : status === "paused"
        ? t("services_gigStatusSuspended") || "Suspended"
        : t("services_draftBadge") || "Draft";
  const tone =
    status === "published"
      ? styles.badgePublished
      : status === "paused"
        ? styles.badgePaused
        : styles.badgeDraft;
  const textTone =
    status === "published"
      ? styles.badgePublishedText
      : status === "paused"
        ? styles.badgePausedText
        : styles.badgeDraftText;
  return (
    <View style={[styles.badge, tone]}>
      <Text style={[styles.badgeText, textTone]}>{label}</Text>
    </View>
  );
}

export function GigFavoriteButton({ id }: { id: number }) {
  const { t } = useLanguage();
  const { favorites, toggleFavorite } = useGigFavorites();
  const favorited = !!favorites[id];
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={t("services_tabFavorites")}
      accessibilityState={{ selected: favorited }}
      style={styles.heartBtn}
      onPress={(e) => {
        e.stopPropagation?.();
        toggleFavorite(id);
      }}
      hitSlop={8}
      testID={`my-gig-fav-${id}`}
    >
      <Feather name="heart" size={16} color={favorited ? T.accent : T.ink} />
    </Pressable>
  );
}

export function GigCard({
  gig,
  onOpen,
  onMenu,
  onEdit,
  onDelete,
}: {
  gig: DigitalListing;
  onOpen: () => void;
  onMenu?: () => void;
  onEdit?: () => void;
  onDelete?: () => void;
}) {
  const tr = useScreenText();
  const { t } = useLanguage();
  const status = normalizeStatus(gig.status);
  const from = formatDigitalStartingPrice(gig);
  const rating = Number(gig.avgRating) || 0;
  const reviews = Number(gig.reviewCount) || 0;
  const isOwnerCard = !!(onMenu || onEdit || onDelete);

  return (
    <Pressable style={styles.card} onPress={onOpen} testID={`my-gig-card-${gig.id}`}>
      <View style={styles.thumbWrap}>
        {gig.coverImage ? (
          <Image
            recyclingKey={`gig-${gig.id}`}
            source={{ uri: gig.coverImage }}
            style={styles.thumb}
            contentFit="cover"
            cachePolicy="memory-disk"
          />
        ) : (
          <View style={[styles.thumb, styles.thumbFallback]}>
            <Feather name="image" size={28} color={T.muted} />
          </View>
        )}
        {!isOwnerCard ? <GigFavoriteButton id={gig.id} /> : null}
      </View>

      <Text style={styles.title} numberOfLines={2}>
        {gig.title}
      </Text>

      <View style={styles.metaRow}>
        <View style={styles.ratingRow}>
          <Text style={styles.star}>★</Text>
          <Text style={styles.ratingText}>
            {reviews > 0 ? `${rating.toFixed(1)} (${reviews})` : "—"}
          </Text>
        </View>
        <View style={styles.priceCol}>
          <Text style={styles.fromLabel}>{t("services_fromPrice") || "From"}</Text>
          <Text style={styles.priceValue}>{from || "—"}</Text>
        </View>
      </View>

      <View style={styles.footerRow}>
        {isOwnerCard ? (
          <StatusBadge status={status} />
        ) : (
          <Text numberOfLines={1} style={styles.seller}>
            {gig.sellerName || gig.category}
          </Text>
        )}
        {onMenu && !onEdit && !onDelete ? (
          <Pressable accessibilityRole="button" accessibilityLabel={tr("More options")}
            onPress={(e) => {
              e.stopPropagation?.();
              onMenu();
            }}
            hitSlop={10}
            testID={`my-gig-menu-${gig.id}`}
          >
            <Feather name="more-horizontal" size={20} color={T.muted} />
          </Pressable>
        ) : null}
      </View>

      {onEdit || onDelete ? (
        <View style={styles.ownerRow}>
          {onEdit ? (
            <Pressable
              style={styles.ownerBtn}
              onPress={(e) => {
                e.stopPropagation?.();
                onEdit();
              }}
              testID={`my-gig-edit-${gig.id}`}
            >
              <Feather name="edit-2" size={13} color={T.green} />
              <Text style={styles.ownerBtnText}>{t("common_edit") || "Edit"}</Text>
            </Pressable>
          ) : null}
          {onDelete ? (
            <Pressable
              style={[styles.ownerBtn, styles.ownerBtnDanger]}
              onPress={(e) => {
                e.stopPropagation?.();
                onDelete();
              }}
              testID={`my-gig-delete-${gig.id}`}
            >
              <Feather name="trash-2" size={13} color="#b91c1c" />
              <Text style={styles.ownerBtnDangerText}>{t("common_delete") || "Delete"}</Text>
            </Pressable>
          ) : null}
        </View>
      ) : null}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  card: {
    backgroundColor: T.white,
    borderRadius: 16,
    overflow: "hidden",
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: T.line,
    paddingBottom: 10,
  },
  thumbWrap: { position: "relative" },
  thumb: { width: "100%", height: 118, backgroundColor: T.blushSoft },
  thumbFallback: { alignItems: "center", justifyContent: "center" },
  heartBtn: {
    position: "absolute",
    top: 8,
    right: 8,
    width: 32,
    height: 32,
    borderRadius: 16,
    backgroundColor: "rgba(255,255,255,0.92)",
    alignItems: "center",
    justifyContent: "center",
  },
  title: {
    marginTop: 8,
    paddingHorizontal: 10,
    fontSize: 13,
    fontWeight: "800",
    color: T.ink,
    minHeight: 36,
    lineHeight: 18,
  },
  metaRow: {
    flexDirection: "row",
    alignItems: "flex-end",
    justifyContent: "space-between",
    paddingHorizontal: 10,
    marginTop: 6,
    gap: 6,
  },
  ratingRow: { flexDirection: "row", alignItems: "center", gap: 3, flexShrink: 1 },
  star: { color: T.accent, fontSize: 12, fontWeight: "900" },
  ratingText: { fontSize: 11, fontWeight: "700", color: T.ink },
  priceCol: { alignItems: "flex-end" },
  fromLabel: { fontSize: 10, color: T.muted, fontWeight: "600" },
  priceValue: { fontSize: 13, fontWeight: "900", color: T.ink },
  footerRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingHorizontal: 10,
    marginTop: 10,
    gap: 8,
  },
  seller: { flex: 1, fontSize: 11, fontWeight: "600", color: T.muted },
  badge: {
    borderRadius: 999,
    paddingHorizontal: 8,
    paddingVertical: 4,
  },
  badgeText: { fontSize: 10, fontWeight: "800" },
  badgePublished: { backgroundColor: "rgba(15,92,58,0.12)" },
  badgePublishedText: { color: T.green },
  badgeDraft: { backgroundColor: "#EEF2F7" },
  badgeDraftText: { color: "#64748B" },
  badgePaused: { backgroundColor: "rgba(249,115,22,0.14)" },
  badgePausedText: { color: T.accent },
  ownerRow: {
    flexDirection: "row",
    gap: 6,
    paddingHorizontal: 10,
    marginTop: 8,
  },
  ownerBtn: {
    flex: 1,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 4,
    borderRadius: 999,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: T.line,
    paddingVertical: 7,
    backgroundColor: T.white,
  },
  ownerBtnText: { fontSize: 11, fontWeight: "800", color: T.green },
  ownerBtnDanger: { borderColor: "#FECACA", backgroundColor: "#FEF2F2" },
  ownerBtnDangerText: { fontSize: 11, fontWeight: "800", color: "#b91c1c" },
});
