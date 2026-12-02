import * as ImagePicker from "expo-image-picker";
import * as Location from "expo-location";
import { useRouter } from "expo-router";
import React, { useEffect, useState } from "react";
import { Pressable, StyleSheet, Text, TextInput, View } from "react-native";
import { AutopartsShell } from "@/components/autoparts/AutopartsShell";
import { useAuth } from "@/context/AuthContext";
import { useLanguage } from "@/context/LanguageContext";
import { useMarketplace } from "@/context/MarketplaceContext";
import { registerAutopartsStore } from "@/lib/autopartsApi";
import { autopartsTheme as T } from "@/lib/autopartsTheme";

type FormState = {
  name: string;
  phone: string;
  city: string;
  country: string;
  address: string;
  description: string;
  logoUrl: string;
  lat: string;
  lng: string;
  hours: string;
  deliveryOptions: string;
};

export default function AutopartsRegisterScreen() {
  const { t } = useLanguage();
  const { token, user } = useAuth();
  const { country: marketplaceCountry } = useMarketplace();
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [form, setForm] = useState<FormState>({
    name: "",
    phone: "",
    city: "",
    country: "",
    address: "",
    description: "",
    logoUrl: "",
    lat: "",
    lng: "",
    hours: "",
    deliveryOptions: "",
  });

  useEffect(() => {
    const country = (user?.country || marketplaceCountry || "").trim();
    if (country) setForm((f) => (f.country ? f : { ...f, country }));
  }, [user?.country, marketplaceCountry]);

  async function captureGps() {
    try {
      const perm = await Location.requestForegroundPermissionsAsync();
      if (perm.status !== "granted") {
        setError(t("autoparts_locationDenied") || "Location permission denied. Enter country and city manually.");
        return;
      }
      const pos = await Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.Balanced });
      const places = await Location.reverseGeocodeAsync({
        latitude: pos.coords.latitude,
        longitude: pos.coords.longitude,
      });
      const place = places[0];
      setForm((f) => ({
        ...f,
        lat: String(pos.coords.latitude),
        lng: String(pos.coords.longitude),
        city: f.city || place?.city || place?.subregion || f.city,
        country: f.country || place?.country || f.country,
        address:
          f.address ||
          [place?.streetNumber, place?.street, place?.city].filter(Boolean).join(" ") ||
          f.address,
      }));
      setError(null);
    } catch (e: any) {
      setError(e?.message || t("autoparts_locationDenied") || "Could not read GPS location.");
    }
  }

  async function pickLogo() {
    const perm = await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (!perm.granted) {
      setError(t("autoparts_photosDenied") || "Photo library permission denied.");
      return;
    }
    const picked = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ["images"],
      quality: 0.85,
    });
    if (picked.canceled || !picked.assets?.[0]?.uri) return;
    // Local URI retained for submission; server accepts logoUrl when available.
    setForm((f) => ({ ...f, logoUrl: picked.assets[0].uri }));
  }

  async function submit() {
    if (!form.name.trim() || !form.city.trim() || !form.country.trim()) {
      setError(
        t("autoparts_registerRequired") ||
          "Store name, city, and country are required. Country is not assumed.",
      );
      return;
    }
    setBusy(true);
    setError(null);
    try {
      await registerAutopartsStore(
        {
          name: form.name.trim(),
          phone: form.phone.trim() || null,
          city: form.city.trim(),
          country: form.country.trim(),
          address: form.address.trim() || null,
          streetAddress: form.address.trim() || null,
          description: form.description.trim() || null,
          logoUrl: form.logoUrl.startsWith("http") ? form.logoUrl : null,
          latitude: form.lat ? Number(form.lat) : null,
          longitude: form.lng ? Number(form.lng) : null,
          hours: form.hours.trim() ? { notes: form.hours.trim() } : {},
          offersDelivery: /deliver/i.test(form.deliveryOptions),
          offersPickup: !form.deliveryOptions.trim() || /pickup|pick-up|retrait/i.test(form.deliveryOptions),
          termsAccepted: true,
        },
        { token },
      );
      router.push("/autoparts/status" as any);
    } catch (e: any) {
      setError(e?.message || "Error");
    } finally {
      setBusy(false);
    }
  }

  return (
    <AutopartsShell title={t("autoparts_registerCta") || "Become an Auto Parts Seller"}>
      <Text style={styles.note}>
        {t("autoparts_registerIdentityNote") ||
          "Identity documents and selfies are collected only through the secure verification flow after submission. They remain private to authorized reviewers."}
      </Text>

      {(
        [
          ["name", t("autoparts_storeName") || "Store name"],
          ["phone", t("autoparts_phone") || "Phone"],
          ["address", t("autoparts_address") || "Physical address"],
          ["city", t("autoparts_city") || "City"],
          ["country", t("autoparts_country") || "Country"],
          ["hours", t("autoparts_hours") || "Opening hours"],
          ["deliveryOptions", t("autoparts_deliveryOptions") || "Delivery / pickup options"],
        ] as const
      ).map(([key, placeholder]) => (
        <TextInput
          key={key}
          style={styles.input}
          value={form[key]}
          onChangeText={(v) => setForm((f) => ({ ...f, [key]: v }))}
          placeholder={placeholder}
          placeholderTextColor={T.muted}
          testID={`autoparts-register-${key}`}
        />
      ))}

      <TextInput
        style={[styles.input, { height: 80 }]}
        value={form.description}
        onChangeText={(v) => setForm((f) => ({ ...f, description: v }))}
        placeholder={t("autoparts_description") || "Store description"}
        placeholderTextColor={T.muted}
        multiline
      />

      <View style={styles.row}>
        <Pressable style={styles.secondaryBtn} onPress={() => void captureGps()}>
          <Text style={styles.secondaryText}>{t("autoparts_useGps") || "Use GPS"}</Text>
        </Pressable>
        <Pressable style={styles.secondaryBtn} onPress={() => void pickLogo()}>
          <Text style={styles.secondaryText}>
            {form.logoUrl
              ? t("autoparts_logoSelected") || "Logo selected"
              : t("autoparts_pickLogo") || "Store logo"}
          </Text>
        </Pressable>
      </View>
      {form.lat && form.lng ? (
        <Text style={styles.meta}>
          GPS: {Number(form.lat).toFixed(5)}, {Number(form.lng).toFixed(5)}
        </Text>
      ) : null}

      {error ? <Text style={styles.err}>{error}</Text> : null}
      <Pressable style={styles.btn} disabled={busy} onPress={() => void submit()} testID="autoparts-register-submit">
        <Text style={styles.btnText}>
          {busy ? "…" : t("autoparts_submitRegistration") || "Submit"}
        </Text>
      </Pressable>
    </AutopartsShell>
  );
}

const styles = StyleSheet.create({
  note: { fontSize: 11, color: T.muted, marginBottom: 12, lineHeight: 15 },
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
  row: { flexDirection: "row", gap: 8, marginBottom: 8 },
  secondaryBtn: {
    flex: 1,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: T.border,
    backgroundColor: T.blushSoft,
    paddingVertical: 12,
    alignItems: "center",
  },
  secondaryText: { color: T.green, fontWeight: "800", fontSize: 12 },
  meta: { fontSize: 11, color: T.muted, marginBottom: 8 },
  btn: {
    backgroundColor: T.greenSoft,
    borderRadius: 12,
    paddingVertical: 14,
    alignItems: "center",
    marginTop: 8,
  },
  btnText: { color: T.white, fontWeight: "800" },
  err: { color: "#B91C1C", marginBottom: 8 },
});
