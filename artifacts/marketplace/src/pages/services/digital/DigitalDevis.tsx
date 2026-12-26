import { useEffect, useMemo, useState } from "react";
import { useLocation, useSearch } from "wouter";
import { apiFetch } from "@/lib/api";
import { DigitalDevisChatCard } from "@/pages/messages/DigitalDevisChatCard";

type ServiceOption = {
  id: number;
  title: string;
  coverImage: string | null;
  deliveryDays: number | null;
  revisions: number | null;
  priceCents: number | null;
  currency: string;
};

type DevisContext = {
  clientName: string;
  services: ServiceOption[];
  draft: null | {
    serviceId: number | null;
    title: string;
    deliverables: string;
    deliveryDays: number | null;
    revisions: number | null;
    amountCents: number;
    currency: string;
    sendCheckoutLink: boolean;
  };
  feePercent: number;
};

const DAYS = [1, 2, 3, 5, 7, 10, 14, 21, 30];
const REVISIONS = [0, 1, 2, 3, 5, 10];

function feeCents(amountCents: number, percent: number) {
  return Math.floor((amountCents * percent + 50) / 100);
}

function money(amountCents: number, currency: string) {
  const value = (amountCents / 100).toFixed(2);
  return currency === "USD" ? `US$ ${value}` : `${value} DOP`;
}

