import { describe, expect, it } from "vitest";
import { createHttpCorsMiddleware, createHttpCorsOriginPolicy } from "../lib/httpCorsOriginPolicy";
import express from "express";
import { once } from "node:events";

describe("HTTP CORS origin policy", () => {
  const production = createHttpCorsOriginPolicy({ nodeEnv: "production" });

  it("allows only the exact first-party production origins by default", () => {
    expect(production("https://flexamarket.com")).toBe(true);
    expect(production("https://www.flexamarket.com")).toBe(true);
    expect(production("https://lionfish-app-feohg.ondigitalocean.app")).toBe(true);
    for (const value of ["http://flexamarket.com", "https://flexamarket.com.example.org",
      "https://example.org", "https://flexamarket.com:8443", "https://test.flexamarket.com",
      "https://flexamarket.com/", "https://other.ondigitalocean.app",
      "https://lionfish-app-feohg.ondigitalocean.app.example.org", "null", "*"]) {
      expect(production(value)).toBe(false);
    }
  });

  it("allows only exact valid HTTPS operator-configured origins", () => {
    const policy = createHttpCorsOriginPolicy({
      nodeEnv: "production",
      additionalOrigins: " https://preview.example.org,*,https://bad.example.org/a,http://plain.example.org,https://user@other.example.org",
    });
    expect(policy("https://preview.example.org")).toBe(true);
    expect(policy("https://bad.example.org")).toBe(false);
    expect(policy("http://plain.example.org")).toBe(false);
    expect(policy("https://other.example.org")).toBe(false);
    expect(policy("https://anything.example.org")).toBe(false);
  });

  it("does not expose cross-origin responses to opaque null origins or no-origin native requests", () => {
    expect(production(undefined)).toBe(false);
    expect(production("null")).toBe(false);
  });

  it("supports local development only in explicit dev/test environments", () => {
    const dev = createHttpCorsOriginPolicy({ nodeEnv: "development" });
    for (const value of ["http://localhost:5173", "http://127.0.0.1:5173", "http://[::1]:5173"]) {
      expect(dev(value)).toBe(true);
      expect(production(value)).toBe(false);
      expect(createHttpCorsOriginPolicy()(value)).toBe(false);
    }
    expect(dev("http://localhost.example.org:5173")).toBe(false);
  });

  it("returns the correct preflight headers and preserves native requests", async () => {
    const app = express();
    app.use(createHttpCorsMiddleware({ nodeEnv: "production" }));
    app.get("/probe", (_req, res) => res.json({ ok: true }));
    const server = app.listen(0, "127.0.0.1");
    try {
      await once(server, "listening");
      const address = server.address();
      if (!address || typeof address === "string") throw new Error("Expected a local HTTP port");
      const url = `http://127.0.0.1:${address.port}/probe`;
      const native = await fetch(url);
      expect(native.status).toBe(200);
      expect(await native.json()).toEqual({ ok: true });
      expect(native.headers.has("access-control-allow-origin")).toBe(false);
      expect(native.headers.get("vary")).toMatch(/Origin/i);
      const trusted = await fetch(url, { method: "OPTIONS", headers: {
        Origin: "https://flexamarket.com",
        "Access-Control-Request-Method": "GET",
        "Access-Control-Request-Headers": "Authorization, Content-Type",
      } });
      expect(trusted.status).toBe(204);
      expect(trusted.headers.get("access-control-allow-origin")).toBe("https://flexamarket.com");
      expect(trusted.headers.get("vary")).toMatch(/Origin/i);
      expect(trusted.headers.get("access-control-allow-headers")).toMatch(/authorization/i);
      expect(trusted.headers.has("access-control-allow-credentials")).toBe(false);
      const fallback = await fetch(url, { headers: { Origin: "https://lionfish-app-feohg.ondigitalocean.app" } });
      expect(fallback.status).toBe(200);
      expect(fallback.headers.get("access-control-allow-origin")).toBe("https://lionfish-app-feohg.ondigitalocean.app");
      await fallback.arrayBuffer();
      const denied = await fetch(url, { headers: { Origin: "https://example.org" } });
      expect(denied.headers.has("access-control-allow-origin")).toBe(false);
      expect(denied.headers.get("vary")).toMatch(/Origin/i);
      await denied.arrayBuffer();
      const deniedPreflight = await fetch(url, { method: "OPTIONS", headers: {
        Origin: "https://example.org", "Access-Control-Request-Method": "GET",
      } });
      expect(deniedPreflight.headers.has("access-control-allow-origin")).toBe(false);
      expect(deniedPreflight.headers.get("vary")).toMatch(/Origin/i);
      await deniedPreflight.arrayBuffer();
    } finally {
      await new Promise<void>((resolve, reject) => {
        server.close((error) => error ? reject(error) : resolve());
        server.closeAllConnections();
      });
    }
  });
});
