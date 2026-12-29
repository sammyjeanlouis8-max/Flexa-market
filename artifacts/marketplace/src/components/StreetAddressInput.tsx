import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { fetchDeliveryAddressSuggestions, type DeliveryAddressSuggestion } from "../../../../lib/marketplace-policy/delivery-address-suggestions";

type Props = {
  value: string; country: string; token?: string | null; disabled?: boolean; placeholder?: string;
  className?: string; testId?: string; onBlur?: () => void;
  onChange: (value: string) => void; onSelect: (address: DeliveryAddressSuggestion) => void;
};
export function StreetAddressInput({ value, country, token, disabled, placeholder, className, testId, onBlur, onChange, onSelect }: Props) {
  const { t, i18n } = useTranslation();
  const lang = i18n.language.split("-")[0];
  const [query, setQuery] = useState<{ value: string; country: string } | null>(null);
  const [results, setResults] = useState<DeliveryAddressSuggestion[]>([]);
  const [loading, setLoading] = useState(false);
  const active = !disabled && !!token && query?.value === value && query.country === country && value.trim().length >= 3 && !!country;
  useEffect(() => {
    setResults([]); setLoading(false);
    if (!active || !token) return;
    const ctrl = new AbortController();
    const timer = setTimeout(() => {
      setLoading(true);
      fetchDeliveryAddressSuggestions({ apiBase: "/api", token, street: value, country, signal: ctrl.signal, lang })
        .then(rows => { if (!ctrl.signal.aborted) setResults(rows); })
        .catch(() => { if (!ctrl.signal.aborted) setResults([]); })
        .finally(() => { if (!ctrl.signal.aborted) setLoading(false); });
    }, 450);
    return () => { clearTimeout(timer); ctrl.abort(); };
  }, [active, value, country, token, lang]);
  return <div className="min-w-0 w-full">
    <input value={value} disabled={disabled} maxLength={160} autoComplete="street-address" onBlur={onBlur}
      placeholder={placeholder} data-testid={testId || "delivery-street-autocomplete"}
      className={className || "w-full h-11 rounded-lg border border-input bg-background px-3 text-sm"}
      onChange={e => { const next = e.target.value; setResults([]); setQuery({ value: next, country }); onChange(next); }} />
    {active && loading ? <div className="p-2 text-xs text-muted-foreground" role="status">{t("common.loading", { defaultValue: "Loading…" })}</div> : null}
    {active && <div className="space-y-1 mt-1 text-gray-900">
      {results.map(item => <button type="button" key={item.id} className="block w-full text-left text-sm p-2 rounded bg-white border hover:bg-emerald-50"
        onMouseDown={e => e.preventDefault()} onClick={() => { setQuery(null); setResults([]); onSelect(item); }}>{item.label}</button>)}
      <button type="button" className="block text-xs font-semibold text-emerald-700 bg-white rounded p-2"
        onMouseDown={e => e.preventDefault()} onClick={() => { setQuery(null); setResults([]); }}>{t("checkout.useEnteredAddress", { defaultValue: "Use entered address" })}</button>
    </div>}
  </div>;
}
