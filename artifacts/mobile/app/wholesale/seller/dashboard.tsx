import { Feather } from "@expo/vector-icons";
import { useFocusEffect, useRouter } from "expo-router";
import React, { useCallback, useState } from "react";
import {
  ActivityIndicator,
  Pressable,
  StyleSheet,
  Text,
  View,
} from "react-native";
import { WholesaleGate } from "@/components/wholesale/WholesaleGate";
import { useLanguage } from "@/context/LanguageContext";
import { WholesaleShell } from "@/components/wholesale/WholesaleShell";
import { useAuth } from "@/context/AuthContext";
import { fetchSellerStats, type WholesaleSellerStats } from "@/lib/wholesaleApi";
import { wholesaleTheme as T } from "@/lib/wholesaleTheme";
import { RetryError } from "@/components/RetryError";
import { useScreenText } from "@/hooks/useScreenText";

export default function WholesaleSellerDashboardScreen() {
  const tr = useScreenText();
  const { t } = useLanguage();
  const { token } = useAuth();
  const router = useRouter();
  const [stats, setStats] = useState<WholesaleSellerStats | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);

  const load = useCallback(async () => {
    if (!token) return;
    setLoading(true);
    setError(null);
    try {
      setStats(await fetchSellerStats({ token }));
    } catch (e: any) {
      setError(e?.message || tr("Could not load. Try again."));
    } finally {
      setLoading(false);
    }
  }, [token]);

  useFocusEffect(
    useCallback(() => {
      void load();
    }, [load]),
  );

  return (
    <WholesaleGate>
      <WholesaleShell title={t("wholesale_titleSellerDashboard") || "Seller dashboard"} subtitle={t("wholesale_subtitleSellerDashboard") || "Depot stock · chats · verified countries"}>
        {loading ? (
          <View style={styles.loadingWrap}>
            <ActivityIndicator color={T.accent} />
            <Text style={styles.loadingText}>{tr("Loading dashboard…")}</Text>
          </View>
        ) : error ? (
          <View style={styles.errorCard}>
            <RetryError message={error} onRetry={() => load()} />
          </View>
        ) : stats ? (
          <>
            <View style={styles.hero}>
              <Text style={styles.heroEyebrow}>{tr("Wholesale seller")}</Text>
              <Text style={styles.heroTitle}>{tr("Depot & chat hub")}</Text>
              <Text style={styles.heroMeta}>
                {stats.listings.active} {tr("active ·")} {stats.openInquiries} {tr("open chats")}
              </Text>
            </View>

            <Pressable
              testID="wholesale-seller-add-product"
              style={styles.primaryCta}
              onPress={() => router.push("/wholesale/seller/new" as any)}
            >
              <Feather name="plus" size={18} color="#FFFFFF" />
              <Text style={styles.primaryCtaText}>{tr("Add product")}</Text>
            </Pressable>

            <View style={styles.stats}>
              <Stat label={tr("Active")} value={stats.listings.active} />
              <Stat label={tr("Drafts")} value={stats.listings.draft} />
              <Stat label={tr("Verified depots")} value={stats.warehouses.verified} />
              <Stat label={tr("Open chats")} value={stats.openInquiries} />
            </View>

            {stats.sellableCountries.length ? (
              <View style={styles.countriesCard}>
                <Text style={styles.countriesLabel}>{tr("Sellable countries")}</Text>
                <Text style={styles.countries}>{stats.sellableCountries.join(", ")}</Text>
              </View>
            ) : (
              <View style={styles.warnCard}>
                <Text style={styles.warn}>
                  {tr("No verified warehouses yet — register a depot before publishing.")}
                </Text>
              </View>
            )}

            <Text style={styles.sectionLabel}>{tr("Quick actions")}</Text>
            <View style={styles.list}>
              {[
                {
                  title: tr("Warehouses"),
                  meta: "Multi-country verification",
                  href: "/wholesale/seller/warehouse",
                  icon: "home" as const,
                },
                {
                  title: tr("Inventory"),
                  meta: "Stock by warehouse",
                  href: "/wholesale/seller/inventory",
                  icon: "layers" as const,
                },
                {
                  title: tr("Drafts"),
                  meta: tr("{0} unpublished", stats.listings.draft),
                  href: "/wholesale/seller/drafts",
                  icon: "edit-3" as const,
                },
                {
                  title: tr("Buyer inquiries"),
                  meta: "Quote requests",
                  href: "/wholesale/seller/inquiries",
                  icon: "message-circle" as const,
                },
                {
                  title: tr("My listings"),
                  meta: "Active depot stock",
                  href: "/wholesale/seller",
                  icon: "package" as const,
                },
              ].map((item) => (
                <Pressable
                  testID="auto-dashboard-1685e6c5"
                  key={item.href}
                  style={styles.row}
                  onPress={() => router.push(item.href as any)}
                >
                  <View style={styles.iconTile}>
                    <Feather name={item.icon} size={18} color={T.forest} />
                  </View>
                  <View style={{ flex: 1 }}>
                    <Text style={styles.rowTitle}>{item.title}</Text>
                    <Text style={styles.rowMeta}>{tr(item.meta)}</Text>
                  </View>
                  <Feather name="chevron-right" size={16} color={T.muted} />
                </Pressable>
              ))}
            </View>
          </>
        ) : null}
      </WholesaleShell>
    </WholesaleGate>
  );
}

