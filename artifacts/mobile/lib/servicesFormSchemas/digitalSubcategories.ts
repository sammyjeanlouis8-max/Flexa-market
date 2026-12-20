import { getServicesFormSchema } from "./categories";

// Stable subset of category-specific publish fields describing the type of work.
const SUBCATEGORY_FIELD: Record<string, string> = {
  "graphic-design": "designType", "logo-design": "style", "website-development": "websiteType",
  "mobile-app-development": "platform", "software-development": "projectType",
  "video-editing": "videoType", "digital-marketing": "objective", "social-media-management": "platforms",
  "seo": "websiteType", "translation": "documentType", "writing": "contentType",
  "virtual-assistant": "tasks", "voice-over": "voiceStyle", "music-production": "productionType",
  "ai-services": "aiTechnology", "it-support": "supportType",
};

export function digitalSubcategoryOptions(slug: string) {
  const schema = getServicesFormSchema(slug, "publish");
  if (schema?.domain !== "digital") return [];
  return schema.fields.find(field => field.key === SUBCATEGORY_FIELD[slug])?.options ?? [];
}

export function isValidDigitalSubcategory(slug: string, value: unknown): boolean {
  return value == null || value === "" || (typeof value === "string" &&
    digitalSubcategoryOptions(slug).some(option => option.value === value));
}
