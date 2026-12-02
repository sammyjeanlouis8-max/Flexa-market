/**
 * Native Sell — create listing with Wasabi image uploads (progress + cancel).
 * Requires ≥1 image. Uses POST /api/listings.
 */
import { Feather } from "@expo/vector-icons";
import AsyncStorage from "@react-native-async-storage/async-storage";
import * as ImagePicker from "expo-image-picker";
import { Image } from "expo-image";
import { useFocusEffect, useLocalSearchParams, useRouter } from "expo-router";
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
  createListing,
  fetchCategories,
  updateListing,
  validateListingDraft,
  type Category,
  type CreateListingInput,
} from "@/lib/sellerApi";
import { fetchListing, getApiBase, type Listing } from "@/lib/api";

const SELL_DRAFT_KEY = "flexa_market_sell_draft_v1";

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
  const params = useLocalSearchParams<{ edit?: string }>();
  const editId = Number(params.edit) || 0;
  const isEditing = editId > 0;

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
  const [stock, setStock] = useState("");
  const [images, setImages] = useState<LocalImage[]>([]);
  const [publishing, setPublishing] = useState(false);
  const [loadingEdit, setLoadingEdit] = useState(false);
  const [draftNotice, setDraftNotice] = useState<string | null>(null);
  const mounted = useRef(true);
  const editLoaded = useRef<number | null>(null);

  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);

  useEffect(() => {
    if (!isEditing || !token || !editId) return;
    if (editLoaded.current === editId) return;
    editLoaded.current = editId;
    setLoadingEdit(true);
    fetchListing(editId, { token })
      .then((listing) => {
        if (!mounted.current) return;
        setTitle(listing.title || "");
        setDescription(listing.description || "");
        setPrice(listing.price != null ? String(listing.price) : "");
        if (listing.currency === "USD" || listing.currency === "HTG" || listing.currency === "DOP") {
          setCurrency(listing.currency);
        }
        if (listing.condition) {
          setCondition(listing.condition as CreateListingInput["condition"]);
        }
        const raw = listing as Listing & {
          categoryId?: number | null;
          subcategoryId?: number | null;
          city?: string | null;
          stockQuantity?: number | null;
        };
        if (raw.categoryId) setCategoryId(Number(raw.categoryId));
        if (raw.subcategoryId) setSubcategoryId(Number(raw.subcategoryId));
        setLocation(listing.location || "");
        setCity(raw.city || "");
        if (raw.stockQuantity != null) {
          setStock(String(raw.stockQuantity));
        }
        const urls = (listing.images || []).map(String).filter(Boolean);
        setImages(
          urls.map((url, i) => ({
            key: `edit-${editId}-${i}`,
            uri: url,
            remoteUrl: url,
            progress: 100,
            status: "done" as const,
          })),
        );
        setDraftNotice(`Editing listing #${editId}`);
      })
      .catch((e) => {
        if (!mounted.current) return;
        Alert.alert("Could not load listing", e instanceof Error ? e.message : "Error");
      })
      .finally(() => {
        if (mounted.current) setLoadingEdit(false);
      });
  }, [isEditing, editId, token]);

  useEffect(() => {
    if (isEditing) return;
    if (!token || !user?.id) return;
    const key = `${SELL_DRAFT_KEY}_${user.id}`;
    AsyncStorage.getItem(key)
      .then((raw) => {
        if (!raw || !mounted.current) return;
        const d = JSON.parse(raw) as Record<string, unknown>;
        if (typeof d.title === "string") setTitle(d.title);
        if (typeof d.description === "string") setDescription(d.description);
        if (typeof d.price === "string") setPrice(d.price);
        if (d.currency === "USD" || d.currency === "HTG" || d.currency === "DOP") {
          setCurrency(d.currency);
        }
        if (typeof d.condition === "string") {
          setCondition(d.condition as CreateListingInput["condition"]);
        }
        if (typeof d.categoryId === "number") setCategoryId(d.categoryId);
        if (typeof d.subcategoryId === "number") setSubcategoryId(d.subcategoryId);
        if (typeof d.location === "string") setLocation(d.location);
        if (typeof d.city === "string") setCity(d.city);
        if (typeof d.stock === "string") setStock(d.stock);
        if (Array.isArray(d.imageUrls)) {
          const urls = d.imageUrls.map(String).filter(Boolean);
          if (urls.length) {
            setImages(
              urls.map((url, i) => ({
                key: `draft-${i}`,
                uri: url,
                remoteUrl: url,
                progress: 100,
                status: "done" as const,
              })),
            );
          }
        }
        setDraftNotice("Unfinished draft restored.");
      })
      .catch(() => undefined);
  }, [token, user?.id]);

  useEffect(() => {
    if (isEditing) return;
    if (!token || !user?.id) return;
    const key = `${SELL_DRAFT_KEY}_${user.id}`;
    const timer = setTimeout(() => {
      const payload = {
        title,
        description,
        price,
        currency,
        condition,
        categoryId,
        subcategoryId,
        location,
        city,
        stock,
        imageUrls: images
          .filter((i) => i.status === "done" && i.remoteUrl)
          .map((i) => i.remoteUrl!),
      };
      AsyncStorage.setItem(key, JSON.stringify(payload)).catch(() => undefined);
    }, 450);
    return () => clearTimeout(timer);
  }, [
    isEditing,
    token,
    user?.id,
    title,
    description,
    price,
    currency,
    condition,
    categoryId,
    subcategoryId,
    location,
    city,
    stock,
    images,
  ]);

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

  const enqueueAssets = (
    assets: ImagePicker.ImagePickerAsset[],
  ) => {
    const next: LocalImage[] = assets.slice(0, 5 - images.length).map((a, idx) => ({
      key: `${Date.now()}-${idx}`,
      uri: a.uri,
      progress: 0,
      status: "pending" as const,
    }));
    setImages((prev) => [...prev, ...next].slice(0, 5));
    for (const item of next) {
      const asset = assets.find((a) => a.uri === item.uri);
      void uploadOne(item.key, item.uri, asset?.mimeType || "image/jpeg", asset?.fileName || "product.jpg");
    }
  };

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
    enqueueAssets(result.assets);
  };

  const captureImage = async () => {
    if (!token) return;
    const perm = await ImagePicker.requestCameraPermissionsAsync();
    if (!perm.granted) {
      Alert.alert("Permission needed", "Allow camera access to photograph your product.");
      return;
    }
    const result = await ImagePicker.launchCameraAsync({
      mediaTypes: ["images"],
      quality: 0.7,
    });
    if (result.canceled || !result.assets?.length) return;
    enqueueAssets(result.assets);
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
      stockQuantity: stock.trim() === "" ? undefined : Number(stock),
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
      if (isEditing) {
        await updateListing(editId, draft, { token });
        Alert.alert("Saved", "Your listing was updated.", [
          {
            text: "View my listings",
            onPress: () => router.push("/my-listings"),
          },
          { text: "OK" },
        ]);
      } else {
        await createListing(draft, { token });
        if (user?.id) {
          await AsyncStorage.removeItem(`${SELL_DRAFT_KEY}_${user.id}`).catch(() => undefined);
        }
        setDraftNotice(null);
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
        setStock("");
        setImages([]);
      }
    } catch (e) {
      Alert.alert(
        isEditing ? "Update failed" : "Publish failed",
        e instanceof Error ? e.message : "Could not save listing",
      );
    } finally {
      setPublishing(false);
    }
  };

  return (
    <View style={[styles.root, { paddingTop: insets.top + 8 }]}>
      <View style={styles.header}>
        <Text style={styles.title}>{isEditing ? "Edit listing" : "Sell"}</Text>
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
        {loadingEdit ? <ActivityIndicator color="#F97316" style={{ marginVertical: 12 }} /> : null}
        {draftNotice ? <Text style={styles.draftNotice}>{draftNotice}</Text> : null}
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
            <>
              <Pressable style={styles.addThumb} onPress={() => void captureImage()} testID="sell-capture-photo">
                <Feather name="camera" size={22} color="#F97316" />
                <Text style={styles.addThumbText}>Camera</Text>
              </Pressable>
              <Pressable style={styles.addThumb} onPress={() => void pickImages()} testID="sell-pick-photo">
                <Feather name="image" size={22} color="#F97316" />
                <Text style={styles.addThumbText}>Gallery</Text>
              </Pressable>
            </>
          ) : null}
        </ScrollView>

        <Field label="Title" value={title} onChangeText={setTitle} placeholder="What are you selling?" />
        <View style={styles.aiRow}>
          <Pressable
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
          <Pressable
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
          disabled={publishing || loadingEdit}
          testID={isEditing ? "sell-save-edit" : "sell-publish"}
        >
          {publishing ? (
            <ActivityIndicator color="#fff" />
          ) : (
            <Text style={styles.publishText}>{isEditing ? "Save changes" : "Publish listing"}</Text>
          )}
        </Pressable>
        <Text style={styles.hint}>
          {isEditing
            ? "Updates keep your existing listing ID. Images must remain Wasabi HTTPS URLs."
            : "Listings go through moderation. At least one uploaded image is required. Prohibited items are rejected by the server."}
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
  draftNotice: {
    backgroundColor: "#FFEDD5",
    color: "#9A3412",
    padding: 10,
    borderRadius: 10,
    fontSize: 12,
    fontWeight: "700",
    marginBottom: 10,
  },
  section: { fontSize: 14, fontWeight: "800", color: "#0F172A", marginBottom: 8 },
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
});
