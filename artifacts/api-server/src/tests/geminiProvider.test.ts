import { describe, expect, it, beforeEach } from "vitest";
import {
  getAiEnabledOverride,
  geminiPublicStatus,
  getConfiguredGeminiModel,
  isAiMasterEnabled,
  resolvePreferredProvider,
  setAiEnabledOverride,
  GEMINI_DEFAULT_MODEL,
} from "../lib/geminiProvider";

describe("geminiProvider config", () => {
  beforeEach(() => {
    setAiEnabledOverride(null);
  });

  it("reports public status without exposing secrets", () => {
    const status = geminiPublicStatus();
    expect(status).toHaveProperty("configured");
    expect(status).toHaveProperty("keyPresent");
    expect(status).toHaveProperty("model");
    expect(JSON.stringify(status)).not.toMatch(/AIza|sk-|apiKey|api_key/i);
  });

  it("defaults to current flash-lite model (not retired 2.5-flash)", () => {
    expect(GEMINI_DEFAULT_MODEL).toBe("gemini-3.5-flash-lite");
    const configured = process.env.GEMINI_MODEL?.trim();
    if (!configured || /gemini-2\.5-flash/.test(configured)) {
      expect(getConfiguredGeminiModel()).toBe(GEMINI_DEFAULT_MODEL);
    } else {
      expect(getConfiguredGeminiModel()).toBe(configured.replace(/^models\//, ""));
    }
  });

  it("remaps retired gemini-2.5-flash even when GEMINI_MODEL is set", () => {
    const prev = process.env.GEMINI_MODEL;
    process.env.GEMINI_MODEL = "gemini-2.5-flash";
    try {
      expect(getConfiguredGeminiModel()).toBe("gemini-3.5-flash-lite");
    } finally {
      if (prev === undefined) delete process.env.GEMINI_MODEL;
      else process.env.GEMINI_MODEL = prev;
    }
  });

  it("honors AI enabled override", () => {
    setAiEnabledOverride(false);
    expect(isAiMasterEnabled()).toBe(false);
    expect(getAiEnabledOverride()).toBe(false);
    setAiEnabledOverride(true);
    expect(isAiMasterEnabled()).toBe(true);
  });

  it("resolves preferred provider from env or auto", () => {
    const pref = resolvePreferredProvider();
    expect(["gemini", "anthropic", "groq", "openai", "auto"]).toContain(pref);
  });
});
