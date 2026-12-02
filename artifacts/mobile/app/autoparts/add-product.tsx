import { useLocalSearchParams, useRouter } from "expo-router";
import React, { useState } from "react";
import { Pressable, StyleSheet, Text, TextInput } from "react-native";
import { AutopartsShell } from "@/components/autoparts/AutopartsShell";
import { useAuth } from "@/context/AuthContext";
import { useLanguage } from "@/context/LanguageContext";
import { createAutopartsListing } from "@/lib/autopartsApi";
import { autopartsTheme as T } from "@/lib/autopartsTheme";

export default function AutopartsAddProductScreen() {
  const { t } = useLanguage();
  const { token } = useAuth();
  const router = useRouter();
  const { storeId } = useLocalSearchParams<{ storeId?: string }>();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [form, setForm] = useState({ title: "", price: "", brand: "", oemNumber: "", barcode: "", condition: "new" });

  async function submit() {
    if (!storeId) { setError("Store ID required"); return; }
    setBusy(true); setError(null);
    try {
      const listing = await createAutopartsListing({
        storeId: Number(storeId),
        title: form.title,
        price: Number(form.price),
        brand: form.brand || undefined,
        oemNumber: form.oemNumber || undefined,
        barcode: form.barcode || undefined,
        condition: form.condition,
        currency: "USD",
      }, { token });
      router.push(`/autoparts/product/${listing.id}` as any);
    } catch (e: any) {
      setError(e?.message || "Error");
    } finally {
      setBusy(false);
    }
  }

  return (
    <AutopartsShell title={t("autoparts_addProduct") || "Ajouter un produit"}>
      {(["title", "price", "brand", "oemNumber", "barcode"] as const).map((key) => (
        <TextInput
          key={key}
          style={styles.input}
          value={form[key]}
          onChangeText={(v) => setForm((f) => ({ ...f, [key]: v }))}
          placeholder={key}
          placeholderTextColor={T.muted}
        />
      ))}
      {error ? <Text style={styles.err}>{error}</Text> : null}
      <Pressable style={styles.btn} disabled={busy} onPress={() => void submit()}>
        <Text style={styles.btnText}>{busy ? "…" : (t("autoparts_saveProduct") || "Enregistrer")}</Text>
      </Pressable>
    </AutopartsShell>
  );
}
const styles = StyleSheet.create({
  input: { backgroundColor: T.white, borderWidth: 1, borderColor: T.border, borderRadius: 12, paddingHorizontal: 12, paddingVertical: 12, marginBottom: 8, color: T.ink },
  btn: { backgroundColor: T.greenSoft, borderRadius: 12, paddingVertical: 14, alignItems: "center", marginTop: 8 },
  btnText: { color: T.white, fontWeight: "800" },
  err: { color: "#B91C1C", marginBottom: 8 },
});
