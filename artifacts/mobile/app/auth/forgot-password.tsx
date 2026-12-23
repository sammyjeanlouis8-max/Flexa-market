/**
 * Account recovery — /api/recovery/* flow (OTP + optional security questions).
 */
import React, { useEffect, useState } from "react";
import { Pressable, StyleSheet, Text, TextInput, View } from "react-native";
import { useRouter } from "expo-router";
import AuthShell, { AUTH, AuthLink, AuthPrimaryButton } from "@/components/auth/AuthShell";
import { getBaseUrl } from "@/context/AuthContext";
import { useLanguage } from "@/context/LanguageContext";
import { fillI18n } from "@/lib/i18nLabel";

type Step = "identify" | "otp" | "questions" | "reset" | "done";
type SecurityQuestion = { key: string; text: string };

export default function ForgotPasswordScreen() {
  const router = useRouter();
  const { t } = useLanguage();
  const [step, setStep] = useState<Step>("identify");
  const [identifier, setIdentifier] = useState("");
  const [sessionToken, setSessionToken] = useState("");
  const [maskedDest, setMaskedDest] = useState("");
  const [otp, setOtp] = useState("");
  const [securityQuestions, setSecurityQuestions] = useState<SecurityQuestion[]>([]);
  const [sqAnswers, setSqAnswers] = useState<string[]>([]);
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [resendCooldown, setResendCooldown] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const [showAlternate, setShowAlternate] = useState(false);

  useEffect(() => {
    if (resendCooldown <= 0) return;
    const id = setTimeout(() => setResendCooldown((c) => c - 1), 1000);
    return () => clearTimeout(id);
  }, [resendCooldown]);

  const start = async () => {
    if (!identifier.trim()) {
      setError(t("auth_enterEmailOrPhone"));
      return;
    }
    setSubmitting(true);
    setError(null);
    try {
      const res = await fetch(`${getBaseUrl()}/recovery/start`, {
        method: "POST",
        headers: { "Content-Type": "application/json", Accept: "application/json" },
        body: JSON.stringify({ identifier: identifier.trim() }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || t("auth_recoveryStartFailed"));
      setSessionToken(data.sessionToken ?? "");
      setMaskedDest(data.maskedDestination ?? "");
      setResendCooldown(60);
      setStep("otp");
    } catch (e) {
      setError(e instanceof Error ? e.message : t("auth_recoveryStartFailed"));
    } finally {
      setSubmitting(false);
    }
  };

  const verifyOtp = async () => {
    if (otp.trim().length !== 6) {
      setError(t("auth_enter6Digit"));
      return;
    }
    setSubmitting(true);
    setError(null);
    try {
      const res = await fetch(`${getBaseUrl()}/recovery/verify-otp`, {
        method: "POST",
        headers: { "Content-Type": "application/json", Accept: "application/json" },
        body: JSON.stringify({ sessionToken, code: otp.trim() }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        if (data.useSecurityQuestions) setShowAlternate(true);
        throw new Error(data.error || t("auth_invalidCode"));
      }
      setStep("reset");
    } catch (e) {
      setError(e instanceof Error ? e.message : t("auth_verifyFailed"));
    } finally {
      setSubmitting(false);
    }
  };

  const resend = async () => {
    if (resendCooldown > 0) return;
    setSubmitting(true);
    setError(null);
    try {
      const res = await fetch(`${getBaseUrl()}/recovery/resend-otp`, {
        method: "POST",
        headers: { "Content-Type": "application/json", Accept: "application/json" },
        body: JSON.stringify({ sessionToken }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || t("auth_resendFailed"));
      setOtp("");
      setResendCooldown(60);
      setShowAlternate(false);
    } catch (e) {
      setError(e instanceof Error ? e.message : t("auth_resendFailedGeneric"));
    } finally {
      setSubmitting(false);
    }
  };

  const loadQuestions = async () => {
    setSubmitting(true);
    setError(null);
    try {
      const res = await fetch(`${getBaseUrl()}/recovery/get-questions`, {
        method: "POST",
        headers: { "Content-Type": "application/json", Accept: "application/json" },
        body: JSON.stringify({ sessionToken }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || t("auth_noQuestions"));
      setSecurityQuestions(data.questions ?? []);
      setSqAnswers(new Array((data.questions ?? []).length).fill(""));
      setStep("questions");
    } catch (e) {
      setError(e instanceof Error ? e.message : t("auth_loadQuestionsFailed"));
    } finally {
      setSubmitting(false);
    }
  };

  const verifySecurity = async () => {
    if (sqAnswers.some((a) => !a.trim())) {
      setError(t("auth_answerAll"));
      return;
    }
    setSubmitting(true);
    setError(null);
    try {
      const answers = securityQuestions.map((q, i) => ({ key: q.key, answer: sqAnswers[i] }));
      const res = await fetch(`${getBaseUrl()}/recovery/verify-security`, {
        method: "POST",
        headers: { "Content-Type": "application/json", Accept: "application/json" },
        body: JSON.stringify({ sessionToken, answers }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || t("auth_answersIncorrect"));
      setStep("reset");
    } catch (e) {
      setError(e instanceof Error ? e.message : t("auth_verifyFailed"));
    } finally {
      setSubmitting(false);
    }
  };

  const resetPassword = async () => {
    if (password.length < 8) {
      setError(t("auth_passwordMin8"));
      return;
    }
    if (password !== confirmPassword) {
      setError(t("auth_passwordsDoNotMatch"));
      return;
    }
    setSubmitting(true);
    setError(null);
    try {
      const res = await fetch(`${getBaseUrl()}/recovery/reset-password`, {
        method: "POST",
        headers: { "Content-Type": "application/json", Accept: "application/json" },
        body: JSON.stringify({ sessionToken, password }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || t("auth_resetFailed"));
      setStep("done");
    } catch (e) {
      setError(e instanceof Error ? e.message : t("auth_resetFailed"));
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <AuthShell
      title={step === "done" ? t("auth_passwordUpdated") : t("auth_resetPassword")}
      subtitle={
        step === "identify"
          ? t("auth_resetIdentifySub")
          : step === "otp"
            ? fillI18n(t("auth_resetOtpSub"), { dest: maskedDest || t("auth_yourInbox") })
            : step === "questions"
              ? t("auth_resetQuestionsSub")
              : step === "reset"
                ? t("auth_resetNewSub")
                : t("auth_resetDoneSub")
      }
      footer={<AuthLink label={t("auth_backToLogin")} onPress={() => router.replace("/auth/login")} />}
    >
      {step === "identify" ? (
        <>
          <Text style={styles.label}>{t("auth_emailOrPhone")}</Text>
          <TextInput
            style={styles.input}
            testID="input-reset-identifier"
            value={identifier}
            onChangeText={setIdentifier}
            autoCapitalize="none"
            placeholder="you@email.com"
            placeholderTextColor="#9CA3AF"
          />
          {error ? <Text style={styles.error}>{error}</Text> : null}
          <AuthPrimaryButton title={t("auth_continue")} onPress={() => void start()} loading={submitting} disabled={submitting} />
        </>
      ) : null}

      {step === "otp" ? (
        <>
          <TextInput
            style={styles.input}
            value={otp}
            onChangeText={setOtp}
            keyboardType="number-pad"
            maxLength={6}
            placeholder={t("auth_codePlaceholder")}
            placeholderTextColor="#9CA3AF"
          />
          {error ? <Text style={styles.error}>{error}</Text> : null}
          <AuthPrimaryButton title={t("auth_verifyCode")} onPress={() => void verifyOtp()} loading={submitting} disabled={submitting} />
          <AuthLink
            label={resendCooldown > 0 ? fillI18n(t("auth_resendIn"), { seconds: resendCooldown }) : t("auth_resendCode")}
            onPress={() => void resend()}
          />
          {showAlternate ? (
            <AuthLink label={t("auth_useQuestions")} onPress={() => void loadQuestions()} />
          ) : null}
        </>
      ) : null}

      {step === "questions" ? (
        <>
          {securityQuestions.map((q, i) => (
            <View key={q.key}>
              <Text style={styles.label}>{q.text}</Text>
              <TextInput
                style={styles.input}
                value={sqAnswers[i] || ""}
                onChangeText={(v) =>
                  setSqAnswers((prev) => {
                    const next = [...prev];
                    next[i] = v;
                    return next;
                  })
                }
                placeholder={t("auth_yourAnswer")}
                placeholderTextColor="#9CA3AF"
              />
            </View>
          ))}
          {error ? <Text style={styles.error}>{error}</Text> : null}
          <AuthPrimaryButton
            title={t("auth_continue")}
            onPress={() => void verifySecurity()}
            loading={submitting}
            disabled={submitting}
          />
        </>
      ) : null}

      {step === "reset" ? (
        <>
          <Text style={styles.label}>{t("auth_newPassword")}</Text>
          <TextInput
            style={styles.input}
            value={password}
            onChangeText={setPassword}
            secureTextEntry
            placeholder={t("auth_passwordMin8Placeholder")}
            placeholderTextColor="#9CA3AF"
          />
          <Text style={styles.label}>{t("auth_confirmPassword")}</Text>
          <TextInput
            style={styles.input}
            value={confirmPassword}
            onChangeText={setConfirmPassword}
            secureTextEntry
            placeholder={t("auth_repeatPassword")}
            placeholderTextColor="#9CA3AF"
          />
          {error ? <Text style={styles.error}>{error}</Text> : null}
          <AuthPrimaryButton
            title={t("auth_updatePassword")}
            onPress={() => void resetPassword()}
            loading={submitting}
            disabled={submitting}
          />
        </>
      ) : null}

      {step === "done" ? (
        <Pressable testID="auto-forgot-password-7e172c8e" style={styles.done} onPress={() => router.replace("/auth/login")}>
          <Text style={styles.doneText}>{t("auth_goToLogin")}</Text>
        </Pressable>
      ) : null}
    </AuthShell>
  );
}

const styles = StyleSheet.create({
  label: { fontSize: 12, fontWeight: "700", color: AUTH.muted, marginBottom: 6, marginTop: 8 },
  input: {
    borderWidth: 1,
    borderColor: AUTH.border,
    borderRadius: 12,
    height: 48,
    paddingHorizontal: 12,
    color: AUTH.fg,
    marginBottom: 8,
  },
  error: { color: "#DC2626", marginBottom: 8, fontSize: 13 },
  done: {
    height: 48,
    borderRadius: 12,
    backgroundColor: AUTH.accent,
    alignItems: "center",
    justifyContent: "center",
  },
  doneText: { color: "#fff", fontWeight: "800" },
});
