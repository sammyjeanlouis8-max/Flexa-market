import AsyncStorage from "@react-native-async-storage/async-storage";
import * as Location from "expo-location";
import { useRouter } from "expo-router";
import React, { useEffect, useState } from "react";
import {
  ActivityIndicator,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";
import { AutopartsShell } from "@/components/autoparts/AutopartsShell";
import { NativePhotoField } from "@/components/media/NativePhotoField";
import { useAuth } from "@/context/AuthContext";
import { useLanguage } from "@/context/LanguageContext";
import { useMarketplace } from "@/context/MarketplaceContext";
import {
  fetchMyAutopartsStores,
  registerAutopartsStore,
  submitMyAutopartsStore,
  updateMyAutopartsStore,
} from "@/lib/autopartsApi";
import { autopartsTheme as T } from "@/lib/autopartsTheme";

const DRAFT_KEY = "flexa_autoparts_store_registration_draft_v1";

const WEEKDAYS = [
  { id: "mon", label: "Mon" },
  { id: "tue", label: "Tue" },
  { id: "wed", label: "Wed" },
  { id: "thu", label: "Thu" },
  { id: "fri", label: "Fri" },
  { id: "sat", label: "Sat" },
  { id: "sun", label: "Sun" },
] as const;

type DayHours = { open: string; close: string; closed: boolean };

type FormState = {
  storeId: number | null;
  name: string;
  description: string;
  phone: string;
  email: string;
  country: string;
  region: string;
  city: string;
  streetAddress: string;
  latitude: string;
  longitude: string;
  logoUrl: string;
  coverUrl: string;
  photos: string[];
  hours: Record<string, DayHours>;
  docsPrivateKeys: string[];
  termsAccepted: boolean;
};

function defaultHours(): Record<string, DayHours> {
  const hours: Record<string, DayHours> = {};
  for (const d of WEEKDAYS) {
    hours[d.id] = { open: "08:00", close: "18:00", closed: d.id === "sun" };
  }
  return hours;
}

function emptyForm(country = "Haiti"): FormState {
  return {
    storeId: null,
    name: "",
    description: "",
    phone: "",
    email: "",
    country,
    region: "",
    city: "",
    streetAddress: "",
    latitude: "",
    longitude: "",
    logoUrl: "",
    coverUrl: "",
    photos: [],
    hours: defaultHours(),
    docsPrivateKeys: [],
    termsAccepted: false,
  };
}

export default function AutopartsRegisterScreen() {
  const { t } = useLanguage();
  const { token, user } = useAuth();
  const { country } = useMarketplace();
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [draftNote, setDraftNote] = useState<string | null>(null);
  const [hydrated, setHydrated] = useState(false);
  const initialCountry = (user?.country || country || "Haiti").trim() || "Haiti";
  const [form, setForm] = useState<FormState>(() => emptyForm(initialCountry));

  useEffect(() => {
    void (async () => {
      try {
        const raw = await AsyncStorage.getItem(DRAFT_KEY);
        if (raw) {
          const parsed = JSON.parse(raw);
          setForm((f) => ({
            ...f,
            ...parsed,
            hours: { ...defaultHours(), ...(parsed.hours || {}) },
            photos: Array.isArray(parsed.photos) ? parsed.photos : [],
            docsPrivateKeys: Array.isArray(parsed.docsPrivateKeys) ? parsed.docsPrivateKeys : [],
          }));
        }
      } catch {
        /* ignore */
      }
      setHydrated(true);
    })();
  }, []);

  useEffect(() => {
    if (!token) return;
    fetchMyAutopartsStores({ token })
      .then((rows) => {
        const s = rows[0];
        if (!s) return;
        setForm((f) => ({
          ...f,
          storeId: s.id,
          name: s.name || f.name,
          description: s.description || f.description,
          phone: s.phone || f.phone,
          email: s.email || f.email,
          country: s.country || f.country,
          region: s.region || f.region,
          city: s.city || f.city,
          streetAddress: s.streetAddress || f.streetAddress,
          latitude: s.latitude != null ? String(s.latitude) : f.latitude,
          longitude: s.longitude != null ? String(s.longitude) : f.longitude,
          logoUrl: s.logoUrl || f.logoUrl,
          coverUrl: s.coverUrl || f.coverUrl,
          photos: Array.isArray(s.photos) && s.photos.length ? s.photos : f.photos,
          hours: s.hours && typeof s.hours === "object" ? { ...defaultHours(), ...(s.hours as Record<string, DayHours>) } : f.hours,
        }));
      })
      .catch(() => undefined);
  }, [token]);

  useEffect(() => {
    if (!hydrated) return;
    const id = setTimeout(() => {
      void AsyncStorage.setItem(DRAFT_KEY, JSON.stringify(form));
    }, 400);
    return () => clearTimeout(id);
  }, [form, hydrated]);

  async function useCurrentLocation() {
    const perm = await Location.requestForegroundPermissionsAsync();
    if (!perm.granted) {
      setError(t("autoparts_geoDenied") || "Location permission required. Enter GPS manually.");
      return;
    }
    const pos = await Location.getCurrentPositionAsync({});
    setForm((f) => ({
      ...f,
      latitude: String(pos.coords.latitude.toFixed(6)),
      longitude: String(pos.coords.longitude.toFixed(6)),
    }));
    setError(null);
  }

  async function persist(submitAfter: boolean) {
    if (!token) {
      setError(t("autoparts_authRequired") || "Sign in required");
      return;
    }
    setBusy(true);
    setError(null);
    try {
      if (form.name.trim().length < 2 || !form.country.trim() || !form.city.trim()) {
        throw new Error(t("autoparts_requiredBasics") || "Store name, country, and city are required.");
      }
      if (!form.phone.trim()) throw new Error(t("autoparts_phoneRequired") || "Phone is required.");
      if (!form.streetAddress.trim()) {
        throw new Error(t("autoparts_addressRequired") || "Street address is required.");
      }
      if (submitAfter && !form.termsAccepted) {
        throw new Error(t("autoparts_termsRequired") || "Accept the terms to submit.");
      }

      const payload = {
        name: form.name.trim(),
        description: form.description.trim(),
        phone: form.phone.trim(),
        email: form.email.trim() || undefined,
        country: form.country.trim(),
        region: form.region.trim() || undefined,
        city: form.city.trim(),
        streetAddress: form.streetAddress.trim(),
        latitude: form.latitude ? Number(form.latitude) : undefined,
        longitude: form.longitude ? Number(form.longitude) : undefined,
        logoUrl: form.logoUrl || undefined,
        coverUrl: form.coverUrl || undefined,
        photos: form.photos,
        hours: form.hours,
        docsPrivateKeys: form.docsPrivateKeys,
        termsAccepted: form.termsAccepted,
      };

      let storeId = form.storeId;
      if (storeId) {
        await updateMyAutopartsStore(payload, { token });
      } else {
        try {
          const created = await registerAutopartsStore(payload, { token });
          storeId = created.id;
          setForm((f) => ({ ...f, storeId }));
        } catch (createErr: any) {
          if (/already have/i.test(String(createErr?.message || ""))) {
            const updated = await updateMyAutopartsStore(payload, { token });
            storeId = updated.id;
            setForm((f) => ({ ...f, storeId }));
          } else {
            throw createErr;
          }
        }
      }

      if (submitAfter && storeId) {
        await submitMyAutopartsStore(storeId, { token });
        await AsyncStorage.removeItem(DRAFT_KEY);
        router.push("/autoparts/status" as any);
        return;
      }
      setDraftNote(t("autoparts_draftSavedServer") || "Draft saved.");
    } catch (e: any) {
      setError(e?.message || "Error");
    } finally {
      setBusy(false);
    }
  }

  return (
    <AutopartsShell title={t("autoparts_registerCta") || "Register your Autoparts store"}>
      <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={{ paddingBottom: 40 }}>
        <Text style={styles.help}>
          {t("autoparts_registerSubtitle") ||
            "Add cover, logo, gallery, and location — then submit for Flexa review."}
        </Text>

        <NativePhotoField
          token={token}
          value={form.coverUrl ? [form.coverUrl] : []}
          onChange={(urls) => setForm((f) => ({ ...f, coverUrl: urls[0] || "" }))}
          max={1}
          allowsEditing
          aspect={[16, 9]}
          variant="wide"
          iconOnly
          label={t("autoparts_coverPhoto") || "Cover photo (16:9)"}
          helpText={t("nativePhoto_galleryOrCamera") || "Choose from Gallery or Take Photo"}
          testID="autoparts-register-cover"
        />
        <NativePhotoField
          token={token}
          value={form.logoUrl ? [form.logoUrl] : []}
          onChange={(urls) => setForm((f) => ({ ...f, logoUrl: urls[0] || "" }))}
          max={1}
          allowsEditing
          aspect={[1, 1]}
          variant="circle"
          iconOnly
          label={t("autoparts_storeLogo") || "Store logo (circular preview)"}
          testID="autoparts-register-logo"
        />
        <NativePhotoField
          token={token}
          value={form.photos}
          onChange={(photos) => setForm((f) => ({ ...f, photos }))}
          max={12}
          multiple
          label={t("autoparts_storeGallery") || "Store photo gallery"}
          testID="autoparts-register-gallery"
        />

        {(
          [
            ["name", t("autoparts_storeName") || "Store name"],
            ["phone", t("autoparts_phone") || "Phone"],
            ["email", t("autoparts_email") || "Email"],
            ["region", t("autoparts_department") || "Department / region"],
            ["city", t("autoparts_city") || "City"],
            ["streetAddress", t("autoparts_address") || "Street address"],
            ["country", t("autoparts_country") || "Country"],
          ] as const
        ).map(([key, label]) => (
          <View key={key}>
            <Text style={styles.label}>{label}</Text>
            <TextInput
              style={styles.input}
              value={form[key]}
              onChangeText={(v) => setForm((f) => ({ ...f, [key]: v }))}
              placeholder={label}
              placeholderTextColor={T.muted}
              keyboardType={key === "phone" ? "phone-pad" : key === "email" ? "email-address" : "default"}
              autoCapitalize={key === "email" ? "none" : "sentences"}
            />
          </View>
        ))}

        <Text style={styles.label}>{t("autoparts_gps") || "GPS coordinates"}</Text>
        <View style={styles.row}>
          <TextInput
            style={[styles.input, { flex: 1 }]}
            value={form.latitude}
            onChangeText={(v) => setForm((f) => ({ ...f, latitude: v }))}
            placeholder={t("autoparts_latitude") || "Latitude"}
            placeholderTextColor={T.muted}
            keyboardType="decimal-pad"
          />
          <TextInput
            style={[styles.input, { flex: 1 }]}
            value={form.longitude}
            onChangeText={(v) => setForm((f) => ({ ...f, longitude: v }))}
            placeholder={t("autoparts_longitude") || "Longitude"}
            placeholderTextColor={T.muted}
            keyboardType="decimal-pad"
          />
        </View>
        <Pressable style={styles.secondaryBtn} onPress={() => void useCurrentLocation()} testID="autoparts-use-location">
          <Text style={styles.secondaryBtnText}>
            {t("autoparts_useCurrentLocation") || "Use current location"}
          </Text>
        </Pressable>

        <Text style={styles.label}>{t("autoparts_description") || "Description"}</Text>
        <TextInput
          style={[styles.input, { minHeight: 80, textAlignVertical: "top" }]}
          value={form.description}
          onChangeText={(v) => setForm((f) => ({ ...f, description: v }))}
          placeholder={t("autoparts_description") || "Description"}
          placeholderTextColor={T.muted}
          multiline
        />

        <Text style={styles.label}>{t("autoparts_businessHours") || "Business hours"}</Text>
        {WEEKDAYS.map((d) => {
          const day = form.hours[d.id] || { open: "08:00", close: "18:00", closed: false };
          return (
            <View key={d.id} style={styles.dayRow}>
              <Text style={styles.dayLabel}>{d.label}</Text>
              <Pressable
                style={[styles.chip, day.closed && styles.chipOn]}
                onPress={() =>
                  setForm((f) => ({
                    ...f,
                    hours: { ...f.hours, [d.id]: { ...day, closed: !day.closed } },
                  }))
                }
              >
                <Text style={[styles.chipText, day.closed && styles.chipTextOn]}>
                  {day.closed ? (t("autoparts_closed") || "Closed") : (t("autoparts_open") || "Open")}
                </Text>
              </Pressable>
              {!day.closed ? (
                <>
                  <TextInput
                    style={styles.timeInput}
                    value={day.open}
                    onChangeText={(v) =>
                      setForm((f) => ({ ...f, hours: { ...f.hours, [d.id]: { ...day, open: v } } }))
                    }
                    placeholder="08:00"
                    placeholderTextColor={T.muted}
                  />
                  <Text style={styles.meta}>–</Text>
                  <TextInput
                    style={styles.timeInput}
                    value={day.close}
                    onChangeText={(v) =>
                      setForm((f) => ({ ...f, hours: { ...f.hours, [d.id]: { ...day, close: v } } }))
                    }
                    placeholder="18:00"
                    placeholderTextColor={T.muted}
                  />
                </>
              ) : null}
            </View>
          );
        })}

        <NativePhotoField
          token={token}
          value={form.docsPrivateKeys}
          onChange={(docsPrivateKeys) => setForm((f) => ({ ...f, docsPrivateKeys: docsPrivateKeys.slice(0, 1) }))}
          max={1}
          label={t("autoparts_businessLicenseOptional") || "Business license (optional)"}
          helpText={
            t("autoparts_businessLicenseHint") ||
            "Private document for Flexa review — never shown publicly."
          }
          testID="autoparts-register-license"
        />

        <Pressable
          style={styles.termsRow}
          onPress={() => setForm((f) => ({ ...f, termsAccepted: !f.termsAccepted }))}
        >
          <View style={[styles.checkbox, form.termsAccepted && styles.checkboxOn]} />
          <Text style={styles.termsText}>
            {t("autoparts_acceptTerms") ||
              "I confirm this store information is accurate and accept Flexa terms."}
          </Text>
        </Pressable>

        {draftNote ? <Text style={styles.ok}>{draftNote}</Text> : null}
        {error ? <Text style={styles.err}>{error}</Text> : null}

        <Pressable
          style={[styles.secondaryBtn, { marginTop: 8 }]}
          disabled={busy}
          onPress={() => void persist(false)}
        >
          <Text style={styles.secondaryBtnText}>{t("autoparts_saveDraft") || "Save draft"}</Text>
        </Pressable>
        <Pressable
          style={[styles.btn, busy && { opacity: 0.6 }]}
          disabled={busy}
          onPress={() => void persist(true)}
          testID="autoparts-submit-registration"
        >
          {busy ? (
            <ActivityIndicator color="#fff" />
          ) : (
            <Text style={styles.btnText}>
              {t("autoparts_submitRegistration") || "Submit for review"}
            </Text>
          )}
        </Pressable>
        <Pressable style={{ marginTop: 12, alignItems: "center" }} onPress={() => router.push("/autoparts/verification")}>
          <Text style={{ color: T.accent || "#0f766e", fontWeight: "800", fontSize: 13 }}>
            {t("autoparts_verificationTitle") || "Seller identity verification"}
          </Text>
        </Pressable>
      </ScrollView>
    </AutopartsShell>
  );
}

const styles = StyleSheet.create({
  help: { color: T.muted, fontSize: 13, marginBottom: 12, lineHeight: 18 },
  label: { fontWeight: "800", color: T.ink, fontSize: 13, marginTop: 10, marginBottom: 6 },
  input: {
    backgroundColor: T.white,
    borderWidth: 1,
    borderColor: T.border,
    borderRadius: 12,
    paddingHorizontal: 12,
    paddingVertical: 12,
    marginBottom: 8,
    color: T.ink,
  },
  row: { flexDirection: "row", gap: 8 },
  dayRow: { flexDirection: "row", alignItems: "center", gap: 8, marginBottom: 8, flexWrap: "wrap" },
  dayLabel: { width: 36, fontWeight: "800", color: T.ink, fontSize: 12 },
  timeInput: {
    backgroundColor: T.white,
    borderWidth: 1,
    borderColor: T.border,
    borderRadius: 10,
    paddingHorizontal: 8,
    paddingVertical: 8,
    minWidth: 72,
    color: T.ink,
    fontSize: 12,
  },
  chip: {
    paddingHorizontal: 10,
    paddingVertical: 8,
    borderRadius: 10,
    backgroundColor: T.white,
    borderWidth: 1,
    borderColor: T.border,
  },
  chipOn: { backgroundColor: T.greenSoft, borderColor: T.greenSoft },
  chipText: { color: T.ink, fontWeight: "700", fontSize: 11 },
  chipTextOn: { color: "#fff" },
  secondaryBtn: {
    borderRadius: 12,
    borderWidth: 1,
    borderColor: T.border,
    paddingVertical: 12,
    alignItems: "center",
    marginBottom: 8,
    backgroundColor: T.white,
  },
  secondaryBtnText: { color: T.ink, fontWeight: "800" },
  btn: {
    backgroundColor: T.greenSoft,
    borderRadius: 12,
    paddingVertical: 14,
    alignItems: "center",
    marginTop: 4,
  },
  btnText: { color: "#fff", fontWeight: "800" },
  termsRow: { flexDirection: "row", alignItems: "flex-start", gap: 10, marginTop: 12, marginBottom: 8 },
  checkbox: {
    width: 20,
    height: 20,
    borderRadius: 6,
    borderWidth: 1.5,
    borderColor: T.greenSoft,
    backgroundColor: T.white,
    marginTop: 2,
  },
  checkboxOn: { backgroundColor: T.greenSoft },
  termsText: { flex: 1, color: T.ink, fontSize: 13, lineHeight: 18 },
  meta: { color: T.muted },
  err: { color: "#B91C1C", marginBottom: 8 },
  ok: { color: "#047857", marginBottom: 8, fontWeight: "700" },
});
