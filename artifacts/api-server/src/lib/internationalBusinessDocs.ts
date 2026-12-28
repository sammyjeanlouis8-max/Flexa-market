/**
 * Official international business document catalog (ISO country codes).
 * Labels are based on commonly issued official registrations — not invented brands.
 * Super Admin can edit via API; seeds only fill missing rows (ON CONFLICT DO NOTHING).
 */

export type IntlBusinessDocSeed = {
  countryCode: string;
  countryName: string;
  documentKey: string;
  officialName: string;
  nameEn: string;
  nameFr: string;
  nameHt: string;
  nameEs: string;
  explanationEn: string;
  explanationFr: string;
  explanationHt: string;
  explanationEs: string;
  sortOrder: number;
  notes?: string;
};

/** Fallback when a country has no configured official document types. */
export const GENERIC_OPTIONAL_BUSINESS_DOC: IntlBusinessDocSeed = {
  countryCode: "XX",
  countryName: "Other",
  documentKey: "business_registration",
  officialName: "Business Registration Document",
  nameEn: "Business Registration Document (Optional)",
  nameFr: "Document d’immatriculation commerciale (facultatif)",
  nameHt: "Dokiman enskripsyon biznis (opsyonèl)",
  nameEs: "Documento de registro mercantil (opcional)",
  explanationEn: "Upload an official business registration if you have one. Not required for Individual Sellers.",
  explanationFr: "Téléversez un justificatif officiel d’immatriculation si vous en avez un. Non obligatoire pour les vendeurs individuels.",
  explanationHt: "Telechaje yon dokiman ofisyèl enskripsyon biznis si ou genyen. Pa obligatwa pou vandè endividyèl.",
  explanationEs: "Sube un registro mercantil oficial si lo tienes. No es obligatorio para vendedores individuales.",
  sortOrder: 0,
  notes: "Fallback for unconfigured countries — never invent a local document name.",
};

/**
 * Seeded official (or widely recognized statutory) business registrations.
 * Sources: national company registries / tax authorities (DGI, SAT, Receita Federal,
 * Companies House, INPI/RNE, Cámara de Comercio, Corporations Canada, etc.).
 */
