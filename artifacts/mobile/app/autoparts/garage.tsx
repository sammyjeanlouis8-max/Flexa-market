import { useLocalSearchParams, useRouter } from "expo-router";
import React, { useEffect, useMemo, useState } from "react";
import {
  ActivityIndicator,
  Alert,
  Pressable,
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
  updateAutopartsGarageVehicle,
  type AutopartsGarageVehicle,
} from "@/lib/autopartsApi";
import { autopartsTheme as T } from "@/lib/autopartsTheme";
import {
  AUTOPARTS_VEHICLE_MAKES,
  autopartsYears,
  modelsForMake,
} from "@/lib/autopartsVehicleCatalog";

type FormState = {
  make: string;
  model: string;
  year: string;
  engine: string;
  trim: string;
};

const EMPTY: FormState = { make: "", model: "", year: "", engine: "", trim: "" };

export default function AutopartsGarageScreen() {
  const { t } = useLanguage();
  const { token } = useAuth();
  const router = useRouter();
  const params = useLocalSearchParams<{
    make?: string;
    model?: string;
    year?: string;
    engine?: string;
    trim?: string;
    save?: string;
  }>();
  const [rows, setRows] = useState<AutopartsGarageVehicle[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [form, setForm] = useState<FormState>(EMPTY);
  const [editingId, setEditingId] = useState<number | null>(null);
  const [busy, setBusy] = useState(false);

  const models = useMemo(() => modelsForMake(form.make), [form.make]);
  const years = useMemo(() => autopartsYears(), []);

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

  useEffect(() => {
    const next: FormState = {
      make: String(params.make || ""),
      model: String(params.model || ""),
      year: String(params.year || ""),
      engine: String(params.engine || ""),
      trim: String(params.trim || ""),
    };
    if (next.make || next.model || next.year || next.engine || next.trim) {
      setForm(next);
    }
  }, [params.make, params.model, params.year, params.engine, params.trim]);

  async function save() {
    if (!form.make.trim() || !form.model.trim()) {
      setError(t("autoparts_vehicleRequired") || "Make and model are required.");
      return;
    }
    setBusy(true);
    setError(null);
    const payload = {
      make: form.make.trim(),
      model: form.model.trim(),
      year: form.year ? Number(form.year) : null,
      engine: form.engine.trim() || null,
      trim: form.trim.trim() || null,
    };
    try {
      if (editingId != null) {
        await updateAutopartsGarageVehicle(editingId, payload, { token });
      } else {
        await addAutopartsGarageVehicle(payload, { token });
      }
      setForm(EMPTY);
      setEditingId(null);
      await load();
    } catch (e: any) {
      setError(e?.message || "Error");
    } finally {
      setBusy(false);
    }
  }

  function startEdit(v: AutopartsGarageVehicle) {
    setEditingId(v.id);
    setForm({
      make: v.make || "",
      model: v.model || "",
      year: v.year != null ? String(v.year) : "",
      engine: v.engine || "",
      trim: v.trim || "",
    });
  }

  function confirmDelete(v: AutopartsGarageVehicle) {
    Alert.alert(
      t("autoparts_deleteVehicle") || "Delete vehicle",
      `${v.year || ""} ${v.make} ${v.model}`.trim(),
      [
        { text: t("cancel") || "Cancel", style: "cancel" },
        {
          text: t("delete") || "Delete",
          style: "destructive",
          onPress: () => {
            void (async () => {
              try {
                await deleteAutopartsGarageVehicle(v.id, { token });
                if (editingId === v.id) {
                  setEditingId(null);
                  setForm(EMPTY);
                }
                await load();
              } catch (e: any) {
                setError(e?.message || "Error");
              }
            })();
          },
        },
      ],
    );
  }

  return (
    <AutopartsShell title={t("autoparts_myGarage") || "My Garage"}>
      <Text style={styles.hint}>
        {t("autoparts_vinUnavailable") ||
          "VIN decoding is unavailable until a verified data source is connected. Compatibility is never AI-confirmed."}
      </Text>

      <View style={styles.form}>
        <Text style={styles.label}>{t("autoparts_make") || "Make"}</Text>
        <View style={styles.chipRow}>
          {AUTOPARTS_VEHICLE_MAKES.map((m) => (
            <Pressable
              key={m.make}
              style={[styles.chip, form.make === m.make && styles.chipActive]}
              onPress={() => setForm((f) => ({ ...f, make: m.make, model: "" }))}
            >
              <Text style={[styles.chipText, form.make === m.make && styles.chipTextActive]}>{m.make}</Text>
            </Pressable>
          ))}
        </View>
        <TextInput
          style={styles.input}
          value={form.make}
          onChangeText={(v) => setForm((f) => ({ ...f, make: v, model: "" }))}
          placeholder={t("autoparts_make") || "Make"}
          placeholderTextColor={T.muted}
        />

        <Text style={styles.label}>{t("autoparts_model") || "Model"}</Text>
        {models.length > 0 ? (
          <View style={styles.chipRow}>
            {models.map((m) => (
              <Pressable
                key={m}
                style={[styles.chip, form.model === m && styles.chipActive]}
                onPress={() => setForm((f) => ({ ...f, model: m }))}
              >
                <Text style={[styles.chipText, form.model === m && styles.chipTextActive]}>{m}</Text>
              </Pressable>
            ))}
          </View>
        ) : null}
        <TextInput
          style={styles.input}
          value={form.model}
          onChangeText={(v) => setForm((f) => ({ ...f, model: v }))}
          placeholder={t("autoparts_model") || "Model"}
          placeholderTextColor={T.muted}
        />

        <Text style={styles.label}>{t("autoparts_year") || "Year"}</Text>
        <View style={styles.chipRow}>
          {years.slice(0, 16).map((y) => (
            <Pressable
              key={y}
              style={[styles.chip, form.year === y && styles.chipActive]}
              onPress={() => setForm((f) => ({ ...f, year: y }))}
            >
              <Text style={[styles.chipText, form.year === y && styles.chipTextActive]}>{y}</Text>
            </Pressable>
          ))}
        </View>
        <TextInput
          style={styles.input}
          value={form.year}
          onChangeText={(v) => setForm((f) => ({ ...f, year: v.replace(/[^\d]/g, "").slice(0, 4) }))}
          placeholder={t("autoparts_year") || "Year"}
          placeholderTextColor={T.muted}
          keyboardType="number-pad"
        />

        <TextInput
          style={styles.input}
          value={form.engine}
          onChangeText={(v) => setForm((f) => ({ ...f, engine: v }))}
          placeholder={t("autoparts_engine") || "Engine"}
          placeholderTextColor={T.muted}
        />
        <TextInput
          style={styles.input}
          value={form.trim}
          onChangeText={(v) => setForm((f) => ({ ...f, trim: v }))}
          placeholder={t("autoparts_trim") || "Trim"}
          placeholderTextColor={T.muted}
        />

        <Pressable style={styles.btn} disabled={busy} onPress={() => void save()} testID="autoparts-garage-save">
          <Text style={styles.btnText}>
            {busy
              ? "…"
              : editingId != null
                ? t("autoparts_editVehicle") || "Save changes"
                : t("autoparts_saveVehicle") || "Save Vehicle"}
          </Text>
        </Pressable>
        {editingId != null ? (
          <Pressable
            style={styles.cancelBtn}
            onPress={() => {
              setEditingId(null);
              setForm(EMPTY);
            }}
          >
            <Text style={styles.cancelText}>{t("cancel") || "Cancel"}</Text>
          </Pressable>
        ) : null}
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
              {[v.year, v.make, v.model].filter(Boolean).join(" ")}
            </Text>
            {(v.engine || v.trim) ? (
              <Text style={styles.meta}>
                {[v.engine, v.trim].filter(Boolean).join(" · ")}
              </Text>
            ) : null}
            <View style={styles.actions}>
              <Pressable
                style={styles.actionBtn}
                onPress={() =>
                  router.push(
                    `/autoparts/categories?make=${encodeURIComponent(v.make)}&model=${encodeURIComponent(v.model)}${v.year != null ? `&year=${v.year}` : ""}&find=1` as any,
                  )
                }
              >
                <Text style={styles.actionText}>{t("autoparts_findParts") || "Find Parts"}</Text>
              </Pressable>
              <Pressable style={styles.actionBtn} onPress={() => startEdit(v)}>
                <Text style={styles.actionText}>{t("autoparts_editVehicle") || "Edit"}</Text>
              </Pressable>
              <Pressable style={[styles.actionBtn, styles.dangerBtn]} onPress={() => confirmDelete(v)}>
                <Text style={[styles.actionText, styles.dangerText]}>
                  {t("autoparts_deleteVehicle") || "Delete"}
                </Text>
              </Pressable>
            </View>
          </View>
        ))
      )}
      {error && rows.length > 0 ? <Text style={styles.err}>{error}</Text> : null}
    </AutopartsShell>
  );
}

