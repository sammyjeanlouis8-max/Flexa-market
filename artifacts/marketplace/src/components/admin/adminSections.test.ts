import { expect, it } from "vitest";
import { dashboardSection, adminPathToTab, adminTabToPath } from "./adminSections";

it("resolves admin launcher links and preserves dedicated sections", () => {
  const staff = {admin:false, superAdmin:false, payments:false};
  for (const tab of ["orders","wallet","views","revenue","fees","payments","boosts"]) {
    expect(dashboardSection(tab, {...staff,superAdmin:true})).toBe(tab);
    expect(dashboardSection(tab, staff)).toBe("dashboard");
  }
  expect(dashboardSection("fees", {...staff,admin:true})).toBe("dashboard");
  expect(dashboardSection("wallet", {...staff,admin:true})).toBe("dashboard");
  expect(dashboardSection("orders", {...staff,admin:true})).toBe("orders");
  expect(dashboardSection("payments", {...staff,admin:true,payments:true})).toBe("payments");
  expect(dashboardSection("unknown", {...staff,superAdmin:true})).toBe("dashboard");
  for (const tab of ["moderation","reports","listings","support"]) {
    expect(adminPathToTab(adminTabToPath(tab)!)).toBe(tab);
  }
});
