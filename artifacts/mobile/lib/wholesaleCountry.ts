// The URL is a hint, never the source of authorization or the API country.
export function countryScope(token: string | null, profile: string | undefined, requested: string, superAdmin: boolean) {
  if (!token) return { kind: "guest" } as const;
  const country = profile?.trim();
  if (!country || country.toUpperCase() === "__ALL__") return { kind: "missing" } as const;
  // Expo Router already decoded the parameter. Do not decode it twice.
  if (requested && requested.toLowerCase() !== country.toLowerCase() && !superAdmin) {
    return { kind: "restricted" } as const;
  }
  return { kind: "catalog", country, token } as const;
}

const labels = {
  ht: {
    title: "Pwodwi pa peyi", guest: "Ale nan katalòg Angro a pou wè pwodwi ki disponib nan mache w la.",
    open: "Ouvri katalòg Angro a", missing: "Chwazi peyi kont ou anvan.",
    restricted: "Ou ka wè pwodwi peyi kont ou sèlman.", empty: "Pa gen pwodwi aktif pou peyi sa a.",
    failure: "Nou pa ka chaje pwodwi yo pou kounye a.",
  },
  fr: {
    title: "Produits par pays", guest: "Consultez le catalogue de gros pour voir les produits de votre marché.",
    open: "Ouvrir le catalogue de gros", missing: "Sélectionnez le pays de votre compte.",
    restricted: "Seuls les produits du pays de votre compte sont accessibles.", empty: "Aucun produit actif dans ce pays.",
    failure: "Impossible de charger les produits pour le moment.",
  },
  es: {
    title: "Productos por país", guest: "Consulta el catálogo mayorista para ver los productos de tu mercado.",
    open: "Abrir el catálogo mayorista", missing: "Selecciona el país de tu cuenta.",
    restricted: "Solo puedes ver productos del país de tu cuenta.", empty: "No hay productos activos en este país.",
    failure: "No se pueden cargar los productos en este momento.",
  },
  en: {
    title: "Products by country", guest: "Open the wholesale catalog to see products available in your market.",
    open: "Open wholesale catalog", missing: "Select your account country first.",
    restricted: "You can only view products from your account country.", empty: "No active products in this country.",
    failure: "Unable to load products right now.",
  },
};

export function countryCopy(lang: string) {
  return labels[lang === "ht" || lang === "fr" || lang === "es" ? lang : "en"];
}