export const INTERNATIONAL_BUSINESS_DOC_SEEDS: IntlBusinessDocSeed[] = [
  {
    countryCode: "HT",
    countryName: "Haiti",
    documentKey: "patente",
    officialName: "Patente",
    nameEn: "Commercial Patent (Patente)",
    nameFr: "Patente commerciale",
    nameHt: "Patant komèsyal",
    nameEs: "Patente comercial",
    explanationEn: "Haitian commercial patent (Patente) issued for trading activity.",
    explanationFr: "Patente commerciale haïtienne délivrée pour l’activité commerciale.",
    explanationHt: "Patant komèsyal Ayiti bay pou aktivite komès.",
    explanationEs: "Patente comercial haitiana emitida para la actividad mercantil.",
    sortOrder: 1,
    notes: "Direction Générale des Impôts (DGI) — commercial patent.",
  },
  {
    countryCode: "US",
    countryName: "United States",
    documentKey: "llc_registration",
    officialName: "LLC Registration",
    nameEn: "LLC Registration",
    nameFr: "Enregistrement LLC",
    nameHt: "Enskripsyon LLC",
    nameEs: "Registro de LLC",
    explanationEn: "State LLC registration proof where the seller operates as a limited liability company.",
    explanationFr: "Preuve d’enregistrement LLC auprès de l’État lorsque le vendeur opère en société à responsabilité limitée.",
    explanationHt: "Prèv enskripsyon LLC nan eta a lè vandè a opere kòm LLC.",
    explanationEs: "Comprobante de registro de LLC ante el estado cuando el vendedor opera como sociedad de responsabilidad limitada.",
    sortOrder: 1,
    notes: "US requirements vary by state/locality. Individual Sellers are not required to form an LLC.",
  },
  {
    countryCode: "US",
    countryName: "United States",
    documentKey: "articles_of_organization",
    officialName: "Articles of Organization / Certificate of Formation",
    nameEn: "Articles of Organization / Certificate of Formation",
    nameFr: "Articles of Organization / Certificate of Formation",
    nameHt: "Articles of Organization / Certificate of Formation",
    nameEs: "Articles of Organization / Certificate of Formation",
    explanationEn: "State LLC formation filing (Articles of Organization or Certificate of Formation).",
    explanationFr: "Dépôt de constitution LLC auprès de l’État (Articles of Organization ou Certificate de Formation).",
    explanationHt: "Dosye fòmasyon LLC nan eta a (Articles of Organization oswa Certificate of Formation).",
    explanationEs: "Presentación estatal de constitución de LLC (Articles of Organization o Certificate of Formation).",
    sortOrder: 2,
  },
  {
    countryCode: "US",
    countryName: "United States",
    documentKey: "business_registration",
    officialName: "Business Registration",
    nameEn: "Business Registration",
    nameFr: "Enregistrement d’entreprise",
    nameHt: "Enskripsyon biznis",
    nameEs: "Registro de empresa",
    explanationEn: "State or local business registration certificate when available.",
    explanationFr: "Certificat d’enregistrement d’entreprise d’État ou local le cas échéant.",
    explanationHt: "Sètifika enskripsyon biznis eta oswa lokal lè li disponib.",
    explanationEs: "Certificado de registro de empresa estatal o local cuando esté disponible.",
    sortOrder: 3,
  },
  {
    countryCode: "US",
    countryName: "United States",
    documentKey: "business_license",
    officialName: "Business License",
    nameEn: "Business License",
    nameFr: "Licence commerciale",
    nameHt: "Lisans biznis",
    nameEs: "Licencia comercial",
    explanationEn: "State or local business license where required.",
    explanationFr: "Licence commerciale d’État ou locale le cas échéant.",
    explanationHt: "Lisans biznis eta oswa lokal kote sa obligatwa.",
    explanationEs: "Licencia comercial estatal o local cuando aplique.",
    sortOrder: 4,
    notes: "US requirements vary by state/locality.",
  },
  {
    countryCode: "DO",
    countryName: "Dominican Republic",
    documentKey: "registro_mercantil",
    officialName: "Registro Mercantil",
    nameEn: "Commercial Registry (Registro Mercantil)",
    nameFr: "Registre du commerce (Registro Mercantil)",
    nameHt: "Rejis komès (Registro Mercantil)",
    nameEs: "Registro Mercantil",
    explanationEn: "Registro Mercantil issued via the Cámara de Comercio y Producción.",
    explanationFr: "Registro Mercantil délivré via la Cámara de Comercio y Producción.",
    explanationHt: "Registro Mercantil ki soti nan Cámara de Comercio y Producción.",
    explanationEs: "Registro Mercantil emitido a través de la Cámara de Comercio y Producción.",
    sortOrder: 1,
  },
  {
    countryCode: "CA",
    countryName: "Canada",
    documentKey: "business_registration",
    officialName: "Business Registration / Certificate of Incorporation",
    nameEn: "Business Registration / Certificate of Incorporation",
    nameFr: "Enregistrement d’entreprise / Certificat de constitution",
    nameHt: "Enskripsyon biznis / Sètifika konstitye",
    nameEs: "Registro de empresa / Certificado de constitución",
    explanationEn: "Federal (Corporations Canada) or provincial business registration / certificate of incorporation.",
    explanationFr: "Enregistrement fédéral (Corporations Canada) ou provincial / certificat de constitution.",
    explanationHt: "Enskripsyon federal (Corporations Canada) oswa pwovensyal / sètifika konstitye.",
    explanationEs: "Registro federal (Corporations Canada) o provincial / certificado de constitución.",
    sortOrder: 1,
  },
  {
    countryCode: "FR",
    countryName: "France",
    documentKey: "extrait_kbis",
    officialName: "Extrait Kbis",
    nameEn: "Kbis Extract (Extrait Kbis)",
    nameFr: "Extrait Kbis",
    nameHt: "Ekstrè Kbis",
    nameEs: "Extracto Kbis",
    explanationEn: "Official company extract from the Registre National des Entreprises (RNE) / INPI.",
    explanationFr: "Extrait officiel issu du Registre National des Entreprises (RNE) / INPI.",
    explanationHt: "Ekstrè ofisyèl ki soti nan Registre National des Entreprises (RNE) / INPI.",
    explanationEs: "Extracto oficial del Registre National des Entreprises (RNE) / INPI.",
    sortOrder: 1,
    notes: "Companies; micro-entrepreneurs may use Avis de situation SIRENE instead.",
  },
  {
    countryCode: "FR",
    countryName: "France",
    documentKey: "avis_situation_sirene",
    officialName: "Avis de situation au répertoire Sirene",
    nameEn: "SIRENE Status Notice",
    nameFr: "Avis de situation au répertoire Sirene",
    nameHt: "Avi sitiyasyon nan rejis Sirene",
    nameEs: "Aviso de situación en el directorio Sirene",
    explanationEn: "INSEE/INPI SIRENE status notice commonly used by micro-entrepreneurs.",
    explanationFr: "Avis de situation SIRENE (INSEE/INPI), courant pour les micro-entrepreneurs.",
    explanationHt: "Avi sitiyasyon SIRENE (INSEE/INPI), souvan itilize pa mikro-antreprenè.",
    explanationEs: "Aviso de situación SIRENE (INSEE/INPI), habitual para microempresarios.",
    sortOrder: 2,
  },
  {
    countryCode: "MX",
    countryName: "Mexico",
    documentKey: "constancia_situacion_fiscal",
    officialName: "Constancia de Situación Fiscal",
    nameEn: "Tax Status Certificate (Constancia de Situación Fiscal)",
    nameFr: "Constancia de Situación Fiscal",
    nameHt: "Konstans Sitiyasyon Fiskal",
    nameEs: "Constancia de Situación Fiscal",
    explanationEn: "SAT Constancia de Situación Fiscal (tax registration certificate).",
    explanationFr: "Constancia de Situación Fiscal du SAT (immatriculation fiscale).",
    explanationHt: "Constancia de Situación Fiscal SAT (enskripsyon taks).",
    explanationEs: "Constancia de Situación Fiscal emitida por el SAT.",
    sortOrder: 1,
  },
  {
    countryCode: "BR",
    countryName: "Brazil",
    documentKey: "cnpj",
    officialName: "Comprovante de Inscrição e de Situação Cadastral (CNPJ)",
    nameEn: "CNPJ Registration Proof",
    nameFr: "Justificatif d’inscription CNPJ",
    nameHt: "Prèv enskripsyon CNPJ",
    nameEs: "Comprobante de inscripción CNPJ",
    explanationEn: "Receita Federal CNPJ registration / cadastral status proof.",
    explanationFr: "Justificatif d’inscription / situation cadastrale CNPJ (Receita Federal).",
    explanationHt: "Prèv enskripsyon / sitiyasyon kadastre CNPJ (Receita Federal).",
    explanationEs: "Comprobante de inscripción / situación catastral CNPJ (Receita Federal).",
    sortOrder: 1,
  },
  {
    countryCode: "GB",
    countryName: "United Kingdom",
    documentKey: "certificate_of_incorporation",
    officialName: "Certificate of Incorporation",
    nameEn: "Certificate of Incorporation",
    nameFr: "Certificat de constitution",
    nameHt: "Sètifika konstitye",
    nameEs: "Certificado de constitución",
    explanationEn: "Companies House Certificate of Incorporation for limited companies.",
    explanationFr: "Certificate of Incorporation de Companies House pour les limited companies.",
    explanationHt: "Certificate of Incorporation Companies House pou konpayi limite.",
    explanationEs: "Certificate of Incorporation de Companies House para limited companies.",
    sortOrder: 1,
  },
  {
    countryCode: "ES",
    countryName: "Spain",
    documentKey: "registro_mercantil",
    officialName: "Inscripción en el Registro Mercantil",
    nameEn: "Commercial Registry Registration",
    nameFr: "Inscription au Registro Mercantil",
    nameHt: "Enskripsyon nan Registro Mercantil",
    nameEs: "Inscripción en el Registro Mercantil",
    explanationEn: "Proof of registration with the Spanish Registro Mercantil (as applicable to entity type).",
    explanationFr: "Justificatif d’inscription au Registro Mercantil espagnol (selon le statut).",
    explanationHt: "Prèv enskripsyon nan Registro Mercantil Espay (dapre estati a).",
    explanationEs: "Justificante de inscripción en el Registro Mercantil español (según el tipo de entidad).",
    sortOrder: 1,
  },
];

