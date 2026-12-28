import { SUPPORTED_COUNTRIES } from "@/lib/countries";

export type WarehouseCountryOption = {
  code: string;
  name: string;
  value: string;
};

/** ISO alpha-2 codes for the existing supported country catalog. */
export const WAREHOUSE_COUNTRY_ISO: Record<string, string> = {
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

export function countryFlag(code: string): string {
  const normalized = code.toUpperCase();
  if (!/^[A-Z]{2}$/.test(normalized)) {
    return "🌐";
  }
  return String.fromCodePoint(
    ...Array.from(normalized).map((char) => 127397 + char.charCodeAt(0)),
  );
}

export function normalizeCountryQuery(value: string): string {
  return value
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .trim();
}

export function warehouseCountryNameKey(value: string): string {
  return `wholesale_country_${value.replace(/[^A-Za-z0-9]+/g, "_")}`;
}

export function warehouseCountryCatalog(
  translate?: (key: string) => string,
): WarehouseCountryOption[] {
  return SUPPORTED_COUNTRIES.map((value) => {
    const key = warehouseCountryNameKey(value);
    const translated = translate?.(key);
    const name =
      translated && translated !== key && translated.length > 0 ? translated : value;
    return {
      code: WAREHOUSE_COUNTRY_ISO[value] || "",
      name,
      value,
    };
  });
}

export function filterWarehouseCountries(
  countries: WarehouseCountryOption[],
  search: string,
): WarehouseCountryOption[] {
  const query = normalizeCountryQuery(search);
  if (!query) return countries;
  return countries.filter((country) =>
    normalizeCountryQuery(`${country.name} ${country.code} ${country.value}`).includes(query),
  );
}
