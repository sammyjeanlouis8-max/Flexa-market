import { catalogText } from "../../../../../../../lib/wholesale/catalog";
import { canAccessWholesaleAdmin } from "@/lib/wholesaleAccess";
import { WHOLESALE_PACKAGING_TYPES } from "@/lib/wholesalePackaging";
import { wholesaleUnitLabel } from "@/lib/wholesaleHomeLayout";
import { MarketplaceDynamicForm } from "@/components/marketplace/MarketplaceDynamicForm";
import { useLocalSearchParams, useRouter } from "expo-router";
import React, { useCallback, useEffect, useState } from "react";
import {
  ActivityIndicator, Alert,
  Pressable,
  StyleSheet,
  Switch,
  Text,
  TextInput,
  View,
} from "react-native";
import { Feather } from "@expo/vector-icons";
import { NativePhotoField } from "@/components/media/NativePhotoField";
import { WholesaleGate } from "@/components/wholesale/WholesaleGate";
import { useLanguage } from "@/context/LanguageContext";
import { WholesaleShell } from "@/components/wholesale/WholesaleShell";
import { useAuth } from "@/context/AuthContext";
import { uploadLocalFile } from "@/lib/mediaUpload";
import { presentVideoSourceMenu } from "@/lib/nativePhotoPicker";
import {
  fetchWarehouses,
  fetchWholesaleProduct,
  patchWholesaleProduct,
  type WholesaleWarehouse,
} from "@/lib/wholesaleApi";
import { WHOLESALE_CATEGORIES, findWholesaleCategory } from "@/lib/wholesaleTaxonomy";
import { wholesaleTheme as T } from "@/lib/wholesaleTheme";
import { useScreenText } from "@/hooks/useScreenText";

