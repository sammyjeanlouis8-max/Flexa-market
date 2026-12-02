import { useLanguage } from "@/context/LanguageContext";
import { Feather } from "@expo/vector-icons";
import { Image } from "expo-image";
import { useRouter } from "expo-router";
import React, { useCallback, useRef, useState } from "react";
import {
  ActivityIndicator,
  Alert,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";
import { WholesaleGate } from "@/components/wholesale/WholesaleGate";
import { WholesaleShell } from "@/components/wholesale/WholesaleShell";
import { useAuth } from "@/context/AuthContext";
import {
  captureFromCamera,
  pickFromGallery,
  type NativePickedPhoto,
} from "@/lib/nativePhotoPicker";
import { postVisualSearch } from "@/lib/visualSearchApi";
import {
  fetchWholesaleProductsPage,
  formatMoney,
  type WholesaleProduct,
} from "@/lib/wholesaleApi";
import { wholesaleTheme as T } from "@/lib/wholesaleTheme";

export default function WholesaleSearchScreen() {
  const { user } = useAuth();
  return <WholesaleGate><Search key={`${user?.id}/${user?.country}`} /></WholesaleGate>;
}

function Search() {
  const { t, lang } = useLanguage();
  const { token, user } = useAuth();
  const router = useRouter();
  const latest = useRef(0);
  const [searched, setSearched] = useState(false);
  const [q, setQ] = useState("");
  const [barcode, setBarcode] = useState("");
  const [loading, setLoading] = useState(false);
  const [scanning, setScanning] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [products, setProducts] = useState<WholesaleProduct[]>([]);
  const country = user?.country || "";

  const search = useCallback(async (overrideQ?: string) => {
    if (!token) return;
    if (!country) {
      setError("wholesale_setProfileCountry");
      return;
    }
    const request = ++latest.current;
    const term = (overrideQ ?? q).trim() || barcode.trim();
    setLoading(true);
    setError(null);
    try {
      const page = await fetchWholesaleProductsPage(
        { q: term || undefined, country, limit: 30 },
        { token },
      );
      if (request !== latest.current) return;
      setProducts(page.products);
      setSearched(true);
    } catch {
      if (request !== latest.current) return;
      setError("wholesale_failedLoad");
      setProducts([]);
    } finally {
      if (request === latest.current) setLoading(false);
    }
  }, [token, q, barcode, country]);

  const applyBarcode = useCallback(() => {
    const code = barcode.trim();
    if (!code) return;
    setQ(code);
    void search(code);
  }, [barcode, search]);

  const runVisual = useCallback(
    async (photo: NativePickedPhoto) => {
      if (!token) {
        router.push("/auth/login");
        return;
      }
      setScanning(true);
      try {
        const data = await postVisualSearch(
          { photo, language: lang, mode: "search" },
          { token },
        );
        const keywords = (data.keywords || "").trim();
        if (!keywords || data.confidence === "low") {
          Alert.alert(t("visualSearch_title"), t("visualSearch_lowConfidence"));
          return;
        }
        setQ(keywords);
        await search(keywords);
      } catch (e) {
        Alert.alert(
          t("visualSearch_title"),
          e instanceof Error ? e.message : t("visualSearch_error"),
        );
      } finally {
        setScanning(false);
      }
    },
    [lang, router, search, t, token],
  );

  const openVisual = useCallback(() => {
    if (!token) {
      router.push("/auth/login");
      return;
    }
    Alert.alert(t("visualSearch_title"), t("visualSearch_desc"), [
      {
        text: t("nativePhoto_gallery"),
        onPress: () => {
          void pickFromGallery().then((photos) => {
            if (photos[0]) void runVisual(photos[0]);
          });
        },
      },
      {
        text: t("nativePhoto_camera"),
        onPress: () => {
          void captureFromCamera().then((photos) => {
            if (photos[0]) void runVisual(photos[0]);
          });
        },
      },
      { text: t("nativePhoto_cancel"), style: "cancel" },
    ]);
  }, [router, runVisual, t, token]);

  return (
      <WholesaleShell title={t("wholesale_searchTitle")} subtitle={country}>
        <View style={styles.searchRow}>
          <TextInput
            value={q}
            onChangeText={setQ}
            placeholder={t("wholesale_searchPlaceholder")}
            placeholderTextColor={T.muted}
            style={styles.search}
            returnKeyType="search"
            onSubmitEditing={() => void search()}
            testID="wholesale-native-search"
          />
          <Pressable
            style={styles.scanBtn}
            onPress={openVisual}
            accessibilityLabel={t("visualSearch_btn")}
            testID="wholesale-visual-search"
            disabled={scanning}
          >
            {scanning ? (
              <ActivityIndicator color={T.accent} size="small" />
            ) : (
              <Feather name="camera" size={18} color={T.accent} />
            )}
          </Pressable>
          <Pressable style={styles.searchBtn} onPress={() => void search()}>
            <Feather name="search" size={18} color={T.white} />
          </Pressable>
        </View>

        <View style={styles.barcodeRow}>
          <TextInput
            value={barcode}
            onChangeText={setBarcode}
            placeholder={t("wholesale_barcodePlaceholder")}
            placeholderTextColor={T.muted}
            style={styles.barcode}
            autoCapitalize="characters"
            autoCorrect={false}
            returnKeyType="search"
            onSubmitEditing={applyBarcode}
            testID="wholesale-barcode-input"
          />
          <Pressable style={styles.barcodeBtn} onPress={applyBarcode}>
            <Text style={styles.barcodeBtnText}>{t("wholesale_barcodeApply")}</Text>
          </Pressable>
        </View>
        <Text style={styles.barcodeHint}>{t("wholesale_barcodeHint")}</Text>

        {loading ? (
          <ActivityIndicator color={T.accent} />
        ) : error ? (
          <Text style={styles.error}>{t(error)}</Text>
        ) : !searched ? null : products.length === 0 ? (
          <Text style={styles.empty}>{t("wholesale_noSearchMatches")}</Text>
        ) : (
          <View style={styles.list}>
            {products.map((p) => (
              <Pressable
                key={p.id}
                style={styles.row}
                onPress={() => router.push(`/wholesale/products/${p.id}`)}
              >
                {p.images?.[0] ? (
                  <Image source={{ uri: p.images[0] }} style={styles.thumb} contentFit="cover" />
                ) : (
                  <View style={styles.thumb} />
                )}
                <View style={{ flex: 1 }}>
                  <Text style={styles.title} numberOfLines={1}>
                    {p.title}
                  </Text>
                  <Text style={styles.meta}>
                    {formatMoney(p.unitPrice, p.currency)} · {p.country}
                  </Text>
                </View>
              </Pressable>
            ))}
          </View>
        )}
      </WholesaleShell>
  );
}

const styles = StyleSheet.create({
  searchRow: { flexDirection: "row", gap: 8, marginBottom: 10 },
  search: {
    flex: 1,
    backgroundColor: T.white,
    borderRadius: 12,
    paddingHorizontal: 12,
    paddingVertical: 11,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: T.line,
    color: T.ink,
  },
  scanBtn: {
    width: 46,
    borderRadius: 12,
    backgroundColor: T.white,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: T.line,
    alignItems: "center",
    justifyContent: "center",
  },
  searchBtn: {
    width: 46,
    borderRadius: 12,
    backgroundColor: T.accent,
    alignItems: "center",
    justifyContent: "center",
  },
  barcodeRow: { flexDirection: "row", gap: 8, marginBottom: 6 },
  barcode: {
    flex: 1,
    backgroundColor: T.white,
    borderRadius: 12,
    paddingHorizontal: 12,
    paddingVertical: 10,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: T.line,
    color: T.ink,
    fontSize: 13,
  },
  barcodeBtn: {
    borderRadius: 12,
    backgroundColor: T.mint,
    paddingHorizontal: 12,
    justifyContent: "center",
  },
  barcodeBtnText: { color: T.accent, fontWeight: "800", fontSize: 12 },
  barcodeHint: { color: T.muted, fontSize: 11, marginBottom: 14 },
  list: { gap: 8 },
  row: {
    flexDirection: "row",
    gap: 12,
    alignItems: "center",
    backgroundColor: T.white,
    borderRadius: 12,
    padding: 10,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: T.line,
  },
  thumb: { width: 52, height: 52, borderRadius: 10, backgroundColor: T.mint },
  title: { fontSize: 14, fontWeight: "700", color: T.ink },
  meta: { marginTop: 2, fontSize: 12, color: T.muted },
  empty: { color: T.muted },
  error: { color: T.danger, fontWeight: "700" },
});
