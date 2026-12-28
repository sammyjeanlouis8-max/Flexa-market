import { useEffect, useMemo, useState } from "react";
import { useLocation, useSearch } from "wouter";
import {
  createWholesaleQuotation,
  fetchWholesaleProducts,
  formatMoney,
  type WholesaleProduct,
} from "@/lib/wholesaleApi";

type Line = { key: string; productId: string; qty: string; unitPrice: string };

function newLine(): Line {
  return { key: `${Date.now()}-${Math.random()}`, productId: "", qty: "1", unitPrice: "" };
}

export default function WholesaleChatDevis() {
  const search = useSearch();
  const [, navigate] = useLocation();
  const params = new URLSearchParams(search);
  const conversationId = Number(params.get("conversationId"));
  const buyerId = Number(params.get("buyerId"));
  const clientName = params.get("client") || "";
  const [products, setProducts] = useState<WholesaleProduct[]>([]);
  const [lines, setLines] = useState<Line[]>([newLine()]);
  const [discountType, setDiscountType] = useState<"none" | "percent" | "fixed">("none");
  const [discountValue, setDiscountValue] = useState("0");
  const [shippingCost, setShippingCost] = useState("0");
  const [taxPercent, setTaxPercent] = useState("0");
  const [expiresAt, setExpiresAt] = useState("");
  const [terms, setTerms] = useState("");
  const [preview, setPreview] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  useEffect(() => {
    fetchWholesaleProducts({ mine: true, status: "active", limit: 100 })
      .then(setProducts)
      .catch(() => setError("Connectez-vous comme fournisseur wholesale pour charger vos produits."));
  }, []);

  const currency = products.find((p) => String(p.id) === lines[0]?.productId)?.currency || products[0]?.currency || "USD";

  const totals = useMemo(() => {
    const subtotal = lines.reduce((sum, line) => {
      const qty = Number(line.qty) || 0;
      const price = Number(line.unitPrice) || 0;
      return sum + qty * price;
    }, 0);
    const discount = discountType === "percent"
      ? subtotal * ((Number(discountValue) || 0) / 100)
      : discountType === "fixed"
        ? Number(discountValue) || 0
        : 0;
    const shipping = Number(shippingCost) || 0;
    const taxable = Math.max(0, subtotal - discount) + shipping;
    const tax = taxable * ((Number(taxPercent) || 0) / 100);
    return { subtotal, discount, shipping, tax, total: taxable + tax };
  }, [lines, discountType, discountValue, shippingCost, taxPercent]);

  function updateLine(key: string, patch: Partial<Line>) {
    setLines((prev) => prev.map((line) => (line.key === key ? { ...line, ...patch } : line)));
  }

  async function submit(send: boolean) {
    setBusy(true);
    setError("");
    setNotice("");
    try {
      if (!Number.isInteger(conversationId) || !Number.isInteger(buyerId) || buyerId <= 0) {
        throw new Error("Conversation wholesale invalide.");
      }
      const items = lines.map((line) => {
        const product = products.find((p) => p.id === Number(line.productId));
        if (!product) throw new Error("Choisissez un produit pour chaque ligne.");
        return {
          productId: product.id,
          quantity: Number(line.qty) || product.minOrderQty || 1,
          unitPrice: Number(line.unitPrice) || product.unitPrice,
          minOrderQty: product.minOrderQty || 1,
          title: product.title,
          imageUrl: product.images?.[0],
        };
      });
      const quotation = await createWholesaleQuotation({
        buyerId,
        conversationId,
        send,
        currency,
        discountType,
        discountValue: Number(discountValue) || 0,
        shippingCost: Number(shippingCost) || 0,
        taxPercent: Number(taxPercent) || 0,
        expiresAt: expiresAt || undefined,
        commercialTerms: terms,
        items,
      });
      if (!send) {
        setNotice("Brouillon enregistré");
        return;
      }
      if (quotation?.conversationId) navigate(`/messages/${quotation.conversationId}`);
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
        <button type="button" onClick={() => navigate(conversationId ? `/messages/${conversationId}` : "/messages")} style={{ border: 0, background: "transparent", color: "#fff", fontSize: 28 }}>‹</button>
        <div style={{ textAlign: "center" }}>
          <div style={{ fontSize: 22, fontWeight: 800 }}>Nouveau devis</div>
          <div style={{ fontSize: 13, opacity: 0.9 }}>Client : {clientName || "…"}</div>
        </div>
        <button type="button" onClick={() => setPreview(true)} style={{ border: 0, background: "transparent", color: "#fff", fontWeight: 700 }}>Aperçu</button>
      </header>

      <main style={{ maxWidth: 480, margin: "0 auto", padding: 14, display: "grid", gap: 12 }}>
        {error ? <p role="alert" style={{ color: "#b91c1c", margin: 0 }}>{error}</p> : null}
        {notice ? <p style={{ color: "#0B3D32", margin: 0 }}>{notice}</p> : null}

        <section style={card}>
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
            <strong>Produits</strong>
            <button type="button" onClick={() => setLines((prev) => [...prev, newLine()])} style={{ border: 0, background: "transparent", color: "#0B3D32", fontWeight: 800 }}>+ Ajouter</button>
          </div>
          {lines.map((line) => (
            <div key={line.key} style={{ display: "grid", gap: 8, marginTop: 10 }}>
              <select
                value={line.productId}
                onChange={(e) => {
                  const product = products.find((p) => p.id === Number(e.target.value));
                  updateLine(line.key, {
                    productId: e.target.value,
                    unitPrice: product ? String(product.unitPrice) : "",
                    qty: product ? String(Math.max(1, product.minOrderQty || 1)) : line.qty,
                  });
                }}
                style={field}
              >
                <option value="">Choisir un produit</option>
                {products.map((product) => <option key={product.id} value={product.id}>{product.title}</option>)}
              </select>
              <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 8 }}>
                <label style={label}>Quantité
                  <input value={line.qty} onChange={(e) => updateLine(line.key, { qty: e.target.value })} style={field} />
                </label>
                <label style={label}>Prix unitaire
                  <input value={line.unitPrice} onChange={(e) => updateLine(line.key, { unitPrice: e.target.value })} style={field} />
                </label>
              </div>
            </div>
          ))}
        </section>

        <section style={card}>
          <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 8 }}>
            <label style={label}>Remise
              <select value={discountType} onChange={(e) => setDiscountType(e.target.value as typeof discountType)} style={field}>
                <option value="none">Aucune</option>
                <option value="percent">Pourcentage</option>
                <option value="fixed">Montant fixe</option>
              </select>
            </label>
            <label style={label}>Valeur
              <input value={discountValue} onChange={(e) => setDiscountValue(e.target.value)} style={field} />
            </label>
            <label style={label}>Livraison
              <input value={shippingCost} onChange={(e) => setShippingCost(e.target.value)} style={field} />
            </label>
            <label style={label}>Taxe %
              <input value={taxPercent} onChange={(e) => setTaxPercent(e.target.value)} style={field} />
            </label>
          </div>
          <label style={label}>Expiration
            <input type="datetime-local" value={expiresAt} onChange={(e) => setExpiresAt(e.target.value)} style={field} />
          </label>
          <label style={label}>Conditions
            <textarea value={terms} onChange={(e) => setTerms(e.target.value)} rows={3} style={{ ...field, resize: "vertical" }} />
          </label>
          <div style={{ background: "#E7F4EC", borderRadius: 12, padding: 12, color: "#0B3D32" }}>
            <div>Sous-total · {formatMoney(totals.subtotal, currency)}</div>
            <div style={{ fontWeight: 800, marginTop: 4 }}>Total · {formatMoney(totals.total, currency)}</div>
          </div>
        </section>

        <div style={{ display: "grid", gridTemplateColumns: "0.8fr 1.4fr", gap: 10, paddingBottom: 20 }}>
          <button type="button" disabled={busy} onClick={() => void submit(false)} style={ghost}>Brouillon</button>
          <button type="button" disabled={busy} onClick={() => void submit(true)} style={solid}>Envoyer le devis</button>
        </div>
      </main>

      {preview ? (
        <div style={{ position: "fixed", inset: 0, background: "rgba(0,0,0,0.45)", display: "grid", placeItems: "end center" }}>
          <div style={{ width: "min(480px, 100%)", background: "#fff", borderRadius: "20px 20px 0 0", padding: 18 }}>
            <div style={{ fontSize: 18, fontWeight: 800 }}>Aperçu du devis</div>
            <p style={{ color: "#5C6762", fontSize: 13 }}>Voici la carte que le client verra dans le chat.</p>
            <div style={{ border: "1px solid #E4E8E6", borderRadius: 16, padding: 14 }}>
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                <div style={{ fontSize: 11, fontWeight: 800, color: "#0B3D32" }}>DEVIS WHOLESALE</div>
                <span style={{ borderRadius: 999, background: "#FFF6E5", color: "#8A5A00", fontSize: 11, fontWeight: 800, padding: "4px 8px" }}>En attente</span>
              </div>
              <div style={{ fontWeight: 800, marginTop: 6 }}>Client : {clientName || "…"}</div>
              {lines.map((line) => {
                const product = products.find((p) => String(p.id) === line.productId);
                return <div key={line.key} style={{ display: "flex", justifyContent: "space-between", marginTop: 6, fontSize: 13 }}><span>{line.qty}× {product?.title || "Produit"}</span><strong>{formatMoney((Number(line.qty) || 0) * (Number(line.unitPrice) || 0), currency)}</strong></div>;
              })}
              <div style={{ marginTop: 8, fontSize: 13, color: "#5C6762" }}>
                <div>Sous-total · {formatMoney(totals.subtotal, currency)}</div>
                {totals.discount > 0 ? <div>Remise · −{formatMoney(totals.discount, currency)}</div> : null}
                {totals.shipping > 0 ? <div>Livraison · {formatMoney(totals.shipping, currency)}</div> : null}
                {totals.tax > 0 ? <div>Taxe · {formatMoney(totals.tax, currency)}</div> : null}
              </div>
              <div style={{ marginTop: 10, fontSize: 20, fontWeight: 900 }}>{formatMoney(totals.total, currency)}</div>
            </div>
            <button type="button" onClick={() => setPreview(false)} style={{ ...solid, width: "100%", marginTop: 12 }}>Fermer</button>
          </div>
        </div>
      ) : null}
    </div>
  );
}

const card: React.CSSProperties = { background: "#fff", border: "1px solid #E4E8E6", borderRadius: 16, padding: 14, display: "grid", gap: 10 };
const field: React.CSSProperties = { width: "100%", border: "1px solid #E1E6E3", borderRadius: 12, padding: "11px 12px", font: "inherit", background: "#fff" };
const label: React.CSSProperties = { display: "grid", gap: 6, fontWeight: 700, fontSize: 13 };
const ghost: React.CSSProperties = { borderRadius: 12, border: "1.5px solid #0B3D32", background: "#fff", color: "#0B3D32", fontWeight: 800, padding: "14px 10px" };
const solid: React.CSSProperties = { borderRadius: 12, border: 0, background: "#0B3D32", color: "#fff", fontWeight: 800, padding: "14px 10px" };
