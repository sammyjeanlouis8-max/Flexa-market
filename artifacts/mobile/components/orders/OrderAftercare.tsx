import { Alert } from "@/lib/actionAlert";
/**
 * After-purchase actions for one order: seller payment status, card cancellation,
 * returns (buyer and seller), and a way to report a problem.
 * The server decides what is allowed. This screen never assumes a refund or a deposit happened.
 */
import { useRouter } from "expo-router";
import React, { useCallback, useEffect, useRef, useState } from "react";
import { ActivityIndicator, Pressable, StyleSheet, Text, TextInput, View } from "react-native";
import { useScreenText } from "@/hooks/useScreenText";
import {
  cancelCardOrder,
  fetchCardCancellation,
  fetchOrderReturn,
  requestOrderReturn,
  respondToReturn,
  shipReturn,
  type CardCancellation,
  type OrderDetail,
  type OrderReturn,
  type ReturnAddress,
} from "@/lib/ordersApi";
import { formatMoney } from "@/lib/orderUi";
import {
  RETURN_REASONS,
  canRequestReturn,
  cancellationText,
  missingReturnAddress,
  payoutText,
  returnStatusText,
} from "@/lib/orderAftercare";

const GREEN = "#146C43";
type Tr = ReturnType<typeof useScreenText>;

