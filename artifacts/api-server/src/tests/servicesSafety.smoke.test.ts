import { describe, expect, it } from "vitest";
import { readFileSync, existsSync } from "node:fs";
import { resolve } from "node:path";

const root = resolve(__dirname, "..");

describe("services SAFETY smoke", () => {
  const migrations = readFileSync(resolve(root, "lib/migrations.ts"), "utf8");
  const access = readFileSync(resolve(root, "lib/servicesAccess.ts"), "utf8");
  const safety = readFileSync(resolve(root, "lib/servicesSafety.ts"), "utf8");
  const monitor = readFileSync(resolve(root, "lib/servicesSafetyMonitor.ts"), "utf8");
  const routes = readFileSync(resolve(root, "routes/servicesSafety.ts"), "utf8");
  const servicesRoutes = readFileSync(resolve(root, "routes/services.ts"), "utf8");
  const indexRoutes = readFileSync(resolve(root, "routes/index.ts"), "utf8");
  const boot = readFileSync(resolve(root, "index.ts"), "utf8");
  const schemaSafety = resolve(__dirname, "../../../../lib/db/src/schema/servicesSafety.ts");
  const schemaIndex = readFileSync(
    resolve(__dirname, "../../../../lib/db/src/schema/index.ts"),
    "utf8",
  );

  it("registers safety schema export", () => {
    expect(existsSync(schemaSafety)).toBe(true);
    expect(schemaIndex).toContain('export * from "./servicesSafety"');
  });

  it("registers SAFETY migrations before the apply loop", () => {
    const names = [
      "services_bookings.safety_columns.v1",
      "services_bookings.status_rename_backfill.v1",
      "services_booking_pins.create",
      "services_safety_alerts.create",
      "services_incidents.create",
      "services_trusted_contacts.create",
      "services_live_location_sessions.create",
      "services_safety_audit_logs.create",
    ];
    const loopPos = migrations.indexOf("for (const m of migrations)");
    expect(loopPos).toBeGreaterThan(-1);
    for (const name of names) {
      const pos = migrations.indexOf(`name: "${name}"`);
      expect(pos).toBeGreaterThan(-1);
      expect(pos).toBeLessThan(loopPos);
    }
    expect(migrations).toContain("UPDATE services_bookings SET status = 'requested' WHERE status = 'pending_confirmation'");
    expect(migrations).toContain("UPDATE services_bookings SET status = 'arrived' WHERE status = 'checked_in'");
    expect(migrations).toContain("cancelled_by_customer");
    expect(migrations).toContain("booking_ref");
    expect(migrations).toContain("expected_end_at");
    expect(migrations).toContain("on_the_way_at");
    expect(migrations).toContain("customer_kyc_required");
  });

  it("defines the canonical booking transition map with legacy aliases", () => {
    expect(access).toContain("requested:");
    expect(access).toContain("on_the_way");
    expect(access).toContain("arrived:");
    expect(access).toContain("disputed:");
    expect(access).toContain("cancelled:");
    expect(access).toContain("pending_confirmation");
    expect(access).toContain("checked_in");
    expect(access).toContain("cancelled_by_customer");
    expect(access).toContain("cancelled_by_business");
    expect(access).toContain("normalizeServicesBookingStatus");
    expect(access).toContain('if (s === "pending_confirmation") return "requested"');
    expect(access).toContain('if (s === "checked_in") return "arrived"');
  });

  it("implements PIN hashing and eligibility gates", () => {
    expect(safety).toContain("hashPin");
    expect(safety).toContain("verifyPin");
    expect(safety).toContain("generateNumericPin");
    expect(safety).toContain("scryptSync");
    expect(safety).toContain("canCustomerConfirmInPerson");
    expect(safety).toContain("canProfessionalAccept");
    expect(safety).toContain("isPhoneVerified");
    expect(safety).toContain("kyc_status");
    expect(safety).toContain("requiresLicense");
    expect(safety).toContain("issueServicesBookingPins");
    expect(safety).toContain("SERVICES_INPERSON_STATUSES");
    expect(safety).toContain("SAFETY_ALERT_TYPES");
  });

  it("exposes PIN, incident, emergency, trusted contacts, and live-location routes", () => {
    for (const path of [
      '"/services/safety/eligibility"',
      '"/services/bookings/:id/verify-start-pin"',
      '"/services/bookings/:id/verify-end-pin"',
      '"/services/bookings/:id/pin-recovery"',
      '"/services/incidents"',
      '"/services/safety/emergency"',
      '"/services/safety/trusted-contacts"',
      '"/services/bookings/:id/live-location"',
      '"/services/admin/live-monitoring"',
      '"/services/admin/live-monitoring/:bookingId"',
      '"/services/admin/safety-alerts/:id"',
      '"/services/admin/bookings/:id/pin-recovery-issue"',
      '"/services/admin/control-center-module"',
    ]) {
      expect(routes).toContain(path);
    }
    expect(routes).toContain("not a substitute for local emergency services");
    expect(routes).toContain("requireAdminOrModerator");
    expect(indexRoutes).toContain('import servicesSafetyRouter from "./servicesSafety"');
    expect(indexRoutes).toContain("router.use(servicesSafetyRouter)");
  });

  it("gates in-person booking create on customer eligibility", () => {
    expect(servicesRoutes).toContain("canCustomerConfirmInPerson");
    expect(servicesRoutes).toContain("evaluateCustomerHomeServiceAccess");
    expect(servicesRoutes).toContain("res.status(403).json(customerIdentityRequiredPayload(access))");
    expect(servicesRoutes).toContain("canProfessionalAccept");
    expect(servicesRoutes).toContain("PROFESSIONAL_ACCEPT_ELIGIBILITY");
    expect(servicesRoutes).toContain("issueServicesBookingPins");
    expect(servicesRoutes).toContain('status = "requested"');
    expect(servicesRoutes).toContain("PIN_REQUIRED");
  });

  it("starts the continuous safety monitor on API boot", () => {
    expect(monitor).toContain("startServicesSafetyMonitor");
    expect(monitor).toContain("runServicesSafetyMonitorTick");
    expect(monitor).toContain("setInterval");
    expect(monitor).toContain("60_000");
    expect(monitor).toContain('"overdue"');
    expect(monitor).toContain('"no_show"');
    expect(monitor).toContain('"long_running"');
    expect(boot).toContain("startServicesSafetyMonitor");
  });

  it("keeps clear PINs out of admin live-monitoring detail", () => {
    expect(routes).toContain("Never return clear PIN");
    expect(routes).toContain("attempts");
    expect(routes).toContain("maxAttempts");
    // Admin recovery issues PINs to customer notification only
    expect(routes).toContain("Clear PINs are NOT returned to admin");
    expect(routes).toContain("New PINs issued to customer via notification");
    expect(routes).toContain("notifyCustomerPins");
  });

  it("avoids unnecessary plaintext PIN persistence on booking confirm", () => {
    expect(safety).toContain("redactPersistedServicesPinNotifications");
    expect(safety).toContain("redactServicesPinNotificationBody");
    expect(safety).toContain("persistClearPins");
    expect(safety).toContain("containsClearServicesPinDigits");
    expect(safety).toContain("delivered once and cleared from storage");
    expect(servicesRoutes).toContain("persistClearPins: false");
    expect(servicesRoutes).toContain("redactPersistedServicesPinNotifications");
    expect(servicesRoutes).toContain('"/services/my-notifications"');
    // Default notify path must not unconditionally embed clear digits
    expect(safety).toContain("persistClearPins === true");
  });
});
