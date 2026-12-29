import { Feather } from "@expo/vector-icons";
import { useLocalSearchParams, useRouter } from "expo-router";
import React, { useEffect, useState } from "react";
import { Pressable, ScrollView, StyleSheet, Text, TextInput, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useAuth } from "@/context/AuthContext";
import { getApiBase } from "@/lib/api";
import { fetchWholesaleProducts, type WholesaleProduct } from "@/lib/wholesaleApi";
import { useScreenText } from "@/hooks/useScreenText";

const GREEN = "#0B3D32";

export default function WholesaleChatDevisScreen() {
  const tr = useScreenText();
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { token } = useAuth();
  const params = useLocalSearchParams<{ conversationId?: string; buyerId?: string; client?: string }>();
  const conversationId = Number(params.conversationId);
  const buyerId = Number(params.buyerId);
  const [products, setProducts] = useState<WholesaleProduct[]>([]);
  const [productId, setProductId] = useState<number | null>(null);
  const [qty, setQty] = useState("1");
  const [unitPrice, setUnitPrice] = useState("");
  const [shipping, setShipping] = useState("0");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!token) return;
    fetchWholesaleProducts({ mine: true, status: "active", limit: 100 }, { token })
      .then((rows) => {
        setProducts(rows);
        if (rows[0]) {
          setProductId(rows[0].id);
          setUnitPrice(String(rows[0].unitPrice));
          setQty(String(Math.max(1, rows[0].minOrderQty || 1)));
        }
      })
      .catch((err: Error) => setError(err.message));
  }, [token]);

  const product = products.find((row) => row.id === productId) || null;
  const total = (Number(qty) || 0) * (Number(unitPrice) || 0) + (Number(shipping) || 0);

  async function send(draft: boolean) {
    if (!token || !product || !buyerId || !conversationId) {
      setError(tr("Connectez-vous et choisissez un produit."));
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const res = await fetch(`${getApiBase()}/wholesale/quotations`, {
        method: "POST",
        headers: { "content-type": "application/json", authorization: `Bearer ${token}` },
        body: JSON.stringify({
          buyerId,
          conversationId,
          send: !draft,
          currency: product.currency || "USD",
          shippingCost: Number(shipping) || 0,
          items: [{
            productId: product.id,
            quantity: Number(qty) || product.minOrderQty || 1,
            unitPrice: Number(unitPrice) || product.unitPrice,
            minOrderQty: product.minOrderQty || 1,
            title: product.title,
            imageUrl: product.images?.[0],
          }],
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data?.error || "Could not send devis");
      if (!draft) router.replace(`/chat/${conversationId}` as any);
    } catch (err: any) {
      setError(err?.message || tr("Could not send devis"));
    } finally {
      setBusy(false);
    }
  }

  return (
    <View style={[styles.page, { paddingTop: insets.top }]}>
      <View style={styles.header}>
        <Pressable accessibilityRole="button" accessibilityLabel={tr("Back")} onPress={() => router.back()}><Feather name="arrow-left" size={22} color="#fff" /></Pressable>
        <View style={{ alignItems: "center" }}>
          <Text style={styles.headerTitle}>{tr("Nouveau devis")}</Text>
          <Text style={styles.headerSub}>{tr("Client :")} {params.client || "…"}</Text>
        </View>
        <View style={{ width: 22 }} />
      </View>
      <ScrollView contentContainerStyle={styles.body}>
        {error ? <Text style={styles.error}>{error}</Text> : null}
        <View style={styles.card}>
          <Text style={styles.label}>{tr("Produit")}</Text>
          {products.map((row) => (
            <Pressable key={row.id} onPress={() => { setProductId(row.id); setUnitPrice(String(row.unitPrice)); setQty(String(Math.max(1, row.minOrderQty || 1))); }} style={[styles.product, productId === row.id && styles.productOn]}>
              <Text style={styles.productText}>{row.title}</Text>
            </Pressable>
          ))}
          <Text style={styles.label}>{tr("Quantité")}</Text>
          <TextInput value={qty} onChangeText={setQty} keyboardType="number-pad" style={styles.input} />
          <Text style={styles.label}>{tr("Prix unitaire")}</Text>
          <TextInput value={unitPrice} onChangeText={setUnitPrice} keyboardType="decimal-pad" style={styles.input} />
          <Text style={styles.label}>{tr("Livraison")}</Text>
          <TextInput value={shipping} onChangeText={setShipping} keyboardType="decimal-pad" style={styles.input} />
          <Text style={styles.total}>{tr("Total ·")} {total.toFixed(2)} {product?.currency || "USD"}</Text>
        </View>
        <View style={styles.actions}>
          <Pressable style={styles.draft} disabled={busy} onPress={() => void send(true)}><Text style={styles.draftText}>{tr("Brouillon")}</Text></Pressable>
          <Pressable style={styles.send} disabled={busy} onPress={() => void send(false)}><Text style={styles.sendText}>{tr("Envoyer le devis")}</Text></Pressable>
        </View>
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  page: { flex: 1, backgroundColor: "#F3F5F4" },
  header: { backgroundColor: GREEN, paddingHorizontal: 16, paddingVertical: 14, flexDirection: "row", justifyContent: "space-between", alignItems: "center" },
  headerTitle: { color: "#fff", fontSize: 20, fontWeight: "800" },
  headerSub: { color: "#fff", fontSize: 13 },
  body: { padding: 14, gap: 12 },
  error: { color: "#b91c1c" },
  card: { backgroundColor: "#fff", borderRadius: 16, padding: 14, gap: 8, borderWidth: 1, borderColor: "#E4E8E6" },
  label: { fontWeight: "700", color: "#12201A" },
  product: { borderWidth: 1, borderColor: "#E1E6E3", borderRadius: 12, padding: 10 },
  productOn: { borderColor: GREEN, backgroundColor: "#EAF5EF" },
  productText: { fontWeight: "700", color: "#12201A" },
  input: { borderWidth: 1, borderColor: "#E1E6E3", borderRadius: 12, padding: 12 },
  total: { marginTop: 6, fontWeight: "800", color: GREEN, fontSize: 18 },
  actions: { flexDirection: "row", gap: 10 },
  draft: { flex: 1, borderWidth: 1.5, borderColor: GREEN, borderRadius: 12, alignItems: "center", paddingVertical: 14, backgroundColor: "#fff" },
  draftText: { color: GREEN, fontWeight: "800" },
  send: { flex: 1.3, backgroundColor: GREEN, borderRadius: 12, alignItems: "center", paddingVertical: 14 },
  sendText: { color: "#fff", fontWeight: "800" },
});
