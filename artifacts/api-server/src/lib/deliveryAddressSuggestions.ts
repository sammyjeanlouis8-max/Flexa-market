import { searchStreetAddresses } from "./geoPlaces";
import { normalizeWarehouseCountry, WAREHOUSE_COUNTRY_ISO } from "./wholesaleWarehouseValidation";

export function parseDeliveryAddressSearch(body: unknown) {
  if (!body || typeof body !== "object") return null;
  const { q, country, lang } = body as Record<string, unknown>;
  if (typeof q !== "string" || typeof country !== "string" || q.trim().length < 3 ||
      q.length > 160 || country.length > 80 || /[\r\n]/.test(q)) return null;
  const normalized = normalizeWarehouseCountry(country);
  const additional: Record<string, string> = { france: "FR", fr: "FR", spain: "ES", es: "ES", martinique: "MQ", mq: "MQ", guadeloupe: "GP", gp: "GP", cuba: "CU", cu: "CU" };
  const countryCode = normalized ? WAREHOUSE_COUNTRY_ISO[normalized] : additional[country.trim().toLowerCase()];
  if (!/^[A-Z]{2}$/.test(countryCode || "")) return null;
  return { q: q.trim(), country: country.trim(), countryCode,
    lang: typeof lang === "string" && /^(en|fr|es|pt|de|it|ht)$/.test(lang) ? lang : "en" };
}

export async function suggestDeliveryAddresses(input: NonNullable<ReturnType<typeof parseDeliveryAddressSearch>>) {
  const rows = await searchStreetAddresses(input);
  return rows.flatMap(row => {
    const a = row.streetAddress;
    if (!a) return [];
    return [{ id: row.id, label: [a.street, a.city, a.region, a.postalCode, input.country].filter(Boolean).join(", "),
      street: a.street, city: a.city, region: a.region, postalCode: a.postalCode, country: input.country }];
  });
}
