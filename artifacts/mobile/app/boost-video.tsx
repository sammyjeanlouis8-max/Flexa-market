/**
 * Promote a product using its main photo or an optional video.
 * Store checkout and recoverable campaign activation.
 */
import AsyncStorage from "@react-native-async-storage/async-storage";
import { checkoutVideoBoost, pendingActivation, type Pending } from "@/lib/videoBoostCheckout";
import { videoBoostPlanIdForProduct } from "@/lib/videoBoostStoreProducts";
import { Feather, MaterialCommunityIcons } from "@expo/vector-icons";
import { Audio, ResizeMode, Video } from "expo-av";
import { Image } from "expo-image";
import * as ImagePicker from "expo-image-picker";
import { useFocusEffect, useLocalSearchParams, useRouter } from "expo-router";
import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  ActionSheetIOS,
  ActivityIndicator,
  AppState,
  Alert,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import colors from "@/constants/colors";
import { useLanguage } from "@/context/LanguageContext";
import { useAuth } from "@/context/AuthContext";
import { useMarketplace } from "@/context/MarketplaceContext";
import {
  activateNativeVideoBoost,
  estimateBoost,
  NATIVE_VIDEO_BOOST_PLANS,
  saveBoosterCampaign,
  type BoostEstimate,
} from "@/lib/boostApi";
import {
  loadVideoBoostProducts,
  purchaseVideoBoostProduct,
  recoverBoostReceipt,
  purchasesAvailability,
  type VideoBoostStoreProduct,
} from "@/lib/revenueCat";
import type { VideoBoostPlanId } from "@/lib/videoBoostStoreProducts";
import { getApiBase } from "@/lib/api";
import { openChunkSource } from "@/lib/chunkSource";
import { resolveMediaUrl, toPlayableVideoUrl } from "@/lib/mediaUrl";
import { apiRequest } from "@/lib/request";
import { fetchSellerListings } from "@/lib/sellerListingsApi";
import { BoostAudienceTargeting } from "@/components/boost/BoostAudienceTargeting";
import type { GeoPlace } from "@/lib/geoPlaces";
import { useScreenText } from "@/hooks/useScreenText";

type Mode = "existing" | "new" | "video_only";
const MAX_VIDEO_MS = 120_000;

type ListingOption = { id: number; title: string; thumbnail?: string | null; listingVideoUrl?: string | null };

