import { useFocusEffect } from "expo-router";
import React, { useCallback, useState } from "react";
import { ActivityIndicator, Alert, Pressable, StyleSheet, Text, View } from "react-native";
import { WholesaleGate } from "@/components/wholesale/WholesaleGate";
import { useLanguage } from "@/context/LanguageContext";
import { WholesaleShell } from "@/components/wholesale/WholesaleShell";
import { useAuth } from "@/context/AuthContext";
import { fetchSellerProfile, patchSellerProfile } from "@/lib/wholesaleApi";
import { wholesaleTheme as T } from "@/lib/wholesaleTheme";
import { useScreenText } from "@/hooks/useScreenText";

const PLANS = [
  { id: "free", title: "Free", meta: "Verified warehouse required · chat only", selectable: true },
  {
    id: "growth",
    title: "Growth",
    meta: "Paid tier unavailable for direct purchase in this view",
    selectable: false,
  },
  {
    id: "pro",
    title: "Pro",
    meta: "Paid tier unavailable for direct purchase in this view",
    selectable: false,
  },
] as const;

export default function SellerPlansScreen() {
  const tr = useScreenText();
  const { t } = useLanguage();
  const { token } = useAuth();
  const [plan, setPlan] = useState("free");
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    if (!token) return;
    setLoading(true);
    try {
      const p = await fetchSellerProfile({ token });
      setPlan(p.plan || "free");
    } catch (e: any) {
      setError(e?.message || tr("Could not load. Try again."));
    } finally {
      setLoading(false);
    }
  }, [token]);

  useFocusEffect(useCallback(() => { void load(); }, [load]));

  const select = async (next: string, selectable: boolean) => {
    if (!token) return;
    if (!selectable) {
      Alert.alert(
        tr("Plan preview"),
        tr("Only the Free wholesale plan is currently selectable in this view."),
      );
      return;
    }
    setSaving(true);
    setError(null);
    try {
      await patchSellerProfile({ plan: next }, { token });
      setPlan(next);
    } catch (e: any) {
      setError(e?.message || tr("Could not update plan"));
    } finally {
      setSaving(false);
    }
  };

  return (
    <WholesaleGate>
      <WholesaleShell
        title={t("wholesale_titlePlans") || "Plans"}
        subtitle={t("wholesale_subtitlePlans") || "Manage your active wholesale plan tier"}
      >
        {loading ? (
          <ActivityIndicator color={T.accent} />
        ) : (
          <View style={styles.list}>
            {error ? <Text style={styles.error}>{error}</Text> : null}
            {PLANS.map((p) => (
              <Pressable
                testID={`wholesale-plan-${p.id}`}
                key={p.id}
                style={[styles.card, plan === p.id && styles.cardOn, !p.selectable && styles.cardMuted]}
                onPress={() => void select(p.id, p.selectable)}
                disabled={saving}
              >
                <Text style={styles.title}>{tr(p.title)}</Text>
                <Text style={styles.meta}>{tr(p.meta)}</Text>
                {plan === p.id ? <Text style={styles.current}>{tr("Current")}</Text> : null}
                {!p.selectable ? <Text style={styles.blocked}>{tr("Purchase unavailable in app")}</Text> : null}
              </Pressable>
            ))}
          </View>
        )}
      </WholesaleShell>
    </WholesaleGate>
  );
}

const styles = StyleSheet.create({
  list: { gap: 10 },
  card: {
    backgroundColor: T.white,
    borderRadius: 12,
    padding: 14,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: T.line,
    gap: 4,
  },
  cardOn: { borderColor: T.accent, backgroundColor: T.accentSoft },
  cardMuted: { opacity: 0.72 },
  title: { fontSize: 16, fontWeight: "800", color: T.ink },
  meta: { fontSize: 13, color: T.muted },
  current: { marginTop: 4, color: T.accent, fontWeight: "800" },
  blocked: { marginTop: 4, color: "#B45309", fontWeight: "700", fontSize: 12 },
  error: { color: T.danger, fontWeight: "700" },
});
