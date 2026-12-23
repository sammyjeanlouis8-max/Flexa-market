import { Link, useFocusEffect, useLocalSearchParams } from "expo-router";
import React, { useCallback, useState } from "react";
import { Text, StyleSheet } from "react-native";
import { WholesaleGate } from "@/components/wholesale/WholesaleGate";
import { WholesaleProductList } from "@/components/wholesale/WholesaleProductList";
import { useLanguage } from "@/context/LanguageContext";
import { WholesaleShell } from "@/components/wholesale/WholesaleShell";
import { useAuth } from "@/context/AuthContext";
import { fetchWholesaleProductsPage, type WholesaleProduct } from "@/lib/wholesaleApi";
import { countryCopy, countryScope } from "@/lib/wholesaleCountry";
import { wholesaleTheme as T } from "@/lib/wholesaleTheme";

export default function CountryProductsScreen() {
  const { t, lang } = useLanguage();
  const { code } = useLocalSearchParams<{ code: string }>();
  const { token, user } = useAuth();
  const scope = countryScope(token, user?.country, String(code || ""), !!user?.isSuperAdmin);
  const copy = countryCopy(lang);
  return (
    <WholesaleGate>
      <WholesaleShell title={scope.kind === "catalog" ? scope.country : copy.title} subtitle={t("wholesale_subtitleCountryProducts")}>
        {scope.kind === "catalog" ? (
          <CountryCatalog
            key={JSON.stringify([user?.id, scope.country, lang])}
            country={scope.country}
            token={scope.token}
          />
        ) : (
          <>
            <Text style={styles.note}>{copy[scope.kind]}</Text>
            <Link href="/wholesale" style={styles.link}>{copy.open}</Link>
          </>
        )}
      </WholesaleShell>
    </WholesaleGate>
  );
}

function CountryCatalog({ country, token }: { country: string; token: string }) {
  const { lang } = useLanguage();
  const copy = countryCopy(lang);
  const [products, setProducts] = useState<WholesaleProduct[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [hasMore, setHasMore] = useState(false);
  const [offset, setOffset] = useState(0);
  const limit = 20;

  const load = useCallback(async (nextOffset = 0, append = false) => {
    if (append) setLoadingMore(true);
    else setLoading(true);
    setError(null);
    try {
      const page = await fetchWholesaleProductsPage(
        { country, limit, offset: nextOffset },
        { token },
      );
      setProducts((prev) => (append ? [...prev, ...page.products] : page.products));
      setHasMore(page.pagination.hasMore);
      setOffset(nextOffset + page.products.length);
    } catch {
      setError(copy.failure);
      if (!append) setProducts([]);
    } finally {
      setLoading(false);
      setLoadingMore(false);
    }
  }, [token, country, copy]);

  useFocusEffect(useCallback(() => { void load(0, false); }, [load]));

  return (
    <WholesaleProductList
      products={products}
      loading={loading}
      error={error}
      empty={copy.empty}
      hasMore={hasMore}
      loadingMore={loadingMore}
      onLoadMore={() => void load(offset, true)}
    />
  );
}

const styles = StyleSheet.create({
  note: { marginBottom: 10, color: T.muted, fontSize: 15 },
  link: { color: T.accent, paddingVertical: 14, fontWeight: "600" },
});
