import { useRef, useState } from "react";
import { useLocation } from "wouter";
import { useTranslation } from "react-i18next";
import { apiFetch } from "@/lib/api";

type InvoiceOrder = {
  id: number;
  listing_title?: string;
  amount_cents?: number;
  currency?: string;
  commission_cents?: number | null;
  seller_net_cents?: number | null;
};

export function DigitalInvoice({ conversationId, order, onSent }: {
  conversationId?: number;
  order?: InvoiceOrder;
  onSent?: () => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [, navigate] = useLocation();
  const { i18n } = useTranslation();
  const lang = i18n.language?.split("-")[0];
  const labels = {
    fr: ["Envoyer une facture", "Net prestataire", "Aucune commande à facturer.", "Facture pro forma valable 72 h. Aucun débit.", "Fermer"],
    ht: ["Voye fakti", "Montan pou founisè a", "Pa gen kòmand pou fè fakti.", "Fakti pwofòma valab pou 72 èdtan. Pa gen debi.", "Fèmen"],
    en: ["Send invoice", "Seller net", "No orders to invoice.", "Pro forma invoice valid for 72 hours. No charge.", "Close"],
    es: ["Enviar factura", "Neto del vendedor", "No hay pedidos para facturar.", "Factura pro forma válida durante 72 h. Sin cargo.", "Cerrar"],
  }[lang === "fr" || lang === "ht" || lang === "es" ? lang : "en"];
  const [items, setItems] = useState<InvoiceOrder[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  async function open() {
    setError("");
    setItems([]);
    dialog.current?.showModal();
    if (order) return setItems([order]);
    setBusy(true);
    try {
      const result = await apiFetch<{orders: InvoiceOrder[]}>(`/api/services/digital/orders?role=seller&conversationId=${conversationId}`);
      setItems(result.orders);
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  }
  async function send(id: number) {
    setBusy(true);
    setError("");
    try {
      const result = await apiFetch<{conversationId: number}>(`/api/services/digital/orders/${id}/invoice`, {
        method: "POST", body: JSON.stringify({ conversationId }),
      });
      dialog.current?.close();
      if (onSent) onSent();
      else navigate(`/messages/${result.conversationId}`);
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  }
  return (
    <div className="shrink-0 px-3 py-2">
      <button type="button" disabled={busy} onClick={open} className="rounded-full bg-emerald-800 px-4 py-2 text-sm font-semibold text-white">{labels[0]}</button>
      <dialog ref={dialog} className="m-auto max-h-[80vh] w-[92%] max-w-md space-y-4 overflow-auto rounded-2xl bg-card p-5 text-foreground backdrop:bg-black/50">
        <h2 className="text-lg font-bold">{labels[0]}</h2>
        <p className="text-sm">{labels[3]}</p>
        {error && <p role="alert" className="text-red-600">{error}</p>}
        {busy && <p>…</p>}
        {!items.length && !busy && !error && <p>{labels[2]}</p>}
        {items.map(item => {
          const money = (n: number) => `${(n / 100).toFixed(2)} ${item.currency || "USD"}`;
          return (
            <section key={item.id} className="space-y-2 rounded-xl border p-4 text-sm">
              <strong>FS-{item.id} · {item.listing_title}</strong>
              <p>Total · {money(Number(item.amount_cents))}</p>
              {item.commission_cents != null && item.seller_net_cents != null && <>
                <p>Flexa (15 %) · {money(item.commission_cents)}</p>
                <p>{labels[1]} · {money(item.seller_net_cents)}</p>
              </>}
              <button type="button" disabled={busy} className="w-full rounded-xl bg-emerald-800 p-3 font-bold text-white" onClick={() => send(item.id)}>{labels[0]} FS-{item.id}</button>
            </section>
          );
        })}
        <button type="button" onClick={() => dialog.current?.close()}>{labels[4]}</button>
      </dialog>
    </div>
  );
}
