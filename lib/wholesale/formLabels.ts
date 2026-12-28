import { catalogText } from "./catalog";

// Field and option IDs remain unchanged on the wire. Order is English, Haitian Creole, French, Spanish.
const labels: Record<string, [string, string, string, string]> = {
  kitchen_equipment: ["Kitchen equipment", "Ekipman kwizin", "Équipement de cuisine", "Equipos de cocina"],
  disposables: ["Disposable supplies", "Atik jetab", "Fournitures jetables", "Artículos desechables"],
  spices_sauces: ["Spices and sauces", "Epis ak sòs", "Épices et sauces", "Especias y salsas"],
  catering: ["Catering", "Sèvis tretè", "Traiteur", "Catering"],
  productType: ["Product type", "Kalite pwodwi", "Type de produit", "Tipo de producto"],
  netWeightOrVolume: ["Net weight or volume", "Pwa nèt oswa volim", "Poids net ou volume", "Peso neto o volumen"],
  ingredients: ["Ingredients", "Engredyan", "Ingrédients", "Ingredientes"],
  expirationDate: ["Expiration date", "Dat ekspirasyon", "Date d’expiration", "Fecha de vencimiento"],
  storageRequirements: ["Storage conditions", "Kondisyon konsèvasyon", "Conditions de conservation", "Condiciones de almacenamiento"],
  packaging: ["Packaging", "Anbalaj", "Emballage", "Embalaje"],
  quantityPerCarton: ["Items per carton", "Atik pa katon", "Articles par carton", "Artículos por caja"],
  clothingType: ["Clothing type", "Kalite rad", "Type de vêtement", "Tipo de prenda"],
  color: ["Color", "Koulè", "Couleur", "Color"],
  colors: ["Colors", "Koulè", "Couleurs", "Colores"],
  compatibleVehicles: ["Compatible vehicles", "Machin ki konpatib", "Véhicules compatibles", "Vehículos compatibles"],
  dimensions: ["Dimensions", "Dimansyon", "Dimensions", "Dimensiones"],
  equipmentType: ["Equipment type", "Kalite ekipman", "Type d’équipement", "Tipo de equipo"],
  harvestWindow: ["Harvest period", "Peryòd rekòt", "Période de récolte", "Período de cosecha"],
  material: ["Material", "Materyèl", "Matière", "Material"],
  materialType: ["Material type", "Kalite materyèl", "Type de matériau", "Tipo de material"],
  measurementUnit: ["Unit of measure", "Inite mezi", "Unité de mesure", "Unidad de medida"],
  model: ["Model", "Modèl", "Modèle", "Modelo"],
  origin: ["Origin", "Orijin", "Origine", "Origen"],
  packSize: ["Pack size", "Gwosè pake", "Format du lot", "Tamaño del paquete"],
  packageQuantity: ["Number of packages", "Kantite pake", "Nombre de colis", "Número de paquetes"],
  packagingType: ["Packaging type", "Kalite anbalaj", "Type d’emballage", "Tipo de embalaje"],
  partType: ["Part type", "Kalite pyès", "Type de pièce", "Tipo de pieza"],
  powerRequirements: ["Power requirements", "Kouran ki nesesè", "Alimentation électrique", "Requisitos eléctricos"],
  produceType: ["Produce type", "Kalite pwodui agrikòl", "Type de produit agricole", "Tipo de producto agrícola"],
  quantityPerPackage: ["Items per package", "Atik pa pake", "Articles par colis", "Artículos por paquete"],
  regulatoryNotes: ["Regulatory information", "Enfòmasyon sou règleman", "Informations réglementaires", "Información normativa"],
  safetyCertifications: ["Safety certifications", "Sètifika sekirite", "Certifications de sécurité", "Certificaciones de seguridad"],
  sizes: ["Sizes", "Tay", "Tailles", "Tallas"],
  sterile: ["Sterile", "Esteril", "Stérile", "Estéril"],
  supplyType: ["Supply type", "Kalite founiti", "Type de fourniture", "Tipo de suministro"],
  targetAudience: ["Intended users", "Moun ki pral itilize l", "Public cible", "Público objetivo"],
  technicalSpecs: ["Specifications", "Espesifikasyon teknik", "Caractéristiques techniques", "Especificaciones técnicas"],
  volumeOrWeight: ["Volume or weight", "Volim oswa pwa", "Volume ou poids", "Volumen o peso"],
  warranty: ["Warranty", "Garanti", "Garantie", "Garantía"],
  weight: ["Weight", "Pwa", "Poids", "Peso"],
  accessories: ["Accessories", "Akseswa", "Accessoires", "Accesorios"],
  apparel: ["Clothing", "Rad", "Vêtements", "Ropa"],
  bath: ["Bath", "Beny", "Bain", "Baño"],
  canned_dry: ["Canned and dry goods", "Manje nan bwat ak manje sèk", "Conserves et produits secs", "Conservas y productos secos"],
  classroom: ["Classroom", "Sal klas", "Salle de classe", "Aula"],
  clinic: ["Clinic", "Klinik", "Clinique", "Clínica"],
  dairy: ["Dairy products", "Pwodwi letye", "Produits laitiers", "Lácteos"],
  feed: ["Animal feed", "Manje bèt", "Aliments pour animaux", "Alimento para animales"],
  filing: ["Filing", "Klasman", "Classement", "Archivo"],
  film: ["Wrapping film", "Fim anbalaj", "Film d’emballage", "Película de embalaje"],
  first_aid: ["First aid", "Premye swen", "Premiers secours", "Primeros auxilios"],
  food_packaging: ["Food packaging", "Anbalaj manje", "Emballage alimentaire", "Envases alimentarios"],
  footwear: ["Footwear", "Soulye", "Chaussures", "Calzado"],
  fragrance: ["Fragrances", "Pafen", "Parfums", "Fragancias"],
  fruits: ["Fruits", "Fwi", "Fruits", "Frutas"],
  hair: ["Hair care", "Swen cheve", "Soins capillaires", "Cuidado del cabello"],
  herbs: ["Herbs", "Fèy aromatik", "Herbes", "Hierbas"],
  home: ["Home", "Kay", "Maison", "Hogar"],
  hygiene: ["Hygiene", "Ijyèn", "Hygiène", "Higiene"],
  kids: ["Children", "Timoun", "Enfants", "Niños"],
  kitchen: ["Kitchen", "Kwizin", "Cuisine", "Cocina"],
  laundry: ["Laundry", "Lesiv", "Lessive", "Lavandería"],
  men: ["Men", "Gason", "Hommes", "Hombres"],
  oils: ["Oils", "Lwil", "Huiles", "Aceites"],
  oral: ["Oral care", "Swen bouch", "Hygiène buccale", "Cuidado bucal"],
  otc: ["Over the counter", "San preskripsyon", "Sans ordonnance", "Sin receta"],
  other: ["Other", "Lòt", "Autre", "Otro"],
  paper: ["Paper", "Papye", "Papier", "Papel"],
  piece: ["Piece", "Pyès", "Pièce", "Pieza"],
  ppe: ["Protective equipment", "Ekipman pwoteksyon", "Équipement de protection", "Equipo de protección"],
  printer: ["Printing", "Enpresyon", "Impression", "Impresión"],
  rice_grains: ["Rice and grains", "Diri ak sereyal", "Riz et céréales", "Arroz y cereales"],
  roots: ["Root vegetables", "Viv alimantè", "Légumes-racines", "Tubérculos"],
  skin: ["Skin care", "Swen po", "Soins de la peau", "Cuidado de la piel"],
  snacks: ["Snacks", "Ti goute", "Collations", "Aperitivos"],
  soft_drinks: ["Soft drinks", "Bwason gazez", "Sodas", "Refrescos"],
  surface: ["Surfaces", "Sifas", "Surfaces", "Superficies"],
  tape: ["Adhesive tape", "Tep adezif", "Ruban adhésif", "Cinta adhesiva"],
  uniforms: ["Uniforms", "Inifòm", "Uniformes", "Uniformes"],
  unisex: ["Unisex", "Pou tout moun", "Mixte", "Unisex"],
  vegetables: ["Vegetables", "Legim", "Légumes", "Verduras"],
  water: ["Water", "Dlo", "Eau", "Agua"],
  women: ["Women", "Fanm", "Femmes", "Mujeres"],
  workwear: ["Workwear", "Rad travay", "Vêtements de travail", "Ropa de trabajo"],
  writing: ["Writing", "Ekriti", "Écriture", "Escritura"],
};

export function wholesaleFormLabel(language: string, key: string): string | undefined {
  const normalized = key.replaceAll(".", "_");
  const categoryPrefix = "form_wholesale_publish_";
  if (normalized.startsWith(categoryPrefix)) {
    return catalogText(language)(normalized.slice(categoryPrefix.length).replaceAll("_", "-"));
  }
  const id = normalized.replace(/^form_(opt_)?/, "");
  if (Object.hasOwn(labels, id)) {
    const index = Math.max(0, ["en", "ht", "fr", "es"].indexOf(language.toLowerCase().split("-")[0]));
    return labels[id][index];
  }
  if (["kg", "ft", "lb", "m"].includes(id)) return id;
  if (["bag", "carton", "pallet"].includes(id)) return catalogText(language)(id);
  const text = catalogText(language)(id);
  return text === id ? undefined : text;
}
