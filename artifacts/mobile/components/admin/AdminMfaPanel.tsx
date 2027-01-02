import React, { useCallback, useEffect, useState } from "react";
import { ActivityIndicator, Pressable, ScrollView, Text, TextInput } from "react-native";
import { useAuth } from "@/context/AuthContext";
import { apiRequest } from "@/lib/request";
import { useControlUI } from "./ControlUI";

/** Set up or pass two-step verification before the admin tools open. */
export function AdminMfaPanel() {
  const c = useControlUI();
  const { token, replaceToken } = useAuth();
  const [enabled, setEnabled] = useState<boolean | null>(null);
  const [secret, setSecret] = useState<string | null>(null);
  const [code, setCode] = useState("");
  const [recovery, setRecovery] = useState<{ codes: string[]; token: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const run = useCallback(async (task: () => Promise<void>) => {
    setBusy(true);
    setError(null);
    try {
      await task();
    } catch (e) {
      setError(e instanceof Error && e.message ? e.message : c.tr("mfaFailed"));
    } finally {
      setBusy(false);
    }
  }, [c.lang]); // eslint-disable-line react-hooks/exhaustive-deps

  const load = useCallback(() => run(async () => {
    const status = await apiRequest<{ enabled: boolean }>("/admin/mfa/status", { token });
    setEnabled(status.enabled);
  }), [run, token]);

  useEffect(() => { void load(); }, [load]);

  const enroll = () => run(async () => {
    const res = await apiRequest<{ secret: string }>("/admin/mfa/enroll", { token, body: {} });
    setSecret(res.secret);
  });
  const submit = () => run(async () => {
    const body = { code: code.trim() };
    if (enabled) {
      const res = await apiRequest<{ token: string }>("/admin/mfa/verify", { token, body });
      await replaceToken(res.token);
      return;
    }
    const res = await apiRequest<{ token: string; recoveryCodes: string[] }>("/admin/mfa/confirm", { token, body });
    setRecovery({ codes: res.recoveryCodes, token: res.token });
  });

  const text = { color: c.text, fontSize: 15, lineHeight: 22 };
  const button = (label: string, onPress: () => void, disabled = busy) => (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ disabled }}
      disabled={disabled}
      onPress={onPress}
      style={{ backgroundColor: c.green, opacity: disabled ? 0.5 : 1, borderRadius: 12, padding: 14, alignItems: "center" }}
    >
      <Text style={{ color: c.card, fontWeight: "700" }}>{label}</Text>
    </Pressable>
  );

  return (
    <ScrollView testID="admin-mfa-panel" keyboardShouldPersistTaps="handled" contentContainerStyle={{ padding: 20, gap: 16 }}>
      <Text accessibilityRole="header" style={{ color: c.text, fontSize: 20, fontWeight: "700" }}>{c.tr("mfaTitle")}</Text>
      {recovery ? (
        <>
          <Text style={text}>{c.tr("mfaRecovery")}</Text>
          <Text selectable style={{ ...text, letterSpacing: 1 }}>{recovery.codes.join("\n")}</Text>
          {button(c.tr("mfaSaved"), () => void run(() => replaceToken(recovery.token)))}
        </>
      ) : enabled === null ? (
        error ? button(c.tr("accessRefresh"), () => void load()) : <ActivityIndicator color={c.green} />
      ) : (
        <>
          <Text style={text}>{c.tr(enabled ? "mfaVerifyHelp" : "mfaSetupHelp")}</Text>
          {!enabled && !secret ? button(c.tr("mfaStart"), () => void enroll()) : (
            <>
              {secret ? <Text selectable style={{ ...text, fontWeight: "700", letterSpacing: 1 }}>{secret}</Text> : null}
              <TextInput
                accessibilityLabel={c.tr("mfaCode")}
                placeholder={c.tr("mfaCode")}
                placeholderTextColor={c.muted}
                value={code}
                onChangeText={setCode}
                autoCapitalize="none"
                autoCorrect={false}
                autoComplete="one-time-code"
                keyboardType={enabled ? "default" : "number-pad"}
                style={{ borderWidth: 1, borderColor: c.border, borderRadius: 12, padding: 14, color: c.text, fontSize: 18 }}
              />
              {button(c.tr("mfaVerify"), () => void submit(), busy || code.trim().length < 6)}
            </>
          )}
        </>
      )}
      {error ? <Text accessibilityRole="alert" style={{ color: c.danger }}>{error}</Text> : null}
    </ScrollView>
  );
}
