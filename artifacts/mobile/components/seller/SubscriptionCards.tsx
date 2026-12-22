import { Feather, MaterialCommunityIcons } from "@expo/vector-icons";
import { LinearGradient } from "expo-linear-gradient";
import React from "react";
import { Image } from "expo-image";
import { Pressable, StyleSheet, Text, useWindowDimensions, View } from "react-native";
import { useLanguage } from "@/context/LanguageContext";
import type { NativeEntitlement } from "@/lib/subscriptionApi";
import {
  planDate,
  type CatalogPlan,
  type PlanAction,
  type StoreOffers,
  type sellerPlanView,
} from "@/lib/sellerSubscriptionView";

const GREEN = "#006943";
const INK = "#10121A";

function localizedZero(products: StoreOffers["products"], lang: string) {
  const currency = Object.values(products).find(p => p?.currencyCode)?.currencyCode;
  if (!currency || !/^[A-Z]{3}$/.test(currency)) return null;
  return new Intl.NumberFormat(lang === "ht" ? "fr-HT" : lang, {
    style: "currency", currency, minimumFractionDigits: 0, maximumFractionDigits: 0,
  }).format(0);
}

type CurrentProps = {
  account: NativeEntitlement;
  view: ReturnType<typeof sellerPlanView>;
  offers: StoreOffers;
  disabled: boolean;
  onManage: () => void;
};

export function CurrentSubscription({ account, view, offers, disabled, onManage }: CurrentProps) {
  const { lang, t } = useLanguage();
  const { width, fontScale } = useWindowDimensions();
  const { current, isFree, canManage } = view;
  const { displayName, marketListingLimit: limit, professionalModules, planId } = account.entitlement;
  const price = canManage && current && current.id !== "free" && offers.products[current.id]?.priceString;
  const date = planDate(account, lang);
  const showShop = width >= 355 && fontScale <= 1.25;
  const usage = limit === null ? t("sub_unlimited") : String(limit);
  const showUsage = account.activeMarketListings > 0 || limit === null;
  return (
    <LinearGradient
      colors={["#017449", "#005837"]}
      start={{ x: 0, y: 0 }} end={{ x: 0.95, y: 1 }}
      style={styles.hero}
      testID={`seller-plan-card-${planId}`}
    >
      <View style={styles.row}>
        <View style={styles.grow}>
          <View style={styles.badge} testID="subscription-current">
            <Feather name="check" size={15} color={GREEN} />
            <Text style={styles.badgeText}>{t("sub_currentPlan")}</Text>
          </View>
          <View style={styles.heroTitle}>
            <Text accessibilityRole="header" style={styles.heroName}>{current ? t(current.nameKey) : displayName}</Text>
            {!!price && <Text style={styles.heroPrice}>{price}/{t("sub_mo")}</Text>}
          </View>
          <Text style={styles.heroLimit}>
            {showUsage
              ? `${t("sub_marketUsage")} · ${account.activeMarketListings} / ${usage}`
              : t("sub_upToListings").replace("{{n}}", usage)}
          </Text>
          {professionalModules && <Text style={styles.heroInfo}>{t("sub_modulesIncluded")}</Text>}
          {account.status === "grace_period" && <Text style={styles.heroInfo}>{t("sub_grace")}</Text>}
          {date && (
            <View style={styles.date}>
              <Feather name="calendar" color="#FFF" size={16} />
              <Text style={styles.heroInfo}>{t(date.key)} {date.text}</Text>
            </View>
          )}
        </View>
        {showShop && (
          <View pointerEvents="none" style={styles.art}>
            <LinearGradient colors={["#FFFFFF24", "#FFFFFF00"]} style={styles.glow} />
            <Image source={require("../../assets/images/subscription-shop.webp")}
              style={styles.shop} contentFit="contain" accessible={false} />
          </View>
        )}
      </View>
      {canManage || isFree ? (
        <Pressable testID="subscription-manage" accessibilityRole="button" disabled={disabled}
          onPress={onManage} style={({ pressed }) => [styles.button, styles.manage, pressed && styles.pressed]}>
          <Text style={styles.manageText}>{t(isFree ? "sub_manageAll" : "sub_manage")}</Text>
          <Feather name="chevron-right" size={20} color={GREEN} />
        </Pressable>
      ) : (
        <Text style={styles.provider}>
          {t("sub_originalProvider")}{view.store ? ` (${view.store === "ios" ? "App Store" : "Google Play"})` : ""}
        </Text>
      )}
    </LinearGradient>
  );
}