export default function EditProductScreen() {
  const tr = useScreenText();
  const { t, lang } = useLanguage();
  const copy = catalogText(lang);
  const { id } = useLocalSearchParams<{ id: string }>();
  const productId = Number(id);
  const { token,user } = useAuth();
  const admin=canAccessWholesaleAdmin(user);
  const router = useRouter();
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [warehouses, setWarehouses] = useState<WholesaleWarehouse[]>([]);
  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [unitPrice, setUnitPrice] = useState("");
  const [currency, setCurrency] = useState("USD");
  const [minOrderQty, setMinOrderQty] = useState("");
  const [pack,setPack] = useState("");
  const [items,setItems] = useState("");
  const [step,setStep] = useState("");
  const [stockQuantity, setStockQuantity] = useState("0");
  const [attributes, setAttributes] = useState<Record<string, unknown>>({});
  const [category, setCategory] = useState("");
  const [subcategory, setSubcategory] = useState("");
  const [sku, setSku] = useState("");
  const [status, setStatus] = useState("draft");
  const [warehouseId, setWarehouseId] = useState<number | null>(null);
  const [images, setImages] = useState<string[]>([]);
  const [videos, setVideos] = useState<string[]>([]);
  const [featured, setFeatured] = useState(false);
  const [offersLocalDelivery, setOffersLocalDelivery] = useState(false);
  const [offersWarehousePickup, setOffersWarehousePickup] = useState(true);

  const load = useCallback(async () => {
    if (!token || !Number.isFinite(productId)) return;
    setLoading(true);
    setError(null);
    try {
      const [product, wh] = await Promise.all([
        fetchWholesaleProduct(productId, { token,admin }),
        fetchWarehouses({ mine: true, limit: 50 }, { token }),
      ]);
      setTitle(product.title);
      setDescription(product.description || "");
      setUnitPrice(String(product.unitPrice));
      setCurrency(product.currency || "USD");
      setMinOrderQty(String(product.minOrderQty));
      setPack(product.wholesaleUnitType);
      setStep(String(product.quantityIncrement || 1));
      setItems(String(product.itemsPerPackage || 1));
      setStockQuantity(String(product.stockQuantity));
      setAttributes((product as {categoryAttributes?: Record<string, unknown>}).categoryAttributes ?? {});
      const catRaw = String(product.category || "");
      const matched = findWholesaleCategory(catRaw.split(">")[0].trim());
      setCategory(matched?.slug || catRaw);
      setSubcategory(String((product as { subcategory?: string }).subcategory || catRaw.split(">")[1]?.trim() || ""));
      setSku(product.sku || "");
      setStatus(product.status);
      setWarehouseId(product.warehouseId);
      setImages(product.images || []);
      setVideos(product.videos || []);
      setFeatured(!!product.featured);
      setOffersLocalDelivery(!!product.offersLocalDelivery);
      setOffersWarehousePickup(product.offersWarehousePickup !== false);
      setWarehouses(wh);
    } catch (e: any) {
      setError(e?.message || tr("Could not load. Try again."));
    } finally {
      setLoading(false);
    }
  }, [token, productId, admin]);

  useEffect(() => { void load(); }, [load]);

  const pickVideo = async () => {
    if (!token) return;
    const picked = await presentVideoSourceMenu({
      videoMaxDuration: 60,
      copy: {
        title: tr("Add video"),
        gallery: "Choose Video",
        camera: "Record Video",
        cancel: "Cancel",
      },
    });
    if (!picked[0]) return;
    const up = await uploadLocalFile(picked[0].localUri, {
      token,
      contentType: picked[0].mimeType || "video/mp4",
      fileName: picked[0].fileName || `video-${Date.now()}.mp4`,
    });
    setVideos((prev) => [...prev, up.url].slice(0, 4));
  };

  const save = async (nextStatus?: string) => {
    if (!token) return;
    const publishStatus = nextStatus || status;
    if (publishStatus === "active" && images.length < 1) {
      setError(tr("At least one valid product photo is required to publish (videos do not count)."));
      return;
    }
    setSaving(true);
    setError(null);
    try {
      await patchWholesaleProduct(
        productId,
        {
          title: title.trim(),
          description: description.trim(),
          unitPrice: Number(unitPrice),
          currency,
          minOrderQty: Number(minOrderQty),
          stockQuantity: Number(stockQuantity),
          wholesaleUnitType: pack,
          itemsPerPackage: Number(items),
          quantityIncrement: Number(step),
          categoryAttributes: attributes,
          category: category.trim() || null,
          subcategory: subcategory.trim() || null,
          sku: sku.trim() || null,
          warehouseId,
          images,
          videos,
          featured,
          offersLocalDelivery,
          offersWarehousePickup,
          status: publishStatus,
        },
        { token },
      );
      router.back();
    } catch (e: any) {
      if (Number(e?.status) === 409 && publishStatus === "archived") {
        setError(
          e.message ||
            tr("This product could not be fully deleted (linked orders). It may already be hidden from the catalog."),
        );
        await load();
        return;
      }
      setError(e?.message || tr("Save failed"));
    } finally {
      setSaving(false);
    }
  };

  const selectedCategory = findWholesaleCategory(category);

  const verified = warehouses.filter((w) => w.verificationStatus === "verified" && w.isActive);

  return (
    <WholesaleGate>
      <WholesaleShell
        title={t("wholesale_titleEditProduct") || "Edit product"}
        subtitle={t("wholesale_subtitleEditProduct") || "Photos required to publish · videos optional"}
        showHeaderSell={false}
        backHref="/wholesale/seller"
      >
        {loading ? (
          <ActivityIndicator color={T.accent} />
        ) : (
          <View style={styles.form}>
            {error ? <Text style={styles.error}>{error}</Text> : null}
            <NativePhotoField
              token={token}
              value={images}
              onChange={setImages}
              max={8}
              multiple
              required
              label={t("wholesale_formProductPhotos")}
              addLabel="Photo Picker"
              testID="wholesale-edit-photos"
            />
            <Text style={styles.label}>{t("wholesale_formVideos")}</Text>
            <View style={styles.mediaRow}>
              {videos.map((url) => (
                <View key={url} style={[styles.thumb, styles.videoThumb]}>
                  <Feather name="video" size={18} color={T.white} />
                </View>
              ))}
              <Pressable accessibilityRole="button" accessibilityLabel={tr("Add video")} testID="auto-edit-639a3aa2" style={styles.add} onPress={() => void pickVideo()}>
                <Feather name="video" size={18} color={T.forest} />
              </Pressable>
            </View>
            <Field label={t("wholesale_formTitle")} value={title} onChange={setTitle} />
            <Field
              label={t("wholesale_formDescription")}
              value={description}
              onChange={setDescription}
              multiline
            />
            <Field
              label={t("wholesale_formUnitPrice")}
              value={unitPrice}
              onChange={setUnitPrice}
              keyboard="decimal-pad"
            />
            <Field label={t("wholesale_formCurrency")} value={currency} onChange={setCurrency} />
            <Text style={styles.label}>{t("wholesale_formWholesalePackagingType")}</Text>
            <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 6 }}>
              {WHOLESALE_PACKAGING_TYPES.map((value) => (
                <Pressable
                  key={value}
                  accessibilityRole="button"
                  accessibilityState={{ selected: pack === value }}
                  onPress={() => setPack(value)}
                  style={[styles.wh, pack === value && styles.whOn]}
                >
                  <Text>{wholesaleUnitLabel(value, t, 1) || value}</Text>
                </Pressable>
              ))}
            </View>
            <Field
              label={t("wholesale_formItemsPerPackage")}
              value={items}
              onChange={setItems}
              keyboard="number-pad"
            />
            <Field
              label={t("wholesale_formQtyIncrement")}
              value={step}
              onChange={setStep}
              keyboard="number-pad"
            />
            <Field
              label={t("wholesale_formMinOrderQty")}
              value={minOrderQty}
              onChange={setMinOrderQty}
              keyboard="number-pad"
            />
            <Field
              label={t("wholesale_formStock")}
              value={stockQuantity}
              onChange={setStockQuantity}
              keyboard="number-pad"
            />
            <Text style={styles.label}>{t("wholesale_formB2BCategory")}</Text>
            <View style={styles.chipRow}>
              {WHOLESALE_CATEGORIES.map((c) => {
                const on = category === c.slug || category === c.name;
                return (
                  <Pressable
                    key={c.slug}
                    testID={`wholesale-edit-category-${c.slug}`}
                    style={[styles.chip, on && styles.chipOn]}
                    onPress={() => {
                      if (on) return;
                      setAttributes({});
                      setCategory(c.slug);
                      setSubcategory("");
                    }}
                  >
                    <Text style={[styles.chipText, on && styles.chipTextOn]} numberOfLines={1}>
                      {copy(c.slug)}
                    </Text>
                  </Pressable>
                );
              })}
            </View>
            {selectedCategory ? (
              <>
                <Text style={styles.label}>{t("wholesale_formSubcategoryOptional")}</Text>
                <View style={styles.chipRow}>
                  {selectedCategory.subcategories.map((s) => {
                    const on = subcategory === s;
                    return (
                      <Pressable
                        key={s}
                        testID={`wholesale-edit-subcategory-${s}`}
                        style={[styles.chip, on && styles.chipOn]}
                        onPress={() => setSubcategory(on ? "" : s)}
                      >
                        <Text style={[styles.chipText, on && styles.chipTextOn]}>{s}</Text>
                      </Pressable>
                    );
                  })}
                </View>
              </>
            ) : null}
            {selectedCategory && (
              <MarketplaceDynamicForm
                module="wholesale"
                categorySlug={selectedCategory.slug}
                purpose="publish"
                values={attributes}
                onChange={setAttributes}
              />
            )}
            <Field label="SKU" value={sku} onChange={setSku} />
            <Text style={styles.label}>{t("wholesale_formWarehouse")}</Text>
            {verified.map((w) => (
              <Pressable
                testID="auto-edit-3ea8bf96"
                key={w.id}
                style={[styles.wh, warehouseId === w.id && styles.whOn]}
                onPress={() => setWarehouseId(w.id)}
              >
                <Text style={styles.whText}>
                  {w.name} · {w.city}, {w.country}
                </Text>
              </Pressable>
            ))}
            <View style={styles.switchRow}>
              <Text style={styles.label}>{t("wholesale_formFeatured")}</Text>
              <Switch value={featured} onValueChange={setFeatured} />
            </View>
            <View style={styles.switchRow}>
              <Text style={styles.label}>{t("wholesale_formLocalDelivery")}</Text>
              <Switch value={offersLocalDelivery} onValueChange={setOffersLocalDelivery} />
            </View>
            <View style={styles.switchRow}>
              <Text style={styles.label}>{t("wholesale_formWarehousePickup")}</Text>
              <Switch value={offersWarehousePickup} onValueChange={setOffersWarehousePickup} />
            </View>
            <Pressable
              testID="auto-edit-d50d92ba"
              style={styles.btn}
              onPress={() => void save("draft")}
              disabled={saving}
            >
              <Text style={styles.btnText}>{t("wholesale_formSaveDraft")}</Text>
            </Pressable>
            <Pressable
              testID="auto-edit-ab8466dd"
              style={[styles.btn, styles.btnPrimary]}
              onPress={() => void save("active")}
              disabled={saving}
            >
              <Text style={styles.btnText}>{t("wholesale_formPublish")}</Text>
            </Pressable>
            <Pressable
              testID="auto-edit-f525011c"
              style={[styles.btn, { backgroundColor: "#FEE2E2" }]}
              onPress={() =>
                Alert.alert(title, copy("confirm"), [
                  { text: copy("cancel"), style: "cancel" },
                  { text: copy("remove"), style: "destructive", onPress: () => void save("archived") },
                ])
              }
              disabled={saving}
            >
              <Text style={[styles.btnText, { color: "#B91C1C" }]}>{copy("remove")}</Text>
            </Pressable>
          </View>
        )}
      </WholesaleShell>
    </WholesaleGate>
  );
}

