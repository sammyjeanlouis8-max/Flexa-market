import { useLocalSearchParams, useRouter } from "expo-router";
import React, { useEffect, useState } from "react";
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from "react-native";
import { Image } from "expo-image";
import { AutopartsShell } from "@/components/autoparts/AutopartsShell";
import { useAuth } from "@/context/AuthContext";
import { useLanguage } from "@/context/LanguageContext";
import {
  fetchAutopartsListing,
  formatAutopartsMoney,
  startAutopartsChat,
  type AutopartsListing,
} from "@/lib/autopartsApi";
import { captureAutopartsPageForChat } from "@/lib/autopartsNavContext";
import { autopartsTheme as T } from "@/lib/autopartsTheme";

export default function AutopartsProductScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { t } = useLanguage();
  const { token, user } = useAuth();
  const router = useRouter();
  const [item, setItem] = useState<AutopartsListing | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [chatting, setChatting] = useState(false);

  useEffect(() => {
    if (!id) return;
    fetchAutopartsListing(id, { token, country: user?.country ?? undefined })
      .then((r) => {
        setItem(r);
        setError(null);
      })
      .catch((e) => {
        setItem(null);
        setError(e?.message || "Error");
      })
      .finally(() => setLoading(false));
  }, [id, token, user?.country]);

  const image = item?.imageUrl || item?.imageUrls?.[0];
  const sellerId = item?.store?.ownerId;

  const onMessageSeller = async () => {
    if (!item || chatting) return;
    if (!token || !user) {
      router.push("/auth/login" as any);
      return;
    }
    if (sellerId && Number(user.id) === Number(sellerId)) {
      setError(t("autoparts_ownListing") || "That's your listing.");
      return;
    }
    setChatting(true);
    setError(null);
    try {
      await captureAutopartsPageForChat(`/autoparts/product/${item.id}`, {
        listingId: item.id,
      });
      const conv = await startAutopartsChat(
        { listingId: item.id, sellerId: sellerId || undefined },
        { token },
      );
      router.push(`/chat/${conv.id}` as any);
    } catch (e: any) {
      setError(e?.message || t("autoparts_chatFailed") || "Could not start chat");
    } finally {
      setChatting(false);
    }
  };

  return (
    <AutopartsShell title={item?.title || t("autoparts_productDetail") || "Produit"}>
      {loading ? (
        <ActivityIndicator color={T.accent} />
      ) : error && !item ? (
        <Text style={styles.err}>{error || "Not found"}</Text>
      ) : !item ? (
        <Text style={styles.err}>Not found</Text>
      ) : (
        <View>
          {image ? <Image source={{ uri: image }} style={styles.image} contentFit="cover" /> : null}
          <Text style={styles.price}>{formatAutopartsMoney(item.price, item.currency)}</Text>
          {item.brand ? <Text style={styles.meta}>{item.brand}</Text> : null}
          {item.oemNumber ? <Text style={styles.meta}>OEM {item.oemNumber}</Text> : null}
          {item.condition ? <Text style={styles.meta}>{item.condition}</Text> : null}
          {item.store?.name ? <Text style={styles.meta}>{item.store.name}</Text> : null}
          {item.description ? <Text style={styles.body}>{item.description}</Text> : null}
          {item.storeId ? (
            <Pressable testID="auto-id-b7b49596" onPress={() => router.push(`/autoparts/${item.storeId}` as any)}>
              <Text style={styles.link}>{t("autoparts_viewStore") || "Voir la boutique"} →</Text>
            </Pressable>
          ) : null}
          {error ? <Text style={styles.err}>{error}</Text> : null}
          <Pressable
            style={[styles.cta, chatting && styles.ctaDisabled]}
            onPress={onMessageSeller}
            disabled={chatting}
            testID="autoparts-message-seller"
          >
            <Text style={styles.ctaText}>
              {chatting
                ? t("common_loading") || "…"
                : t("listing_messageSeller") || t("messageSeller") || "Message Seller"}
            </Text>
          </Pressable>
        </View>
      )}
    </AutopartsShell>
  );
}

const styles = StyleSheet.create({
  image: { width: "100%", height: 200, borderRadius: 16, backgroundColor: T.blushSoft, marginBottom: 12 },
  price: { fontSize: 20, fontWeight: "900", color: T.greenSoft },
  meta: { marginTop: 6, color: T.muted, fontSize: 13 },
  body: { marginTop: 12, color: T.ink, fontSize: 14, lineHeight: 20 },
  link: { marginTop: 14, color: T.greenSoft, fontWeight: "800" },
  err: { color: "#B91C1C", marginTop: 10 },
  cta: {
    marginTop: 18,
    backgroundColor: T.greenSoft,
    borderRadius: 14,
    paddingVertical: 14,
    alignItems: "center",
  },
  ctaDisabled: { opacity: 0.6 },
  ctaText: { color: "#fff", fontWeight: "800", fontSize: 15 },
});
