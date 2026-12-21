import { useEffect, useState } from "react";
import {
  ActivityIndicator,
  Pressable,
  ScrollView,
  StyleSheet,
  Switch,
  Text,
  TextInput,
  View,
} from "react-native";
import { Feather } from "@expo/vector-icons";
import { useAuth } from "@/context/AuthContext";
import { apiRequest } from "@/lib/request";
import {
  metrics,
  money,
  total,
  rate,
  parseRate,
  caption,
  note,
  type Rule,
  type Report,
} from "../../../../lib/finance/commissions";
const url = "/admin/commissions";
function Action({
  label,
  run,
  disabled = false,
}: {
  label: string;
  run: () => void;
  disabled?: boolean;
}) {
  return (
    <Pressable
      accessibilityRole="button"
      disabled={disabled}
      accessibilityState={{ disabled }}
      onPress={run}
      style={[s.button, disabled && { opacity: 0.5 }]}
    >
      <Text style={{ color: "white", fontWeight: "700" }}>{label}</Text>
    </Pressable>
  );
}
function Editor({
  rule,
  close,
  refresh,
}: {
  rule: Rule;
  close: () => void;
  refresh: () => void;
}) {
  const { token } = useAuth();
  const [value, set] = useState(rate(rule.bps));
  const [enabled, toggle] = useState(rule.enabled);
  const [busy, pending] = useState(false);
  const [error, fail] = useState("");
  const bps = parseRate(value);
  async function save() {
    if (busy || bps === null) return;
    pending(true);
    try {
      await apiRequest(url, {
        token,
        method: "PUT",
        body: { scope: rule.scope, version: rule.version, bps, enabled },
      });
      refresh();
    } catch {
      fail("Pa t ka sove. Rechaje pou verifye dènye vèsyon an.");
      pending(false);
    }
  }
  return (
    <View style={s.card}>
      <Text style={s.heading}>Modifye komisyon</Text>
      <Text style={s.title}>{rule.label}</Text>
      <Text>Pousantaj komisyon (%)</Text>
      <TextInput
        accessibilityLabel="Pousantaj komisyon"
        style={s.input}
        value={value}
        onChangeText={set}
        keyboardType="decimal-pad"
      />
      {bps === null && (
        <Text accessibilityRole="alert">Ant 0 ak 100, jiska 2 desimal.</Text>
      )}
      <View style={s.row}>
        <Text>Aktif</Text>
        <Switch
          accessibilityLabel="Aktive ranplasman an"
          trackColor={{ true: "#087641" }}
          value={enabled}
          onValueChange={toggle}
        />
      </View>
      <Text>{note}</Text>
      {!!error && <Text accessibilityRole="alert">{error}</Text>}
      <Action
        label={busy ? "Ap sove…" : "Sove chanjman an"}
        disabled={
          busy || bps === null || (enabled === rule.enabled && bps === rule.bps)
        }
        run={save}
      />
      <Action label="Anile" disabled={busy} run={close} />
    </View>
  );
}
export function CommissionPanel() {
  const { token } = useAuth();
  const [page, go] = useState(1);
  const [revision, reload] = useState(0);
  const [data, set] = useState<Report>();
  const [error, fail] = useState(false);
  const [rule, edit] = useState<Rule>();
  const refresh = () => {
    edit(undefined);
    reload((v) => v + 1);
  };
  useEffect(() => {
    const controller = new AbortController();
    set(undefined);
    fail(false);
    apiRequest<Report>(url + "?page=" + page + "&refresh=" + revision, {
      token,
      signal: controller.signal,
    })
      .then((r) => {
        if (!controller.signal.aborted) set(r);
      })
      .catch(() => {
        if (!controller.signal.aborted) fail(true);
      });
    return () => controller.abort();
  }, [token, page, revision]);
  return (
    <ScrollView
      keyboardShouldPersistTaps="handled"
      contentContainerStyle={s.page}
    >
      {rule ? (
        <Editor rule={rule} close={() => edit(undefined)} refresh={refresh} />
      ) : error ? (
        <>
          <Text accessibilityRole="alert">Chajman echwe.</Text>
          <Action label="Eseye ankò" run={refresh} />
        </>
      ) : !data ? (
        <ActivityIndicator accessibilityLabel="Ap chaje" />
      ) : (
        <>
          <Text accessibilityRole="header" style={s.heading}>
            Komisyon ak frè
          </Text>
          <Text>{caption}</Text>
          <View style={[s.row, { flexWrap: "wrap" }]}>
            {metrics.map(([key, label, color], i) => (
              <View
                key={key}
                style={[s.card, { backgroundColor: color, width: "48%" }]}
              >
                <Feather name={icons[i]} size={20} color="#146C43" />
                <Text>{label}</Text>
                <Text style={s.title}>{total(data.transactions, key)}</Text>
              </View>
            ))}
          </View>
          <Text style={s.title}>Komisyon pa modil</Text>
          <View style={s.card}>
            {data.rules.map((r) => (
              <Pressable
                accessibilityRole="button"
                key={r.scope}
                style={s.row}
                onPress={() => edit(r)}
              >
                <Text style={{ flex: 1 }}>{r.label}</Text>
                <Text style={{ color: "#146C43" }}>
                  {r.enabled ? rate(r.bps) + "%" : "Inaktif"}
                </Text>
                <Feather name="chevron-right" size={20} />
              </Pressable>
            ))}
          </View>
          <Text style={s.title}>Tranzaksyon</Text>
          {!data.transactions.length && <Text>Pa gen tranzaksyon.</Text>}
          {data.transactions.map((t) => (
            <View style={s.card} key={t.module + t.id}>
              <Text style={s.title}>
                {t.module} #{t.id} · {t.bps === null ? "—" : rate(t.bps) + "%"}
              </Text>
              <Text>
                {new Date(t.date).toLocaleDateString()} · {t.status}
              </Text>
              {metrics.map(([key, label]) => (
                <View key={key} style={s.line}>
                  <Text>{label}</Text>
                  <Text>{money(t[key])}</Text>
                </View>
              ))}
            </View>
          ))}
          <View style={s.row}>
            <Action
              label="Anvan"
              disabled={page === 1}
              run={() => go(page - 1)}
            />
            <Text>{page}</Text>
            <Action
              label="Apre"
              disabled={!data.more}
              run={() => go(page + 1)}
            />
          </View>
          <Action label="Rechaje" run={refresh} />
        </>
      )}
    </ScrollView>
  );
}
const icons = [
  "shopping-cart",
  "layers",
  "credit-card",
  "rotate-ccw",
  "users",
] as const;
const s = StyleSheet.create({
  page: {
    padding: 16,
    gap: 14,
    backgroundColor: "#f7faf8",
    paddingBottom: 112,
  },
  heading: { fontWeight: "800", fontSize: 23, color: "#102a20" },
  title: { fontWeight: "700", fontSize: 17, color: "#102a20" },
  card: { backgroundColor: "white", borderRadius: 16, padding: 14, gap: 9 },
  line: { flexDirection: "row", justifyContent: "space-between", gap: 8 },
  row: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 8,
    minHeight: 48,
  },
  input: {
    padding: 14,
    fontSize: 18,
    borderWidth: 1,
    borderColor: "#72867c",
    borderRadius: 10,
    color: "#102a20",
  },
  button: {
    paddingHorizontal: 18,
    minHeight: 48,
    justifyContent: "center",
    alignItems: "center",
    borderRadius: 12,
    backgroundColor: "#087641",
  },
});
