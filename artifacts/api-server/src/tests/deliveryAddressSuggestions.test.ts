import { afterEach, describe, expect, it, vi } from "vitest";
import { parseDeliveryAddressSearch, suggestDeliveryAddresses } from "../lib/deliveryAddressSuggestions";
import { addressSuggestionResults, fetchDeliveryAddressSuggestions } from "../../../../lib/marketplace-policy/delivery-address-suggestions";

const input = (country: string) => parseDeliveryAddressSearch({ q: "100 Main", country })!;
const response = (value: unknown) => new Response(JSON.stringify(value), { status: 200 });
let fixtureId = 0;
const photon = (countrycode: string, street?: string, extra: Record<string, unknown> = {}) => ({
  properties: { osm_type: "W", osm_id: ++fixtureId, countrycode, country: countrycode === "US" ? "United States" : "Haiti",
    city: "Fixture City", state: "Florida", ...(street ? { street, housenumber: "100", postcode: "33333" } : {}), ...extra },
});
afterEach(() => { vi.unstubAllGlobals(); vi.unstubAllEnvs(); });
function noGoogle() { vi.stubEnv("GOOGLE_PLACES_API_KEY", ""); vi.stubEnv("GOOGLE_MAPS_API_KEY", ""); }
describe("delivery street suggestions", () => {
  it.each([["USA","US"], ["United States","US"], ["Haiti","HT"], ["Dominican Republic","DO"], ["Canada","CA"], ["France","FR"], ["Mexico","MX"], ["Brazil","BR"]])("normalizes %s", (country, code) => {
    expect(input(country).countryCode).toBe(code);
  });
  it.each([{}, { q:"ab", country:"USA" }, { q:"Main", country:"ZZ" }, { q:"Main", country:"invalid" }, { q:"Main\nStreet", country:"USA" }])("rejects invalid query %j", body => {
    expect(parseDeliveryAddressSearch(body)).toBeNull();
  });
  it("filters wrong country, missing country and city-only Photon results", async () => {
    noGoogle();
    const fetcher = vi.fn().mockResolvedValue(response({ features: [photon("US","Main St"), photon("HT","Main St"), photon("","Main St"), photon("US"), photon("US","Main St")] }));
    vi.stubGlobal("fetch", fetcher);
    expect(await suggestDeliveryAddresses(input("USA"))).toEqual([expect.objectContaining({ street:"100 Main St", city:"Fixture City", region:"Florida", postalCode:"33333", country:"USA" })]);
    expect(fetcher).toHaveBeenCalledTimes(1);
  });
  it("never promotes Haiti city index to street suggestion; permits manual entry offline", async () => {
    noGoogle(); vi.stubGlobal("fetch", vi.fn().mockRejectedValue(new Error("offline")));
    expect(await suggestDeliveryAddresses(input("Haiti"))).toEqual([]);
  });
  it("maps real Haiti street with missing postal code", async () => {
    noGoogle(); vi.stubGlobal("fetch", vi.fn().mockResolvedValue(response({ features: [photon("HT", "Rue Exemple", { city: "Delmas", state: "Ouest", postcode: undefined })] })));
    expect(await suggestDeliveryAddresses(input("Haiti"))).toEqual([expect.objectContaining({ street: "100 Rue Exemple", city:"Delmas", postalCode:"" })]);
  });
  it("requires actual Google country component and structured route/city", async () => {
    vi.stubEnv("GOOGLE_PLACES_API_KEY","test-key");
    const details = (code?: string) => ({ result: { address_components: [
      { types:["street_number"], long_name:"100" }, { types:["route"], long_name:"Main St" },
      { types:["locality"], long_name:"Fixture City" }, { types:["administrative_area_level_1"], long_name:"Florida" },
      { types:["postal_code"], long_name:"33333" }, ...(code ? [{ types:["country"], long_name: "United States", short_name:code }] : []),
    ] } });
    const f = vi.fn(async (url: string) => {
      if (url.includes("/autocomplete/")) return response({ status:"OK", predictions:["valid","unconfirmed","foreign"].map(place_id => ({ place_id, description: "Main St" })) });
      if (url.includes("place_id=valid")) return response(details("US"));
      if (url.includes("place_id=unconfirmed")) return response(details());
      if (url.includes("place_id=foreign")) return response(details("CA"));
      return response({ features:[] });
    });
    vi.stubGlobal("fetch", f);
    expect(await suggestDeliveryAddresses(input("USA"))).toEqual([expect.objectContaining({ id:"google:valid", street:"100 Main St", country:"USA" })]);
  });
  it("drops malformed and stale-country client results", () => {
    const row = { id:"a", label:"Main", street:"Main", city:"City", region:"State", postalCode:"", country:"USA" };
    expect(addressSuggestionResults({ results:[row, { ...row, country:"Haiti" }, { ...row, city:"" }, null] }, "USA")).toEqual([row]);
  });
  it("sends authenticated POST with AbortSignal; no query PII in URL", async () => {
    const f = vi.fn().mockResolvedValue(response({ results:[] }));
    vi.stubGlobal("fetch",f);
    const ctrl = new AbortController();
    await fetchDeliveryAddressSuggestions({ apiBase:"/api", token:"token", street:"Main", country:"USA", signal:ctrl.signal });
    expect(f).toHaveBeenCalledWith("/api/me/addresses/suggestions", expect.objectContaining({ method:"POST", signal:ctrl.signal, headers:expect.objectContaining({Authorization:"Bearer token"}) }));
  });
});
