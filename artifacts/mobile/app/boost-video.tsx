/**
 * Boost Video — Existing Product / New Product / Video Only
 * + Renew Boost confirmation (idempotent POST /boost/:id/renew)
 */
import { Feather } from "@expo/vector-icons";
import { Audio, ResizeMode, Video } from "expo-av";
import * as ImagePicker from "expo-image-picker";
import { useFocusEffect, useLocalSearchParams, useRouter } from "expo-router";
import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  ActionSheetIOS,
  ActivityIndicator,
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
import { useAuth } from "@/context/AuthContext";
import { useMarketplace } from "@/context/MarketplaceContext";
import {
  fetchBoostMethods,
  fetchBoosterMeta,
  NATIVE_VIDEO_BOOST_PLANS,
  quoteNativeVideoBoost,
  saveBoosterCampaign,
} from "@/lib/boostApi";
import { getApiBase } from "@/lib/api";
import { resolveMediaUrl } from "@/lib/mediaUrl";
import { formatMoney } from "@/lib/orderUi";
import { apiRequest } from "@/lib/request";
import { fetchSellerListings } from "@/lib/sellerListingsApi";

type Mode = "existing" | "new" | "video_only";
const MAX_VIDEO_MS = 120_000;

type ListingOption = { id: number; title: string; thumbnail?: string | null; boostVideoUrl?: string | null };

