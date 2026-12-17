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
import { AppHeader } from "@/components/shell/AppHeader";
import colors from "@/constants/colors";
import { useLanguage } from "@/context/LanguageContext";
import { useAuth } from "@/context/AuthContext";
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
  const { t } = useLanguage();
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
  const mounted = useRef(true);
  const publishIdempotencyKeyRef = useRef<string | null>(null);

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

  const sellStep = useMemo(() => {
    if (doneUrls.length < 1) return 1;
    if (!title.trim() || !categoryId) return 2;
    if (!price.trim()) return 3;
    return 4;
  }, [doneUrls.length, title, price, categoryId]);

  const pickImages = async () => {
    if (!token) return;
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

  const makeMainImage = (key: string) => {
    setImages((prev) => {
      const idx = prev.findIndex((i) => i.key === key);
      if (idx <= 0) return prev;
      const chosen = prev[idx];
      return [chosen, ...prev.slice(0, idx), ...prev.slice(idx + 1)];
    });
  };

  const onPublish = async () => {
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
      const title =
        mod === "rejected" ? "Not published" : mod === "pending" ? "In review" : "Published";
      const message =
        mod === "rejected"
          ? "This listing was rejected by moderation. You can edit it from My listings."
          : mod === "pending"
            ? "Your listing was submitted for moderation. It will appear on Home after approval."
            : "Your listing is live. It should appear on Home for buyers in your country.";
      Alert.alert(title, message, [
        {
          text: "View my listings",
          onPress: () => router.push("/my-listings"),
        },
        ...(mod === "approved" || !mod
          ? [
              {
                text: "View listing",
                onPress: () =>
                  listing?.id ? router.push(`/listing/${listing.id}` as any) : router.push("/my-listings"),
              },
            ]
          : []),
        { text: "OK" },
      ]);
      setTitle("");
      setDescription("");
      setPrice("");
      setImages([]);
    } catch (e) {
      Alert.alert("Publish failed", e instanceof Error ? e.message : "Could not publish");
    } finally {
      setPublishing(false);
    }
  };

  const headerLinks = (
    <View style={styles.headerActions}>
      <Pressable testID="auto-sell-1531ef2b" style={styles.linkBtn} onPress={() => router.push("/my-listings")}>
        <Text style={styles.linkText}>My listings</Text>
      </Pressable>
      <Pressable testID="auto-sell-6b2d451e" style={styles.linkBtn} onPress={() => router.push("/sales")}>
        <Text style={styles.linkText}>Sales</Text>
      </Pressable>
    </View>
  );

  return (
    <View style={styles.root}>
      <AppHeader title="Sell" showBack={false} rightExtra={headerLinks} />

      <ScrollView
        contentContainerStyle={{ padding: 16, paddingBottom: insets.bottom + 40 }}
        keyboardShouldPersistTaps="handled"
      >
        <SellStepper active={sellStep} />

        <View style={styles.sectionCard}>
          <SectionHead icon="image" title="Photos" subtitle="Required · max 5" />
        <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ marginBottom: 4 }}>
          {images.map((img, idx) => (
            <View key={img.key} style={styles.thumbWrap}>
              <Pressable
                style={{ width: "100%", height: "100%" }}
                onPress={() => makeMainImage(img.key)}
                accessibilityLabel={idx === 0 ? "Main photo" : "Set as main photo"}
              >
                <Image source={{ uri: img.uri }} style={styles.thumb} contentFit="cover" />
              </Pressable>
              {idx === 0 ? (
                <View style={styles.mainBadge}>
                  <Text style={styles.mainBadgeText}>Main</Text>
                </View>
              ) : null}
              {img.status === "uploading" ? (
                <View style={styles.progressOverlay}>
                  <Text style={styles.progressText}>{img.progress}%</Text>
                  <Pressable testID="auto-sell-87842d07" onPress={() => img.abort?.abort()}>
                    <Text style={styles.cancelText}>Cancel</Text>
                  </Pressable>
                </View>
              ) : null}
              {img.status === "error" ? (
                <View style={styles.progressOverlay}>
                  <Pressable testID="auto-sell-706e022a" onPress={() => retryImage(img)}>
                    <Text style={styles.retryText}>Retry</Text>
                  </Pressable>
                </View>
              ) : null}
              <Pressable testID="auto-sell-66477295" style={styles.remove} onPress={() => removeImage(img.key)}>
                <Feather name="x" size={14} color="#fff" />
              </Pressable>
            </View>
          ))}
          {images.length < 5 ? (
            <Pressable testID="auto-sell-438f9e27" style={styles.addThumb} onPress={() => void pickImages()}>
              <Feather name="camera" size={22} color="#F97316" />
              <Text style={styles.addThumbText}>Add</Text>
            </Pressable>
          ) : null}
        </ScrollView>
        </View>

        <View style={styles.sectionCard}>
          <SectionHead icon="edit-3" title="Details" subtitle="Title, description & category" />
        <Field label="Title" value={title} onChangeText={setTitle} placeholder="What are you selling?" />
        <View style={styles.aiRow}>
          <Pressable testID="auto-sell-59060341"
            style={styles.aiBtn}
            disabled={!token || images.length < 1}
            onPress={async () => {
              if (!token || !images[0]) {
                Alert.alert("Photo required", "Add a photo before scanning.");
                return;
              }
              try {
                const form = new FormData();
                form.append("image", {
                  uri: images[0].uri,
                  name: "product.jpg",
                  type: "image/jpeg",
                } as any);
                form.append("language", "en");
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
                  "AI suggestions",
                  preview || "No clear match — you can continue manually.",
                  [
                    { text: "Reject", style: "cancel" },
                    {
                      text: "Apply editable",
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
                Alert.alert("Scan skipped", e instanceof Error ? e.message : "Continue manually");
              }
            }}
          >
            <Feather name="camera" size={14} color="#0F766E" />
            <Text style={styles.aiBtnText}>Scan Image</Text>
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
                    language: "en",
                    imageUrl: images[0]?.uri || undefined,
                  }),
                });
                const data = await res.json().catch(() => ({}));
                if (!res.ok) {
                  throw new Error(data.error || "Description assist unavailable");
                }
                const text = String(data.description || data.suggestion?.description || "").trim();
                if (!text) {
                  Alert.alert("No suggestion", "Continue with a blank optional description.");
                  return;
                }
                Alert.alert("Suggested description", text.slice(0, 400), [
                  { text: "Reject", style: "cancel" },
                  {
                    text: "Use",
                    onPress: () => setDescription(text),
                  },
                  {
                    text: "Append",
                    onPress: () =>
                      setDescription((prev) =>
                        prev.trim() ? `${prev.trim()}\n\n${text}` : text,
                      ),
                  },
                ]);
              } catch (e) {
                Alert.alert(
                  "AI unavailable",
                  e instanceof Error
                    ? e.message
                    : "You can still publish with a blank description.",
                );
              }
            }}
          >
            <Feather name="edit-3" size={14} color="#0F766E" />
            <Text style={styles.aiBtnText}>Suggest description</Text>
          </Pressable>
        </View>
        <Field
          label="Description (optional)"
          value={description}
          onChangeText={setDescription}
          placeholder="Condition, details, delivery notes…"
          multiline
        />

        <Text style={styles.label}>Category</Text>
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
                <Pressable testID="auto-sell-ddca9945" key={child.id} onPress={() => setSubcategoryId(child.id)}
                  style={[styles.chip, child.id === subcategoryId && styles.chipOn]}>
                  <Text style={[styles.chipText, child.id === subcategoryId && styles.chipTextOn]}>
                    {["houses-for-rent", "houses-for-sale", "cars", "car-rentals", "motorcycles"].includes(child.slug ?? "") ? t(`market.${child.slug}`) : child.name}
                  </Text>
                </Pressable>
              ))}
            </View>
          </>
        )}
        </View>

        <View style={styles.sectionCard}>
          <SectionHead icon="dollar-sign" title="Pricing" subtitle="Currency, price & condition" />
        <Text style={styles.label}>Price</Text>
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

        <Text style={styles.label}>Condition</Text>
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
          <SectionHead icon="map-pin" title="Location" subtitle="Where buyers can pick up or meet" />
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
        </View>

        <Pressable testID="auto-sell-ceb760d0"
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

const SELL_STEPS = ["Photos", "Details", "Pricing", "Location"] as const;

function SellStepper({ active }: { active: number }) {
  return (
    <View style={styles.stepper}>
      {SELL_STEPS.map((label, idx) => {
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
            {idx < SELL_STEPS.length - 1 ? (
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
    backgroundColor: colors.flexaGreen,
    alignItems: "center",
    justifyContent: "center",
  },
  publishText: { color: "#fff", fontWeight: "800", fontSize: 16 },
  hint: { marginTop: 12, fontSize: 12, lineHeight: 17, color: "#64748B" },
});
