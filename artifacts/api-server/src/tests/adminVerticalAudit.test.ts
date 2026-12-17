import { describe, expect, it } from "vitest";
import { once } from "node:events";
import type { AddressInfo } from "node:net";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";

function read(rel: string): string {
  return readFileSync(resolve(__dirname, rel), "utf8").replace(/\r\n/g, "\n");
}

describe("Vertical Admin Audit Logging & Report Moderation", () => {
  it("wires central logAdminAction into Restaurants, Beauty, Services, and AutoParts admin routers", () => {
    for (const file of [
      "../routes/restaurants.ts",
      "../routes/beauty.ts",
      "../routes/services.ts",
      "../routes/autoparts.ts",
    ]) {
      const src = read(file);
      expect(src, `${file} imports logAdminAction`).toContain('import { logAdminAction } from "../lib/auditLogger"');
      expect(src, `${file} invokes logAdminAction`).toContain("await logAdminAction(req,");
    }

    const beauty = read("../routes/beauty.ts");
    expect(beauty).toContain('router.patch("/beauty/admin/reports/:id/decide"');
    expect(beauty).toContain('actionType: "beauty_report_decided"');

    const services = read("../routes/services.ts");
    expect(services).toContain('router.patch("/services/admin/reports/:id/decide"');
    expect(services).toContain('actionType: "services_report_decided"');

    const adminBeautyUi = read("../../../marketplace/src/pages/AdminBeauty.tsx");
    expect(adminBeautyUi).toContain("decideBeautyReport");

    const adminServicesUi = read("../../../marketplace/src/pages/AdminServices.tsx");
    expect(adminServicesUi).toContain("decideServicesReport");

    // Ensure digitalServices rate limiter never mounts globally across unrelated /api/* routers
    const digitalSvc = read("../routes/digitalServices.ts");
    expect(digitalSvc).not.toMatch(/router\.use\(\s*digitalLimiter\s*\)/);
    expect(digitalSvc).toContain('router.use("/services/digital", digitalLimiter)');
    expect(digitalSvc).toContain('router.use("/services/hub", digitalLimiter)');
  });

  it("enforces authentication on Beauty and Services report-decision admin routes over HTTP", async () => {
    const { default: app } = await import("../app");
    const server = app.listen(0, "127.0.0.1");
    try {
      await once(server, "listening");
      const base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;

      for (const path of [
        "/api/beauty/admin/reports/1/decide",
        "/api/services/admin/reports/1/decide",
      ]) {
        const res = await fetch(base + path, {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ decision: "resolved" }),
        });
        expect(res.status, path).toBe(401);
      }
    } finally {
      server.close();
    }
  }, 30000);
});
