import { useLanguage } from "@/context/LanguageContext";
/**
 * Create / Edit Listing form — visual spec: purple header chrome + orange accents.
 * Media → Wasabi via uploadListingImage; categories from API; drafts via parent.
 */
import { Feather } from "@expo/vector-icons";
import { CameraView, useCameraPermissions } from "expo-camera";
import { Image } from "expo-image";
import { LinearGradient } from "expo-linear-gradient";
import React, { useEffect, useMemo, useRef, useState } from "react";
import {
  ActivityIndicator,
  Alert,
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import colors from "@/constants/colors";
import { fetchCategories } from "@/lib/api";
import { citiesForCountry } from "@/lib/countries";
import {
  type CategoryNode,
  type CreateListingInput,
} from "@/lib/sellerListingsApi";
import { smartScanBarcode } from "@/lib/smartScanApi";
import { uploadListingImage } from "@/lib/uploadMedia";
import { resolveMediaUrl } from "@/lib/mediaUrl";
import { CurrencyPriceField } from "@/components/CurrencySelector";
import { useScreenText } from "@/hooks/useScreenText";

const ORANGE = "#FF7A00";
const ORANGE_DEEP = "#F97316";
const PURPLE = "#2E1065";
const DESC_MAX = 1000;
const PHOTO_MAX = 5;

const CONDITIONS: { id: CreateListingInput["condition"]; label: string }[] = [
  { id: "new", label: "New" },
  { id: "like_new", label: "Like New" },
  { id: "good", label: "Good" },
  { id: "fair", label: "Fair" },
  { id: "poor", label: "Poor" },
];

const QUICK_CATEGORY_HINTS: Array<{
  key: string;
  label: string;
  icon: React.ComponentProps<typeof Feather>["name"];
  match: RegExp;
}> = [
  { key: "electronics", label: "Electronics", icon: "headphones", match: /electronic|phone|comput|tech|gadget/i },
  { key: "fashion", label: "Fashion", icon: "shopping-bag", match: /fashion|cloth|apparel|shoe|wear/i },
  { key: "home", label: "Home", icon: "home", match: /home|furniture|garden|decor|kitchen/i },
  { key: "autoparts", label: "Auto Parts", icon: "truck", match: /auto|vehicle|car|part/i },
  { key: "beauty", label: "Beauty", icon: "heart", match: /beauty|cosmetic|hair|skin/i },
  { key: "services", label: "Services", icon: "tool", match: /service|digital|freelance/i },
];

function isLocalDeliveryCountry(country: string): boolean {
  return country === "Haiti";
}

export type DeliveryMethodOption = NonNullable<CreateListingInput["deliveryMethod"]>;

const DELIVERY_METHODS: { id: DeliveryMethodOption; label: string }[] = [
  { id: "motorcycle", label: "Motorcycle" },
  { id: "car", label: "Car" },
  { id: "bus", label: "Bus" },
  { id: "self_delivery", label: "Self delivery" },
];

export type ListingEditorValues = {
  title: string;
  description: string;
  price: string;
  currency: NonNullable<CreateListingInput["currency"]>;
  categoryId: number | null;
  condition: CreateListingInput["condition"];
  city: string;
  state?: string;
  country: string;
  images: string[];
  videoUrl?: string | null;
  stockQuantity?: number;
  deliveryMethod?: DeliveryMethodOption | null;
};

type Props = {
  token: string;
  initial: ListingEditorValues;
  submitLabel: string;
  busy?: boolean;
  onSubmit: (payload: CreateListingInput & { listingVideoUrl?: string | null }) => Promise<void>;
  onValuesChange?: (values: ListingEditorValues) => void;
  onSaveDraft?: () => void;
  hideChrome?: boolean;
};

export function ListingEditor({
  token,
  initial,
  submitLabel,
  busy,
  onSubmit,
  onValuesChange,
  onSaveDraft,
  hideChrome,
}: Props) {
  const tr = useScreenText();
  const insets = useSafeAreaInsets();
  const { t } = useLanguage();
  const showDelivery = isLocalDeliveryCountry(initial.country);
  const defaultDelivery: DeliveryMethodOption | null = showDelivery
    ? initial.deliveryMethod || "motorcycle"
    : initial.deliveryMethod === "self_delivery" ? "self_delivery" : null;

  const [title, setTitle] = useState(initial.title);
  const [description, setDescription] = useState(initial.description);
  const [price, setPrice] = useState(initial.price);
  const [currency, setCurrency] = useState(initial.currency);
  const [categoryId, setCategoryId] = useState<number | null>(initial.categoryId);
  const [condition, setCondition] = useState(initial.condition);
  const [city, setCity] = useState(initial.city);
  const [stateName, setStateName] = useState(initial.state || "");
  const [country] = useState(initial.country);
  const [images, setImages] = useState<string[]>(initial.images);
  const [videoUrl, setVideoUrl] = useState<string | null>(initial.videoUrl || null);
  const [stockQuantity, setStockQuantity] = useState(
    Math.max(1, Math.floor(initial.stockQuantity || 1)),
  );
  const [deliveryMethod, setDeliveryMethod] = useState<DeliveryMethodOption | null>(
    defaultDelivery,
  );
  const [categories, setCategories] = useState<CategoryNode[]>([]);
  const [loadingCats, setLoadingCats] = useState(true);
  const [catOpen, setCatOpen] = useState(false);
  const [cityOpen, setCityOpen] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [scanOpen, setScanOpen] = useState(false);
  const [scanBusy, setScanBusy] = useState(false);
  const [scannedOnce, setScannedOnce] = useState(false);
  const [permission, requestPermission] = useCameraPermissions();
  const submittingRef = useRef(false);

  const onValuesChangeRef = useRef(onValuesChange);
  onValuesChangeRef.current = onValuesChange;

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const rows = await fetchCategories({ token });
        if (!cancelled) setCategories(Array.isArray(rows) ? rows : []);
      } catch {
        if (!cancelled) setCategories([]);
      } finally {
        if (!cancelled) setLoadingCats(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [token]);

  useEffect(() => {
    setTitle(initial.title);
    setDescription(initial.description);
    setPrice(initial.price);
    setCurrency(initial.currency);
    setCategoryId(initial.categoryId);
    setCondition(initial.condition);
    setCity(initial.city);
    setStateName(initial.state || "");
    setImages(initial.images);
    setVideoUrl(initial.videoUrl || null);
    setStockQuantity(Math.max(1, Math.floor(initial.stockQuantity || 1)));
    const nextShow = isLocalDeliveryCountry(initial.country);
    setDeliveryMethod(
      nextShow ? initial.deliveryMethod || "motorcycle" : initial.deliveryMethod === "self_delivery" ? "self_delivery" : null,
    );
  }, [initial]);

  useEffect(() => {
    onValuesChangeRef.current?.({
      title,
      description,
      price,
      currency,
      categoryId,
      condition,
      city,
      state: stateName,
      country,
      images,
      videoUrl,
      stockQuantity,
      deliveryMethod,
    });
  }, [
    title,
    description,
    price,
    currency,
    categoryId,
    condition,
    city,
    stateName,
    country,
    images,
    videoUrl,
    stockQuantity,
    deliveryMethod,
  ]);

  const cities = useMemo(() => citiesForCountry(country), [country]);
  const selectedCategory = useMemo(
    () => categories.find((c) => c.id === categoryId) || null,
    [categories, categoryId],
  );

  const quickCats = useMemo(() => {
    return QUICK_CATEGORY_HINTS.map((hint) => {
      const hit =
        categories.find((c) => hint.match.test(`${c.name} ${c.slug || ""}`)) || null;
      return { ...hint, category: hit };
    });
  }, [categories]);

  const locationLabel = [city, stateName, country].filter(Boolean).join(", ") || tr("Select location");

  const pickImages = async () => {
    const remaining = PHOTO_MAX - images.length;
    if (remaining <= 0) {
      Alert.alert(tr("Photo limit"), tr("You can add up to {0} photos.", PHOTO_MAX));
      return;
    }
    const { pickImagesWithSource } = await import("@/lib/mediaPicker");
    const assets = await pickImagesWithSource({
      title: tr("Product photos"),
      allowsMultipleSelection: true,
      selectionLimit: remaining,
      quality: 0.85,
    });
    if (!assets.length) return;

    setUploading(true);
    try {
      const uploaded: string[] = [];
      for (const asset of assets) {
        const url = await uploadListingImage(asset.uri, {
          token,
          contentType: asset.mimeType || "image/jpeg",
          fileName: asset.fileName || `listing-${Date.now()}.jpg`,
        });
        uploaded.push(url);
      }
      setImages((prev) => [...prev, ...uploaded].slice(0, PHOTO_MAX));
    } catch (e) {
      Alert.alert(tr("Upload failed"), e instanceof Error ? e.message : tr("Could not upload photos"));
    } finally {
      setUploading(false);
    }
  };

  const pickVideo = async () => {
    let asset: { uri: string; mimeType?: string | null; duration?: number | null } | undefined;
    try {
      const { pickOrRecordProductVideo } = await import("@/lib/mediaPicker");
      const assets = await pickOrRecordProductVideo({
        videoMaxDuration: 120,
        title: tr("Product Video (Optional)"),
      });
      asset = assets[0];
    } catch (e) {
      Alert.alert(
        tr("Could not add video"),
        e instanceof Error ? e.message : tr("Please try again."),
      );
      return;
    }
    if (!asset?.uri) return;
    // duration is seconds from the native picker on most platforms
    {
      const { assetDurationSeconds, PRODUCT_VIDEO_MIN_SECONDS, PRODUCT_VIDEO_MAX_SECONDS } =
        await import("@/lib/mediaPicker");
      const sec = assetDurationSeconds(asset as any);
      if (sec != null && sec < PRODUCT_VIDEO_MIN_SECONDS - 0.5) {
        Alert.alert(
          tr("Video too short"),
          tr("Minimum video duration is {0} seconds.", PRODUCT_VIDEO_MIN_SECONDS),
        );
        return;
      }
      if (sec != null && sec > PRODUCT_VIDEO_MAX_SECONDS + 0.5) {
        Alert.alert(
          tr("Video too long"),
          tr("Maximum video duration is {0} seconds.", PRODUCT_VIDEO_MAX_SECONDS),
        );
        return;
      }
    }
    setUploading(true);
    try {
      const { uploadListingProductVideo } = await import("@/lib/uploadListingProductVideo");
      const url = await uploadListingProductVideo(asset.uri, {
        token,
        contentType: asset.mimeType || "video/mp4",
      });
      setVideoUrl(url);
    } catch (e) {
      Alert.alert(tr("Upload failed"), e instanceof Error ? e.message : tr("Could not upload video"));
    } finally {
      setUploading(false);
    }
  };

  const removeImage = (url: string) => {
    setImages((prev) => prev.filter((x) => x !== url));
  };

  const setMainImage = (url: string) => {
    setImages((prev) => {
      const rest = prev.filter((x) => x !== url);
      return [url, ...rest];
    });
  };

  const moveImageEarlier = (idx: number) => {
    if (idx <= 0) return;
    setImages((prev) => {
      if (idx >= prev.length) return prev;
      const next = [...prev];
      const [item] = next.splice(idx, 1);
      next.splice(idx - 1, 0, item);
      return next;
    });
  };

  const applyBarcodeResult = (
    code: string,
    matches: Array<{ title?: string; brand?: string | null; subtitle?: string | null }>,
  ) => {
    const top = matches[0];
    if (!top) {
      Alert.alert(
        tr("No match"),
        tr("Barcode {0} was scanned, but no product details were found. Enter details manually.", code),
      );
      return;
    }
    Alert.alert(
      tr("Product found"),
      [top.title, top.brand || top.subtitle].filter(Boolean).join("\n"),
      [
        { text: tr("Discard"), style: "cancel" },
        {
          text: tr("Use details"),
          onPress: () => {
            if (top.title) setTitle(top.title);
            const bits = [top.brand, top.subtitle].filter(Boolean).join(" · ");
            if (bits) {
              setDescription((d) => (d.trim() ? d : bits.slice(0, DESC_MAX)));
            }
          },
        },
      ],
    );
  };

  const openScanner = async () => {
    if (!permission?.granted) {
      const res = await requestPermission();
      if (!res.granted) {
        Alert.alert(tr("Camera needed"), tr("Allow camera access to scan barcodes."));
        return;
      }
    }
    setScannedOnce(false);
    setScanOpen(true);
  };

  const handleSubmit = async () => {
    if (submittingRef.current || busy || uploading) return;
    if (!title.trim() || title.trim().length < 3) {
      Alert.alert(tr("Title required"), tr("Enter a product title (at least 3 characters)."));
      return;
    }
    if (!description.trim() || description.trim().length < 10) {
      Alert.alert(tr("Description required"), tr("Add a description (at least 10 characters)."));
      return;
    }
    if (description.trim().length > DESC_MAX) {
      Alert.alert(tr("Description too long"), tr("Maximum {0} characters.", DESC_MAX));
      return;
    }
    const priceNum = Number(price);
    if (!Number.isFinite(priceNum) || priceNum <= 0) {
      Alert.alert(tr("Price required"), tr("Enter a valid price greater than 0."));
      return;
    }
    if (!categoryId) {
      Alert.alert(tr("Category required"), tr("Choose a category."));
      return;
    }
    if (!city.trim()) {
      Alert.alert(tr("Location required"), tr("Choose a city."));
      return;
    }
    if (images.length < 1) {
      Alert.alert(tr("Photo required"), tr("Add at least one product photo before publishing."));
      return;
    }
    submittingRef.current = true;
    try {
      await onSubmit({
        title: title.trim(),
        description: description.trim().slice(0, DESC_MAX),
        price: priceNum,
        currency,
        categoryId,
        condition,
        location: [city.trim(), stateName.trim(), country].filter(Boolean).join(", "),
        city: city.trim(),
        state: stateName.trim() || undefined,
        country,
        images,
        stockQuantity,
        deliveryMethod: showDelivery ? deliveryMethod || "motorcycle" : deliveryMethod === "self_delivery" ? deliveryMethod : undefined,
        listingVideoUrl: videoUrl || null,
      } as CreateListingInput & { listingVideoUrl?: string | null });
    } finally {
      submittingRef.current = false;
    }
  };

  return (
    <View style={styles.root}>
      <ScrollView
        contentContainerStyle={[styles.pad, { paddingBottom: 28 + insets.bottom }]}
        keyboardShouldPersistTaps="handled"
        showsVerticalScrollIndicator={false}
      >
        {/* Media */}
        <View style={styles.mediaBox}>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.mediaRow}>
            {images.map((uri, idx) => (
              <Pressable key={uri} style={styles.mediaCard} onLongPress={() => setMainImage(uri)}>
                <Image
                  source={{ uri: resolveMediaUrl(uri) || uri }}
                  style={styles.mediaImg}
                  contentFit="cover"
                />
                {idx === 0 ? (
                  <View style={styles.mainBadge}>
                    <Text style={styles.mainBadgeText}>{tr("Main")}</Text>
                  </View>
                ) : (
                  <Pressable
                    style={styles.coverPickBadge}
                    onPress={() => moveImageEarlier(idx)}
                    accessibilityLabel={tr("Move photo {0} earlier", idx + 1)}
                    hitSlop={6}
                  >
                    <Feather name="arrow-left" size={10} color="#fff" />
                    <Text style={styles.mainBadgeText}>{tr("Cover")}</Text>
                  </Pressable>
                )}
                <Pressable
                  style={styles.removeTarget}
                  accessibilityRole="button"
                  accessibilityLabel={t("uiRemovePhoto") + " " + (idx + 1)}
                  onPress={() => removeImage(uri)}>
                  <View style={styles.mediaRemove}><Feather name="x" size={12} color="#fff" /></View>
                </Pressable>
              </Pressable>
            ))}
            {images.length < PHOTO_MAX ? (
              <Pressable style={styles.addMediaCard} onPress={() => void pickImages()} disabled={uploading}>
                {uploading ? (
                  <ActivityIndicator color="#3B82F6" />
                ) : (
                  <>
                    <Feather name="camera" size={22} color="#3B82F6" />
                    <Text style={styles.addMediaTitle}>{tr("Add Photos")}</Text>
                    <Text style={styles.addMediaSub}>{tr("Camera or Gallery")}</Text>
                  </>
                )}
              </Pressable>
            ) : null}
            <Pressable
              style={styles.addMediaCard}
              onPress={() => void pickVideo()}
              disabled={uploading || !!videoUrl}
              testID="listing-editor-add-video"
            >
              <Feather name="play-circle" size={22} color="#3B82F6" />
              <Text style={styles.addMediaTitle}>{videoUrl ? tr("Video added") : tr("Add Video")}</Text>
              <Text style={styles.addMediaSub}>
                {videoUrl ? tr("Replace or remove below") : tr("Product Video (Optional)")}
              </Text>
            </Pressable>
          </ScrollView>
          {videoUrl ? (
            <View style={styles.videoRow}>
              <Feather name="video" size={14} color="#64748B" />
              <Text style={styles.videoHint} numberOfLines={1}>
                {tr("Product video ready")}
              </Text>
              <Pressable accessibilityRole="button" accessibilityLabel={tr("Refresh")}
                testID="listing-editor-replace-video"
                onPress={() => void pickVideo()}
                hitSlop={8}
                style={{ marginRight: 8 }}
              >
                <Feather name="refresh-cw" size={15} color="#0F766E" />
              </Pressable>
              <Pressable accessibilityRole="button" accessibilityLabel={tr("Delete")} testID="listing-editor-remove-video" onPress={() => setVideoUrl(null)} hitSlop={8}>
                <Feather name="trash-2" size={16} color="#B91C1C" />
              </Pressable>
            </View>
          ) : null}
          <View style={styles.mediaFooter}>
            <Feather name="image" size={12} color="#94A3B8" />
            <Text style={styles.mediaFooterText}>
              {tr("Up to")} {PHOTO_MAX} {tr("photos + 1 optional product video (9–120s · 100 MB · MP4/MOV). Not a Boost promo.")}
            </Text>
          </View>
        </View>

        {/* Title */}
        <LabelRow icon="edit-3" label={tr("Product Title")} required />
        <TextInput
          style={styles.input}
          value={title}
          onChangeText={setTitle}
          placeholder={tr("Enter product title (e.g. Bluetooth Headphones)")}
          placeholderTextColor="#94A3B8"
        />

        {/* Category */}
        <LabelRow icon="grid" label={tr("Category")} required />
        <Pressable style={styles.select} onPress={() => setCatOpen(true)}>
          <Text style={styles.selectText}>
            {loadingCats
              ? tr("Loading…")
              : selectedCategory?.name || tr("Select Category")}
          </Text>
          <Feather name="chevron-right" size={18} color="#64748B" />
        </Pressable>
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.quickRow}>
          {quickCats.map((q) => {
            const selected = q.category && q.category.id === categoryId;
            return (
              <Pressable
                key={q.key}
                style={[styles.quickCard, selected && styles.quickCardOn]}
                onPress={() => {
                  if (q.category) setCategoryId(q.category.id);
                  else setCatOpen(true);
                }}
              >
                <Feather name={q.icon} size={18} color={selected ? ORANGE : "#64748B"} />
                <Text style={[styles.quickLabel, selected && styles.quickLabelOn]} numberOfLines={1}>
                  {tr(q.label)}
                </Text>
              </Pressable>
            );
          })}
          <Pressable style={styles.quickCard} onPress={() => setCatOpen(true)}>
            <Feather name="more-horizontal" size={18} color="#64748B" />
            <Text style={styles.quickLabel}>{tr("More")}</Text>
          </Pressable>
        </ScrollView>

        {/* Condition */}
        <LabelRow icon="shield" label={tr("Condition")} required />
        <View style={styles.condRow}>
          {CONDITIONS.map((c) => {
            const on = condition === c.id;
            return (
              <Pressable
                key={c.id}
                style={[styles.condPill, on && styles.condPillOn]}
                onPress={() => setCondition(c.id)}
              >
                {on ? <Feather name="check" size={12} color="#fff" /> : null}
                <Text style={[styles.condText, on && styles.condTextOn]}>{tr(c.label)}</Text>
              </Pressable>
            );
          })}
        </View>

        {/* Price + Stock */}
        <View style={styles.priceStockRow}>
          <View style={{ flex: 1, minWidth: 154 }}>
            <LabelRow icon="dollar-sign" label={tr("Price ({0})", currency)} required />
            <CurrencyPriceField
              country={country}
              currency={currency}
              onCurrencyChange={(code) => setCurrency(code as typeof currency)}
              amount={price}
              onAmountChange={setPrice}
              placeholder="0.00"
              testID="listing-price"
            />
          </View>
          <View style={{ flex: 1, minWidth: 162 }}>
            <LabelRow icon="package" label={tr("Stock Quantity")} />
            <View style={styles.stepper}>
              <Pressable
                accessibilityRole="button" accessibilityLabel={t("uiMinus")} style={styles.stepBtn}
                onPress={() => setStockQuantity((n) => Math.max(1, n - 1))}
              >
                <Feather name="minus" size={16} color="#64748B" />
              </Pressable>
              <Text style={styles.stepValue}>{stockQuantity}</Text>
              <Pressable
                accessibilityRole="button" accessibilityLabel={t("uiPlus")} style={[styles.stepBtn, styles.stepBtnPlus]}
                onPress={() => setStockQuantity((n) => Math.min(9999, n + 1))}
              >
                <Feather name="plus" size={16} color="#fff" />
              </Pressable>
            </View>
          </View>
        </View>

        {/* Description */}
        <LabelRow icon="file-text" label={tr("Description")} required />
        <View style={styles.descWrap}>
          <TextInput
            style={[styles.input, styles.textarea]}
            value={description}
            onChangeText={(v) => setDescription(v.slice(0, DESC_MAX))}
            placeholder={tr("Describe your product (brand, model, features, etc.)")}
            placeholderTextColor="#94A3B8"
            multiline
            textAlignVertical="top"
            maxLength={DESC_MAX}
          />
          <Text style={styles.counter}>
            {description.length} / {DESC_MAX}
          </Text>
        </View>

        {/* Location */}
        <LabelRow icon="map-pin" label={tr("Product Location")} required />
        <View style={styles.locRow}>
          <Pressable style={[styles.select, { flex: 1 }]} onPress={() => setCityOpen(true)}>
            <Feather name="crosshair" size={16} color={ORANGE} />
            <Text style={[styles.selectText, { marginLeft: 8 }]} numberOfLines={1}>
              {locationLabel}
            </Text>
            <Feather name="chevron-right" size={18} color="#64748B" />
          </Pressable>
          <Pressable
            style={styles.useLocBtn}
            onPress={() => {
              // Manual GPS: prefer user city already in defaults; open picker for correction.
              if (cities[0]) setCity(cities[0]);
              setCityOpen(true);
            }}
          >
            <Feather name="navigation" size={14} color={ORANGE} />
            <Text style={styles.useLocText}>{tr("Use My Location")}</Text>
          </Pressable>
        </View>

        {/* Barcode */}
        <View style={styles.barcodeCard}>
          <View style={{ flex: 1, flexDirection: "row", gap: 10, alignItems: "center" }}>
            <Feather name="maximize" size={22} color={ORANGE} />
            <View style={{ flex: 1 }}>
              <Text style={styles.barcodeTitle}>{tr("Scan Barcode")}</Text>
              <Text style={styles.barcodeSub}>{tr("Auto fill brand, model and details")}</Text>
            </View>
          </View>
          <Pressable style={styles.scanBtn} onPress={() => void openScanner()}>
            <Feather name="camera" size={14} color="#fff" />
            <Text style={styles.scanBtnText}>{tr("Scan")}</Text>
          </Pressable>
        </View>

        {initial.country ? (
          <>
            <LabelRow icon="truck" label={tr("Delivery method")} />
            <View style={styles.condRow}>
              {!showDelivery && <Pressable style={[styles.condPill,!deliveryMethod && styles.condPillOn]} onPress={()=>setDeliveryMethod(null)}><Text style={[styles.condText,!deliveryMethod && styles.condTextOn]}>{tr("Konpayi transpò")}</Text></Pressable>}
              {DELIVERY_METHODS.filter(m=>showDelivery||m.id==="self_delivery").map((m) => {
                const on = deliveryMethod === m.id;
                return (
                  <Pressable
                    key={m.id}
                    style={[styles.condPill, on && styles.condPillOn]}
                    onPress={() => setDeliveryMethod(m.id)}
                  >
                    <Text style={[styles.condText, on && styles.condTextOn]}>{tr(m.label)}</Text>
                  </Pressable>
                );
              })}
            </View>
          </>
        ) : null}

        {/* Publish */}
        <Pressable
          disabled={!!busy || uploading}
          onPress={() => void handleSubmit()}
          style={{ marginTop: 18, opacity: busy || uploading ? 0.65 : 1 }}
        >
          <LinearGradient
            colors={[ORANGE, ORANGE_DEEP, "#EA580C"]}
            start={{ x: 0, y: 0 }}
            end={{ x: 1, y: 1 }}
            style={styles.publishBtn}
          >
            {busy ? (
              <ActivityIndicator color="#fff" />
            ) : (
              <>
                <Feather name="send" size={18} color="#fff" />
                <Text style={styles.publishText}>{submitLabel || tr("Publish Product")}</Text>
              </>
            )}
          </LinearGradient>
        </Pressable>

        {!hideChrome && onSaveDraft ? (
          <Pressable style={styles.draftLink} onPress={onSaveDraft}>
            <Feather name="save" size={14} color={PURPLE} />
            <Text style={styles.draftLinkText}>{tr("Save Draft")}</Text>
          </Pressable>
        ) : null}
      </ScrollView>

      <PickerModal
        visible={catOpen}
        title={tr("Category")}
        options={categories.map((c) => ({ id: String(c.id), label: c.name }))}
        onClose={() => setCatOpen(false)}
        onSelect={(id) => {
          setCategoryId(Number(id));
          setCatOpen(false);
        }}
        search
      />
      <PickerModal
        visible={cityOpen}
        title={tr("City")}
        options={cities.map((c) => ({ id: c, label: c }))}
        onClose={() => setCityOpen(false)}
        onSelect={(id) => {
          setCity(id);
          setCityOpen(false);
        }}
        search
      />

      <Modal visible={scanOpen} animationType="slide" onRequestClose={() => setScanOpen(false)}>
        <View style={[styles.scanModal, { paddingTop: insets.top + 8 }]}>
          <View style={styles.scanHeader}>
            <Pressable accessibilityRole="button" accessibilityLabel={tr("Close")} onPress={() => setScanOpen(false)}>
              <Feather name="x" size={22} color="#fff" />
            </Pressable>
            <Text style={styles.scanHeaderTitle}>{tr("Scan barcode")}</Text>
            <View style={{ width: 22 }} />
          </View>
          <View style={styles.scanCamera}>
            {permission?.granted ? (
              <CameraView
                style={StyleSheet.absoluteFill}
                facing="back"
                barcodeScannerSettings={{
                  barcodeTypes: ["ean13", "ean8", "upc_a", "upc_e", "code128", "code39"],
                }}
                onBarcodeScanned={
                  !scannedOnce && !scanBusy
                    ? ({ data }) => {
                        setScannedOnce(true);
                        setScanBusy(true);
                        void (async () => {
                          try {
                            const result = await smartScanBarcode(data, { token });
                            setScanOpen(false);
                            applyBarcodeResult(data, result.matches);
                          } catch (e) {
                            Alert.alert(
                              tr("Scan failed"),
                              e instanceof Error ? e.message : tr("Could not identify product"),
                            );
                            setScannedOnce(false);
                          } finally {
                            setScanBusy(false);
                          }
                        })();
                      }
                    : undefined
                }
              />
            ) : (
              <Text style={{ color: "#fff", textAlign: "center" }}>{tr("Camera permission required")}</Text>
            )}
          </View>
          {scanBusy ? <ActivityIndicator color={ORANGE} style={{ marginTop: 16 }} /> : null}
          <Text style={styles.scanHint}>{tr("Point at a barcode. Identification is optional.")}</Text>
        </View>
      </Modal>
    </View>
  );
}

