/**
 * Flexa Restaurant — premium identity verification form (OTA-safe UI).
 * Photos only via nativePhotoPicker — never raw storage keys in the UI.
 */
import React, { useMemo, useRef, useState } from "react";
import {
  ActivityIndicator,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";
import { Image } from "expo-image";
import { Feather } from "@expo/vector-icons";
import { presentPhotoSourceMenu } from "@/lib/nativePhotoPicker";
import { useScreenText } from "@/hooks/useScreenText";

const C = {
  green: "#087D32",
  darkGreen: "#065D27",
  background: "#F4F7F5",
  white: "#FFFFFF",
  border: "#E0E6E2",
  text: "#111813",
  muted: "#647067",
  lightGreen: "#E8F7EC",
  red: "#B91C1C",
};

export type IdentityPhoto = {
  uri: string;
  name: string;
  mimeType: string;
};

export type IdentityDocumentType = "national_id" | "driving_license" | "passport";

export type IdentityPayload = {
  legalName: string;
  countryOfResidence: string;
  documentIssuingCountry: string;
  documentType: IdentityDocumentType;
  privacyAccepted: boolean;
  front: IdentityPhoto;
  back: IdentityPhoto | null;
  selfie: IdentityPhoto;
};

type Props = {
  initialName?: string;
  initialCountry?: string;
  t: (key: string, fallback?: string) => string;
  onSelectCountry: (
    field: "residence" | "issuing",
    callback: (country: string) => void,
  ) => void;
  onOpenPrivacy: () => void;
  onSubmit: (payload: IdentityPayload) => Promise<void>;
  /** Optional Market KYC reuse strip rendered above the form body. */
  reuseSlot?: React.ReactNode;
};

export function RestaurantIdentityForm({
  initialName = "",
  initialCountry = "",
  t,
  onSelectCountry,
  onOpenPrivacy,
  onSubmit,
  reuseSlot,
}: Props) {
  const [legalName, setLegalName] = useState(initialName);
  const [residence, setResidence] = useState(initialCountry);
  const [issuingCountry, setIssuingCountry] = useState(initialCountry);
  const [documentType, setDocumentType] = useState<IdentityDocumentType>("national_id");
  const [front, setFront] = useState<IdentityPhoto | null>(null);
  const [back, setBack] = useState<IdentityPhoto | null>(null);
  const [selfie, setSelfie] = useState<IdentityPhoto | null>(null);
  const [accepted, setAccepted] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const lock = useRef(false);
  const photoLock = useRef(false);

  const requiresBack = documentType !== "passport";

  const informationComplete =
    legalName.trim().length >= 2 && Boolean(residence) && Boolean(issuingCountry);

  const documentsComplete =
    Boolean(front) && (!requiresBack || Boolean(back)) && Boolean(selfie);

  const complete = informationComplete && documentsComplete && accepted;

  const step = useMemo(() => {
    if (!informationComplete) return 1;
    if (!documentsComplete) return 2;
    return 3;
  }, [informationComplete, documentsComplete]);

  async function pickPhoto(
    setter: (photo: IdentityPhoto) => void,
    opts: { cameraOnly?: boolean; frontCamera?: boolean } = {},
  ) {
    if (saving || photoLock.current) return;
    photoLock.current = true;
    setError("");
    try {
      const photos = await presentPhotoSourceMenu({
        quality: 0.85,
        cameraOnly: Boolean(opts.cameraOnly),
        frontCamera: Boolean(opts.frontCamera),
        copy: {
          title: opts.cameraOnly
            ? t("restaurant_liveSelfie", "Live selfie")
            : t("kycChoosePhoto", "Choose Photo"),
          gallery: t("kycChoosePhoto", "Choose Photo"),
          camera: t("kycTakePhoto", "Take Photo"),
          cancel: t("common_cancel", "Cancel"),
          permPhotos: t(
            "restaurant_photoPermission",
            "Allow photo access to continue, or take a photo with the camera.",
          ),
          permCamera: t(
            "restaurant_cameraPermission",
            "Camera access is required to capture this photo.",
          ),
        },
      });
      const photo = photos?.[0];
      if (!photo) return;
      if (!photo.localUri) {
        throw new Error(t("restaurant_invalidPhoto", "Invalid photo — try again."));
      }
      setter({
        uri: photo.localUri,
        name: photo.fileName || "identity.jpg",
        mimeType: photo.mimeType || "image/jpeg",
      });
    } catch (e) {
      setError(
        e instanceof Error
          ? e.message
          : t("restaurant_photoCaptureFailed", "Photo capture failed"),
      );
    } finally {
      photoLock.current = false;
    }
  }

  function changeDocumentType(type: IdentityDocumentType) {
    if (saving || type === documentType) return;
    setDocumentType(type);
    setFront(null);
    setBack(null);
    setError("");
  }

  async function submit() {
    if (!complete || !front || !selfie || lock.current) return;
    if (requiresBack && !back) return;
    lock.current = true;
    setSaving(true);
    setError("");
    try {
      await onSubmit({
        legalName: legalName.trim(),
        countryOfResidence: residence,
        documentIssuingCountry: issuingCountry,
        documentType,
        privacyAccepted: accepted,
        front,
        back: requiresBack ? back : null,
        selfie,
      });
    } catch (e) {
      setError(
        e instanceof Error
          ? e.message
          : t("restaurant_identitySubmitFailed", "Identity submit failed"),
      );
    } finally {
      lock.current = false;
      setSaving(false);
    }
  }

  const tf = (key: string, fallback: string) => t(key, fallback) || fallback;

  return (
    <View style={styles.container} testID="restaurant-identity-premium-form">
      <View style={styles.heading}>
        <Feather name="shield" size={30} color={C.green} />
        <View style={styles.flex}>
          <Text style={styles.title}>
            {tf("restaurant_identityVerification", "Identity verification")}
          </Text>
          <Text style={styles.subtitle}>
            {tf("restaurant_identityPrivateDocs", "Private documents — never shown on your public profile.")}
          </Text>
        </View>
      </View>

      <View style={styles.privacy} testID="restaurant-identity-privacy-notice">
        <Feather name="lock" size={23} color={C.green} />
        <Text style={styles.privacyText}>
          {tf(
            "restaurant_identityPrivacyStrict",
            "Your identity documents and selfie are strictly confidential. They are securely stored and accessible only to authorized Flexa Market verification staff. They will never appear on your public profile.",
          )}
        </Text>
      </View>

      {reuseSlot}

      <View style={styles.progress} testID="restaurant-identity-progress">
        {(
          [
            "restaurant_information",
            "restaurant_documents",
            "restaurant_submit",
          ] as const
        ).map((label, index) => {
          const number = index + 1;
          const finished = step > number;
          const active = step === number;
          return (
            <React.Fragment key={label}>
              {index > 0 ? (
                <View
                  style={[styles.progressLine, step >= number && styles.progressLineActive]}
                />
              ) : null}
              <View style={styles.step}>
                <View style={[styles.circle, (active || finished) && styles.circleActive]}>
                  {finished ? (
                    <Feather name="check" size={17} color={C.white} />
                  ) : (
                    <Text style={[styles.circleText, active && { color: C.white }]}>
                      {number}
                    </Text>
                  )}
                </View>
                <Text style={styles.stepLabel}>
                  {tf(
                    label,
                    label === "restaurant_information"
                      ? "Information"
                      : label === "restaurant_documents"
                        ? "Documents"
                        : "Submit",
                  )}
                </Text>
              </View>
            </React.Fragment>
          );
        })}
      </View>

      <View style={styles.card}>
        <SectionTitle icon="user" title={tf("restaurant_personalInformation", "Personal information")} />
        <Text style={styles.label}>
          {tf("restaurant_legalName", "Legal name")} *
        </Text>
        <TextInput
          style={styles.input}
          value={legalName}
          onChangeText={setLegalName}
          editable={!saving}
          autoCapitalize="words"
          placeholder={tf("restaurant_legalName", "Legal name")}
          placeholderTextColor={C.muted}
          testID="restaurant-identity-legal-name"
        />
        <View style={styles.row}>
          <View style={styles.flex}>
            <Text style={styles.label}>
              {tf("restaurant_countryOfResidence", "Country of residence")} *
            </Text>
            <Pressable
              disabled={saving}
              style={styles.select}
              testID="restaurant-identity-residence"
              onPress={() => onSelectCountry("residence", setResidence)}
            >
              <Text numberOfLines={1} style={styles.selectText}>
                {residence || tf("restaurant_selectCountry", "Select country")}
              </Text>
              <Feather name="chevron-down" size={16} color={C.text} />
            </Pressable>
          </View>
          <View style={styles.flex}>
            <Text style={styles.label}>
              {tf("restaurant_documentIssuingCountry", "Document issuing country")} *
            </Text>
            <Pressable
              disabled={saving}
              style={styles.select}
              testID="restaurant-identity-issuing"
              onPress={() => onSelectCountry("issuing", setIssuingCountry)}
            >
              <Text numberOfLines={1} style={styles.selectText}>
                {issuingCountry || tf("restaurant_selectCountry", "Select country")}
              </Text>
              <Feather name="chevron-down" size={16} color={C.text} />
            </Pressable>
          </View>
        </View>
      </View>

      <View style={styles.card}>
        <SectionTitle icon="credit-card" title={tf("restaurant_documentType", "Document type")} />
        <View style={styles.row}>
          {(
            [
              { id: "national_id" as const, icon: "credit-card" as const, label: "restaurant_nationalId", fb: "National ID" },
              { id: "driving_license" as const, icon: "truck" as const, label: "restaurant_drivingLicense", fb: "Driver's license" },
              { id: "passport" as const, icon: "book-open" as const, label: "restaurant_passport", fb: "Passport" },
            ]
          ).map((item) => {
            const active = documentType === item.id;
            return (
              <Pressable
                key={item.id}
                testID={`restaurant-identity-doc-${item.id}`}
                disabled={saving}
                onPress={() => changeDocumentType(item.id)}
                style={[styles.documentType, active && styles.documentTypeActive]}
              >
                <Feather name={item.icon} size={22} color={active ? C.green : C.muted} />
                <Text style={[styles.documentLabel, active && { color: C.green }]}>
                  {tf(item.label, item.fb)}
                </Text>
                {active ? (
                  <Feather
                    name="check-circle"
                    size={15}
                    color={C.green}
                    style={styles.selectedIcon}
                  />
                ) : null}
              </Pressable>
            );
          })}
        </View>
      </View>

      <View style={styles.card} testID="restaurant-identity-upload-form">
        <SectionTitle icon="upload-cloud" title={tf("restaurant_uploadDocuments", "Upload your documents")} />
        <View style={styles.row}>
          <PhotoCard
            testID="restaurant-identity-front"
            label={tf(
              documentType === "passport"
                ? "restaurant_passportIdentityPage"
                : "restaurant_documentFront",
              documentType === "passport" ? "Passport identity page" : "Document front",
            )}
            photo={front}
            icon="credit-card"
            disabled={saving}
            addLabel={tf("restaurant_addPhoto", "+ Add photo")}
            onPick={() => void pickPhoto(setFront)}
            onRemove={() => setFront(null)}
          />
          {requiresBack ? (
            <PhotoCard
              testID="restaurant-identity-back"
              label={tf("restaurant_documentBack", "Document back")}
              photo={back}
              icon="credit-card"
              disabled={saving}
              addLabel={tf("restaurant_addPhoto", "+ Add photo")}
              onPick={() => void pickPhoto(setBack)}
              onRemove={() => setBack(null)}
            />
          ) : null}
        </View>
        <View style={styles.row}>
          <PhotoCard
            testID="restaurant-identity-selfie"
            label={tf("restaurant_liveSelfie", "Live selfie")}
            photo={selfie}
            icon="camera"
            disabled={saving}
            addLabel={tf("restaurant_takeSelfie", "Take selfie")}
            onPick={() => void pickPhoto(setSelfie, { cameraOnly: true, frontCamera: true })}
            onRemove={() => setSelfie(null)}
          />
          <View style={styles.tips}>
            <Text style={styles.tipsTitle}>{tf("restaurant_selfieTips", "Tips for a good selfie")}</Text>
            {(
              [
                ["restaurant_selfieGoodLight", "Clear, well-lit photo"],
                ["restaurant_selfieVisibleFace", "Face fully visible"],
                ["restaurant_selfieNoAccessories", "No sunglasses or hat"],
              ] as const
            ).map(([key, fb]) => (
              <View key={key} style={styles.tipRow}>
                <Feather name="check-circle" size={14} color={C.green} />
                <Text style={styles.tipText}>{tf(key, fb)}</Text>
              </View>
            ))}
          </View>
        </View>
      </View>

      <View style={styles.card}>
        <Pressable
          disabled={saving}
          testID="restaurant-identity-privacy"
          accessibilityRole="checkbox"
          accessibilityState={{ checked: accepted }}
          style={styles.consent}
          onPress={() => setAccepted((v) => !v)}
        >
          <View style={[styles.checkbox, accepted && styles.checkboxActive]}>
            {accepted ? <Feather name="check" size={16} color={C.white} /> : null}
          </View>
          <Text style={styles.consentText}>
            {tf(
              "restaurant_identityPrivacyAccept",
              "I confirm that the information provided is accurate and I agree to the privacy terms.",
            )}
          </Text>
        </Pressable>
        <Pressable onPress={onOpenPrivacy} testID="restaurant-identity-privacy-link">
          <Text style={styles.privacyLink}>
            {tf("restaurant_privacyTerms", "Privacy terms")}
          </Text>
        </Pressable>

        {error ? (
          <Text accessibilityLiveRegion="polite" style={styles.error}>
            {error}
          </Text>
        ) : null}

        {complete ? (
          <Pressable
            testID="restaurant-identity-submit"
            disabled={saving}
            onPress={() => void submit()}
            accessibilityRole="button"
            accessibilityState={{ disabled: saving, busy: saving }}
            style={[styles.submit, saving && { opacity: 0.6 }]}
          >
            {saving ? (
              <ActivityIndicator color={C.white} />
            ) : (
              <>
                <Feather name="shield" size={21} color={C.white} />
                <Text style={styles.submitText}>
                  {tf("restaurant_submitIdentity", "Submit identity")}
                </Text>
                <Feather name="arrow-right" size={20} color={C.white} />
              </>
            )}
          </Pressable>
        ) : (
          <Text style={styles.incomplete} testID="restaurant-identity-incomplete">
            {tf(
              "restaurant_completeIdentityRequirements",
              "Complete privacy acceptance, required fields, and photos before submit appears.",
            )}
          </Text>
        )}
      </View>
    </View>
  );
}

function SectionTitle({
  icon,
  title,
}: {
  icon: React.ComponentProps<typeof Feather>["name"];
  title: string;
}) {
  return (
    <View style={styles.sectionHeading}>
      <Feather name={icon} size={20} color={C.green} />
      <Text style={styles.sectionTitle}>{title}</Text>
    </View>
  );
}

function PhotoCard({
  label,
  photo,
  icon,
  disabled,
  addLabel,
  onPick,
  onRemove,
  testID,
}: {
  label: string;
  photo: IdentityPhoto | null;
  icon: "camera" | "credit-card";
  disabled: boolean;
  addLabel: string;
  onPick: () => void;
  onRemove: () => void;
  testID: string;
}) {
  const tr = useScreenText();
  return (
    <View style={styles.photoColumn}>
      <Text style={styles.label}>
        {label}
        <Text style={{ color: C.red }}> *</Text>
      </Text>
      {photo ? (
        <View style={styles.preview}>
          <Pressable disabled={disabled} onPress={onPick} style={styles.imageButton} testID={`${testID}-retake`}>
            <Image
              source={{ uri: photo.uri }}
              style={styles.image}
              contentFit="contain"
              cachePolicy="none"
            />
          </Pressable>
          <View style={styles.successIcon}>
            <Feather name="check" size={15} color={C.white} />
          </View>
          <Pressable
            hitSlop={2}
            disabled={disabled}
            onPress={onRemove}
            accessibilityLabel={tr("Remove photo")}
            style={styles.remove}
            testID={`${testID}-clear`}
          >
            <Feather name="trash-2" size={16} color={C.white} />
          </Pressable>
        </View>
      ) : (
        <Pressable disabled={disabled} onPress={onPick} style={styles.upload} testID={testID}>
          <Feather name={icon} size={27} color={C.green} />
          <Text style={styles.uploadText}>{addLabel}</Text>
        </Pressable>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  container: { backgroundColor: C.background, padding: 12, gap: 12 },
  flex: { flex: 1, minWidth: 0 },
  heading: { flexDirection: "row", alignItems: "center", gap: 10 },
  title: { fontSize: 23, fontWeight: "800", color: C.text },
  subtitle: { fontSize: 12, color: C.muted, marginTop: 3 },
  privacy: {
    backgroundColor: C.lightGreen,
    borderRadius: 12,
    padding: 12,
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
  },
  privacyText: { flex: 1, fontSize: 12, lineHeight: 18, color: C.darkGreen },
  progress: {
    flexDirection: "row",
    alignItems: "flex-start",
    justifyContent: "center",
    paddingVertical: 8,
  },
  step: { alignItems: "center", width: 76 },
  circle: {
    width: 28,
    height: 28,
    borderRadius: 14,
    backgroundColor: C.border,
    alignItems: "center",
    justifyContent: "center",
  },
  circleActive: { backgroundColor: C.green },
  circleText: { color: C.muted, fontWeight: "800" },
  stepLabel: { fontSize: 11, fontWeight: "600", marginTop: 5, color: C.text },
  progressLine: { flex: 1, height: 2, marginTop: 13, backgroundColor: C.border },
  progressLineActive: { backgroundColor: C.green },
  card: {
    backgroundColor: C.white,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: C.border,
    padding: 12,
    gap: 10,
  },
  sectionHeading: { flexDirection: "row", alignItems: "center", gap: 8 },
  sectionTitle: { fontSize: 16, fontWeight: "800", color: C.text },
  label: { fontSize: 12, fontWeight: "600", color: C.text, marginBottom: 5 },
  input: {
    minHeight: 44,
    borderWidth: 1,
    borderColor: C.border,
    borderRadius: 9,
    paddingHorizontal: 12,
    fontSize: 14,
    color: C.text,
  },
  row: { flexDirection: "row", alignItems: "flex-start", gap: 10 },
  select: {
    minHeight: 44,
    borderWidth: 1,
    borderColor: C.border,
    borderRadius: 9,
    paddingHorizontal: 9,
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
  },
  selectText: { flex: 1, fontSize: 12, color: C.text },
  documentType: {
    flex: 1,
    minHeight: 66,
    borderWidth: 1,
    borderColor: C.border,
    borderRadius: 10,
    alignItems: "center",
    justifyContent: "center",
    padding: 8,
    gap: 5,
  },
  documentTypeActive: { borderColor: C.green, backgroundColor: "#F5FCF7" },
  documentLabel: { fontSize: 11, fontWeight: "700", textAlign: "center", color: C.text },
  selectedIcon: { position: "absolute", right: 5, top: 5 },
  photoColumn: { flex: 1, minWidth: 0 },
  upload: {
    height: 108,
    borderWidth: 1,
    borderStyle: "dashed",
    borderColor: C.green,
    borderRadius: 10,
    backgroundColor: "#F8FCF9",
    alignItems: "center",
    justifyContent: "center",
    gap: 7,
  },
  uploadText: { color: C.green, fontSize: 12, fontWeight: "700" },
  preview: {
    height: 108,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: C.border,
    overflow: "hidden",
  },
  imageButton: { flex: 1 },
  image: { width: "100%", height: "100%" },
  successIcon: {
    position: "absolute",
    top: 5,
    right: 5,
    backgroundColor: C.green,
    borderRadius: 15,
    padding: 4,
  },
  remove: {
    position: "absolute",
    bottom: 0,
    right: 0,
    width: 44,
    height: 44,
    backgroundColor: "#00000099",
    borderRadius: 8,
    alignItems: "center",
    justifyContent: "center",
  },
  tips: {
    flex: 1,
    marginTop: 19,
    padding: 9,
    borderRadius: 10,
    backgroundColor: C.lightGreen,
    gap: 6,
  },
  tipsTitle: { fontSize: 12, fontWeight: "800", color: C.darkGreen },
  tipRow: { flexDirection: "row", alignItems: "flex-start", gap: 5 },
  tipText: { flex: 1, fontSize: 10, lineHeight: 15, color: C.text },
  consent: { flexDirection: "row", alignItems: "center", minHeight: 44, gap: 9 },
  checkbox: {
    width: 21,
    height: 21,
    borderRadius: 4,
    borderWidth: 1,
    borderColor: C.muted,
    alignItems: "center",
    justifyContent: "center",
  },
  checkboxActive: { backgroundColor: C.green, borderColor: C.green },
  consentText: { flex: 1, fontSize: 12, lineHeight: 18, color: C.text },
  privacyLink: { color: C.green, fontSize: 12, textDecorationLine: "underline" },
  submit: {
    minHeight: 48,
    borderRadius: 11,
    backgroundColor: C.green,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 10,
  },
  submitText: { color: C.white, fontSize: 16, fontWeight: "800" },
  incomplete: {
    backgroundColor: C.background,
    padding: 12,
    borderRadius: 8,
    fontSize: 12,
    textAlign: "center",
    color: C.muted,
  },
  error: { fontSize: 12, color: C.red, fontWeight: "600" },
});
