import React, { useEffect, useRef, useState } from "react";
import { ActivityIndicator, Pressable, RefreshControl, ScrollView, StyleSheet, Text, View } from "react-native";
import { Feather } from "@expo/vector-icons";
import { useAuth } from "@/context/AuthContext";
import { Handoff } from "@/components/Handoff";
import { amountText, payoutSubtotal, searchKey, type Payout } from "@/lib/controlDesign";
import { apiRequest, formatWhen } from "@/lib/request";
import { Avatar, Field, MoneyRecord, Status } from "./ControlRecords";
import { Blank, ControlSheet, Heading, SearchField, Segments, Summary, useControlUI } from "./ControlUI";
import { useScreenText } from "@/hooks/useScreenText";

function PayoutDetail({ item, close }: { item: Payout; close: () => void }) {
  const c = useControlUI();
  const [proof, showProof] = useState(false);
  const money = (v: number | null) => amountText(v, item.currency);
  const card = [s.card, { borderColor: c.border }];
  return (
    <ControlSheet title={c.tr("paymentDetail")} close={close}>
      <View style={[s.hero, { backgroundColor: c.mint }]}>
        <Text style={{ color: c.text, fontSize: 15 }}>{item.orderRef}</Text>
        <Text style={[s.total, { color: c.text }]}>{money(item.net)}</Text>
        <Status value={item.status} />
      </View>
      <View style={[...card, s.row]}>
        <Avatar name={item.sellerName} uri={item.sellerAvatar} />
        <Text style={{ flex: 1, fontSize: 18, fontWeight: "700", color: c.text }}>{item.sellerName}</Text>
      </View>
      <Heading section title={c.tr("calculation")} />
      <View style={card}>
        <Field label={c.tr("product")} value={money(item.amount)} />
        <Field
          label={c.tr("commission")}
          value={item.commission == null ? "—" : "−" + money(item.commission)}
        />
        {item.shipping != null && item.shipping > 0 && (
          <Field label={c.tr("shipping")} value={"+" + money(item.shipping)} />
        )}
        <Field strong label={c.tr("total")} value={money(item.net)} />
      </View>
      <Heading section title={c.tr("timeline")} />
      <View style={card}>
        <Field label={item.orderRef} value={formatWhen(item.createdAt)} />
        <Field label={c.tr("orders")} value={c.tr(item.orderStatus, item.orderStatus.replace(/_/g, " "))} />
        {item.deliveredAt && <Field label={c.tr("deliveries")} value={formatWhen(item.deliveredAt)} />}
        <Field label={c.tr("payments")} value={c.tr(item.settlement, item.settlement.replace(/_/g, " "))} />
        {item.paidAt && <Field strong label={c.tr("paid")} value={formatWhen(item.paidAt)} />}
        {item.scheduled && <Field label={c.tr("expected")} value={formatWhen(item.scheduled)} />}
      </View>
      {item.handoff && (
        <>
          <Pressable
            accessibilityRole="button"
            accessibilityState={{ expanded: proof }}
            style={[...card, s.row, { borderColor: c.green, justifyContent: "center" }]}
            onPress={() => showProof(!proof)}
          >
            <Feather name="image" size={20} color={c.green} />
            <Text style={{ fontSize: 16, fontWeight: "700", color: c.green }}>{c.tr("proof")}</Text>
          </Pressable>
          {proof && <Handoff admin readOnly id={item.id} />}
        </>
      )}
    </ControlSheet>
  );
}

