import { haversineKm, lookupCity } from "./deliveryPricing";

export function orderDistanceKm(input: {
  listingCity?: string | null;
  listingLat?: number | null;
  listingLng?: number | null;
  buyerCity?: string | null;
}): number | null {
  const buyer = input.buyerCity ? lookupCity(input.buyerCity) : null;
  if (!buyer) return null;
  const seller =
    input.listingLat != null && input.listingLng != null
      ? ([input.listingLat, input.listingLng] as [number, number])
      : input.listingCity
        ? lookupCity(input.listingCity)
        : null;
  if (!seller) return null;
  return Math.round(haversineKm(seller[0], seller[1], buyer[0], buyer[1]) * 10) / 10;
}
