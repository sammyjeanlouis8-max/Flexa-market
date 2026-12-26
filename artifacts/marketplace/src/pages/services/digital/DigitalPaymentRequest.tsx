import { useLocation } from "wouter";
import { useTranslation } from "react-i18next";

export function DigitalPaymentRequest({ conversationId }: {
  conversationId: number;
  onSent?: () => void;
}) {
  const [, navigate] = useLocation();
  const { i18n } = useTranslation();
  const lang = i18n.language?.split("-")[0];
  const label = lang === "ht" ? "Voye devis" : lang === "en" ? "Send quote" : lang === "es" ? "Enviar cotización" : "Envoyer un devis";
  return (
    <div className="shrink-0 px-3 py-2">
      <button
        type="button"
        data-testid="digital-send-quote"
        onClick={() => navigate(`/services/digital/devis?conversationId=${conversationId}`)}
        className="rounded-full bg-emerald-800 px-4 py-2 text-sm font-semibold text-white"
      >
        {label}
      </button>
    </div>
  );
}
