import express from "express";
import type { Server } from "node:http";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import local from "../routes/services";
import digital from "../routes/digitalServices";
import catalog from "../routes/serviceCatalog";

describe("Services HTTP write guards", () => {
  let server: Server;
  let base: string;
  beforeAll(async () => {
    const app = express();
    app.use(express.json(), local, digital, catalog);
    await new Promise<void>((done) => {
      server = app.listen(0, "127.0.0.1", () => done());
    });
    const addr = server.address();
    if (!addr || typeof addr === "string") throw new Error("No test listener");
    base = "http://127.0.0.1:" + addr.port + "/services";
  });
  afterAll(() => {
    server?.close();
  });
  for (const [method, path] of [
    ["PATCH", "/my-businesses/1/offerings/2"],
    ["PATCH", "/my-businesses/1/services/2"],
    ["PATCH", "/digital/listings/2"],
    ["PUT", "/digital/listings/2/packages"],
    ["POST", "/digital/orders"],
    ["PATCH", "/admin/catalog/digital/2"],
    ["PATCH", "/admin/catalog/local/2"],
    ["GET", "/admin/catalog/local"],
    ["GET", "/admin/catalog/digital"],
  ])
    it("refuses anonymous " + method + " " + path, async () => {
      const result = await fetch(base + path, {
        method,
        headers: { "Content-Type": "application/json" },
        body:
          method === "GET"
            ? undefined
            : JSON.stringify({ status: "deleted", action: "approve" }),
      });
      expect(result.status).toBe(401);
    });
});