export function SellerPayouts({ country }: { country: string | null }) {
  const tr = useScreenText();
  const c = useControlUI();
  const { token } = useAuth();
  const [rows, setRows] = useState<Payout[]>([]);
  const [cursors, setCursors] = useState([0]);
  const [next, setNext] = useState<number | null>(null);
  const [filter, setFilter] = useState("all");
  const [query, setQuery] = useState("");
  const [id, select] = useState<number | null>(null);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(true);
  const [refresh, setRefresh] = useState(0);
  const before = cursors[cursors.length - 1];
  const scroll = useRef<ScrollView>(null);
  const reload = () => setRefresh((v) => v + 1);
  useEffect(() => {
    let live = true;
    if (!token) return;
    setLoading(true);
    setError("");
    const path =
      "/admin/control-payouts?before=" + before + (country ? "&country=" + encodeURIComponent(country) : "");
    apiRequest<{ items: Payout[]; next: number | null }>(path, { token })
      .then((data) => {
        if (!live) return;
        if (!Array.isArray(data.items)) throw Error("Invalid payout response");
        setRows(data.items);
        setNext(data.next);
      })
      .catch((e) => {
        if (live) {
          setError(e.message || tr("Unavailable"));
          setRows([]);
          setNext(null);
        }
      })
      .finally(() => {
        if (live) setLoading(false);
      });
    return () => {
      live = false;
    };
  }, [token, before, country, refresh]);
  const selected = rows.find((r) => r.id === id);
  const visible = rows.filter(
    (r) =>
      (filter === "all" || filter === r.status) &&
      searchKey([r.sellerName, r.orderRef, r.id].join(" ")).includes(searchKey(query)),
  );
  function page(stack: number[]) {
    scroll.current?.scrollTo({ y: 0, animated: false });
    setRows([]);
    setNext(null);
    setLoading(true);
    select(null);
    setCursors(stack);
  }
  return (
    <ScrollView
      ref={scroll}
      contentContainerStyle={s.page}
      keyboardShouldPersistTaps="handled"
      refreshControl={<RefreshControl refreshing={loading && !!rows.length} onRefresh={reload} />}
    >
      <Heading title={c.tr("payouts")} />
      {error ? (
        <Pressable accessibilityRole="button" onPress={reload}>
          <Blank icon="refresh-cw" message={error + " · " + c.tr("retry")} />
        </Pressable>
      ) : loading && !rows.length ? (
        <ActivityIndicator color={c.green} />
      ) : (
        <>
          {!!rows.length && (
            <Summary
              label={c.tr("pending") + " · " + c.tr("page") + " " + cursors.length}
              value={payoutSubtotal(rows, "pending")}
              left={[c.tr("paid"), payoutSubtotal(rows, "paid")]}
              right={[c.tr("blocked"), payoutSubtotal(rows, "blocked")]}
            />
          )}
          <Segments value={filter} change={setFilter} choices={["all", "pending", "paid", "blocked"]} />
          <SearchField value={query} onChange={setQuery} placeholder={c.tr("findPage")} />
          <View>
            {!visible.length && <Blank message={c.tr("none")} />}
            {visible.map((p) => (
              <MoneyRecord
                key={p.id}
                name={p.sellerName}
                avatar={p.sellerAvatar}
                title={p.sellerName}
                subtitle={p.orderRef}
                amount={amountText(p.net, p.currency)}
                status={p.status}
                onPress={() => select(p.id)}
              />
            ))}
          </View>
          {selected && <PayoutDetail item={selected} close={() => select(null)} />}
        </>
      )}
      {(cursors.length > 1 || !!next) && (
        <View style={[s.row, { justifyContent: "space-between" }]}>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={c.tr("back")}
            style={s.tap}
            disabled={loading || cursors.length === 1}
            onPress={() => page(cursors.slice(0, -1))}
          >
            <Feather name="arrow-left" color={cursors.length > 1 ? c.green : c.faint} size={22} />
          </Pressable>
          <Text style={{ color: c.muted }}>
            {c.tr("page")} {cursors.length}
          </Text>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={c.tr("page") + " " + (cursors.length + 1)}
            style={s.tap}
            disabled={loading || !next}
            onPress={() => next && page([...cursors, next])}
          >
            <Feather name="arrow-right" color={next ? c.green : c.faint} size={22} />
          </Pressable>
        </View>
      )}
    </ScrollView>
  );
}
const s = StyleSheet.create({
  page: { padding: 16, paddingBottom: 32, width: "100%", maxWidth: 820, alignSelf: "center", gap: 12 },
  hero: { borderRadius: 16, padding: 17, alignItems: "center", gap: 5 },
  total: { fontSize: 36, fontWeight: "800", letterSpacing: -1 },
  card: { paddingVertical: 8, paddingHorizontal: 14, borderWidth: 1, borderRadius: 14 },
  row: { flexDirection: "row", gap: 12, alignItems: "center", minHeight: 52 },
  tap: { minHeight: 44, width: 44, alignItems: "center", justifyContent: "center" },
});
