import { useFocusEffect } from "expo-router";
import * as WebBrowser from "expo-web-browser";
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
import { NativePhotoField } from "@/components/media/NativePhotoField";
import { WholesaleGate } from "@/components/wholesale/WholesaleGate";
import { WholesaleShell } from "@/components/wholesale/WholesaleShell";
import { useAuth } from "@/context/AuthContext";
import { useLanguage } from "@/context/LanguageContext";
import {
  createStripeConnectDashboardLink,
  createStripeConnectOnboardLink,
  fetchStripeConnectStatus,
} from "@/lib/stripeConnectApi";
import { fetchSellerSettings, putSellerSettings } from "@/lib/wholesaleApi";
import { wholesaleTheme as T } from "@/lib/wholesaleTheme";
import { useScreenText } from "@/hooks/useScreenText";

export default function SellerSettingsScreen() {
  const tr = useScreenText();
  const { token } = useAuth();
  const { t } = useLanguage();
  const [company, setCompany] = useState("");
  const [showStock, setShowStock] = useState(true);
  const [logoUrl, setLogoUrl] = useState<string | null>(null);
  const [coverUrl, setCoverUrl] = useState<string | null>(null);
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
      setLogoUrl(s.logoUrl ?? null);
      setCoverUrl(s.coverUrl ?? null);
    } catch (e: any) {
      setError(e?.message || tr("Could not load. Try again."));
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
          logoUrl: logoUrl || null,
          coverUrl: coverUrl || null,
        },
        { token },
      );
      setOk(true);
    } catch (e: any) {
      setError(e?.message || tr("Save failed"));
    } finally {
      setSaving(false);
    }
  };

  return (
    <WholesaleGate>
      <WholesaleShell
        title={t("wholesale_titleSellerSettings") || "Seller settings"}
        subtitle={t("wholesale_subtitleSellerSettings") || "Company profile · stock visibility · Stripe Connect payouts"}
        showHeaderSell={false}
        backHref="/wholesale/seller"
      >
        {loading ? (
          <ActivityIndicator color={T.accent} />
        ) : (
          <View style={styles.form} testID="wholesale-seller-settings">
            {error ? <Text style={styles.error}>{error}</Text> : null}
            {ok ? <Text style={styles.ok}>{tr("Saved.")}</Text> : null}
            <Text style={styles.fieldLabel}>{tr("Company / store name")}</Text>
            <TextInput
              value={company}
              onChangeText={setCompany}
              placeholder={tr("Official store name")}
              placeholderTextColor={T.muted}
              style={styles.input}
              testID="wholesale-settings-company"
            />
            <NativePhotoField
              token={token}
              value={coverUrl ? [coverUrl] : []}
              onChange={(urls) => setCoverUrl(urls[0] || null)}
              max={1}
              variant="wide"
              aspect={[16, 9]}
              label={tr("Company cover photo")}
              addLabel="Photo Picker"
              testID="wholesale-settings-cover"
            />
            <NativePhotoField
              token={token}
              value={logoUrl ? [logoUrl] : []}
              onChange={(urls) => setLogoUrl(urls[0] || null)}
              max={1}
              variant="circle"
              aspect={[1, 1]}
              label={tr("Company logo")}
              addLabel="Photo Picker"
              testID="wholesale-settings-logo"
            />
            <Row label={tr("Show stock publicly")} value={showStock} onChange={setShowStock} />
            <Row label={tr("Auto-reply (unavailable)")} value={false} onChange={() => {}} disabled />
            <Text style={styles.hint}>
              {tr("Auto-reply stays off — negotiate MOQ and packaging in chat. Quote payments settle via Stripe.")}
            </Text>
            <Text style={styles.fieldLabel}>{t("wholesale_connectPayouts") || "Connect payouts"}</Text>
            <Pressable
              testID="wholesale-settings-connect"
              style={[styles.btn, { backgroundColor: T.white, borderWidth: StyleSheet.hairlineWidth, borderColor: T.line }]}
              onPress={() => {
                if (!token) return;
                void (async () => {
                  try {
                    const status = await fetchStripeConnectStatus({ token });
                    const link =
                      status.stripeAccountStatus === "active"
                        ? await createStripeConnectDashboardLink({ token })
                        : await createStripeConnectOnboardLink({ token });
                    await WebBrowser.openBrowserAsync(link.url, {
                      enableDefaultShareMenuItem: false,
                      showInRecents: true,
                    });
                  } catch (e: unknown) {
                    setError(e instanceof Error ? e.message : "Stripe Connect unavailable");
                  }
                })();
              }}
            >
              <Text style={[styles.btnText, { color: T.ink }]}>
                {t("wholesale_openPayoutSetup") || "Open Stripe Connect payout setup"}
              </Text>
            </Pressable>
            <Text style={styles.hint}>
              {t("wholesale_deliveryRuleHint") ||
                "Haiti delivery uses Flexa Livrezon. Other countries use carrier + tracking. Pickup OK."}
            </Text>
            <Pressable
              testID="wholesale-settings-save"
              style={styles.btn}
              onPress={() => void save()}
              disabled={saving}
            >
              <Text style={styles.btnText}>{saving ? tr("Saving…") : tr("Save settings")}</Text>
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
  form: { gap: 16 },
  fieldLabel: { fontSize: 12, fontWeight: "700", color: T.muted, textTransform: "uppercase", marginTop: 4 },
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
