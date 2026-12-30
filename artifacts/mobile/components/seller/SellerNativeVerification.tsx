import * as Location from "expo-location";
import { useRouter } from "expo-router";
import React, { useEffect, useMemo, useState } from "react";
import {
  ActivityIndicator,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";
import { useAuth } from "@/context/AuthContext";
import { useLanguage } from "@/context/LanguageContext";
import { presentPhotoSourceMenu } from "@/lib/nativePhotoPicker";
import {
  fetchBusinessDocsForCountry,
  fetchSellerVerificationStatus,
  skipBusinessDocs,
  submitSellerVerification,
  type SellerBadges,
  type SellerVerificationModule,
} from "@/lib/sellerVerificationApi";
import { wholesaleTheme as T } from "@/lib/wholesaleTheme";
import { useScreenText } from "@/hooks/useScreenText";

type Picked = { uri: string; name: string; mimeType: string };

/** Address label by module — never ask Services/Beauty for a "warehouse". */
export function businessAddressLabelForModule(module: SellerVerificationModule): string {
  switch (module) {
    case "wholesale":
      return "Business / warehouse address *";
    case "autoparts":
      return "Business / store address *";
    case "beauty":
      return "Business / studio address *";
    case "services":
    default:
      return "Business address *";
  }
}

export function missingFieldLabel(key: string, module: SellerVerificationModule): string {
  const map: Record<string, string> = {
    legalFullName: "Full legal name",
    dateOfBirth: "Date of birth",
    dateOfBirthFuture: "Date of birth cannot be in the future",
    minimumAge18: "You must be at least 18 years old",
    phone: "Phone number",
    phoneVerified: "Verified phone (confirm in account settings)",
    emailVerified: "Verified email (confirm in account settings)",
    countryOfResidence: "Country of residence",
    tradeName: module === "services" ? "Professional / trade name" : "Trade name",
    businessAddress: businessAddressLabelForModule(module).replace(/\s*\*$/, ""),
    gpsLocation: "GPS location (use current GPS)",
    idDocument: "Valid ID photo",
    selfie: "Live selfie",
    termsAccepted: "Accept Terms of Service",
    commercialActivityConfirmed: "Confirm commercial activity",
  };
  return map[key] || key;
}

function isValidDob(value: string): "ok" | "invalid" | "future" | "underage" {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(value || "").trim());
  if (!m) return "invalid";
  const y = Number(m[1]);
  const mo = Number(m[2]);
  const d = Number(m[3]);
  if (!y || mo < 1 || mo > 12 || d < 1 || d > 31) return "invalid";
  const birth = new Date(Date.UTC(y, mo - 1, d));
  if (Number.isNaN(birth.getTime())) return "invalid";
  const now = new Date();
  const todayUtc = Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate());
  if (birth.getTime() > todayUtc) return "future";
  let age = now.getUTCFullYear() - birth.getUTCFullYear();
  const md = now.getUTCMonth() - birth.getUTCMonth();
  if (md < 0 || (md === 0 && now.getUTCDate() < birth.getUTCDate())) age -= 1;
  if (age < 18) return "underage";
  return "ok";
}

