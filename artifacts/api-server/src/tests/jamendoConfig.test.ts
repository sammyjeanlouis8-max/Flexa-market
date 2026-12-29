import { afterEach, describe, expect, it, vi } from "vitest";
import { jamendoClientId } from "../lib/jamendoConfig";
import { adminMusicGate, musicEnabled } from "../lib/musicFeature";
import type { Request, Response } from "express";

afterEach(() => vi.unstubAllEnvs());

describe("Jamendo configuration without enabling Music", () => {
  it("has no fallback credential when unset or blank", () => {
    expect(jamendoClientId({})).toBeNull();
    expect(jamendoClientId({ JAMENDO_CLIENT_ID: "   " })).toBeNull();
  });

  it("reads a configured synthetic ID and trims it", () => {
    expect(jamendoClientId({ JAMENDO_CLIENT_ID: "  synthetic-test-id  " })).toBe("synthetic-test-id");
    vi.stubEnv("JAMENDO_CLIENT_ID", "synthetic-env-id");
    expect(jamendoClientId()).toBe("synthetic-env-id");
  });

  it.each([{ method: "GET", path: "/jamendo/search" }, { method: "POST", path: "/jamendo/bulk" }])(
    "keeps $method $path blocked when disabled even if provider ID is set", ({ method, path }) => {
      vi.stubEnv("FLEXA_MUSIC_ENABLED", "false");
      vi.stubEnv("JAMENDO_CLIENT_ID", "synthetic-env-id");
      expect(musicEnabled()).toBe(false);
      const response = { set: vi.fn().mockReturnThis(), status: vi.fn().mockReturnThis(), json: vi.fn() };
      const next = vi.fn();
      adminMusicGate({ method, path } as Request, response as unknown as Response, next);
      expect(response.status).toHaveBeenCalledWith(503);
      expect(response.json).toHaveBeenCalledWith(expect.objectContaining({ code: "MUSIC_TEMPORARILY_DISABLED" }));
      expect(next).not.toHaveBeenCalled();
    },
  );
});
