import { describe, expect, it } from "vitest";
import { SERVICES_PUBLIC_LAUNCH, canAccessServices } from "./servicesAccess";

describe("marketplace servicesAccess", () => {
  it("enables public launch for everyone including guests", () => {
    expect(SERVICES_PUBLIC_LAUNCH).toBe(true);
    expect(canAccessServices(null)).toBe(true);
    expect(canAccessServices({ role: "user" } as any)).toBe(true);
    expect(canAccessServices({ isAdmin: true } as any)).toBe(true);
    expect(canAccessServices({ role: "moderator" } as any)).toBe(true);
    expect(canAccessServices({ isSuperAdmin: true } as any)).toBe(true);
    expect(canAccessServices({ role: "superadmin" } as any)).toBe(true);
  });
});
