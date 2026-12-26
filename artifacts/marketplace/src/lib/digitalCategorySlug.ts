function fold(value: string): string {
  return value
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
}

const ALIASES: Record<string, string[]> = {
  "website-development": ["website development", "developpement web", "developpement web et mobile", "desarrollo web", "web app"],
  "mobile-app-development": ["mobile app development", "application mobile", "applications mobiles"],
  "software-development": ["software development", "developpement logiciel"],
  "graphic-design": ["graphic design", "design graphique", "design ui", "branding"],
  "logo-design": ["logo design", "creation de logo", "logo"],
  "digital-marketing": ["digital marketing", "marketing digital"],
  seo: ["seo", "referencement"],
  "video-editing": ["video editing", "montage video"],
  writing: ["writing", "redaction"],
  "social-media-management": ["social media", "reseaux sociaux"],
  translation: ["translation", "traduction"],
  "voice-over": ["voice over", "voix off"],
  "music-production": ["music production", "production musicale"],
  "virtual-assistant": ["virtual assistant", "assistant virtuel"],
  "ai-services": ["ai services", "intelligence artificielle"],
  "it-support": ["it support", "support informatique"],
  "other-digital-services": ["other digital"],
};

export function digitalCategorySlug(raw: string | null | undefined): string {
  const input = fold(String(raw || ""));
  if (!input) return "";
  for (const [slug, aliases] of Object.entries(ALIASES)) {
    if (fold(slug) === input) return slug;
    if (aliases.some((alias) => {
      const folded = fold(alias);
      return folded === input || (folded.length >= 4 && input.includes(folded));
    })) return slug;
  }
  return String(raw || "").trim();
}
