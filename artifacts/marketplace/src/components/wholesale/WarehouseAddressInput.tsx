import { useEffect, useRef, useState } from "react";
import {
  resolveWarehouseAddress,
  searchWarehouseAddresses,
} from "@/lib/wholesaleApi";

export type WarehouseAddress = {
  country: string;
  address: string;
  postalCode: string;
  city: string;
  region: string;
  latitude: number | null;
  longitude: number | null;
  placeId: string | null;
  addressSource: "manual" | "suggestion";
};

type Suggestion = { id: string; label: string; country: string };

type Props = {
  value: WarehouseAddress;
  orange?: string;
  disabled?: boolean;
  t: (key: string, opts?: { defaultValue?: string }) => string;
  onChange: (value: WarehouseAddress) => void;
};

const normalize = (value: string) => value.trim().toUpperCase();

export function WarehouseAddressInput({
  value,
  orange = "#FF7900",
  disabled = false,
  t,
  onChange,
}: Props) {
  const [suggestions, setSuggestions] = useState<Suggestion[]>([]);
  const [loading, setLoading] = useState(false);
  const [resolving, setResolving] = useState(false);
  const [expanded, setExpanded] = useState(false);
  const [failed, setFailed] = useState(false);
  const revision = useRef(0);
  const latest = useRef(value);
  latest.current = value;

  useEffect(() => {
    revision.current++;
    setExpanded(false);
    setResolving(false);
    setSuggestions([]);
    setFailed(false);
  }, [value.country]);

  useEffect(() => {
    const query = value.address.trim();
    if (disabled || !expanded || !value.country || query.length < 3) {
      setSuggestions([]);
      setLoading(false);
      return;
    }
    const controller = new AbortController();
    let active = true;
    setLoading(true);
    setFailed(false);
    setSuggestions([]);
    const timer = window.setTimeout(async () => {
      try {
        const results = await searchWarehouseAddresses(query, value.country, controller.signal);
        if (!active) return;
        setSuggestions(
          results.filter((item) => normalize(item.country) === normalize(value.country)).slice(0, 5),
        );
      } catch {
        if (active && !controller.signal.aborted) {
          setSuggestions([]);
          setFailed(true);
        }
      } finally {
        if (active) setLoading(false);
      }
    }, 350);
    return () => {
      active = false;
      window.clearTimeout(timer);
      controller.abort();
    };
  }, [value.address, value.country, expanded, disabled]);

  async function selectAddress(item: Suggestion) {
    if (disabled) return;
    const requestId = ++revision.current;
    const country = value.country;
    setExpanded(false);
    setSuggestions([]);
    setResolving(true);
    setFailed(false);
    try {
      const details = await resolveWarehouseAddress(item.id, country);
      if (requestId !== revision.current || latest.current.country !== country) return;
      if (normalize(details.country) !== normalize(country)) throw new Error("COUNTRY_MISMATCH");
      onChange({
        ...latest.current,
        ...details,
        country,
        address: details.address || item.label,
        postalCode: details.postalCode || latest.current.postalCode,
        placeId: item.id,
        addressSource: "suggestion",
      });
    } catch {
      if (requestId === revision.current) setFailed(true);
    } finally {
      if (requestId === revision.current) setResolving(false);
    }
  }

  return (
    <div className="space-y-2" data-testid="wholesale-warehouse-address-input">
      <label className="text-xs font-semibold text-foreground">
        {t("wholesale.fullAddress", { defaultValue: "Full address" })} *
      </label>
      <div className="flex min-h-11 items-center rounded-xl border border-border bg-background px-3">
        <input
          value={value.address}
          disabled={disabled || !value.country}
          placeholder={t("wholesale.addressPlaceholder", { defaultValue: "Enter warehouse address" })}
          onChange={(e) => {
            revision.current++;
            setExpanded(true);
            onChange({
              ...value,
              address: e.target.value,
              city: "",
              region: "",
              latitude: null,
              longitude: null,
              placeId: null,
              addressSource: "manual",
            });
          }}
          maxLength={300}
          autoCorrect="off"
          className="h-11 w-full bg-transparent text-sm outline-none placeholder:text-[#4B5563] dark:placeholder:text-[#D1D5DB]"
          data-testid="wholesale-depot-address"
        />
        {(loading || resolving) && <span className="text-xs" style={{ color: orange }}>…</span>}
      </div>
      {expanded && suggestions.length > 0 ? (
        <div className="overflow-hidden rounded-xl border border-border bg-white" data-testid="wholesale-warehouse-address-suggestions">
          {suggestions.map((item) => (
            <button
              key={item.id}
              type="button"
              disabled={disabled}
              onClick={() => void selectAddress(item)}
              className="flex min-h-12 w-full items-center gap-2 border-b border-border/60 px-3 text-left text-sm"
            >
              <span style={{ color: orange }}>⌖</span>
              <span>{item.label}</span>
            </button>
          ))}
        </div>
      ) : null}
      {value.address.trim() && (expanded || failed || resolving) ? (
        <button
          type="button"
          className="min-h-11 text-xs font-semibold"
          style={{ color: orange }}
          onClick={() => {
            revision.current++;
            setExpanded(false);
            setSuggestions([]);
            setFailed(false);
            onChange({
              ...value,
              placeId: null,
              latitude: null,
              longitude: null,
              addressSource: "manual",
            });
          }}
        >
          {t("wholesale.useEnteredAddress", { defaultValue: "Use this address" })}
        </button>
      ) : null}
      {failed ? (
        <p className="text-xs text-muted-foreground">
          {t("wholesale.manualAddressAvailable", {
            defaultValue: "You can enter your address manually.",
          })}
        </p>
      ) : null}
      <label className="text-xs font-semibold text-foreground">
        {t("wholesale.postalCode", { defaultValue: "Postal code" })}
      </label>
      <input
        value={value.postalCode}
        disabled={disabled}
        placeholder={t("wholesale.postalCodePlaceholder", { defaultValue: "Enter postal code" })}
        onChange={(e) => {
          revision.current++;
          onChange({
            ...value,
            postalCode: e.target.value,
            latitude: null,
            longitude: null,
            placeId: null,
            addressSource: "manual",
          });
        }}
        maxLength={20}
        className="h-11 w-full rounded-xl border border-border bg-background px-3 text-sm placeholder:text-[#4B5563] dark:placeholder:text-[#D1D5DB]"
        data-testid="wholesale-depot-postal"
      />
      {value.addressSource === "suggestion" ? (
        <p className="text-xs text-muted-foreground">
          {[value.city, value.region].filter(Boolean).join(", ")}
        </p>
      ) : null}
    </div>
  );
}
