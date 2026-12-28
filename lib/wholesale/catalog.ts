const strings = {
  bag: ["bag", "sak", "sac", "saco"],
  carton: ["carton", "katon", "carton", "cartón"],
  dozen: ["dozen", "douzèn", "douzaine", "docena"],
  box: ["box", "bwat", "boîte", "caja"],
  bundle: ["bundle", "pake", "lot", "paquete"],
  case: ["case", "kès", "caisse", "caja"],
  pallet: ["pallet", "palèt", "palette", "palé"],
  bulk: ["bulk", "an gwo", "vrac", "a granel"],
  custom: ["package", "pake", "colis", "paquete"],
  quantities: [
    "Enter whole package counts, a minimum of at least two, and the actual stock.",
    "Antre kantite antye, yon minimòm omwen de ak estòk reyèl la.",
    "Indiquez des quantités entières, un minimum de deux et le stock réel.",
    "Indica cantidades enteras, un mínimo de dos y el stock real.",
  ],
  tiers: [
    "Use increasing quantities and decreasing prices for discounts.",
    "Ogmante kantite yo epi bese pri yo pou rabè yo.",
    "Augmentez les quantités et diminuez les prix pour les remises.",
    "Aumenta las cantidades y reduce los precios para los descuentos.",
  ],
  localDraft: [
    "Saved on this device. Complete pricing and quantities to sync.",
    "Sove sou aparèy sa a. Ranpli pri ak kantite pou senkronize.",
    "Enregistré sur cet appareil. Complétez le prix et les quantités pour synchroniser.",
    "Guardado en este dispositivo. Completa el precio y las cantidades para sincronizar.",
  ],
  goBack: ["Back", "Retounen", "Retour", "Volver"],
  prevPhoto: ["Previous image", "Imaj anvan an", "Image précédente", "Imagen anterior"],
  nextPhoto: ["Next image", "Imaj apre a", "Image suivante", "Imagen siguiente"],
  magnify: ["Zoom in", "Agrandi", "Agrandir", "Ampliar"],
  shrink: ["Zoom out", "Redui", "Réduire", "Reducir"],
  zoom: ["Full screen", "Tout ekran", "Plein écran", "Pantalla completa"],
  close: ["Close", "Fèmen", "Fermer", "Cerrar"],
  app: ["Open in Flexa", "Louvri nan Flexa", "Ouvrir dans Flexa", "Abrir en Flexa"],
  copyLink: ["Copy share link", "Kopye lyen an", "Copier le lien", "Copiar enlace"],
  categories: ["All categories", "Tout kategori", "Toutes les catégories", "Todas las categorías"],
  deals: ["Wholesale deals", "Òf an gwo", "Offres de gros", "Ofertas al por mayor"],
  suppliers: ["Suppliers", "Founisè", "Fournisseurs", "Proveedores"],
  map: ["Map", "Kat", "Carte", "Mapa"],
  recent: ["Recent", "Resan", "Récents", "Recientes"],
  requests: ["Bulk requests", "Demann an gwo", "Demandes en gros", "Solicitudes al por mayor"],
  country: ["Country", "Peyi", "Pays", "País"],
  formal: [
    "Detailed quote request",
    "Demann devis detaye",
    "Demande de devis détaillée",
    "Solicitud de cotización detallada",
  ],
  offline: [
    "You’re offline. Check your connection.",
    "Ou pa konekte. Tcheke entènèt ou.",
    "Hors ligne. Vérifiez votre connexion.",
    "Sin conexión. Comprueba tu red.",
  ],
  pickup: ["Warehouse pickup", "Retire nan depo", "Retrait au dépôt", "Recogida en almacén"],
  delivery: ["Local delivery", "Livrezon lokal", "Livraison locale", "Entrega local"],
  pieces: ["items", "atik", "articles", "artículos"],
  homeHeadline: ["Buy in bulk", "Achte an gwo", "Achetez en gros", "Compra al por mayor"],
  offers: ["Wholesale offers", "Òf an gwo", "Offres en gros", "Ofertas al por mayor"],
  filters: ["Filters", "Filtè", "Filtres", "Filtros"],
  minimum: ["Min.", "Min.", "Min.", "Mín."],
  store: ["View store", "Gade boutik", "Voir la boutique", "Ver tienda"],
  favorite: ["Favorite", "Favori", "Favori", "Favorito"],
  inStock: ["in stock", "an estòk", "en stock", "en stock"],
  minPrice: ["Min. price", "Pri min.", "Prix min.", "Precio mín."],
  maxPrice: ["Max. price", "Pri maks.", "Prix max.", "Precio máx."],
  maxMoq: ["Max. minimum order", "Minimòm maks.", "Commande min. max.", "Pedido mín. máx."],
  headline: [
    "Buy in bulk, direct from suppliers",
    "Achte an gwo dirèk nan men founisè",
    "Achetez en gros auprès des fournisseurs",
    "Compra al por mayor a proveedores",
  ],
  intro: [
    "Choose a quantity and request a quote in chat.",
    "Chwazi kantite a epi mande yon devis nan chat.",
    "Choisissez la quantité et demandez un devis dans le chat.",
    "Elige una cantidad y pide una cotización en el chat.",
  ],
  products: [
    "My wholesale products",
    "Pwodwi an gwo mwen yo",
    "Mes produits en gros",
    "Mis productos al por mayor",
  ],
  search: ["Search products", "Chèche pwodwi", "Rechercher un produit", "Buscar productos"],
  all: ["All", "Tout", "Tous", "Todos"],
  active: ["Published", "Pibliye", "Publiés", "Publicados"],
  hidden: ["Hidden", "Kache", "Masqués", "Ocultos"],
  draft: ["Drafts", "Bouyon", "Brouillons", "Borradores"],
  rejected: ["Rejected", "Rejte", "Refusés", "Rechazados"],
  review: ["Under review", "An revizyon", "En examen", "En revisión"],
  empty: ["Out of stock", "Estòk fini", "Rupture de stock", "Agotados"],
  stock: ["Stock", "Estòk", "Stock", "Existencias"],
  hide: ["Hide", "Kache", "Masquer", "Ocultar"],
  show: ["Unhide", "Montre", "Afficher", "Mostrar"],
  publish: ["Publish", "Pibliye", "Publier", "Publicar"],
  edit: ["Edit", "Modifye", "Modifier", "Editar"],
  remove: ["Delete", "Efase", "Supprimer", "Eliminar"],
  confirm: [
    "Archive this listing and remove it from search?",
    "Achive pwodwi sa a epi retire l nan rechèch?",
    "Archiver cette annonce et la retirer des recherches ?",
    "¿Archivar este anuncio y quitarlo de las búsquedas?",
  ],
  cancel: ["Cancel", "Anile", "Annuler", "Cancelar"],
  failed: [
    "Unable to complete this action. Try again.",
    "Aksyon an echwe. Eseye ankò.",
    "Action impossible. Réessayez.",
    "No se pudo completar la acción. Inténtalo de nuevo.",
  ],
  retry: ["Retry", "Eseye ankò", "Réessayer", "Reintentar"],
  none: [
    "No matching products",
    "Pa gen pwodwi ki koresponn",
    "Aucun produit correspondant",
    "Sin productos coincidentes",
  ],
  more: ["Show more", "Gade plis", "Voir plus", "Ver más"],
  less: ["Show less", "Gade mwens", "Voir moins", "Ver menos"],
  quote: [
    "Request quote in chat",
    "Mande devis nan chat",
    "Demander un devis dans le chat",
    "Pedir cotización en el chat",
  ],
  unavailable: [
    "Insufficient stock for the minimum order",
    "Pa gen ase estòk pou minimòm nan",
    "Stock insuffisant pour la commande minimale",
    "Stock insuficiente para el pedido mínimo",
  ],
  camera: ["Search by image", "Chèche ak foto", "Recherche par image", "Buscar por imagen"],
  clear: ["Clear search", "Efase rechèch", "Effacer la recherche", "Borrar búsqueda"],
  "food-beverages": ["Food & drinks", "Manje ak bwason", "Alimentation", "Alimentos y bebidas"],
  "agriculture-fresh": ["Fresh produce", "Pwodwi fre", "Produits frais", "Productos frescos"],
  "clothing-footwear": ["Clothing & shoes", "Rad ak soulye", "Mode et chaussures", "Ropa y calzado"],
  "beauty-personal-care": ["Beauty", "Bote", "Beauté", "Belleza"],
  "electronics-accessories": ["Electronics", "Elektwonik", "Électronique", "Electrónica"],
  "household-cleaning": ["Household", "Kay ak netwayaj", "Entretien", "Hogar"],
  "construction-hardware": ["Construction", "Konstriksyon", "Construction", "Construcción"],
  "automotive-parts": ["Auto parts", "Pyès machin", "Pièces auto", "Autopartes"],
  "industrial-equipment": ["Equipment", "Ekipman", "Équipements", "Equipos"],
  "packaging-supplies": ["Packaging", "Anbalaj", "Emballage", "Embalaje"],
  "office-school": ["Office & school", "Biwo ak lekòl", "Bureau et école", "Oficina y escuela"],
  "health-medical": ["Health", "Sante", "Santé", "Salud"],
  "restaurant-supplies": ["Restaurant supplies", "Materyèl restoran", "Restauration", "Restauración"],
};
export function catalogText(language: string) {
  const index = Math.max(0, ["en", "ht", "fr", "es"].indexOf(language.toLowerCase().split("-")[0]));
  return (key: string) => (Object.hasOwn(strings, key) ? strings[key as keyof typeof strings][index] : key);
}
export const filters = ["all", "active", "hidden", "draft", "review", "rejected", "empty"];
type Listing = {
  title: string;
  status: string;
  reviewStatus?: string | null;
  stockQuantity?: number | null;
  warehouseName?: string | null;
};
export function listingState(p: Listing) {
  if (p.reviewStatus === "rejected") return "rejected";
  if (p.status !== "active") return p.status;
  return p.reviewStatus === "under_review" ? "review" : "active";
}
export function matchesListing(p: Listing, query: string, filter: string) {
  return (
    p.status !== "archived" &&
    (filter === "all" || (filter === "empty" ? p.stockQuantity === 0 : listingState(p) === filter)) &&
    [p.title, p.warehouseName].some((value) => value?.toLowerCase().includes(query.trim().toLowerCase()))
  );
}
type Tier = { minQuantity: number; maxQuantity?: number | null; unitPrice: number };
export function discountBands(p: {
  minOrderQty: number;
  quantityIncrement?: number | null;
  stockQuantity?: number | null;
  stockVisible?: boolean;
  unitPrice: number;
  tiers?: Tier[];
}) {
  const min = Math.max(2, p.minOrderQty),
    step = Math.max(1, p.quantityIncrement || 1);
  const stock = p.stockVisible === false ? null : p.stockQuantity;
  const ordered = [...(p.tiers ?? [])].sort((a, b) => a.minQuantity - b.minQuantity);
  return ordered
    .flatMap((t, index) => {
      const start = min + Math.max(0, Math.ceil((t.minQuantity - min) / step)) * step;
      const cap = Math.min(
        t.maxQuantity ?? Infinity,
        stock ?? Infinity,
        (ordered[index + 1]?.minQuantity ?? Infinity) - 1,
      );
      const end = Number.isFinite(cap) ? min + Math.floor((cap - min) / step) * step : null;
      return start <= cap && t.unitPrice > 0 && t.unitPrice < p.unitPrice
        ? [{ ...t, minQuantity: start, maxQuantity: end }]
        : [];
    })
    .sort((a, b) => a.minQuantity - b.minQuantity);
}

export async function sellerListings<T extends { id: number; status: string }>(
  fetchPage: (params: { mine: true; limit: number; offset: number }) => Promise<T[]>,
) {
  const records = new Map<number, T>();
  const limit = 50;
  for (let offset = 0; ; offset += limit) {
    const page = await fetchPage({ mine: true, limit, offset });
    const before = records.size;
    for (const item of page) records.set(item.id, item);
    if (page.length < limit || records.size === before) break;
  }
  return Array.from(records.values()).filter((p) => p.status !== "archived");
}
