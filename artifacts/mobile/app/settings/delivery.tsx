import React, { useCallback, useState } from "react";
import {
  ActivityIndicator,
  Pressable,
  ScrollView,
  Switch,
  Text,
  TextInput,
  View,
} from "react-native";
import { useFocusEffect, useRouter } from "expo-router";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { AppHeader } from "@/components/shell/AppHeader";
import { useAuth } from "@/context/AuthContext";
import { useLanguage } from "@/context/LanguageContext";
import { useTheme } from "@/context/ThemeContext";
import { getApiBase } from "@/lib/api";
import {
  deliverySettingsCopy,
  deliverySettingsRequest,
  settingsForm,
  settingsPayload,
  type DeliverySettingsForm,
  type DeliverySettingsResponse,
} from "../../../../lib/marketplace-policy/market-delivery-settings";

export default function MarketDeliverySettingsScreen() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { token, isLoading: authLoading } = useAuth();
  const { lang } = useLanguage();
  const { isDark } = useTheme();
  const c = deliverySettingsCopy(lang);
  const [data, setData] = useState<DeliverySettingsResponse | null>(null);
  const [form, setForm] = useState<DeliverySettingsForm | null>(null);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
  const [retry, setRetry] = useState(0);
  const bg = isDark ? "#0F172A" : "#FFFFFF";
  const text = isDark ? "#F1F5F9" : "#15251D";
  const muted = isDark ? "#CBD5E1" : "#526359";
  const border = isDark ? "#475569" : "#CBD5E1";
  const accent = isDark ? "#86EFAC" : "#146C43";

  useFocusEffect(
    useCallback(() => {
      let active = true;
      setData(null);
      setForm(null);
      setError("");
      setMessage("");
      if (token)
        deliverySettingsRequest(getApiBase(), token)
          .then((result) => {
            if (active && "origins" in result) {
              setData(result);
              setForm(settingsForm(result));
            }
          })
          .catch((e) => {
            if (active) setError(e instanceof Error ? e.message : c.error);
          });
      return () => {
        active = false;
      };
    }, [token, retry, lang]),
  );

  const save = async () => {
    if (!token || !data || !form || busy) return;
    const payload = settingsPayload(form, data);
    if (!payload) {
      setError(c.invalid);
      return;
    }
    setBusy(true);
    setError("");
    setMessage("");
    try {
      await deliverySettingsRequest(getApiBase(), token, payload);
      setMessage(c.saved);
    } catch (e) {
      setError(e instanceof Error ? e.message : c.error);
    } finally {
      setBusy(false);
    }
  };
  const field = (label: string, value: string, change: (v: string) => void) => (
    <View style={{ gap: 6 }}>
      <Text style={{ color: text, fontWeight: "600" }}>{label}</Text>
      <TextInput
        accessibilityLabel={label}
        value={value}
        onChangeText={change}
        editable={!busy}
        keyboardType="decimal-pad"
        style={{
          borderColor: border,
          borderWidth: 1,
          borderRadius: 10,
          height: 48,
          color: text,
          backgroundColor: bg,
          paddingHorizontal: 12,
          fontSize: 16,
        }}
      />
    </View>
  );
  const action = (
    label: string,
    onPress: () => void,
    disabled = false,
    primary = false,
  ) => (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ disabled }}
      disabled={disabled}
      onPress={onPress}
      style={{
        opacity: disabled ? 0.5 : 1,
        backgroundColor: primary ? "#146C43" : bg,
        borderWidth: 1,
        borderColor: primary ? "#146C43" : border,
        borderRadius: 10,
        minHeight: 48,
        padding: 12,
        justifyContent: "center",
        alignItems: "center",
      }}
    >
      <Text style={{ color: primary ? "#FFF" : accent, fontWeight: "600" }}>
        {label}
      </Text>
    </Pressable>
  );
  return (
    <View style={{ flex: 1, backgroundColor: bg }}>
      <AppHeader
        title={c.title}
        showBack
        showMenu={false}
        showBell={false}
        showCart={false}
        showBrand={false}
      />
      <ScrollView
        keyboardShouldPersistTaps="handled"
        contentContainerStyle={{
          padding: 16,
          paddingBottom: 32 + insets.bottom,
          gap: 16,
        }}
      >
        <Text
          style={{
            color: muted,
            borderColor: border,
            borderWidth: 1,
            borderRadius: 10,
            padding: 12,
          }}
        >
          {c.preview}
        </Text>
        {error ? (
          <Text
            accessibilityRole="alert"
            accessibilityLiveRegion="polite"
            style={{ color: isDark ? "#FCA5A5" : "#B91C1C" }}
          >
            {error}
          </Text>
        ) : null}
        {message ? (
          <Text accessibilityLiveRegion="polite" style={{ color: accent }}>
            {message}
          </Text>
        ) : null}
        {!token && !authLoading ? (
          action(c.signIn, () => router.push("/auth/login"))
        ) : !data || !form ? (
          error ? (
            action(c.retry, () => setRetry((n) => n + 1))
          ) : (
            <ActivityIndicator accessibilityLabel={c.loading} color={accent} />
          )
        ) : (
          <>
            <Text style={{ color: text, fontWeight: "600" }}>
              {data.country} · {data.currency}
            </Text>
            {data.needsReview ? (
              <Text style={{ color: muted }}>{c.review}</Text>
            ) : null}
            <Text style={{ color: text, fontWeight: "700" }}>{c.origin}</Text>
            {data.origins.map((origin) => (
              <Pressable
                key={origin.id}
                accessibilityRole="radio"
                accessibilityState={{
                  checked: form.originAddressId === origin.id,
                  disabled: busy,
                }}
                disabled={busy}
                onPress={() => setForm({ ...form, originAddressId: origin.id })}
                style={{
                  padding: 12,
                  minHeight: 48,
                  borderColor:
                    form.originAddressId === origin.id ? accent : border,
                  borderWidth: form.originAddressId === origin.id ? 2 : 1,
                  borderRadius: 10,
                }}
              >
                <Text style={{ color: text, fontWeight: "600" }}>
                  {origin.label}
                </Text>
                <Text style={{ color: muted }}>
                  {origin.street}, {origin.city}
                </Text>
              </Pressable>
            ))}
            {!data.origins.length ? (
              <Text style={{ color: muted }}>{c.noOrigin}</Text>
            ) : null}
            {action(
              c.manage,
              () =>
                router.push({
                  pathname: "/addresses",
                  params: { kind: "ship_from" },
                }),
              busy,
            )}
            <View
              style={{ flexDirection: "row", alignItems: "center", gap: 12 }}
            >
              <Text style={{ color: text, flex: 1 }}>{c.enabled}</Text>
              <Switch
                accessibilityLabel={c.enabled}
                value={form.enabled}
                disabled={busy}
                onValueChange={(v) => setForm({ ...form, enabled: v })}
              />
            </View>
            {field(c.max, form.maxMiles, (v) =>
              setForm({ ...form, maxMiles: v }),
            )}
            {field(c.free, form.freeMiles, (v) =>
              setForm({ ...form, freeMiles: v }),
            )}
            <Text style={{ fontSize: 17, fontWeight: "700", color: text }}>
              {c.rates}
            </Text>
            <Text style={{ color: muted }}>{c.help}</Text>
            {form.tiers.map((tier, index) => (
              <View
                key={index}
                style={{
                  borderWidth: 1,
                  borderColor: border,
                  padding: 12,
                  gap: 12,
                  borderRadius: 12,
                }}
              >
                <Text style={{ fontWeight: "600", color: text }}>
                  {c.rates} {index + 1}
                </Text>
                {(["from", "to", "fee"] as const).map((key) => (
                  <View key={key}>
                    {field(
                      `${key === "fee" ? `${c.fee} (${data.currency})` : c[key]} · ${index + 1}`,
                      tier[key],
                      (v) =>
                        setForm({
                          ...form,
                          tiers: form.tiers.map((row, i) =>
                            i === index ? { ...row, [key]: v } : row,
                          ),
                        }),
                    )}
                  </View>
                ))}
                {action(
                  `${c.remove} ${index + 1}`,
                  () =>
                    setForm({
                      ...form,
                      tiers: form.tiers.filter((_, i) => index !== i),
                    }),
                  busy,
                )}
              </View>
            ))}
            {action(
              `+ ${c.add}`,
              () =>
                setForm({
                  ...form,
                  tiers: [
                    ...form.tiers,
                    {
                      from: form.tiers.at(-1)?.to ?? (form.freeMiles || "0"),
                      to: "",
                      fee: "",
                    },
                  ],
                }),
              busy || form.tiers.length >= 50,
            )}
            {action(
              busy ? c.loading : c.save,
              () => void save(),
              busy || !data.origins.length,
              true,
            )}
          </>
        )}
      </ScrollView>
    </View>
  );
}