export function OrderAftercare({ order, token, onChanged }: { order: OrderDetail; token: string; onChanged: () => void }) {
  const tr = useScreenText();
  const router = useRouter();
  const [cancellation, setCancellation] = useState<CardCancellation | null>(null);
  const [ret, setRet] = useState<OrderReturn | null>(null);
  const [ready, setReady] = useState(false);
  const [failed, setFailed] = useState(false);
  const [busy, setBusy] = useState(false);
  const id = order.orderId;

  const generation = useRef(0);
  const running = useRef(false);
  const mounted = useRef(false);
  useEffect(() => {
    mounted.current = true;
    return () => { mounted.current = false; generation.current++; };
  }, []);

  const load = useCallback(async () => {
    const current = ++generation.current;
    setReady(false);
    setCancellation(null);
    setRet(null);
    const [c, r] = await Promise.allSettled([fetchCardCancellation(id, token), fetchOrderReturn(id, token)]);
    if (!mounted.current || current !== generation.current) return;
    if (c.status === "fulfilled") setCancellation(c.value);
    if (r.status === "fulfilled") setRet(r.value);
    setReady(r.status === "fulfilled");
    setFailed(c.status === "rejected" || r.status === "rejected");
  }, [id, token]);

  // A pull-to-refresh of the order gives a new object, so these sections refresh with it.
  useEffect(() => {
    void load();
  }, [load, order]);

  const run = async (work: () => Promise<unknown>, done?: string) => {
    if (running.current || !mounted.current) return false;
    running.current = true;
    setBusy(true);
    try {
      await work();
      if (!mounted.current) return false;
      await load();
      if (!mounted.current) return false;
      onChanged();
      if (done) Alert.alert(done);
      return true;
    } catch (e) {
      if (mounted.current) Alert.alert(tr("Error"), e instanceof Error ? e.message : tr("Try again"));
      return false;
    } finally {
      running.current = false;
      if (mounted.current) setBusy(false);
    }
  };

  const showCancel = !!cancellation?.eligible && ((order.isBuyer && cancellation.canRequest) || !!cancellation.request);
  const canReturn = ready && canRequestReturn(order, ret);

  return (
    <>
      {order.isSeller && order.payout ? <PayoutCard order={order} tr={tr} onSettings={() => router.push("/settings/payments")} /> : null}

      {failed ? (
        <View style={styles.card}>
          <Text style={styles.text}>{tr("Could not load this section.")}</Text>
          <Action label={tr("Retry")} tone="outline" onPress={() => void load()} />
        </View>
      ) : null}

      {showCancel && cancellation ? (
        <View style={styles.card} testID="order-card-cancellation">
          <Text style={styles.title} accessibilityRole="header">{tr("Cancellation and card refund")}</Text>
          {cancellation.request ? (
            <>
              <Text style={styles.strong}>{tr(cancellationText(cancellation.request.status))}</Text>
              <Text style={styles.text}>{formatMoney(Number(cancellation.request.amount), cancellation.request.currency)}</Text>
              <Text style={styles.muted}>
                {cancellation.request.status === "refunded"
                  ? tr("Your bank may take several days to show the refund.")
                  : order.isSeller ? tr("Seller payment is held. Do not ship this order.") : ""}
              </Text>
            </>
          ) : (
            <>
              <Text style={styles.text}>{tr("Before shipment, you can cancel and request a refund to the card you paid with.")}</Text>
              <Action
                testID="order-cancel-card"
                label={tr("Cancel and request refund")}
                tone="danger"
                busy={busy}
                onPress={() =>
                  Alert.alert(
                    tr("Cancellation and card refund"),
                    tr("Cancel this order? An administrator will verify the refund to your original card."),
                    [
                      { text: tr("Keep order"), style: "cancel" },
                      { text: tr("Cancel and request refund"), style: "destructive", onPress: () => void run(() => cancelCardOrder(id, token)) },
                    ],
                  )
                }
              />
            </>
          )}
        </View>
      ) : null}

      {canReturn ? (
        <ReturnRequest
          tr={tr}
          busy={busy}
          onSubmit={(reason, description) =>
            run(() => requestOrderReturn(id, { reason, description }, token), tr("Return request sent."))
          }
        />
      ) : null}

      {ret ? (
        <View style={styles.card} testID="order-return">
          <Text style={styles.title} accessibilityRole="header">{tr("Return")}</Text>
          <Text style={styles.strong}>{tr(returnStatusText(ret.status))}</Text>
          <Text style={styles.text}>{tr(RETURN_REASONS.find((r) => r.key === ret.reason)?.text ?? ret.reason)}</Text>
          {ret.description ? <Text style={styles.text}>{ret.description}</Text> : null}
          {ret.seller_note ? <Text style={styles.muted}>{tr("Seller")}: {ret.seller_note}</Text> : null}
          {ret.admin_note ? <Text style={styles.muted}>Flexa: {ret.admin_note}</Text> : null}
          {ret.return_tracking_number ? (
            <Text style={styles.text} selectable>{[ret.return_carrier, ret.return_tracking_number].filter(Boolean).join(" · ")}</Text>
          ) : null}
          {ret.status === "refunded" && ret.refund_amount != null ? (
            <Text style={styles.strong}>{formatMoney(Number(ret.refund_amount), order.currency)}</Text>
          ) : null}
          {order.isBuyer && ["seller_accepted", "buyer_shipped"].includes(ret.status) && ret.return_address_line1 ? (
            <View style={styles.box}>
              <Text style={styles.strong}>{tr("Send the item to")}</Text>
              <Text style={styles.text} selectable>
                {[
                  ret.return_recipient_name,
                  ret.return_address_line1,
                  ret.return_address_line2,
                  [ret.return_city, ret.return_state, ret.return_postal_code].filter(Boolean).join(", "),
                  ret.return_country,
                  ret.return_phone,
                  ret.return_instructions,
                ].filter(Boolean).join("\n")}
              </Text>
            </View>
          ) : null}
          {order.isBuyer && ret.status === "seller_accepted" ? (
            <ShipBack
              tr={tr}
              busy={busy}
              onSubmit={(carrier, trackingNumber) => run(() => shipReturn(ret.id, { carrier, trackingNumber }, token))}
            />
          ) : null}
          {order.isSeller && ret.status === "requested" ? (
            <SellerAnswer
              tr={tr}
              busy={busy}
              country={order.listingCountry ?? ""}
              onAccept={(returnAddress) => run(() => respondToReturn(ret.id, { decision: "accept", returnAddress }, token))}
              onDecline={() =>
                Alert.alert(tr("Decline return"), tr("Decline this return? The buyer can contact support."), [
                  { text: tr("Cancel"), style: "cancel" },
                  { text: tr("Decline return"), style: "destructive", onPress: () => void run(() => respondToReturn(ret.id, { decision: "reject" }, token)) },
                ])
              }
            />
          ) : null}
        </View>
      ) : null}

      {order.isBuyer && !order.hasHandoff ? (
        <Action testID="order-report-problem" label={tr("Report a problem")} tone="outline" onPress={() => router.push("/support")} />
      ) : null}
    </>
  );
}