const COUNTRY_NAME_TO_ISO: Record<string, string> = {
  haiti: "HT",
  "united states": "US",
  usa: "US",
  "u.s.": "US",
  "u.s.a.": "US",
  "dominican republic": "DO",
  "république dominicaine": "DO",
  "republique dominicaine": "DO",
  canada: "CA",
  france: "FR",
  mexico: "MX",
  méxico: "MX",
  brazil: "BR",
  brasil: "BR",
  "united kingdom": "GB",
  uk: "GB",
  "great britain": "GB",
  spain: "ES",
  espagne: "ES",
  españa: "ES",
};

export function normalizeCountryToIso(input: string | null | undefined): string | null {
  const raw = String(input || "").trim();
  if (!raw) return null;
  if (/^[A-Za-z]{2}$/.test(raw)) return raw.toUpperCase();
  const mapped = COUNTRY_NAME_TO_ISO[raw.toLowerCase()];
  return mapped || null;
}

export function docsForCountry(countryCodeOrName: string): IntlBusinessDocSeed[] {
  const iso = normalizeCountryToIso(countryCodeOrName) || countryCodeOrName.toUpperCase();
  const rows = INTERNATIONAL_BUSINESS_DOC_SEEDS.filter((d) => d.countryCode === iso);
  if (rows.length) return rows;
  return [{ ...GENERIC_OPTIONAL_BUSINESS_DOC, countryCode: iso || "XX", countryName: countryCodeOrName || "Other" }];
}

export function localizedDocLabel(
  doc: Pick<IntlBusinessDocSeed, "officialName" | "nameEn" | "nameFr" | "nameHt" | "nameEs">,
  lang: string,
): string {
  const l = (lang || "en").slice(0, 2).toLowerCase();
  if (l === "fr" && doc.nameFr) return doc.nameFr;
  if (l === "ht" && doc.nameHt) return doc.nameHt;
  if (l === "es" && doc.nameEs) return doc.nameEs;
  return doc.nameEn || doc.officialName;
}

export function localizedDocExplanation(
  doc: Pick<IntlBusinessDocSeed, "explanationEn" | "explanationFr" | "explanationHt" | "explanationEs">,
  lang: string,
): string {
  const l = (lang || "en").slice(0, 2).toLowerCase();
  if (l === "fr" && doc.explanationFr) return doc.explanationFr;
  if (l === "ht" && doc.explanationHt) return doc.explanationHt;
  if (l === "es" && doc.explanationEs) return doc.explanationEs;
  return doc.explanationEn;
}
