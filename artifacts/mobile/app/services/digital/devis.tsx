import { Feather } from "@expo/vector-icons";
import { Image } from "expo-image";
import { useLocalSearchParams, useRouter } from "expo-router";
import React, { useEffect, useMemo, useRef, useState } from "react";
import {
  ActivityIndicator,
  Keyboard,
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  Switch,
  Text,
  TextInput,
  View,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useAuth } from "@/context/AuthContext";
import { getApiBase } from "@/lib/api";
import { ChatKeyboardFrame } from "@/components/chat/ChatKeyboardFrame";
import { ensureFocusedInputVisible } from "@/components/KeyboardAwareScrollViewCompat";
import { withNativeStoreHeaders } from "@/lib/nativeStoreUa";
import { useScreenText } from "@/hooks/useScreenText";

type ServiceOption = {
  id: number;
  title: string;
  coverImage: string | null;
  deliveryDays: number | null;
  revisions: number | null;
  priceCents: number | null;
  currency: string;
};

const DAYS = [1, 2, 3, 5, 7, 10, 14, 21, 30];
const REVISIONS = [0, 1, 2, 3, 5, 10];
const GREEN = "#0B3D32";

function feeCents(amountCents: number, percent: number) {
  return Math.floor((amountCents * percent + 50) / 100);
}

function money(amountCents: number, currency: string) {
  const value = (Math.max(0, amountCents) / 100).toFixed(2);
  return currency === "USD" ? `US$ ${value}` : `${value} DOP`;
}

