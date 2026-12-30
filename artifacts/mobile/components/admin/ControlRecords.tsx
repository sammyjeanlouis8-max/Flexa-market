import { Feather } from "@expo/vector-icons";
import React, { type ReactNode, useState } from "react";
import { Image, Pressable, StyleSheet, Text, View } from "react-native";
import { cleanListingImageUrls } from "@/lib/listingImages";
import { adminAvatarSource, adminPromoMediaSource, adminPromoVideoPosterUrl } from "@/lib/mediaUrl";
import { Image as ExpoImage } from "expo-image";
import { FLEXA_MARKET_LOGO } from "@/lib/messageSystemAvatar";
import { useAuth } from "@/context/AuthContext";
import { AdminPromoVideoPlayer, AdminPromoVideoThumbRow } from "./AdminPromoVideoPlayer";
import { amountText } from "@/lib/controlDesign";
import { formatWhen } from "@/lib/request";
import { AdminListingPhotoGallery } from "./AdminListingPhotoGallery";
import { ControlSheet, TileIcon, useControlUI } from "./ControlUI";

type Listing = {
  id: number;
  listingId?: number;
  images?: unknown;
  price?: number;
  title?: string;
  reason?: string;
  sellerName?: string;
  sellerAvatar?: string;
  sellerIsVerified?: boolean;
  location?: string;
  country?: string;
  createdAt?: string;
  description?: string;
  moderationStatus?: string;
  status?: string;
  videoUrl?: string | null;
  videoPosterUrl?: string | null;
  isVideoOnly?: boolean;
};

export function Status({ value }: { value: string }) {
  const c = useControlUI();
  const color = ["approved", "paid", "completed", "delivered", "active", "verified", "resolved", "healthy", "succeeded"].includes(value)
    ? c.green
    : ["failed", "blocked", "cancelled", "rejected", "disputed", "revoked", "suspended", "expired", "critical", "unavailable", "canceled"].includes(value)
      ? c.danger
      : c.amber;
  return (
    <View style={s.status}>
      <View style={[s.dot, { backgroundColor: color }]} />
      <Text style={{ color, fontSize: 13, fontWeight: "600", flexShrink: 1 }}>
        {c.tr(value, value.replace(/_/g, " "))}
      </Text>
    </View>
  );
}

export function Avatar({ name, uri, size = 44, online = false }: { name: string; uri?: string | null; size?: number; online?: boolean }) {
  const c = useControlUI();
  const { token } = useAuth();
  const [failedUri, setFailedUri] = useState<string | null>(null);
  const box = { width: size, height: size, borderRadius: size / 2 };
  const brand = !!uri && /flexa-logo/i.test(uri);
  const src = brand ? undefined : adminAvatarSource(uri, token);
  const photo = brand ? FLEXA_MARKET_LOGO : src && failedUri !== src.uri ? src : undefined;
  return (
    <View style={[s.avatar, box, { backgroundColor: c.mint }]}>
      <Text style={{ color: c.green, fontWeight: "800", fontSize: Math.max(9, Math.round(size * 0.36)) }}>
        {String(name || "?")
          .trim()
          .split(/\s+/)
          .slice(0, 2)
          .map((w) => w.charAt(0))
          .join("")
          .toUpperCase()}
      </Text>
      {photo ? (
        <ExpoImage
          source={photo as any}
          contentFit="cover"
          cachePolicy="memory-disk"
          onError={() => src && setFailedUri(src.uri)}
          style={[StyleSheet.absoluteFill, { borderRadius: size / 2 }]}
        />
      ) : null}
      {online && <View style={[s.online, { borderColor: c.card }]} />}
    </View>
  );
}

