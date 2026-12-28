import { describe, expect, it } from "vitest";
import { legacyPhotoHelp, localPhrase } from "../lib/legacyAi";

describe("pre-consent app compatibility", () => {
  it("translates only whole, known messages across the supported languages", () => {
    expect(localPhrase("  HELLO  ", "ht")).toEqual({
      source: "en",
      translatedText: "Bonjou",
    });
    expect(localPhrase("Me\u0300si", "es")?.translatedText).toBe("Gracias");
    expect(localPhrase("¿Cuánto cuesta?", "fr")?.translatedText).toBe(
      "Combien ça coûte ?",
    );
    expect(localPhrase("Bonjour", "en")?.translatedText).toBe("Hello");
    expect(localPhrase("MÈSI", "ht")?.translatedText).toBe("MÈSI");
    expect(localPhrase("Hello, the price changed to $45", "ht")).toBeNull();
    expect(localPhrase("Hello", "de")).toBeNull();
    expect(localPhrase("Hello", "constructor")).toBeNull();
  });

  it("gives the old photo screen a usable alternative in the profile language", () => {
    expect(legacyPhotoHelp("ht-HT")).toContain("chèche alamen");
    expect(legacyPhotoHelp("fr")).toContain("recherche manuelle");
    expect(legacyPhotoHelp("es")).toContain("buscar manualmente");
    expect(legacyPhotoHelp(null)).toContain("scan a code");
    expect(legacyPhotoHelp("unknown")).toBe(legacyPhotoHelp("en"));
  });
});
