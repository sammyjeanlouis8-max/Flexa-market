// Pre-consent clients cannot authorize external processing. Keep these
// alternatives entirely local, without provider calls or cross-user caches.
const languages = ["en", "ht", "fr", "es"] as const;
type Language = (typeof languages)[number];

const photoHelp: Record<Language, string> = {
  en: "To search by photo, use flexamarket.com/smart-scan and allow photo sharing. In this app you can scan a code or search manually.",
  ht: "Pou chèche ak foto, ale sou flexamarket.com/smart-scan epi bay pèmisyon pou pataje foto a. Nan app la, ou ka eskane yon kòd oswa chèche alamen.",
  fr: "Pour rechercher par photo, ouvrez flexamarket.com/smart-scan et autorisez le partage de la photo. Dans l’application, scannez un code ou faites une recherche manuelle.",
  es: "Para buscar por foto, visita flexamarket.com/smart-scan y autoriza compartir la foto. En la app puedes escanear un código o buscar manualmente.",
};

export function legacyPhotoHelp(preferred?: string | null) {
  const locale = preferred?.toLowerCase().split(/[-_]/)[0];
  return photoHelp[languages.find((lang) => lang === locale) ?? "en"];
}

// Whole messages only. Never infer prices, availability or terms from a partial match.
const phrases: Record<Language, string>[] = [
  { en: "Hello", ht: "Bonjou", fr: "Bonjour", es: "Hola" },
  { en: "Thank you", ht: "Mèsi", fr: "Merci", es: "Gracias" },
  {
    en: "Is this still available?",
    ht: "Èske li toujou disponib?",
    fr: "Est-ce toujours disponible ?",
    es: "¿Sigue disponible?",
  },
  {
    en: "How much is it?",
    ht: "Konbyen li koute?",
    fr: "Combien ça coûte ?",
    es: "¿Cuánto cuesta?",
  },
  {
    en: "Do you deliver?",
    ht: "Èske ou fè livrezon?",
    fr: "Faites-vous des livraisons ?",
    es: "¿Hacen entregas?",
  },
  {
    en: "Where are you located?",
    ht: "Ki kote ou ye?",
    fr: "Où êtes-vous ?",
    es: "¿Dónde se encuentra?",
  },
  {
    en: "Is the price negotiable?",
    ht: "Èske pri a negosyab?",
    fr: "Le prix est-il négociable ?",
    es: "¿El precio es negociable?",
  },
];

function normalize(text: string) {
  return text.normalize("NFC").trim().toLowerCase().replace(/\s+/gu, " ");
}

export function localPhrase(text: string, target: string) {
  if (text.length > 120) return null;
  const destination = languages.find((lang) => lang === target);
  if (!destination) return null;
  const query = normalize(text);
  for (const phrase of phrases) {
    const source = languages.find((lang) => normalize(phrase[lang]) === query);
    if (source)
      return {
        source,
        translatedText: source === destination ? text : phrase[destination],
      };
  }
  return null;
}