export function SellerNativeVerification({ module }: { module: SellerVerificationModule }) {
  const tr = useScreenText();
  const { lang: appLang } = useLanguage();
  const { token, user } = useAuth();
  const router = useRouter();
  const lang = (appLang || "en").slice(0, 2);
  const businessAddressLabel = businessAddressLabelForModule(module);

  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [doneMsg, setDoneMsg] = useState<string | null>(null);
  const [badges, setBadges] = useState<SellerBadges | null>(null);
  const [canReuseKyc, setCanReuseKyc] = useState(false);
  const [phoneVerified, setPhoneVerified] = useState(false);
  const [emailVerified, setEmailVerified] = useState(false);
  /** Digital-only Services: no shop address / GPS. Default true for other modules. */
  const [requirePhysicalPresence, setRequirePhysicalPresence] = useState(true);
  const [serviceDomain, setServiceDomain] = useState<"local" | "digital" | "both" | null>(null);
  const [alreadyVerified, setAlreadyVerified] = useState(false);

  const [entityType, setEntityType] = useState<"individual" | "registered_business">("individual");
  const [legalFullName, setLegalFullName] = useState("");
  const [dateOfBirth, setDateOfBirth] = useState("");
  const [phone, setPhone] = useState("");
  const [email, setEmail] = useState("");
  const [countryOfResidence, setCountryOfResidence] = useState("");
  const [tradeName, setTradeName] = useState("");
  const [businessAddress, setBusinessAddress] = useState("");
  const [latitude, setLatitude] = useState("");
  const [longitude, setLongitude] = useState("");
  const [idDocumentType, setIdDocumentType] = useState("national_id");
  const [reuseMarketKyc, setReuseMarketKyc] = useState(false);
  const [termsAccepted, setTermsAccepted] = useState(false);
  const [commercialConfirmed, setCommercialConfirmed] = useState(false);
  const [bizDocs, setBizDocs] = useState<Array<{ documentKey: string; label: string; officialName: string; explanation: string }>>([]);
  const [selectedBizKey, setSelectedBizKey] = useState("");
  const [skipBiz, setSkipBiz] = useState(true);
  const [idFile, setIdFile] = useState<Picked | null>(null);
  const [selfieFile, setSelfieFile] = useState<Picked | null>(null);
  const [bizFile, setBizFile] = useState<Picked | null>(null);

  useEffect(() => {
    if (!token) return;
    let cancelled = false;
    setLoading(true);
    fetchSellerVerificationStatus(token, module)
      .then((data) => {
        if (cancelled) return;
        setBadges(data.badges);
        const canReuse = !!(data.marketKyc?.canReuse || data.priorIdentity?.canReuse);
        setCanReuseKyc(canReuse);
        setReuseMarketKyc(canReuse);
        // Restaurant / Market / any-module identity already unlocks Services.
        // Do not require a local seller profile before skipping ID + selfie.
        const profileVerified = (data.profile as any)?.identityStatus === "verified";
        setAlreadyVerified(!!(data.badges?.identityVerified || canReuse || profileVerified));
        setPhoneVerified(!!data.account.phoneVerified);
        setEmailVerified(!!data.account.emailVerified);
        setPhone(data.account.phone || user?.phone || "");
        setEmail(data.account.email || user?.email || "");
        setCountryOfResidence(data.account.country || user?.country || "");
        // Only use a stored DOB — never invent a default date.
        if (data.account.dateOfBirth) setDateOfBirth(String(data.account.dateOfBirth).slice(0, 10));
        const needPhysical = data.requirePhysicalPresence !== false;
        setRequirePhysicalPresence(module === "services" ? needPhysical : true);
        setServiceDomain(data.serviceDomain ?? null);
        // Prefill GPS only when physical presence is required.
        if (needPhysical || module !== "services") {
          if (data.account.latitude != null) setLatitude(String(data.account.latitude));
          if (data.account.longitude != null) setLongitude(String(data.account.longitude));
        }
        const p = data.profile as any;
        if (p) {
          setEntityType(p.entityType === "registered_business" ? "registered_business" : "individual");
          setLegalFullName(p.legalFullName || user?.name || "");
          setTradeName(p.tradeName || "");
          setBusinessAddress(p.businessAddress || "");
          if (p.dateOfBirth) setDateOfBirth(String(p.dateOfBirth).slice(0, 10));
          if (p.countryOfResidence) setCountryOfResidence(p.countryOfResidence);
          setTermsAccepted(!!p.termsAcceptedAt);
          setCommercialConfirmed(!!p.commercialActivityConfirmedAt);
        } else if (!legalFullName) {
          setLegalFullName(user?.name || "");
        }
      })
      .catch((e: Error) => {
        if (!cancelled) setError(e.message);
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [token, module]);

  useEffect(() => {
    if (!token || !countryOfResidence.trim()) return;
    fetchBusinessDocsForCountry(token, countryOfResidence, lang)
      .then((data) => {
        setBizDocs(data.documents || []);
        if (data.documents?.[0]) setSelectedBizKey(data.documents[0].documentKey);
      })
      .catch(() => setBizDocs([]));
  }, [token, countryOfResidence, lang]);

  const missing = useMemo(() => {
    if (alreadyVerified) return [];
    const m: string[] = [];
    if (legalFullName.trim().length < 2) m.push("legalFullName");
    if (!dateOfBirth) m.push("dateOfBirth");
    else {
      const dob = isValidDob(dateOfBirth);
      if (dob === "invalid") m.push("dateOfBirth");
      else if (dob === "future") m.push("dateOfBirthFuture");
      else if (dob === "underage") m.push("minimumAge18");
    }
    if (!phone.trim()) m.push("phone");
    if (!phoneVerified) m.push("phoneVerified");
    if (!email.trim() || !emailVerified) m.push("emailVerified");
    if (!countryOfResidence.trim()) m.push("countryOfResidence");
    if (tradeName.trim().length < 2) m.push("tradeName");
    if (requirePhysicalPresence) {
      if (businessAddress.trim().length < 3) m.push("businessAddress");
      if (!latitude || !longitude) m.push("gpsLocation");
    }
    if (!reuseMarketKyc && !idFile) m.push("idDocument");
    if (!reuseMarketKyc && !selfieFile) m.push("selfie");
    if (!termsAccepted) m.push("termsAccepted");
    if (!commercialConfirmed) m.push("commercialActivityConfirmed");
    return m;
  }, [
    alreadyVerified,
    legalFullName,
    dateOfBirth,
    phone,
    phoneVerified,
    email,
    emailVerified,
    countryOfResidence,
    tradeName,
    businessAddress,
    latitude,
    longitude,
    requirePhysicalPresence,
    reuseMarketKyc,
    idFile,
    selfieFile,
    termsAccepted,
    commercialConfirmed,
  ]);

  async function pickImage(
    setter: (p: Picked) => void,
    opts: { cameraOnly?: boolean; galleryOnly?: boolean; title?: string } = {},
  ) {
    const photos = await presentPhotoSourceMenu({
      quality: 0.85,
      cameraOnly: !!opts.cameraOnly,
      galleryOnly: !!opts.galleryOnly,
      copy: {
        title: opts.title || tr("Add photo"),
        gallery: tr("Choose Photo"),
        camera: tr("Take Photo"),
        cancel: tr("Cancel"),
        permPhotos: tr("Allow photo access to continue, or take a photo with the camera."),
        permCamera: tr("Camera access is required to capture this photo."),
      },
    });
    if (!photos[0]) return;
    const a = photos[0];
    setter({
      uri: a.localUri,
      name: a.fileName || "photo.jpg",
      mimeType: a.mimeType || "image/jpeg",
    });
  }

  async function captureGps() {
    const { status } = await Location.requestForegroundPermissionsAsync();
    if (status !== "granted") {
      setError(tr("Location permission required"));
      return;
    }
    const pos = await Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.Balanced });
    setLatitude(String(pos.coords.latitude));
    setLongitude(String(pos.coords.longitude));
  }

  async function onSubmit() {
    if (!token || missing.length || alreadyVerified) return;
    setBusy(true);
    setError(null);
    try {
      const fd = new FormData();
      fd.append("module", module);
      fd.append("entityType", entityType);
      fd.append("legalFullName", legalFullName.trim());
      fd.append("dateOfBirth", dateOfBirth);
      fd.append("phone", phone.trim());
      fd.append("email", email.trim());
      fd.append("countryOfResidence", countryOfResidence.trim());
      fd.append("tradeName", tradeName.trim());
      fd.append("businessAddress", requirePhysicalPresence ? businessAddress.trim() : "");
      if (requirePhysicalPresence && latitude) fd.append("latitude", latitude);
      if (requirePhysicalPresence && longitude) fd.append("longitude", longitude);
      if (module === "services" && serviceDomain) fd.append("serviceDomain", serviceDomain);
      fd.append("idDocumentType", idDocumentType);
      fd.append("reuseMarketKyc", reuseMarketKyc && canReuseKyc ? "true" : "false");
      fd.append("termsAccepted", "true");
      fd.append("commercialActivityConfirmed", "true");
      fd.append("skipBusinessDocs", skipBiz || !bizFile ? "true" : "false");
      if ((!reuseMarketKyc || !canReuseKyc) && idFile) {
        fd.append("idDocument", { uri: idFile.uri, name: idFile.name, type: idFile.mimeType } as any);
      }
      if ((!reuseMarketKyc || !canReuseKyc) && selfieFile) {
        fd.append("selfie", { uri: selfieFile.uri, name: selfieFile.name, type: selfieFile.mimeType } as any);
      }
      if (!skipBiz && bizFile && selectedBizKey) {
        fd.append("businessDocumentKey", selectedBizKey);
        fd.append("businessDocument", { uri: bizFile.uri, name: bizFile.name, type: bizFile.mimeType } as any);
        fd.set("skipBusinessDocs", "false");
      }
      const res = await submitSellerVerification(token, fd);
      setDoneMsg(res.message || tr("Submitted"));
      setAlreadyVerified(res.profile?.identityStatus === "verified");
      setBadges({
        identityVerified: res.profile?.identityStatus === "verified",
        businessVerified: res.profile?.businessStatus === "verified",
        warehouseVerified: badges?.warehouseVerified || false,
        storeVerified: badges?.storeVerified || false,
      });
    } catch (e) {
      setError(e instanceof Error ? e.message : tr("Submit failed"));
    } finally {
      setBusy(false);
    }
  }

  return (
    <ScrollView contentContainerStyle={styles.pad}>
        {loading ? (
          <ActivityIndicator color={T.accent} />
        ) : (
          <>
            <View style={styles.badges}>
              <Badge on={!!badges?.identityVerified} label={tr("Identity Verified")} />
              <Badge on={!!badges?.businessVerified} label={tr("Business Verified")} />
              {module === "wholesale" && <Badge on={!!badges?.warehouseVerified} label={tr("Warehouse Verified")} />}
              {module === "autoparts" && <Badge on={!!badges?.storeVerified} label={tr("Store Verified")} />}
            </View>

            {alreadyVerified && (
              <View style={styles.okBox} testID="seller-verification-already-verified">
                <Text style={styles.ok}>
                  {tr("Your Flexa identity is already verified (including restaurant). No new ID or selfie is required for digital Services.")}
                </Text>
              </View>
            )}

            {!alreadyVerified && (
              <>
            <Field label={tr("Activity type")}>
              <View style={styles.row}>
                <Chip
                  label={tr("Individual Seller")}
                  active={entityType === "individual"}
                  onPress={() => setEntityType("individual")}
                />
                <Chip
                  label={tr("Registered Business")}
                  active={entityType === "registered_business"}
                  onPress={() => setEntityType("registered_business")}
                />
              </View>
            </Field>
            <Field label={tr("Full legal name *")}>
              <TextInput style={styles.input} value={legalFullName} onChangeText={setLegalFullName} />
            </Field>
            <Field label={tr("Date of birth (YYYY-MM-DD) *")}>
              <TextInput style={styles.input} value={dateOfBirth} onChangeText={setDateOfBirth} placeholder="1990-01-15" />
            </Field>
            <Field label={`Verified phone * ${phoneVerified ? "✓" : tr("(verify in settings)")}`}>
              <TextInput
                style={[styles.input, phoneVerified && styles.inputLocked]}
                value={phone}
                onChangeText={setPhone}
                keyboardType="phone-pad"
                editable={!phoneVerified}
              />
            </Field>
            <Field label={`Verified email * ${emailVerified ? "✓" : ""}`}>
              <TextInput
                style={[styles.input, emailVerified && styles.inputLocked]}
                value={email}
                onChangeText={setEmail}
                keyboardType="email-address"
                autoCapitalize="none"
                editable={!emailVerified}
              />
            </Field>
            <Field label={tr("Country of residence *")}>
              <TextInput style={styles.input} value={countryOfResidence} onChangeText={setCountryOfResidence} />
              {module === "services" && !requirePhysicalPresence ? (
                <Text style={styles.optionalHint}>
                  {tr("Residence country only — GPS is not used to override this for digital services.")}
                </Text>
              ) : null}
            </Field>
            <Field label={module === "services" ? tr("Professional / trade name *") : tr("Trade name *")}>
              <TextInput style={styles.input} value={tradeName} onChangeText={setTradeName} />
            </Field>
            {requirePhysicalPresence ? (
              <>
            <Field label={tr(businessAddressLabel)}>
              <TextInput
                style={styles.input}
                value={businessAddress}
                onChangeText={setBusinessAddress}
                placeholder={
                  module === "services"
                    ? tr("Service / business street address")
                    : module === "beauty"
                      ? tr("Studio / shop street address")
                      : module === "autoparts"
                        ? tr("Store street address")
                        : tr("Warehouse / business street address")
                }
                testID="seller-verification-business-address"
              />
            </Field>
            <Field label="GPS *">
              <View style={styles.row}>
                <TextInput style={[styles.input, { flex: 1 }]} value={latitude} onChangeText={setLatitude} placeholder="lat" />
                <TextInput style={[styles.input, { flex: 1 }]} value={longitude} onChangeText={setLongitude} placeholder="lng" />
              </View>
              <Pressable style={styles.secondaryBtn} onPress={captureGps}>
                <Text style={styles.secondaryBtnText}>{tr("Use current GPS")}</Text>
              </Pressable>
            </Field>
              </>
            ) : (
              <Text style={styles.optionalHint} testID="seller-verification-digital-no-gps">
                {tr("Digital services: physical shop address and GPS are not required.")}
              </Text>
            )}

            {canReuseKyc && (
              <Pressable style={styles.checkRow} onPress={() => setReuseMarketKyc((v) => !v)}>
                <Text style={styles.checkBox}>{reuseMarketKyc ? "☑" : "☐"}</Text>
                <Text style={styles.checkText}>{tr("Reuse verified Flexa identity (any module)")}</Text>
              </Pressable>
            )}

            {(!reuseMarketKyc || !canReuseKyc) && (
              <>
                <Field label={tr("ID type *")}>
                  <View style={styles.row}>
                    {(["national_id", "passport", "driving_license"] as const).map((id) => (
                      <Chip key={id} label={id} active={idDocumentType === id} onPress={() => setIdDocumentType(id)} />
                    ))}
                  </View>
                </Field>
                <Field label={tr("Valid ID *")}>
                  <Pressable
                    style={styles.secondaryBtn}
                    testID="seller-verification-id-photo"
                    onPress={() => void pickImage(setIdFile, { title: tr("ID document") })}
                  >
                    <Text style={styles.secondaryBtnText}>{tr("Add photo")}</Text>
                  </Pressable>
                  {idFile && <Text style={styles.fileName}>{idFile.name}</Text>}
                </Field>
                <Field label={tr("Selfie *")}>
                  <Pressable
                    style={styles.secondaryBtn}
                    testID="seller-verification-selfie"
                    onPress={() => void pickImage(setSelfieFile, { cameraOnly: true, title: tr("Live selfie") })}
                  >
                    <Text style={styles.secondaryBtnText}>{tr("Take Photo")}</Text>
                  </Pressable>
                  <Text style={styles.optionalHint}>
                    {tr("Live camera capture is required for selfie verification. Gallery selection is not allowed.")}
                  </Text>
                  {selfieFile && <Text style={styles.fileName}>{selfieFile.name}</Text>}
                </Field>
              </>
            )}

            <Pressable style={styles.checkRow} onPress={() => setTermsAccepted((v) => !v)}>
              <Text style={styles.checkBox}>{termsAccepted ? "☑" : "☐"}</Text>
              <Text style={styles.checkText}>{tr("Accept Terms of Service *")}</Text>
            </Pressable>
            <Pressable style={styles.checkRow} onPress={() => setCommercialConfirmed((v) => !v)}>
              <Text style={styles.checkBox}>{commercialConfirmed ? "☑" : "☐"}</Text>
              <Text style={styles.checkText}>{tr("Confirm commercial activity *")}</Text>
            </Pressable>

            <View style={styles.optionalBox}>
              <Text style={styles.optionalTitle}>{tr("Commercial documents · Optional")}</Text>
              <Text style={styles.optionalHint}>
                {tr("Never blocks identity verification or account activation. Individual Sellers are not required to form an LLC.")}
              </Text>
              {bizDocs.map((d) => (
                <Pressable key={d.documentKey} style={styles.checkRow} onPress={() => { setSelectedBizKey(d.documentKey); setSkipBiz(false); }}>
                  <Text style={styles.checkBox}>{selectedBizKey === d.documentKey && !skipBiz ? "●" : "○"}</Text>
                  <View style={{ flex: 1 }}>
                    <Text style={styles.checkText}>{d.officialName}</Text>
                    <Text style={styles.optionalHint}>{d.label}</Text>
                  </View>
                </Pressable>
              ))}
              <Pressable
                style={styles.secondaryBtn}
                testID="seller-verification-biz-photo"
                onPress={() => {
                  setSkipBiz(false);
                  void pickImage(setBizFile, { title: tr("Business document") });
                }}
              >
                <Text style={styles.secondaryBtnText}>{tr("Add photo")}</Text>
              </Pressable>
              <View style={styles.row}>
                <Pressable
                  style={styles.secondaryBtn}
                  testID="seller-verification-biz-skip"
                  onPress={() => { setSkipBiz(true); setBizFile(null); }}
                >
                  <Text style={styles.secondaryBtnText}>{tr("Skip for Now")}</Text>
                </Pressable>
                <Pressable
                  style={styles.secondaryBtn}
                  testID="seller-verification-biz-later"
                  onPress={async () => {
                    if (!token) return;
                    try {
                      await skipBusinessDocs(token);
                      setSkipBiz(true);
                      setDoneMsg(tr("Business documents skipped — add later anytime."));
                    } catch (e) {
                      setError(e instanceof Error ? e.message : tr("Skip failed"));
                    }
                  }}
                >
                  <Text style={styles.secondaryBtnText}>{tr("Add Later")}</Text>
                </Pressable>
              </View>
              {bizFile && <Text style={styles.fileName}>{bizFile.name}</Text>}
            </View>

            {missing.length > 0 && (
              <View style={styles.missingBox} testID="seller-verification-missing">
                <Text style={styles.missingTitle}>{tr("Missing required fields")}</Text>
                {missing.map((k) => (
                  <Text key={k} style={styles.missingItem}>
                    • {tr(missingFieldLabel(k, module))}
                  </Text>
                ))}
              </View>
            )}

            <Pressable
              style={[styles.cta, (missing.length > 0 || busy) && styles.ctaDisabled]}
              disabled={missing.length > 0 || busy}
              onPress={onSubmit}
            >
              {busy ? <ActivityIndicator color="#fff" /> : <Text style={styles.ctaText}>{tr("Submit")}</Text>}
            </Pressable>
              </>
            )}

            {error && <Text style={styles.error}>{error}</Text>}
            {doneMsg && <Text style={styles.ok}>{doneMsg}</Text>}

            {module === "wholesale" && (
              <Pressable style={styles.link} onPress={() => router.push("/wholesale/seller/warehouse")}>
                <Text style={styles.linkText}>{tr("Open depot (Warehouse Verified)")}</Text>
              </Pressable>
            )}
            {module === "autoparts" && (
              <Pressable style={styles.link} onPress={() => router.push("/autoparts/register")}>
                <Text style={styles.linkText}>{tr("Open store registration (Store Verified)")}</Text>
              </Pressable>
            )}
          </>
        )}
      </ScrollView>
  );
}

function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <View style={styles.field}>
      <Text style={styles.label}>{label}</Text>
      {children}
    </View>
  );
}

