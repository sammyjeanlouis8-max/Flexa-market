import { useRouter } from "expo-router";
import React, { useState } from "react";
import { Pressable, StyleSheet, Text, TextInput, View } from "react-native";
import { AutopartsShell } from "@/components/autoparts/AutopartsShell";
import { useAuth } from "@/context/AuthContext";
import { useLanguage } from "@/context/LanguageContext";
import { useMarketplace } from "@/context/MarketplaceContext";
import { registerAutopartsStore } from "@/lib/autopartsApi";
import { autopartsTheme as T } from "@/lib/autopartsTheme";

export default function AutopartsRegisterScreen() {
  const { t } = useLanguage();
  const { token, user } = useAuth();
  const { country } = useMarketplace();
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const initialCountry = (user?.country || country || "").trim();
  const [form, setForm] = useState({
    name: "",
    phone: "",
    city: "",
    country: initialCountry,
    description: "",
  });

  async function submit() {
    setBusy(true); setError(null);
    try {
      await registerAutopartsStore(form, { token });
      router.push("/autoparts/status" as any);
    } catch (e: any) {
      setError(e?.message || "Error");
    } finally {
      setBusy(false);
    }
  }

  return (
    <AutopartsShell title={t("autoparts_registerCta") || "Register your Autoparts store"}>
      {(["name", "phone", "city", "country"] as const).map((key) => (
        <TextInput
          key={key}
          style={styles.input}
          value={form[key]}
          onChangeText={(v) => setForm((f) => ({ ...f, [key]: v }))}
          placeholder={key}
          placeholderTextColor={T.muted}
        />
      ))}
      <TextInput
        style={[styles.input, { height: 80 }]}
        value={form.description}
        onChangeText={(v) => setForm((f) => ({ ...f, description: v }))}
        placeholder="description"
        placeholderTextColor={T.muted}
        multiline
      />
      {error ? <Text style={styles.err}>{error}</Text> : null}
      <Pressable style={styles.btn} disabled={busy} onPress={() => void submit()}>
        <Text style={styles.btnText}>{busy ? "…" : (t("autoparts_submitRegistration") || "Soumettre")}</Text>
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
