// The API returns English parent names. Slugs are stable across locales.
const labels: Record<string, [string, string, string]> = {
  appliances: ["Électroménager", "Aparèy kay", "Electrodomésticos"],
  "art-collectibles": ["Art et collections", "Atizay ak koleksyon", "Arte y colecciones"],
  "baby-kids": ["Bébé et enfants", "Tibebe ak timoun", "Bebés y niños"],
  "beauty-health": ["Beauté et santé", "Bote ak sante", "Belleza y salud"],
  "books-education": ["Livres et éducation", "Liv ak edikasyon", "Libros y educación"],
  electronics: ["Électronique", "Elektwonik", "Electrónica"],
  fashion: ["Mode", "Mòd", "Moda"],
  "food-agriculture": ["Alimentation et agriculture", "Manje ak agrikilti", "Alimentos y agricultura"],
  vehicles: ["Véhicules", "Machin", "Vehículos"],
  "real-estate": ["Immobilier", "Byen imobilye", "Bienes raíces"],
  shoes: ["Chaussures", "Soulye", "Calzado"],
  "home-furniture": ["Maison et mobilier", "Kay ak mèb", "Hogar y muebles"],
  "sports-outdoors": ["Sports et plein air", "Espò ak aktivite deyò", "Deportes y aire libre"],
  "tools-equipment": ["Outils et construction", "Zouti ak konstriksyon", "Herramientas y construcción"],
  "music-entertainment": ["Musique et loisirs", "Mizik ak amizman", "Música y entretenimiento"],
  "office-business": ["Bureau et entreprise", "Biwo ak biznis", "Oficina y negocios"],
  jobs: ["Emplois", "Travay", "Empleos"],
  services: ["Services", "Sèvis", "Servicios"],
  pets: ["Animaux", "Bèt", "Mascotas y animales"],
  gaming: ["Jeux vidéo", "Jwèt videyo", "Videojuegos"],
  travel: ["Voyages", "Vwayaj", "Viajes"],
  other: ["Autres", "Lòt", "Otros"],
};

export function marketCategoryLabel(category: { slug: string; name: string }, lang: string) {
  return labels[category.slug]?.[["fr", "ht", "es"].indexOf(lang)] ?? category.name;
}