function Stat({ label, value }: { label: string; value: number }) {
  return (
    <View style={styles.stat}>
      <Text style={styles.statLabel}>{label}</Text>
      <Text style={styles.statValue}>{value}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  loadingWrap: { alignItems: "center", paddingVertical: 28, gap: 10 },
  loadingText: { fontSize: 13, fontWeight: "600", color: T.muted },
  errorCard: {
    backgroundColor: T.mint,
    borderRadius: 16,
    padding: 14,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: T.line,
  },
  hero: {
    backgroundColor: T.forest,
    borderRadius: 16,
    padding: 16,
    marginBottom: 12,
  },
  heroEyebrow: {
    fontSize: 10,
    fontWeight: "800",
    color: "rgba(255,255,255,0.75)",
    textTransform: "uppercase",
    letterSpacing: 0.5,
  },
  heroTitle: {
    marginTop: 4,
    fontSize: 18,
    fontWeight: "800",
    color: T.white,
  },
  heroMeta: {
    marginTop: 4,
    fontSize: 12,
    fontWeight: "600",
    color: "rgba(255,255,255,0.85)",
  },
  primaryCta: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 8,
    backgroundColor: "#F97316",
    borderRadius: 12,
    paddingVertical: 12,
    paddingHorizontal: 16,
    marginBottom: 14,
    alignSelf: "flex-start",
  },
  primaryCtaText: { fontSize: 14, fontWeight: "800", color: "#FFFFFF" },
  stats: { flexDirection: "row", flexWrap: "wrap", gap: 10, marginBottom: 14 },
  stat: {
    flexGrow: 1,
    minWidth: "45%",
    backgroundColor: T.white,
    borderRadius: 16,
    padding: 14,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: T.line,
    shadowColor: T.cardShadow,
    shadowOpacity: 1,
    shadowRadius: 6,
    shadowOffset: { width: 0, height: 2 },
    elevation: 2,
  },
  statLabel: {
    fontSize: 10,
    fontWeight: "800",
    color: T.muted,
    textTransform: "uppercase",
    letterSpacing: 0.4,
  },
  statValue: { marginTop: 4, fontSize: 24, fontWeight: "800", color: T.forest },
  countriesCard: {
    marginBottom: 12,
    backgroundColor: T.mint,
    borderRadius: 14,
    padding: 12,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: T.line,
  },
  countriesLabel: {
    fontSize: 10,
    fontWeight: "800",
    color: T.muted,
    textTransform: "uppercase",
    letterSpacing: 0.4,
  },
  countries: { marginTop: 4, fontSize: 13, fontWeight: "700", color: T.forest },
  warnCard: {
    marginBottom: 12,
    backgroundColor: "#FFF7ED",
    borderRadius: 14,
    padding: 12,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: "rgba(181,71,8,0.2)",
  },
  warn: { fontSize: 13, fontWeight: "700", color: T.warn },
  sectionLabel: {
    marginBottom: 8,
    fontSize: 11,
    fontWeight: "800",
    color: T.muted,
    textTransform: "uppercase",
    letterSpacing: 0.4,
  },
  list: { gap: 8 },
  row: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    backgroundColor: T.white,
    borderRadius: 16,
    padding: 12,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: T.line,
    shadowColor: T.cardShadow,
    shadowOpacity: 1,
    shadowRadius: 4,
    shadowOffset: { width: 0, height: 1 },
    elevation: 1,
  },
  iconTile: {
    width: 40,
    height: 40,
    borderRadius: 12,
    backgroundColor: T.mint,
    alignItems: "center",
    justifyContent: "center",
  },
  rowTitle: { fontSize: 14, fontWeight: "700", color: T.ink },
  rowMeta: { marginTop: 2, fontSize: 12, color: T.muted },
  error: { color: T.danger, fontWeight: "700" },
});