function PayoutCard({ order, tr, onSettings }: { order: OrderDetail; tr: Tr; onSettings: () => void }) {
  const payout = order.payout!;
  const date = payout.estimatedReleaseAt ? new Date(payout.estimatedReleaseAt) : null;
  return (
    <View style={styles.card} testID="order-seller-payout">
      <Text style={styles.title} accessibilityRole="header">{tr("Seller payment")}</Text>
      {payout.amountUsd != null && payout.status !== "closed" && payout.status !== "hold" ? (
        <Text style={styles.strong}>{tr("You receive")}: {formatMoney(payout.amountUsd, "USD")}</Text>
      ) : null}
      <Text style={styles.text}>{tr(payoutText(payout.status))}</Text>
      {payout.status === "protection" && date && !Number.isNaN(date.getTime()) ? (
        <Text style={styles.muted}>{tr("Estimated release from {0}, if there is no claim.", date.toLocaleDateString())}</Text>
      ) : null}
      {payout.status === "setup_required" || payout.status === "stripe_balance" ? (
        <Action label={tr("Payment settings")} tone="outline" onPress={onSettings} />
      ) : null}
    </View>
  );
}

function ReturnRequest({ tr, busy, onSubmit }: { tr: Tr; busy: boolean; onSubmit: (reason: string, description: string) => Promise<boolean> }) {
  const [open, setOpen] = useState(false);
  const [reason, setReason] = useState("");
  const [description, setDescription] = useState("");
  if (!open) return <Action testID="order-return-open" label={tr("Request a return")} tone="outline" onPress={() => setOpen(true)} />;
  return (
    <View style={styles.card} testID="order-return-form">
      <Text style={styles.title} accessibilityRole="header">{tr("Why are you returning this item?")}</Text>
      <View style={styles.chips}>
        {RETURN_REASONS.map((r) => (
          <Pressable
            key={r.key}
            style={[styles.chip, reason === r.key && styles.chipOn]}
            accessibilityRole="radio"
            accessibilityState={{ checked: reason === r.key }}
            onPress={() => setReason(r.key)}
          >
            <Text style={[styles.chipText, reason === r.key && styles.chipTextOn]}>{tr(r.text)}</Text>
          </Pressable>
        ))}
      </View>
      <Field label={tr("Describe the problem (at least 10 characters)")} value={description} onChange={setDescription} multiline />
      <Action
        testID="order-return-submit"
        label={tr("Submit return request")}
        busy={busy}
        onPress={() => {
          if (!reason || description.trim().length < 10) {
            Alert.alert(tr("Choose a reason and describe the problem."));
            return;
          }
          void onSubmit(reason, description.trim());
        }}
      />
      <Action label={tr("Cancel")} tone="outline" onPress={() => setOpen(false)} />
    </View>
  );
}

function ShipBack({ tr, busy, onSubmit }: { tr: Tr; busy: boolean; onSubmit: (carrier: string, trackingNumber: string) => Promise<boolean> }) {
  const [carrier, setCarrier] = useState("");
  const [tracking, setTracking] = useState("");
  return (
    <>
      <Field label={tr("Carrier")} value={carrier} onChange={setCarrier} />
      <Field label={tr("Tracking number")} value={tracking} onChange={setTracking} />
      <Action
        testID="order-return-shipped"
        label={tr("I sent the item back")}
        busy={busy}
        onPress={() => {
          if (!carrier.trim() || !tracking.trim()) {
            Alert.alert(tr("Enter the carrier and tracking number."));
            return;
          }
          void onSubmit(carrier.trim(), tracking.trim());
        }}
      />
    </>
  );
}

const ADDRESS_FIELDS: { key: keyof ReturnAddress; text: string }[] = [
  { key: "recipientName", text: "Full name" },
  { key: "phone", text: "Phone" },
  { key: "line1", text: "Address" },
  { key: "line2", text: "Address line 2 (optional)" },
  { key: "city", text: "City" },
  { key: "state", text: "State / region" },
  { key: "postalCode", text: "Postal code" },
  { key: "country", text: "Country" },
  { key: "instructions", text: "Instructions (optional)" },
];

