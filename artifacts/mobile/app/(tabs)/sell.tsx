/**
 * Native Sell — create listing with Wasabi image uploads (progress + cancel).
 * Requires ≥1 image. Uses POST /api/listings.
 */
import { Feather } from "@expo/vector-icons";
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
import { useLanguage } from "@/context/LanguageContext";
import { useAuth } from "@/context/AuthContext";
import { uploadLocalFile } from "@/lib/mediaUpload";
import { cleanListingImageUrls } from "@/lib/listingImages";
import {
  captureFromCamera,
  pickFromGallery,
  type NativePickedPhoto,
} from "@/lib/nativePhotoPicker";
import {
  createListing,
  fetchCategories,
  validateListingDraft,
  type Category,
  type CreateListingInput,
} from "@/lib/sellerApi";
import {
  postVisualSearch,
  type ProductSuggestResult,
} from "@/lib/visualSearchApi";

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
  remoteUrl?: string;
  progress: number;
  status: "pending" | "uploading" | "done" | "error";
  error?: string;
  abort?: AbortController;
};

export default function SellTab() {
  const { t, lang } = useLanguage();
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
  const [images, setImages] = useState<LocalImage[]>([]);
  const [publishing, setPublishing] = useState(false);
  const [aiBusy, setAiBusy] = useState(false);
  const [aiSuggest, setAiSuggest] = useState<ProductSuggestResult | null>(null);
  const [aiError, setAiError] = useState<string | null>(null);
  const [aiDismissed, setAiDismissed] = useState(false);
  const mounted = useRef(true);

  const matchCategoryId = useCallback(
    (slugOrName: string | undefined): number | null => {
      const key = String(slugOrName || "")
        .trim()
        .toLowerCase()
        .replace(/[\s_]+/g, "-");
      if (!key) return null;
      const hit = categories.find((c) => {
        const slug = String(c.slug || "").toLowerCase();
        const name = String(c.name || "").toLowerCase();
        return slug === key || name.includes(key.replace(/-/g, " ")) || slug.includes(key);
      });
      return hit?.id ?? null;
    },
    [categories],
  );

  const runProductSuggest = useCallback(
    async (photo: NativePickedPhoto) => {
      if (!token) return;
      setAiBusy(true);
      setAiError(null);
      setAiDismissed(false);
      try {
        const data = (await postVisualSearch(
          { photo, language: lang, mode: "product_suggest" },
          { token },
        )) as ProductSuggestResult;
        if (!mounted.current) return;
        setAiSuggest(data);
      } catch (e) {
        if (!mounted.current) return;
        setAiSuggest(null);
        setAiError(e instanceof Error ? e.message : t("aiSuggest_error"));
      } finally {
        if (mounted.current) setAiBusy(false);
      }
    },
    [lang, t, token],
  );

  const openAiSuggestPicker = useCallback(async () => {
    if (!token) {
      router.replace("/auth/login");
      return;
    }
    Alert.alert(t("aiSuggest_title"), t("aiSuggest_hint"), [
      {
        text: t("nativePhoto_gallery"),
        onPress: () => {
          void pickFromGallery({
            copy: {
              title: t("aiSuggest_title"),
              gallery: t("nativePhoto_gallery"),
              camera: t("nativePhoto_camera"),
              cancel: t("nativePhoto_cancel"),
              permPhotos: t("nativePhoto_permPhotos"),
              permCamera: t("nativePhoto_permCamera"),
            },
          }).then((photos) => {
            if (photos[0]) void runProductSuggest(photos[0]);
          });
        },
      },
      {
        text: t("nativePhoto_camera"),
        onPress: () => {
          void captureFromCamera({
            copy: {
              title: t("aiSuggest_title"),
              gallery: t("nativePhoto_gallery"),
              camera: t("nativePhoto_camera"),
              cancel: t("nativePhoto_cancel"),
              permPhotos: t("nativePhoto_permPhotos"),
              permCamera: t("nativePhoto_permCamera"),
            },
          }).then((photos) => {
            if (photos[0]) void runProductSuggest(photos[0]);
          });
        },
      },
      { text: t("nativePhoto_cancel"), style: "cancel" },
    ]);
  }, [router, runProductSuggest, t, token]);

  const applyAiSuggest = useCallback(() => {
    if (!aiSuggest) return;
    const nextTitle = (aiSuggest.title || aiSuggest.keywords || "").trim();
    if (nextTitle) setTitle(nextTitle);
    if (aiSuggest.description?.trim()) setDescription(aiSuggest.description.trim());
    const matched = matchCategoryId(aiSuggest.category);
    if (matched != null) {
      setCategoryId(matched);
      setSubcategoryId(null);
    }
    setAiSuggest(null);
    setAiDismissed(true);
  }, [aiSuggest, matchCategoryId]);

  const skipAiSuggest = useCallback(() => {
    setAiSuggest(null);
    setAiError(null);
    setAiDismissed(true);
  }, []);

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
    }, [authLoading, token, router]),
  );

  const doneUrls = useMemo(
    () =>
      cleanListingImageUrls(
        images.filter((i) => i.status === "done" && i.remoteUrl).map((i) => i.remoteUrl!),
      ),
    [images],
  );

  const pickImages = async () => {
    if (!token) return;
    const perm = await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (!perm.granted) {
      Alert.alert("Permission needed", "Allow photo access to upload product images.");
      return;
    }
    const result = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ["images"],
      allowsMultipleSelection: true,
      selectionLimit: Math.max(1, 5 - images.length),
      quality: 0.7,
    });
    if (result.canceled || !result.assets?.length) return;

    const next: LocalImage[] = result.assets.slice(0, 5 - images.length).map((a, idx) => ({
      key: `${Date.now()}-${idx}`,
      uri: a.uri,
      progress: 0,
      status: "pending" as const,
    }));
    setImages((prev) => [...prev, ...next].slice(0, 5));

    for (const item of next) {
      const asset = result.assets.find((a) => a.uri === item.uri);
      void uploadOne(item.key, item.uri, asset?.mimeType || "image/jpeg", asset?.fileName || "product.jpg");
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
    void uploadOne(item.key, item.uri, "image/jpeg", "product.jpg");
  };

  const onPublish = async () => {
    if (!token || !user) return;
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
      stockQuantity: stock.trim() ? Number(stock) : 1,
      images: doneUrls,
    };
    const err = validateListingDraft(draft);
    if (err) {
      Alert.alert("Check listing", err);
      return;
    }
    if (images.some((i) => i.status === "uploading")) {
      Alert.alert("Uploading", "Wait for image uploads to finish.");
      return;
    }
    setPublishing(true);
    try {
      const listing = await createListing(draft, { token });
      Alert.alert("Published", "Your listing was submitted for moderation.", [
        {
          text: "View my listings",
          onPress: () => router.push("/my-listings"),
        },
        { text: "OK" },
      ]);
      setTitle("");
      setDescription("");
      setPrice("");
      setImages([]);
      if (listing?.id) {
        /* keep form clear */
      }
    } catch (e) {
      Alert.alert("Publish failed", e instanceof Error ? e.message : "Could not publish");
    } finally {
      setPublishing(false);
    }
  };

  return (
    <View style={[styles.root, { paddingTop: insets.top + 8 }]}>
      <View style={styles.header}>
        <Text style={styles.title}>Sell</Text>
        <View style={styles.headerActions}>
          <Pressable style={styles.linkBtn} onPress={() => router.push("/my-listings")}>
            <Text style={styles.linkText}>My listings</Text>
          </Pressable>
          <Pressable style={styles.linkBtn} onPress={() => router.push("/sales")}>
            <Text style={styles.linkText}>Sales</Text>
          </Pressable>
        </View>
      </View>

      <ScrollView
        contentContainerStyle={{ paddingBottom: insets.bottom + 40 }}
        keyboardShouldPersistTaps="handled"
      >
        <Text style={styles.section}>Photos (required · max 5)</Text>
        <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ marginBottom: 12 }}>
          {images.map((img) => (
            <View key={img.key} style={styles.thumbWrap}>
              <Image source={{ uri: img.uri }} style={styles.thumb} contentFit="cover" />
              {img.status === "uploading" ? (
                <View style={styles.progressOverlay}>
                  <Text style={styles.progressText}>{img.progress}%</Text>
                  <Pressable onPress={() => img.abort?.abort()}>
                    <Text style={styles.cancelText}>Cancel</Text>
                  </Pressable>
                </View>
              ) : null}
              {img.status === "error" ? (
                <View style={styles.progressOverlay}>
                  <Pressable onPress={() => retryImage(img)}>
                    <Text style={styles.retryText}>Retry</Text>
                  </Pressable>
                </View>
              ) : null}
              <Pressable style={styles.remove} onPress={() => removeImage(img.key)}>
                <Feather name="x" size={14} color="#fff" />
              </Pressable>
            </View>
          ))}
          {images.length < 5 ? (
            <Pressable style={styles.addThumb} onPress={() => void pickImages()}>
              <Feather name="camera" size={22} color="#F97316" />
              <Text style={styles.addThumbText}>Add</Text>
            </Pressable>
          ) : null}
        </ScrollView>

        <View style={styles.aiCard}>
          <Text style={styles.aiTitle}>{t("aiSuggest_title")}</Text>
          <Text style={styles.aiHint}>{t("aiSuggest_hint")}</Text>
          <Pressable
            style={[styles.aiBtn, aiBusy && { opacity: 0.7 }]}
            onPress={() => void openAiSuggestPicker()}
            disabled={aiBusy}
            testID="btn-ai-product-suggest"
          >
            {aiBusy ? (
              <ActivityIndicator color="#fff" />
            ) : (
              <>
                <Feather name="zap" size={16} color="#fff" />
                <Text style={styles.aiBtnText}>{t("aiSuggest_cta")}</Text>
              </>
            )}
          </Pressable>
          {aiError ? <Text style={styles.aiError}>{aiError}</Text> : null}
          {aiSuggest ? (
            <View style={styles.aiResult} testID="ai-suggest-panel">
              {aiSuggest.confidence === "low" ? (
                <Text style={styles.aiWarn}>{t("aiSuggest_lowConfidence")}</Text>
              ) : (
                <Text style={styles.aiResultTitle}>
                  {(aiSuggest.title || aiSuggest.keywords || "").trim() || t("aiSuggest_ready")}
                </Text>
              )}
              {aiSuggest.description ? (
                <Text style={styles.aiHint} numberOfLines={4}>
                  {aiSuggest.description}
                </Text>
              ) : null}
              {aiSuggest.category ? (
                <Text style={styles.aiMeta}>
                  {t("aiSuggest_category")}: {aiSuggest.category}
                </Text>
              ) : null}
              <View style={styles.aiActions}>
                <Pressable style={styles.aiApply} onPress={applyAiSuggest}>
                  <Text style={styles.aiApplyText}>{t("aiSuggest_apply")}</Text>
                </Pressable>
                <Pressable style={styles.aiSkip} onPress={skipAiSuggest}>
                  <Text style={styles.aiSkipText}>{t("aiSuggest_skip")}</Text>
                </Pressable>
              </View>
              <Pressable onPress={skipAiSuggest}>
                <Text style={styles.aiManual}>{t("aiSuggest_continueManual")}</Text>
              </Pressable>
            </View>
          ) : null}
          {aiDismissed && !aiSuggest ? (
            <Text style={styles.aiHint}>{t("aiSuggest_manualOk")}</Text>
          ) : null}
        </View>

        <Field label="Title" value={title} onChangeText={setTitle} placeholder="What are you selling?" />
        <Field
          label="Description"
          value={description}
          onChangeText={setDescription}
          placeholder="Condition, details, delivery notes…"
          multiline
        />
        <Text style={styles.label}>Price</Text>
        <View style={styles.priceRow}>
          {(["USD", "HTG", "DOP"] as const).map((c) => (
            <Pressable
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

        <Text style={styles.label}>Condition</Text>
        <View style={styles.wrapChips}>
          {CONDITIONS.map((c) => (
            <Pressable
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

        <Text style={styles.label}>Category</Text>
        <View style={styles.wrapChips}>
          {categories.map((c) => (
            <Pressable
              key={c.id}
              style={[styles.chip, categoryId === c.id && styles.chipOn]}
              onPress={() => {
                if (categoryId !== c.id) setSubcategoryId(null);
                setCategoryId(c.id);
              }}
            >
              <Text style={[styles.chipText, categoryId === c.id && styles.chipTextOn]}>
                {c.name}
              </Text>
            </Pressable>
          ))}
        </View>

        {children.length > 0 && (
          <>
            <Text style={styles.label}>{t("market.subcategory")}</Text>
            <View style={styles.wrapChips}>
              {children.map((child) => (
                <Pressable key={child.id} onPress={() => setSubcategoryId(child.id)}
                  style={[styles.chip, child.id === subcategoryId && styles.chipOn]}>
                  <Text style={[styles.chipText, child.id === subcategoryId && styles.chipTextOn]}>
                    {["houses-for-rent", "houses-for-sale", "cars", "car-rentals", "motorcycles"].includes(child.slug ?? "") ? t(`market.${child.slug}`) : child.name}
                  </Text>
                </Pressable>
              ))}
            </View>
          </>
        )}

        <Field label="City" value={city} onChangeText={setCity} placeholder="City" />
        <Field
          label="Location"
          value={location}
          onChangeText={setLocation}
          placeholder="Neighborhood / area"
        />
        <Field
          label="Stock quantity"
          value={stock}
          onChangeText={setStock}
          keyboardType="number-pad"
          placeholder="1"
        />

        <Pressable
          style={[styles.publish, publishing && { opacity: 0.7 }]}
          onPress={() => void onPublish()}
          disabled={publishing}
        >
          {publishing ? (
            <ActivityIndicator color="#fff" />
          ) : (
            <Text style={styles.publishText}>Publish listing</Text>
          )}
        </Pressable>
        <Text style={styles.hint}>
          Listings go through moderation. At least one uploaded image is required. Prohibited
          items are rejected by the server.
        </Text>
      </ScrollView>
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
  root: { flex: 1, backgroundColor: "#F8FAFC", paddingHorizontal: 16 },
  header: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    marginBottom: 10,
  },
  title: { fontSize: 22, fontWeight: "800", color: "#0F172A" },
  headerActions: { flexDirection: "row", gap: 8 },
  linkBtn: {
    paddingHorizontal: 10,
    paddingVertical: 8,
    borderRadius: 999,
    backgroundColor: "#FFFFFF",
    borderWidth: 1,
    borderColor: "#E2E8F0",
  },
  linkText: { fontWeight: "700", color: "#0F172A", fontSize: 12 },
  section: { fontSize: 14, fontWeight: "800", color: "#0F172A", marginBottom: 8 },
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
  chipOn: { borderColor: "#F97316", backgroundColor: "#FFF7ED" },
  chipText: { fontWeight: "700", color: "#64748B", fontSize: 12 },
  chipTextOn: { color: "#C2410C" },
  thumbWrap: { width: 96, height: 96, marginRight: 10, borderRadius: 12, overflow: "hidden" },
  thumb: { width: "100%", height: "100%" },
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
  remove: {
    position: "absolute",
    top: 4,
    right: 4,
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
    backgroundColor: "#F97316",
    alignItems: "center",
    justifyContent: "center",
  },
  publishText: { color: "#fff", fontWeight: "800", fontSize: 16 },
  hint: { marginTop: 12, fontSize: 12, lineHeight: 17, color: "#64748B" },
  aiCard: {
    marginBottom: 14,
    padding: 14,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: "#FED7AA",
    backgroundColor: "#FFF7ED",
    gap: 8,
  },
  aiTitle: { fontSize: 14, fontWeight: "800", color: "#9A3412" },
  aiHint: { fontSize: 12, color: "#9A3412", lineHeight: 17 },
  aiBtn: {
    marginTop: 4,
    height: 44,
    borderRadius: 999,
    backgroundColor: "#EA580C",
    alignItems: "center",
    justifyContent: "center",
    flexDirection: "row",
    gap: 8,
  },
  aiBtnText: { color: "#fff", fontWeight: "800", fontSize: 14 },
  aiError: { color: "#B91C1C", fontSize: 12, fontWeight: "600" },
  aiResult: {
    marginTop: 4,
    padding: 12,
    borderRadius: 12,
    backgroundColor: "#FFFFFF",
    borderWidth: 1,
    borderColor: "#FED7AA",
    gap: 6,
  },
  aiResultTitle: { fontSize: 14, fontWeight: "800", color: "#0F172A" },
  aiWarn: { fontSize: 13, fontWeight: "600", color: "#B45309" },
  aiMeta: { fontSize: 12, color: "#64748B", fontWeight: "600" },
  aiActions: { flexDirection: "row", gap: 8, marginTop: 6 },
  aiApply: {
    flex: 1,
    backgroundColor: "#16A34A",
    borderRadius: 10,
    paddingVertical: 10,
    alignItems: "center",
  },
  aiApplyText: { color: "#fff", fontWeight: "800", fontSize: 13 },
  aiSkip: {
    flex: 1,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: "#E2E8F0",
    paddingVertical: 10,
    alignItems: "center",
    backgroundColor: "#F8FAFC",
  },
  aiSkipText: { color: "#475569", fontWeight: "700", fontSize: 13 },
  aiManual: {
    marginTop: 4,
    textAlign: "center",
    color: "#9A3412",
    fontWeight: "700",
    fontSize: 12,
  },
});
