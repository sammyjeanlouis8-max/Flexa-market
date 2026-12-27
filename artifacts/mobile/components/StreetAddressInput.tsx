import React, { useEffect, useState } from "react";
import { ActivityIndicator, Pressable, StyleSheet, Text, TextInput, View } from "react-native";
import { getApiBase } from "@/lib/api";
import { useLanguage } from "@/context/LanguageContext";
import { fetchDeliveryAddressSuggestions, type DeliveryAddressSuggestion } from "../../../lib/marketplace-policy/delivery-address-suggestions";

type Props = {
  label?: string; value: string; country: string; token?: string | null; disabled?: boolean;
  onChange: (value: string) => void; onSelect: (address: DeliveryAddressSuggestion) => void;
};
export function StreetAddressInput({ label, value, country, token, disabled, onChange, onSelect }: Props) {
  const { tx, lang } = useLanguage();
  const [query, setQuery] = useState<{ value: string; country: string } | null>(null);
  const [results, setResults] = useState<DeliveryAddressSuggestion[]>([]);
  const [loading, setLoading] = useState(false);
  const active = !disabled && !!token && query?.value === value && query.country === country && value.trim().length >= 3 && !!country;
  useEffect(() => {
    setResults([]); setLoading(false);
    if (!active || !token) return;
    const ctrl = new AbortController();
    const timer = setTimeout(() => {
      setLoading(true);
      fetchDeliveryAddressSuggestions({ apiBase: getApiBase(), token, street: value, country, signal: ctrl.signal, lang })
        .then(rows => { if (!ctrl.signal.aborted) setResults(rows); })
        .catch(() => { if (!ctrl.signal.aborted) setResults([]); })
        .finally(() => { if (!ctrl.signal.aborted) setLoading(false); });
    }, 450);
    return () => { clearTimeout(timer); ctrl.abort(); };
  }, [active, value, country, token, lang]);
  return <View style={styles.wrap}>
    {label ? <Text style={styles.label}>{label}</Text> : null}
    <TextInput style={styles.input} value={value} editable={!disabled} maxLength={160} autoCapitalize="words"
      placeholder={tx("market_street", "Street address")} testID="delivery-street-autocomplete"
      onChangeText={next => { setResults([]); setQuery({ value: next, country }); onChange(next); }} />
    {active && loading ? <ActivityIndicator size="small" /> : null}
    {active && results.map(item => <Pressable key={item.id} style={styles.row} accessibilityRole="button"
      onPress={() => { setQuery(null); setResults([]); onSelect(item); }}>
      <Text style={styles.text}>{item.label}</Text>
    </Pressable>)}
    {active ? <Pressable accessibilityRole="button" onPress={() => { setQuery(null); setResults([]); }} style={styles.row}>
      <Text style={styles.manual}>{tx("market_useEnteredAddress", "Use entered address")}</Text>
    </Pressable> : null}
  </View>;
}
const styles = StyleSheet.create({
  wrap: { gap: 6, marginBottom: 8 },
  label: { fontSize: 13, fontWeight: "600", color: "#475569" },
  input: { paddingHorizontal: 12, paddingVertical: 11, minHeight: 46, backgroundColor: "#F8FAFC", borderWidth: 1, borderColor: "#CBD5E1", borderRadius: 10, color: "#0F172A" },
  row: { padding: 11, backgroundColor: "#F8FAFC", borderRadius: 8 },
  text: { color: "#0F172A", fontSize: 14 },
  manual: { color: "#146C43", fontWeight: "600" },
});
