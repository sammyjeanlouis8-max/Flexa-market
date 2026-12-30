import { reviewNotice } from "@/lib/reviewNotice";
/**
 * Native Sell — create listing with Wasabi image uploads (progress + cancel).
 * Optional product video (subscription / Super Admin) — not a paid Boost promo.
 * Requires ≥1 image. Uses POST /api/listings.
 */
import { Feather } from "@expo/vector-icons";
import { ResizeMode, Video } from "expo-av";
import { manipulateAsync, SaveFormat } from "expo-image-manipulator";
import * as ImagePicker from "expo-image-picker";
import { Image } from "expo-image";
import { useFocusEffect, useRouter } from "expo-router";
import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  ActivityIndicator,
  Alert,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { AppHeader } from "@/components/shell/AppHeader";
import colors from "@/constants/colors";
import { useLanguage } from "@/context/LanguageContext";
import { useAuth } from "@/context/AuthContext";
import { isOwnerSuperAdminEmail } from "@/lib/ownerEmails";
import { uploadLocalFile } from "@/lib/mediaUpload";
import { cleanListingImageUrls } from "@/lib/listingImages";
import {
  createListing,
  fetchCategories,
  validateListingDraft,
  type Category,
  type CreateListingInput,
} from "@/lib/sellerApi";
import { getApiBase } from "@/lib/api";
import { toPlayableVideoUrl, toVideoPosterUrl } from "@/lib/mediaUrl";
import { fetchNativeEntitlement } from "@/lib/subscriptionApi";
import {
  LISTING_VIDEO_MAX_SECONDS,
  LISTING_VIDEO_MIN_SECONDS,
  uploadListingProductVideo,
} from "@/lib/uploadListingProductVideo";
import { assetDurationSeconds } from "@/lib/mediaPicker";
import { useScreenText } from "@/hooks/useScreenText";

const CONDITIONS: CreateListingInput["condition"][] = [
  "new",
  "like_new",
  "good",
  "fair",
  "poor",
];

type LocalImage = {
  key: string;
  uri: string;
  mime: string;
  filename: string;
  remoteUrl?: string;
  progress: number;
  status: "pending" | "uploading" | "done" | "error";
  error?: string;
  abort?: AbortController;
};

