import React, { useCallback, useEffect, useMemo, useState } from "react";
import {
  ActivityIndicator,
  FlatList,
  Modal,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";
import { Feather } from "@expo/vector-icons";
import { AutopartsShell } from "@/components/autoparts/AutopartsShell";
import { useAuth } from "@/context/AuthContext";
import { useLanguage } from "@/context/LanguageContext";
import {
  addAutopartsGarageVehicle,
  fetchAutopartsGarage,
  fetchAutopartsVehicleMakes,
  fetchAutopartsVehicleModels,
  fetchAutopartsVehicleTrims,
  fetchAutopartsVehicleYears,
  type AutopartsGarageVehicle,
  type AutopartsVehicleMake,
  type AutopartsVehicleModel,
  type AutopartsVehicleTrim,
} from "@/lib/autopartsApi";
import { autopartsTheme as T } from "@/lib/autopartsTheme";

type PickerKind = "make" | "model" | "year" | "trim" | null;

type FormState = {
  make: string;
  model: string;
  year: string;
  engine: string;
  trim: string;
};

const EMPTY_FORM: FormState = { make: "", model: "", year: "", engine: "", trim: "" };

export default function AutopartsGarageScreen() {
  const { t } = useLanguage();
  const { token } = useAuth();
  const [rows, setRows] = useState<AutopartsGarageVehicle[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [form, setForm] = useState<FormState>(EMPTY_FORM);
  const [busy, setBusy] = useState(false);
  const [manual, setManual] = useState(false);

  const [makes, setMakes] = useState<AutopartsVehicleMake[]>([]);
  const [models, setModels] = useState<AutopartsVehicleModel[]>([]);
  const [years, setYears] = useState<number[]>([]);
  const [trims, setTrims] = useState<AutopartsVehicleTrim[]>([]);
  const [trimNote, setTrimNote] = useState<string | null>(null);
  const [pickerLoading, setPickerLoading] = useState(false);
  const [picker, setPicker] = useState<PickerKind>(null);
  const [pickerFilter, setPickerFilter] = useState("");

  async function loadGarage() {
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

  const loadCatalog = useCallback(async () => {
    setPickerLoading(true);
    try {
      const [makeRows, yearRows] = await Promise.all([
        fetchAutopartsVehicleMakes({ token }),
        fetchAutopartsVehicleYears({ token }),
      ]);
      setMakes(makeRows);
      setYears(yearRows);
      if (!makeRows.length) setManual(true);
    } catch {
      setMakes([]);
      setYears([]);
      setManual(true);
    } finally {
      setPickerLoading(false);
    }
  }, [token]);

  useEffect(() => {
    void loadGarage();
    void loadCatalog();
  }, [token, loadCatalog]);

  useEffect(() => {
    if (!form.make.trim() || manual) {
      setModels([]);
      return;
    }
    let cancelled = false;
    fetchAutopartsVehicleModels(form.make, { token })
      .then((rows) => {
        if (!cancelled) setModels(rows);
      })
      .catch(() => {
        if (!cancelled) {
          setModels([]);
          setManual(true);
        }
      });
    return () => {
      cancelled = true;
    };
  }, [form.make, token, manual]);

  useEffect(() => {
    const yearNum = Number(form.year);
    if (!form.make.trim() || !form.model.trim() || !Number.isFinite(yearNum) || manual) {
      setTrims([]);
      setTrimNote(null);
      return;
    }
    let cancelled = false;
    fetchAutopartsVehicleTrims({ make: form.make, model: form.model, year: yearNum }, { token })
      .then((res) => {
        if (cancelled) return;
        setTrims(res.trims ?? []);
        setTrimNote(res.note || (res.freeText ? t("autoparts_trimFreeText") : null));
      })
      .catch(() => {
        if (cancelled) return;
        setTrims([]);
        setTrimNote(t("autoparts_trimFreeText") || "Enter trim manually.");
      });
    return () => {
      cancelled = true;
    };
  }, [form.make, form.model, form.year, token, manual, t]);

  const pickerOptions = useMemo(() => {
    const q = pickerFilter.trim().toLowerCase();
    if (picker === "make") {
      return makes
        .map((m) => m.name)
        .filter((n) => !q || n.toLowerCase().includes(q));
    }
    if (picker === "model") {
      return models
        .map((m) => m.name)
        .filter((n) => !q || n.toLowerCase().includes(q));
    }
    if (picker === "year") {
      return years
        .map(String)
        .filter((n) => !q || n.includes(q));
    }
    if (picker === "trim") {
      return trims
        .map((m) => m.name)
        .filter((n) => !q || n.toLowerCase().includes(q));
    }
    return [];
  }, [picker, pickerFilter, makes, models, years, trims]);

  async function add() {
    if (!form.make.trim() || !form.model.trim() || !form.year.trim()) {
      setError(t("autoparts_vehicleRequired") || "Make, model, and year are required.");
      return;
    }
    setBusy(true);
    try {
      await addAutopartsGarageVehicle(
        {
          make: form.make.trim(),
          model: form.model.trim(),
          year: Number(form.year),
          engine: form.engine.trim() || undefined,
          trim: form.trim.trim() || undefined,
        },
        { token },
      );
      setForm(EMPTY_FORM);
      setError(null);
      await loadGarage();
    } catch (e: any) {
      setError(e?.message || "Error");
    } finally {
      setBusy(false);
    }
  }

  function openPicker(kind: PickerKind) {
    if (manual && (kind === "make" || kind === "model" || kind === "year")) return;
    if (kind === "model" && !form.make) return;
    if (kind === "trim" && (!form.make || !form.model || !form.year || trims.length === 0)) return;
    setPickerFilter("");
    setPicker(kind);
  }

  function selectOption(value: string) {
    if (!picker) return;
    if (picker === "make") {
      setForm((f) => ({ ...f, make: value, model: "", trim: "" }));
    } else if (picker === "model") {
      setForm((f) => ({ ...f, model: value, trim: "" }));
    } else if (picker === "year") {
      setForm((f) => ({ ...f, year: value, trim: "" }));
    } else if (picker === "trim") {
      setForm((f) => ({ ...f, trim: value }));
    }
    setPicker(null);
  }

  function renderField(
    key: keyof FormState,
    label: string,
    opts: { pickerKind?: PickerKind; optional?: boolean; multilineHint?: string } = {},
  ) {
    const canPick =
      !manual &&
      opts.pickerKind &&
      (opts.pickerKind === "make" ||
        opts.pickerKind === "year" ||
        (opts.pickerKind === "model" && !!form.make) ||
        (opts.pickerKind === "trim" && trims.length > 0));

    return (
      <View style={styles.field} key={key}>
        <Text style={styles.label}>
          {label}
          {opts.optional ? ` (${t("autoparts_optional") || "optional"})` : ""}
        </Text>
        {canPick ? (
          <Pressable style={styles.pickerBtn} onPress={() => openPicker(opts.pickerKind!)}>
            <Text style={[styles.pickerText, !form[key] && styles.placeholder]} numberOfLines={1}>
              {form[key] || label}
            </Text>
            <Feather name="chevron-down" size={16} color={T.muted} />
          </Pressable>
        ) : (
          <TextInput
            style={styles.input}
            value={form[key]}
            onChangeText={(v) => setForm((f) => ({ ...f, [key]: v }))}
            placeholder={opts.multilineHint || label}
            placeholderTextColor={T.muted}
            autoCapitalize="words"
          />
        )}
      </View>
    );
  }

  return (
    <AutopartsShell title={t("autoparts_myGarage") || "My garage"}>
      <View style={styles.form}>
        {pickerLoading ? <ActivityIndicator color={T.accent} style={{ marginBottom: 8 }} /> : null}
        {manual ? (
          <Text style={styles.hint}>
            {t("autoparts_vehicleManualFallback") ||
              "Vehicle catalog unavailable — enter make, model, and year manually."}
          </Text>
        ) : (
          <Pressable onPress={() => setManual(true)} style={styles.manualLink}>
            <Text style={styles.manualLinkText}>
              {t("autoparts_enterManually") || "Enter manually"}
            </Text>
          </Pressable>
        )}

        {renderField("make", t("autoparts_make") || "Make", { pickerKind: "make" })}
        {renderField("model", t("autoparts_model") || "Model", { pickerKind: "model" })}
        {renderField("year", t("autoparts_year") || "Year", { pickerKind: "year" })}
        {renderField("engine", t("autoparts_engine") || "Engine", {
          optional: true,
          multilineHint: t("autoparts_engineHint") || "e.g. 2.0L I4 (free-text)",
        })}
        {renderField("trim", t("autoparts_trim") || "Trim", {
          optional: true,
          pickerKind: "trim",
          multilineHint: t("autoparts_trimHint") || "Trim (optional free-text)",
        })}
        {trimNote ? <Text style={styles.hint}>{trimNote}</Text> : null}

        <Pressable style={styles.btn} disabled={busy} onPress={() => void add()}>
          <Text style={styles.btnText}>{t("autoparts_addVehicle") || "Add"}</Text>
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
            <Text style={styles.title}>
              {v.year} {v.make} {v.model}
            </Text>
            {(v.trim || v.engine) ? (
              <Text style={styles.meta}>
                {[v.trim, v.engine].filter(Boolean).join(" · ")}
              </Text>
            ) : null}
          </View>
        ))
      )}
      {error && rows.length > 0 ? <Text style={styles.err}>{error}</Text> : null}

      <Modal visible={!!picker} animationType="slide" transparent onRequestClose={() => setPicker(null)}>
        <Pressable style={styles.backdrop} onPress={() => setPicker(null)}>
          <View style={styles.sheet}>
            <Text style={styles.sheetTitle}>
              {picker === "make"
                ? t("autoparts_make") || "Make"
                : picker === "model"
                  ? t("autoparts_model") || "Model"
                  : picker === "year"
                    ? t("autoparts_year") || "Year"
                    : t("autoparts_trim") || "Trim"}
            </Text>
            <TextInput
              style={styles.search}
              value={pickerFilter}
              onChangeText={setPickerFilter}
              placeholder={t("autoparts_searchPlaceholder") || "Search…"}
              placeholderTextColor={T.muted}
              autoFocus
            />
            <FlatList
              data={pickerOptions}
              keyExtractor={(item) => item}
              keyboardShouldPersistTaps="handled"
              ListEmptyComponent={
                <Text style={styles.empty}>{t("autoparts_noVehicleOptions") || "No options."}</Text>
              }
              renderItem={({ item }) => (
                <Pressable style={styles.optionRow} onPress={() => selectOption(item)}>
                  <Text style={styles.optionText}>{item}</Text>
                </Pressable>
              )}
            />
          </View>
        </Pressable>
      </Modal>
    </AutopartsShell>
  );
}

