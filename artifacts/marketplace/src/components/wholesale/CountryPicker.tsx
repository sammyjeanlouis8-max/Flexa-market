import { useEffect, useMemo, useState } from "react";
import { COUNTRY_FLAGS, SUPPORTED_COUNTRIES } from "@/lib/countries";

const WAREHOUSE_COUNTRY_ISO: Record<string, string> = {
  Haiti: "HT",
  USA: "US",
  "Dominican Republic": "DO",
  Canada: "CA",
  Mexico: "MX",
  Brazil: "BR",
  Chile: "CL",
  "United Kingdom": "GB",
  Germany: "DE",
  "South Africa": "ZA",
  India: "IN",
  Philippines: "PH",
  Australia: "AU",
  Jamaica: "JM",
  Italy: "IT",
  Netherlands: "NL",
  Belgium: "BE",
  Switzerland: "CH",
  Portugal: "PT",
  Sweden: "SE",
  Norway: "NO",
  "United Arab Emirates": "AE",
  "Saudi Arabia": "SA",
  Japan: "JP",
  "South Korea": "KR",
  Kenya: "KE",
  Ghana: "GH",
  Bahamas: "BS",
  "Trinidad and Tobago": "TT",
  Barbados: "BB",
  "Puerto Rico": "PR",
};

function countryFlag(code: string, fallbackName: string): string {
  const normalized = code.toUpperCase();
  if (/^[A-Z]{2}$/.test(normalized)) {
    return String.fromCodePoint(
      ...Array.from(normalized).map((char) => 127397 + char.charCodeAt(0)),
    );
  }
  return COUNTRY_FLAGS[fallbackName] || "🌐";
}

function normalize(value: string): string {
  return value
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .trim();
}

function countryNameKey(value: string): string {
  return `country_${value.replace(/[^A-Za-z0-9]+/g, "_")}`;
}

type Props = {
  value: string;
  onChange: (value: string) => void;
  disabled?: boolean;
  t: (key: string, opts?: { defaultValue?: string }) => string;
  orange?: string;
};

export function CountryPicker({
  value,
  onChange,
  disabled = false,
  t,
  orange = "#FF7900",
}: Props) {
  const [visible, setVisible] = useState(false);
  const [search, setSearch] = useState("");

  const countries = useMemo(
    () =>
      SUPPORTED_COUNTRIES.map((name) => ({
        code: WAREHOUSE_COUNTRY_ISO[name] || "",
        name: t(`wholesale.${countryNameKey(name)}`, { defaultValue: name }),
        value: name,
      })),
    [t],
  );

  const selected = countries.find((country) => country.value === value);

  const filtered = useMemo(() => {
    const query = normalize(search);
    return countries.filter((country) =>
      normalize(`${country.name} ${country.code} ${country.value}`).includes(query),
    );
  }, [countries, search]);

  function close() {
    setVisible(false);
    setSearch("");
  }

  useEffect(() => {
    if (!visible) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") close();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [visible]);

  return (
    <div className="relative" data-testid="wholesale-warehouse-country-picker">
      <label className="text-xs font-semibold text-foreground">
        {t("wholesale.country")} *
      </label>
      <button
        type="button"
        disabled={disabled}
        aria-haspopup="listbox"
        aria-expanded={visible}
        aria-label={t("wholesale.selectCountry", { defaultValue: "Select a country" })}
        onClick={() => setVisible(true)}
        className="mt-1 flex h-12 w-full items-center gap-2 rounded-[10px] border border-[#DDDDDD] bg-white px-3 text-left text-sm disabled:opacity-50"
        data-testid="wholesale-warehouse-country-selector"
      >
        <span className="text-xl">{selected ? countryFlag(selected.code, selected.value) : "🌐"}</span>
        <span className={`flex-1 truncate ${selected ? "text-foreground" : "text-muted-foreground"}`}>
          {selected?.name ?? t("wholesale.selectCountry", { defaultValue: "Select a country" })}
        </span>
        <span className="text-muted-foreground">⌄</span>
      </button>

      {visible ? (
        <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/35 sm:items-center">
          <button
            type="button"
            className="absolute inset-0"
            aria-label={t("wholesale.close", { defaultValue: "Close" })}
            onClick={close}
          />
          <div className="relative z-10 flex h-[72%] w-full max-w-[540px] flex-col overflow-hidden rounded-t-[22px] bg-white sm:h-[min(72vh,640px)] sm:rounded-[22px]">
            <div className="mx-auto mt-2 h-1 w-9 rounded bg-[#DDDDDD]" />
            <div className="flex items-center justify-between px-4 py-2">
              <p className="text-[17px] font-bold text-[#222222]">
                {t("wholesale.selectCountry", { defaultValue: "Select a country" })}
              </p>
              <button
                type="button"
                onClick={close}
                className="flex h-12 w-12 items-center justify-center text-2xl text-[#666666]"
                aria-label={t("wholesale.close", { defaultValue: "Close" })}
              >
                ×
              </button>
            </div>
            <div className="mx-4 mb-2 flex min-h-11 items-center gap-2 rounded-[10px] bg-[#F5F5F5] px-3">
              <span className="text-[#777777]">⌕</span>
              <input
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder={t("wholesale.searchCountry", { defaultValue: "Search countries..." })}
                className="h-11 flex-1 bg-transparent text-sm outline-none placeholder:text-[#4B5563] dark:placeholder:text-[#D1D5DB]"
                autoCorrect="off"
                autoCapitalize="none"
                data-testid="wholesale-warehouse-country-search"
              />
              {search ? (
                <button type="button" onClick={() => setSearch("")} className="text-xl text-[#666666]">
                  ×
                </button>
              ) : null}
            </div>
            <div className="min-h-0 flex-1 overflow-y-auto" role="listbox">
              {filtered.length === 0 ? (
                <p className="p-6 text-center text-sm text-[#888888]">
                  {t("wholesale.noCountryFound", { defaultValue: "No country found" })}
                </p>
              ) : (
                filtered.map((item) => {
                  const active = item.value === value;
                  return (
                    <button
                      key={item.value}
                      type="button"
                      role="option"
                      aria-selected={active}
                      onClick={() => {
                        onChange(item.value);
                        close();
                      }}
                      className="flex min-h-[50px] w-full items-center gap-3 border-b border-[#EEEEEE] px-[18px] text-left"
                      style={active ? { backgroundColor: "#FFF3E8" } : undefined}
                      data-testid={`wholesale-warehouse-country-${item.code || item.value}`}
                    >
                      <span className="text-xl">{countryFlag(item.code, item.value)}</span>
                      <span
                        className="flex-1 text-sm"
                        style={active ? { color: orange, fontWeight: 600 } : undefined}
                      >
                        {item.name}
                      </span>
                      {active ? <span style={{ color: orange }}>✓</span> : null}
                    </button>
                  );
                })
              )}
            </div>
          </div>
        </div>
      ) : null}
    </div>
  );
}