export function ListingRecord({
  row,
  children,
  open,
  select,
  close,
  testID,
}: {
  row: Listing;
  children: ReactNode;
  open: boolean;
  select: () => void;
  close: () => void;
  testID?: string;
}) {
  const c = useControlUI();
  const id = Number(row.listingId ?? row.id);
  const { token } = useAuth();
  const photos = cleanListingImageUrls(row.images);
  const videoCover = adminPromoMediaSource(adminPromoVideoPosterUrl(row.videoUrl) || row.videoPosterUrl, token);
  const playable = !!adminPromoMediaSource(row.videoUrl, token, "video");
  const [failed, setFailed] = useState(false);
  const [videoFailed, setVideoFailed] = useState(false);
  const [watching, setWatching] = useState(false);
  const photo = !failed ? photos[0] : undefined;
  const cover = photo ? { uri: photo } : !videoFailed ? videoCover : undefined;
  const title = row.title || row.reason || "#" + id;
  const price = amountText(row.price, "USD");
  const status = row.moderationStatus || row.status;
  const location = [row.location, row.country].filter(Boolean).join(", ");
  return (
    <>
      <Pressable
        testID={testID}
        accessibilityRole="button"
        onPress={select}
        style={({ pressed }) => [
          s.listing,
          { borderColor: c.border, backgroundColor: pressed ? c.mint : c.card },
        ]}
      >
        {cover ? (
          <View>
            <Image source={cover} style={s.cover} onError={() => (photo ? setFailed(true) : setVideoFailed(true))} />
            {playable && (
              <View style={s.playBadge} pointerEvents="none">
                <Feather name="play" size={12} color="#fff" />
              </View>
            )}
          </View>
        ) : (
          <View style={[s.cover, { backgroundColor: c.chip, alignItems: "center", justifyContent: "center" }]}>
            <Feather name="image" size={24} color={c.muted} />
          </View>
        )}
        <View style={{ flex: 1, gap: 3 }}>
          <Text numberOfLines={2} style={[s.title, { color: c.text }]}>
            {title}
          </Text>
          <View style={[s.line, { gap: 6 }]}>
            {!!row.sellerName && <Avatar name={row.sellerName} uri={row.sellerAvatar} size={20} />}
            <Text numberOfLines={1} style={{ color: c.muted, flexShrink: 1 }}>
              {row.sellerName || location || "#" + id}
            </Text>
          </View>
          <View style={s.line}>
            <Text style={[s.title, { color: c.green, flexShrink: 1 }]}>{price}</Text>
            {!!status && <Status value={status} />}
          </View>
          {!!row.createdAt && <Text style={{ color: c.muted, fontSize: 12 }}>{formatWhen(row.createdAt)}</Text>}
        </View>
        <Feather name="chevron-right" size={17} color={c.muted} />
      </Pressable>
      {open && (
        <ControlSheet title={c.tr("listingDetail")} close={close}>
          {(photos.length > 0 || !playable) && (
            <AdminListingPhotoGallery
              listingId={id}
              images={row.images}
              testID={`admin-listings-gallery-${id}`}
            />
          )}
          {playable && (
            <AdminPromoVideoThumbRow
              boostId={id}
              hasVideo
              videoUrl={row.videoUrl}
              posterUrl={row.videoPosterUrl}
              onWatch={() => setWatching(true)}
            />
          )}
          {watching && (
            <AdminPromoVideoPlayer
              boostId={id}
              direct
              visible
              title={title}
              initialPlayUrl={row.videoUrl}
              posterUrl={row.videoPosterUrl}
              onClose={() => setWatching(false)}
            />
          )}
          <View style={[s.line, { flexWrap: "wrap", justifyContent: "space-between" }]}>
            <Text style={[s.big, { color: c.text }]}>{title}</Text>
            <Text style={[s.big, { color: c.green }]}>{price}</Text>
          </View>
          {status && <Status value={status} />}
          {row.sellerName && (
            <View style={[s.line, s.box, { borderColor: c.border }]}>
              <Avatar name={row.sellerName} uri={row.sellerAvatar} />
              <View style={{ flex: 1, gap: 3 }}>
                <Text style={[s.title, { color: c.text }]}>{row.sellerName}</Text>
                {!!location && <Text style={{ color: c.muted }}>{location}</Text>}
              </View>
              {row.sellerIsVerified && <Feather name="check-circle" color={c.green} size={19} />}
            </View>
          )}
          {!!row.description && (
            <>
              <Text style={[s.title, { color: c.text }]}>{c.tr("description")}</Text>
              <Text style={{ fontSize: 15, lineHeight: 22, color: c.text }}>{row.description}</Text>
            </>
          )}
          {children}
        </ControlSheet>
      )}
    </>
  );
}

