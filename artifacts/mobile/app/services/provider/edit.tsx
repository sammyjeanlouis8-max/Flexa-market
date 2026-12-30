import { Feather } from "@expo/vector-icons";
import { useRouter } from "expo-router";
import React, { useEffect, useState } from "react";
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
import { NativePhotoField } from "@/components/media/NativePhotoField";
import { useAuth } from "@/context/AuthContext";
import { useLanguage } from "@/context/LanguageContext";
import {
  fetchDigitalProviderProfile,
  upsertDigitalProviderProfile,
} from "@/lib/digitalServicesApi";
import { useScreenText } from "@/hooks/useScreenText";

const C = {
  green: "#00583B",
  ink: "#101020",
  muted: "#545866",
  border: "#DFE5E3",
  white: "#FFFFFF",
  soft: "#E1F5EB",
};

export default function EditDigitalProviderProfileScreen() {
  const tr = useScreenText();
  const { t } = useLanguage();
  const { token, user } = useAuth();
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [displayName, setDisplayName] = useState("");
  const [username, setUsername] = useState("");
  const [headline, setHeadline] = useState("");
  const [bio, setBio] = useState("");
  const [skills, setSkills] = useState("");
  const [languages, setLanguages] = useState("");
  const [professionalCategory, setProfessionalCategory] = useState("");
  const [locationPublic, setLocationPublic] = useState("");
  const [availability, setAvailability] = useState("");
  const [experienceText, setExperienceText] = useState("");
  const [avatarUrl, setAvatarUrl] = useState<string | null>(null);
  const [coverPhotoUrl, setCoverPhotoUrl] = useState<string | null>(null);
  const [coverPosition, setCoverPosition] = useState(0.5);

  useEffect(() => {
    if (!token || !user?.id) {
      setLoading(false);
      return;
    }
    void fetchDigitalProviderProfile(Number(user.id), { token })
      .then((p) => {
        setDisplayName(p.displayName || "");
        setUsername(String(p.username || "").replace(/^@/, ""));
        setHeadline(p.headline || "");
        setBio(p.bio || "");
        setSkills((p.skills || []).join(", "));
        setLanguages((p.languages || []).join(", "));
        setProfessionalCategory(p.professionalCategory || "");
        setLocationPublic(p.locationPublic || "");
        setAvailability(p.availability || "");
        setExperienceText(p.experienceText || "");
        setAvatarUrl(p.avatarUrl || null);
        setCoverPhotoUrl(p.coverPhotoUrl || null);
        setCoverPosition(
          typeof p.coverPosition === "number" && Number.isFinite(p.coverPosition)
            ? Math.min(1, Math.max(0, p.coverPosition))
            : 0.5,
        );
      })
      .catch(() => {
        setDisplayName(user.name || "");
      })
      .finally(() => setLoading(false));
  }, [token, user?.id, user?.name]);

  async function onSave() {
    if (!token) {
      router.push("/auth/login" as any);
      return;
    }
    if (displayName.trim().length < 2) {
      Alert.alert(t("common_error") || "Error", t("services_displayNameRequired") || "Name required");
      return;
    }
    const handle = username.trim().replace(/^@/, "");
    if (handle && !/^[a-zA-Z0-9_]{3,30}$/.test(handle)) {
      Alert.alert(
        t("common_error") || "Error",
        t("services_usernameInvalid") || "Username: 3–30 letters, numbers, underscore.",
      );
      return;
    }
    setSaving(true);
    try {
      await upsertDigitalProviderProfile(
        {
          displayName: displayName.trim(),
          headline: headline.trim() || undefined,
          bio: bio.trim(),
          skills: skills
            .split(",")
            .map((s) => s.trim())
            .filter(Boolean),
          languages: languages
            .split(",")
            .map((s) => s.trim())
            .filter(Boolean),
          avatarUrl,
          coverPhotoUrl,
          coverPosition,
          professionalCategory: professionalCategory.trim() || undefined,
          locationPublic: locationPublic.trim() || undefined,
          availability: availability.trim() || undefined,
          experienceText: experienceText.trim() || undefined,
          ...(handle ? { username: handle } : {}),
          isPublic: true,
        },
        { token },
      );
      Alert.alert(
        t("common_saved") || "Saved",
        t("services_profileSaved") || "Profile updated.",
      );
      router.replace(`/services/provider/${user?.id}` as any);
    } catch (e: any) {
      Alert.alert(t("common_error") || "Error", e?.message || tr("Save failed"));
    } finally {
      setSaving(false);
    }
  }

  if (!token) {
    return (
      <View style={[styles.root, { paddingTop: insets.top }]}>
        <Text style={styles.gate}>{t("services_loginToManageGigs") || "Sign in"}</Text>
      </View>
    );
  }

  return (
    <View style={[styles.root, { paddingTop: insets.top }]} testID="provider-edit-screen">
      <View style={styles.header}>
        <Pressable accessibilityRole="button" accessibilityLabel={tr("Back")} onPress={() => router.back()} hitSlop={8}>
          <Feather name="arrow-left" size={20} color={C.white} />
        </Pressable>
        <Text style={styles.headerTitle}>{t("services_editProfile") || "Modifier le profil"}</Text>
        <View style={{ width: 28 }} />
      </View>

      {loading ? (
        <ActivityIndicator color={C.green} style={{ marginTop: 40 }} />
      ) : (
        <ScrollView contentContainerStyle={{ padding: 16, paddingBottom: insets.bottom + 40, gap: 14 }}>
          <Text style={styles.label}>{t("services_coverPhotoOnly") || "Photo de couverture"}</Text>
          <NativePhotoField
            token={token}
            label={t("services_coverPhotoOnly") || "Cover"}
            value={coverPhotoUrl ? [coverPhotoUrl] : []}
            onChange={(urls) => setCoverPhotoUrl(urls[0] || null)}
            max={1}
            variant="wide"
            testID="provider-edit-cover"
          />

          {coverPhotoUrl ? (
            <View style={styles.reposition}>
              <Text style={styles.label}>
                {t("services_coverReposition") || "Recadrer la couverture"}
              </Text>
              <View style={styles.posRow}>
                {[0.2, 0.35, 0.5, 0.65, 0.8].map((v) => (
                  <Pressable
                    key={v}
                    style={[styles.posChip, Math.abs(coverPosition - v) < 0.05 && styles.posChipOn]}
                    onPress={() => setCoverPosition(v)}
                  >
                    <Text
                      style={[
                        styles.posChipText,
                        Math.abs(coverPosition - v) < 0.05 && styles.posChipTextOn,
                      ]}
                    >
                      {Math.round(v * 100)}%
                    </Text>
                  </Pressable>
                ))}
              </View>
            </View>
          ) : null}

          <Text style={styles.label}>{t("services_profilePhoto") || "Profile photo"}</Text>
          <NativePhotoField
            token={token}
            label={t("services_profilePhoto") || "Avatar"}
            value={avatarUrl ? [avatarUrl] : []}
            onChange={(urls) => setAvatarUrl(urls[0] || null)}
            max={1}
            variant="circle"
            allowsEditing
            testID="provider-edit-avatar"
          />

          <Text style={styles.label}>{t("services_displayName") || "Professional name"}</Text>
          <TextInput
            style={styles.input}
            value={displayName}
            onChangeText={setDisplayName}
            placeholder={tr("Name")}
            placeholderTextColor={C.muted}
            testID="provider-edit-name"
          />

          <Text style={styles.label}>{t("services_username") || "Nom d'utilisateur"}</Text>
          <TextInput
            style={styles.input}
            value={username}
            onChangeText={setUsername}
            autoCapitalize="none"
            autoCorrect={false}
            placeholder="@username"
            placeholderTextColor={C.muted}
            testID="provider-edit-username"
          />

          <Text style={styles.label}>{t("services_headline") || "Headline"}</Text>
          <TextInput
            style={styles.input}
            value={headline}
            onChangeText={setHeadline}
            placeholder={tr("Headline")}
            placeholderTextColor={C.muted}
          />

          <Text style={styles.label}>{t("services_biography") || "Biography"}</Text>
          <TextInput
            style={[styles.input, styles.area]}
            value={bio}
            onChangeText={setBio}
            placeholder={tr("Bio")}
            placeholderTextColor={C.muted}
            multiline
            testID="provider-edit-bio"
          />

          <Text style={styles.label}>{t("services_professionalCategory") || "Catégorie professionnelle"}</Text>
          <TextInput
            style={styles.input}
            value={professionalCategory}
            onChangeText={setProfessionalCategory}
            placeholder="Web development"
            placeholderTextColor={C.muted}
            testID="provider-edit-category"
          />

          <Text style={styles.label}>{t("services_skills") || "Skills"}</Text>
          <TextInput
            style={styles.input}
            value={skills}
            onChangeText={setSkills}
            placeholder="React, Design, …"
            placeholderTextColor={C.muted}
          />

          <Text style={styles.label}>{t("services_experience") || "Expérience"}</Text>
          <TextInput
            style={styles.input}
            value={experienceText}
            onChangeText={setExperienceText}
            placeholder="5+ years"
            placeholderTextColor={C.muted}
          />

          <Text style={styles.label}>{t("services_locationPublic") || "Localisation"}</Text>
          <TextInput
            style={styles.input}
            value={locationPublic}
            onChangeText={setLocationPublic}
            placeholder="Port-au-Prince"
            placeholderTextColor={C.muted}
          />

          <Text style={styles.label}>{t("services_languages") || "Languages"}</Text>
          <TextInput
            style={styles.input}
            value={languages}
            onChangeText={setLanguages}
            placeholder="fr, en, ht"
            placeholderTextColor={C.muted}
          />

          <Text style={styles.label}>{t("services_availability") || "Disponibilité"}</Text>
          <TextInput
            style={styles.input}
            value={availability}
            onChangeText={setAvailability}
            placeholder="Available weekdays"
            placeholderTextColor={C.muted}
          />

          <Pressable
            style={styles.save}
            onPress={() => void onSave()}
            disabled={saving}
            testID="provider-edit-save"
          >
            {saving ? (
              <ActivityIndicator color={C.white} />
            ) : (
              <Text style={styles.saveText}>{t("common_save") || "Enregistrer les modifications"}</Text>
            )}
          </Pressable>

          <Pressable style={styles.cancel} onPress={() => router.back()}>
            <Text style={styles.cancelText}>{t("common_cancel") || "Annuler"}</Text>
          </Pressable>

          <Pressable
            style={styles.linkRow}
            onPress={() => router.push("/services/digital/sell" as any)}
          >
            <Text style={styles.link}>{t("services_createGig") || "Ajouter un service"}</Text>
          </Pressable>
          <Pressable
            style={styles.linkRow}
            onPress={() => router.push("/services/digital/my-gigs" as any)}
          >
            <Text style={styles.link}>{t("services_myDigitalGigs") || "Gérer mes services"}</Text>
          </Pressable>
          <Pressable
            style={styles.linkRow}
            onPress={() => router.push("/services/provider/portfolio" as any)}
          >
            <Text style={styles.link}>{t("services_managePortfolio") || "Gérer mon portfolio"}</Text>
          </Pressable>
        </ScrollView>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: C.white },
  header: {
    backgroundColor: C.green,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingHorizontal: 14,
    paddingVertical: 12,
  },
  headerTitle: { color: C.white, fontSize: 17, fontWeight: "800" },
  label: { fontSize: 13, fontWeight: "800", color: C.muted },
  input: {
    borderWidth: 1,
    borderColor: C.border,
    borderRadius: 12,
    paddingHorizontal: 12,
    paddingVertical: 12,
    fontSize: 15,
    color: C.ink,
    backgroundColor: C.white,
  },
  area: { minHeight: 110, textAlignVertical: "top" },
  reposition: { gap: 8 },
  posRow: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  posChip: {
    borderWidth: 1,
    borderColor: C.border,
    borderRadius: 999,
    paddingHorizontal: 12,
    paddingVertical: 8,
    backgroundColor: C.white,
  },
  posChipOn: { backgroundColor: C.soft, borderColor: C.green },
  posChipText: { fontSize: 12, fontWeight: "700", color: C.muted },
  posChipTextOn: { color: C.green },
  save: {
    marginTop: 8,
    backgroundColor: C.green,
    borderRadius: 12,
    height: 52,
    alignItems: "center",
    justifyContent: "center",
  },
  saveText: { color: C.white, fontWeight: "800", fontSize: 15 },
  cancel: {
    borderRadius: 12,
    height: 48,
    alignItems: "center",
    justifyContent: "center",
    borderWidth: 1,
    borderColor: C.border,
  },
  cancelText: { color: C.ink, fontWeight: "700" },
  linkRow: { paddingVertical: 8 },
  link: { color: C.green, fontWeight: "800", fontSize: 14 },
  gate: { padding: 40, textAlign: "center", color: C.muted },
});
