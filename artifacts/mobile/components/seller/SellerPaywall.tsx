/**
 * Compact native seller paywall — Market quota or professional module gates.
 * Keeps draft intact when dismissed or purchase fails (caller owns draft state).
 */
import { Feather } from "@expo/vector-icons";
import React, { useMemo } from "react";
import { SubscriptionDisclosure } from "./SubscriptionDisclosure";
import { ActivityIndicator, Modal, Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useLanguage } from "@/context/LanguageContext";
import {
  NATIVE_CATALOG,
  marketUpgradeEligible,
  moduleUpgradeEligible,
  type NativePaidPlanId,
} from "@/lib/sellerPlanIds";
import type { StoreProductInfo } from "@/lib/revenueCat";

const FOREST = "#146C43";

type Props = {
  visible: boolean;
  reason: "market_limit" | "seller_module";
  listingLimit?: number;
  products: Partial<Record<NativePaidPlanId, StoreProductInfo>>;
  busy?: boolean;
  pending?: boolean;
  canPurchase?: boolean;
  blockingProvider?: string | null;
  onClose: () => void;
  onSelect: (planId: NativePaidPlanId) => void;
  onOpenFullPlans?: () => void;
};

export function SellerPaywall({
  visible,
  reason,
  listingLimit = 3,
  products,
  busy,
  pending,
  canPurchase = true,
  blockingProvider,
  onClose,
  onSelect,
  onOpenFullPlans,
}: Props) {
  const { t } = useLanguage();
  const insets = useSafeAreaInsets();
  const eligible = useMemo(
    () => (reason === "seller_module" ? moduleUpgradeEligible() : marketUpgradeEligible(listingLimit)),
    [reason, listingLimit],
  );

  return (
    <Modal visible={visible} animationType="slide" transparent onRequestClose={onClose}>
      <View style={styles.backdrop}>
        <ScrollView style={styles.sheet} contentContainerStyle={{ paddingBottom: insets.bottom + 16 }}>
          <View style={styles.handle} />
          <Text style={styles.title}>
            {reason === "seller_module"
              ? t("sellerPaywall_moduleTitle") || "Seller module locked"
              : t("sellerPaywall_limitTitle") || "Listing limit reached"}
          </Text>
          <Text style={styles.body}>
            {reason === "seller_module"
              ? t("sellerPaywall_moduleBody") ||
                "Business or Professional unlocks Restaurant, Beauty, Wholesale, Services, and Auto Parts seller tools."
              : (t("sellerPaywall_limitBody") || "You reached {{limit}} active Market listings. Choose Basic (15) or Professional (100).").replace(
                  "{{limit}}",
                  String(listingLimit),
                )}
          </Text>

          {!canPurchase && blockingProvider ? (
            <Text style={styles.warn}>
              {(t("sellerPaywall_alreadySubscribed") ||
                "You already have an active subscription ({{provider}}). Manage it instead of buying again.").replace(
                "{{provider}}",
                blockingProvider,
              )}
            </Text>
          ) : null}

          {pending ? (
            <View style={styles.pendingRow}>
              <ActivityIndicator color={FOREST} />
              <Text style={styles.pendingText}>
                {t("sellerPaywall_pending") || "Purchase received. Confirming with Flexa…"}
              </Text>
            </View>
          ) : null}

          <SubscriptionDisclosure onNavigate={onClose} />
          {eligible.map((id) => {
            const meta = NATIVE_CATALOG.find((p) => p.id === id)!;
            const store = products[id];
            const disabled = busy || pending || !canPurchase || !store;
            return (
              <Pressable
                key={id}
                testID={`seller-paywall-buy-${id}`}
                style={[styles.cta, disabled && styles.ctaDisabled]}
                disabled={disabled}
                onPress={() => onSelect(id)}
              >
                <Text style={styles.ctaTitle}>
                  {t(meta.nameKey) || meta.id}
                  {store ? ` · ${store.priceString}/${t("sub_mo")}` : ""}
                </Text>
                <Text style={styles.ctaSub}>
                  {meta.modules
                    ? t("sellerPaywall_withModules") || "Market + professional modules"
                    : (t("sellerPaywall_listingsOnly") || "Up to {{n}} Market listings").replace(
                        "{{n}}",
                        String(meta.marketLimit),
                      )}
                </Text>
                {!store ? (
                  <Text style={styles.unavailable}>
                    {t("sellerPaywall_unavailable") || "Unavailable in the store right now"}
                  </Text>
                ) : null}
              </Pressable>
            );
          })}

          <Pressable onPress={onClose} style={styles.close} testID="seller-paywall-close">
            <Text style={styles.closeText}>{t("sellerPaywall_keepDraft") || "Keep my draft"}</Text>
          </Pressable>
          {onOpenFullPlans ? (
            <Pressable onPress={onOpenFullPlans} style={styles.link}>
              <Feather name="layers" size={14} color={FOREST} />
              <Text style={styles.linkText}>{t("sellerPaywall_seeAll") || "See all plans"}</Text>
            </Pressable>
          ) : null}
        </ScrollView>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: { flex: 1, backgroundColor: "rgba(15,23,42,0.45)", justifyContent: "flex-end" },
  sheet: {
    maxHeight: "90%",
    flexGrow: 0,
    backgroundColor: "#fff",
    borderTopLeftRadius: 18,
    borderTopRightRadius: 18,
    paddingHorizontal: 16,
    paddingTop: 10,
  },
  handle: {
    alignSelf: "center",
    width: 40,
    height: 4,
    borderRadius: 2,
    backgroundColor: "#CBD5E1",
    marginBottom: 12,
  },
  title: { fontSize: 18, fontWeight: "800", color: "#0F172A" },
  body: { marginTop: 6, fontSize: 13, lineHeight: 18, color: "#475569" },
  warn: {
    marginTop: 10,
    fontSize: 12,
    color: "#92400E",
    backgroundColor: "#FFFBEB",
    padding: 10,
    borderRadius: 10,
  },
  pendingRow: { flexDirection: "row", alignItems: "center", gap: 8, marginTop: 12 },
  pendingText: { color: FOREST, fontWeight: "700", fontSize: 13, flex: 1 },
  cta: {
    marginTop: 12,
    backgroundColor: FOREST,
    borderRadius: 12,
    paddingVertical: 12,
    paddingHorizontal: 14,
  },
  ctaDisabled: { opacity: 0.55 },
  ctaTitle: { color: "#fff", fontWeight: "800", fontSize: 14 },
  ctaSub: { color: "rgba(255,255,255,0.9)", fontSize: 12, marginTop: 2 },
  unavailable: { color: "#FDE68A", fontSize: 11, marginTop: 4, fontWeight: "700" },
  close: { marginTop: 14, alignItems: "center", paddingVertical: 10 },
  closeText: { color: "#64748B", fontWeight: "700", fontSize: 13 },
  link: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 6,
    paddingVertical: 6,
  },
  linkText: { color: FOREST, fontWeight: "700", fontSize: 13 },
});