export function MoneyRecord({
  title,
  subtitle,
  name,
  avatar,
  thumbnail,
  amount,
  status,
  onPress,
}: {
  title: string;
  subtitle: string;
  name?: string;
  avatar?: string | null;
  thumbnail?: string | null;
  amount?: string;
  status?: string;
  onPress: () => void;
}) {
  const c = useControlUI();
  const { token } = useAuth();
  const [thumbFailed, setThumbFailed] = useState(false);
  const thumb = thumbnail && !thumbFailed ? adminPromoMediaSource(thumbnail, token) : undefined;
  return (
    <Pressable
      accessibilityRole="button"
      onPress={onPress}
      style={({ pressed }) => [
        s.money,
        s.line,
        { borderColor: c.border, backgroundColor: pressed ? c.mint : c.card },
      ]}
    >
      {thumb ? (
        <View>
          <Image source={thumb} onError={() => setThumbFailed(true)} style={[s.thumb, { backgroundColor: c.chip }]} />
          {!!name && (
            <View style={[s.badge, { borderColor: c.card }]}>
              <Avatar name={name} uri={avatar} size={22} />
            </View>
          )}
        </View>
      ) : name ? <Avatar name={name} uri={avatar} /> : <TileIcon name="credit-card" />}
      <View style={{ flex: 1, gap: 5 }}>
        <Text style={[s.title, { color: c.text }]} numberOfLines={2}>
          {title}
        </Text>
        <Text style={{ color: c.muted, fontSize: 13 }} numberOfLines={2}>
          {subtitle}
        </Text>
      </View>
      <View style={{ alignItems: "flex-end", maxWidth: "42%", gap: 5 }}>
        {!!amount && (
          <Text
            adjustsFontSizeToFit
            numberOfLines={1}
            style={[s.title, { color: c.text, fontVariant: ["tabular-nums"] }]}
          >
            {amount}
          </Text>
        )}
        {!!status && <Status value={status} />}
      </View>
      <Feather name="chevron-right" size={17} color={c.muted} />
    </Pressable>
  );
}

export function Field({ label, value, strong = false }: { label: string; value: string; strong?: boolean }) {
  const c = useControlUI();
  return (
    <View style={[s.line, s.field, { borderColor: c.border }]}>
      <Text
        style={{ flex: 1, fontSize: 15, color: strong ? c.green : c.text, fontWeight: strong ? "800" : "500" }}
      >
        {label}
      </Text>
      <Text
        style={{
          maxWidth: "56%",
          textAlign: "right",
          fontSize: 15,
          color: strong ? c.green : c.text,
          fontWeight: strong ? "800" : "600",
        }}
      >
        {value}
      </Text>
    </View>
  );
}

const s = StyleSheet.create({
  line: { flexDirection: "row", alignItems: "center", gap: 9 },
  listing: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    padding: 12,
    borderWidth: 1,
    borderRadius: 16,
    marginBottom: 10,
  },
  cover: { width: 78, height: 76, borderRadius: 11 },
  thumb: { width: 56, height: 56, borderRadius: 12 },
  badge: { position: "absolute", right: -5, bottom: -5, borderWidth: 2, borderRadius: 13 },
  playBadge: {
    position: "absolute",
    right: 5,
    bottom: 5,
    width: 22,
    height: 22,
    borderRadius: 11,
    backgroundColor: "rgba(15,23,42,0.75)",
    alignItems: "center",
    justifyContent: "center",
  },
  online: { position: "absolute", right: 0, bottom: 0, width: 13, height: 13, borderRadius: 7, borderWidth: 2, backgroundColor: "#16A34A" },
  avatar: { width: 44, height: 44, borderRadius: 22, alignItems: "center", justifyContent: "center" },
  title: { fontSize: 16, fontWeight: "700", letterSpacing: -0.25 },
  big: { fontSize: 23, fontWeight: "800", letterSpacing: -0.6, flexShrink: 1 },
  box: { borderWidth: 1, borderRadius: 14, padding: 12 },
  status: { flexDirection: "row", alignItems: "center", gap: 5, flexShrink: 1 },
  dot: { width: 7, height: 7, borderRadius: 4 },
  money: { borderWidth: 1, borderRadius: 16, padding: 12, marginBottom: 10 },
  field: { minHeight: 42, paddingVertical: 9, borderBottomWidth: StyleSheet.hairlineWidth },
});
