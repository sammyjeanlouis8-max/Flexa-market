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

type PickerKind = "make" | "model" | "year" | null;

export default function AutopartsGarageScreen() {
  const { t } = useLanguage();
  const { token } = useAuth();
  const [rows, setRows] = useState<AutopartsGarageVehicle[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [form, setForm] = useState({ make: "", model: "", year: "", nickname: "" });
  const [busy, setBusy] = useState(false);
  const [picker, setPicker] = useState<PickerKind>(null);

  const years = useMemo(() => autopartsYears(), []);
  const models = form.make ? modelsForMake(form.make) : [];

  async function load() {
    try {
      setRows(await fetchAutopartsGarage({ token }));
      setError(null);
    } catch (e: any) {
      setRows([]);
      setError(e?.message || "Error");
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    void load();
  }, [token]);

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
          nickname: form.nickname || undefined,
        },
        { token },
      );
      setForm({ make: "", model: "", year: "", nickname: "" });
      await load();
    } catch (e: any) {
      setError(e?.message || "Error");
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
              .catch((e: any) => setError(e?.message || "Error")),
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
          "Save vehicles for faster part search. VIN decode ships with the next native build."}
      </Text>

      <View style={styles.form}>
        <Pressable
          testID="autoparts-garage-make"
          style={styles.select}
          onPress={() => setPicker("make")}
        >
          <Text style={form.make ? styles.selectValue : styles.selectPlaceholder}>
            {form.make || t("autoparts_make") || "Make"}
          </Text>
        </Pressable>
        <Pressable
          testID="autoparts-garage-model"
          style={[styles.select, !form.make && styles.selectDisabled]}
          disabled={!form.make}
          onPress={() => setPicker("model")}
        >
          <Text style={form.model ? styles.selectValue : styles.selectPlaceholder}>
            {form.model || t("autoparts_model") || "Model"}
          </Text>
        </Pressable>
        <Pressable
          testID="autoparts-garage-year"
          style={styles.select}
          onPress={() => setPicker("year")}
        >
          <Text style={form.year ? styles.selectValue : styles.selectPlaceholder}>
            {form.year || t("autoparts_year") || "Year"}
          </Text>
        </Pressable>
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
          disabled={busy}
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
  err: { color: "#B91C1C" },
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
