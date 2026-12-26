import { COUNTRY_FLAGS } from "@/lib/countries";
import {
  beautyCountryLabel,
  beautyCountryValue,
  beautySelectableCountries,
  canBrowseAllBeautyCountries,
} from "@/lib/beautyBrowseCountry";
import type { ScopeUser } from "@/lib/adminCountryAccess";

export function BeautyCountryChips({
  user,
  value,
  onChange,
}: {
  user: ScopeUser;
  value: string;
  onChange: (country: string) => void;
}) {
  if (!canBrowseAllBeautyCountries(user)) return null;
  const countries = beautySelectableCountries(user);
  const allOn = value === "__ALL__";

  return (
    <div className="flex flex-wrap gap-2" data-testid="beauty-country-chips">
      <button
        type="button"
        data-testid="beauty-country-all"
        onClick={() => onChange("__ALL__")}
        className={`inline-flex shrink-0 items-center gap-1.5 rounded-full px-3 py-2 text-[13px] font-bold ${
          allOn ? "bg-[#00583B] text-white" : "bg-white text-[#171717] shadow-sm"
        }`}
      >
        <span aria-hidden>🌍</span>
        All
      </button>
      {countries.map((country) => {
        const stored = beautyCountryValue(country);
        const on = !allOn && (value === country || value === stored || (country === "United States" && value === "USA"));
        return (
          <button
            key={country}
            type="button"
            data-testid={`beauty-country-${country.replace(/\s+/g, "-").toLowerCase()}`}
            onClick={() => onChange(stored === "USA" ? "USA" : country)}
            className={`inline-flex shrink-0 items-center gap-1.5 rounded-full px-3 py-2 text-[13px] font-bold ${
              on ? "bg-[#00583B] text-white" : "bg-white text-[#171717] shadow-sm"
            }`}
          >
            <span aria-hidden>{COUNTRY_FLAGS[country] || COUNTRY_FLAGS[stored] || ""}</span>
            {beautyCountryLabel(country)}
          </button>
        );
      })}
    </div>
  );
}