export default function SellTab() {
  const tr = useScreenText();
  const [personalDelivery,setPersonalDelivery]=useState(false);
  const { t, tx, lang } = useLanguage();
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const { token, user, isLoading: authLoading } = useAuth();

  const [categories, setCategories] = useState<Category[]>([]);
  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [price, setPrice] = useState("");
  const [currency, setCurrency] = useState<"USD" | "HTG" | "DOP">("USD");
  const [condition, setCondition] = useState<CreateListingInput["condition"]>("good");
  const [subcategoryId, setSubcategoryId] = useState<number | null>(null);
  const [categoryId, setCategoryId] = useState<number | null>(null);
  const children = categories.find((category) => category.id === categoryId)?.children ?? [];
  const [location, setLocation] = useState(user?.city || user?.location || "");
  const [city, setCity] = useState(user?.city || "");
  const [stock, setStock] = useState("1");
  const [selecting, setSelecting] = useState(false);
  const [images, setImages] = useState<LocalImage[]>([]);
  const [videoUri, setVideoUri] = useState<string | null>(null);
  const [videoRemoteUrl, setVideoRemoteUrl] = useState<string | null>(null);
  const [videoProgress, setVideoProgress] = useState<number | null>(null);
  const [videoError, setVideoError] = useState<string | null>(null);
  const [videoPlaying, setVideoPlaying] = useState(false);
  const [videoEnabled, setVideoEnabled] = useState<boolean | null>(null);
  const [entitlementLoading, setEntitlementLoading] = useState(false);
  const [publishing, setPublishing] = useState(false);
  const videoRef = useRef<Video>(null);
  const videoAbort = useRef<AbortController | null>(null);
  const mounted = useRef(true);
  const publishIdempotencyKeyRef = useRef<string | null>(null);
  const isSuperAdmin =
    !!user?.isSuperAdmin || isOwnerSuperAdminEmail(user?.email);
  const canUploadProductVideo = isSuperAdmin || videoEnabled;

  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);

  useFocusEffect(
    useCallback(() => {
      if (!authLoading && !token) {
        router.replace("/auth/login");
        return;
      }
      if (!token) return;
      void fetchCategories({ token })
        .then((cats) => {
          if (mounted.current) setCategories(cats);
        })
        .catch(() => {});
      setEntitlementLoading(true);
      void fetchNativeEntitlement({ token })
        .then((ent) => {
          if (!mounted.current) return;
          setVideoEnabled(!!ent.entitlement?.videoEnabled);
        })
        .catch(() => {
          if (mounted.current) setVideoEnabled(null);
        })
        .finally(() => {
          if (mounted.current) setEntitlementLoading(false);
        });
    }, [authLoading, token, router]),
  );

  useEffect(() => {
    return () => {
      videoAbort.current?.abort();
      void videoRef.current?.stopAsync().catch(() => {});
    };
  }, []);

  const doneUrls = useMemo(
    () =>
      cleanListingImageUrls(
        images.filter((i) => i.status === "done" && i.remoteUrl).map((i) => i.remoteUrl!),
      ),
    [images],
  );

  const sellStep = useMemo(() => {
    if (doneUrls.length < 1) return 1;
    if (!title.trim() || !categoryId) return 2;
    if (!price.trim()) return 3;
    return 4;
  }, [doneUrls.length, title, price, categoryId]);

  const pickImages = async (camera: boolean) => {
    if (!token || publishing || images.length >= 5) return;
    if (camera && !(await ImagePicker.requestCameraPermissionsAsync()).granted) {
      Alert.alert(t("product_cameraAccess"));
      return;
    }
    const result = camera
      ? await ImagePicker.launchCameraAsync({ mediaTypes: ["images"], quality: 0.7 })
      : await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ["images"],
      allowsMultipleSelection: true,
      selectionLimit: Math.max(1, 5 - images.length),
      quality: 0.7,
    });
    if (result.canceled || !result.assets?.length) return;

    // Re-encode through the native decoder so HEIC works on Android and web.
    // Keep only the resized JPEG, without the original camera metadata.
    const next: LocalImage[] = [];
    for (const asset of result.assets.slice(0, 5 - images.length)) {
      const size = asset.width > asset.height ? { width: 2560 } : { height: 2560 };
      const photo = await manipulateAsync(asset.uri,
        Math.max(asset.width, asset.height) > 2560 ? [{ resize: size }] : [],
        { format: SaveFormat.JPEG, compress: 0.88 });
      next.push({
        key: `${Date.now()}-${next.length}`,
        uri: photo.uri,
        mime: "image/jpeg",
        filename: "product.jpg",
        progress: 0,
        status: "pending",
      });
    }
    setImages((prev) => [...prev, ...next].slice(0, 5));

    for (const item of next) {
      void uploadOne(item.key, item.uri, item.mime, item.filename);
    }
  };

  const uploadOne = async (
    key: string,
    uri: string,
    contentType: string,
    fileName: string,
  ) => {
    if (!token) return;
    const abort = new AbortController();
    setImages((prev) =>
      prev.map((i) =>
        i.key === key ? { ...i, status: "uploading", progress: 0, abort } : i,
      ),
    );
    try {
      const { url } = await uploadLocalFile(uri, {
        token,
        contentType,
        fileName,
        signal: abort.signal,
        onProgress: (p) => {
          if (!mounted.current) return;
          setImages((prev) =>
            prev.map((i) => (i.key === key ? { ...i, progress: p.percent } : i)),
          );
        },
      });
      if (!mounted.current) return;
      setImages((prev) =>
        prev.map((i) =>
          i.key === key
            ? { ...i, status: "done", progress: 100, remoteUrl: url, abort: undefined }
            : i,
        ),
      );
    } catch (e) {
      if (!mounted.current) return;
      setImages((prev) =>
        prev.map((i) =>
          i.key === key
            ? {
                ...i,
                status: "error",
                error: e instanceof Error ? e.message : "Upload failed",
                abort: undefined,
              }
            : i,
        ),
      );
    }
  };

  const removeImage = (key: string) => {
    setImages((prev) => {
      const target = prev.find((i) => i.key === key);
      target?.abort?.abort();
      return prev.filter((i) => i.key !== key);
    });
  };

  const retryImage = (item: LocalImage) => {
    void uploadOne(item.key, item.uri, item.mime, item.filename);
  };

  const makeMainImage = (key: string) => {
    setImages((prev) => {
      const idx = prev.findIndex((i) => i.key === key);
      if (idx <= 0) return prev;
      const chosen = prev[idx];
      return [chosen, ...prev.slice(0, idx), ...prev.slice(idx + 1)];
    });
  };

  const clearProductVideo = () => {
    videoAbort.current?.abort();
    videoAbort.current = null;
    void videoRef.current?.stopAsync().catch(() => {});
    setVideoPlaying(false);
    setVideoUri(null);
    setVideoRemoteUrl(null);
    setVideoProgress(null);
    setVideoError(null);
  };

  const pickProductVideo = async () => {
    if (!token) return;
    if (!isSuperAdmin && (entitlementLoading || videoEnabled == null)) {
      if (!entitlementLoading) Alert.alert(t("common_error"), t("sub_loadError"));
      return;
    }
    if (!canUploadProductVideo) {
      Alert.alert(
        t("sell_videoUpgradeTitle") || "Upgrade to add video",
        t("sell_videoUpgradeBody") ||
          "Product videos are included with Business and Professional plans. You can still publish with photos only.",
        [
          { text: t("common_cancel") || "Not now", style: "cancel" },
          {
            text: t("sell_viewPlans") || "View plans",
            onPress: () => router.push("/subscription" as any),
          },
        ],
      );
      return;
    }
    let asset: { uri: string; mimeType?: string | null; duration?: number | null } | undefined;
    try {
      const { pickOrRecordProductVideo } = await import("@/lib/mediaPicker");
      const assets = await pickOrRecordProductVideo({
        videoMaxDuration: LISTING_VIDEO_MAX_SECONDS,
        title: t("sell_productVideo") || "Product Video (Optional)",
      });
      asset = assets[0];
    } catch (e) {
      if (!mounted.current) return;
      setVideoError(
        e instanceof Error ? e.message : tx("sell_videoPickFailed", "Could not add video. Try again."),
      );
      return;
    }
    if (!asset?.uri) return;
    const durationSec = assetDurationSeconds(asset as any);
    if (durationSec != null && durationSec < LISTING_VIDEO_MIN_SECONDS - 0.5) {
      setVideoError(
        t("sell_videoTooShort") ||
          `Minimum video duration is ${LISTING_VIDEO_MIN_SECONDS} seconds.`,
      );
      return;
    }
    if (durationSec != null && durationSec > LISTING_VIDEO_MAX_SECONDS + 0.5) {
      setVideoError(
        t("sell_videoTooLong") ||
          `Maximum video duration is ${LISTING_VIDEO_MAX_SECONDS} seconds.`,
      );
      return;
    }
    clearProductVideo();
    // Keep local URI for upload; preview mounts Video only after remote URL
    // (local ph:// / large MOV files have crashed expo-av on device).
    setVideoUri(asset.uri);
    setVideoError(null);
    setVideoProgress(0);
    const abort = new AbortController();
    videoAbort.current = abort;
    try {
      const url = await uploadListingProductVideo(asset.uri, {
        token,
        contentType: asset.mimeType || "video/mp4",
        signal: abort.signal,
        onProgress: (p) => {
          if (mounted.current) setVideoProgress(p);
        },
      });
      if (!mounted.current) return;
      setVideoRemoteUrl(url);
      setVideoProgress(null);
      setVideoError(null);
    } catch (e) {
      if (!mounted.current) return;
      const msg = e instanceof Error ? e.message : tr("Upload failed");
      if (msg !== "Upload cancelled") {
        setVideoError(msg);
        setVideoUri(null);
        setVideoRemoteUrl(null);
      }
      setVideoProgress(null);
    } finally {
      videoAbort.current = null;
    }
  };

  const playableVideoUri = useMemo(
    () => toPlayableVideoUrl(videoRemoteUrl) || undefined,
    [videoRemoteUrl],
  );
  const videoPosterUri = useMemo(
    () => toVideoPosterUrl(videoRemoteUrl) || undefined,
    [videoRemoteUrl],
  );

  const toggleVideoPlayback = async () => {
    const player = videoRef.current;
    if (!player || !playableVideoUri) return;
    try {
      let status = await player.getStatusAsync();
      if (!status.isLoaded) {
        await player.loadAsync(
          { uri: playableVideoUri },
          { shouldPlay: true, isMuted: false },
          false,
        );
        if (mounted.current) setVideoPlaying(true);
        return;
      }
      if (status.isPlaying) {
        await player.pauseAsync();
        if (mounted.current) setVideoPlaying(false);
      } else {
        await player.playAsync();
        if (mounted.current) setVideoPlaying(true);
      }
    } catch {
      if (mounted.current) {
        setVideoPlaying(false);
        setVideoError(tx("sell_videoPreviewFailed", "Video preview failed."));
      }
    }
  };

  const choosePhoto = (camera: boolean) => {
    if (selecting) return;
    setSelecting(true);
    void pickImages(camera)
      .catch(() => Alert.alert(t("product_invalidPhoto")))
      .finally(() => setSelecting(false));
  };
  const photosReady = !selecting && doneUrls.length > 0 && doneUrls.length === images.length && doneUrls.length <= 5;
  const publishDisabled = publishing || !token || !photosReady || videoProgress != null ||
    Boolean(videoUri && !videoRemoteUrl) || title.trim().length < 3 || !categoryId ||
    !Number.isFinite(Number(price)) || Number(price) <= 0 || !condition || description.length > 5000;

  const onPublish = async () => {
    if (publishDisabled) return;
    if (!token || !user || publishing) return;
    const draft: CreateListingInput = {
      title: title.trim(),
      description: description.trim(),
      price: Number(price),
      currency,
      categoryId: categoryId!,
      subcategoryId,
      condition,
      location: location.trim() || city.trim() || user.country || "Unknown",
      city: city.trim() || undefined,
      country: user.country || undefined,
      deliveryMethod: personalDelivery ? "self_delivery" : user.country==="Haiti" ? "motorcycle" : undefined,
      stockQuantity: stock.trim() ? Number(stock) : 1,
      images: doneUrls,
      ...(canUploadProductVideo && videoRemoteUrl
        ? { listingVideoUrl: videoRemoteUrl }
        : {}),
    };
    const err = validateListingDraft(draft);
    if (err) {
      Alert.alert(t("sell_checkListing") || "Check listing", err);
      return;
    }
    if (images.some((i) => i.status === "uploading") || videoProgress != null && videoProgress < 100 && videoUri) {
      Alert.alert(
        t("sell_stillUploading") || "Uploading",
        t("sell_waitUploads") || "Wait for image/video uploads to finish.",
      );
      return;
    }
    const idempotencyKey =
      publishIdempotencyKeyRef.current ||
      `sell-${user.id}-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
    publishIdempotencyKeyRef.current = idempotencyKey;
    setPublishing(true);
    try {
      const listing = await createListing(draft, { token, idempotencyKey });
      publishIdempotencyKeyRef.current = null;
      const mod = String((listing as { moderationStatus?: string | null })?.moderationStatus || "")
        .toLowerCase();
      const alertTitle =
        mod === "rejected"
          ? t("sell_notPublished") || "Not published"
          : mod === "pending"
            ? t("sell_inReview") || "In review"
            : t("sell_published") || "Published";
      const message =
        mod === "rejected"
          ? t("sell_rejectedMsg") ||
            "This listing was rejected by moderation. You can edit it from My listings."
          : mod === "pending"
            ? t("sell_pendingMsg") ||
              "Your listing was submitted for moderation. It will appear on Home after approval."
            : t("sell_liveMsg") ||
              "Your listing is live. It should appear on Home for buyers in your country.";
      const review = reviewNotice(lang);
      Alert.alert(mod === "pending" ? review.title : alertTitle, mod === "pending" ? review.description : message, [
        {
          text: t("sell_viewMyListings") || "View my listings",
          onPress: () => router.push("/my-listings"),
        },
        ...(mod === "approved" || !mod
          ? [
              {
                text: t("sell_viewListing") || "View listing",
                onPress: () =>
                  listing?.id ? router.push(`/listing/${listing.id}` as any) : router.push("/my-listings"),
              },
            ]
          : []),
        { text: tr("OK") },
      ]);
      setPersonalDelivery(false);
      setTitle("");
      setDescription("");
      setPrice("");
      setImages([]);
      clearProductVideo();
    } catch (e) {
      Alert.alert(
        t("sell_publishFailed") || "Publish failed",
        e instanceof Error ? e.message : tr("Could not publish"),
      );
    } finally {
      setPublishing(false);
    }
  };

  const headerLinks = (
    <View style={styles.headerActions}>
      <Pressable testID="auto-sell-1531ef2b" style={styles.linkBtn} onPress={() => router.push("/my-listings")}>
        <Text style={styles.linkText}>{t("product_myOffers")}</Text>
      </Pressable>
      <Pressable testID="auto-sell-6b2d451e" style={styles.linkBtn} onPress={() => router.push("/sales")}>
        <Text style={styles.linkText}>{t("product_salesTab")}</Text>
      </Pressable>
    </View>
  );

  return (
    <View style={styles.root}>
      <AppHeader title={t("product_sellTab")} showBack={false} rightExtra={headerLinks} />

      <ScrollView
        contentContainerStyle={{ padding: 16, paddingBottom: insets.bottom + 40 }}
        keyboardShouldPersistTaps="handled"
      >
        <SellStepper active={sellStep} />

        <View style={styles.sectionCard}>
          <SectionHead
            icon="image"
            title={t("sell_photos") || "Photos"}
            subtitle={`* ${t("sell_photosSubtitle")} · ${doneUrls.length}/5`}
          />
        {images.some(i => i.status === "error") && <Text accessibilityRole="alert" style={{ color: "#b91c1c" }}>{t("product_invalidPhoto")}</Text>}
        <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ marginBottom: 4 }}>
          {images.map((img, idx) => (
            <View key={img.key} style={styles.thumbWrap}>
              <Pressable
                style={{ width: "100%", height: "100%" }}
                onPress={() => makeMainImage(img.key)}
                accessibilityLabel={idx === 0 ? tr("Main photo") : tr("Set as main photo")}
              >
                <Image source={{ uri: img.uri }} style={styles.thumb} contentFit="cover" />
              </Pressable>
              {idx === 0 ? (
                <View style={styles.mainBadge}>
                  <Text style={styles.mainBadgeText}>{t("product_mainImage")}</Text>
                </View>
              ) : null}
              {img.status === "uploading" ? (
                <View style={styles.progressOverlay}>
                  <Text style={styles.progressText}>{img.progress}%</Text>
                  <Pressable testID="auto-sell-87842d07" onPress={() => img.abort?.abort()}>
                    <Text style={styles.cancelText}>{t("common_cancel") || "Cancel"}</Text>
                  </Pressable>
                </View>
              ) : null}
              {img.status === "error" ? (
                <View style={styles.progressOverlay}>
                  <Pressable testID="auto-sell-706e022a" onPress={() => retryImage(img)}>
                    <Text style={styles.retryText}>{t("sell_retry") || "Retry"}</Text>
                  </Pressable>
                </View>
              ) : null}
              <Pressable testID="auto-sell-66477295"
                style={styles.removeTarget}
                accessibilityRole="button"
                accessibilityLabel={t("uiRemovePhoto") + " " + (idx + 1)}
                disabled={publishing || selecting} onPress={() => removeImage(img.key)}>
                <View style={styles.remove}><Feather name="x" size={14} color="#fff" /></View>
              </Pressable>
            </View>
          ))}
          {images.length < 5 ? (
            <Pressable testID="auto-sell-438f9e27" style={styles.addThumb} disabled={publishing || selecting} onPress={() => Alert.alert(t("sell_addPhoto"), undefined, [
              { text: t("product_takePicture"), onPress: () => choosePhoto(true) },
              { text: t("product_library"), onPress: () => choosePhoto(false) },
              { text: t("common_cancel"), style: "cancel" },
            ])}>
              <Feather name="camera" size={22} color="#F97316" />
              <Text style={styles.addThumbText}>{t("sell_addPhoto") || "Add"}</Text>
            </Pressable>
          ) : null}
        </ScrollView>
        </View>

        <View style={styles.sectionCard} testID="sell-product-video-section">
          <SectionHead
            icon="video"
            title={t("sell_productVideo") || "Product Video (Optional)"}
            subtitle={
              t("sell_productVideoSubtitle") || "Showcase your product with a short video."
            }
          />
          {entitlementLoading ? (
            <ActivityIndicator color={colors.flexaGreen} style={{ marginVertical: 8 }} />
          ) : null}
          {!entitlementLoading && videoEnabled === false && !canUploadProductVideo ? (
            <View style={styles.videoUpgradeBox}>
              <Text style={styles.videoUpgradeText}>
                {t("sell_videoUpgradeBody") ||
                  "Included free with Business / Professional (and Super Admin). Publish with photos only, or upgrade to add one MP4/MOV video (max 120s · 100 MB)."}
              </Text>
              <Pressable
                testID="sell-video-upgrade"
                style={styles.videoUpgradeBtn}
                onPress={() => router.push("/subscription" as any)}
              >
                <Text style={styles.videoUpgradeBtnText}>
                  {t("sell_viewPlans") || "View plans"}
                </Text>
              </Pressable>
            </View>
          ) : null}
          {(videoUri || videoRemoteUrl) ? (
            <View style={styles.videoPreviewWrap}>
              {playableVideoUri ? (
                <Video
                  ref={videoRef}
                  source={{ uri: playableVideoUri }}
                  style={styles.videoPreview}
                  resizeMode={ResizeMode.COVER}
                  isMuted
                  shouldPlay={false}
                  useNativeControls={false}
                  posterSource={videoPosterUri ? { uri: videoPosterUri } : undefined}
                  usePoster={Boolean(videoPosterUri) && !videoPlaying}
                  onError={() => {
                    if (mounted.current) {
                      setVideoPlaying(false);
                      setVideoError(tx("sell_videoPreviewFailed", "Video preview failed."));
                    }
                  }}
                  onPlaybackStatusUpdate={(st) => {
                    if (!mounted.current || !st.isLoaded) return;
                    setVideoPlaying(!!st.isPlaying);
                  }}
                />
              ) : (
                <View style={[styles.videoPreview, styles.videoUploadingPlaceholder]}>
                  {videoPosterUri ? (
                    <Image
                      source={{ uri: videoPosterUri }}
                      style={StyleSheet.absoluteFillObject}
                      contentFit="cover"
                    />
                  ) : (
                    <Feather name="video" size={36} color="#fff" />
                  )}
                  <Text style={styles.videoUploadingText}>
                    {videoProgress != null
                      ? `${tx("sell_uploadingVideo", "Uploading")} ${videoProgress}%`
                      : tx("sell_preparingVideo", "Preparing video…")}
                  </Text>
                </View>
              )}
              {playableVideoUri ? (
                <Pressable accessibilityRole="button" accessibilityLabel={tr("Pause")}
                  testID="sell-video-play-toggle"
                  style={styles.videoPlayBtn}
                  onPress={() => void toggleVideoPlayback()}
                >
                  <Feather name={videoPlaying ? "pause" : "play"} size={22} color="#fff" />
                </Pressable>
              ) : null}
              {videoProgress != null && videoProgress < 100 ? (
                <View style={styles.progressOverlay}>
                  <Text style={styles.progressText}>{videoProgress}%</Text>
                  <Pressable
                    testID="sell-video-cancel-upload"
                    onPress={() => {
                      videoAbort.current?.abort();
                      clearProductVideo();
                    }}
                  >
                    <Text style={styles.cancelText}>{t("common_cancel") || "Cancel"}</Text>
                  </Pressable>
                </View>
              ) : null}
            </View>
          ) : null}
          {videoError ? <Text style={styles.videoError}>{videoError}</Text> : null}
          <View style={styles.videoActions}>
            {!videoRemoteUrl && !videoUri ? (
              <Pressable
                testID="sell-add-video"
                style={[styles.videoAddCard, !canUploadProductVideo && { opacity: 0.55 }]}
                onPress={() => void pickProductVideo()}
              >
                <Feather name="video" size={28} color={colors.flexaGreenDeep} />
                <Text style={styles.videoAddCardTitle}>
                  {t("sell_addVideo") || "Add Video"}
                </Text>
                <Text style={styles.videoAddCardSub}>
                  {t("sell_addVideoHint") ||
                    `Record or pick from library · ${LISTING_VIDEO_MIN_SECONDS}–${LISTING_VIDEO_MAX_SECONDS}s`}
                </Text>
              </Pressable>
            ) : (
              <>
                <Pressable
                  testID="sell-replace-video"
                  style={styles.videoActionBtnSecondary}
                  onPress={() => void pickProductVideo()}
                  disabled={!canUploadProductVideo || (videoProgress != null && videoProgress < 100)}
                >
                  <Feather name="refresh-cw" size={15} color={colors.flexaGreenDeep} />
                  <Text style={styles.videoActionTextSecondary}>
                    {t("sell_replaceVideo") || "Replace Video"}
                  </Text>
                </Pressable>
                <Pressable
                  testID="sell-remove-video"
                  style={styles.videoActionBtnDanger}
                  onPress={clearProductVideo}
                >
                  <Feather name="trash-2" size={15} color="#B91C1C" />
                  <Text style={styles.videoActionTextDanger}>
                    {t("sell_removeVideo") || "Remove Video"}
                  </Text>
                </Pressable>
              </>
            )}
          </View>
          <Text style={styles.videoHint}>
            {t("sell_videoLimits") ||
              `Max 1 video · ${LISTING_VIDEO_MIN_SECONDS}–${LISTING_VIDEO_MAX_SECONDS} seconds · 100 MB · MP4/MOV. Record or pick from Videos. Not a Boost promo.`}
          </Text>
        </View>

        <View style={styles.sectionCard}>
          <SectionHead
            icon="edit-3"
            title={t("sell_details") || "Details"}
            subtitle={t("sell_detailsSubtitle") || "Title, description & category"}
          />
        <Field
          label={t("sell_title") || "Title"}
          value={title}
          onChangeText={setTitle}
          placeholder={t("sell_titlePlaceholder") || "What are you selling?"}
        />
        <View style={styles.aiRow}>
          <Pressable testID="auto-sell-59060341"
            style={styles.aiBtn}
            disabled={!token || !photosReady}
            onPress={async () => {
              if (!token || !images[0]) {
                Alert.alert(
                  t("sell_photoRequired") || "Photo required",
                  t("sell_photoRequiredBody") || "Add a photo before scanning.",
                );
                return;
              }
              try {
                const form = new FormData();
                form.append("image", {
                  uri: images[0].uri,
                  name: images[0].filename,
                  type: images[0].mime,
                } as any);
                form.append("language", lang);
                form.append("module", "market");
                form.append("title", title);
                form.append("description", description);
                const res = await fetch(`${getApiBase()}/flexa-ai/scan-product`, {
                  method: "POST",
                  headers: { Authorization: `Bearer ${token}` },
                  body: form,
                });
                const data = await res.json().catch(() => ({}));
                if (!res.ok) {
                  throw new Error(data.error || "Scan unavailable — continue manually");
                }
                const s = data.suggestion || {};
                const preview = [
                  s.title && `Title: ${s.title}`,
                  s.brand && `Brand: ${s.brand}`,
                  s.model && `Model: ${s.model}`,
                  s.category && `Category: ${s.category}`,
                  s.subcategory && `Subcategory: ${s.subcategory}`,
                  s.barcodeOrQr && `Barcode: ${s.barcodeOrQr}`,
                  s.description && `Description: ${String(s.description).slice(0, 160)}`,
                ]
                  .filter(Boolean)
                  .join("\n");
                Alert.alert(
                  tr("AI suggestions"),
                  preview || tr("No clear match — you can continue manually."),
                  [
                    { text: tr("Reject"), style: "cancel" },
                    {
                      text: tr("Apply editable"),
                      onPress: () => {
                        // Never silently overwrite — only fill empty fields; seller can edit after.
                        if (s.title && !title.trim()) setTitle(String(s.title));
                        if (s.description && !description.trim()) {
                          setDescription(String(s.description));
                        }
                      },
                    },
                  ],
                );
              } catch (e) {
                Alert.alert(tr("Scan skipped"), e instanceof Error ? e.message : tr("Continue manually"));
              }
            }}
          >
            <Feather name="camera" size={14} color="#0F766E" />
            <Text style={styles.aiBtnText}>{t("sell_scanImage") || "Scan Image"}</Text>
          </Pressable>
          <Pressable testID="auto-sell-624e6a8c"
            style={styles.aiBtn}
            disabled={!token || (!title.trim() && images.length < 1)}
            onPress={async () => {
              if (!token) return;
              try {
                const res = await fetch(`${getApiBase()}/flexa-ai/product-description`, {
                  method: "POST",
                  headers: {
                    Authorization: `Bearer ${token}`,
                    "Content-Type": "application/json",
                    Accept: "application/json",
                  },
                  body: JSON.stringify({
                    title: title.trim() || undefined,
                    language: lang,
                    imageUrl: doneUrls[0],
                  }),
                });
                const data = await res.json().catch(() => ({}));
                if (!res.ok) {
                  throw new Error(data.error || "Description assist unavailable");
                }
                const text = String(data.description || data.suggestion?.description || "").trim();
                if (!text) {
                  Alert.alert(tr("No suggestion"), tr("Continue with a blank optional description."));
                  return;
                }
                Alert.alert(tr("Suggested description"), text.slice(0, 400), [
                  { text: tr("Reject"), style: "cancel" },
                  {
                    text: tr("Use"),
                    onPress: () => setDescription(text),
                  },
                  {
                    text: tr("Append"),
                    onPress: () =>
                      setDescription((prev) =>
                        prev.trim() ? `${prev.trim()}\n\n${text}` : text,
                      ),
                  },
                ]);
              } catch (e) {
                Alert.alert(
                  tr("AI unavailable"),
                  e instanceof Error
                    ? e.message
                    : tr("You can still publish with a blank description."),
                );
              }
            }}
          >
            <Feather name="edit-3" size={14} color="#0F766E" />
            <Text style={styles.aiBtnText}>{t("sell_suggestDescription") || "Suggest description"}</Text>
          </Pressable>
        </View>
        <Field
          label={t("sell_descriptionOptional") || "Description (optional)"}
          value={description}
          onChangeText={setDescription}
          placeholder={t("sell_descriptionPlaceholder") || "Condition, details, delivery notes…"}
          multiline
        />

        <Text style={styles.label}>{t("sell_category") || "Category"}</Text>
        <View style={styles.wrapChips}>
          {categories.map((c) => (
            <Pressable testID="auto-sell-627e3edd"
              key={c.id}
              style={[styles.chip, categoryId === c.id && styles.chipOn]}
              onPress={() => {
                if (categoryId !== c.id) setSubcategoryId(null);
                setCategoryId(c.id);
              }}
            >
              <Text style={[styles.chipText, categoryId === c.id && styles.chipTextOn]}>
                {c.slug === "real-estate" ? t("market.real-estate") : c.name}
              </Text>
            </Pressable>
          ))}
        </View>

        {children.length > 0 && (
          <>
            <Text style={styles.label}>{t("market.subcategory")}</Text>
            <View style={styles.wrapChips}>
              {children.map((child) => (
                <Pressable testID="auto-sell-ddca9945" key={child.id} onPress={() => setSubcategoryId(child.id)}
                  style={[styles.chip, child.id === subcategoryId && styles.chipOn]}>
                  <Text style={[styles.chipText, child.id === subcategoryId && styles.chipTextOn]}>
                    {tx(`market.${child.slug}`, child.name)}
                  </Text>
                </Pressable>
              ))}
            </View>
          </>
        )}
        </View>

        <View style={styles.sectionCard}>
          <SectionHead
            icon="dollar-sign"
            title={t("sell_pricing") || "Pricing"}
            subtitle={t("sell_pricingSubtitle") || "Currency, price & condition"}
          />
        <Text style={styles.label}>{tr("Price")}</Text>
        <View style={styles.priceRow}>
          {(["USD", "HTG", "DOP"] as const).map((c) => (
            <Pressable testID="auto-sell-389f1fcc"
              key={c}
              style={[styles.chip, currency === c && styles.chipOn]}
              onPress={() => setCurrency(c)}
            >
              <Text style={[styles.chipText, currency === c && styles.chipTextOn]}>{c}</Text>
            </Pressable>
          ))}
        </View>
        <TextInput
          style={styles.input}
          value={price}
          onChangeText={setPrice}
          keyboardType="decimal-pad"
          placeholder="0.00"
          placeholderTextColor="#94A3B8"
        />

        <Text style={styles.label}>{tr("Condition")}</Text>
        <View style={styles.wrapChips}>
          {CONDITIONS.map((c) => (
            <Pressable testID="auto-sell-7cbabeaf"
              key={c}
              style={[styles.chip, condition === c && styles.chipOn]}
              onPress={() => setCondition(c)}
            >
              <Text style={[styles.chipText, condition === c && styles.chipTextOn]}>
                {c.replace("_", " ")}
              </Text>
            </Pressable>
          ))}
        </View>
        </View>

        <View style={styles.sectionCard}>
          <SectionHead
            icon="map-pin"
            title={t("sell_location") || "Location"}
            subtitle={t("sell_locationSubtitle") || "Where buyers can pick up or meet"}
          />
        <Field
          label={t("sell_city") || "City"}
          value={city}
          onChangeText={setCity}
          placeholder={t("sell_city") || "City"}
        />
        <Field
          label={t("sell_location") || "Location"}
          value={location}
          onChangeText={setLocation}
          placeholder={t("sell_areaPlaceholder") || "Neighborhood / area"}
        />
        <Field
          label={t("sell_stock") || "Stock quantity"}
          value={stock}
          onChangeText={setStock}
          keyboardType="number-pad"
          placeholder="1"
        />
        </View>

        <Pressable accessibilityRole="checkbox" accessibilityState={{checked:personalDelivery}} onPress={()=>setPersonalDelivery(v=>!v)} style={{backgroundColor:personalDelivery?"#dbf4e9":"#f1f5f9",padding:16,borderRadius:14,marginVertical:12}}>
          <Text style={{ fontWeight: "700", color: "#115642" }}>
            {personalDelivery ? "✓ " : "○ "}{t("sell_selfDelivery")}
          </Text>
          <Text style={{ color: "#35473f" }}>
            {personalDelivery
              ? t("sell_selfDeliveryHint")
              : user?.country === "Haiti" ? t("sell_flexaDelivery") : t("sell_shippingCarrier")}
          </Text>
        </Pressable>
        <Pressable testID="auto-sell-ceb760d0"
          style={[styles.publish, publishDisabled && { opacity: 0.5 }]}
          onPress={() => void onPublish()}
          disabled={publishDisabled}
          accessibilityState={{ disabled: publishDisabled }}
        >
          {publishing ? (
            <ActivityIndicator color="#fff" />
          ) : (
            <Text style={styles.publishText}>{t("sell_publish") || "Publish listing"}</Text>
          )}
        </Pressable>
        <Text style={styles.hint}>
          {t("sell_hint") ||
            "Listings go through moderation. At least one uploaded image is required. Optional product video does not replace Boost. Prohibited items are rejected by the server."}
        </Text>
      </ScrollView>
    </View>
  );
}

function SellStepper({ active }: { active: number }) {
  const { t } = useLanguage();
  const steps = [
    t("sell_photos") || "Photos",
    t("sell_details") || "Details",
    t("sell_pricing") || "Pricing",
    t("sell_location") || "Location",
  ];
  return (
    <View style={styles.stepper}>
      {steps.map((label, idx) => {
        const step = idx + 1;
        const done = step < active;
        const on = step === active;
        return (
          <View key={label} style={styles.stepItem}>
            <View
              style={[
                styles.stepDot,
                done && styles.stepDotDone,
                on && styles.stepDotOn,
              ]}
            >
              {done ? (
                <Feather name="check" size={12} color="#fff" />
              ) : (
                <Text style={[styles.stepNum, on && styles.stepNumOn]}>{step}</Text>
              )}
            </View>
            <Text style={[styles.stepLabel, on && styles.stepLabelOn]}>{label}</Text>
            {idx < steps.length - 1 ? (
              <View style={[styles.stepLine, done && styles.stepLineDone]} />
            ) : null}
          </View>
        );
      })}
    </View>
  );
}

function SectionHead({
  icon,
  title,
  subtitle,
}: {
  icon: keyof typeof Feather.glyphMap;
  title: string;
  subtitle: string;
}) {
  return (
    <View style={styles.sectionHead}>
      <View style={styles.sectionHeadIcon}>
        <Feather name={icon} size={16} color={colors.flexaGreen} />
      </View>
      <View style={{ flex: 1 }}>
        <Text style={styles.sectionTitle}>{title}</Text>
        <Text style={styles.sectionSub}>{subtitle}</Text>
      </View>
    </View>
  );
}

function Field(props: {
  label: string;
  value: string;
  onChangeText: (v: string) => void;
  placeholder?: string;
  multiline?: boolean;
  keyboardType?: "default" | "decimal-pad" | "number-pad";
}) {
  return (
    <View style={{ marginBottom: 12 }}>
      <Text style={styles.label}>{props.label}</Text>
      <TextInput
        style={[styles.input, props.multiline && styles.inputMulti]}
        value={props.value}
        onChangeText={props.onChangeText}
        placeholder={props.placeholder}
        placeholderTextColor="#94A3B8"
        multiline={props.multiline}
        keyboardType={props.keyboardType}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.light.background },
  headerActions: { flexDirection: "row", gap: 6 },
  linkBtn: {
    paddingHorizontal: 8,
    paddingVertical: 6,
    borderRadius: 999,
    backgroundColor: "rgba(255,255,255,0.18)",
    borderWidth: 1,
    borderColor: "rgba(255,255,255,0.35)",
  },
  linkText: { fontWeight: "700", color: "#fff", fontSize: 11 },
  stepper: {
    flexDirection: "row",
    justifyContent: "space-between",
    marginBottom: 14,
    paddingHorizontal: 4,
  },
  stepItem: { flex: 1, alignItems: "center", position: "relative" },
  stepDot: {
    width: 28,
    height: 28,
    borderRadius: 14,
    borderWidth: 2,
    borderColor: colors.light.border,
    backgroundColor: colors.light.card,
    alignItems: "center",
    justifyContent: "center",
  },
  stepDotOn: { borderColor: colors.flexaGreen, backgroundColor: colors.flexaEmeraldLight },
  stepDotDone: { borderColor: colors.flexaGreen, backgroundColor: colors.flexaGreen },
  stepNum: { fontSize: 12, fontWeight: "800", color: colors.light.mutedForeground },
  stepNumOn: { color: colors.flexaGreenDeep },
  stepLabel: { fontSize: 10, fontWeight: "700", color: colors.light.mutedForeground, marginTop: 6 },
  stepLabelOn: { color: colors.flexaGreenDeep },
  stepLine: {
    position: "absolute",
    top: 14,
    left: "58%",
    right: "-42%",
    height: 2,
    backgroundColor: colors.light.border,
    zIndex: -1,
  },
  stepLineDone: { backgroundColor: colors.flexaGreen },
  sectionCard: {
    backgroundColor: colors.light.card,
    borderRadius: colors.radius,
    borderWidth: 1,
    borderColor: colors.light.border,
    padding: 14,
    marginBottom: 12,
  },
  sectionHead: { flexDirection: "row", alignItems: "center", gap: 10, marginBottom: 12 },
  sectionHeadIcon: {
    width: 36,
    height: 36,
    borderRadius: 10,
    backgroundColor: colors.flexaEmeraldLight,
    alignItems: "center",
    justifyContent: "center",
  },
  sectionTitle: { fontSize: 15, fontWeight: "800", color: colors.flexaGreenDeep },
  sectionSub: { fontSize: 12, color: colors.light.mutedForeground, marginTop: 2, fontWeight: "600" },
  aiRow: { flexDirection: "row", flexWrap: "wrap", gap: 8, marginBottom: 10 },
  aiBtn: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: "#99F6E4",
    backgroundColor: "#F0FDFA",
  },
  aiBtnText: { fontSize: 12, fontWeight: "700", color: "#0F766E" },
  label: { fontSize: 12, fontWeight: "700", color: "#94A3B8", marginBottom: 6, marginTop: 4 },
  input: {
    minHeight: 48,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: "#E2E8F0",
    backgroundColor: "#FFFFFF",
    paddingHorizontal: 14,
    color: "#0F172A",
    fontSize: 15,
    marginBottom: 8,
  },
  inputMulti: { minHeight: 100, paddingTop: 12, textAlignVertical: "top" },
  priceRow: { flexDirection: "row", gap: 8, marginBottom: 8 },
  wrapChips: { flexDirection: "row", flexWrap: "wrap", gap: 8, marginBottom: 10 },
  chip: {
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: "#E2E8F0",
    backgroundColor: "#FFFFFF",
  },
  chipOn: { borderColor: colors.flexaGreen, backgroundColor: colors.flexaEmeraldLight },
  chipText: { fontWeight: "700", color: colors.light.mutedForeground, fontSize: 12 },
  chipTextOn: { color: colors.flexaGreenDeep },
  thumbWrap: { width: 96, height: 96, marginRight: 10, borderRadius: 12, overflow: "hidden" },
  thumb: { width: "100%", height: "100%" },
  mainBadge: {
    position: "absolute",
    left: 4,
    bottom: 4,
    borderRadius: 6,
    paddingHorizontal: 6,
    paddingVertical: 2,
    backgroundColor: "rgba(20,108,67,0.92)",
  },
  mainBadgeText: { color: "#fff", fontSize: 10, fontWeight: "800" },
  addThumb: {
    width: 96,
    height: 96,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: "#FDBA74",
    borderStyle: "dashed",
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: "#FFF7ED",
  },
  addThumbText: { color: "#C2410C", fontWeight: "700", marginTop: 4, fontSize: 12 },
  progressOverlay: {
    ...StyleSheet.absoluteFillObject,
    backgroundColor: "rgba(15,23,42,0.55)",
    alignItems: "center",
    justifyContent: "center",
    gap: 4,
  },
  progressText: { color: "#fff", fontWeight: "800" },
  cancelText: { color: "#FDBA74", fontWeight: "700", fontSize: 12 },
  retryText: { color: "#fff", fontWeight: "800" },
  removeTarget: { position: "absolute", top: 0, right: 0, width: 48, height: 48, alignItems: "flex-end", padding: 6 },
  remove: {
    width: 22,
    height: 22,
    borderRadius: 11,
    backgroundColor: "#0F172A",
    alignItems: "center",
    justifyContent: "center",
  },
  publish: {
    marginTop: 12,
    height: 52,
    borderRadius: 999,
    backgroundColor: colors.flexaGreen,
    alignItems: "center",
    justifyContent: "center",
  },
  publishText: { color: "#fff", fontWeight: "800", fontSize: 16 },
  hint: { marginTop: 12, fontSize: 12, lineHeight: 17, color: "#64748B" },
  videoUpgradeBox: {
    borderRadius: 12,
    borderWidth: 1,
    borderColor: "#BBF7D0",
    backgroundColor: "#F0FDF4",
    padding: 12,
    marginBottom: 10,
    gap: 10,
  },
  videoUpgradeText: { fontSize: 13, lineHeight: 18, color: "#166534", fontWeight: "600" },
  videoUpgradeBtn: {
    alignSelf: "flex-start",
    backgroundColor: colors.flexaGreen,
    borderRadius: 999,
    paddingHorizontal: 14,
    paddingVertical: 8,
  },
  videoUpgradeBtnText: { color: "#fff", fontWeight: "800", fontSize: 13 },
  videoPreviewWrap: {
    height: 180,
    borderRadius: 12,
    overflow: "hidden",
    backgroundColor: "#0F172A",
    marginBottom: 10,
  },
  videoPreview: { width: "100%", height: "100%" },
  videoUploadingPlaceholder: {
    backgroundColor: "#0F172A",
    alignItems: "center",
    justifyContent: "center",
    gap: 10,
  },
  videoUploadingText: {
    color: "#E2E8F0",
    fontSize: 13,
    fontWeight: "700",
  },
  videoPlayBtn: {
    position: "absolute",
    alignSelf: "center",
    top: "42%",
    width: 48,
    height: 48,
    borderRadius: 24,
    backgroundColor: "rgba(15,23,42,0.65)",
    alignItems: "center",
    justifyContent: "center",
  },
  videoActions: { flexDirection: "row", flexWrap: "wrap", gap: 8, marginBottom: 8 },
  videoAddCard: {
    width: "100%",
    minHeight: 104,
    borderRadius: 14,
    borderWidth: 1.5,
    borderStyle: "dashed",
    borderColor: "#86EFAC",
    backgroundColor: "#F0FDF4",
    alignItems: "center",
    justifyContent: "center",
    paddingVertical: 16,
    paddingHorizontal: 12,
    gap: 4,
  },
  videoAddCardTitle: {
    color: colors.flexaGreenDeep,
    fontWeight: "800",
    fontSize: 15,
    marginTop: 4,
  },
  videoAddCardSub: {
    color: "#166534",
    fontWeight: "600",
    fontSize: 12,
    textAlign: "center",
  },
  videoActionBtn: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    backgroundColor: colors.flexaGreen,
    borderRadius: 999,
    paddingHorizontal: 14,
    paddingVertical: 10,
  },
  videoActionText: { color: "#fff", fontWeight: "800", fontSize: 13 },
  videoActionBtnSecondary: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: colors.flexaGreen,
    backgroundColor: colors.flexaEmeraldLight,
    paddingHorizontal: 12,
    paddingVertical: 9,
  },
  videoActionTextSecondary: { color: colors.flexaGreenDeep, fontWeight: "800", fontSize: 12 },
  videoActionBtnDanger: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: "#FECACA",
    backgroundColor: "#FEF2F2",
    paddingHorizontal: 12,
    paddingVertical: 9,
  },
  videoActionTextDanger: { color: "#B91C1C", fontWeight: "800", fontSize: 12 },
  videoError: { color: "#B91C1C", fontWeight: "700", fontSize: 12, marginBottom: 8 },
  videoHint: { fontSize: 11, lineHeight: 16, color: "#64748B", fontWeight: "600" },
});
