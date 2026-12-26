import { useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { apiFetch } from "@/lib/api";

type Listing = { id: number; title: string; status?: string };
type Pkg = {
  id: number;
  title: string;
  tier?: string;
  price_cents?: number;
  priceCents?: number;
  currency?: string;
};

const COPY = {
  fr: {
    open: "Envoyer un devis",
    title: "Envoyer un devis",
    hint: "Le client paie le montant du forfait avec Stripe. Le lien apparaît dans ce chat.",
    empty: "Aucun service publié n’a de forfait USD ou DOP.",
    send: "Envoyer le devis",
    close: "Fermer",
    loading: "Chargement…",
  },
  ht: {
    open: "Voye devis",
    title: "Voye yon devis",
    hint: "Kliyan an ap peye montan pakè a ak Stripe. Lyen an parèt nan chat la.",
    empty: "Pa gen sèvis pibliye ak yon pakè USD oswa DOP.",
    send: "Voye devis la",
    close: "Fèmen",
    loading: "Chajman…",
  },
  en: {
    open: "Send quote",
    title: "Send a quote",
    hint: "The client pays the package amount with Stripe. The link appears in this chat.",
    empty: "No published service has a USD or DOP package.",
    send: "Send quote",
    close: "Close",
    loading: "Loading…",
  },
  es: {
    open: "Enviar cotización",
    title: "Enviar una cotización",
    hint: "El cliente paga el monto del paquete con Stripe. El enlace aparece en este chat.",
    empty: "No hay un servicio publicado con un paquete USD o DOP.",
    send: "Enviar cotización",
    close: "Cerrar",
    loading: "Cargando…",
  },
} as const;

function packagePrice(pkg: Pkg): number {
  return Number(pkg.price_cents ?? pkg.priceCents ?? 0);
}

function packageCurrency(pkg: Pkg): string {
  return String(pkg.currency || "USD").toUpperCase();
}

export function DigitalPaymentRequest({ conversationId, onSent }: {
  conversationId: number;
  onSent?: () => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const { i18n } = useTranslation();
  const lang = i18n.language?.split("-")[0];
  const labels = COPY[lang === "fr" || lang === "ht" || lang === "es" ? lang : "en"];
  const [choices, setChoices] = useState<Array<{ listing: Listing; pkg: Pkg }>>([]);
  const [selected, setSelected] = useState<string>("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  async function open() {
    setError("");
    setChoices([]);
    setSelected("");
    dialog.current?.showModal();
    setBusy(true);
    try {
      const result = await apiFetch<{ listings?: Listing[] }>("/api/services/digital/listings?mine=1&limit=40");
      const listings = (result.listings || []).filter((row) => String(row.status || "published") === "published");
      const next: Array<{ listing: Listing; pkg: Pkg }> = [];
      for (const listing of listings) {
        const detail = await apiFetch<{ packages?: Pkg[] }>(`/api/services/digital/listings/${listing.id}`);
        for (const pkg of detail.packages || []) {
          const currency = packageCurrency(pkg);
          if (packagePrice(pkg) > 0 && (currency === "USD" || currency === "DOP")) {
            next.push({ listing, pkg });
          }
        }
      }
      setChoices(next);
      if (next[0]) setSelected(`${next[0].listing.id}:${next[0].pkg.id}`);
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  }

  async function send() {
    const choice = choices.find((row) => `${row.listing.id}:${row.pkg.id}` === selected);
    if (!choice) return;
    setBusy(true);
    setError("");
    try {
      const amountCents = packagePrice(choice.pkg);
      const currency = packageCurrency(choice.pkg);
      const description = `${choice.listing.title} · ${choice.pkg.title || choice.pkg.tier || "Package"}`.slice(0, 200);
      await apiFetch(`/api/chat/${conversationId}/payment-requests`, {
        method: "POST",
        headers: { "Idempotency-Key": `devis-${conversationId}-${choice.listing.id}-${choice.pkg.id}-${Date.now()}` },
        body: JSON.stringify({
          serviceId: choice.listing.id,
          amountCents,
          currency,
          description,
        }),
      });
      dialog.current?.close();
      onSent?.();
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="shrink-0 px-3 pb-2">
      <button
        type="button"
        disabled={busy}
        onClick={() => void open()}
        data-testid="digital-send-quote"
        className="rounded-full bg-emerald-800 px-4 py-2 text-sm font-semibold text-white"
      >
        {labels.open}
      </button>
      <dialog ref={dialog} className="m-auto max-h-[80vh] w-[92%] max-w-md space-y-4 overflow-auto rounded-2xl bg-card p-5 text-foreground backdrop:bg-black/50">
        <h2 className="text-lg font-bold">{labels.title}</h2>
        <p className="text-sm">{labels.hint}</p>
        {error && <p role="alert" className="text-red-600">{error}</p>}
        {busy && <p>{labels.loading}</p>}
        {!choices.length && !busy && !error && <p>{labels.empty}</p>}
        <div className="space-y-2">
          {choices.map(({ listing, pkg }) => {
            const key = `${listing.id}:${pkg.id}`;
            const amount = (packagePrice(pkg) / 100).toFixed(2);
            return (
              <label key={key} className="flex cursor-pointer items-start gap-2 rounded-xl border p-3 text-sm">
                <input
                  type="radio"
                  name="digital-quote-package"
                  checked={selected === key}
                  onChange={() => setSelected(key)}
                />
                <span>
                  <strong>{listing.title}</strong>
                  <span className="block">{pkg.title || pkg.tier} · {amount} {packageCurrency(pkg)}</span>
                </span>
              </label>
            );
          })}
        </div>
        <button
          type="button"
          disabled={busy || !selected}
          onClick={() => void send()}
          data-testid="digital-send-quote-confirm"
          className="w-full rounded-xl bg-emerald-800 p-3 font-bold text-white disabled:opacity-60"
        >
          {labels.send}
        </button>
        <button type="button" onClick={() => dialog.current?.close()}>{labels.close}</button>
      </dialog>
    </div>
  );
}