export default function BoostVideoScreen() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { token, user, isLoading: authLoading } = useAuth();
  const { country } = useMarketplace();
  const params = useLocalSearchParams<{
    renewBoostId?: string;
    listingId?: string;
    videoUrl?: string;
    title?: string;
    plan?: string;
    budget?: string;
  }>();

  const renewBoostId = params.renewBoostId ? Number(params.renewBoostId) : null;
  const isRenew = !!renewBoostId;

  const [mode, setMode] = useState<Mode>(params.listingId ? "existing" : "video_only");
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
  const [departments, setDepartments] = useState<string[]>([]);
  const [communesByDept, setCommunesByDept] = useState<Record<string, string[]>>({});
  const [selectedDepts, setSelectedDepts] = useState<string[]>([]);
  const [selectedCommunes, setSelectedCommunes] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const [uploadPct, setUploadPct] = useState<number | null>(null);
  const [confirmOpen, setConfirmOpen] = useState(false);
  const renewLock = useRef(false);
  const idempotencyKey = useRef(
    `renew-${renewBoostId || "x"}-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`,
  );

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
      try {
        // Still hit /boost/methods for Haiti departments; ignore web plan catalog.
        const methods = await fetchBoostMethods({ token });
        if (cancelled) return;
        const meta = await fetchBoosterMeta({ token });
        if (cancelled) return;
        setDepartments(meta.haitiDepartments || methods.haitiDepartments || []);
        setCommunesByDept(meta.communesByDepartment || {});
      } catch {
        /* soft */
      }
      if (user?.id) {
        try {
          const rows = await fetchSellerListings(user.id, { token });
          if (!cancelled) {
            setListings(
              rows.map((r) => ({
                id: Number(r.id),
                title: r.title || `Listing #${r.id}`,
                thumbnail: r.images?.[0] ?? null,
                boostVideoUrl: (r as any).boostVideoUrl ?? null,
              })),
            );
          }
        } catch {
          /* ignore */
        }
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [token, user?.id]);

  const accountCountry = user?.country || country || "Haiti";

  const applyPickedVideo = (asset: ImagePicker.ImagePickerAsset) => {
    // expo-image-picker reports duration in ms; some Android builds return seconds.
    const raw = Number(asset.duration);
    if (Number.isFinite(raw) && raw > 0) {
      const durationMs = raw > 1000 ? raw : raw * 1000;
      if (durationMs > MAX_VIDEO_MS) {
        Alert.alert("Too long", "Videos must be 2 minutes or less.");
        return;
      }
    }
    setVideoUri(asset.uri);
    setRemoteVideoUrl(null);
    if (!adTitle) setAdTitle(params.title || "Boost Video");
  };

  const pickVideo = async () => {
    const perm = await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (!perm.granted) {
      Alert.alert("Permission needed", "Allow photo library access to pick a video.");
      return;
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
      Alert.alert("Permission needed", "Allow camera access to record a promotional video.");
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
          options: ["Cancel", "Record video", "Choose from library"],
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
    Alert.alert("Add Video", "Record with the camera or choose a clip from your library (max 2 min).", [
      { text: "Cancel", style: "cancel" },
      { text: "Record video", onPress: () => void recordVideo() },
      { text: "Choose from library", onPress: () => void pickVideo() },
    ]);
  };

  const clearVideo = () => {
    setVideoUri(null);
    setRemoteVideoUrl(null);
    setUploadPct(null);
  };

  const uploadLocalVideo = async (): Promise<string | null> => {
    if (!token || !videoUri) return remoteVideoUrl;
    if (remoteVideoUrl && !videoUri.startsWith("file:")) return remoteVideoUrl;
    if (!videoUri.startsWith("file:") && !videoUri.startsWith("content:")) {
      return resolveMediaUrl(videoUri) || videoUri;
    }

    setUploadPct(0);
    const info = await fetch(videoUri);
    const blob = await info.blob();
    const totalBytes = blob.size;
    if (totalBytes < 1 || totalBytes > 200 * 1024 * 1024) {
      throw new Error("Video size is invalid.");
    }
    const contentType = blob.type || "video/mp4";
    const chunkSize = 5 * 1024 * 1024;
    const totalChunks = Math.ceil(totalBytes / chunkSize);

    const init = await apiRequest<{ uploadId: string }>("/storage/uploads/chunk-init", {
      token,
      method: "POST",
      body: { totalChunks, totalBytes, contentType, purpose: "boost" },
    });
    const uploadId = init.uploadId;
    for (let index = 0; index < totalChunks; index += 1) {
      const start = index * chunkSize;
      const chunk = blob.slice(start, start + chunkSize);
      const buf = await chunk.arrayBuffer();
      const res = await fetch(`${getApiBase()}/storage/uploads/chunk/${uploadId}/${index}`, {
        method: "PUT",
        headers: {
          Authorization: `Bearer ${token}`,
          "Content-Type": contentType,
        },
        body: buf,
      });
      if (!res.ok) throw new Error(`Chunk ${index + 1} upload failed`);
      setUploadPct(Math.round(((index + 1) / totalChunks) * 90));
    }

    let finalized = await apiRequest<{ status?: string; url?: string }>(
      `/storage/uploads/chunk-finalize/${uploadId}`,
      { token, method: "POST", body: {} },
    );
    if (finalized.status === "complete" && finalized.url) {
      setUploadPct(100);
      setRemoteVideoUrl(finalized.url);
      return finalized.url;
    }
    for (let i = 0; i < 60; i += 1) {
      await new Promise((r) => setTimeout(r, 2000));
      const status = await apiRequest<{ status?: string; url?: string }>(
        `/storage/uploads/chunk-status/${uploadId}`,
        { token },
      );
      setUploadPct(90 + Math.min(9, i));
      if (status.status === "complete" && status.url) {
        setUploadPct(100);
        setRemoteVideoUrl(status.url);
        return status.url;
      }
      if (status.status === "failed") throw new Error("Video processing failed");
    }
    throw new Error("Video processing timed out");
  };

  const audiencePayload = useMemo(
    () => ({
      country: accountCountry,
      state: selectedDepts.length === 1 ? selectedDepts[0] : selectedDepts.join(",") || undefined,
      cities: selectedCommunes.length ? selectedCommunes : undefined,
      audienceType: "advantage_plus",
    }),
    [accountCountry, selectedDepts, selectedCommunes],
  );

  const onSaveDraft = async () => {
    if (!token) return;
    setBusy(true);
    try {
      const url = await uploadLocalVideo();
      const start = new Date();
      const end = new Date(start.getTime() + selectedPlan.days * 86400000);
      const body: Record<string, unknown> = {
        mode: "draft",
        adFormat: "video",
        adTitle: adTitle.trim() || "Boost Video draft",
        videoUrl: url,
        listingId: mode === "existing" ? listingId : null,
        audience: audiencePayload,
        pricingChannel: "native_video",
        planId: selectedPlan.id,
        plan: selectedPlan.id,
        budget: selectedPlan.amountUsd,
        startDate: start.toISOString().slice(0, 10),
        endDate: end.toISOString().slice(0, 10),
        ctaType: mode === "video_only" ? "message" : "buy_now",
      };
      const saved = await saveBoosterCampaign(body, { token });
      Alert.alert("Draft saved", `Campaign #${saved.boostId} · ${selectedPlan.label} · $${selectedPlan.amountUsd.toFixed(2)}`, [
        { text: "Open drafts", onPress: () => router.push("/my-drafts" as any) },
        { text: "OK" },
      ]);
    } catch (e) {
      Alert.alert("Save draft failed", e instanceof Error ? e.message : "Try again");
    } finally {
      setBusy(false);
      setUploadPct(null);
    }
  };

  const onContinue = async () => {
    if (!token) return;
    if (mode === "new") {
      router.push("/sell" as any);
      return;
    }
    setBusy(true);
    try {
      const quote = await quoteNativeVideoBoost(
        {
          planId: selectedPlan.id,
          budget: selectedPlan.amountUsd,
          durationDays: selectedPlan.days,
        },
        { token },
      );
      // Store digital goods: Apple/Google IAP required — wallet checkout is not used on native.
      Alert.alert(
        "Pay with App Store / Google Play",
        `Plan: ${selectedPlan.label}\nPayable: $${quote.amountUsd.toFixed(2)} USD\nSKU: ${quote.iapProductId}\n\n${quote.note || "Complete purchase with in-app billing for this SKU. Wallet payment is not available in the store apps."}`,
      );
    } catch (e) {
      Alert.alert(
        "Pricing validation failed",
        e instanceof Error ? e.message : "Could not validate native boost pricing",
      );
    } finally {
      setBusy(false);
    }
  };

  const onConfirmRenew = async () => {
    setConfirmOpen(false);
    Alert.alert(
      "Renew with store billing",
      `Renewals use the same fixed plans (1 day $5 / 7 days $15) via App Store or Google Play IAP (${selectedPlan.iapProductId}). Wallet renew is not available in the native apps.`,
    );
  };

  const toggleDept = (d: string) => {
    setSelectedDepts((prev) =>
      prev.includes(d) ? prev.filter((x) => x !== d) : [...prev, d],
    );
  };
  const toggleCommune = (c: string) => {
    setSelectedCommunes((prev) =>
      prev.includes(c) ? prev.filter((x) => x !== c) : [...prev, c],
    );
  };

  const communeOptions = useMemo(() => {
    const set = new Set<string>();
    for (const d of selectedDepts) {
      for (const c of communesByDept[d] || []) set.add(c);
    }
    return Array.from(set);
  }, [selectedDepts, communesByDept]);

  return (
    <View style={[styles.root, { paddingTop: insets.top }]}>
      <View style={styles.header}>
        <Pressable testID="auto-boost-video-8baf4a08"
          onPress={() => (router.canGoBack() ? router.back() : router.replace("/videos"))}
          style={styles.iconBtn}
        >
          <Feather name="arrow-left" size={20} color="#FFFFFF" />
        </Pressable>
        <Text style={styles.brand}>Flexa Market</Text>
        <Pressable testID="auto-boost-video-d9c5e5db" style={styles.iconBtn} onPress={() => router.push("/my-listings" as any)}>
          <Feather name="home" size={18} color="#FFFFFF" />
        </Pressable>
      </View>

      <ScrollView style={styles.body} contentContainerStyle={{ paddingBottom: 40 }}>
        <Text style={styles.title}>{isRenew ? "Renew Boost" : "Boost Video"}</Text>
        <Text style={styles.sub}>
          {isRenew
            ? "Renew with the original video already selected. Adjust audience and duration, then confirm."
            : "Turn your video into a sponsored video to reach more shoppers on Flexa Market."}
        </Text>

        <View style={styles.preview}>
          {videoUri || remoteVideoUrl ? (
            <>
              <Video
                style={styles.previewVideo}
                source={{ uri: (videoUri || remoteVideoUrl)! }}
                resizeMode={ResizeMode.CONTAIN}
                shouldPlay={false}
                isLooping
                useNativeControls
              />
              {!isRenew ? (
                <View style={styles.previewActions}>
                  <Pressable
                    testID="boost-replace-video"
                    style={styles.previewActionBtn}
                    onPress={openAddVideoPicker}
                    accessibilityLabel="Replace video"
                  >
                    <Feather name="refresh-cw" size={13} color="#FFFFFF" />
                    <Text style={styles.previewActionText}>Replace</Text>
                  </Pressable>
                  <Pressable
                    testID="boost-remove-video"
                    style={[styles.previewActionBtn, styles.previewActionDanger]}
                    onPress={clearVideo}
                    accessibilityLabel="Remove video"
                  >
                    <Feather name="trash-2" size={13} color="#FFFFFF" />
                    <Text style={styles.previewActionText}>Remove</Text>
                  </Pressable>
                </View>
              ) : null}
            </>
          ) : (
            <View style={styles.previewEmpty}>
              <Feather name="video" size={22} color="#94A3B8" />
              <Text style={styles.previewEmptyText}>Promotional video · max 2 min</Text>
              <Pressable
                style={styles.addVideoBtn}
                onPress={openAddVideoPicker}
                testID="boost-add-video"
                accessibilityLabel="Add Video"
              >
                <Feather name="plus" size={16} color="#FFFFFF" />
                <Text style={styles.addVideoBtnText}>Add Video</Text>
              </Pressable>
            </View>
          )}
        </View>
        {uploadPct != null ? (
          <Text style={styles.uploadPct}>Upload {uploadPct}%</Text>
        ) : null}

        {!isRenew ? (
          <>
            <Text style={styles.section}>Boost Mode</Text>
            <View style={styles.modeRow}>
              {(
                [
                  { id: "existing", label: "Existing Product", icon: "tag" },
                  { id: "new", label: "New Product", icon: "plus" },
                  { id: "video_only", label: "Video Only", icon: "video" },
                ] as const
              ).map((m) => {
                const active = mode === m.id;
                return (
                  <Pressable
                    key={m.id}
                    style={[styles.modeCard, active && styles.modeCardActive]}
                    onPress={() => setMode(m.id)}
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
          </>
        ) : null}

        {mode === "existing" && !isRenew ? (
          <View style={styles.block}>
            <Text style={styles.section}>Select product</Text>
            {listings.slice(0, 8).map((l) => (
              <Pressable testID="auto-boost-video-1064da81"
                key={l.id}
                style={[styles.listingRow, listingId === l.id && styles.listingRowActive]}
                onPress={() => {
                  setListingId(l.id);
                  if (l.boostVideoUrl) {
                    setRemoteVideoUrl(resolveMediaUrl(l.boostVideoUrl) || l.boostVideoUrl);
                    setVideoUri(resolveMediaUrl(l.boostVideoUrl) || l.boostVideoUrl);
                  }
                  if (!adTitle) setAdTitle(l.title);
                }}
              >
                <Text style={styles.listingTitle} numberOfLines={1}>
                  {l.title}
                </Text>
                {listingId === l.id ? <Feather name="check" size={16} color={colors.flexaGreen} /> : null}
              </Pressable>
            ))}
            {!listings.length ? (
              <Text style={styles.hint}>No listings yet — use New Product or Video Only.</Text>
            ) : null}
          </View>
        ) : null}

        <Text style={styles.section}>Title</Text>
        <TextInput
          style={styles.input}
          value={adTitle}
          onChangeText={setAdTitle}
          placeholder="Ad title"
          placeholderTextColor="#94A3B8"
        />

        <Text style={styles.section}>Audience</Text>
        <View style={styles.audienceCard}>
          <View style={styles.audienceRow}>
            <Feather name="map-pin" size={14} color={colors.flexaGreen} />
            <Text style={styles.audienceCountry}>{accountCountry}</Text>
          </View>
          {accountCountry === "Haiti" && departments.length > 0 ? (
            <>
              <Text style={styles.audienceLabel}>Departments (multi-select)</Text>
              <View style={styles.chipWrap}>
                {departments.map((d) => {
                  const on = selectedDepts.includes(d);
                  return (
                    <Pressable testID="auto-boost-video-35362cb0"
                      key={d}
                      style={[styles.chip, on && styles.chipOn]}
                      onPress={() => toggleDept(d)}
                    >
                      <Text style={[styles.chipText, on && styles.chipTextOn]}>{d}</Text>
                    </Pressable>
                  );
                })}
              </View>
              {communeOptions.length > 0 ? (
                <>
                  <Text style={styles.audienceLabel}>Communes (multi-select)</Text>
                  <View style={styles.chipWrap}>
                    {communeOptions.map((c) => {
                      const on = selectedCommunes.includes(c);
                      return (
                        <Pressable testID="auto-boost-video-02de9382"
                          key={c}
                          style={[styles.chip, on && styles.chipOn]}
                          onPress={() => toggleCommune(c)}
                        >
                          <Text style={[styles.chipText, on && styles.chipTextOn]}>{c}</Text>
                        </Pressable>
                      );
                    })}
                  </View>
                </>
              ) : null}
            </>
          ) : (
            <Text style={styles.hint}>Audience defaults to your account country.</Text>
          )}
        </View>

        <Text style={styles.section}>Plan</Text>
        <View style={styles.planRow}>
          {NATIVE_VIDEO_BOOST_PLANS.map((p) => {
            const on = plan === p.id;
            return (
              <Pressable
                testID={`boost-plan-${p.id}`}
                key={p.id}
                style={[styles.planCard, on && styles.planCardOn]}
                onPress={() => setPlan(p.id)}
                accessibilityRole="radio"
                accessibilityState={{ selected: on }}
              >
                <Text style={[styles.planDays, on && styles.planDaysOn]}>{p.label}</Text>
                <Text style={[styles.planPrice, on && styles.planPriceOn]}>
                  {formatMoney(p.amountUsd, "USD")}
                </Text>
                <Text style={styles.planMeta}>USD · App Store / Play</Text>
                <View style={[styles.planRadio, on && styles.planRadioOn]}>
                  {on ? <View style={styles.planRadioDot} /> : null}
                </View>
              </Pressable>
            );
          })}
        </View>
        <View style={styles.payableBox} testID="boost-payable-total">
          <Text style={styles.payableLabel}>Payable total</Text>
          <Text style={styles.payableValue}>{formatMoney(selectedPlan.amountUsd, "USD")}</Text>
          <Text style={styles.payableHint}>
            {selectedPlan.days} day{selectedPlan.days === 1 ? "" : "s"} · fixed price ·{" "}
            {selectedPlan.iapProductId}
          </Text>
        </View>

        {confirmOpen ? (
          <View style={styles.confirmBox} testID="renew-confirm">
            <Text style={styles.confirmTitle}>Confirm renewal</Text>
            <Text style={styles.hint}>
              Final cost: {formatMoney(selectedPlan.amountUsd, "USD")}
            </Text>
            <Text style={styles.hint}>Duration: {selectedPlan.days} day{selectedPlan.days === 1 ? "" : "s"}</Text>
            <Pressable
              style={[styles.primaryBtn, busy && styles.disabled]}
              disabled={busy}
              onPress={() => void onConfirmRenew()}
              testID="renew-confirm-submit"
            >
              {busy ? (
                <ActivityIndicator color="#fff" />
              ) : (
                <Text style={styles.primaryText}>Continue to store billing</Text>
              )}
            </Pressable>
            <Pressable testID="auto-boost-video-d9883d96" style={styles.secondaryBtn} onPress={() => setConfirmOpen(false)}>
              <Text style={styles.secondaryText}>Cancel</Text>
            </Pressable>
          </View>
        ) : (
          <>
            <Pressable
              style={[styles.primaryBtn, busy && styles.disabled]}
              disabled={busy}
              onPress={() => void onContinue()}
              testID="boost-continue"
            >
              {busy ? (
                <ActivityIndicator color="#fff" />
              ) : (
                <Text style={styles.primaryText}>{isRenew ? "Continue" : "Continue"}</Text>
              )}
            </Pressable>
            {!isRenew ? (
              <Pressable
                style={[styles.secondaryBtn, busy && styles.disabled]}
                disabled={busy}
                onPress={() => void onSaveDraft()}
                testID="boost-save-draft"
              >
                <Text style={styles.secondaryText}>Save Draft</Text>
              </Pressable>
            ) : null}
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
  brand: { color: "#fff", fontSize: 14, fontWeight: "700" },
  body: { flex: 1, backgroundColor: "#fff", paddingHorizontal: 16 },
  title: { fontSize: 18, fontWeight: "800", color: "#0F172A", marginTop: 12 },
  sub: { fontSize: 12, color: "#64748B", marginTop: 4, marginBottom: 10, lineHeight: 17 },
  preview: {
    width: "100%",
    minHeight: 132,
    aspectRatio: 2.35,
    borderRadius: 12,
    overflow: "hidden",
    backgroundColor: "#0F172A",
    position: "relative",
  },
  previewVideo: { width: "100%", height: "100%" },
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
  section: { marginTop: 14, marginBottom: 8, fontSize: 13, fontWeight: "800", color: "#0F172A" },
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
    paddingVertical: 10,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: "#E2E8F0",
  },
  listingRowActive: { backgroundColor: "rgba(20,108,67,0.06)" },
  listingTitle: { flex: 1, fontSize: 13, color: "#0F172A", fontWeight: "600" },
  input: {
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
  planRow: { flexDirection: "row", gap: 10 },
  planCard: {
    flex: 1,
    borderWidth: 1.5,
    borderColor: "#E2E8F0",
    borderRadius: 14,
    paddingVertical: 14,
    paddingHorizontal: 12,
    backgroundColor: "#FFFFFF",
    gap: 4,
    minHeight: 108,
  },
  planCardOn: {
    borderColor: colors.flexaGreen,
    backgroundColor: "rgba(20,108,67,0.06)",
  },
  planDays: { fontSize: 13, fontWeight: "700", color: "#0F172A" },
  planDaysOn: { color: colors.flexaGreen },
  planPrice: { fontSize: 22, fontWeight: "800", color: "#0F172A", letterSpacing: -0.3 },
  planPriceOn: { color: colors.flexaGreen },
  planMeta: { fontSize: 10, color: "#94A3B8", fontWeight: "600", marginTop: 2 },
  planRadio: {
    marginTop: "auto",
    alignSelf: "flex-end",
    width: 18,
    height: 18,
    borderRadius: 9,
    borderWidth: 1.5,
    borderColor: "#CBD5E1",
    alignItems: "center",
    justifyContent: "center",
  },
  planRadioOn: { borderColor: colors.flexaGreen },
  planRadioDot: { width: 8, height: 8, borderRadius: 4, backgroundColor: colors.flexaGreen },
  payableBox: {
    marginTop: 10,
    borderRadius: 12,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: "#E2E8F0",
    backgroundColor: "#F8FAFC",
    paddingHorizontal: 14,
    paddingVertical: 12,
  },
  payableLabel: { fontSize: 11, fontWeight: "700", color: "#64748B", textTransform: "uppercase", letterSpacing: 0.4 },
  payableValue: { marginTop: 2, fontSize: 20, fontWeight: "800", color: "#0F172A" },
  payableHint: { marginTop: 2, fontSize: 11, color: "#94A3B8", fontWeight: "500" },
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
    marginTop: 18,
    backgroundColor: colors.flexaGreen,
    borderRadius: 12,
    minHeight: 48,
    alignItems: "center",
    justifyContent: "center",
  },
  primaryText: { color: "#fff", fontWeight: "800", fontSize: 14 },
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
