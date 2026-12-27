/**
 * Digital gigs store either an official slug or a localized label.
 * Hub filters send slugs such as website-development, while older listings
 * keep free text such as "Développement web et mobile".
 */

export type DigitalCategoryDef = {
  slug: string;
  aliases: string[];
};

function fold(value: string): string {
  return value
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/&/g, " ")
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
}

export const DIGITAL_CATEGORY_DEFS: DigitalCategoryDef[] = [
  {
    slug: "website-development",
    aliases: [
      "website-development",
      "website development",
      "developpement web",
      "developpement web et mobile",
      "développement web",
      "développement web et mobile",
      "devlopman sit",
      "desarrollo web",
      "web app",
      "web & app",
      "web et app",
      "sites web",
    ],
  },
  {
    slug: "mobile-app-development",
    aliases: ["mobile-app-development", "mobile app development", "application mobile", "applications mobiles", "developpement mobile", "développement mobile", "desarrollo de aplicaciones móviles", "devlopman aplikasyon mobil"],
  },
  {
    slug: "software-development",
    aliases: ["software-development", "software development", "developpement logiciel", "logiciel"],
  },
  {
    slug: "graphic-design",
    aliases: ["graphic-design", "graphic design", "design graphique", "design ui", "ui ux", "branding"],
  },
  {
    slug: "logo-design",
    aliases: ["logo-design", "logo design", "creation de logo", "logo"],
  },
  {
    slug: "digital-marketing",
    aliases: ["digital-marketing", "digital marketing", "marketing digital", "marketing"],
  },
  {
    slug: "seo",
    aliases: ["seo", "referencement"],
  },
  {
    slug: "video-editing",
    aliases: ["video-editing", "video editing", "montage video", "video"],
  },
  {
    slug: "writing",
    aliases: ["writing", "redaction", "copywriting"],
  },
  {
    slug: "social-media-management",
    aliases: ["social-media-management", "social media", "reseaux sociaux"],
  },
  {
    slug: "translation",
    aliases: ["translation", "traduction"],
  },
  {
    slug: "voice-over",
    aliases: ["voice-over", "voice over", "voix off"],
  },
  {
    slug: "music-production",
    aliases: ["music-production", "music production", "production musicale"],
  },
  {
    slug: "virtual-assistant",
    aliases: ["virtual-assistant", "virtual assistant", "assistant virtuel"],
  },
  {
    slug: "ai-services",
    aliases: ["ai-services", "ai services", "intelligence artificielle"],
  },
  {
    slug: "it-support",
    aliases: ["it-support", "it support", "support informatique"],
  },
  {
    slug: "other-digital-services",
    aliases: ["other-digital-services", "other digital", "autre service digital"],
  },
];

export function resolveDigitalCategorySlug(raw: string | null | undefined): string | null {
  const input = fold(String(raw || ""));
  if (!input) return null;
  const canonical = DIGITAL_CATEGORY_DEFS.find(def => fold(def.slug) === input);
  if (canonical) return canonical.slug;
  const exact = DIGITAL_CATEGORY_DEFS.find(def => def.aliases.some(alias => fold(alias) === input));
  if (exact) return exact.slug;
  // Only accept a full-word alias within a legacy category label. Reverse
  // substring matching made tiny/ambiguous inputs resolve to the first slug.
  const matches = DIGITAL_CATEGORY_DEFS.flatMap(def => def.aliases.map(alias => ({
    slug: def.slug, alias: fold(alias),
  }))).filter(({ alias }) => alias.length >= 4 && (" " + input + " ").includes(" " + alias + " "))
    .sort((a, b) => b.alias.length - a.alias.length);
  if (matches.length && !matches.some(match => match.alias.length === matches[0].alias.length && match.slug !== matches[0].slug)) {
    return matches[0].slug;
  }
  return null;
}

export function digitalCategorySearchTerms(raw: string | null | undefined): string[] {
  const slug = resolveDigitalCategorySlug(raw);
  const def = DIGITAL_CATEGORY_DEFS.find((item) => item.slug === slug);
  const terms = new Set<string>();
  const original = String(raw || "").trim();
  if (original) terms.add(original);
  if (def) {
    terms.add(def.slug);
    terms.add(def.slug.replace(/-/g, " "));
    for (const alias of def.aliases) terms.add(alias);
  }
  return [...terms].filter(Boolean);
}

/** Hub "Web & App" covers website and mobile app gigs. */
export function digitalCategoryFilterSlugs(raw: string | null | undefined): string[] {
  const slug = resolveDigitalCategorySlug(raw);
  if (!slug) return [];
  if (slug === "website-development") return ["website-development", "mobile-app-development", "software-development"];
  return [slug];
}