function Field({
  label,
  value,
  onChange,
  multiline,
  keyboard,
}: {
  label: string;
  value: string;
  onChange: (v: string) => void;
  multiline?: boolean;
  keyboard?: any;
}) {
  return (
    <View style={{ gap: 4 }}>
      <Text style={styles.label}>{label}</Text>
      <TextInput
        value={value}
        onChangeText={onChange}
        multiline={multiline}
        keyboardType={keyboard}
        placeholderTextColor={T.muted}
        style={[styles.input, multiline && { minHeight: 80, textAlignVertical: "top" }]}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  form: { gap: 10 },
  label: { fontSize: 12, fontWeight: "800", color: T.muted, textTransform: "uppercase" },
  chipRow: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  chip: {
    minHeight: 44, justifyContent: "center",
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: T.line,
    borderRadius: 999,
    paddingHorizontal: 12,
    paddingVertical: 8,
    backgroundColor: T.white,
  },
  chipOn: { backgroundColor: T.forest, borderColor: T.forest },
  chipText: { fontSize: 12, fontWeight: "700", color: T.ink },
  chipTextOn: { color: "#fff" },
  input: {
    minHeight: 46,
    backgroundColor: T.white,
    borderRadius: 10,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: T.line,
    paddingHorizontal: 12,
    paddingVertical: 10,
    color: T.ink,
  },
  mediaRow: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  thumb: { width: 64, height: 64, borderRadius: 10, backgroundColor: T.mint },
  videoThumb: { alignItems: "center", justifyContent: "center", backgroundColor: T.forest },
  add: {
    width: 64,
    height: 64,
    borderRadius: 10,
    borderWidth: 1,
    borderStyle: "dashed",
    borderColor: T.line,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: T.white,
  },
  wh: {
    backgroundColor: T.white,
    borderRadius: 10,
    padding: 12,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: T.line,
  },
  whOn: { borderColor: T.accent, backgroundColor: T.accentSoft },
  whText: { color: T.ink, fontWeight: "600" },
  switchRow: { flexDirection: "row", justifyContent: "space-between", alignItems: "center" },
  btn: {
    backgroundColor: T.forest,
    borderRadius: 12,
    paddingVertical: 14,
    alignItems: "center",
  },
  btnPrimary: { backgroundColor: T.accent },
  btnText: { color: T.white, fontWeight: "800" },
  error: { color: T.danger, fontWeight: "700" },
});
