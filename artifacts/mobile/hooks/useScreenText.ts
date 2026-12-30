import { useCallback } from "react";
import { useLanguage } from "@/context/LanguageContext";
import { screenText } from "@/locales/screenText";

/** tr("Original text", ...args) in the current language. Unknown text is returned as is. */
export function useScreenText() {
  const { lang } = useLanguage();
  return useCallback(
    (source: string, ...args: (string | number | null | undefined)[]) => screenText(lang, source, ...args),
    [lang],
  );
}