const styles = StyleSheet.create({
  form: { marginBottom: 12 },
  field: { marginBottom: 8 },
  label: { fontSize: 12, fontWeight: "700", color: T.muted, marginBottom: 4 },
  input: {
    backgroundColor: T.white,
    borderWidth: 1,
    borderColor: T.border,
    borderRadius: 12,
    paddingHorizontal: 12,
    paddingVertical: 10,
    color: T.ink,
  },
  pickerBtn: {
    backgroundColor: T.white,
    borderWidth: 1,
    borderColor: T.border,
    borderRadius: 12,
    paddingHorizontal: 12,
    paddingVertical: 12,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
  },
  pickerText: { flex: 1, color: T.ink, fontWeight: "600", marginRight: 8 },
  placeholder: { color: T.muted, fontWeight: "500" },
  hint: { fontSize: 12, color: T.muted, marginBottom: 8, lineHeight: 16 },
  manualLink: { alignSelf: "flex-start", marginBottom: 8 },
  manualLinkText: { fontSize: 12, fontWeight: "700", color: T.orange },
  btn: { backgroundColor: T.greenSoft, borderRadius: 12, paddingVertical: 12, alignItems: "center", marginTop: 4 },
  btnText: { color: T.white, fontWeight: "800" },
  card: { backgroundColor: T.white, borderRadius: 12, borderWidth: 1, borderColor: T.border, padding: 12, marginBottom: 8 },
  title: { fontWeight: "800", color: T.ink },
  meta: { fontSize: 12, color: T.muted, marginTop: 4 },
  empty: { color: T.muted, textAlign: "center", marginTop: 16 },
  err: { color: "#B91C1C", marginTop: 8 },
  backdrop: { flex: 1, backgroundColor: "rgba(0,0,0,0.35)", justifyContent: "flex-end" },
  sheet: {
    backgroundColor: T.white,
    borderTopLeftRadius: 18,
    borderTopRightRadius: 18,
    maxHeight: "70%",
    paddingHorizontal: 16,
    paddingTop: 14,
    paddingBottom: 24,
  },
  sheetTitle: { fontSize: 16, fontWeight: "800", color: T.ink, marginBottom: 8 },
  search: {
    borderWidth: 1,
    borderColor: T.border,
    borderRadius: 12,
    paddingHorizontal: 12,
    paddingVertical: 10,
    marginBottom: 8,
    color: T.ink,
  },
  optionRow: { paddingVertical: 12, borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: T.border },
  optionText: { fontSize: 14, color: T.ink, fontWeight: "600" },
});
