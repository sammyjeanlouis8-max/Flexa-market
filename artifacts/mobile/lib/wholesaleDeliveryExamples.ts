/**
 * Quote-form delivery address placeholders keyed by depot country.
 * Buyers see an example that matches the warehouse country, not a fixed Haiti sample.
 */

export type WholesaleExampleLang = "en" | "fr" | "ht" | "es";

const PREFIX: Record<WholesaleExampleLang, string> = {
  en: "e.g.",
  fr: "ex.",
  ht: "ekzanp:",
  es: "ej.",
};

const EXAMPLES_BY_COUNTRY: Record<string, string> = {
  haiti: "Delmas 33, Port-au-Prince",
  "dominican republic": "Av. Winston Churchill, Santo Domingo",
  usa: "125 Main St, Miami FL",
  "united states": "125 Main St, Miami FL",
  canada: "100 Queen St W, Toronto",
  mexico: "Av. Reforma 222, Ciudad de México",
  brazil: "Av. Paulista 1000, São Paulo",
  chile: "Av. Providencia 1200, Santiago",
  "united kingdom": "10 Downing Street area, London",
  germany: "Friedrichstraße 50, Berlin",
  france: "12 Rue de Rivoli, Paris",
  italy: "Via del Corso 100, Roma",
  spain: "Gran Vía 28, Madrid",
  netherlands: "Damrak 1, Amsterdam",
  belgium: "Rue Neuve 10, Bruxelles",
  switzerland: "Bahnhofstrasse 20, Zürich",
  portugal: "Av. da Liberdade 100, Lisboa",
  jamaica: "Half Way Tree, Kingston",
  "puerto rico": "Calle Fortaleza, San Juan",
  bahamas: "Bay Street, Nassau",
  "trinidad and tobago": "Independence Square, Port of Spain",
  barbados: "Broad Street, Bridgetown",
  "south africa": "Long Street, Cape Town",
  kenya: "Kimathi Street, Nairobi",
  ghana: "Oxford Street, Accra",
  india: "Connaught Place, New Delhi",
  philippines: "Ayala Avenue, Makati",
  australia: "George Street, Sydney",
  japan: "Shibuya Crossing area, Tokyo",
  "south korea": "Gangnam-daero, Seoul",
  "united arab emirates": "Sheikh Zayed Road, Dubai",
  "saudi arabia": "Olaya Street, Riyadh",
};

function canonCountry(value: string | null | undefined): string {
  const raw = String(value ?? "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .trim()
    .toLowerCase();
  if (!raw) return "";
  if (raw === "haiti" || raw === "ht") return "haiti";
  if (
    ["do", "dom", "dominican republic", "republique dominicaine", "republica dominicana", "dominicana"].includes(
      raw,
    )
  ) {
    return "dominican republic";
  }
  if (["us", "usa", "united states", "united states of america"].includes(raw)) return "usa";
  if (["uk", "gb", "united kingdom"].includes(raw)) return "united kingdom";
  return raw;
}

export function wholesaleDeliveryLocationExample(opts: {
  country?: string | null;
  city?: string | null;
  lang?: WholesaleExampleLang | string | null;
}): string {
  const langRaw = String(opts.lang || "en").toLowerCase();
  const lang: WholesaleExampleLang =
    langRaw === "fr" || langRaw === "ht" || langRaw === "es" ? langRaw : "en";
  const prefix = PREFIX[lang];
  const key = canonCountry(opts.country);
  const known = key ? EXAMPLES_BY_COUNTRY[key] : undefined;
  if (known) return `${prefix} ${known}`;

  const city = String(opts.city ?? "").trim();
  const country = String(opts.country ?? "").trim();
  if (city && country) return `${prefix} ${city}, ${country}`;
  if (city) return `${prefix} ${city}`;
  if (country) {
    const generic =
      lang === "fr"
        ? `centre-ville, ${country}`
        : lang === "ht"
          ? `santvil, ${country}`
          : lang === "es"
            ? `centro, ${country}`
            : `city center, ${country}`;
    return `${prefix} ${generic}`;
  }
  return lang === "fr"
    ? "ex. Ville / adresse"
    : lang === "ht"
      ? "ekzanp: Vil / adrès"
      : lang === "es"
        ? "ej. Ciudad / dirección"
        : "e.g. City / address";
}