export default function DigitalDevis() {
  const search = useSearch();
  const [, navigate] = useLocation();
  const conversationId = Number(new URLSearchParams(search).get("conversationId"));
  const [ctx, setCtx] = useState<DevisContext | null>(null);
  const [serviceId, setServiceId] = useState<number | null>(null);
  const [title, setTitle] = useState("");
  const [deliverables, setDeliverables] = useState("");
  const [deliveryDays, setDeliveryDays] = useState(3);
  const [revisions, setRevisions] = useState(1);
  const [currency, setCurrency] = useState<"USD" | "DOP">("USD");
  const [amount, setAmount] = useState("");
  const [stripeOn, setStripeOn] = useState(true);
  const [preview, setPreview] = useState(false);
  const [picker, setPicker] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  useEffect(() => {
    if (!Number.isInteger(conversationId) || conversationId <= 0) {
      setError("Conversation invalide");
      return;
    }
    apiFetch<DevisContext>(`/api/chat/${conversationId}/devis`)
      .then((data) => {
        setCtx(data);
        const draft = data.draft;
        const first = data.services.find((row) => row.id === draft?.serviceId) || data.services[0] || null;
        setServiceId(first?.id ?? null);
        setTitle(draft?.title || "");
        setDeliverables(draft?.deliverables || "");
        setDeliveryDays(draft?.deliveryDays || first?.deliveryDays || 3);
        setRevisions(draft?.revisions ?? first?.revisions ?? 1);
        const nextCurrency = (draft?.currency || first?.currency || "USD").toUpperCase() === "DOP" ? "DOP" : "USD";
        setCurrency(nextCurrency);
        const cents = draft?.amountCents ?? first?.priceCents ?? 0;
        setAmount(cents > 0 ? (cents / 100).toFixed(2) : "");
        setStripeOn(draft?.sendCheckoutLink !== false);
      })
      .catch((err: Error) => setError(/401|403|404|Request failed/.test(err.message) ? "Connectez-vous en tant que prestataire pour charger ce devis." : err.message));
  }, [conversationId]);

  const service = ctx?.services.find((row) => row.id === serviceId) || null;
  const amountCents = Math.round(Number(amount) * 100);
  const feePercent = ctx?.feePercent ?? 15;
  const fee = Number.isFinite(amountCents) && amountCents > 0 ? feeCents(amountCents, feePercent) : 0;
  const net = Math.max(0, amountCents - fee);

  const canSend = useMemo(
    () => !!serviceId && title.trim().length > 0 && Number.isInteger(amountCents) && amountCents > 0,
    [serviceId, title, amountCents],
  );

  function chooseService(next: ServiceOption) {
    setServiceId(next.id);
    setPicker(false);
    if (!amount && next.priceCents) setAmount((next.priceCents / 100).toFixed(2));
    if (next.currency === "USD" || next.currency === "DOP") setCurrency(next.currency);
    if (next.deliveryDays) setDeliveryDays(next.deliveryDays);
    if (next.revisions != null) setRevisions(next.revisions);
  }

  async function submit(draft: boolean) {
    if (!canSend || !serviceId) {
      setError("Titre, service et montant requis");
      return;
    }
    setBusy(true);
    setError("");
    setNotice("");
    try {
      await apiFetch(`/api/chat/${conversationId}/payment-requests`, {
        method: "POST",
        headers: { "Idempotency-Key": `devis-${conversationId}-${serviceId}-${Date.now()}` },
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
      if (draft) setNotice("Brouillon enregistré");
      else navigate(`/messages/${conversationId}`);
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div style={{ minHeight: "100dvh", background: "#F3F5F4", color: "#12201A" }}>
      <header style={{ background: "#0B3D32", color: "#fff", padding: "14px 16px 16px", display: "grid", gridTemplateColumns: "40px 1fr auto", alignItems: "center" }}>
        <button type="button" onClick={() => navigate(conversationId ? `/messages/${conversationId}` : "/messages")} aria-label="Retour" style={{ background: "transparent", border: 0, color: "#fff", fontSize: 28, lineHeight: 1 }}>‹</button>
        <div style={{ textAlign: "center" }}>
          <div style={{ fontSize: 22, fontWeight: 800 }}>Nouveau devis</div>
          <div style={{ fontSize: 13, opacity: 0.9 }}>Client : {ctx?.clientName || "…"}</div>
        </div>
        <button type="button" onClick={() => setPreview(true)} style={{ background: "transparent", border: 0, color: "#fff", fontWeight: 700 }}>Aperçu</button>
      </header>

      <main style={{ padding: 14, display: "grid", gap: 12, maxWidth: 480, margin: "0 auto" }}>
        {error ? <p role="alert" style={{ color: "#b91c1c", margin: 0 }}>{error}</p> : null}
        {notice ? <p style={{ color: "#00583B", margin: 0 }}>{notice}</p> : null}

        <button type="button" onClick={() => setPicker((v) => !v)} style={{ display: "flex", gap: 12, textAlign: "left", background: "#fff", border: "1px solid #E4E8E6", borderRadius: 16, padding: 12 }}>
          {service?.coverImage ? (
            <img src={service.coverImage} alt="" style={{ width: 72, height: 72, borderRadius: 12, objectFit: "cover" }} />
          ) : (
            <div style={{ width: 72, height: 72, borderRadius: 12, background: "#E7F2EC" }} />
          )}
          <div>
            <div style={{ fontSize: 11, letterSpacing: 0.6, color: "#6B7280", fontWeight: 800 }}>SERVICE ASSOCIÉ</div>
            <div style={{ fontSize: 18, fontWeight: 800, marginTop: 4 }}>{service?.title || "Choisir un service"}</div>
          </div>
        </button>
        {picker ? (
          <div style={{ background: "#fff", borderRadius: 16, padding: 8, border: "1px solid #E4E8E6" }}>
            {(ctx?.services || []).map((row) => (
              <button key={row.id} type="button" onClick={() => chooseService(row)} style={{ display: "block", width: "100%", textAlign: "left", padding: 10, border: 0, background: row.id === serviceId ? "#EAF5EF" : "transparent", borderRadius: 10 }}>
                {row.title}
              </button>
            ))}
          </div>
        ) : null}

        <section style={{ background: "#fff", borderRadius: 16, padding: 14, border: "1px solid #E4E8E6", display: "grid", gap: 12 }}>
          <label style={{ display: "grid", gap: 6, fontWeight: 700 }}>
            Titre du devis
            <input value={title} onChange={(e) => setTitle(e.target.value)} maxLength={120} style={fieldStyle} />
          </label>
          <label style={{ display: "grid", gap: 6, fontWeight: 700 }}>
            Description des livrables
            <textarea value={deliverables} onChange={(e) => setDeliverables(e.target.value)} maxLength={800} rows={3} style={{ ...fieldStyle, resize: "vertical" }} />
          </label>
          <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 10 }}>
            <label style={{ display: "grid", gap: 6, fontWeight: 700 }}>
              Délai de livraison
              <select value={deliveryDays} onChange={(e) => setDeliveryDays(Number(e.target.value))} style={fieldStyle}>
                {DAYS.map((day) => <option key={day} value={day}>{day} jour{day > 1 ? "s" : ""}</option>)}
              </select>
            </label>
            <label style={{ display: "grid", gap: 6, fontWeight: 700 }}>
              Révisions incluses
              <select value={revisions} onChange={(e) => setRevisions(Number(e.target.value))} style={fieldStyle}>
                {REVISIONS.map((count) => <option key={count} value={count}>{count}</option>)}
              </select>
            </label>
          </div>
        </section>

        <section style={{ background: "#fff", borderRadius: 16, padding: 14, border: "1px solid #E4E8E6", display: "grid", gap: 10 }}>
          <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", background: "#EEF1F0", borderRadius: 12, padding: 4 }}>
            {(["USD", "DOP"] as const).map((code) => (
              <button key={code} type="button" onClick={() => setCurrency(code)} style={{ border: 0, borderRadius: 10, padding: "10px 8px", fontWeight: 800, background: currency === code ? "#0B3D32" : "transparent", color: currency === code ? "#fff" : "#12201A" }}>
                {code === "USD" ? "USD $" : "DOP"}
              </button>
            ))}
          </div>
          <label style={{ display: "grid", gap: 6, fontWeight: 700 }}>
            Montant
            <input inputMode="decimal" value={amount ? (currency === "USD" ? `US$ ${amount}` : `${amount} DOP`) : ""} onChange={(e) => setAmount(e.target.value.replace(/[^0-9.]/g, ""))} placeholder={currency === "USD" ? "US$ 0.00" : "0.00 DOP"} style={{ ...fieldStyle, fontSize: 22, fontWeight: 800 }} />
          </label>
          <div style={{ background: "#E7F4EC", borderRadius: 12, padding: "10px 12px", color: "#0B3D32" }}>
            <div>Frais de service ({feePercent}%) · -{currency === "USD" ? "$" : ""}{(fee / 100).toFixed(2)}{currency === "DOP" ? " DOP" : ""}</div>
            <div style={{ fontWeight: 800 }}>Net à recevoir · {money(net, currency)}</div>
          </div>
        </section>

        <section style={{ background: "#fff", borderRadius: 16, padding: 14, border: "1px solid #E4E8E6", display: "flex", alignItems: "center", gap: 10 }}>
          <div style={{ width: 28, height: 28, borderRadius: 8, border: "1.5px solid #0B3D32", display: "grid", placeItems: "center", color: "#0B3D32" }}>✓</div>
          <div style={{ flex: 1 }}>
            <div style={{ fontWeight: 800 }}>Lien Stripe Checkout</div>
            <div style={{ fontSize: 12, color: "#5C6762", whiteSpace: "nowrap" }}>Envoyer le lien de paiement dans le chat</div>
          </div>
          <button type="button" role="switch" aria-checked={stripeOn} onClick={() => setStripeOn((v) => !v)} style={{ width: 48, height: 28, borderRadius: 999, border: 0, background: stripeOn ? "#0B3D32" : "#D1D5DB", position: "relative" }}>
            <span style={{ position: "absolute", top: 3, left: stripeOn ? 23 : 3, width: 22, height: 22, borderRadius: 999, background: "#fff" }} />
          </button>
        </section>

        <div style={{ display: "grid", gridTemplateColumns: "0.8fr 1.4fr", gap: 10, paddingBottom: 20 }}>
          <button type="button" disabled={busy} onClick={() => void submit(true)} style={{ borderRadius: 12, border: "1.5px solid #0B3D32", background: "#fff", color: "#0B3D32", fontWeight: 800, padding: "14px 10px" }}>Brouillon</button>
          <button type="button" disabled={busy || !canSend} onClick={() => void submit(false)} style={{ borderRadius: 12, border: 0, background: "#0B3D32", color: "#fff", fontWeight: 800, padding: "14px 10px" }}>Envoyer le devis ✈</button>
        </div>
      </main>

      {preview ? (
        <div style={{ position: "fixed", inset: 0, background: "rgba(0,0,0,0.45)", display: "grid", placeItems: "end center" }}>
          <div style={{ width: "min(480px, 100%)", background: "#F7F8F7", borderRadius: "20px 20px 0 0", padding: 18 }}>
            <div style={{ fontSize: 18, fontWeight: 800 }}>Aperçu du devis</div>
            <p style={{ margin: "4px 0 12px", color: "#5C6762", fontSize: 13 }}>Voici la carte que le client verra dans le chat.</p>
            <div style={{ display: "flex", justifyContent: "flex-start" }}>
              <DigitalDevisChatCard
                preview
                lang="fr"
                canPay={stripeOn}
                payment={{
                  kind: "request",
                  orderLabel: service?.title || "Service associé",
                  description: title || "Titre du devis",
                  amountLabel: `${((amountCents > 0 ? amountCents : 0) / 100).toFixed(2)} ${currency}`,
                  status: "En attente",
                  checkoutUrl: null,
                  receiptUrl: null,
                  paidAt: null,
                  paymentRequestId: null,
                  remainingLabel: `${((amountCents > 0 ? amountCents : 0) / 100).toFixed(2)} ${currency}`,
                  paidLabel: null,
                }}
              />
            </div>
            <div style={{ marginTop: 12, background: "#fff", borderRadius: 14, padding: 12, border: "1px solid #E4E8E6" }}>
              <div style={{ fontSize: 13, color: "#5C6762" }}>{deliveryDays} jour{deliveryDays > 1 ? "s" : ""} · {revisions} révision{revisions > 1 ? "s" : ""}</div>
              <div style={{ marginTop: 4 }}>{deliverables || "Description des livrables"}</div>
            </div>
            <button type="button" onClick={() => setPreview(false)} style={{ width: "100%", marginTop: 12, padding: 12, borderRadius: 12, border: 0, background: "#0B3D32", color: "#fff", fontWeight: 800 }}>Fermer</button>
          </div>
        </div>
      ) : null}
    </div>
  );
}

const fieldStyle: React.CSSProperties = {
  width: "100%",
  border: "1px solid #E1E6E3",
  borderRadius: 12,
  padding: "12px 12px",
  font: "inherit",
  background: "#fff",
};
