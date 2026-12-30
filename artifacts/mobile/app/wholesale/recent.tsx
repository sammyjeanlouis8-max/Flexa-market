import { useFocusEffect, useRouter } from "expo-router";
import React, { useCallback, useState } from "react";
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from "react-native";
import { WholesaleGate } from "@/components/wholesale/WholesaleGate";
import { useLanguage } from "@/context/LanguageContext";
import { WholesaleShell } from "@/components/wholesale/WholesaleShell";
import { useAuth } from "@/context/AuthContext";
import { useMarketplace } from "@/context/MarketplaceContext";
import { resolveStaffBrowseCountry } from "@/lib/staffBrowseCountry";
import {
  fetchWholesaleProduct,
  formatMoney,
  type WholesaleProduct,
} from "@/lib/wholesaleApi";
import { loadRecentProductIds } from "@/lib/wholesaleDraft";
import { wholesaleTheme as T } from "@/lib/wholesaleTheme";
import { useScreenText } from "@/hooks/useScreenText";

export default function WholesaleRecentScreen() {
  const tr = useScreenText();
  const { t } = useLanguage();
  const { token, user } = useAuth();
  const { country } = useMarketplace();
  const browse = resolveStaffBrowseCountry({ user, marketCountry: country });
  const browseCountry = browse.allCountries ? undefined : browse.country;
  const router = useRouter();
  const [rows, setRows] = useState<WholesaleProduct[]>([]);
  const [loading, setLoading] = useState(true);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const ids = await loadRecentProductIds();
      const products: WholesaleProduct[] = [];
      for (const id of ids.slice(0, 20)) {
        try {
          products.push(await fetchWholesaleProduct(id, { token, country: browseCountry }));
        } catch {
          /* skip missing */
        }
      }
      setRows(products);
    } finally {
      setLoading(false);
    }
  }, [token, browseCountry]);

  useFocusEffect(
    useCallback(() => {
      void load();
    }, [load]),
  );

  return (
    <WholesaleGate>
      <WholesaleShell title={t("wholesale_titleRecentlyViewed") || "Recently viewed"} subtitle={t("wholesale_subtitleRecentlyViewed") || "Products you opened on this device"}>
        {loading ? (
          <ActivityIndicator color={T.accent} />
        ) : rows.length === 0 ? (
          <Text style={styles.empty}>{tr("No recently viewed wholesale products.")}</Text>
        ) : (
          <View style={styles.list}>
            {rows.map((p) => (
              <Pressable testID="auto-recent-0533da73"
                key={p.id}
                style={styles.row}
                onPress={() => router.push(`/wholesale/products/${p.id}`)}
              >
                <Text style={styles.title}>{p.title}</Text>
                <Text style={styles.meta}>
                  {formatMoney(p.unitPrice, p.currency)} · {p.country || "—"}
                </Text>
              </Pressable>
            ))}
          </View>
        )}
      </WholesaleShell>
    </WholesaleGate>
  );
}

const styles = StyleSheet.create({
  list: { gap: 8 },
  row: {
    backgroundColor: T.white,
    borderRadius: 12,
    padding: 12,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: T.line,
  },
  title: { fontSize: 14, fontWeight: "700", color: T.ink },
  meta: { marginTop: 2, fontSize: 12, color: T.muted },
  empty: { color: T.muted },
});
