import { Feather } from "@expo/vector-icons";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { CameraView, useCameraPermissions } from "expo-camera";
import { Image } from "expo-image";
import * as ImagePicker from "expo-image-picker";
import { useLocalSearchParams, useRouter } from "expo-router";
import React, { useEffect, useMemo, useState } from "react";
import {
  ActivityIndicator,
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";
import { AutopartsShell } from "@/components/autoparts/AutopartsShell";
import { useAuth } from "@/context/AuthContext";
import { useLanguage } from "@/context/LanguageContext";
import {
  createAutopartsListing,
  createAutopartsListingFitment,
  currencyForAutopartsCountry,
  fetchAutopartsCategories,
  fetchAutopartsListing,
  fetchMyAutopartsStores,
  publishAutopartsListing,
  scanAutopartsProductImageUri,
  updateAutopartsListing,
  type AutopartsCategory,
  type AutopartsStore,
} from "@/lib/autopartsApi";
import { uploadLocalFile } from "@/lib/mediaUpload";
import { captureAutoPartsPhoto, pickAutoPartsPhotos } from "@/lib/autopartsPhotoPicker";
import { smartScanBarcode, smartScanQr } from "@/lib/smartScanApi";
import { autopartsTheme as T } from "@/lib/autopartsTheme";
import { CurrencyPriceField } from "@/components/CurrencySelector";
import { MarketplaceDynamicForm } from "@/components/marketplace/MarketplaceDynamicForm";
import { useScreenText } from "@/hooks/useScreenText";

const DRAFT_KEY = "flexa_autoparts_add_product_draft_v1";
const MAX_PHOTOS = 8;

type DraftForm = {
  title: string;
  description: string;
  price: string;
  currency: string;
  condition: string;
  barcode: string;
  qrCode: string;
  oemNumber: string;
  brand: string;
  stockQuantity: string;
  categoryId: string;
  categoryAttributes: Record<string, unknown>;
  compatibilityNotes: string;
  vehicleMake: string;
  vehicleModel: string;
  vehicleYearFrom: string;
  vehicleYearTo: string;
  vehicleEngine: string;
  photos: string[];
  catalogProductId: number | null;
  storeId: number | null;
};

const emptyForm = (): DraftForm => ({
  title: "",
  description: "",
  price: "",
  currency: "USD",
  condition: "new",
  barcode: "",
  qrCode: "",
  oemNumber: "",
  brand: "",
  stockQuantity: "",
  categoryId: "",
  categoryAttributes: {},
  compatibilityNotes: "",
  vehicleMake: "",
  vehicleModel: "",
  vehicleYearFrom: "",
  vehicleYearTo: "",
  vehicleEngine: "",
  photos: [],
  catalogProductId: null,
  storeId: null,
});

export default function AutopartsAddProductScreen() {
  const tr = useScreenText();
  const { t, lang } = useLanguage();
  const { token } = useAuth();
  const router = useRouter();
  const { storeId: storeIdParam, editId } = useLocalSearchParams<{ storeId?: string; editId?: string }>();
  const [permission, requestPermission] = useCameraPermissions();

  const [metaLoading, setMetaLoading] = useState(true);
  const [metaError, setMetaError] = useState<string | null>(null);
  const [stores, setStores] = useState<AutopartsStore[]>([]);
  const [store, setStore] = useState<AutopartsStore | null>(null);
  const [categories, setCategories] = useState<AutopartsCategory[]>([]);
  const [form, setForm] = useState<DraftForm>(emptyForm);
  const selectedCategorySlug = useMemo(() => {
    const cat = categories.find((c) => String(c.id) === String(form.categoryId));
    return cat?.slug ? String(cat.slug).toLowerCase() : "";
  }, [categories, form.categoryId]);
  const [busy, setBusy] = useState(false);
  const [uploadPct, setUploadPct] = useState<number | null>(null);
  const [aiBusy, setAiBusy] = useState(false);
  const [lookupBusy, setLookupBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [preview, setPreview] = useState(false);
  const [scanner, setScanner] = useState<"barcode" | "qr" | null>(null);
  const [scannedOnce, setScannedOnce] = useState(false);

  useEffect(() => {
    let live = true;
    setMetaLoading(Boolean(token));
    setMetaError(null);
    setStores([]);
    setStore(null);
    if (!token) return;
    void Promise.all([fetchMyAutopartsStores({ token }), fetchAutopartsCategories({ token })])
      .then(([rows, cats]) => {
        if (!live) return;
        const approved = rows.filter((s) => s.status === "approved");
        const requested = storeIdParam ? approved.find((s) => s.id === Number(storeIdParam)) : undefined;
        const mine = requested || approved[0] || null;
        setStores(approved);
        setStore(mine);
        setCategories(cats);
        setForm((f) => {
          const selected = requested || approved.find((s) => s.id === f.storeId) || mine;
          return { ...f, storeId: selected?.id ?? null,
            currency: selected?.country && (!f.currency || f.currency === "USD") ? currencyForAutopartsCountry(selected.country) : f.currency };
        });
      })
      .catch((e) => { if (live) setMetaError(e?.message || tr("Could not load stores")); })
      .finally(() => { if (live) setMetaLoading(false); });
    return () => { live = false; };
  }, [token, storeIdParam]);

  useEffect(() => {
    const id = Number(editId);
    if (!token || !Number.isFinite(id) || id <= 0) return;
    void fetchAutopartsListing(id, { token })
      .then((listing: any) => {
        setForm((f) => ({
          ...f,
          title: listing.title || f.title,
          description: listing.description || f.description,
          price: listing.price != null ? String(listing.price) : f.price,
          currency: listing.currency || f.currency,
          condition: listing.condition || f.condition,
          oemNumber: listing.oem || listing.oemNumber || f.oemNumber,
          brand: listing.brand || f.brand,
          stockQuantity: listing.stockQuantity != null ? String(listing.stockQuantity) : f.stockQuantity,
          categoryAttributes: listing.categoryAttributes ?? {},
          categoryId: listing.categoryId != null ? String(listing.categoryId) : f.categoryId,
          photos: Array.isArray(listing.photos) ? listing.photos : f.photos,
          storeId: listing.storeId || f.storeId,
        }));
      })
      .catch((e: any) => setError(e?.message || tr("Could not load product")));
  }, [editId, token]);

  useEffect(() => {
    AsyncStorage.getItem(DRAFT_KEY)
      .then((raw) => {
        if (!raw) return;
        const parsed = JSON.parse(raw) as DraftForm;
        if (parsed?.title != null || (parsed?.photos || []).length) {
          setForm((f) => ({ ...emptyForm(), ...parsed }));
          setNotice(t("autoparts_draftRestored") || "Unfinished draft restored.");
        }
      })
      .catch(() => undefined);
  }, [t]);

  useEffect(() => {
    const timer = setTimeout(() => {
      AsyncStorage.setItem(DRAFT_KEY, JSON.stringify(form)).catch(() => undefined);
    }, 450);
    return () => clearTimeout(timer);
  }, [form]);

  async function pickImages(fromCamera: boolean) {
    setError(null);
    let assets: ImagePicker.ImagePickerAsset[] = [];
    try {
      assets = fromCamera ? await captureAutoPartsPhoto() : await pickAutoPartsPhotos(true);
    } catch (e: any) {
      if (e?.message === "CAMERA_PERMISSION_DENIED") {
        setError(t("autoparts_cameraDenied") || "Camera permission denied.");
        return;
      }
      setError(e?.message || t("autoparts_photosDenied") || "Photo selection failed.");
      return;
    }
    if (!assets.length) return;

    for (let i = 0; i < assets.length; i++) {
      const asset = assets[i];
      if (!asset.uri) continue;
      if (form.photos.length + i >= MAX_PHOTOS) break;
      setUploadPct(0);
      try {
        if (!token) throw new Error("Sign in required");
        const uploaded = await uploadLocalFile(asset.uri, {
          token,
          contentType: asset.mimeType || "image/jpeg",
          fileName: `autoparts-${Date.now()}-${i}.jpg`,
          onProgress: (p) => setUploadPct(p.percent),
        });
        setForm((f) => ({ ...f, photos: [...f.photos, uploaded.url].slice(0, MAX_PHOTOS) }));
      } catch (e: any) {
        setError(e?.message || t("autoparts_uploadFailed") || "Upload failed. Retry.");
        break;
      } finally {
        setUploadPct(null);
      }
    }
  }

  async function runLookup(kind: "barcode" | "qr", value?: string) {
    const code = (value || (kind === "barcode" ? form.barcode : form.qrCode)).trim();
    if (!code) {
      setError(
        kind === "barcode"
          ? t("autoparts_barcodeRequired") || "Enter a barcode"
          : t("autoparts_qrRequired") || "Enter a QR payload",
      );
      return;
    }
    setLookupBusy(true);
    setError(null);
    try {
      const result =
        kind === "barcode"
          ? await smartScanBarcode(code, { token })
          : await smartScanQr(code, { token });
      const match = result.matches[0];
      if (!match) {
        setNotice(t("autoparts_catalogNotFound") || "No catalog match. Enter details manually.");
        if (kind === "barcode") setForm((f) => ({ ...f, barcode: code }));
        else setForm((f) => ({ ...f, qrCode: code }));
        return;
      }
      setForm((f) => ({
        ...f,
        title: f.title || match.title || "",
        brand: f.brand || match.brand || "",
        oemNumber: f.oemNumber || match.oemNumber || "",
        barcode: kind === "barcode" ? code : f.barcode || match.barcode || "",
        qrCode: kind === "qr" ? code : f.qrCode,
        description: f.description || match.subtitle || "",
      }));
      setNotice(t("autoparts_catalogImported") || "Catalog fields imported. Review before publishing.");
    } catch (e: any) {
      setError(e?.message || tr("Lookup failed"));
    } finally {
      setLookupBusy(false);
      setScanner(null);
      setScannedOnce(false);
    }
  }

  async function runAiIdentify() {
    if (!form.photos[0]) {
      setError(t("autoparts_aiNeedsPhoto") || "Add a product photo first.");
      return;
    }
    setAiBusy(true);
    setError(null);
    try {
      const { suggestion, note } = await scanAutopartsProductImageUri(form.photos[0], {
        token,
        language: lang || "en",
        title: form.title,
        description: form.description,
      });
      setForm((f) => {
        const guess = String(suggestion.partCategory || suggestion.category || "").toLowerCase();
        const matched = categories.find(
          (c) =>
            c.slug === guess ||
            c.nameEn?.toLowerCase() === guess ||
            (c.nameFr || "").toLowerCase() === guess,
        );
        return {
          ...f,
          title: f.title || suggestion.title || "",
          description: f.description || suggestion.description || "",
          brand: f.brand || suggestion.brand || suggestion.manufacturer || "",
          oemNumber: f.oemNumber || suggestion.oemNumber || "",
          barcode: f.barcode || suggestion.barcodeOrQr || f.barcode,
          categoryId: f.categoryId || (matched ? String(matched.id) : f.categoryId),
        };
      });
      setNotice(note || t("autoparts_aiSuggestionsReady") || "AI suggestions ready — review and edit.");
    } catch (e: any) {
      setError(e?.message || t("autoparts_aiUnavailable") || "AI unavailable. Continue manually.");
    } finally {
      setAiBusy(false);
    }
  }

  function validate(): string | null {
    if (!form.storeId || !stores.some((s) => s.id === form.storeId && s.status === "approved")) return t("autoparts_missingStore") || "Store is required";
    if (form.photos.length < 1) return t("autoparts_photoRequired") || "At least one product image is required.";
    if (!form.title.trim()) return t("autoparts_titleRequired") || "Title is required";
    if (!form.categoryId) return t("autoparts_categoryRequired") || "Category is required";
    const price = Number(form.price);
    if (!form.price || !Number.isFinite(price) || price <= 0 || price > Number.MAX_SAFE_INTEGER) {
      return t("autoparts_priceRequired") || "Valid price is required";
    }
    if (!form.condition) return t("autoparts_conditionRequired") || "Condition is required";
    const stock = Number(form.stockQuantity);
    if (form.stockQuantity === "" || !Number.isSafeInteger(stock) || stock < 0) {
      return t("autoparts_stockRequired") || "Stock quantity must be a whole number";
    }
    if (form.photos.some((url) => /^(file|content|blob|data):/i.test(url) || !/^https:\/\//i.test(url))) {
      return t("autoparts_uploadFailed") || "Product photos must finish uploading before publish.";
    }
    return null;
  }

  async function publish() {
    const v = validate();
    if (v) {
      setError(v);
      setPreview(false);
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const compatibility = form.compatibilityNotes.trim();
      const description = [form.description.trim(), compatibility ? `Fitment: ${compatibility}` : ""]
        .filter(Boolean)
        .join("\n\n");
      const payload = {
        storeId: form.storeId,
        title: form.title.trim(),
        description,
        price: Number(form.price),
        currency: form.currency,
        condition: form.condition,
        barcode: form.barcode.trim() || undefined,
        oemNumber: form.oemNumber.trim() || undefined,
        brand: form.brand.trim() || undefined,
        stockQuantity: Number(form.stockQuantity) || 0,
        categoryId: Number(form.categoryId),
        categorySlug: selectedCategorySlug || undefined,
        categoryAttributes: form.categoryAttributes || {},
        requireCategoryForm: true,
        photos: form.photos,
        catalogProductId: form.catalogProductId ?? undefined,
      };
      const editingId = Number(editId);
      let listing =
        Number.isFinite(editingId) && editingId > 0
          ? await updateAutopartsListing(editingId, payload, { token })
          : await createAutopartsListing(payload, { token });
      if (!(Number.isFinite(editingId) && editingId > 0)) {
        listing = await updateAutopartsListing(listing.id, payload, { token });
      }
      listing = await publishAutopartsListing(listing.id, { token });
      const make = form.vehicleMake.trim();
      const model = form.vehicleModel.trim();
      if (make && model) {
        try {
          await createAutopartsListingFitment(
            listing.id,
            {
              make,
              model,
              yearFrom: form.vehicleYearFrom ? Number(form.vehicleYearFrom) : null,
              yearTo: form.vehicleYearTo
                ? Number(form.vehicleYearTo)
                : form.vehicleYearFrom
                  ? Number(form.vehicleYearFrom)
                  : null,
              engine: form.vehicleEngine.trim() || null,
              status: "verified",
            },
            { token },
          );
        } catch (fitmentError: any) {
          setError(
            fitmentError?.message ||
              t("autoparts_fitmentSaveFailed") ||
              "Product published, but vehicle fitment could not be saved.",
          );
          return;
        }
      }
      await AsyncStorage.removeItem(DRAFT_KEY).catch(() => undefined);
      router.replace(`/autoparts/product/${listing.id}` as any);
    } catch (e: any) {
      setError(e?.message || tr("Publish failed"));
    } finally {
      setBusy(false);
    }
  }

  const catLabel = (c: AutopartsCategory) => {
    const l = String(lang || "en").slice(0, 2);
    if (l === "fr" && c.nameFr) return c.nameFr;
    if (l === "ht" && c.nameHt) return c.nameHt;
    if (l === "es" && c.nameEs) return c.nameEs;
    return c.nameEn || c.slug;
  };

  if (!token || metaLoading || metaError || stores.length === 0) {
    return (
      <AutopartsShell title={t("tabAccount") || "My Account"}>
        {metaLoading && token ? <ActivityIndicator color={T.green} /> : (
          <View style={styles.box}>
            <Text style={styles.boxText}>{metaError || t("autoparts_centerPendingBody") || "An approved store is required to add products."}</Text>
            <Pressable style={{ paddingVertical: 16 }} onPress={() => router.replace((token ? "/autoparts/center" : "/auth/login") as any)}>
              <Text style={{ color: T.green, fontWeight: "800" }}>{t("tabAccount") || "My Account"}</Text>
            </Pressable>
          </View>
        )}
      </AutopartsShell>
    );
  }

  return (
    <AutopartsShell title={t("autoparts_addProduct") || "Add Product"} scroll={false}>
      <ScrollView contentContainerStyle={{ paddingBottom: 40 }} keyboardShouldPersistTaps="handled">
        {notice ? <Text style={styles.notice}>{notice}</Text> : null}

        <Text style={styles.label}>{t("autoparts_yourStore") || "Store"} *</Text>
        {stores.length > 1 ? (
          <View style={styles.rowWrap}>
            {stores.map((s) => (
              <Pressable testID="auto-add-product-d7096864"
                key={s.id}
                style={[styles.chip, form.storeId === s.id && styles.chipActive]}
                onPress={() => {
                  setStore(s);
                  setForm((f) => ({
                    ...f,
                    storeId: s.id,
                    currency: currencyForAutopartsCountry(s.country),
                  }));
                }}
              >
                <Text style={[styles.chipText, form.storeId === s.id && styles.chipTextActive]}>
                  {s.name}
                </Text>
              </Pressable>
            ))}
          </View>
        ) : (
          <View style={styles.box}>
            <Text style={styles.boxText}>
              {store?.name || (t("autoparts_noStoreYet") || "No store yet")}
              {store?.status ? ` (${store.status})` : ""}
            </Text>
          </View>
        )}
        {!store ? (
          <Pressable testID="auto-add-product-85673920" onPress={() => router.push("/autoparts/register" as any)}>
            <Text style={styles.link}>{t("autoparts_register") || "Register Store"}</Text>
          </Pressable>
        ) : null}

        <Text style={styles.label}>{t("autoparts_productPhotos") || "Product photos"} *</Text>
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8 }}>
          {form.photos.map((uri) => (
            <View key={uri} style={styles.thumbWrap}>
              <Image source={{ uri }} style={styles.thumb} contentFit="cover" />
              <Pressable accessibilityRole="button" accessibilityLabel={tr("Close")} testID="auto-add-product-de4ee8b6"
                style={styles.thumbRemove}
                onPress={() => setForm((f) => ({ ...f, photos: f.photos.filter((p) => p !== uri) }))}
              >
                <Feather name="x" size={12} color="#fff" />
              </Pressable>
            </View>
          ))}
        </ScrollView>
        <View style={styles.row}>
          <Pressable testID="auto-add-product-151e59b8" style={styles.darkBtn} onPress={() => void pickImages(true)}>
            <Feather name="camera" size={14} color="#fff" />
            <Text style={styles.darkBtnText}>{t("autoparts_capturePhoto") || "Capture"}</Text>
          </Pressable>
          <Pressable testID="auto-add-product-d0bc40ef" style={styles.outlineBtn} onPress={() => void pickImages(false)}>
            <Feather name="image" size={14} color={T.green} />
            <Text style={styles.outlineBtnText}>{t("autoparts_uploadPhoto") || "Upload"}</Text>
          </Pressable>
          <Pressable testID="auto-add-product-15de4ae6"
            style={[styles.accentBtn, (aiBusy || !form.photos.length) && { opacity: 0.5 }]}
            disabled={aiBusy || !form.photos.length}
            onPress={() => void runAiIdentify()}
          >
            <Feather name="zap" size={14} color="#fff" />
            <Text style={styles.darkBtnText}>{aiBusy ? "…" : t("autoparts_aiIdentify") || "AI Identify"}</Text>
          </Pressable>
        </View>
        {uploadPct != null ? <Text style={styles.progress}>{tr("Uploading")} {uploadPct}%</Text> : null}

        <Text style={styles.label}>{t("autoparts_scanLookup") || "Barcode / QR"}</Text>
        <View style={styles.row}>
          <TextInput
            style={[styles.input, { flex: 1 }]}
            value={form.barcode}
            onChangeText={(v) => setForm((f) => ({ ...f, barcode: v }))}
            placeholder={t("autoparts_enterBarcode") || "Barcode…"}
            placeholderTextColor={T.muted}
          />
          <Pressable testID="auto-add-product-334d87cd" style={styles.accentBtn} disabled={lookupBusy} onPress={() => void runLookup("barcode")}>
            <Text style={styles.darkBtnText}>{t("autoparts_lookup") || "Lookup"}</Text>
          </Pressable>
          <Pressable testID="auto-add-product-4269c841"
            style={styles.outlineBtn}
            onPress={async () => {
              if (!permission?.granted) await requestPermission();
              setScannedOnce(false);
              setScanner("barcode");
            }}
          >
            <Feather name="maximize" size={14} color={T.green} />
          </Pressable>
        </View>
        <View style={styles.row}>
          <TextInput
            style={[styles.input, { flex: 1 }]}
            value={form.qrCode}
            onChangeText={(v) => setForm((f) => ({ ...f, qrCode: v }))}
            placeholder={t("autoparts_enterQr") || "QR…"}
            placeholderTextColor={T.muted}
          />
          <Pressable testID="auto-add-product-94375ef4" style={styles.darkBtn} disabled={lookupBusy} onPress={() => void runLookup("qr")}>
            <Text style={styles.darkBtnText}>QR</Text>
          </Pressable>
          <Pressable testID="auto-add-product-315369e1"
            style={styles.outlineBtn}
            onPress={async () => {
              if (!permission?.granted) await requestPermission();
              setScannedOnce(false);
              setScanner("qr");
            }}
          >
            <Feather name="grid" size={14} color={T.green} />
          </Pressable>
        </View>

        <Text style={styles.label}>{t("autoparts_productTitle") || "Title"} *</Text>
        <TextInput
          style={styles.input}
          value={form.title}
          onChangeText={(v) => setForm((f) => ({ ...f, title: v }))}
          placeholderTextColor={T.muted}
        />

        <Text style={styles.label}>{t("autoparts_category") || "Category"} *</Text>
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8, marginBottom: 8 }}>
          {categories.map((c) => {
            const active = form.categoryId === String(c.id);
            return (
              <Pressable testID="auto-add-product-4c941a6a"
                key={c.id}
                style={[styles.chip, active && styles.chipActive]}
                onPress={() => setForm((f) => ({ ...f, categoryId: String(c.id), categoryAttributes: f.categoryId === String(c.id) ? f.categoryAttributes : {} }))}
              >
                <Text style={[styles.chipText, active && styles.chipTextActive]}>{catLabel(c)}</Text>
              </Pressable>
            );
          })}
        </ScrollView>

        {selectedCategorySlug ? (
          <MarketplaceDynamicForm
            module="autoparts"
            categorySlug={selectedCategorySlug}
            purpose="publish"
            values={form.categoryAttributes || {}}
            onChange={(categoryAttributes) => setForm((f) => ({ ...f, categoryAttributes }))}
          />
        ) : null}

        <Text style={styles.label}>{t("autoparts_price") || "Price"} *</Text>
        <CurrencyPriceField
          country={store?.country}
          currency={form.currency}
          onCurrencyChange={(code) => setForm((f) => ({ ...f, currency: code }))}
          amount={form.price}
          onAmountChange={(v) => setForm((f) => ({ ...f, price: v }))}
          placeholder="0.00"
          testID="autoparts-price"
          style={{ marginBottom: 10 }}
        />

        <Text style={styles.label}>{t("autoparts_condition") || "Condition"} *</Text>
        <View style={styles.rowWrap}>
          {(["new", "used", "refurbished", "remanufactured"] as const).map((c) => (
            <Pressable testID="auto-add-product-44e53f2b"
              key={c}
              style={[styles.chip, form.condition === c && styles.chipActive]}
              onPress={() => setForm((f) => ({ ...f, condition: c }))}
            >
              <Text style={[styles.chipText, form.condition === c && styles.chipTextActive]}>
                {c === "new"
                  ? t("autoparts_conditionNew") || "New"
                  : c === "used"
                    ? t("autoparts_conditionUsed") || "Used"
                    : c === "refurbished"
                      ? t("autoparts_conditionRefurbished") || "Refurbished"
                      : t("autoparts_conditionRemanufactured") || "Remanufactured"}
              </Text>
            </Pressable>
          ))}
        </View>

        <Text style={styles.label}>{t("autoparts_stock") || "Stock"} *</Text>
        <TextInput
          style={styles.input}
          keyboardType="number-pad"
          value={form.stockQuantity}
          onChangeText={(v) => setForm((f) => ({ ...f, stockQuantity: v }))}
          placeholderTextColor={T.muted}
        />

        <Text style={styles.label}>{t("autoparts_brand") || "Brand"}</Text>
        <TextInput
          style={styles.input}
          value={form.brand}
          onChangeText={(v) => setForm((f) => ({ ...f, brand: v }))}
          placeholderTextColor={T.muted}
        />
        <Text style={styles.label}>{t("autoparts_oem") || "OEM"}</Text>
        <TextInput
          style={styles.input}
          value={form.oemNumber}
          onChangeText={(v) => setForm((f) => ({ ...f, oemNumber: v }))}
          placeholderTextColor={T.muted}
        />
        <Text style={styles.label}>{t("autoparts_description") || "Description"}</Text>
        <TextInput
          style={[styles.input, { minHeight: 80, textAlignVertical: "top" }]}
          multiline
          value={form.description}
          onChangeText={(v) => setForm((f) => ({ ...f, description: v }))}
          placeholderTextColor={T.muted}
        />
        <Text style={styles.label}>
          {t("autoparts_fitmentVehicle") || "Vehicle fitment (seller-confirmed)"}
        </Text>
        <Text style={styles.hint}>
          {t("autoparts_compatibilityPlaceholder") ||
            "Only list fitment you can verify. Do not rely on AI guesses."}
        </Text>
        <TextInput
          style={styles.input}
          value={form.vehicleMake}
          onChangeText={(v) => setForm((f) => ({ ...f, vehicleMake: v }))}
          placeholder={t("autoparts_vehicleMake") || "Make (e.g. Toyota)"}
          placeholderTextColor={T.muted}
        />
        <TextInput
          style={styles.input}
          value={form.vehicleModel}
          onChangeText={(v) => setForm((f) => ({ ...f, vehicleModel: v }))}
          placeholder={t("autoparts_vehicleModel") || "Model (e.g. Corolla)"}
          placeholderTextColor={T.muted}
        />
        <View style={styles.row}>
          <TextInput
            style={[styles.input, { flex: 1 }]}
            keyboardType="number-pad"
            value={form.vehicleYearFrom}
            onChangeText={(v) => setForm((f) => ({ ...f, vehicleYearFrom: v }))}
            placeholder={t("autoparts_yearFrom") || "Year from"}
            placeholderTextColor={T.muted}
          />
          <TextInput
            style={[styles.input, { flex: 1 }]}
            keyboardType="number-pad"
            value={form.vehicleYearTo}
            onChangeText={(v) => setForm((f) => ({ ...f, vehicleYearTo: v }))}
            placeholder={t("autoparts_yearTo") || "Year to"}
            placeholderTextColor={T.muted}
          />
        </View>
        <TextInput
          style={styles.input}
          value={form.vehicleEngine}
          onChangeText={(v) => setForm((f) => ({ ...f, vehicleEngine: v }))}
          placeholder={t("autoparts_engineOptional") || "Engine (optional)"}
          placeholderTextColor={T.muted}
        />
        <Text style={styles.label}>
          {t("autoparts_compatibilityOptional") || "Extra compatibility notes (optional)"}
        </Text>
        <TextInput
          style={[styles.input, { minHeight: 60, textAlignVertical: "top" }]}
          multiline
          value={form.compatibilityNotes}
          onChangeText={(v) => setForm((f) => ({ ...f, compatibilityNotes: v }))}
          placeholder={t("autoparts_compatibilityPlaceholder") || "Do not rely on AI fitment guesses."}
          placeholderTextColor={T.muted}
        />

        {error ? <Text style={styles.err}>{error}</Text> : null}

        <Pressable testID="auto-add-product-dc5278fd"
          style={styles.previewBtn}
          onPress={() => {
            const v = validate();
            if (v) {
              setError(v);
              return;
            }
            setPreview(true);
          }}
        >
          <Text style={styles.previewBtnText}>{t("autoparts_previewProduct") || "Preview"}</Text>
        </Pressable>
      </ScrollView>

      <Modal visible={preview} animationType="slide" transparent>
        <View style={styles.modalScrim}>
          <View style={styles.modalCard}>
            <Text style={styles.modalTitle}>{t("autoparts_previewTitle") || "Product preview"}</Text>
            {form.photos[0] ? (
              <Image source={{ uri: form.photos[0] }} style={styles.previewImage} contentFit="cover" />
            ) : null}
            <Text style={styles.modalProduct}>{form.title}</Text>
            <Text style={styles.modalMeta}>
              {form.price} {form.currency} · {form.condition} · {form.stockQuantity}
            </Text>
            <View style={styles.row}>
              <Pressable testID="auto-add-product-49347593" style={[styles.outlineBtn, { flex: 1 }]} onPress={() => setPreview(false)}>
                <Text style={styles.outlineBtnText}>{t("common_edit") || "Edit"}</Text>
              </Pressable>
              <Pressable testID="auto-add-product-65803442"
                style={[styles.publishBtn, { flex: 1 }, busy && { opacity: 0.6 }]}
                disabled={busy}
                onPress={() => void publish()}
              >
                {busy ? (
                  <ActivityIndicator color="#fff" />
                ) : (
                  <Text style={styles.darkBtnText}>{t("autoparts_publishProduct") || "Publish Product"}</Text>
                )}
              </Pressable>
            </View>
          </View>
        </View>
      </Modal>

      <Modal visible={!!scanner} animationType="slide">
        <View style={{ flex: 1, backgroundColor: "#000" }}>
          {permission?.granted ? (
            <CameraView
              style={{ flex: 1 }}
              barcodeScannerSettings={{
                barcodeTypes:
                  scanner === "qr"
                    ? ["qr"]
                    : ["ean13", "ean8", "upc_a", "upc_e", "code128", "code39", "qr"],
              }}
              onBarcodeScanned={
                scannedOnce
                  ? undefined
                  : ({ data }) => {
                      setScannedOnce(true);
                      if (scanner === "barcode") setForm((f) => ({ ...f, barcode: data }));
                      else setForm((f) => ({ ...f, qrCode: data }));
                      void runLookup(scanner!, data);
                    }
              }
            />
          ) : (
            <View style={{ flex: 1, alignItems: "center", justifyContent: "center" }}>
              <Pressable testID="auto-add-product-42f2918c" onPress={() => void requestPermission()}>
                <Text style={{ color: "#fff" }}>{t("autoparts_cameraDenied") || "Allow camera"}</Text>
              </Pressable>
            </View>
          )}
          <Pressable testID="auto-add-product-29ddf9bd"
            style={styles.closeScanner}
            onPress={() => {
              setScanner(null);
              setScannedOnce(false);
            }}
          >
            <Text style={styles.darkBtnText}>{t("common_cancel") || "Cancel"}</Text>
          </Pressable>
        </View>
      </Modal>
    </AutopartsShell>
  );
}

