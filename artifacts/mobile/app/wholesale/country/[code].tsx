import { useFocusEffect, useLocalSearchParams, useRouter } from "expo-router";
import React, { useCallback, useState } from "react";
import { Pressable, Text, StyleSheet } from "react-native";
import { WholesaleGate } from "@/components/wholesale/WholesaleGate";
import { WholesaleProductList } from "@/components/wholesale/WholesaleProductList";
import { useLanguage } from "@/context/LanguageContext";
import { WholesaleShell } from "@/components/wholesale/WholesaleShell";
import { useAuth } from "@/context/AuthContext";
import { fetchWholesaleProductsPage, type WholesaleProduct } from "@/lib/wholesaleApi";
import { wholesaleTheme as T } from "@/lib/wholesaleTheme";
import { useScreenText } from "@/hooks/useScreenText";

export default function CountryProductsScreen() {
  const tr = useScreenText();
  const { t, lang } = useLanguage();
  const router = useRouter();
  const { code } = useLocalSearchParams<{ code: string }>();
  const { token, user } = useAuth();
  const accountCountry = user?.country || "";
  const requested = decodeURIComponent(String(code || ""));
  const [products, setProducts] = useState<WholesaleProduct[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [hasMore, setHasMore] = useState(false);
  const [offset, setOffset] = useState(0);
  const limit = 20;

  const load = useCallback(async (nextOffset = 0, append = false) => {
    if (!token) {
      setLoading(false);
      setProducts([]);
      setHasMore(false);
      setError(null);
      return;
    }
    if (!accountCountry) {
      setError(tr("Your account country is required."));
      setLoading(false);
      return;
    }
    if (requested && requested.toLowerCase() !== accountCountry.toLowerCase() && !user?.isSuperAdmin) {
      setError(tr("Catalog is locked to your account country ({0}).", accountCountry));
      setProducts([]);
      setLoading(false);
      return;
    }
    if (append) setLoadingMore(true);
    else setLoading(true);
    setError(null);
    try {
      const page = await fetchWholesaleProductsPage(
        { country: accountCountry, limit, offset: nextOffset },
        { token },
      );
      setProducts((prev) => (append ? [...prev, ...page.products] : page.products));
      setHasMore(page.pagination.hasMore);
      setOffset(nextOffset + page.products.length);
    } catch (e: any) {
      setError(e?.message || tr("Could not load. Try again."));
      if (!append) setProducts([]);
    } finally {
      setLoading(false);
      setLoadingMore(false);
    }
  }, [token, accountCountry, requested, user?.isSuperAdmin]);

  useFocusEffect(useCallback(() => { void load(0, false); }, [load]));

  // Guests browse the public catalog, whose marketplace resolver determines
  // the safe country. Never use an arbitrary country from a guest deep link.
  if (!token) {
    const labels = {
      ht: "Ouvri katalòg Angro a",
      fr: "Ouvrir le catalogue de gros",
      es: "Abrir el catálogo mayorista",
      en: "Open wholesale catalog",
    };
    const label = labels[lang as keyof typeof labels] || labels.en;
    return (
      <WholesaleGate>
        <WholesaleShell>
          <Pressable accessibilityRole="button" testID="wholesale-country-open-catalog"
            style={styles.catalogButton} onPress={() => router.replace("/wholesale")}>
            <Text style={styles.catalogButtonText}>{label}</Text>
          </Pressable>
        </WholesaleShell>
      </WholesaleGate>
    );
  }

  return (
    <WholesaleGate>
      <WholesaleShell title={accountCountry || tr("Country products")} subtitle={t("wholesale_subtitleCountryProducts") || "Verified warehouse stock in your marketplace country"}>
        {requested && requested.toLowerCase() !== accountCountry.toLowerCase() ? (
          <Text style={styles.note}>Requested “{requested}” — showing {accountCountry} only.</Text>
        ) : null}
        <WholesaleProductList
          products={products}
          loading={loading}
          error={error}
          empty={`No active products in ${accountCountry || "your country"}.`}
          hasMore={hasMore}
          loadingMore={loadingMore}
          onLoadMore={() => void load(offset, true)}
        />
      </WholesaleShell>
    </WholesaleGate>
  );
}

const styles = StyleSheet.create({
  note: { marginBottom: 10, color: T.muted, fontSize: 12 },
  catalogButton: { backgroundColor: T.accent, borderRadius: 12, minHeight: 48, alignItems: "center", justifyContent: "center", padding: 14 },
  catalogButtonText: { color: T.white, fontSize: 15, fontWeight: "700", textAlign: "center" },
});