function SellerAnswer({ tr, busy, country, onAccept, onDecline }: {
  tr: Tr; busy: boolean; country: string; onAccept: (address: ReturnAddress) => Promise<boolean>; onDecline: () => void;
}) {
  const [open, setOpen] = useState(false);
  const [address, setAddress] = useState<ReturnAddress>({
    recipientName: "", phone: "", line1: "", line2: "", city: "", state: "", postalCode: "", country, instructions: "",
  });
  return (
    <>
      {open ? (
        <>
          <Text style={styles.strong}>{tr("Return address")}</Text>
          {ADDRESS_FIELDS.map((f) => (
            <Field key={f.key} label={tr(f.text)} value={address[f.key]} onChange={(v) => setAddress((a) => ({ ...a, [f.key]: v }))} />
          ))}
        </>
      ) : null}
      <Action
        testID="order-return-accept"
        label={tr("Accept return")}
        busy={busy}
        onPress={() => {
          if (!open) return setOpen(true);
          if (missingReturnAddress(address)) return Alert.alert(tr("Complete every required address field."));
          void onAccept(address);
        }}
      />
      <Action testID="order-return-decline" label={tr("Decline return")} tone="danger" busy={busy} onPress={onDecline} />
    </>
  );
}

function Field({ label, value, onChange, multiline }: { label: string; value: string; onChange: (v: string) => void; multiline?: boolean }) {
  return (
    <TextInput
      style={[styles.input, multiline && styles.multiline]}
      value={value}
      onChangeText={onChange}
      placeholder={label}
      accessibilityLabel={label}
      placeholderTextColor="#64748B"
      multiline={multiline}
    />
  );
}

function Action({ label, onPress, tone = "primary", busy, testID }: {
  label: string; onPress: () => void; tone?: "primary" | "outline" | "danger"; busy?: boolean; testID?: string;
}) {
  const color = tone === "primary" ? "#FFFFFF" : tone === "danger" ? "#B91C1C" : GREEN;
  return (
    <Pressable
      testID={testID}
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ disabled: !!busy, busy: !!busy }}
      disabled={busy}
      onPress={onPress}
      style={[styles.button, tone !== "primary" && { backgroundColor: "#FFFFFF", borderColor: color }, busy && { opacity: 0.6 }]}
    >
      {busy ? <ActivityIndicator color={color} /> : <Text style={[styles.buttonText, { color }]}>{label}</Text>}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  card: { backgroundColor: "#FFFFFF", borderRadius: 16, padding: 16, gap: 10, borderWidth: 1, borderColor: "#E2E8F0" },
  title: { fontSize: 16, fontWeight: "800", color: "#0F172A" },
  strong: { fontSize: 14, fontWeight: "700", color: "#0F172A" },
  text: { fontSize: 14, lineHeight: 20, color: "#334155" },
  muted: { fontSize: 13, lineHeight: 18, color: "#64748B" },
  box: { backgroundColor: "#F1F5F9", borderRadius: 12, padding: 12, gap: 4 },
  chips: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  chip: { minHeight: 44, justifyContent: "center", paddingHorizontal: 14, borderRadius: 22, borderWidth: 1, borderColor: "#CBD5E1" },
  chipOn: { backgroundColor: GREEN, borderColor: GREEN },
  chipText: { fontSize: 14, color: "#334155" },
  chipTextOn: { color: "#FFFFFF", fontWeight: "700" },
  input: { minHeight: 48, borderWidth: 1, borderColor: "#CBD5E1", borderRadius: 12, paddingHorizontal: 12, paddingVertical: 10, fontSize: 15, color: "#0F172A" },
  multiline: { minHeight: 96, textAlignVertical: "top" },
  button: { minHeight: 48, borderRadius: 14, borderWidth: 1, borderColor: GREEN, backgroundColor: GREEN, alignItems: "center", justifyContent: "center", paddingHorizontal: 16, paddingVertical: 10 },
  buttonText: { fontSize: 15, fontWeight: "700", textAlign: "center" },
});