export default function DigitalDevisScreen() {
  const tr = useScreenText();
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { token } = useAuth();
  const params = useLocalSearchParams<{ conversationId?: string }>();
  const conversationId = Number(params.conversationId);
  const scrollRef = useRef<ScrollView>(null);
  const contentRef = useRef<View>(null);
  const titleRef = useRef<TextInput>(null);
  const deliverablesRef = useRef<TextInput>(null);
  const amountRef = useRef<TextInput>(null);
  const focusedRef = useRef<TextInput | null>(null);
  function focusField(ref: React.RefObject<TextInput | null>) {
    focusedRef.current = ref.current;
    ensureFocusedInputVisible(scrollRef, contentRef, ref);
  }
  useEffect(() => {
    const sub = Keyboard.addListener("keyboardDidShow", () => {
      if (focusedRef.current?.isFocused()) ensureFocusedInputVisible(scrollRef, contentRef, focusedRef);
    });
    return () => sub.remove();
  }, []);
  const [clientName, setClientName] = useState("");
  const [services, setServices] = useState<ServiceOption[]>([]);
  const [serviceId, setServiceId] = useState<number | null>(null);
  const [title, setTitle] = useState("");
  const [deliverables, setDeliverables] = useState("");
  const [deliveryDays, setDeliveryDays] = useState(3);
  const [revisions, setRevisions] = useState(1);
  const [currency, setCurrency] = useState<"USD" | "DOP">("USD");
  const [amount, setAmount] = useState("");
  const [stripeOn, setStripeOn] = useState(true);
  const [feePercent, setFeePercent] = useState(15);
  const [preview, setPreview] = useState(false);
  const [picker, setPicker] = useState(false);
  const [dayPicker, setDayPicker] = useState(false);
  const [revPicker, setRevPicker] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  useEffect(() => {
    if (!token || !Number.isInteger(conversationId) || conversationId <= 0) return;
    void (async () => {
      try {
        const res = await fetch(`${getApiBase()}/chat/${conversationId}/devis`, {
          headers: withNativeStoreHeaders({ authorization: `Bearer ${token}` }),
        });
        const data = await res.json();
        if (!res.ok) throw new Error(data?.error || "Could not load devis");
        const list = (data.services || []) as ServiceOption[];
        setServices(list);
        setClientName(String(data.clientName || ""));
        setFeePercent(Number(data.feePercent) || 15);
        const draft = data.draft;
        const first = list.find((row) => row.id === draft?.serviceId) || list[0] || null;
        setServiceId(first?.id ?? null);
        setTitle(draft?.title || "");
        setDeliverables(draft?.deliverables || "");
        setDeliveryDays(draft?.deliveryDays || first?.deliveryDays || 3);
        setRevisions(draft?.revisions ?? first?.revisions ?? 1);
        setCurrency((draft?.currency || first?.currency) === "DOP" ? "DOP" : "USD");
        const cents = draft?.amountCents ?? first?.priceCents ?? 0;
        setAmount(cents > 0 ? (cents / 100).toFixed(2) : "");
        setStripeOn(draft?.sendCheckoutLink !== false);
      } catch (err: any) {
        setError(err?.message || tr("Could not load devis"));
      }
    })();
  }, [token, conversationId]);

  const service = services.find((row) => row.id === serviceId) || null;
  const amountCents = Math.round(Number(amount) * 100);
  const fee = Number.isFinite(amountCents) && amountCents > 0 ? feeCents(amountCents, feePercent) : 0;
  const canSend = useMemo(
    () => !!serviceId && title.trim().length > 0 && Number.isInteger(amountCents) && amountCents > 0,
    [serviceId, title, amountCents],
  );

  async function submit(draft: boolean) {
    if (!token || !canSend || !serviceId) {
      setError(tr("Titre, service et montant requis"));
      return;
    }
    Keyboard.dismiss();
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      const res = await fetch(`${getApiBase()}/chat/${conversationId}/payment-requests`, {
        method: "POST",
        headers: withNativeStoreHeaders({
          "content-type": "application/json",
          authorization: `Bearer ${token}`,
          "Idempotency-Key": `devis-${conversationId}-${serviceId}-${Date.now()}`,
        }),
        body: JSON.stringify({
          serviceId,
          amountCents,
          currency,
          title: title.trim(),
          description: title.trim(),
          deliverables: deliverables.trim(),
          deliveryDays,
          revisions,
          sendCheckoutLink: stripeOn,
          draft,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data?.error || "Could not send devis");
      if (draft) setNotice(tr("Brouillon enregistré"));
      else router.replace(`/chat/${conversationId}` as any);
    } catch (err: any) {
      setError(err?.message || tr("Could not send devis"));
    } finally {
      setBusy(false);
    }
  }

  return (
    <ChatKeyboardFrame top={insets.top} bottom={insets.bottom} reserveBottomOnIOS backgroundColor="#F3F5F4">
      <View style={styles.header}>
        <Pressable accessibilityRole="button" accessibilityLabel={tr("Back")} onPress={() => router.back()} hitSlop={8} style={styles.back}>
          <Feather name="arrow-left" size={24} color="#fff" />
        </Pressable>
        <View style={{ flex: 1, alignItems: "center" }}>
          <Text style={styles.headerTitle}>{tr("Nouveau devis")}</Text>
          <Text style={styles.headerSub}>{tr("Client :")} {clientName || "…"}</Text>
        </View>
        <Pressable onPress={() => setPreview(true)}>
          <Text style={styles.preview}>{tr("Aperçu")}</Text>
        </Pressable>
      </View>
      <ScrollView ref={scrollRef} style={{ flex: 1 }} keyboardShouldPersistTaps="handled" keyboardDismissMode="on-drag">
        <View ref={contentRef} collapsable={false} style={styles.body}>
        {error ? <Text style={styles.error}>{error}</Text> : null}
        {notice ? <Text style={styles.notice}>{notice}</Text> : null}
        <Pressable style={styles.serviceCard} onPress={() => setPicker(true)}>
          {service?.coverImage ? (
            <Image source={{ uri: service.coverImage }} style={styles.cover} contentFit="cover" />
          ) : (
            <View style={styles.cover} />
          )}
          <View style={{ flex: 1 }}>
            <Text style={styles.kicker}>{tr("SERVICE ASSOCIÉ")}</Text>
            <Text style={styles.serviceTitle}>{service?.title || tr("Choisir un service")}</Text>
          </View>
        </Pressable>

        <View style={styles.card}>
          <Text style={styles.label}>{tr("Titre du devis")}</Text>
          <TextInput ref={titleRef} onFocus={() => focusField(titleRef)} value={title} onChangeText={setTitle} style={styles.input} maxLength={120} />
          <Text style={styles.label}>{tr("Description des livrables")}</Text>
          <TextInput ref={deliverablesRef} onFocus={() => focusField(deliverablesRef)} value={deliverables} onChangeText={setDeliverables} style={[styles.input, styles.area]} multiline maxLength={800} />
          <View style={styles.row}>
            <View style={{ flex: 1 }}>
              <Text style={styles.label}>{tr("Délai de livraison")}</Text>
              <Pressable style={styles.select} onPress={() => setDayPicker(true)}>
                <Text style={styles.selectText}>{deliveryDays} jour{deliveryDays > 1 ? "s" : ""}</Text>
                <Feather name="chevron-down" size={16} color="#12201A" />
              </Pressable>
            </View>
            <View style={{ flex: 1 }}>
              <Text style={styles.label}>{tr("Révisions incluses")}</Text>
              <Pressable style={styles.select} onPress={() => setRevPicker(true)}>
                <Text style={styles.selectText}>{revisions}</Text>
                <Feather name="chevron-down" size={16} color="#12201A" />
              </Pressable>
            </View>
          </View>
        </View>

        <View style={styles.card}>
          <View style={styles.currencyRow}>
            <Pressable style={[styles.currency, currency === "USD" && styles.currencyOn]} onPress={() => setCurrency("USD")}>
              <Text style={[styles.currencyText, currency === "USD" && styles.currencyTextOn]}>USD $</Text>
            </Pressable>
            <Pressable style={[styles.currency, currency === "DOP" && styles.currencyOn]} onPress={() => setCurrency("DOP")}>
              <Text style={[styles.currencyText, currency === "DOP" && styles.currencyTextOn]}>DOP</Text>
            </Pressable>
          </View>
          <Text style={styles.label}>{tr("Montant")}</Text>
          <TextInput
            ref={amountRef}
            onFocus={() => focusField(amountRef)}
            value={amount}
            onChangeText={(value) => setAmount(value.replace(",", ".").replace(/[^0-9.]/g, ""))}
            keyboardType="decimal-pad"
            placeholder={currency === "USD" ? "US$ 0.00" : "0.00 DOP"}
            style={[styles.input, styles.amount]}
          />
          <View style={styles.feeBox}>
            <Text style={styles.feeText}>{tr("Frais de service (")}{feePercent}%) · -{currency === "USD" ? "$" : ""}{(fee / 100).toFixed(2)}{currency === "DOP" ? " DOP" : ""}</Text>
            <Text style={styles.netText}>{tr("Net à recevoir ·")} {money(amountCents - fee, currency)}</Text>
          </View>
        </View>

        <View style={styles.stripeCard}>
          <Feather name="shield" size={22} color={GREEN} />
          <View style={{ flex: 1 }}>
            <Text style={styles.stripeTitle}>{tr("Lien de paiement")}</Text>
            <Text style={styles.stripeSub}>{tr("Envoyer le lien de paiement dans le chat")}</Text>
          </View>
          <Switch value={stripeOn} onValueChange={setStripeOn} trackColor={{ true: GREEN, false: "#D1D5DB" }} />
        </View>

        </View>
      </ScrollView>
        <View style={styles.actions}>
          <Pressable style={styles.draft} disabled={busy} onPress={() => void submit(true)}>
            <Text style={styles.draftText}>{tr("Brouillon")}</Text>
          </Pressable>
          <Pressable style={styles.send} disabled={busy || !canSend} testID="digital-devis-send" onPress={() => void submit(false)}>
            {busy ? <ActivityIndicator color="#fff" /> : <Text style={styles.sendText}>{tr("Envoyer le devis")}</Text>}
            <Feather name="send" size={16} color="#fff" />
          </Pressable>
        </View>

      <Modal visible={picker} transparent animationType="fade" onRequestClose={() => setPicker(false)}>
        <Pressable style={styles.modal} onPress={() => setPicker(false)}>
          <View style={styles.sheet}>
            {services.map((row) => (
              <Pressable key={row.id} style={styles.option} onPress={() => {
                setServiceId(row.id);
                setPicker(false);
                if (row.priceCents) setAmount((row.priceCents / 100).toFixed(2));
                if (row.currency === "DOP" || row.currency === "USD") setCurrency(row.currency);
                if (row.deliveryDays) setDeliveryDays(row.deliveryDays);
                if (row.revisions != null) setRevisions(row.revisions);
              }}>
                <Text style={styles.optionText}>{row.title}</Text>
              </Pressable>
            ))}
          </View>
        </Pressable>
      </Modal>
      <Modal visible={dayPicker} transparent animationType="fade" onRequestClose={() => setDayPicker(false)}>
        <Pressable style={styles.modal} onPress={() => setDayPicker(false)}>
          <View style={styles.sheet}>
            {DAYS.map((day) => (
              <Pressable key={day} style={styles.option} onPress={() => { setDeliveryDays(day); setDayPicker(false); }}>
                <Text style={styles.optionText}>{day} jour{day > 1 ? "s" : ""}</Text>
              </Pressable>
            ))}
          </View>
        </Pressable>
      </Modal>
      <Modal visible={revPicker} transparent animationType="fade" onRequestClose={() => setRevPicker(false)}>
        <Pressable style={styles.modal} onPress={() => setRevPicker(false)}>
          <View style={styles.sheet}>
            {REVISIONS.map((count) => (
              <Pressable key={count} style={styles.option} onPress={() => { setRevisions(count); setRevPicker(false); }}>
                <Text style={styles.optionText}>{count}</Text>
              </Pressable>
            ))}
          </View>
        </Pressable>
      </Modal>
      <Modal visible={preview} transparent animationType="slide" onRequestClose={() => setPreview(false)}>
        <View style={styles.modal}>
          <View style={styles.sheet}>
            <Text style={styles.headerTitleDark}>{tr("Aperçu du devis")}</Text>
            <Text>{tr("Client :")} {clientName}</Text>
            <Text>{service?.title}</Text>
            <Text style={styles.serviceTitle}>{title || tr("Titre du devis")}</Text>
            <Text>{deliverables || tr("Description des livrables")}</Text>
            <Text>{deliveryDays} jour{deliveryDays > 1 ? "s" : ""} · {revisions} {tr("révision")}{revisions > 1 ? "s" : ""}</Text>
            <Text style={styles.netText}>{money(amountCents > 0 ? amountCents : 0, currency)}</Text>
            <Text>{stripeOn ? tr("Le lien de paiement sécurisé sera envoyé dans le chat.") : tr("Le devis sera envoyé sans lien de paiement.")}</Text>
            <Pressable style={styles.send} onPress={() => setPreview(false)}>
              <Text style={styles.sendText}>{tr("Fermer")}</Text>
            </Pressable>
          </View>
        </View>
      </Modal>
    </ChatKeyboardFrame>
  );
}

const styles = StyleSheet.create({
  page: { flex: 1, backgroundColor: "#F3F5F4" },
  header: { backgroundColor: GREEN, paddingHorizontal: 14, paddingBottom: 14, paddingTop: 8, flexDirection: "row", alignItems: "center", gap: 8 },
  back: { width: 32 },
  headerTitle: { color: "#fff", fontSize: 22, fontWeight: "800" },
  headerSub: { color: "#fff", fontSize: 13, marginTop: 2 },
  preview: { color: "#fff", fontWeight: "700" },
  body: { padding: 14, gap: 12, paddingBottom: 16 },
  error: { color: "#b91c1c" },
  notice: { color: GREEN, fontWeight: "700" },
  serviceCard: { backgroundColor: "#fff", borderRadius: 16, padding: 12, flexDirection: "row", gap: 12, borderWidth: 1, borderColor: "#E4E8E6" },
  cover: { width: 72, height: 72, borderRadius: 12, backgroundColor: "#E7F2EC" },
  kicker: { fontSize: 11, fontWeight: "800", color: "#6B7280", letterSpacing: 0.5 },
  serviceTitle: { fontSize: 18, fontWeight: "800", color: "#12201A", marginTop: 4 },
  card: { backgroundColor: "#fff", borderRadius: 16, padding: 14, gap: 8, borderWidth: 1, borderColor: "#E4E8E6" },
  label: { fontWeight: "700", color: "#12201A" },
  input: { borderWidth: 1, borderColor: "#E1E6E3", borderRadius: 12, paddingHorizontal: 12, paddingVertical: 12, fontSize: 16, color: "#12201A" },
  area: { minHeight: 84, textAlignVertical: "top" },
  row: { flexDirection: "row", gap: 10 },
  select: { borderWidth: 1, borderColor: "#E1E6E3", borderRadius: 12, paddingHorizontal: 12, paddingVertical: 12, flexDirection: "row", justifyContent: "space-between", alignItems: "center" },
  selectText: { fontSize: 16, color: "#12201A" },
  currencyRow: { flexDirection: "row", backgroundColor: "#EEF1F0", borderRadius: 12, padding: 4 },
  currency: { flex: 1, alignItems: "center", paddingVertical: 10, borderRadius: 10 },
  currencyOn: { backgroundColor: GREEN },
  currencyText: { fontWeight: "800", color: "#12201A" },
  currencyTextOn: { color: "#fff" },
  amount: { fontSize: 22, fontWeight: "800" },
  feeBox: { backgroundColor: "#E7F4EC", borderRadius: 12, padding: 12, gap: 4 },
  feeText: { color: GREEN },
  netText: { color: GREEN, fontWeight: "800" },
  stripeCard: { backgroundColor: "#fff", borderRadius: 16, padding: 14, flexDirection: "row", alignItems: "center", gap: 10, borderWidth: 1, borderColor: "#E4E8E6" },
  stripeTitle: { fontWeight: "800", color: "#12201A" },
  stripeSub: { color: "#5C6762", fontSize: 13 },
  actions: { flexDirection: "row", gap: 10, paddingHorizontal: 14, paddingTop: 10, paddingBottom: 12, backgroundColor: "#F3F5F4" },
  draft: { flex: 0.8, borderWidth: 1.5, borderColor: GREEN, borderRadius: 12, alignItems: "center", justifyContent: "center", paddingVertical: 14, backgroundColor: "#fff" },
  draftText: { color: GREEN, fontWeight: "800" },
  send: { flex: 1.4, backgroundColor: GREEN, borderRadius: 12, alignItems: "center", justifyContent: "center", paddingVertical: 14, flexDirection: "row", gap: 8 },
  sendText: { color: "#fff", fontWeight: "800" },
  modal: { flex: 1, backgroundColor: "rgba(0,0,0,0.4)", justifyContent: "flex-end" },
  sheet: { backgroundColor: "#fff", borderTopLeftRadius: 18, borderTopRightRadius: 18, padding: 16, gap: 8, maxHeight: "70%" },
  option: { paddingVertical: 12 },
  optionText: { fontSize: 16, color: "#12201A" },
  headerTitleDark: { fontSize: 18, fontWeight: "800", color: "#12201A" },
});
