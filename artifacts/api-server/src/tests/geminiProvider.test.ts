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

  it("defaults to stable flash model", () => {
    expect(getConfiguredGeminiModel()).toBe(process.env.GEMINI_MODEL?.trim() || GEMINI_DEFAULT_MODEL);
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
