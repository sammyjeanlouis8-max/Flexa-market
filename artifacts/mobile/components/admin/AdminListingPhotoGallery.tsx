/**
 * Horizontal photo strip + fullscreen lightbox for Flexa Control → Listings cards.
 * Cover (images[0]) first; lazy-loads full size only when lightbox opens.
 */
import { Feather } from "@expo/vector-icons";
import React, { useCallback, useMemo, useState } from "react";
import {
  Image,
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useLanguage } from "@/context/LanguageContext";
import { cleanListingImageUrls } from "@/lib/listingImages";
import {
  canStepGallery,
  clampGalleryIndex,
  stepGalleryIndex,
} from "@/lib/galleryNav";
import { tr } from "@/i18n/nativeScreens";

const THUMB = 64;

type Props = {
  listingId: number;
  images: unknown;
  testID?: string;
};

export function AdminListingPhotoGallery({ listingId, images, testID }: Props) {
  const { t } = useLanguage();
  const insets = useSafeAreaInsets();
  const urls = useMemo(() => cleanListingImageUrls(images), [images]);
  const [lightbox, setLightbox] = useState<number | null>(null);
  const [failed, setFailed] = useState<Record<string, boolean>>({});

  const openAt = useCallback((index: number) => {
    setLightbox(clampGalleryIndex(index, urls.length));
  }, [urls.length]);

  const close = useCallback(() => setLightbox(null), []);

  const step = useCallback((delta: number) => {
    setLightbox((cur) => {
      if (cur == null) return cur;
      return stepGalleryIndex(cur, delta, urls.length);
    });
  }, [urls.length]);

  if (urls.length === 0) {
    return (
      <View style={styles.empty} testID={testID ? `${testID}-empty` : undefined}>
        <Text style={styles.emptyText}>{t("admin_listings_noPhotos") || "No photos"}</Text>
      </View>
    );
  }

  const active = lightbox != null ? clampGalleryIndex(lightbox, urls.length) : 0;
  const activeUri = urls[active];

  return (
    <View style={styles.wrap} testID={testID}>
      {!failed[urls[0]] && <Pressable accessibilityRole="imagebutton" accessibilityLabel={tr(t,"admin_listings_photoCount",{count:urls.length})} onPress={()=>openAt(0)}>
        <Image source={{uri:urls[0]}} resizeMode="contain" style={{width:"100%",aspectRatio:1.38,backgroundColor:"#F1F4F5",borderRadius:16}} onError={()=>setFailed(f=>({...f,[urls[0]]:true}))}/>
      </Pressable>}
      {(urls.length>1||failed[urls[0]]) && <>
      <View style={styles.countRow}>
        <Text style={styles.countText}>
          {tr(t, "admin_listings_photoCount", { count: urls.length }) || `${urls.length} photos`}
        </Text>
      </View>
      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        contentContainerStyle={styles.rail}
        testID={testID ? `${testID}-rail` : `admin-listing-photos-${listingId}`}
      >
        {urls.map((uri, index) => {
          const broken = !!failed[uri];
          return (
            <Pressable
              key={`${listingId}-${index}-${uri.slice(-24)}`}
              style={styles.thumbBtn}
              onPress={() => (broken ? undefined : openAt(index))}
              testID={`admin-listing-${listingId}-thumb-${index}`}
            >
              {broken ? (
                <Pressable
                  style={[styles.thumb, styles.thumbBroken]}
                  onPress={() => setFailed((f) => ({ ...f, [uri]: false }))}
                >
                  <Text style={styles.retryText}>{t("admin_listings_photoRetry") || "Try again"}</Text>
                </Pressable>
              ) : (
                <Image
                  source={{ uri }}
                  style={styles.thumb}
                  onError={() => setFailed((f) => ({ ...f, [uri]: true }))}
                />
              )}
            </Pressable>
          );
        })}
      </ScrollView></>}

      <Modal
        visible={lightbox != null}
        animationType="fade"
        presentationStyle="fullScreen"
        onRequestClose={close}
      >
        <View style={[styles.lightbox, { paddingTop: insets.top, paddingBottom: insets.bottom }]}>
          <View style={styles.lbHeader}>
            <Text style={styles.lbPos}>
              {tr(t, "admin_listings_photoPosition", {
                current: active + 1,
                total: urls.length,
              }) || `${active + 1}/${urls.length}`}
            </Text>
            <Pressable hitSlop={6} onPress={close} style={styles.lbClose} testID="admin-listing-lightbox-close">
              <Feather name="x" size={22} color="#FFF" />
            </Pressable>
          </View>
          <View style={styles.lbStage}>
            {activeUri && !failed[activeUri] ? (
              <Image
                source={{ uri: activeUri }}
                style={styles.lbImage}
                resizeMode="contain"
                onError={() => setFailed((f) => ({ ...f, [activeUri]: true }))}
              />
            ) : (
              <Pressable onPress={() => activeUri && setFailed((f) => ({ ...f, [activeUri]: false }))}>
                <Text style={styles.retryTextLg}>{t("admin_listings_photoRetry") || "Try again"}</Text>
              </Pressable>
            )}
          </View>
          <View style={styles.lbNav}>
            <Pressable
              style={[styles.lbNavBtn, !canStepGallery(active, -1, urls.length) && styles.lbNavDisabled]}
              disabled={!canStepGallery(active, -1, urls.length)}
              onPress={() => step(-1)}
              testID="admin-listing-lightbox-prev"
            >
              <Feather name="chevron-left" size={28} color="#FFF" />
            </Pressable>
            <Pressable
              style={[styles.lbNavBtn, !canStepGallery(active, 1, urls.length) && styles.lbNavDisabled]}
              disabled={!canStepGallery(active, 1, urls.length)}
              onPress={() => step(1)}
              testID="admin-listing-lightbox-next"
            >
              <Feather name="chevron-right" size={28} color="#FFF" />
            </Pressable>
          </View>
        </View>
      </Modal>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { marginTop: 8, marginBottom: 4 },
  countRow: { marginBottom: 6 },
  countText: { fontSize: 11, fontWeight: "700", color: "#64748B" },
  rail: { gap: 8, paddingRight: 4 },
  thumbBtn: { borderRadius: 10, overflow: "hidden" },
  thumb: {
    width: THUMB,
    height: THUMB,
    borderRadius: 10,
    backgroundColor: "#E2E8F0",
  },
  thumbBroken: {
    alignItems: "center",
    justifyContent: "center",
    padding: 4,
    borderWidth: 1,
    borderColor: "#FECACA",
    backgroundColor: "#FEF2F2",
  },
  retryText: { fontSize: 9, fontWeight: "700", color: "#B91C1C", textAlign: "center" },
  retryTextLg: { fontSize: 14, fontWeight: "700", color: "#FCA5A5" },
  empty: {
    marginTop: 8,
    marginBottom: 4,
    paddingVertical: 10,
    paddingHorizontal: 12,
    borderRadius: 10,
    backgroundColor: "#F8FAFC",
    borderWidth: 1,
    borderColor: "#E2E8F0",
  },
  emptyText: { fontSize: 12, fontWeight: "600", color: "#94A3B8" },
  lightbox: { flex: 1, backgroundColor: "#0F172A" },
  lbHeader: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingHorizontal: 14,
    paddingVertical: 10,
  },
  lbPos: { color: "#FFF", fontWeight: "700", fontSize: 15 },
  lbClose: {
    width: 36,
    height: 36,
    borderRadius: 18,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: "rgba(255,255,255,0.12)",
  },
  lbStage: { flex: 1, alignItems: "center", justifyContent: "center" },
  lbImage: { width: "100%", height: "100%" },
  lbNav: {
    flexDirection: "row",
    justifyContent: "space-between",
    paddingHorizontal: 20,
    paddingVertical: 14,
  },
  lbNavBtn: {
    width: 48,
    height: 48,
    borderRadius: 24,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: "rgba(255,255,255,0.12)",
  },
  lbNavDisabled: { opacity: 0.35 },
});