const symbols = {
  free: ["box", "#05754E", "#D6FBEA"],
  native_basic: ["shopping-bag", "#087051", "#DCFAEF"],
  native_business: ["briefcase", "#0A5B9B", "#E1F0FF"],
  native_professional: ["crown", "#B47400", "#FFF6DF"],
} as const;

function Benefit({ label }: { label: string }) {
  return (
    <View style={styles.benefit}>
      <Feather name="check" size={16} color={GREEN} />
      <Text style={styles.description}>{label}</Text>
    </View>
  );
}

type OptionProps = {
  plan: CatalogPlan;
  action: PlanAction;
  products: StoreOffers["products"];
  disabled: boolean;
  onChoose: () => void;
};

export function SubscriptionOption({ plan, action, products, disabled, onChoose }: OptionProps) {
  const { lang, t } = useLanguage();
  const { width, fontScale } = useWindowDimensions();
  const [icon, color, backgroundColor] = symbols[plan.id];
  const free = plan.id === "free";
  const recommended = plan.id === "native_professional" && (action === "buy" || action === "manage");
  const name = t(plan.nameKey);
  const choice = t("sub_choose").replace("{{plan}}", name);
  const listings = t("sub_upToListings").replace("{{n}}", String(plan.marketLimit));
  const price = plan.id === "free" ? localizedZero(products, lang) : products[plan.id]?.priceString;
  const interactive = action === "buy" || action === "manage";
  const compact = width < 360 || fontScale > 1.2;
  return (
    <View style={[styles.card, recommended && styles.featured]} testID={`seller-plan-card-${plan.id}`}>
      {recommended && (
        <View style={[styles.badge, styles.recommend]}>
          <Text style={styles.badgeText}>{t("sub_recommended")}</Text>
        </View>
      )}
      <Pressable
        testID={interactive ? `subscription-${action}-${plan.id}` : undefined}
        accessibilityRole={interactive ? "button" : undefined}
        accessibilityLabel={interactive ? [choice, price && (free ? price : price + "/" + t("sub_mo")),
          listings, plan.modules && t("sub_modulesIncluded")].filter(Boolean).join(". ") : undefined}
        accessible={interactive}
        disabled={disabled || !interactive}
        onPress={onChoose}
        style={({ pressed }) => [styles.inner, pressed && styles.pressed]}
      >
        <View style={styles.row}>
          {!compact && (
            <View style={[styles.icon, { backgroundColor }]}>
              {icon === "crown" ? <MaterialCommunityIcons name="crown-outline" size={28} color={color} />
                : <Feather name={icon} size={23} color={color} />}
            </View>
          )}
          <View style={styles.grow}>
            <View style={styles.planTitle}>
              <Text style={styles.name}>{name}</Text>
              {!!price && <Text style={styles.price}>{price}{free ? "" : "/" + t("sub_mo")}</Text>}
            </View>
            {free ? <Text style={styles.description}>{listings}</Text> : <Benefit label={listings} />}
            {plan.modules && <Benefit label={t("sub_modulesIncluded")} />}
            {action === "unavailable" && <Text style={styles.unavailable}>{t("sellerPaywall_unavailable")}</Text>}
            {interactive && !free && !recommended && (
              <View style={styles.inlineAction}>
                <Text style={styles.choose}>{choice}</Text>
                <Feather name="arrow-right" color={GREEN} size={17} />
              </View>
            )}
          </View>
          {interactive && !recommended && !compact && <Feather name="chevron-right" size={18} color="#596270" style={styles.arrow} />}
          {free && interactive && compact && <Feather name="chevron-right" size={18} color={GREEN} />}
        </View>
        {recommended && <View style={styles.button}><Text style={styles.buttonText}>{choice}</Text></View>}
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  grow: { flex: 1, minWidth: 0 },
  row: { flexDirection: "row", gap: 10, alignItems: "flex-start" },
  hero: { padding: 17, borderRadius: 19, overflow: "hidden" },
  badge: { alignSelf: "flex-start", backgroundColor: "#CFFDE0", borderRadius: 18, flexDirection: "row",
    alignItems: "center", gap: 5, paddingHorizontal: 11, paddingVertical: 4 },
  badgeText: { color: "#055832", fontSize: 12, fontWeight: "800", flexShrink: 1 },
  heroTitle: { flexDirection: "row", alignItems: "baseline", flexWrap: "wrap", columnGap: 13, marginTop: 8 },
  heroName: { fontWeight: "900", fontSize: 29, color: "white", letterSpacing: -0.7, flexShrink: 1 },
  heroPrice: { fontSize: 17, fontWeight: "800", color: "white", flexShrink: 1 },
  heroLimit: { color: "white", fontSize: 15, fontWeight: "600", marginTop: 3 },
  heroInfo: { color: "#F1FFF7", fontSize: 13, flexShrink: 1, marginTop: 2 },
  date: { flexDirection: "row", alignItems: "center", gap: 6, marginTop: 7 },
  art: { width: "28%", maxWidth: 122, alignSelf: "center", aspectRatio: 1, justifyContent: "center", alignItems: "center" },
  glow: { position: "absolute", width: "145%", height: "145%", borderRadius: 100 },
  shop: { width: "130%", height: "130%" },
  button: { minHeight: 46, borderRadius: 12, flexDirection: "row", gap: 7, alignItems: "center",
    justifyContent: "center", marginTop: 15, padding: 10, backgroundColor: GREEN },
  buttonText: { fontSize: 16, color: "#FFF", fontWeight: "800", textAlign: "center", flexShrink: 1 },
  manage: { backgroundColor: "#FFF" },
  manageText: { fontSize: 16, fontWeight: "800", color: "#005537", flexShrink: 1, textAlign: "center" },
  provider: { fontSize: 14, color: "#FFF", marginTop: 14 },
  card: { borderWidth: 1, borderColor: "#DCE3E7", backgroundColor: "#FFF", borderRadius: 14,
    shadowColor: "#122837", shadowOpacity: 0.045, shadowRadius: 5, shadowOffset: { width: 0, height: 3 }, elevation: 1 },
  featured: { borderColor: "#00854F", borderWidth: 1.5, marginTop: 7 },
  recommend: { alignSelf: "flex-end", marginRight: 11, marginTop: -12, marginBottom: -5 },
  inner: { padding: 13 },
  icon: { width: 44, height: 44, borderRadius: 11, alignItems: "center", justifyContent: "center" },
  planTitle: { flexDirection: "row", alignItems: "baseline", flexWrap: "wrap",
    columnGap: 6, justifyContent: "space-between", marginBottom: 3 },
  name: { fontSize: 18, fontWeight: "800", color: INK, letterSpacing: -0.4, flexShrink: 1 },
  price: { fontSize: 15, fontWeight: "800", color: INK, flexShrink: 1 },
  description: { fontSize: 13, color: "#354050", lineHeight: 18, flexShrink: 1 },
  benefit: { flexDirection: "row", gap: 5, alignItems: "flex-start", marginTop: 1 },
  inlineAction: { marginTop: 8, flexDirection: "row", alignItems: "center", gap: 7 },
  choose: { color: GREEN, fontSize: 14, fontWeight: "800", flexShrink: 1 },
  arrow: { marginTop: 9 },
  unavailable: { marginTop: 7, fontSize: 13, fontWeight: "600", color: "#90440A" },
  pressed: { opacity: 0.75 },
});
