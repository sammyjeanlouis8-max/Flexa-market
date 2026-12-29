export type DeliveryAddressSuggestion = {
  id: string;
  label: string;
  street: string;
  city: string;
  region: string;
  postalCode: string;
  country: string;
};

export function addressSuggestionResults(raw: unknown, country: string): DeliveryAddressSuggestion[] {
  if (!raw || typeof raw !== "object" || !Array.isArray((raw as { results?: unknown }).results)) return [];
  return ((raw as { results: unknown[] }).results).filter((item): item is DeliveryAddressSuggestion => {
    if (!item || typeof item !== "object") return false;
    const a = item as Record<string, unknown>;
    return ["id", "label", "street", "city", "region", "postalCode", "country"].every(key => typeof a[key] === "string")
      && a.country === country.trim() && !!String(a.street).trim() && !!String(a.city).trim();
  }).slice(0, 5);
}

export async function fetchDeliveryAddressSuggestions({
  apiBase, token, street, country, signal, lang,
}: { apiBase: string; token: string; street: string; country: string; signal: AbortSignal; lang?: string }) {
  const q = street.trim();
  if (q.length < 3 || !country.trim() || !token) return [];
  const res = await fetch(apiBase + "/me/addresses/suggestions", {
    method: "POST", headers: { "Content-Type": "application/json", Authorization: "Bearer " + token },
    body: JSON.stringify({ q, country, lang }), signal,
  });
  if (!res.ok) throw new Error("ADDRESS_SEARCH_UNAVAILABLE");
  return addressSuggestionResults(await res.json(), country);
}

/** Compare the legacy market aliases without rewriting a delivery address. */
export function sameCheckoutCountry(a: unknown, b: unknown): boolean {
  const key = (v: unknown) => {
    const folded = typeof v === "string" ? v.trim().normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase() : "";
    const aliases: Record<string,string> = { ht:"haiti", us:"usa", "united states":"usa", "united states of america":"usa", do:"dominican republic", "republique dominicaine":"dominican republic", ca:"canada", gb:"united kingdom", uk:"united kingdom", fr:"france" };
    return aliases[folded] || folded;
  };
  return !!key(a) && key(a) === key(b);
}
