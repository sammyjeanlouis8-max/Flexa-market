import { useRouter } from "expo-router";
import React, { useEffect, useMemo, useState } from "react";
import {
  ActivityIndicator,
  Alert,
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";
import { AutopartsShell } from "@/components/autoparts/AutopartsShell";
import { useAuth } from "@/context/AuthContext";
import { useLanguage } from "@/context/LanguageContext";
import {
  addAutopartsGarageVehicle,
  decodeAutopartsVin,
  deleteAutopartsGarageVehicle,
  fetchAutopartsGarage,
  type AutopartsGarageVehicle,
} from "@/lib/autopartsApi";
import {
  AUTOPARTS_VEHICLE_MAKES,
  autopartsYears,
  modelsForMake,
} from "@/lib/autopartsVehicleCatalog";
import { autopartsTheme as T } from "@/lib/autopartsTheme";
import { useScreenText } from "@/hooks/useScreenText";

type PickerKind = "make" | "model" | "year" | null;

export default function AutopartsGarageScreen() {
  const tr = useScreenText();
  const router = useRouter();
  const { t } = useLanguage();
  const { token } = useAuth();
  const [rows, setRows] = useState<AutopartsGarageVehicle[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [form, setForm] = useState({
    make: "",
    model: "",
    year: "",
    trim: "",
    engine: "",
    nickname: "",
    vin: "",
  });
  const [busy, setBusy] = useState(false);
  const [decoding, setDecoding] = useState(false);
  const [picker, setPicker] = useState<PickerKind>(null);

  const years = useMemo(() => autopartsYears(), []);
  const models = form.make ? modelsForMake(form.make) : [];

  async function load() {
    try {
      setRows(await fetchAutopartsGarage({ token }));
      setError(null);
    } catch (e: any) {
      setRows([]);
      setError(e?.message || tr("Error"));
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    void load();
  }, [token]);

  async function decodeVin() {
    const vin = form.vin.trim();
    if (!vin) {
      setError(t("autoparts_vinRequired") || "Enter a 17-character VIN to decode.");
      return;
    }
    setDecoding(true);
    setError(null);
    try {
      const decoded = await decodeAutopartsVin(vin, { token });
      setForm((f) => ({
        ...f,
        vin: decoded.vin || f.vin,
        make: decoded.make || f.make,
        model: decoded.model || f.model,
        year: decoded.year != null ? String(decoded.year) : f.year,
        trim: decoded.trim || f.trim,
        engine: decoded.engine || f.engine,
      }));
      if (decoded.error) {
        setError(decoded.error);
      }
    } catch (e: any) {
      setError(e?.message || t("autoparts_vinDecodeFailed") || "VIN decode failed.");
    } finally {
      setDecoding(false);
    }
  }

  async function add() {
    if (!form.make || !form.model || !form.year) {
      setError(t("autoparts_garageFieldsRequired") || "Make, model, and year are required.");
      return;
    }
    setBusy(true);
    try {
      await addAutopartsGarageVehicle(
        {
          make: form.make,
          model: form.model,
          year: Number(form.year),
          trim: form.trim || undefined,
          engine: form.engine || undefined,
          nickname: form.nickname || undefined,
          vin: form.vin || undefined,
        },
        { token },
      );
      setForm({ make: "", model: "", year: "", trim: "", engine: "", nickname: "", vin: "" });
      await load();
    } catch (e: any) {
      setError(e?.message || tr("Error"));
    } finally {
      setBusy(false);
    }
  }

  function remove(id: number) {
    Alert.alert(
      t("autoparts_removeVehicle") || "Remove vehicle",
      t("autoparts_removeVehicleBody") || "Remove this vehicle from My Garage?",
      [
        { text: t("common_cancel") || "Cancel", style: "cancel" },
        {
          text: t("common_delete") || "Delete",
          style: "destructive",
          onPress: () =>
            void deleteAutopartsGarageVehicle(id, { token })
              .then(() => load())
              .catch((e: any) => setError(e?.message || tr("Error"))),
        },
      ],
    );
  }

  const pickerOptions =
    picker === "make"
      ? AUTOPARTS_VEHICLE_MAKES.map((m) => m.make)
      : picker === "model"
        ? models
        : picker === "year"
          ? years
          : [];

  return (
    <AutopartsShell title={t("autoparts_myGarage") || "My Garage"}>
      <Text style={styles.hint}>
        {t("autoparts_garageHint") ||
          "Save vehicles for faster part search. Decode a VIN to fill make, model, year, trim, and engine."}
      </Text>

      <View style={styles.form}>
        <TextInput
          testID="autoparts-garage-vin"
          style={styles.input}
          editable={!decoding && !busy}
          value={form.vin}
          onChangeText={(v) => setForm((f) => ({ ...f, vin: v.toUpperCase() }))}
          placeholder={t("autoparts_vinPlaceholder") || "VIN (17 characters)"}
          placeholderTextColor={T.muted}
          autoCapitalize="characters"
          autoCorrect={false}
          maxLength={20}
        />
        <Pressable
          testID="autoparts-garage-decode-vin"
          style={[styles.btnSecondary, decoding && { opacity: 0.6 }]}
          disabled={decoding || busy}
          onPress={() => void decodeVin()}
        >
          {decoding ? (
            <ActivityIndicator color={T.greenSoft} />
          ) : (
            <Text style={styles.btnSecondaryText}>
              {t("autoparts_decodeVin") || "Decode VIN"}
            </Text>
          )}
        </Pressable>

        <Pressable
          testID="autoparts-garage-make"
          style={styles.select}
          disabled={decoding}
          onPress={() => setPicker("make")}
        >
          <Text style={form.make ? styles.selectValue : styles.selectPlaceholder}>
            {form.make || t("autoparts_make") || "Make"}
          </Text>
        </Pressable>
        <Pressable
          testID="autoparts-garage-model"
          style={[styles.select, !form.make && styles.selectDisabled]}
          disabled={decoding || !form.make}
          onPress={() => setPicker("model")}
        >
          <Text style={form.model ? styles.selectValue : styles.selectPlaceholder}>
            {form.model || t("autoparts_model") || "Model"}
          </Text>
        </Pressable>
        <Pressable
          testID="autoparts-garage-year"
          style={styles.select}
          disabled={decoding}
          onPress={() => setPicker("year")}
        >
          <Text style={form.year ? styles.selectValue : styles.selectPlaceholder}>
            {form.year || t("autoparts_year") || "Year"}
          </Text>
        </Pressable>
        <TextInput
          testID="autoparts-garage-trim"
          style={styles.input}
          editable={!decoding}
          value={form.trim}
          onChangeText={(v) => setForm((f) => ({ ...f, trim: v }))}
          placeholder={t("autoparts_trimOptional") || "Trim (optional)"}
          placeholderTextColor={T.muted}
        />
        <TextInput
          testID="autoparts-garage-engine"
          style={styles.input}
          editable={!decoding}
          value={form.engine}
          onChangeText={(v) => setForm((f) => ({ ...f, engine: v }))}
          placeholder={t("autoparts_engineOptional") || "Engine (optional)"}
          placeholderTextColor={T.muted}
        />
        <TextInput
          style={styles.input}
          value={form.nickname}
          onChangeText={(v) => setForm((f) => ({ ...f, nickname: v }))}
          placeholder={t("autoparts_nicknameOptional") || "Nickname (optional)"}
          placeholderTextColor={T.muted}
        />
        <Pressable
          testID="auto-garage-8c03cdf1"
          style={styles.btn}
          disabled={busy || decoding}
          onPress={() => void add()}
        >
          <Text style={styles.btnText}>{t("autoparts_addVehicle") || "Add vehicle"}</Text>
        </Pressable>
      </View>

      {loading ? (
        <ActivityIndicator color={T.accent} />
      ) : error && rows.length === 0 ? (
        <Text style={styles.err}>{error}</Text>
      ) : rows.length === 0 ? (
        <Text style={styles.empty}>{t("autoparts_emptyGarageBody") || "Garage empty."}</Text>
      ) : (
        rows.map((v) => (
          <View key={v.id} style={styles.card}>
            <View style={{ flex: 1 }}>
              <Text style={styles.title}>
                {v.year} {v.make} {v.model}
              </Text>
              {v.nickname ? <Text style={styles.meta}>{v.nickname}</Text> : null}
              {v.vin ? <Text style={styles.meta}>VIN {v.vin}</Text> : null}
              {v.trim || v.engine ? (
                <Text style={styles.meta}>
                  {[v.trim, v.engine].filter(Boolean).join(" · ")}
                </Text>
              ) : null}
              <Pressable onPress={() => router.push({ pathname: "/autoparts/categories", params: {
                vehicleMake: v.make, vehicleModel: v.model, vehicleYear: String(v.year),
                vehicleEngine: v.engine || "", vehicleTrim: v.trim || "",
              } } as any)}>
                <Text style={styles.title}>{t("autoparts_search") || "Search parts"}</Text>
              </Pressable>
            </View>
            <Pressable
              testID={`autoparts-garage-remove-${v.id}`}
              onPress={() => remove(v.id)}
              hitSlop={8}
            >
              <Text style={styles.remove}>{t("common_delete") || "Delete"}</Text>
            </Pressable>
          </View>
        ))
      )}

      {error && rows.length > 0 ? <Text style={styles.err}>{error}</Text> : null}

      <Modal visible={!!picker} transparent animationType="fade" onRequestClose={() => setPicker(null)}>
        <Pressable style={styles.modalBackdrop} onPress={() => setPicker(null)}>
          <View style={styles.modalCard}>
            <Text style={styles.modalTitle}>
              {picker === "make"
                ? t("autoparts_make") || "Make"
                : picker === "model"
                  ? t("autoparts_model") || "Model"
                  : t("autoparts_year") || "Year"}
            </Text>
            <ScrollView style={{ maxHeight: 320 }}>
              {pickerOptions.map((opt) => (
                <Pressable
                  key={opt}
                  style={styles.modalRow}
                  onPress={() => {
                    if (picker === "make") setForm((f) => ({ ...f, make: opt, model: "" }));
                    if (picker === "model") setForm((f) => ({ ...f, model: opt }));
                    if (picker === "year") setForm((f) => ({ ...f, year: opt }));
                    setPicker(null);
                  }}
                >
                  <Text style={styles.modalRowText}>{opt}</Text>
                </Pressable>
              ))}
            </ScrollView>
          </View>
        </Pressable>
      </Modal>
    </AutopartsShell>
  );
}

const styles = StyleSheet.create({
  hint: { color: T.muted, fontSize: 12, lineHeight: 17, marginBottom: 12 },
  form: { marginBottom: 12 },
  select: {
    backgroundColor: T.white,
    borderWidth: 1,
    borderColor: T.border,
    borderRadius: 12,
    paddingHorizontal: 12,
    paddingVertical: 12,
    marginBottom: 8,
  },
  selectDisabled: { opacity: 0.5 },
  selectValue: { color: T.ink, fontWeight: "600" },
  selectPlaceholder: { color: T.muted },
  input: {
    backgroundColor: T.white,
    borderWidth: 1,
    borderColor: T.border,
    borderRadius: 12,
    paddingHorizontal: 12,
    paddingVertical: 10,
    marginBottom: 8,
    color: T.ink,
  },
  btn: {
    backgroundColor: T.greenSoft,
    borderRadius: 12,
    paddingVertical: 12,
    alignItems: "center",
  },
  btnText: { color: T.white, fontWeight: "800" },
  btnSecondary: {
    backgroundColor: T.white,
    borderWidth: 1,
    borderColor: T.greenSoft,
    borderRadius: 12,
    paddingVertical: 11,
    alignItems: "center",
    marginBottom: 10,
  },
  btnSecondaryText: { color: T.greenSoft, fontWeight: "800" },
  card: {
    backgroundColor: T.white,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: T.border,
    padding: 12,
    marginBottom: 8,
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
  },
  title: { fontWeight: "800", color: T.ink },
  meta: { marginTop: 2, color: T.muted, fontSize: 12 },
  remove: { color: "#B91C1C", fontWeight: "700", fontSize: 12 },
  empty: { color: T.muted, textAlign: "center", marginTop: 16 },
  err: { color: "#B91C1C", marginTop: 8 },
  modalBackdrop: {
    flex: 1,
    backgroundColor: "rgba(0,0,0,0.4)",
    justifyContent: "center",
    padding: 24,
  },
  modalCard: { backgroundColor: T.white, borderRadius: 16, padding: 14 },
  modalTitle: { fontWeight: "800", color: T.ink, marginBottom: 8 },
  modalRow: { paddingVertical: 12, borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: T.border },
  modalRowText: { color: T.ink, fontSize: 15 },
});
