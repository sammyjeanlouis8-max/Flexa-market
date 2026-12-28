/**
 * Phone login — POST /api/auth/send-otp, /auth/verify-otp, /auth/login-phone
 * Note: send/verify-otp handlers may be missing on some API builds (see blockers).
 */
import React, { useState } from "react";
import {
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";
import { useRouter } from "expo-router";
import AuthShell, {
  AUTH,
  AuthLink,
  AuthPrimaryButton,
} from "@/components/auth/AuthShell";
import { useAuth } from "@/context/AuthContext";
import { getBaseUrl } from "@/context/AuthContext";
import { useLanguage } from "@/context/LanguageContext";
import { getOrCreateDeviceId } from "@/lib/authApi";
import { fillI18n } from "@/lib/i18nLabel";
import { ISO_TO_COUNTRY, PHONE_COUNTRIES, getPhoneCountry } from "@/lib/phoneCountries";

export default function LoginPhoneScreen() {
  const router = useRouter();
  const { login } = useAuth();
  const { t } = useLanguage();
  const [step, setStep] = useState<1 | 2>(1);
  const [phoneIso, setPhoneIso] = useState("HT");
  const [phoneLocal, setPhoneLocal] = useState("");
  const [otp, setOtp] = useState("");
  const [eulaAccepted, setEulaAccepted] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [devCode, setDevCode] = useState<string | null>(null);
  const [channel, setChannel] = useState<"sms" | "email">("email");
  const [maskedEmail, setMaskedEmail] = useState<string | null>(null);

  const countryDef = getPhoneCountry(phoneIso)!;
  const countryName = ISO_TO_COUNTRY[phoneIso] ?? countryDef.name;
  const fullPhone = `${countryDef.dialCode}${phoneLocal.replace(/\D/g, "")}`;

  const sendOtp = async (_nextChannel: "sms" | "email" = "email") => {
    if (!phoneLocal.trim()) {
      setError(t("auth_enterPhone"));
      return;
    }
    setLoading(true);
    setError(null);
    try {
      // OTP is email-only (SMS delivery is disabled server-side).
      const res = await fetch(`${getBaseUrl()}/auth/send-otp`, {
        method: "POST",
        headers: { "Content-Type": "application/json", Accept: "application/json" },
        body: JSON.stringify({ phone: fullPhone, country: countryName, channel: "email" }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(
          data.error ||
            (res.status === 404
              ? t("auth_otpUnavailable")
              : fillI18n(t("auth_sendCodeStatus"), { status: res.status })),
        );
      }
      setChannel("email");
      setMaskedEmail(typeof data.maskedEmail === "string" ? data.maskedEmail : null);
      setDevCode(typeof data.devCode === "string" ? data.devCode : null);
      setStep(2);
    } catch (e) {
      setError(e instanceof Error ? e.message : t("auth_sendCodeFailed"));
    } finally {
      setLoading(false);
    }
  };

  const verifyAndLogin = async () => {
    if (otp.trim().length < 4) {
      setError(t("auth_enterCode"));
      return;
    }
    if (!eulaAccepted) {
      setError(t("auth_acceptEulaContinue"));
      return;
    }
    setLoading(true);
    setError(null);
    try {
      const verifyRes = await fetch(`${getBaseUrl()}/auth/verify-otp`, {
        method: "POST",
        headers: { "Content-Type": "application/json", Accept: "application/json" },
        body: JSON.stringify({ phone: fullPhone, country: countryName, code: otp.trim() }),
      });
      const verifyData = await verifyRes.json().catch(() => ({}));
      if (!verifyRes.ok) {
        throw new Error(
          verifyData.error ||
            (verifyRes.status === 404
              ? t("auth_verifyUnavailable")
              : t("auth_invalidCode")),
        );
      }
      const phoneToken = verifyData.phoneToken;
      if (!phoneToken) throw new Error(t("auth_noPhoneToken"));

      const deviceId = await getOrCreateDeviceId();
      const loginRes = await fetch(`${getBaseUrl()}/auth/login-phone`, {
        method: "POST",
        headers: { "Content-Type": "application/json", Accept: "application/json" },
        body: JSON.stringify({ phoneToken, eulaAccepted: true, deviceId }),
      });
      const loginData = await loginRes.json().catch(() => ({}));
      if (!loginRes.ok) {
        throw new Error(loginData.error || t("auth_phoneLoginFailed"));
      }
      if (!loginData.token) throw new Error(t("auth_loginFailed"));
      await login(loginData.token, loginData.user);
      router.replace("/");
    } catch (e) {
      setError(e instanceof Error ? e.message : t("auth_loginFailed"));
    } finally {
      setLoading(false);
    }
  };

  return (
    <AuthShell
      title={t("auth_phoneTitle")}
      subtitle={t("auth_phoneSubtitle")}
      footer={
        <View style={{ gap: 8, alignItems: "center" }}>
          <AuthLink label={t("auth_useEmail")} onPress={() => router.push("/auth/login")} />
          <AuthLink label={t("auth_createAccount")} onPress={() => router.push("/auth/register")} />
        </View>
      }
    >
      {step === 1 ? (
        <>
          <Text style={styles.label}>{t("auth_country")}</Text>
          <View style={styles.isoRow}>
            {PHONE_COUNTRIES.slice(0, 4).map((c) => (
              <Pressable testID="auto-login-phone-fa95120d"
                key={c.iso}
                style={[styles.isoChip, phoneIso === c.iso && styles.isoOn]}
                onPress={() => setPhoneIso(c.iso)}
              >
                <Text style={styles.isoText}>
                  {c.flag} {c.dialCode}
                </Text>
              </Pressable>
            ))}
          </View>
          <Text style={styles.label}>{t("auth_phone")}</Text>
          <View style={styles.phoneRow}>
            <Text style={styles.dial}>{countryDef.dialCode}</Text>
            <TextInput
              style={styles.phoneInput}
              value={phoneLocal}
              onChangeText={setPhoneLocal}
              keyboardType="phone-pad"
              placeholder={countryDef.example}
              placeholderTextColor="#9CA3AF"
            />
          </View>
          {error ? <Text style={styles.error}>{error}</Text> : null}
          <AuthPrimaryButton title={t("auth_sendCodeEmail")} onPress={() => void sendOtp("email")} disabled={loading} loading={loading} />
        </>
      ) : (
        <>
          <Text style={styles.hint}>
            {fillI18n(t("auth_codeSentEmail"), { email: maskedEmail || t("auth_yourEmail") })}
          </Text>
          {devCode ? <Text style={styles.dev}>{fillI18n(t("auth_devCode"), { code: devCode })}</Text> : null}
          <Text style={styles.label}>{t("auth_verificationCode")}</Text>
          <TextInput
            style={styles.input}
            value={otp}
            onChangeText={setOtp}
            keyboardType="number-pad"
            maxLength={8}
            placeholder={t("auth_codePlaceholder")}
            placeholderTextColor="#9CA3AF"
          />
          <Pressable testID="auto-login-phone-5c70e94c" style={styles.checkRow} onPress={() => setEulaAccepted((v) => !v)}>
            <View style={[styles.check, eulaAccepted && styles.checkOn]} />
            <Text style={styles.checkText}>
              {t("auth_acceptEulaTerms")}
            </Text>
          </Pressable>
          <Pressable testID="auto-login-phone-5bfcb068" onPress={() => router.push("/legal/eula")}>
            <Text style={styles.legalLink}>{t("auth_readEula")}</Text>
          </Pressable>
          {error ? <Text style={styles.error}>{error}</Text> : null}
          <AuthPrimaryButton
            title={t("auth_verifySignIn")}
            onPress={() => void verifyAndLogin()}
            disabled={loading}
            loading={loading}
          />
          <AuthLink label={t("auth_resendEmail")} onPress={() => void sendOtp("email")} />
          <AuthLink
            label={t("auth_changeNumber")}
            onPress={() => {
              setStep(1);
              setError(null);
              setChannel("email");
              setMaskedEmail(null);
            }}
          />
        </>
      )}
    </AuthShell>
  );
}

const styles = StyleSheet.create({
  label: { fontSize: 12, fontWeight: "700", color: AUTH.muted, marginBottom: 6, marginTop: 8 },
  isoRow: { flexDirection: "row", flexWrap: "wrap", gap: 8, marginBottom: 8 },
  isoChip: {
    borderWidth: 1,
    borderColor: AUTH.border,
    borderRadius: 999,
    paddingHorizontal: 10,
    paddingVertical: 6,
  },
  isoOn: { borderColor: AUTH.accent, backgroundColor: "#FFF7ED" },
  isoText: { fontWeight: "700", color: AUTH.fg, fontSize: 12 },
  phoneRow: {
    flexDirection: "row",
    alignItems: "center",
    borderWidth: 1,
    borderColor: AUTH.border,
    borderRadius: 12,
    overflow: "hidden",
    marginBottom: 8,
  },
  dial: {
    paddingHorizontal: 12,
    fontWeight: "800",
    color: AUTH.fg,
    backgroundColor: "#F8FAFC",
    height: 48,
    textAlignVertical: "center",
    paddingTop: 14,
  },
  phoneInput: { flex: 1, height: 48, paddingHorizontal: 12, color: AUTH.fg },
  input: {
    borderWidth: 1,
    borderColor: AUTH.border,
    borderRadius: 12,
    height: 48,
    paddingHorizontal: 12,
    color: AUTH.fg,
    marginBottom: 8,
  },
  hint: { color: AUTH.muted, marginBottom: 4 },
  dev: { color: AUTH.accent, fontWeight: "700", marginBottom: 8 },
  checkRow: { flexDirection: "row", alignItems: "center", gap: 10, marginVertical: 8 },
  check: {
    width: 20,
    height: 20,
    borderRadius: 4,
    borderWidth: 1,
    borderColor: AUTH.border,
  },
  checkOn: { backgroundColor: AUTH.accent, borderColor: AUTH.accent },
  checkText: { flex: 1, color: AUTH.fg, fontSize: 13 },
  legalLink: { color: AUTH.accent, fontWeight: "700", marginBottom: 8 },
  error: { color: "#DC2626", marginBottom: 8, fontSize: 13 },
});
