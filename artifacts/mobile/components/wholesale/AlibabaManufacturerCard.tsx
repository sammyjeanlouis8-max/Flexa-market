import { Feather } from "@expo/vector-icons";
import { Image } from "expo-image";
import { useRouter } from "expo-router";
import React, { memo, useState } from "react";
import { ActivityIndicator, Alert, Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import { useAuth } from "@/context/AuthContext";
import { useLanguage } from "@/context/LanguageContext";
import { startWholesaleChat, type WholesaleProduct } from "@/lib/wholesaleApi";
import {
  formatWholesaleMoney,
  WHOLESALE_UI,
  wholesaleUnitLabel,
} from "@/lib/wholesaleHomeLayout";
import { wholesaleTheme as T } from "@/lib/wholesaleTheme";

export type NativeManufacturer = {
  sellerId: number;
  name: string;
  avatar: string | null;
  verified: boolean;
  city: string | null;
  country: string | null;
  warehouseName: string | null;
  productCount: number;
  products: WholesaleProduct[];
};

export function groupNativeManufacturers(products: WholesaleProduct[]): NativeManufacturer[] {
  const map = new Map<number, NativeManufacturer>();
  for (const p of products) {
    if (!p.sellerId) continue;
    let row = map.get(p.sellerId);
    if (!row) {
      row = {
        sellerId: p.sellerId,
        name: p.sellerName || p.warehouseName || `Supplier #${p.sellerId}`,
        avatar: p.sellerAvatar || p.warehouse?.logoUrl || null,
        verified: p.warehouse?.verificationStatus === "verified",
        city: p.warehouseCity || p.city,
        country: p.country,
        warehouseName: p.warehouseName,
        productCount: 0,
        products: [],
      };
      map.set(p.sellerId, row);
    }
    row.productCount += 1;
    if (p.warehouse?.verificationStatus === "verified") row.verified = true;
    if (!row.avatar && (p.sellerAvatar || p.warehouse?.logoUrl)) {
      row.avatar = p.sellerAvatar || p.warehouse?.logoUrl || null;
    }
    if (row.products.length < 4) row.products.push(p);
  }
  return Array.from(map.values()).sort((a, b) => b.productCount - a.productCount);
}

function SupplierCardInner({ item }: { item: NativeManufacturer }) {
  const router = useRouter();
  const { t } = useLanguage();
  const { token, user } = useAuth();
  const location = [item.city, item.country].filter(Boolean).join(", ");
  const isOwner = user?.id != null && user.id === item.sellerId;
  const [busy, setBusy] = useState(false);
  const previews = item.products.slice(0, 4);

  const openStore = () => router.push(`/wholesale/stores/${item.sellerId}` as any);

  const contact = async () => {
    if (isOwner) {
      router.push("/wholesale/seller" as any);
      return;
    }
    if (!token) {
      router.push("/login" as any);
      return;
    }
    const first = item.products[0];
    if (!first || busy) return;
    setBusy(true);
    try {
      const conv = await startWholesaleChat(
        {
          sellerId: item.sellerId,
          productId: first.id,
          productTitle: first.title,
        },
        { token },
      );
      router.push(`/chat/${conv.id}` as any);
    } catch {
      Alert.alert(t("wholesale.home.contactSupplier"), t("wholesale_chatError"));
    } finally {
      setBusy(false);
    }
  };

  return (
    <View style={styles.supplierCard} testID={`alibaba-maker-${item.sellerId}`}>
      <Pressable style={styles.supplierHeader} onPress={openStore} accessibilityRole="button">
        <View style={styles.logo}>
          {item.avatar ? (
            <Image source={{ uri: item.avatar }} style={styles.logoImg} contentFit="cover" />
          ) : (
            <Feather name="home" size={18} color={T.muted} />
          )}
        </View>
        <View style={{ flex: 1, minWidth: 0 }}>
          <Text style={styles.name} numberOfLines={1}>
            {item.name}
          </Text>
          {item.verified ? (
            <View style={styles.verified}>
              <Feather name="check-circle" size={12} color={T.verified} />
              <Text style={styles.verifiedText}>{t("wholesale.home.verified") || t("wholesale_verified") || "Verified"}</Text>
            </View>
          ) : null}
          {location ? (
            <Text style={styles.meta} numberOfLines={1}>
              {location}
            </Text>
          ) : null}
          {item.productCount > 0 ? (
            <Text style={styles.meta} numberOfLines={1}>
              {item.productCount} {t("wholesale.home.productCount") || "products"}
            </Text>
          ) : null}
        </View>
        <Feather name="chevron-right" size={18} color={T.muted} />
      </Pressable>

      {previews.length > 0 ? (
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={[styles.previewRow, previews.length === 1 && { flex: 1 }]}
        >
          {previews.map((p) => (
            <Pressable
              key={p.id}
              style={[styles.supplierPreview, previews.length === 1 && styles.singlePreview]}
              onPress={() => router.push(`/wholesale/products/${p.id}` as any)}
              testID={`wholesale-supplier-preview-${p.id}`}
            >
              <View style={[styles.supplierPreviewImage, previews.length === 1 && { width: 88 }]}>
                {p.images?.[0] ? (
                  <Image
                    source={{ uri: p.images[0] }}
                    style={styles.previewImg}
                    contentFit="contain"
                  />
                ) : (
                  <View style={styles.previewFallback}>
                    <Feather name="package" size={18} color={T.muted} />
                  </View>
                )}
              </View>
              <View style={{ flexShrink: 1, paddingVertical: 6 }}>
                <Text style={styles.previewTitle} numberOfLines={2}>{p.title}</Text>
                <Text style={styles.previewPrice} numberOfLines={1}>
                  {formatWholesaleMoney(p.unitPrice, p.currency)}
                </Text>
                {Number.isFinite(p.minOrderQty) && p.minOrderQty > 0 ? (
                  <Text style={styles.previewMoq} numberOfLines={2}>
                    {t("wholesale.home.minimumOrder") || "Min."} {p.minOrderQty}{" "}
                    {wholesaleUnitLabel(p.wholesaleUnitType, t, p.minOrderQty)}
                  </Text>
                ) : null}
              </View>
            </Pressable>
          ))}
        </ScrollView>
      ) : null}

      <View style={styles.supplierActions}>
        <Pressable style={styles.actionBtn} onPress={openStore} testID={`wholesale-view-products-${item.sellerId}`}>
          <Text style={styles.actionText}>{t("wholesale.home.viewProducts") || "View products"}</Text>
        </Pressable>
        {isOwner || previews.length > 0 ? (
          <Pressable
            style={[styles.actionBtn, styles.actionPrimary]}
            disabled={busy}
            accessibilityRole="button"
            onPress={() => void contact()}
            testID={`wholesale-contact-supplier-${item.sellerId}`}
          >
            {busy ? <ActivityIndicator color={T.white} /> : (
              <>
                <Feather name={isOwner ? "home" : "message-circle"} size={16} color={T.white} />
                <Text style={styles.actionPrimaryText}>
                  {isOwner
                    ? t("wholesale_sellerCenter") || "Seller Center"
                    : t("wholesale.home.contactSupplier") || "Contact supplier"}
                </Text>
              </>
            )}
          </Pressable>
        ) : null}
      </View>
    </View>
  );
}

export const AlibabaManufacturerCard = memo(SupplierCardInner);

const styles = StyleSheet.create({
  supplierCard: {
    padding: 12,
    borderRadius: 16,
    backgroundColor: T.white,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: T.line,
  },
  supplierHeader: { flexDirection: "row", gap: 10, alignItems: "center" },
  logo: {
    width: WHOLESALE_UI.supplierLogoSize,
    height: WHOLESALE_UI.supplierLogoSize,
    borderRadius: 8,
    backgroundColor: "#F5F5F5",
    alignItems: "center",
    justifyContent: "center",
    overflow: "hidden",
  },
  logoImg: { width: "100%", height: "100%" },
  name: { fontSize: 16, fontWeight: "800", color: T.ink },
  verified: { flexDirection: "row", alignItems: "center", gap: 4, marginTop: 2 },
  verifiedText: { fontSize: 11, fontWeight: "700", color: T.verified },
  meta: { marginTop: 2, fontSize: WHOLESALE_UI.metadataFontSize, color: T.muted },
  previewRow: { paddingTop: 10, paddingBottom: 4 },
  supplierPreview: {
    width: 132,
    maxWidth: WHOLESALE_UI.supplierPreviewMaxWidth,
    borderRadius: 10,
    overflow: "hidden",
    marginRight: 10,
    backgroundColor: "#F5F5F5",
  },
  singlePreview: { width: "100%", maxWidth: "100%", flexDirection: "row", alignItems: "center", marginRight: 0 },
  previewTitle: { paddingHorizontal: 6, fontSize: 13, fontWeight: "600", color: T.ink },
  supplierPreviewImage: {
    width: "100%",
    aspectRatio: WHOLESALE_UI.imageAspectRatio,
    maxHeight: WHOLESALE_UI.supplierPreviewMaxHeight,
    backgroundColor: "#F5F5F5",
    overflow: "hidden",
  },
  previewImg: { width: "100%", height: "100%" },
  previewFallback: { flex: 1, alignItems: "center", justifyContent: "center" },
  previewPrice: {
    paddingHorizontal: 6,
    paddingTop: 6,
    fontSize: 12,
    fontWeight: "800",
    color: T.ink,
  },
  previewMoq: {
    paddingHorizontal: 6,
    paddingBottom: 6,
    fontSize: 11,
    color: T.muted,
  },
  supplierActions: { flexDirection: "row", gap: 8, marginTop: 8 },
  actionBtn: {
    flex: 1,
    minHeight: WHOLESALE_UI.touchTargetMin,
    borderRadius: 10,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: T.line,
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: 8,
  },
  actionPrimary: { flexDirection: "row", gap: 6, backgroundColor: T.forest, borderColor: T.forest },
  actionText: { textAlign: "center", fontSize: 12, fontWeight: "800", color: T.forest },
  actionPrimaryText: { flexShrink: 1, textAlign: "center", fontSize: 12, fontWeight: "800", color: T.white },
});