const styles = StyleSheet.create({
  label: { fontSize: 12, fontWeight: "800", color: T.muted, marginTop: 12, marginBottom: 6 },
  hint: { fontSize: 11, color: T.muted, marginBottom: 8, lineHeight: 15 },
  input: {
    backgroundColor: T.white,
    borderWidth: 1,
    borderColor: T.border,
    borderRadius: 12,
    paddingHorizontal: 12,
    paddingVertical: 12,
    color: T.ink,
    marginBottom: 4,
  },
  box: {
    backgroundColor: T.white,
    borderWidth: 1,
    borderColor: T.border,
    borderRadius: 12,
    padding: 12,
  },
  boxText: { color: T.ink, fontWeight: "700" },
  link: { color: T.greenSoft, fontWeight: "800", marginTop: 8 },
  row: { flexDirection: "row", gap: 8, alignItems: "center", marginTop: 8 },
  rowWrap: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  thumbWrap: { width: 72, height: 72, borderRadius: 12, overflow: "hidden", backgroundColor: T.blushSoft },
  thumb: { width: "100%", height: "100%" },
  thumbRemove: {
    position: "absolute",
    top: 4,
    right: 4,
    backgroundColor: "rgba(0,0,0,0.55)",
    borderRadius: 10,
    padding: 3,
  },
  darkBtn: {
    flexDirection: "row",
    gap: 6,
    alignItems: "center",
    backgroundColor: T.green,
    borderRadius: 12,
    paddingHorizontal: 12,
    paddingVertical: 10,
  },
  accentBtn: {
    flexDirection: "row",
    gap: 6,
    alignItems: "center",
    backgroundColor: T.greenSoft,
    borderRadius: 12,
    paddingHorizontal: 12,
    paddingVertical: 10,
  },
  outlineBtn: {
    flexDirection: "row",
    gap: 6,
    alignItems: "center",
    backgroundColor: T.white,
    borderWidth: 1,
    borderColor: T.border,
    borderRadius: 12,
    paddingHorizontal: 12,
    paddingVertical: 10,
  },
  darkBtnText: { color: "#fff", fontWeight: "800", fontSize: 12 },
  outlineBtnText: { color: T.green, fontWeight: "800", fontSize: 12 },
  chip: {
    borderRadius: 999,
    borderWidth: 1,
    borderColor: T.border,
    backgroundColor: T.white,
    paddingHorizontal: 10,
    paddingVertical: 7,
  },
  chipActive: { backgroundColor: T.green, borderColor: T.green },
  chipText: { fontSize: 11, fontWeight: "700", color: T.ink },
  chipTextActive: { color: "#fff" },
  progress: { marginTop: 6, color: T.greenSoft, fontSize: 12, fontWeight: "700" },
  notice: {
    backgroundColor: "#E8F5EE",
    color: T.green,
    padding: 10,
    borderRadius: 12,
    fontSize: 12,
    fontWeight: "600",
    marginBottom: 8,
  },
  err: { color: "#B91C1C", marginTop: 10, fontWeight: "700" },
  previewBtn: {
    marginTop: 16,
    backgroundColor: T.orange,
    borderRadius: 14,
    paddingVertical: 14,
    alignItems: "center",
  },
  previewBtnText: { color: "#fff", fontWeight: "900" },
  modalScrim: { flex: 1, backgroundColor: "rgba(0,0,0,0.5)", justifyContent: "flex-end" },
  modalCard: {
    backgroundColor: T.white,
    borderTopLeftRadius: 20,
    borderTopRightRadius: 20,
    padding: 16,
    gap: 8,
  },
  modalTitle: { fontSize: 18, fontWeight: "900", color: T.ink },
  previewImage: { width: "100%", height: 180, borderRadius: 14, backgroundColor: T.blushSoft },
  modalProduct: { fontSize: 16, fontWeight: "800", color: T.ink },
  modalMeta: { fontSize: 13, fontWeight: "700", color: T.greenSoft },
  publishBtn: {
    backgroundColor: T.green,
    borderRadius: 12,
    paddingVertical: 12,
    alignItems: "center",
  },
  closeScanner: {
    position: "absolute",
    bottom: 40,
    alignSelf: "center",
    backgroundColor: T.green,
    paddingHorizontal: 20,
    paddingVertical: 12,
    borderRadius: 999,
  },
});
