/**
 * Native Edit Profile — PUT /api/users/:id, language, password, avatar upload.
 */
import { Feather } from "@expo/vector-icons";
import * as ImagePicker from "expo-image-picker";
import { Image } from "expo-image";
import { useFocusEffect, useLocalSearchParams, useRouter } from "expo-router";
import React, { useCallback, useEffect, useState } from "react";
import {
  ActivityIndicator,
  Alert,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { AppHeader } from "@/components/shell/AppHeader";
import colors from "@/constants/colors";
import { useAuth, getBaseUrl } from "@/context/AuthContext";
import { useLanguage, LANGUAGES, type Lang } from "@/context/LanguageContext";
import {
  changePassword,
  patchPreferredLanguage,
  updateUserProfile,
  uploadAvatarImage,
} from "@/lib/profileApi";
import { useScreenText } from "@/hooks/useScreenText";

export default function EditProfileScreen() {
  const tr = useScreenText();
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const params = useLocalSearchParams<{ verifyPhone?: string }>();
  const { token, user, refreshUser, login, isLoading: authLoading } = useAuth();
  const { lang, setLang, t } = useLanguage();

  const [name, setName] = useState("");
  const [phone, setPhone] = useState("");
  const [location, setLocation] = useState("");
  const [bio, setBio] = useState("");
  const [avatar, setAvatar] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [currentPassword, setCurrentPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [pwdBusy, setPwdBusy] = useState(false);
  const [phoneOtp, setPhoneOtp] = useState("");
  const [phoneOtpSent, setPhoneOtpSent] = useState(false);
  const [phoneMaskedEmail, setPhoneMaskedEmail] = useState<string | null>(null);
  const [phoneVerifyBusy, setPhoneVerifyBusy] = useState(false);

  useFocusEffect(
    useCallback(() => {
      if (!authLoading && !token) {
        router.replace("/auth/login");
      }
    }, [authLoading, token, router]),
  );

  useEffect(() => {
    if (!user) return;
    setName(user.name ?? "");
    setPhone(user.phone ?? "");
    setLocation(user.location ?? user.city ?? "");
    setBio(user.bio ?? "");
    const av = (user as { avatar?: string }).avatar || user.avatarUrl || null;
    setAvatar(av);
  }, [user]);

  const requestPhoneVerifyEmail = useCallback(async () => {
    if (!token) return;
    const targetPhone = (phone.trim() || user?.phone || "").trim();
    if (targetPhone.replace(/\D/g, "").length < 8) {
      Alert.alert(tr("Phone"), tr("Ajoute yon nimewo telefòn valid anvan."));
      return;
    }
    setPhoneVerifyBusy(true);
    try {
      const res = await fetch(`${getBaseUrl()}/users/me/phone-verify-request`, {
        method: "POST",
        headers: {
          Authorization: `Bearer ${token}`,
          "Content-Type": "application/json",
          Accept: "application/json",
        },
        body: JSON.stringify({ phone: targetPhone }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || "Could not send code");
      if (data.alreadyVerified) {
        await refreshUser();
        Alert.alert(tr("Verified"), tr("Telefòn ou deja verifye."));
        return;
      }
      setPhoneMaskedEmail(typeof data.maskedEmail === "string" ? data.maskedEmail : null);
      setPhoneOtpSent(true);
      Alert.alert(tr("Code sent"), tr("Nou voye yon kòd nan email {0}.", data.maskedEmail || "ou"));
    } catch (e) {
      Alert.alert(tr("Error"), e instanceof Error ? e.message : tr("Could not send code"));
    } finally {
      setPhoneVerifyBusy(false);
    }
  }, [token, phone, user?.phone, refreshUser]);

  useEffect(() => {
    if (params.verifyPhone !== "1") return;
    if (!token || !user) return;
    if (user.isPhoneVerified) return;
    void requestPhoneVerifyEmail();
  }, [params.verifyPhone, token, user, requestPhoneVerifyEmail]);

  const confirmPhoneVerifyEmail = async () => {
    if (!token || phoneOtp.trim().length < 4) {
      Alert.alert(tr("Code"), tr("Antre kòd 6 chif la."));
      return;
    }
    setPhoneVerifyBusy(true);
    try {
      const res = await fetch(`${getBaseUrl()}/users/me/phone-verify-confirm`, {
        method: "POST",
        headers: {
          Authorization: `Bearer ${token}`,
          "Content-Type": "application/json",
          Accept: "application/json",
        },
        body: JSON.stringify({ code: phoneOtp.trim() }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || "Invalid code");
      await refreshUser();
      setPhoneOtp("");
      setPhoneOtpSent(false);
      Alert.alert(tr("Verified"), tr("Telefòn ou verifye pa email."));
    } catch (e) {
      Alert.alert(tr("Error"), e instanceof Error ? e.message : tr("Could not verify"));
    } finally {
      setPhoneVerifyBusy(false);
    }
  };

  const onPickAvatar = async () => {
    if (!token) return;
    const result = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ["images"],
      allowsEditing: true,
      aspect: [1, 1],
      quality: 0.85,
    });
    if (result.canceled || !result.assets?.[0]) return;
    const asset = result.assets[0];
    setUploading(true);
    try {
      const url = await uploadAvatarImage(asset.uri, {
        token,
        contentType: asset.mimeType || "image/jpeg",
        fileName: asset.fileName || "avatar.jpg",
      });
      setAvatar(url);
    } catch (e) {
      Alert.alert(tr("Upload failed"), e instanceof Error ? e.message : tr("Could not upload"));
    } finally {
      setUploading(false);
    }
  };

  const onSaveProfile = async () => {
    if (!token || !user) return;
    if (!name.trim() || name.trim().length < 2) {
      Alert.alert(tr("Name required"), tr("Please enter your full name (at least 2 characters)."));
      return;
    }
    setSaving(true);
    try {
      await updateUserProfile(
        user.id,
        {
          name: name.trim(),
          phone: phone.trim() || undefined,
          location: location.trim() || undefined,
          bio: bio.trim() || undefined,
          avatar: avatar || undefined,
        },
        { token },
      );
      await refreshUser();
      Alert.alert(tr("Saved"), tr("Your profile was updated."));
    } catch (e) {
      Alert.alert(tr("Save failed"), e instanceof Error ? e.message : tr("Could not save"));
    } finally {
      setSaving(false);
    }
  };

  const onChangeLanguage = async (code: Lang) => {
    await setLang(code);
    if (!token) return;
    try {
      await patchPreferredLanguage(code, { token });
      await refreshUser();
    } catch {
      /* local lang still applied */
    }
  };

  const onChangePassword = async () => {
    if (!token) return;
    if (newPassword.length < 8) {
      Alert.alert(tr("Password"), tr("New password must be at least 8 characters."));
      return;
    }
    if (newPassword !== confirmPassword) {
      Alert.alert(tr("Password"), tr("New password and confirmation do not match."));
      return;
    }
    setPwdBusy(true);
    try {
      const result = await changePassword(currentPassword, newPassword, { token });
      if (result.token) await login(result.token);
      else await refreshUser();
      setCurrentPassword("");
      setNewPassword("");
      setConfirmPassword("");
      Alert.alert(tr("Password updated"), tr("Use your new password next time you sign in."));
    } catch (e) {
      Alert.alert(tr("Could not change password"), e instanceof Error ? e.message : tr("Error"));
    } finally {
      setPwdBusy(false);
    }
  };

  return (
    <View style={styles.root}>
      <AppHeader
        title={t("sEditProfile") || "Edit Profile"}
        showBrand={false}
        showBack
        showCart={false}
        showMenu={false}
        showBell={false}
        showProfile={false}
      />

      <ScrollView
        contentContainerStyle={[styles.scrollPad, { paddingBottom: insets.bottom + 32 }]}
        keyboardShouldPersistTaps="handled"
      >
        <Pressable accessibilityRole="button" accessibilityLabel={tr("Add photo")} testID="auto-edit-profile-10a4a738" style={styles.avatarWrap} onPress={() => void onPickAvatar()}>
          {avatar ? (
            <Image source={{ uri: avatar }} style={styles.avatar} contentFit="cover" />
          ) : (
            <View style={[styles.avatar, styles.avatarEmpty]}>
              <Feather name="user" size={36} color="#94A3B8" />
            </View>
          )}
          <View style={styles.avatarBadge}>
            {uploading ? (
              <ActivityIndicator color="#fff" size="small" />
            ) : (
              <Feather name="camera" size={14} color="#fff" />
            )}
          </View>
        </Pressable>
        <Text style={styles.hint}>{tr("Tap to change profile picture")}</Text>

        <Text style={styles.section}>{tr("Profile information")}</Text>
        <Field label={tr("Full name")} value={name} onChangeText={setName} />
        <Field
          label={tr("Phone")}
          value={phone}
          onChangeText={setPhone}
          keyboardType="phone-pad"
          autoCapitalize="none"
        />
        {user && !(user as { isPhoneVerified?: boolean }).isPhoneVerified ? (
          <View style={styles.verifyBox}>
            <Text style={styles.verifyTitle}>{tr("Konfime telefòn pa email")}</Text>
            <Text style={styles.verifyHint}>
              {tr("Si ou pa resevwa kòd SMS, nou ka voye kòd konfimasyon nan email kont ou.")}
              {phoneMaskedEmail ? ` (${phoneMaskedEmail})` : ""}
            </Text>
            {phoneOtpSent ? (
              <>
                <TextInput
                  style={styles.input}
                  value={phoneOtp}
                  onChangeText={setPhoneOtp}
                  keyboardType="number-pad"
                  maxLength={6}
                  placeholder="000000"
                  placeholderTextColor={colors.light.mutedForeground}
                />
                <Pressable
                  style={[styles.saveBtn, phoneVerifyBusy && { opacity: 0.7 }]}
                  onPress={() => void confirmPhoneVerifyEmail()}
                  disabled={phoneVerifyBusy}
                >
                  {phoneVerifyBusy ? (
                    <ActivityIndicator color="#fff" />
                  ) : (
                    <Text style={styles.saveBtnText}>{tr("Verifye kòd")}</Text>
                  )}
                </Pressable>
                <Pressable onPress={() => void requestPhoneVerifyEmail()} disabled={phoneVerifyBusy}>
                  <Text style={styles.resendLink}>{tr("Voye kòd ankò")}</Text>
                </Pressable>
              </>
            ) : (
              <Pressable
                style={[styles.secondaryBtn, phoneVerifyBusy && { opacity: 0.7 }]}
                onPress={() => void requestPhoneVerifyEmail()}
                disabled={phoneVerifyBusy}
              >
                {phoneVerifyBusy ? (
                  <ActivityIndicator color="#0F172A" />
                ) : (
                  <Text style={styles.secondaryBtnText}>{tr("Voye kòd pa email")}</Text>
                )}
              </Pressable>
            )}
          </View>
        ) : null}
        <Field
          label={tr("Residential address / city")}
          value={location}
          onChangeText={setLocation}
          placeholder={tr("City or neighborhood")}
        />
        <Text style={styles.meta}>
          {tr("Confidential — residential address is never used to decide where you can sell on Wholesale.")}
        </Text>
        <Field
          label={tr("Bio")}
          value={bio}
          onChangeText={setBio}
          multiline
          placeholder={tr("Short bio")}
        />
        <Text style={styles.meta}>
          {tr("Email:")} {user?.email ?? "—"} {tr("(change email on the website if needed)")}
        </Text>
        <Text style={styles.meta}>
          {tr("Country:")} {user?.country ?? "—"} {tr("(account country is set at registration)")}
        </Text>

        <Pressable testID="auto-edit-profile-f340587a"
          style={[styles.saveBtn, saving && { opacity: 0.7 }]}
          onPress={() => void onSaveProfile()}
          disabled={saving}
        >
          {saving ? (
            <ActivityIndicator color="#fff" />
          ) : (
            <Text style={styles.saveBtnText}>{tr("Save changes")}</Text>
          )}
        </Pressable>

        <Text style={styles.section}>{tr("Language")}</Text>
        <View style={styles.langGrid}>
          {LANGUAGES.map((l) => (
            <Pressable testID="auto-edit-profile-33d38696"
              key={l.code}
              style={[styles.langChip, lang === l.code && styles.langChipOn]}
              onPress={() => void onChangeLanguage(l.code)}
            >
              <Text style={styles.langFlag}>{l.flag}</Text>
              <Text style={[styles.langText, lang === l.code && styles.langTextOn]}>
                {l.native}
              </Text>
            </Pressable>
          ))}
        </View>

        <Text style={styles.section}>{tr("Account security")}</Text>
        <Field
          label={tr("Current password")}
          value={currentPassword}
          onChangeText={setCurrentPassword}
          secureTextEntry
          autoCapitalize="none"
        />
        <Field
          label={tr("New password")}
          value={newPassword}
          onChangeText={setNewPassword}
          secureTextEntry
          autoCapitalize="none"
        />
        <Field
          label={tr("Confirm new password")}
          value={confirmPassword}
          onChangeText={setConfirmPassword}
          secureTextEntry
          autoCapitalize="none"
        />
        <Pressable testID="auto-edit-profile-775fac91"
          style={[styles.secondaryBtn, pwdBusy && { opacity: 0.7 }]}
          onPress={() => void onChangePassword()}
          disabled={pwdBusy}
        >
          {pwdBusy ? (
            <ActivityIndicator color="#0F172A" />
          ) : (
            <Text style={styles.secondaryBtnText}>{tr("Update password")}</Text>
          )}
        </Pressable>
      </ScrollView>
    </View>
  );
}

function Field(props: {
  label: string;
  value: string;
  onChangeText: (v: string) => void;
  placeholder?: string;
  multiline?: boolean;
  secureTextEntry?: boolean;
  keyboardType?: "default" | "phone-pad";
  autoCapitalize?: "none" | "sentences" | "words";
}) {
  return (
    <View style={styles.field}>
      <Text style={styles.fieldLabel}>{props.label}</Text>
      <TextInput
        style={[styles.input, props.multiline && styles.inputMulti]}
        value={props.value}
        onChangeText={props.onChangeText}
        placeholder={props.placeholder}
        placeholderTextColor={colors.light.mutedForeground}
        multiline={props.multiline}
        secureTextEntry={props.secureTextEntry}
        keyboardType={props.keyboardType}
        autoCapitalize={props.autoCapitalize ?? "sentences"}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  verifyBox: {
    marginBottom: 12,
    padding: 14,
    borderRadius: colors.radius,
    borderWidth: 1,
    borderColor: colors.flexaGreen,
    backgroundColor: colors.flexaEmeraldLight,
    gap: 8,
  },
  verifyTitle: { fontSize: 14, fontWeight: "800", color: colors.flexaGreenDeep },
  verifyHint: { fontSize: 12, color: colors.flexaEmerald, lineHeight: 17 },
  resendLink: { color: colors.flexaGreen, fontWeight: "700", fontSize: 12, marginTop: 4 },
  root: { flex: 1, backgroundColor: colors.light.background },
  scrollPad: { paddingHorizontal: 16, paddingTop: 12 },
  avatarWrap: { alignSelf: "center", marginTop: 8 },
  avatar: { width: 96, height: 96, borderRadius: 48 },
  avatarEmpty: {
    backgroundColor: colors.light.border,
    alignItems: "center",
    justifyContent: "center",
  },
  avatarBadge: {
    position: "absolute",
    right: 2,
    bottom: 2,
    width: 30,
    height: 30,
    borderRadius: 15,
    backgroundColor: colors.flexaGreen,
    alignItems: "center",
    justifyContent: "center",
  },
  hint: {
    textAlign: "center",
    color: colors.light.mutedForeground,
    marginTop: 8,
    marginBottom: 16,
    fontSize: 13,
  },
  section: {
    fontSize: 15,
    fontWeight: "800",
    color: colors.flexaGreen,
    marginTop: 8,
    marginBottom: 10,
  },
  field: { marginBottom: 12 },
  fieldLabel: {
    fontSize: 12,
    fontWeight: "700",
    color: colors.light.mutedForeground,
    marginBottom: 6,
  },
  input: {
    minHeight: 48,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: colors.light.border,
    backgroundColor: colors.light.card,
    paddingHorizontal: 14,
    color: colors.light.foreground,
    fontSize: 15,
  },
  inputMulti: { minHeight: 88, paddingTop: 12, textAlignVertical: "top" },
  meta: { color: colors.light.mutedForeground, fontSize: 13, marginBottom: 4 },
  saveBtn: {
    marginTop: 14,
    height: 52,
    borderRadius: colors.radius,
    backgroundColor: colors.flexaGreen,
    alignItems: "center",
    justifyContent: "center",
    marginBottom: 8,
  },
  saveBtnText: { color: colors.light.primaryForeground, fontWeight: "800", fontSize: 16 },
  langGrid: { flexDirection: "row", flexWrap: "wrap", gap: 8, marginBottom: 8 },
  langChip: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    paddingHorizontal: 10,
    paddingVertical: 8,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: colors.light.border,
    backgroundColor: colors.light.card,
  },
  langChipOn: { borderColor: colors.flexaGreen, backgroundColor: colors.flexaEmeraldLight },
  langFlag: { fontSize: 16 },
  langText: { fontSize: 12, fontWeight: "700", color: colors.light.mutedForeground },
  langTextOn: { color: colors.flexaGreenDeep },
  secondaryBtn: {
    height: 48,
    borderRadius: colors.radius,
    borderWidth: 1.5,
    borderColor: colors.flexaGreen,
    backgroundColor: colors.light.card,
    alignItems: "center",
    justifyContent: "center",
    marginTop: 4,
    marginBottom: 16,
  },
  secondaryBtnText: { fontWeight: "800", color: colors.flexaGreenDeep },
});
