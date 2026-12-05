import { useRouter } from "expo-router";
import React, { useState } from "react";
import { Pressable, StyleSheet, Text, TextInput } from "react-native";
import { AutopartsShell } from "@/components/autoparts/AutopartsShell";
import { useAuth } from "@/context/AuthContext";
import { useLanguage } from "@/context/LanguageContext";
import { createAutopartsRequest } from "@/lib/autopartsApi";
import { autopartsTheme as T } from "@/lib/autopartsTheme";

export default function AutopartsRequestScreen() {
  const { t } = useLanguage();
  const { token } = useAuth();
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [form, setForm] = useState({ title: "", vehicleMake: "", vehicleModel: "", vehicleYear: "", oemNumber: "", description: "" });

  async function submit() {
    setBusy(true); setError(null);
    try {
      await createAutopartsRequest({
        ...form,
        vehicleYear: form.vehicleYear ? Number(form.vehicleYear) : undefined,
      }, { token });
      router.push("/autoparts/offers" as any);
    } catch (e: any) {
      setError(e?.message || "Error");
    } finally {
      setBusy(false);
    }
  }

  return (
    <AutopartsShell title={t("autoparts_requestPart") || "Demande de pièce"}>
      {(["title", "vehicleMake", "vehicleModel", "vehicleYear", "oemNumber"] as const).map((key) => (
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
      <Pressable testID="auto-request-f11e4a5b" style={styles.btn} disabled={busy} onPress={() => void submit()}>
        <Text style={styles.btnText}>{busy ? "…" : (t("autoparts_submitRequest") || "Envoyer")}</Text>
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
