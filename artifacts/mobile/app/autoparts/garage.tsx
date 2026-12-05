import React, { useEffect, useState } from "react";
import { ActivityIndicator, Pressable, StyleSheet, Text, TextInput, View } from "react-native";
import { AutopartsShell } from "@/components/autoparts/AutopartsShell";
import { useAuth } from "@/context/AuthContext";
import { useLanguage } from "@/context/LanguageContext";
import { addAutopartsGarageVehicle, fetchAutopartsGarage, type AutopartsGarageVehicle } from "@/lib/autopartsApi";
import { autopartsTheme as T } from "@/lib/autopartsTheme";

export default function AutopartsGarageScreen() {
  const { t } = useLanguage();
  const { token } = useAuth();
  const [rows, setRows] = useState<AutopartsGarageVehicle[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [form, setForm] = useState({ make: "", model: "", year: "" });
  const [busy, setBusy] = useState(false);

  async function load() {
    try {
      setRows(await fetchAutopartsGarage({ token }));
      setError(null);
    } catch (e: any) {
      setRows([]);
      setError(e?.message || "Error");
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => { void load(); }, [token]);

  async function add() {
    setBusy(true);
    try {
      await addAutopartsGarageVehicle({ make: form.make, model: form.model, year: Number(form.year) }, { token });
      setForm({ make: "", model: "", year: "" });
      await load();
    } catch (e: any) {
      setError(e?.message || "Error");
    } finally {
      setBusy(false);
    }
  }

  return (
    <AutopartsShell title={t("autoparts_myGarage") || "Mon garage"}>
      <View style={styles.form}>
        {(["make", "model", "year"] as const).map((key) => (
          <TextInput
            key={key}
            style={styles.input}
            value={form[key]}
            onChangeText={(v) => setForm((f) => ({ ...f, [key]: v }))}
            placeholder={key}
            placeholderTextColor={T.muted}
          />
        ))}
        <Pressable testID="auto-garage-8c03cdf1" style={styles.btn} disabled={busy} onPress={() => void add()}>
          <Text style={styles.btnText}>{t("autoparts_addVehicle") || "Ajouter"}</Text>
        </Pressable>
      </View>
      {loading ? <ActivityIndicator color={T.accent} /> : error && rows.length === 0 ? (
        <Text style={styles.err}>{error}</Text>
      ) : rows.length === 0 ? (
        <Text style={styles.empty}>{t("autoparts_emptyGarageBody") || "Garage vide."}</Text>
      ) : rows.map((v) => (
        <View key={v.id} style={styles.card}>
          <Text style={styles.title}>{v.year} {v.make} {v.model}</Text>
        </View>
      ))}
    </AutopartsShell>
  );
}
const styles = StyleSheet.create({
  form: { marginBottom: 12 },
  input: { backgroundColor: T.white, borderWidth: 1, borderColor: T.border, borderRadius: 12, paddingHorizontal: 12, paddingVertical: 10, marginBottom: 8, color: T.ink },
  btn: { backgroundColor: T.greenSoft, borderRadius: 12, paddingVertical: 12, alignItems: "center" },
  btnText: { color: T.white, fontWeight: "800" },
  card: { backgroundColor: T.white, borderRadius: 12, borderWidth: 1, borderColor: T.border, padding: 12, marginBottom: 8 },
  title: { fontWeight: "800", color: T.ink },
  empty: { color: T.muted, textAlign: "center", marginTop: 16 },
  err: { color: "#B91C1C" },
});
