import { useFocusEffect } from "expo-router";
import React, { useCallback, useState } from "react";
import {
  ActivityIndicator,
  Pressable,
  StyleSheet,
  Switch,
  Text,
  TextInput,
  View,
} from "react-native";
import { WholesaleGate } from "@/components/wholesale/WholesaleGate";
import { WholesaleShell } from "@/components/wholesale/WholesaleShell";
import { useAuth } from "@/context/AuthContext";
import { fetchSellerSettings, putSellerSettings } from "@/lib/wholesaleApi";
import { wholesaleTheme as T } from "@/lib/wholesaleTheme";

export default function SellerSettingsScreen() {
  const { token } = useAuth();
  const [company, setCompany] = useState("");
  const [showStock, setShowStock] = useState(true);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [ok, setOk] = useState(false);

  const load = useCallback(async () => {
    if (!token) return;
    setLoading(true);
    setError(null);
    try {
      const s = await fetchSellerSettings({ token });
      setCompany(s.company || "");
      setShowStock(s.showStock !== false);
    } catch (e: any) {
      setError(e?.message || "Failed to load settings");
    } finally {
      setLoading(false);
    }
  }, [token]);

  useFocusEffect(
    useCallback(() => {
      void load();
    }, [load]),
  );

  const save = async () => {
    if (!token) return;
    setSaving(true);
    setError(null);
    setOk(false);
    try {
      await putSellerSettings(
        {
          company: company.trim().slice(0, 160),
          showStock,
          chatAuto: false,
        },
        { token },
      );
      setOk(true);
    } catch (e: any) {
      setError(e?.message || "Save failed");
    } finally {
      setSaving(false);
    }
  };

  return (
    <WholesaleGate>
      <WholesaleShell
        title="Seller settings"
        subtitle="Company profile · stock visibility · chat-only (no auto-reply)"
      >
        {loading ? (
          <ActivityIndicator color={T.accent} />
        ) : (
          <View style={styles.form} testID="wholesale-seller-settings">
            {error ? <Text style={styles.error}>{error}</Text> : null}
            {ok ? <Text style={styles.ok}>Saved.</Text> : null}
            <Text style={styles.fieldLabel}>Company / store name</Text>
            <TextInput
              value={company}
              onChangeText={setCompany}
              placeholder="Official store name"
              placeholderTextColor={T.muted}
              style={styles.input}
              testID="wholesale-settings-company"
            />
            <Row label="Show stock publicly" value={showStock} onChange={setShowStock} />
            <Row label="Auto-reply (unavailable)" value={false} onChange={() => {}} disabled />
            <Text style={styles.hint}>
              Flexa Wholesale is chat-only. Auto-reply stays off — negotiate MOQ and packaging in chat.
            </Text>
            <Pressable
              testID="wholesale-settings-save"
              style={styles.btn}
              onPress={() => void save()}
              disabled={saving}
            >
              <Text style={styles.btnText}>{saving ? "Saving…" : "Save settings"}</Text>
            </Pressable>
          </View>
        )}
      </WholesaleShell>
    </WholesaleGate>
  );
}

function Row({
  label,
  value,
  onChange,
  disabled,
}: {
  label: string;
  value: boolean;
  onChange: (v: boolean) => void;
  disabled?: boolean;
}) {
  return (
    <View style={styles.row}>
      <Text style={styles.label}>{label}</Text>
      <Switch value={value} onValueChange={onChange} disabled={disabled} />
    </View>
  );
}

const styles = StyleSheet.create({
  form: { gap: 12 },
  fieldLabel: { fontSize: 12, fontWeight: "700", color: T.muted, textTransform: "uppercase" },
  input: {
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: T.line,
    backgroundColor: T.white,
    borderRadius: 12,
    paddingHorizontal: 12,
    paddingVertical: 12,
    color: T.ink,
    fontWeight: "600",
  },
  row: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    backgroundColor: T.white,
    borderRadius: 12,
    padding: 14,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: T.line,
  },
  label: { fontSize: 14, fontWeight: "600", color: T.ink, flex: 1, paddingRight: 12 },
  hint: { fontSize: 12, color: T.muted, lineHeight: 18 },
  btn: { backgroundColor: T.accent, borderRadius: 12, paddingVertical: 14, alignItems: "center" },
  btnText: { color: T.white, fontWeight: "800" },
  error: { color: T.danger, fontWeight: "700" },
  ok: { color: T.accent, fontWeight: "700" },
});