export default function BoostVideoScreen({ productFirst = false }: { productFirst?: boolean } = {}) {
  const tr = useScreenText();
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { t } = useLanguage();
  const { token, user, isLoading: authLoading } = useAuth();
  const { country } = useMarketplace();
  const params = useLocalSearchParams<{
    listingId?: string;
    videoUrl?: string;
    title?: string;
    plan?: string;
    budget?: string;
  }>();

  const [mode, setMode] = useState<Mode>(productFirst || params.listingId ? "existing" : "video_only");
  const [listings, setListings] = useState<ListingOption[]>([]);
  const [listingId, setListingId] = useState<number | null>(
    params.listingId ? Number(params.listingId) : null,
  );
  const [videoUri, setVideoUri] = useState<string | null>(
    resolveMediaUrl(params.videoUrl) || params.videoUrl || null,
  );
  const [remoteVideoUrl, setRemoteVideoUrl] = useState<string | null>(
    params.videoUrl ? resolveMediaUrl(params.videoUrl) || params.videoUrl : null,
  );
  const [adTitle, setAdTitle] = useState(params.title || "");
  const initialPlan =
    params.plan === "7day" || params.plan === "1day" ? params.plan : "1day";
  const [plan, setPlan] = useState<"1day" | "7day">(initialPlan);
  const selectedPlan = useMemo(
    () => NATIVE_VIDEO_BOOST_PLANS.find((p) => p.id === plan) ?? NATIVE_VIDEO_BOOST_PLANS[0],
    [plan],
  );
  const [estimate, setEstimate] = useState<BoostEstimate | null>(null);
  const [places, setPlaces] = useState<GeoPlace[]>([]);
  const [radiusKm, setRadiusKm] = useState(10);
  const [nationwide, setNationwide] = useState(true);
  const [busy, setBusy] = useState(false);
  const [uploadPct, setUploadPct] = useState<number | null>(null);
  const [step, setStep] = useState<"configure" | "purchase">("configure");
  const [pending, setPending] = useState<Pending | null>(null);
  const [visibleCount, setVisibleCount] = useState(12);
  const [listingLoading, setListingLoading] = useState(true);
  const [listingError, setListingError] = useState(false);
  const [reload, setReload] = useState(0);
  const [configurePreviewSize, setConfigurePreviewSize] = useState({ width: 0, height: 0 });
  const [purchasePreviewSize, setPurchasePreviewSize] = useState({ width: 0, height: 0 });
  const scrollRef = useRef<ScrollView>(null);
  const [previewFocused, setPreviewFocused] = useState(false);
  const [appActive, setAppActive] = useState(AppState.currentState === "active");
  useFocusEffect(useCallback(() => {
    setPreviewFocused(true);
    return () => setPreviewFocused(false);
  }, []));
  useEffect(() => {
    const subscription = AppState.addEventListener("change", state => setAppActive(state === "active"));
    return () => subscription.remove();
  }, []);
  const playPreview = previewFocused && appActive;
  useFocusEffect(useCallback(() => {
    let live = true;
    setPending(null);
    if (user?.id) void pendingActivation(AsyncStorage, user.id).then(record => {
      if (live && record) setPending(record);
    }).catch(() => { if (live) Alert.alert(t("boost_title"), t("videoDraft_error")); });
    return () => { live = false; };
  }, [user?.id, t]));
  const [storeProducts, setStoreProducts] = useState<Partial<Record<VideoBoostPlanId, VideoBoostStoreProduct>>>({});
  const [productsLoading, setProductsLoading] = useState(false);
  const [productsError, setProductsError] = useState<string | null>(null);
  const [purchaseBusy, setPurchaseBusy] = useState(false);
  useFocusEffect(
    useCallback(() => {
      if (!authLoading && !token) router.replace("/auth/login");
    }, [authLoading, token, router]),
  );

  useEffect(() => {
    void Audio.setAudioModeAsync({ playsInSilentModeIOS: true });
  }, []);

  useEffect(() => {
    if (!token) return;
    let cancelled = false;
    (async () => {
      if (user?.id) {
        try {
          setListings([]);
          setListingLoading(true);
          setListingError(false);
          const rows = await fetchSellerListings(user.id, { token, includeListingVideo: true });
          if (!cancelled) {
            setListings(
              rows.map((r) => ({
                id: Number(r.id),
                title: r.title || `${t("videoDraft_product")} #${r.id}`,
                thumbnail: resolveMediaUrl(r.images?.[0]) || r.images?.[0] || null,
                listingVideoUrl: r.listingVideoUrl?.trim() || null,
              })),
            );
          }
        } catch {
          if (!cancelled) setListingError(true);
        } finally {
          if (!cancelled) setListingLoading(false);
        }
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [token, user?.id, reload, t]);

  useEffect(() => {
    setEstimate(null);
    if (!token || !plan || (!nationwide && !places.length)) return;
    let cancelled = false;
    const t = setTimeout(() => {
      void estimateBoost(
        {
          plan,
          activeOnly: true,
          budget: selectedPlan.amountUsd,
          audience: {
            country: user?.country || country || "Haiti",
            audienceType: nationwide || places.length === 0 ? "advantage_plus" : "custom",
            places: !nationwide && places.length > 0 ? places : undefined,
            radiusKm: !nationwide && places.length > 0 ? radiusKm : undefined,
          },
        },
        { token },
      )
        .then((e) => {
          if (!cancelled) setEstimate(e);
        })
        .catch(() => {
          if (!cancelled) setEstimate(null);
        });
    }, 350);
    return () => {
      cancelled = true;
      clearTimeout(t);
    };
  }, [token, plan, selectedPlan.amountUsd, places, radiusKm, nationwide, user?.country, country]);

  useEffect(() => {
    if (step === "purchase") scrollRef.current?.scrollTo({ y: 0, animated: false });
  }, [step]);

  const accountCountry = user?.country || country || "Haiti";
  const selectedListing = useMemo(
    () => (listingId == null ? null : listings.find((row) => row.id === listingId) ?? null),
    [listingId, listings],
  );
  const hasListing = listingId !== null && Number.isSafeInteger(listingId) && listingId > 0;
  const listingVideo = mode === "existing" ? selectedListing?.listingVideoUrl || null : null;
  const previewVideo = toPlayableVideoUrl(listingVideo) || toPlayableVideoUrl(videoUri || remoteVideoUrl);
  const previewPhoto = selectedListing?.thumbnail || null;
  const photoOnly = mode === "existing" && !previewVideo;
  const videoLabel = t(mode === "existing" ? "boost_optionalVideo" : "videoDraft_video");
  const reach = estimate?.durationDays === selectedPlan.days && estimate.budget === selectedPlan.amountUsd
    ? estimate.activeReach : null;
  const price = storeProducts[plan]?.priceString;
  const canContinue = !busy && (mode === "new" || (!productsLoading && !!price &&
    (mode !== "existing" || (!!selectedListing && !listingLoading))));
  const previewTitle = (adTitle.trim() || selectedListing?.title || t("videoDraft_only")).trim();
  const audienceLabel =
    nationwide || places.length === 0
      ? `${t("videoDraft_national")} · ${accountCountry}`
      : `${t("videoDraft_local")} · ${places
          .map((place) => place.name)
          .filter(Boolean)
          .slice(0, 2)
          .join(", ")}`;

  const applyPickedVideo = (asset: ImagePicker.ImagePickerAsset) => {
    // expo-image-picker reports duration in ms; some Android builds return seconds.
    const raw = Number(asset.duration);
    if (Number.isFinite(raw) && raw > 0) {
      const durationMs = raw > 1000 ? raw : raw * 1000;
      if (durationMs > MAX_VIDEO_MS) {
        Alert.alert(t("videoDraft_tooLong"), t("videoDraft_limit"));
        return;
      }
    }
    setVideoUri(asset.uri);
    setRemoteVideoUrl(null);
    if (!adTitle && mode === "video_only") setAdTitle(t("videoDraft_only"));
  };

  const pickVideo = async () => {
    if (Platform.OS === "ios") {
      const perm = await ImagePicker.requestMediaLibraryPermissionsAsync();
      if (!perm.granted) {
        Alert.alert(t("videoDraft_permission"), t("videoDraft_photos"));
        return;
      }
    }
    const result = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ["videos"],
      quality: 1,
      videoMaxDuration: 120,
    });
    if (result.canceled || !result.assets?.[0]) return;
    applyPickedVideo(result.assets[0]);
  };

  const recordVideo = async () => {
    const perm = await ImagePicker.requestCameraPermissionsAsync();
    if (!perm.granted) {
      Alert.alert(t("videoDraft_permission"), t("videoDraft_camera"));
      return;
    }
    const result = await ImagePicker.launchCameraAsync({
      mediaTypes: ["videos"],
      quality: 1,
      videoMaxDuration: 120,
      cameraType: ImagePicker.CameraType.back,
    });
    if (result.canceled || !result.assets?.[0]) return;
    applyPickedVideo(result.assets[0]);
  };

  /** Single Add Video entry — native sheet offers Record or Library (OTA-safe, no new native modules). */
  const openAddVideoPicker = () => {
    if (Platform.OS === "ios") {
      ActionSheetIOS.showActionSheetWithOptions(
        {
          options: [t("videoDraft_cancel"), t("videoDraft_record"), t("videoDraft_library")],
          cancelButtonIndex: 0,
          userInterfaceStyle: "light",
        },
        (buttonIndex) => {
          if (buttonIndex === 1) void recordVideo();
          if (buttonIndex === 2) void pickVideo();
        },
      );
      return;
    }
    Alert.alert(t("videoDraft_video"), t("videoDraft_limit"), [
      { text: t("videoDraft_cancel"), style: "cancel" },
      { text: t("videoDraft_record"), onPress: () => void recordVideo() },
      { text: t("videoDraft_library"), onPress: () => void pickVideo() },
    ]);
  };

  const clearVideo = () => {
    setVideoUri(null);
    setRemoteVideoUrl(null);
    setUploadPct(null);
  };

  const uploadedVideo = useRef<{ uri: string; url: string } | null>(null);
  const uploadLocalVideo = async (): Promise<string | null> => {
    if (!token || !videoUri) return remoteVideoUrl;
    if (uploadedVideo.current?.uri === videoUri) return uploadedVideo.current.url;
    if (remoteVideoUrl && !videoUri.startsWith("file:")) return remoteVideoUrl;
    if (!videoUri.startsWith("file:") && !videoUri.startsWith("content:")) {
      return resolveMediaUrl(videoUri) || videoUri;
    }

    setUploadPct(0);
    // Streams the file chunk by chunk (no full-video Blob in memory).
    const source = await openChunkSource(videoUri);
    const totalBytes = source.size;
    if (totalBytes < 1 || totalBytes > 200 * 1024 * 1024) {
      throw new Error(t("videoDraft_uploadError"));
    }
    const contentType = source.type || "video/mp4";
    // Must equal the server's CHUNK_SIZE_BYTES (api-server routes/storage.ts):
    // chunk-init rejects any other totalChunks and each PUT must be exactly this size.
    const chunkSize = 8 * 1024 * 1024;
    const totalChunks = Math.ceil(totalBytes / chunkSize);

    const init = await apiRequest<{ uploadId: string }>("/storage/uploads/chunk-init", {
      token,
      method: "POST",
      body: { totalChunks, totalBytes, contentType, purpose: "boost" },
    });
    const uploadId = init.uploadId;
    for (let index = 0; index < totalChunks; index += 1) {
      const start = index * chunkSize;
      const buf = await source.read(start, chunkSize);
      const res = await fetch(`${getApiBase()}/storage/uploads/chunk/${uploadId}/${index}`, {
        method: "PUT",
        headers: {
          Authorization: `Bearer ${token}`,
          "Content-Type": contentType,
        },
        body: buf,
      });
      if (!res.ok) throw new Error(t("videoDraft_uploadError"));
      setUploadPct(Math.round(((index + 1) / totalChunks) * 90));
    }

    let finalized = await apiRequest<{ status?: string; url?: string }>(
      `/storage/uploads/chunk-finalize/${uploadId}`,
      { token, method: "POST", body: {} },
    );
    if (finalized.status === "complete" && finalized.url) {
      setUploadPct(100);
      setRemoteVideoUrl(finalized.url);
      uploadedVideo.current = { uri: videoUri, url: finalized.url };
      return finalized.url;
    }
    // Server-side H.264 normalization can queue behind other uploads: wait up to ~6 min.
    for (let i = 0; i < 180; i += 1) {
      await new Promise((r) => setTimeout(r, 2000));
      const status = await apiRequest<{ status?: string; url?: string }>(
        `/storage/uploads/chunk-status/${uploadId}`,
        { token },
      );
      setUploadPct(90 + Math.min(9, i));
      if (status.status === "complete" && status.url) {
        setUploadPct(100);
        setRemoteVideoUrl(status.url);
        uploadedVideo.current = { uri: videoUri, url: status.url };
        return status.url;
      }
      if (status.status === "failed") throw new Error(t("videoDraft_uploadError"));
    }
    throw new Error(t("videoDraft_uploadError"));
  };

  const audiencePayload = useMemo(() => {
    const custom = !nationwide && places.length > 0;
    return {
      country: accountCountry,
      audienceType: custom ? ("custom" as const) : ("advantage_plus" as const),
      places: custom ? places : undefined,
      radiusKm: custom ? radiusKm : undefined,
    };
  }, [accountCountry, nationwide, places, radiusKm]);

  const prepareDraft = async (authToken: string) => {
    const url = photoOnly ? null : listingVideo || await uploadLocalVideo();
    if (photoOnly ? !previewPhoto || !listingId : !url) {
      throw new Error(t(photoOnly ? "boost_needPhoto" : "videoDraft_uploadError"));
    }
    const start = new Date();
    const saved = await saveBoosterCampaign({
      mode: "draft",
      adFormat: photoOnly ? "image" : "video",
      adTitle: previewTitle,
      videoUrl: url,
      ...(listingVideo ? { reuseListingVideo: true } : {}),
      listingId: mode === "existing" ? listingId : null,
      audience: audiencePayload,
      pricingChannel: "native_video",
      receiptVersion: 1,
      planId: selectedPlan.id,
      plan: selectedPlan.id,
      budget: selectedPlan.amountUsd,
      startDate: start.toISOString(),
      endDate: new Date(start.getTime() + selectedPlan.days * 86400000).toISOString(),
      ctaType: mode === "video_only" ? "message" : "buy_now",
    }, { token: authToken });
    // Older servers can save image drafts but cannot activate them through IAP.
    if (!Number.isSafeInteger(saved.boostId) || saved.boostId <= 0 || saved.status !== "draft" ||
        (mode === "existing" && saved.listingId !== listingId) ||
        (photoOnly && !saved.nativePhotoReady)) throw new Error(t("videoDraft_saveFirst"));
    return saved;
  };

  const validCreative = () => {
    if (!nationwide && !places.length) {
      Alert.alert(t("videoDraft_audience"), t("videoDraft_areas"));
      return false;
    }
    if (mode === "existing" && (!selectedListing || listingLoading)) {
      Alert.alert(t("boost_title"), t("promoChooseProduct"));
      return false;
    }
    if (!previewVideo && !previewPhoto) {
      Alert.alert(t("boost_title"), t(photoOnly ? "boost_needPhoto" : "videoDraft_addFirst"));
      return false;
    }
    return true;
  };

  const onSaveDraft = async () => {
    if (!token || busy || !validCreative()) return;
    setBusy(true);
    try {
      const saved = await prepareDraft(token);
      Alert.alert(t("promoSaved"), `#${saved.boostId} · ${t(selectedPlan.days === 1 ? "videoDraft_day" : "videoDraft_week")}`, [
        { text: t("promoOpenDrafts"), onPress: () => router.push("/my-drafts" as any) },
        { text: tr("OK") },
      ]);
    } catch (e) {
      Alert.alert(t("promoFailed"), t("pvRetry"));
    } finally {
      setBusy(false);
      setUploadPct(null);
    }
  };

  const loadId = useRef(0);
  const loadPurchaseProducts = useCallback(async () => {
    const id = ++loadId.current;
    setStoreProducts({});
    setProductsLoading(false);
    if (!user?.id) return;
    const avail = purchasesAvailability();
    if (!avail.ok) {
      setStoreProducts({});
      setProductsError(t("videoDraft_noProducts"));
      return;
    }
    setProductsLoading(true);
    setProductsError(null);
    try {
      const loaded = await loadVideoBoostProducts(user.id);
      if (id !== loadId.current) return;
      setStoreProducts(loaded.products);
      if (!loaded.products["1day"] && !loaded.products["7day"]) {
        setProductsError(t("videoDraft_noProducts"));
      } else if (!loaded.products["1day"] || !loaded.products["7day"]) {
        setProductsError(t("boost_somePricesMissing"));
      }
    } catch (e) {
      if (id !== loadId.current) return;
      setStoreProducts({});
      setProductsError(t("videoDraft_priceError"));
    } finally {
      if (id === loadId.current) setProductsLoading(false);
    }
  }, [user?.id, t]);

  useEffect(() => {
    void loadPurchaseProducts();
    return () => { loadId.current++; };
  }, [loadPurchaseProducts]);

  const onContinueToPurchase = () => {
    if (!token || !canContinue) return;
    if (mode === "new") {
      router.push("/sell" as any);
      return;
    }
    if (validCreative()) setStep("purchase");
  };

  const onPurchase = async () => {
    if (!token || !user?.id || purchaseBusy || (!pending && (productsLoading || !validCreative()))) return;
    setPurchaseBusy(true);
    try {
      const activated = await checkoutVideoBoost(AsyncStorage, user.id, async () => {
        const product = storeProducts[plan];
        if (pending || !product?.priceString || videoBoostPlanIdForProduct(product.productId) !== plan) {
          Alert.alert(t("boost_title"), t("videoDraft_noProducts"));
          return null;
        }
        const saved = await prepareDraft(token);
        return { boostId: saved.boostId, productId: product.productId,
          buy: () => purchaseVideoBoostProduct(user.id, product) };
      }, record => activateNativeVideoBoost(record, { token }),
      (productId, startedAt) => recoverBoostReceipt(user.id, productId, startedAt));
      if (!activated) return;
      if ("duplicate" in activated && activated.duplicate) {
        setPending(await pendingActivation(AsyncStorage, user.id));
        return;
      }
      setPending(null);
      setStep("configure");
      if ("sandbox" in activated && activated.sandbox) {
        Alert.alert(t("boost_title"), t("videoDraft_sandbox"));
        return;
      }
      Alert.alert(t("videoDraft_success"), `${t("videoDraft_active")} #${activated.boostId}.`, [
        { text: t("boost_myCampaigns"), onPress: () => router.push("/my-boosts") },
        { text: tr("OK") },
      ]);
    } catch (e) {
      const record = await pendingActivation(AsyncStorage, user.id).catch(() => null);
      setPending(record);
      Alert.alert(t("boost_title"), record?.alreadyAppliedTo ? `${t("videoDraft_duplicate")} #${record.alreadyAppliedTo}. ${t("videoDraft_duplicateHelp")}` : record ? t(record.transactionId ? "videoDraft_pending" : "videoDraft_unknown") : t("videoDraft_error"));
    } finally {
      setUploadPct(null);
      setPurchaseBusy(false);
    }
  };

  return (
    <View style={[styles.root, { paddingTop: insets.top }]}>
      <View style={styles.header}>
        <Pressable accessibilityRole="button" accessibilityLabel={tr("Back")} testID="auto-boost-video-8baf4a08"
          onPress={() => {
            if (purchaseBusy) return;
            if (!pending && step === "purchase") {
              setStep("configure");
              return;
            }
            if (router.canGoBack()) router.back();
            else router.replace("/videos");
          }}
          style={styles.iconBtn}
        >
          <Feather name="arrow-left" size={20} color="#FFFFFF" />
        </Pressable>
        <Text style={styles.brand}>Flexa Market</Text>
        <Pressable accessibilityRole="button" accessibilityLabel={tr("Listings")} hitSlop={4} testID="auto-boost-video-d9c5e5db" style={styles.iconBtn} onPress={() => router.push("/my-listings" as any)}>
          <Feather name="home" size={18} color="#FFFFFF" />
        </Pressable>
      </View>

      <ScrollView ref={scrollRef} style={styles.body} contentContainerStyle={{ paddingBottom: 40 }}>
        {pending ? (
          <View>
            <Text style={styles.title}>{t("boost_title")} #{pending.boostId}</Text>
            <Text style={styles.sub}>{pending.alreadyAppliedTo
              ? `${t("videoDraft_duplicate")} #${pending.alreadyAppliedTo}. ${t("videoDraft_duplicateHelp")}`
              : t(pending.transactionId ? "videoDraft_pending" : "videoDraft_unknown")}</Text>
            <Pressable testID="boost-check-payment" style={styles.primaryBtn} disabled={purchaseBusy} onPress={onPurchase}>
              <Text style={styles.primaryText}>{t(pending.transactionId && !pending.alreadyAppliedTo ? "videoDraft_activate" : "videoDraft_check")}</Text>
            </Pressable>
            {pending.alreadyAppliedTo ? <Pressable style={styles.listingRow} onPress={() => router.push("/my-boosts")}>
              <Text style={styles.retryText}>{t("boost_myCampaigns")}</Text>
            </Pressable> : null}
            <Pressable style={styles.listingRow} onPress={() => router.push("/support" as any)}>
              <Text style={styles.retryText}>{t("videoDraft_support")}</Text>
            </Pressable>
          </View>
        ) : step === "purchase" ? (
          <View>
            <View style={styles.purchaseHead}>
              <View style={styles.purchaseMark}>
                <MaterialCommunityIcons name="bullhorn" size={28} color={colors.flexaGreen} />
              </View>
              <View style={styles.purchaseHeadCopy}>
                <Text style={styles.purchaseTitle}>{t(photoOnly ? "boost_pickFormat" : "boost_videoTitle")}</Text>
                <Text style={styles.purchaseSub}>{photoOnly ? t("boost_photoHint") : t("videoDraft_promote")}</Text>
              </View>
            </View>

            <View style={styles.reviewCard} testID="boost-purchase-preview">
              <View
                style={styles.reviewMedia}
                onLayout={(event) => {
                  const { width, height } = event.nativeEvent.layout;
                  setPurchasePreviewSize({ width, height });
                }}
              >
                {previewVideo ? (
                  <Video
                    testID="boost-purchase-video"
                    style={styles.reviewVideo}
                    videoStyle={purchasePreviewSize.width ? purchasePreviewSize : styles.reviewVideo}
                    source={{ uri: previewVideo }}
                    resizeMode={ResizeMode.COVER}
                    shouldPlay={playPreview}
                    isLooping
                    useNativeControls
                    usePoster={false}
                    accessibilityLabel={t("videoDraft_videoPreview")}
                  />
                ) : previewPhoto ? (
                  <Image
                    testID="boost-purchase-photo"
                    source={{ uri: previewPhoto }}
                    style={styles.reviewPhoto}
                    contentFit="cover"
                    accessibilityLabel={t("videoDraft_photoPreview")}
                  />
                ) : (
                  <View style={styles.reviewEmpty}>
                    <Feather name={mode === "existing" ? "image" : "video"} size={22} color="#94A3B8" />
                  </View>
                )}
              </View>
            </View>

            <View style={styles.reviewMeta}>
              {previewPhoto ? (
                <Image
                  testID="boost-purchase-thumbnail"
                  source={{ uri: previewPhoto }}
                  style={styles.reviewThumb}
                  contentFit="cover"
                  accessibilityLabel={t("videoDraft_photoPreview")}
                />
              ) : (
                <View style={styles.reviewThumbFallback}>
                  <Feather name="image" size={16} color="#94A3B8" />
                </View>
              )}
              <View style={styles.reviewCopy}>
                <Text style={styles.reviewTitle} numberOfLines={2}>
                  {previewTitle}
                </Text>
                <View style={styles.reviewPlace}>
                  <Feather name="map-pin" size={14} color="#64748B" />
                  <Text style={styles.reviewPlaceText} numberOfLines={1}>
                    {audienceLabel}
                  </Text>
                </View>
              </View>
            </View>

            <View style={styles.payableBox} testID="boost-payable-total">
              <View style={styles.payableCopy}>
                <Text style={styles.payableLabel}>{t("videoDraft_selected")}</Text>
                <Text style={styles.payableValue}>
                  {t(plan === "1day" ? "videoDraft_day" : "videoDraft_week")}
                  {storeProducts[plan]?.priceString ? ` · ${storeProducts[plan]?.priceString}` : ""}
                </Text>
                <Text style={styles.oneTime}>{t("videoDraft_once")}</Text>
              </View>
              <View style={styles.payableShield}>
                <Feather name="shield" size={22} color={colors.flexaGreen} />
              </View>
            </View>

            {productsError ? (
              <View style={styles.errorBox}>
                <Text style={styles.errorText}>{productsError}</Text>
                <Pressable disabled={productsLoading || purchaseBusy} onPress={() => void loadPurchaseProducts()} testID="boost-retry-products">
                  <Text style={styles.retryText}>{t("videoDraft_retry")}</Text>
                </Pressable>
              </View>
            ) : null}

            <Pressable
              style={[styles.primaryBtn, (purchaseBusy || productsLoading || !storeProducts[plan]?.priceString) && styles.disabled]}
              disabled={purchaseBusy || productsLoading || !storeProducts[plan]?.priceString}
              onPress={() => void onPurchase()}
              accessibilityRole="button"
              testID="boost-purchase"
            >
              {purchaseBusy ? (
                <ActivityIndicator color="#fff" />
              ) : (
                <Text style={styles.primaryText}>
                  {storeProducts[plan]?.priceString
                    ? `${t("videoDraft_buy")} · ${storeProducts[plan]?.priceString}`
                    : t("videoDraft_noPurchase")}
                </Text>
              )}
            </Pressable>
          </View>
        ) : (
          <>
        <Text style={styles.title}>{mode === "existing" ? t("boost_pickFormat") : t("promoDraftTitle")}</Text>
        <Text style={styles.sub}>
          {t(mode === "existing" && !listingVideo ? "boost_photoHint" : "boost_videoHint")}
        </Text>

        <View
          style={[
            styles.preview,
            previewVideo || previewPhoto ? styles.previewTall : null,
            previewPhoto && !previewVideo ? styles.previewPhotoSurface : null,
          ]}
          onLayout={(event) => {
            const { width, height } = event.nativeEvent.layout;
            setConfigurePreviewSize({ width, height });
          }}
        >
          {previewVideo ? (
            <>
              <Video
                testID="boost-configure-video"
                style={styles.previewVideo}
                videoStyle={configurePreviewSize.width ? configurePreviewSize : styles.previewVideo}
                posterStyle={configurePreviewSize.width ? configurePreviewSize : styles.previewVideo}
                source={{ uri: previewVideo }}
                resizeMode={ResizeMode.CONTAIN}
                shouldPlay={playPreview}
                isLooping
                useNativeControls
                posterSource={previewPhoto ? { uri: previewPhoto } : undefined}
                usePoster={Boolean(previewPhoto)}
                accessibilityLabel={t("videoDraft_videoPreview")}
              />
            </>
          ) : previewPhoto ? (
            <>
              <Image
                testID="boost-configure-photo"
                source={{ uri: previewPhoto }}
                style={styles.previewPhoto}
                contentFit="cover"
                accessibilityLabel={t("videoDraft_photoPreview")}
              />
              <View style={styles.previewActions}>
                <Pressable
                  style={styles.addVideoBtn}
                  onPress={openAddVideoPicker}
                  testID="boost-add-video"
                  accessibilityLabel={videoLabel}
                >
                  <Feather name="plus" size={16} color="#FFFFFF" />
                  <Text style={styles.addVideoBtnText}>{videoLabel}</Text>
                </Pressable>
              </View>
            </>
          ) : (
            <View style={styles.previewEmpty}>
              <Feather name="video" size={22} color="#94A3B8" />
              <Text style={styles.previewEmptyText}>{t("videoDraft_limit")}</Text>
              {!(mode === "existing" && hasListing && listingLoading) && (
                <Pressable
                  style={styles.addVideoBtn}
                  onPress={openAddVideoPicker}
                  testID="boost-add-video"
                  accessibilityLabel={videoLabel}
                >
                  <Feather name="plus" size={16} color="#FFFFFF" />
                  <Text style={styles.addVideoBtnText}>{videoLabel}</Text>
                </Pressable>
              )}
            </View>
          )}
        </View>
        {previewVideo && !listingVideo ? (
          <View style={styles.previewActionsBelow}>
            <Pressable
              testID="boost-replace-video"
              style={styles.previewActionBtn}
              onPress={openAddVideoPicker}
              accessibilityLabel={t("videoDraft_replace")}
            >
              <Feather name="refresh-cw" size={13} color="#FFFFFF" />
              <Text style={styles.previewActionText}>{t("videoDraft_replace")}</Text>
            </Pressable>
            <Pressable
              testID="boost-remove-video"
              style={[styles.previewActionBtn, styles.previewActionDanger]}
              onPress={clearVideo}
              accessibilityLabel={t("videoDraft_remove")}
            >
              <Feather name="trash-2" size={13} color="#FFFFFF" />
              <Text style={styles.previewActionText}>{t("videoDraft_remove")}</Text>
            </Pressable>
          </View>
        ) : null}
        {uploadPct != null ? (
          <Text style={styles.uploadPct}>{t("videoDraft_upload")} {uploadPct}%</Text>
        ) : null}

        {!(productFirst && selectedListing) && <>
            <Text style={styles.section}>{t("videoDraft_mode")}</Text>
            <View style={styles.modeRow}>
              {(
                [
                  { id: "existing", label: t("videoDraft_existing"), icon: "tag" },
                  { id: "new", label: t("videoDraft_new"), icon: "plus" },
                  { id: "video_only", label: t("videoDraft_only"), icon: "video" },
                ] as const
              ).map((m) => {
                const active = mode === m.id;
                return (
                  <Pressable
                    key={m.id}
                    style={[styles.modeCard, active && styles.modeCardActive]}
                    onPress={() => {
                      if (m.id === mode) return;
                      setListingId(null);
                      setAdTitle("");
                      setVideoUri(null);
                      setRemoteVideoUrl(null);
                      setMode(m.id);
                    }}
                    testID={`boost-mode-${m.id}`}
                  >
                    <Feather
                      name={m.icon as any}
                      size={14}
                      color={active ? colors.flexaGreen : "#64748B"}
                    />
                    <Text style={[styles.modeText, active && styles.modeTextActive]} numberOfLines={2}>
                      {m.label}
                    </Text>
                    <View style={[styles.radio, active && styles.radioOn]} />
                  </Pressable>
                );
              })}
            </View>
        </>}

        {mode === "existing" ? (
          <View style={styles.block}>
            {!hasListing ? (
              <Pressable style={styles.listingRow} onPress={() => router.push("/my-listings")}>
                <Text style={styles.retryText}>{t("boost_goListings")}</Text>
              </Pressable>
            ) : selectedListing ? (
              <View testID="boost-selected-listing" style={styles.listingRow}>
                <Text style={styles.listingTitle} numberOfLines={2}>{selectedListing.title}</Text>
                <Pressable testID="boost-change-listing" onPress={() => {
                  clearVideo();
                  setListingId(null);
                  setAdTitle("");
                }}>
                  <Text style={styles.retryText}>{t("boost_changeListing")}</Text>
                </Pressable>
              </View>
            ) : null}
            {!selectedListing && <>
              <Text style={styles.section}>{t("videoDraft_select")}</Text>
              {listings.slice(0, visibleCount).map((l) => (
                <Pressable testID="auto-boost-video-1064da81"
                  key={l.id}
                  style={[styles.listingRow, listingId === l.id && styles.listingRowActive]}
                  onPress={() => {
                    if (listingId === l.id) return;
                    clearVideo();
                    setListingId(l.id);
                    setAdTitle(l.title);
                  }}
                >
                  {l.thumbnail ? (
                    <Image
                      source={{ uri: l.thumbnail }}
                      style={styles.listingThumb}
                      contentFit="cover"
                      accessibilityLabel={l.title}
                    />
                  ) : (
                    <View style={styles.listingThumbFallback}>
                      <Feather name="image" size={14} color="#94A3B8" />
                    </View>
                  )}
                  <Text style={styles.listingTitle} numberOfLines={1}>
                    {l.title}
                  </Text>
                  {listingId === l.id ? <Feather name="check" size={16} color={colors.flexaGreen} /> : null}
                </Pressable>
              ))}
              {listings.length > visibleCount && (
                <Pressable onPress={() => setVisibleCount(count => count + 12)} style={styles.listingRow}>
                  <Text style={styles.retryText}>{t("videoDraft_more")}</Text>
                </Pressable>
              )}
              {listingLoading ? <ActivityIndicator color={colors.flexaGreen} /> : listingError ? (
                <Pressable onPress={() => setReload(n => n + 1)}>
                  <Text style={styles.retryText}>{t("videoDraft_error")} {t("videoDraft_retry")}</Text>
                </Pressable>
              ) : !listings.length ? (
                <Text style={styles.hint}>{t("videoDraft_empty")}</Text>
              ) : null}
            </>}
          </View>
        ) : null}

        <Text style={styles.section}>{t("videoDraft_title")}</Text>
        <TextInput
          style={styles.input}
          value={adTitle}
          onChangeText={setAdTitle}
          placeholder={selectedListing?.title || t("videoDraft_placeholder")}
          placeholderTextColor="#94A3B8"
        />

        <BoostAudienceTargeting
          country={accountCountry}
          token={token}
          places={places}
          onPlacesChange={setPlaces}
          radiusKm={radiusKm}
          onRadiusChange={setRadiusKm}
          nationwide={nationwide}
          onNationwideChange={setNationwide}
        />

        {mode !== "new" && (
          <>
            <Text style={styles.section}>{t("boost_duration")}</Text>
            <View style={styles.planRow}>
              {(["1day", "7day"] as const).map((planId) => {
                const store = storeProducts[planId];
                const on = plan === planId;
                return (
                  <Pressable
                    key={planId}
                    testID={`boost-plan-${planId}`}
                    style={[styles.planCard, on && styles.planCardOn]}
                    onPress={() => setPlan(planId)}
                    accessibilityRole="radio"
                    accessibilityState={{ checked: on, disabled: purchaseBusy || productsLoading || !store }}
                    disabled={purchaseBusy || productsLoading || !store}
                  >
                    <Text style={[styles.planDays, on && styles.planDaysOn]}>{t(planId === "1day" ? "videoDraft_day" : "videoDraft_week")}</Text>
                    {productsLoading ? (
                      <ActivityIndicator color={colors.flexaGreen} />
                    ) : (
                      <Text style={[styles.planPrice, on && styles.planPriceOn]}>
                        {store?.priceString || t("videoDraft_unavailable")}
                      </Text>
                    )}
                    <View style={[styles.planRadio, on && styles.planRadioOn]}>
                      {on ? <View style={styles.planRadioDot} /> : null}
                    </View>
                  </Pressable>
                );
              })}
            </View>

            <Text style={styles.hint} testID="boost-3day-unavailable">
              {t("boost_daysPlan").replace("{{n}}", "3")} · {t("videoDraft_unavailable")}
            </Text>
            {productsError ? (
              <View style={styles.errorBox}>
                <Text style={styles.errorText}>{productsError}</Text>
                <Pressable disabled={productsLoading || purchaseBusy} onPress={() => void loadPurchaseProducts()} testID="boost-retry-configure">
                  <Text style={styles.retryText}>{t("videoDraft_retry")}</Text>
                </Pressable>
              </View>
            ) : null}

            <Text style={styles.section} testID="boost-active-reach">
              {typeof reach === "number" && Number.isFinite(reach) && reach > 0
                ? t("boost_activeLimit").replace("{{n}}", reach.toLocaleString())
                : t("boost_reachError")}
            </Text>
            <Text style={styles.hint}>{t("boost_reachNote")}</Text>
            <Text style={styles.hint}>{t("videoDraft_once")}</Text>
          </>
        )}

        <Pressable style={[styles.primaryBtn, !canContinue && styles.disabled]} disabled={!canContinue}
          onPress={() => void onContinueToPurchase()}
          accessibilityRole="button" testID="boost-continue-purchase">
          {busy ? <ActivityIndicator color="#fff" /> : (
            <Text style={styles.primaryText}>{mode === "new" ? t("promoCreateProduct") : price ? `${t("videoDraft_next")} · ${price}` : t("videoDraft_noPurchase")}</Text>
          )}
        </Pressable>
        {mode !== "new" ? (
          <Pressable style={styles.secondaryBtn} disabled={busy} onPress={() => void onSaveDraft()}
            accessibilityRole="button" testID="boost-save-draft">
            <Text style={styles.secondaryText}>{t("promoSaveDraft")}</Text>
          </Pressable>
        ) : null}
        <Pressable testID="boost-manage-in-app" accessibilityRole="button" style={styles.listingRow} onPress={() => router.push("/my-boosts")}>
          <Feather name="bar-chart-2" size={18} color={colors.flexaGreen} />
          <Text style={styles.listingTitle}>{t("boost_myCampaigns")}</Text>
        </Pressable>
        <Pressable testID="boost-seller-plans" accessibilityRole="button" style={styles.listingRow} onPress={() => router.push("/subscription")}>
          <Feather name="layers" size={18} color={colors.flexaGreen} />
          <Text style={styles.listingTitle}>{t("boost_plans")}</Text>
        </Pressable>
          </>
        )}
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.flexaGreen },
  header: {
    height: 44,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingHorizontal: 8,
  },
  iconBtn: { width: 40, height: 40, alignItems: "center", justifyContent: "center" },
  brand: { color: "#fff", fontSize: 17, fontWeight: "700" },
  body: { flex: 1, backgroundColor: "#fff", paddingHorizontal: 16 },
  title: { fontSize: 18, fontWeight: "800", color: "#0F172A", marginTop: 12 },
  sub: { fontSize: 12, color: "#64748B", marginTop: 4, marginBottom: 10, lineHeight: 17 },
  purchaseHead: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    marginTop: 14,
    marginBottom: 14,
  },
  purchaseMark: {
    width: 42,
    height: 42,
    alignItems: "center",
    justifyContent: "center",
  },
  purchaseHeadCopy: { flex: 1 },
  purchaseTitle: { fontSize: 28, fontWeight: "800", color: "#0F172A", letterSpacing: -0.4 },
  purchaseSub: { marginTop: 2, fontSize: 13, color: "#64748B", lineHeight: 18 },
  preview: {
    width: "100%",
    minHeight: 132,
    aspectRatio: 2.35,
    borderRadius: 12,
    overflow: "hidden",
    backgroundColor: "#0F172A",
    position: "relative",
  },
  previewTall: { aspectRatio: 1, minHeight: 280 },
  previewPhotoSurface: { backgroundColor: "#F1F5F9" },
  previewVideo: { width: "100%", height: "100%" },
  previewPhoto: { position: "absolute", top: 0, right: 0, bottom: 0, left: 0, width: "100%", height: "100%" },
  previewEmpty: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    gap: 8,
    paddingHorizontal: 14,
    paddingVertical: 12,
  },
  previewEmptyText: { color: "#94A3B8", fontSize: 12, textAlign: "center", fontWeight: "500" },
  addVideoBtn: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    backgroundColor: colors.flexaGreen,
    borderRadius: 999,
    paddingHorizontal: 16,
    paddingVertical: 10,
    marginTop: 2,
  },
  addVideoBtnText: { color: "#FFFFFF", fontSize: 13, fontWeight: "700" },
  previewActions: {
    position: "absolute",
    right: 8,
    bottom: 8,
    flexDirection: "row",
    gap: 6,
  },
  previewActionsBelow: {
    marginTop: 8,
    flexDirection: "row",
    justifyContent: "flex-end",
    gap: 8,
  },
  previewActionBtn: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
    backgroundColor: "rgba(15,23,42,0.72)",
    borderRadius: 999,
    paddingHorizontal: 10,
    paddingVertical: 6,
  },
  previewActionDanger: { backgroundColor: "rgba(185,28,28,0.85)" },
  previewActionText: { color: "#FFFFFF", fontSize: 11, fontWeight: "700" },
  uploadPct: { marginTop: 6, fontSize: 12, color: colors.flexaGreen, fontWeight: "700" },
  section: { marginTop: 18, marginBottom: 8, fontSize: 16, fontWeight: "800", color: "#0F172A" },
  modeRow: { flexDirection: "row", gap: 8 },
  modeCard: {
    flex: 1,
    minHeight: 72,
    borderRadius: 12,
    borderWidth: 1.5,
    borderColor: "#E2E8F0",
    padding: 8,
    gap: 6,
    backgroundColor: "#fff",
  },
  modeCardActive: {
    borderColor: colors.flexaGreen,
    backgroundColor: "rgba(20,108,67,0.08)",
  },
  modeText: { fontSize: 11, fontWeight: "700", color: "#64748B" },
  modeTextActive: { color: colors.flexaGreen },
  radio: {
    marginTop: "auto",
    width: 14,
    height: 14,
    borderRadius: 7,
    borderWidth: 1.5,
    borderColor: "#CBD5E1",
    alignSelf: "flex-end",
  },
  radioOn: { borderColor: colors.flexaGreen, backgroundColor: colors.flexaGreen },
  block: { marginTop: 4 },
  listingRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    paddingVertical: 10,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: "#E2E8F0",
  },
  listingRowActive: { backgroundColor: "rgba(20,108,67,0.06)" },
  listingThumb: {
    width: 40,
    height: 40,
    borderRadius: 8,
    backgroundColor: "#E2E8F0",
  },
  listingThumbFallback: {
    width: 40,
    height: 40,
    borderRadius: 8,
    backgroundColor: "#F1F5F9",
    alignItems: "center",
    justifyContent: "center",
  },
  listingTitle: { flex: 1, fontSize: 13, color: "#0F172A", fontWeight: "600" },
  input: {
    marginBottom: 18,
    minHeight: 48,
    borderWidth: 1,
    borderColor: "#E2E8F0",
    borderRadius: 10,
    paddingHorizontal: 12,
    paddingVertical: 10,
    fontSize: 14,
    color: "#0F172A",
  },
  audienceCard: {
    borderWidth: 1,
    borderColor: "#E2E8F0",
    borderRadius: 12,
    padding: 12,
  },
  audienceRow: { flexDirection: "row", alignItems: "center", gap: 6 },
  audienceCountry: { fontSize: 13, fontWeight: "700", color: "#0F172A" },
  audienceLabel: { marginTop: 10, fontSize: 11, fontWeight: "700", color: "#64748B" },
  reviewCard: {
    borderRadius: 18,
    overflow: "hidden",
    backgroundColor: "#0F172A",
  },
  reviewMedia: {
    width: "100%",
    aspectRatio: 1.45,
    backgroundColor: "#0F172A",
  },
  reviewVideo: { width: "100%", height: "100%" },
  reviewPhoto: { width: "100%", height: "100%" },
  reviewEmpty: { flex: 1, alignItems: "center", justifyContent: "center" },
  reviewMeta: {
    marginTop: 10,
    marginBottom: 14,
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    paddingHorizontal: 12,
    paddingVertical: 10,
    borderRadius: 16,
    backgroundColor: "#F1F5F9",
  },
  reviewThumb: {
    width: 48,
    height: 48,
    borderRadius: 12,
    backgroundColor: "#E2E8F0",
  },
  reviewThumbFallback: {
    width: 48,
    height: 48,
    borderRadius: 12,
    backgroundColor: "#E2E8F0",
    alignItems: "center",
    justifyContent: "center",
  },
  reviewCopy: { flex: 1, gap: 3 },
  reviewTitle: { fontSize: 18, fontWeight: "800", color: "#0F172A" },
  reviewPlace: { flexDirection: "row", alignItems: "center", gap: 6 },
  reviewPlaceText: { flex: 1, fontSize: 13, color: "#64748B", fontWeight: "600" },
  planRow: { flexDirection: "row", gap: 10 },
  planCard: {
    flex: 1,
    borderWidth: 1.5,
    borderColor: "#E2E8F0",
    borderRadius: 16,
    paddingVertical: 16,
    paddingHorizontal: 14,
    backgroundColor: "#FFFFFF",
    gap: 6,
    minHeight: 104,
  },
  planCardOn: {
    borderColor: colors.flexaGreen,
    backgroundColor: "#F3FBF6",
  },
  planDays: { paddingRight: 24, fontSize: 18, fontWeight: "700", color: "#0F172A" },
  planDaysOn: { color: colors.flexaGreen },
  planPrice: { fontSize: 21, fontWeight: "800", color: "#0F172A", letterSpacing: -0.4 },
  planPriceOn: { color: colors.flexaGreen },
  planMeta: { fontSize: 10, color: "#94A3B8", fontWeight: "600", marginTop: 2 },
  planRadio: {
    position: "absolute", right: 12, top: 14,
    width: 20,
    height: 20,
    borderRadius: 10,
    borderWidth: 1.5,
    borderColor: "#CBD5E1",
    alignItems: "center",
    justifyContent: "center",
  },
  planRadioOn: { borderColor: colors.flexaGreen },
  planRadioDot: { width: 10, height: 10, borderRadius: 5, backgroundColor: colors.flexaGreen },
  payableBox: {
    marginTop: 12,
    borderRadius: 16,
    backgroundColor: "#F1F5F9",
    paddingHorizontal: 14,
    paddingVertical: 14,
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
  },
  payableCopy: { flex: 1 },
  payableShield: {
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: "#E7F6EE",
    alignItems: "center",
    justifyContent: "center",
  },
  payableLabel: { fontSize: 11, fontWeight: "700", color: "#64748B", textTransform: "uppercase", letterSpacing: 0.4 },
  payableValue: { marginTop: 2, fontSize: 22, fontWeight: "800", color: "#0F172A" },
  payableHint: { marginTop: 2, fontSize: 11, color: "#94A3B8", fontWeight: "500" },
  oneTime: { marginTop: 6, fontSize: 13, color: "#334155", fontWeight: "600" },
  errorBox: {
    marginTop: 12,
    borderRadius: 12,
    backgroundColor: "#FEF2F2",
    paddingHorizontal: 12,
    paddingVertical: 10,
    gap: 6,
  },
  errorText: { color: "#991B1B", fontSize: 12, fontWeight: "600" },
  retryText: { color: colors.flexaGreen, fontSize: 12, fontWeight: "800" },
  chipWrap: { flexDirection: "row", flexWrap: "wrap", gap: 6, marginTop: 6 },
  chip: {
    borderWidth: 1,
    borderColor: "#E2E8F0",
    borderRadius: 999,
    paddingHorizontal: 10,
    paddingVertical: 6,
    backgroundColor: "#fff",
  },
  chipOn: { borderColor: colors.flexaGreen, backgroundColor: "rgba(20,108,67,0.1)" },
  chipText: { fontSize: 11, fontWeight: "600", color: "#475569" },
  chipTextOn: { color: colors.flexaGreen },
  hint: { fontSize: 12, color: "#64748B", marginTop: 6 },
  primaryBtn: {
    marginTop: 16,
    backgroundColor: colors.flexaGreen,
    borderRadius: 14,
    minHeight: 54,
    alignItems: "center",
    justifyContent: "center",
  },
  primaryText: { color: "#fff", fontWeight: "800", fontSize: 16 },
  secondaryBtn: {
    marginTop: 10,
    borderWidth: 1.5,
    borderColor: colors.flexaGreen,
    borderRadius: 12,
    minHeight: 48,
    alignItems: "center",
    justifyContent: "center",
  },
  secondaryText: { color: colors.flexaGreen, fontWeight: "800", fontSize: 14 },
  disabled: { opacity: 0.6 },
  confirmBox: {
    marginTop: 16,
    borderWidth: 1,
    borderColor: colors.flexaGreen,
    borderRadius: 12,
    padding: 14,
    backgroundColor: "rgba(20,108,67,0.06)",
  },
  confirmTitle: { fontSize: 15, fontWeight: "800", color: "#0F172A" },
});