function LabelRow({
  icon,
  label,
  required,
}: {
  icon: React.ComponentProps<typeof Feather>["name"];
  label: string;
  required?: boolean;
}) {
  return (
    <View style={styles.labelRow}>
      <Feather name={icon} size={14} color="#64748B" />
      <Text style={styles.label}>{label}</Text>
      {required ? <Text style={styles.req}>*</Text> : null}
    </View>
  );
}

function PickerModal({
  visible,
  title,
  options,
  onClose,
  onSelect,
  search,
}: {
  visible: boolean;
  title: string;
  options: { id: string; label: string }[];
  onClose: () => void;
  onSelect: (id: string) => void;
  search?: boolean;
}) {
  const tr = useScreenText();
  const [q, setQ] = useState("");
  const filtered = search
    ? options.filter((o) => o.label.toLowerCase().includes(q.trim().toLowerCase()))
    : options;
  return (
    <Modal visible={visible} animationType="slide" transparent onRequestClose={onClose}>
      <Pressable accessibilityRole="button" accessibilityLabel={tr("Close")} style={styles.modalBackdrop} onPress={onClose} />
      <View style={styles.modalSheet}>
        <Text style={styles.modalTitle}>{title}</Text>
        {search ? (
          <TextInput
            style={[styles.input, { marginBottom: 8 }]}
            value={q}
            onChangeText={setQ}
            placeholder={tr("Search…")}
            placeholderTextColor="#94A3B8"
            autoFocus
          />
        ) : null}
        <ScrollView>
          {filtered.map((o) => (
            <Pressable key={o.id} style={styles.modalRow} onPress={() => onSelect(o.id)}>
              <Text style={styles.modalRowText}>{o.label}</Text>
            </Pressable>
          ))}
          {filtered.length === 0 ? (
            <Text style={styles.empty}>{tr("No options available")}</Text>
          ) : null}
        </ScrollView>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: "#FFFFFF" },
  pad: { padding: 16, gap: 4 },
  mediaBox: {
    borderWidth: 1.5,
    borderStyle: "dashed",
    borderColor: "#D1D5DB",
    borderRadius: 16,
    padding: 12,
    backgroundColor: "#FAFAFA",
    marginBottom: 8,
  },
  mediaRow: { gap: 10, paddingRight: 8 },
  mediaCard: {
    width: 96,
    height: 96,
    borderRadius: 14,
    overflow: "hidden",
    backgroundColor: "#E5E7EB",
  },
  mediaImg: { width: "100%", height: "100%" },
  mainBadge: {
    position: "absolute",
    top: 6,
    left: 6,
    backgroundColor: ORANGE,
    borderRadius: 6,
    paddingHorizontal: 6,
    paddingVertical: 2,
  },
  coverPickBadge: {
    position: "absolute",
    bottom: 6,
    left: 6,
    flexDirection: "row",
    alignItems: "center",
    gap: 3,
    backgroundColor: "rgba(15,23,42,0.72)",
    borderRadius: 6,
    paddingHorizontal: 5,
    paddingVertical: 2,
  },
  mainBadgeText: { color: "#fff", fontSize: 10, fontWeight: "800" },
  removeTarget: { position: "absolute", top: 0, right: 0, width: 48, height: 48, alignItems: "flex-end", padding: 6 },
  mediaRemove: {
    width: 22,
    height: 22,
    borderRadius: 11,
    backgroundColor: "rgba(15,23,42,0.65)",
    alignItems: "center",
    justifyContent: "center",
  },
  addMediaCard: {
    width: 96,
    height: 96,
    borderRadius: 14,
    backgroundColor: "#F3F4F6",
    alignItems: "center",
    justifyContent: "center",
    gap: 2,
    paddingHorizontal: 6,
  },
  addMediaTitle: { fontSize: 11, fontWeight: "800", color: "#0F172A", textAlign: "center" },
  addMediaSub: { fontSize: 9, color: "#94A3B8", textAlign: "center" },
  mediaFooter: { flexDirection: "row", alignItems: "center", gap: 6, marginTop: 10 },
  mediaFooterText: { fontSize: 11, color: "#94A3B8", flex: 1 },
  videoRow: {
    marginTop: 8,
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    backgroundColor: "#F8FAFC",
    borderRadius: 10,
    padding: 8,
  },
  videoHint: { flex: 1, fontSize: 12, color: "#64748B" },
  labelRow: { flexDirection: "row", alignItems: "center", gap: 6, marginTop: 14, marginBottom: 6 },
  label: { fontSize: 13, fontWeight: "800", color: "#0F172A" },
  req: { color: "#EF4444", fontWeight: "900" },
  input: {
    borderWidth: 1,
    borderColor: "#E5E7EB",
    backgroundColor: "#fff",
    borderRadius: 12,
    paddingHorizontal: 14,
    paddingVertical: 12,
    fontSize: 15,
    color: "#0F172A",
  },
  textarea: { minHeight: 110, paddingBottom: 28 },
  descWrap: { position: "relative" },
  counter: {
    position: "absolute",
    right: 12,
    bottom: 10,
    fontSize: 11,
    color: "#94A3B8",
    fontWeight: "600",
  },
  select: {
    borderWidth: 1,
    borderColor: "#E5E7EB",
    backgroundColor: "#fff",
    borderRadius: 12,
    paddingHorizontal: 12,
    paddingVertical: 14,
    flexDirection: "row",
    alignItems: "center",
  },
  selectText: { fontSize: 14, color: "#0F172A", flex: 1, fontWeight: "600" },
  quickRow: { gap: 8, paddingVertical: 10 },
  quickCard: {
    width: 72,
    borderRadius: 12,
    borderWidth: 1.5,
    borderColor: "#E5E7EB",
    backgroundColor: "#fff",
    alignItems: "center",
    paddingVertical: 10,
    paddingHorizontal: 4,
    gap: 4,
  },
  quickCardOn: { borderColor: ORANGE, backgroundColor: "#FFF7ED" },
  quickLabel: { fontSize: 10, fontWeight: "700", color: "#64748B", textAlign: "center" },
  quickLabelOn: { color: ORANGE },
  condRow: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  condPill: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
    paddingHorizontal: 12,
    paddingVertical: 9,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: "#E5E7EB",
    backgroundColor: "#fff",
  },
  condPillOn: { backgroundColor: ORANGE, borderColor: ORANGE },
  condText: { fontSize: 12, fontWeight: "700", color: "#475569" },
  condTextOn: { color: "#fff" },
  priceStockRow: { flexDirection: "row", flexWrap: "wrap", gap: 12 },
  priceInputWrap: {
    flexDirection: "row",
    alignItems: "center",
    borderWidth: 1,
    borderColor: "#E5E7EB",
    borderRadius: 12,
    paddingHorizontal: 12,
    backgroundColor: "#fff",
  },
  currencyPrefix: { fontSize: 15, fontWeight: "800", color: "#0F172A", marginRight: 4 },
  stepper: {
    flexDirection: "row",
    alignItems: "center",
    borderWidth: 1,
    borderColor: "#E5E7EB",
    borderRadius: 12,
    padding: 6,
    backgroundColor: "#fff",
    justifyContent: "space-between",
  },
  stepBtn: {
    width: 48,
    height: 48,
    borderRadius: 10,
    backgroundColor: "#F3F4F6",
    alignItems: "center",
    justifyContent: "center",
  },
  stepBtnPlus: { backgroundColor: ORANGE },
  stepValue: { fontSize: 16, fontWeight: "800", color: "#0F172A", minWidth: 28, textAlign: "center" },
  locRow: { gap: 8 },
  useLocBtn: {
    alignSelf: "flex-start",
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    backgroundColor: "#FFF7ED",
    borderRadius: 10,
    paddingHorizontal: 12,
    paddingVertical: 10,
  },
  useLocText: { color: ORANGE, fontWeight: "800", fontSize: 12 },
  barcodeCard: {
    marginTop: 14,
    borderWidth: 1,
    borderColor: "#E5E7EB",
    borderRadius: 14,
    padding: 12,
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    backgroundColor: "#fff",
  },
  barcodeTitle: { fontWeight: "800", color: "#0F172A", fontSize: 14 },
  barcodeSub: { color: "#94A3B8", fontSize: 11, marginTop: 2 },
  scanBtn: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    backgroundColor: ORANGE,
    borderRadius: 10,
    paddingHorizontal: 14,
    paddingVertical: 10,
  },
  scanBtnText: { color: "#fff", fontWeight: "800", fontSize: 13 },
  publishBtn: {
    borderRadius: 16,
    paddingVertical: 16,
    alignItems: "center",
    justifyContent: "center",
    flexDirection: "row",
    gap: 10,
  },
  publishText: { color: "#fff", fontSize: 16, fontWeight: "900" },
  draftLink: {
    marginTop: 12,
    alignSelf: "center",
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    padding: 8,
  },
  draftLinkText: { color: PURPLE, fontWeight: "800", fontSize: 13 },
  modalBackdrop: { flex: 1, backgroundColor: "rgba(15,23,42,0.45)" },
  modalSheet: {
    maxHeight: "60%",
    backgroundColor: "#fff",
    borderTopLeftRadius: 18,
    borderTopRightRadius: 18,
    padding: 16,
  },
  modalTitle: { fontSize: 17, fontWeight: "800", color: "#0F172A", marginBottom: 8 },
  modalRow: {
    paddingVertical: 14,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: "#E2E8F0",
  },
  modalRowText: { fontSize: 15, color: "#0F172A" },
  empty: { paddingVertical: 20, textAlign: "center", color: "#64748B" },
  scanModal: { flex: 1, backgroundColor: "#0F172A", paddingHorizontal: 16 },
  scanHeader: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    marginBottom: 12,
  },
  scanHeaderTitle: { color: "#fff", fontWeight: "800", fontSize: 16 },
  scanCamera: {
    height: 360,
    borderRadius: 16,
    overflow: "hidden",
    backgroundColor: "#1E293B",
  },
  scanHint: { color: "#94A3B8", textAlign: "center", marginTop: 14, fontSize: 12 },
});

// Keep colors import for edit screens that may reference theme
void colors;
