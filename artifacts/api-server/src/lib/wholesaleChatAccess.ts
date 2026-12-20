import { getRole, isAdminAccessSuspended } from "../middlewares/auth";
import { catalogCountries, matchesCatalogCountry } from "./catalogScope";
import { isWarehouseBuyerVisible, normalizeWholesaleCountry } from "./wholesaleCountry";

type Viewer = NonNullable<Parameters<typeof isAdminAccessSuspended>[0]>;
type Listing = Parameters<typeof isWarehouseBuyerVisible>[0];

export function wholesaleChatScope(user: Viewer) {
  const role = getRole(user);
  if (role === "superadmin") return { role, countries: null } as const;
  if (role === "admin" && !isAdminAccessSuspended(user)) {
    return { role, countries: catalogCountries(user) } as const;
  }
  return { role: "buyer", country: normalizeWholesaleCountry(user.country) } as const;
}

// Ownership and seller identity are checked separately for every role.
export function wholesaleChatDenial(
  user: Viewer,
  listing: {
    product: Listing["product"] & { status: string; reviewStatus: string };
    warehouse: Listing["warehouse"];
  },
) {
  const scope = wholesaleChatScope(user);
  if (scope.role === "superadmin") return null;
  const { product, warehouse } = listing;
  if (scope.role === "admin") {
    if (!matchesCatalogCountry(scope.countries, product.country)) {
      return { status: 403, error: "Forbidden" };
    }
    if (product.status !== "active" || product.reviewStatus !== "approved") {
      return { status: 404, error: "Product not found" };
    }
  }
  // Use the listing's authorized country, never a country supplied by the chat client.
  const buyerCountry = scope.role === "admin" ? product.country : scope.country;
  if (!buyerCountry || !isWarehouseBuyerVisible({ warehouse, product, buyerCountry })) {
    return {
      status: 400,
      error: "Chat blocked: product must be in your account country with an active verified warehouse",
    };
  }
  return null;
}
