// Local navigation remains available even when the taxonomy request fails.
// Keep IDs stable. Prefer live translations, and never infer product availability.
const labels: Record<string, { ht: string; fr: string; es: string }> = {
  braking: { ht: "Fren", fr: "Freins", es: "Frenos" },
  suspension: { ht: "Sispansyon", fr: "Suspension", es: "Suspensión" },
  batteries: { ht: "Batri", fr: "Batteries", es: "Baterías" },
  lubricants: { ht: "Lwil ak grès", fr: "Lubrifiants", es: "Lubricantes" },
  tires: { ht: "Kawotchou ak wou", fr: "Pneus et roues", es: "Neumáticos y ruedas" },
  filters: { ht: "Filtè", fr: "Filtres", es: "Filtros" },
  lighting: { ht: "Limyè", fr: "Éclairage", es: "Iluminación" },
  electrical: { ht: "Pyès elektrik", fr: "Électricité", es: "Electricidad" },
  engine: { ht: "Pyès motè", fr: "Pièces moteur", es: "Piezas de motor" },
  accessories: { ht: "Akseswa", fr: "Accessoires", es: "Accesorios" },
  body: { ht: "Kawosri", fr: "Carrosserie", es: "Carrocería" },
  interior: { ht: "Anndan machin", fr: "Habitacle", es: "Interior" },
  tools: { ht: "Zouti", fr: "Outils", es: "Herramientas" },
  cooling: { ht: "Refwadisman", fr: "Refroidissement", es: "Refrigeración" },
  transmission: { ht: "Transmisyon", fr: "Transmission", es: "Transmisión" },
  exhaust: { ht: "Echapman", fr: "Échappement", es: "Escape" },
  steering: { ht: "Direksyon", fr: "Direction", es: "Dirección" },
  fuel: { ht: "Sistèm gaz", fr: "Carburant", es: "Combustible" },
  wipers: { ht: "Esui glas", fr: "Essuie-glaces", es: "Limpiaparabrisas" },
  other: { ht: "Lòt pyès", fr: "Autres pièces", es: "Otras piezas" },
};

type CategoryNames = { nameHt?: string | null; nameEs?: string | null; nameFr?: string | null; nameEn?: string | null };
export function categoryName(cat: CategoryNames | undefined, slug: string, lang: string, english: string): string {
  const fallback = labels[slug];
  if (lang === "ht") return cat?.nameHt?.trim() || fallback?.ht || cat?.nameEn || english;
  if (lang === "fr") return cat?.nameFr?.trim() || fallback?.fr || cat?.nameEn || english;
  if (lang === "es") return cat?.nameEs?.trim() || fallback?.es || cat?.nameEn || english;
  return english === slug ? cat?.nameEn || english : english;
}
