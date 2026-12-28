type DetailLang = "en" | "fr" | "ht" | "es";

const PACKAGE_COPY: Record<string, Record<DetailLang, string>> = {
  "Starter package": {
    en: "Starter package",
    fr: "Forfait de départ",
    ht: "Pakè depa",
    es: "Paquete inicial",
  },
  "Most popular": {
    en: "Most popular",
    fr: "Le plus populaire",
    ht: "Pi popilè",
    es: "Más popular",
  },
  "Best value": {
    en: "Best value",
    fr: "Meilleure offre",
    ht: "Pi bon valè",
    es: "Mejor oferta",
  },
  "Professional delivery": {
    en: "Professional delivery",
    fr: "Livraison professionnelle",
    ht: "Livrezon pwofesyonèl",
    es: "Entrega profesional",
  },
  "Source files when applicable": {
    en: "Source files when applicable",
    fr: "Fichiers sources si applicable",
    ht: "Fichye sous si sa aplikab",
    es: "Archivos fuente cuando corresponda",
  },
  "Priority support": {
    en: "Priority support",
    fr: "Support prioritaire",
    ht: "Sipò priyoritè",
    es: "Soporte prioritario",
  },
  "Extra revisions": {
    en: "Extra revisions",
    fr: "Révisions supplémentaires",
    ht: "Revizyon anplis",
    es: "Revisiones extra",
  },
};

function detailLang(lang: string | undefined): DetailLang {
  if (lang === "fr" || lang === "ht" || lang === "es") return lang;
  return "en";
}

/** Translate known auto-generated package copy; leave seller-written text unchanged. */
export function localizeDigitalPackageText(text: string | null | undefined, lang: string | undefined): string {
  const raw = String(text ?? "");
  const mapped = PACKAGE_COPY[raw.trim()];
  if (!mapped) return raw;
  return mapped[detailLang(lang)];
}

export function digitalCountNoun(count: number, singular: string, plural: string): string {
  return Math.abs(Number(count) || 0) === 1 ? singular : plural;
}