const styles = StyleSheet.create({
  hint: { fontSize: 11, color: T.muted, marginBottom: 12, lineHeight: 15 },
  form: { marginBottom: 16 },
  label: { fontSize: 12, fontWeight: "800", color: T.ink, marginBottom: 6 },
  chipRow: { flexDirection: "row", flexWrap: "wrap", gap: 6, marginBottom: 8 },
  chip: {
    borderRadius: 999,
    borderWidth: 1,
    borderColor: T.border,
    backgroundColor: T.white,
    paddingHorizontal: 10,
    paddingVertical: 6,
  },
  chipActive: { backgroundColor: T.green, borderColor: T.green },
  chipText: { fontSize: 11, fontWeight: "700", color: T.ink },
  chipTextActive: { color: T.white },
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
    marginTop: 4,
  },
  btnText: { color: T.white, fontWeight: "800" },
  cancelBtn: { alignItems: "center", paddingVertical: 10 },
  cancelText: { color: T.muted, fontWeight: "700" },
  card: {
    backgroundColor: T.white,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: T.border,
    padding: 12,
    marginBottom: 8,
  },
  title: { fontWeight: "800", color: T.ink },
  meta: { marginTop: 4, fontSize: 12, color: T.muted },
  actions: { flexDirection: "row", flexWrap: "wrap", gap: 8, marginTop: 10 },
  actionBtn: {
    borderRadius: 999,
    backgroundColor: T.blushSoft,
    paddingHorizontal: 10,
    paddingVertical: 6,
  },
  actionText: { fontSize: 11, fontWeight: "800", color: T.green },
  dangerBtn: { backgroundColor: "#FEE2E2" },
  dangerText: { color: "#B91C1C" },
  empty: { color: T.muted, textAlign: "center", marginTop: 16 },
  err: { color: "#B91C1C", marginTop: 8 },
});
