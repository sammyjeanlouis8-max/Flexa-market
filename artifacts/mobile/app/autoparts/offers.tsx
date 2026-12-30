import { useRouter } from "expo-router";
import React, { useEffect, useState } from "react";
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from "react-native";
import { AutopartsShell } from "@/components/autoparts/AutopartsShell";
import { useAuth } from "@/context/AuthContext";
import { useLanguage } from "@/context/LanguageContext";
import {
  acceptAutopartsOffer,
  declineAutopartsOffer,
  fetchAutopartsRequestOffers,
  fetchAutopartsRequests,
  formatAutopartsMoney,
  payAutopartsOrder,
  verifyAutopartsOrderPayment,
  type AutopartsPartOffer,
  type AutopartsPartRequest,
} from "@/lib/autopartsApi";
import { presentAutopartsPayment } from "@/lib/autopartsStripePay";
import { autopartsTheme as T } from "@/lib/autopartsTheme";
import { useScreenText } from "@/hooks/useScreenText";

function vehicleLine(r: AutopartsPartRequest): string {
  const make = r.make || r.vehicleMake;
  const model = r.model || r.vehicleModel;
  const year = r.year ?? r.vehicleYear;
  return [year, make, model].filter(Boolean).join(" ");
}

function offerPrice(o: AutopartsPartOffer): string {
  if (o.priceMinor == null) return "—";
  return formatAutopartsMoney(Number(o.priceMinor) / 100, o.currency || "USD");
}

