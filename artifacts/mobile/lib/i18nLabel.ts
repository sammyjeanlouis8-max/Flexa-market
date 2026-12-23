/**
 * Resolve UI copy when LanguageContext.t() echoes the missing key.
 * Prefer this over `t(key) || fallback` (always truthy when key is missing).
 */

export function translateOr(
  t: (key: string) => string,
  key: string,
  fallback: string,
): string {
  const value = t(key);
  if (!value || value === key) return fallback;
  return value;
}

/** Replace `{{name}}` placeholders in a translated string. */
export function fillI18n(
  template: string,
  vars: Record<string, string | number>,
): string {
  return Object.entries(vars).reduce(
    (text, [name, value]) => text.replaceAll(`{{${name}}}`, String(value)),
    template,
  );
}

/** Turn serviceTypes / brake_pads / form.opt.fixed into readable English. */
export function humanizeKey(raw: string): string {
  const base = String(raw || "")
    .replace(/^services_form_opt_/, "")
    .replace(/^services_form_/, "")
    .replace(/^form_opt_/, "")
    .replace(/^form_/, "")
    .replace(/^beauty_/, "")
    .replace(/^restaurant_/, "")
    .replace(/^wholesale_/, "")
    .replace(/^autoparts_/, "")
    .replace(/^services_/, "")
    .replace(/\./g, "_");
  const spaced = base
    .replace(/_/g, " ")
    .replace(/([a-z])([A-Z])/g, "$1 $2")
    .trim();
  if (!spaced) return raw;
  return spaced.replace(/\b\w/g, (c) => c.toUpperCase());
}

export function formLabel(
  t: (key: string) => string,
  labelKey: string,
  fieldKey: string,
): string {
  const key = labelKey.replace(/\./g, "_");
  return translateOr(t, key, humanizeKey(fieldKey || key));
}

export function formOptionLabel(
  t: (key: string) => string,
  labelKey: string,
  value: string,
): string {
  const key = labelKey.replace(/\./g, "_");
  return translateOr(t, key, humanizeKey(value || key));
}

/** Translate transport failures only. Preserve specific server and validation messages. */
export function networkErrorLabel(
  message: string | null,
  t: (key: string) => string,
): string | null {
  if (typeof message !== "string") return message;
  if (!/^(?:Network request failed|Failed to fetch|NetworkError when attempting to fetch resource\.?)$/i.test(message.trim())) {
    return message;
  }
  return translateOr(t, "errConnection", "Connection error");
}
