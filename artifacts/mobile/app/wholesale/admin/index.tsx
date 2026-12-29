import { useFocusEffect, useLocalSearchParams, useRouter } from "expo-router";
import React, { useCallback, useState } from "react";
import { Feather } from "@expo/vector-icons";
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from "react-native";
import { WholesaleGate } from "@/components/wholesale/WholesaleGate";
import { useLanguage } from "@/context/LanguageContext";
import { WholesaleShell } from "@/components/wholesale/WholesaleShell";
import { useAuth } from "@/context/AuthContext";
import { fetchAdminOverview } from "@/lib/wholesaleApi";
import { wholesaleTheme as T } from "@/lib/wholesaleTheme";
import { RetryError } from "@/components/RetryError";

export default function AdminWholesaleHome() {
  const { t } = useLanguage();
  const { token } = useAuth();
  const router = useRouter();
  const {country}=useLocalSearchParams<{country?:string}>();
  const go=(path:string,status?:string)=>{const params=new URLSearchParams(country?{country}:{});if(status)params.set("status",status);router.push(`/wholesale/admin/${path}?${params}` as any);};
  const [data, setData] = useState<Awaited<ReturnType<typeof fetchAdminOverview>> | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    if (!token) return;
    setLoading(true);
    setError(null);
    try {
      setData(await fetchAdminOverview({ token,country }));
    } catch (e: any) {
      setError(e?.message || "Failed to load admin overview");
    } finally {
      setLoading(false);
    }
  }, [token,country]);

  useFocusEffect(
    useCallback(() => {
      void load();
    }, [load]),
  );

  return (
    <WholesaleGate>
      <WholesaleShell title={t("wholesale_titleAdmin") || "Wholesale admin"} subtitle={t("wholesale_subtitleAdmin") || "Super Admin · public launch gated"}>
        {loading ? (
          <ActivityIndicator color={T.accent} />
        ) : error ? (
          <RetryError message={error} onRetry={() => load()} />
        ) : data ? (
          <>
            <View style={styles.stats}>
              <Stat label="Products" value={data.products.total} onPress={()=>go("products")}/>
              <Stat label="Active" value={data.products.active} onPress={()=>go("products","active")}/>
              <Stat label="Pending depots" value={data.warehouses.pending} onPress={()=>go("warehouses","pending")}/>
              <Stat label="Sellers" value={data.sellers} onPress={()=>go("sellers")}/>
            </View>
            <Text style={styles.launch}>
              WHOLESALE_PUBLIC_LAUNCH = {String(data.publicLaunch)}
            </Text>
            <View style={styles.list}>
              {[
                { title: "Warehouse verification", href: "/wholesale/admin/warehouses" },
                { title: "Products", href: "/wholesale/admin/products" },
                { title: "Sellers", href: "/wholesale/admin/sellers" },
                { title: "Categories", href: "/wholesale/admin/categories" },
                { title: "Countries", href: "/wholesale/admin/countries" },
                { title: "Reports", href: "/wholesale/admin/reports" },
                { title: "Moderation flags", href: "/wholesale/admin/flags" },
                { title: "Chats", href: "/wholesale/admin/chats" },
              ].map((item) => (
                <Pressable testID="auto-index-42b336f1" key={item.href} style={styles.row} onPress={() => go(item.href.split("/").pop()!)}>
                  <Text style={styles.rowTitle}>{item.title}</Text>
                </Pressable>
              ))}
            </View>
          </>
        ) : null}
      </WholesaleShell>
    </WholesaleGate>
  );
}

function Stat({ label, value,onPress }: { label: string; value: number; onPress:()=>void }) {
  return (
    <Pressable accessibilityRole="button" onPress={onPress} style={styles.stat}>
      <Text style={styles.statLabel}>{label}</Text>
      <Text style={styles.statValue}>{value}</Text><Feather name="chevron-right" size={18} color={T.accent}/>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  stats: { flexDirection: "row", flexWrap: "wrap", gap: 10, marginBottom: 12 },
  stat: {
    flexGrow: 1,
    minWidth: "45%",
    backgroundColor: T.white,
    borderRadius: 14,
    padding: 14,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: T.line,
  },
  statLabel: {
    fontSize: 10,
    fontWeight: "800",
    color: T.muted,
    textTransform: "uppercase",
  },
  statValue: { marginTop: 4, fontSize: 24, fontWeight: "800", color: T.accent },
  launch: { marginBottom: 12, fontSize: 12, fontWeight: "700", color: T.warn },
  list: { gap: 8 },
  row: {
    backgroundColor: T.white,
    borderRadius: 12,
    padding: 14,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: T.line,
  },
  rowTitle: { fontSize: 14, fontWeight: "700", color: T.ink },
  error: { color: T.danger, fontWeight: "700" },
});