export default function AutopartsOffersScreen() {
  const tr = useScreenText();
  const { t } = useLanguage();
  const { token, user } = useAuth();
  const router = useRouter();
  const [rows, setRows] = useState<AutopartsPartRequest[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [expandedId, setExpandedId] = useState<number | null>(null);
  const [offersById, setOffersById] = useState<Record<number, AutopartsPartOffer[]>>({});
  const [offersLoading, setOffersLoading] = useState<number | null>(null);
  const [busy, setBusy] = useState<string | null>(null);

  useEffect(() => {
    fetchAutopartsRequests({ token })
      .then((r) => {
        setRows(r);
        setError(null);
      })
      .catch((e) => {
        setRows([]);
        setError(e?.message || tr("Error"));
      })
      .finally(() => setLoading(false));
  }, [token]);

  async function toggleOffers(requestId: number) {
    if (expandedId === requestId) {
      setExpandedId(null);
      return;
    }
    setExpandedId(requestId);
    if (offersById[requestId]) return;
    setOffersLoading(requestId);
    try {
      const { offers } = await fetchAutopartsRequestOffers(requestId, { token });
      setOffersById((prev) => ({ ...prev, [requestId]: offers }));
    } catch (e: any) {
      setError(e?.message || tr("Error"));
    } finally {
      setOffersLoading(null);
    }
  }

  async function onAccept(offer: AutopartsPartOffer) {
    if (!token || busy) return;
    setBusy(`a-${offer.id}`);
    try {
      const res = await acceptAutopartsOffer(offer.id, { fulfillmentMode: "pickup" }, { token });
      const paid = await payAutopartsOrder(res.order.id, {}, { token });
      const secret = paid.payment?.clientSecret as string | null;
      if (secret) {
        const result = await presentAutopartsPayment({
          clientSecret: secret,
          orderId: res.order.id,
          token,
          country: user?.country,
        });
        if (result.status === "completed" || result.status === "pending_verification") {
          await verifyAutopartsOrderPayment(res.order.id, { token });
        }
      }
      router.push(`/autoparts/order/${res.order.id}` as any);
    } catch (e: any) {
      setError(e?.message || tr("Accept failed"));
    } finally {
      setBusy(null);
    }
  }

  async function onDecline(offer: AutopartsPartOffer) {
    if (!token || busy) return;
    setBusy(`d-${offer.id}`);
    try {
      await declineAutopartsOffer(offer.id, { token });
      setOffersById((prev) => ({
        ...prev,
        [offer.requestId]: (prev[offer.requestId] || []).map((o) =>
          o.id === offer.id ? { ...o, status: "declined" } : o,
        ),
      }));
    } catch (e: any) {
      setError(e?.message || tr("Decline failed"));
    } finally {
      setBusy(null);
    }
  }

  return (
    <AutopartsShell title={t("autoparts_myRequests") || "My requests"}>
      <Text style={styles.hint}>
        {t("autoparts_offersHint") ||
          "Open a request to compare seller offers. Accept creates an unpaid order and opens checkout."}
      </Text>

      <Pressable
        testID="autoparts-offers-new-request"
        style={styles.newBtn}
        onPress={() => router.push("/autoparts/request" as any)}
      >
        <Text style={styles.newBtnText}>{t("autoparts_requestPart") || "Request a part"}</Text>
      </Pressable>

      {loading ? (
        <ActivityIndicator color={T.accent} />
      ) : error && rows.length === 0 ? (
        <Text style={styles.err}>{error}</Text>
      ) : rows.length === 0 ? (
        <Text style={styles.empty}>{t("autoparts_emptyRequestsBody") || "No requests yet."}</Text>
      ) : (
        rows.map((r) => {
          const open = expandedId === r.id;
          const offers = offersById[r.id] || [];
          return (
            <View key={r.id} style={styles.card}>
              <Pressable testID={`autoparts-request-${r.id}`} onPress={() => void toggleOffers(r.id)}>
                <Text style={styles.title}>{r.title}</Text>
                {vehicleLine(r) ? <Text style={styles.meta}>{vehicleLine(r)}</Text> : null}
                <Text style={styles.meta}>
                  {r.status}
                  {r.offerCount != null ? ` · ${r.offerCount} ${t("autoparts_offersCount") || "offers"}` : ""}
                  {" · "}
                  {open
                    ? t("autoparts_hideOffers") || "Hide offers"
                    : t("autoparts_viewOffers") || "View offers"}
                </Text>
              </Pressable>

              {open ? (
                <View style={styles.offersBox}>
                  {offersLoading === r.id ? (
                    <ActivityIndicator color={T.accent} />
                  ) : offers.length === 0 ? (
                    <Text style={styles.emptyOffers}>
                      {t("autoparts_noOffersYet") || "No seller offers yet."}
                    </Text>
                  ) : (
                    offers.map((o) => (
                      <View key={o.id} style={styles.offerRow} testID={`autoparts-offer-${o.id}`}>
                        <Text style={styles.offerPrice}>{offerPrice(o)}</Text>
                        <Text style={styles.offerMeta}>
                          {o.status}
                          {o.message ? ` · ${o.message}` : ""}
                        </Text>
                        {o.listingId ? (
                          <Pressable
                            onPress={() => router.push(`/autoparts/product/${o.listingId}` as any)}
                          >
                            <Text style={styles.offerLink}>
                              {t("autoparts_viewListing") || "View listing"} →
                            </Text>
                          </Pressable>
                        ) : null}
                        {o.status === "pending" ? (
                          <View style={styles.offerActions}>
                            <Pressable
                              style={styles.acceptBtn}
                              disabled={!!busy}
                              onPress={() => void onAccept(o)}
                            >
                              <Text style={styles.acceptText}>
                                {t("autoparts_acceptOffer") || "Accept & pay"}
                              </Text>
                            </Pressable>
                            <Pressable
                              style={styles.declineBtn}
                              disabled={!!busy}
                              onPress={() => void onDecline(o)}
                            >
                              <Text style={styles.declineText}>
                                {t("autoparts_declineOffer") || "Decline"}
                              </Text>
                            </Pressable>
                          </View>
                        ) : null}
                      </View>
                    ))
                  )}
                </View>
              ) : null}
            </View>
          );
        })
      )}
    </AutopartsShell>
  );
}

const styles = StyleSheet.create({
  hint: { color: T.muted, fontSize: 12, lineHeight: 17, marginBottom: 12 },
  newBtn: {
    backgroundColor: T.greenSoft,
    borderRadius: 12,
    paddingVertical: 12,
    alignItems: "center",
    marginBottom: 14,
  },
  newBtnText: { color: T.white, fontWeight: "800" },
  card: {
    backgroundColor: T.white,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: T.border,
    padding: 12,
    marginBottom: 8,
  },
  title: { fontWeight: "800", color: T.ink },
  meta: { marginTop: 4, color: T.muted, fontSize: 12 },
  offersBox: { marginTop: 10, paddingTop: 8, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: T.border },
  offerRow: { marginBottom: 10 },
  offerPrice: { fontWeight: "800", color: T.greenSoft, fontSize: 15 },
  offerMeta: { color: T.muted, fontSize: 12, marginTop: 2 },
  offerLink: { color: T.greenSoft, fontWeight: "700", marginTop: 4, fontSize: 13 },
  offerActions: { flexDirection: "row", gap: 8, marginTop: 8 },
  acceptBtn: {
    backgroundColor: T.greenSoft,
    borderRadius: 999,
    paddingHorizontal: 12,
    paddingVertical: 8,
  },
  acceptText: { color: T.white, fontWeight: "800", fontSize: 11 },
  declineBtn: {
    borderWidth: 1,
    borderColor: T.border,
    borderRadius: 999,
    paddingHorizontal: 12,
    paddingVertical: 8,
  },
  declineText: { color: T.ink, fontWeight: "800", fontSize: 11 },
  emptyOffers: { color: T.muted, fontSize: 12 },
  empty: { color: T.muted, textAlign: "center", marginTop: 24 },
  err: { color: "#B91C1C" },
});