function Chip({ label, active, onPress }: { label: string; active: boolean; onPress: () => void }) {
  return (
    <Pressable onPress={onPress} style={[styles.chip, active && styles.chipOn]}>
      <Text style={[styles.chipText, active && styles.chipTextOn]}>{label}</Text>
    </Pressable>
  );
}

function Badge({ on, label }: { on: boolean; label: string }) {
  return (
    <View style={[styles.badge, on && styles.badgeOn]}>
      <Text style={[styles.badgeText, on && styles.badgeTextOn]}>{on ? `✓ ${label}` : label}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  pad: { paddingBottom: 40, gap: 10 },
  badges: { flexDirection: "row", flexWrap: "wrap", gap: 6, marginBottom: 8 },
  badge: { backgroundColor: "#f3f4f6", borderRadius: 6, paddingHorizontal: 8, paddingVertical: 4 },
  badgeOn: { backgroundColor: "#d1fae5" },
  badgeText: { fontSize: 10, fontWeight: "800", color: "#6b7280" },
  badgeTextOn: { color: "#065f46" },
  field: { gap: 6 },
  label: { fontSize: 12, fontWeight: "800", color: T.ink },
  input: {
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: T.line,
    borderRadius: 12,
    paddingHorizontal: 12,
    paddingVertical: 10,
    backgroundColor: T.white,
    fontSize: 14,
    color: T.ink,
  },
  inputLocked: { backgroundColor: "#f3f4f6", color: "#6b7280" },
  okBox: {
    backgroundColor: "#ecfdf5",
    borderRadius: 12,
    padding: 12,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: "#a7f3d0",
  },
  row: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  chip: { borderRadius: 999, borderWidth: 1, borderColor: T.line, paddingHorizontal: 10, paddingVertical: 6, backgroundColor: T.white },
  chipOn: { backgroundColor: T.accentSoft, borderColor: T.accent },
  chipText: { fontSize: 11, fontWeight: "700", color: T.muted },
  chipTextOn: { color: T.accent },
  secondaryBtn: {
    borderRadius: 10,
    borderWidth: 1,
    borderColor: T.line,
    paddingHorizontal: 10,
    paddingVertical: 8,
    backgroundColor: T.white,
  },
  secondaryBtnText: { fontSize: 11, fontWeight: "800", color: T.ink },
  checkRow: { flexDirection: "row", gap: 8, alignItems: "flex-start", marginTop: 4 },
  checkBox: { fontSize: 16, width: 22 },
  checkText: { flex: 1, fontSize: 13, color: T.ink, fontWeight: "600" },
  optionalBox: {
    marginTop: 8,
    borderWidth: 1,
    borderStyle: "dashed",
    borderColor: "#f59e0b",
    borderRadius: 14,
    padding: 12,
    gap: 8,
    backgroundColor: "#fffbeb",
  },
  optionalTitle: { fontSize: 12, fontWeight: "900", color: "#92400e", textTransform: "uppercase" },
  optionalHint: { fontSize: 11, color: T.muted, lineHeight: 15 },
  fileName: { fontSize: 11, color: "#065f46", fontWeight: "700" },
  missingBox: { backgroundColor: "#fff7ed", borderRadius: 10, padding: 10, borderWidth: 1, borderColor: "#fed7aa" },
  missingTitle: { fontWeight: "800", fontSize: 12, color: "#9a3412" },
  missingItem: { fontSize: 11, color: "#9a3412", marginTop: 2 },
  error: { color: "#b91c1c", fontSize: 13 },
  ok: { color: "#065f46", fontSize: 13, fontWeight: "700" },
  cta: { marginTop: 8, backgroundColor: T.accent, borderRadius: 12, paddingVertical: 14, alignItems: "center" },
  ctaDisabled: { opacity: 0.4 },
  ctaText: { color: "#fff", fontWeight: "800", fontSize: 14 },
  link: { marginTop: 10, alignItems: "center" },
  linkText: { color: T.accent, fontWeight: "700", fontSize: 13 },
});
