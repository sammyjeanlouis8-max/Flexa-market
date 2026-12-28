import { describe, expect, it } from "vitest";
import { nextSupportAlertBudget, supportRecipientAllowed, escalationRecipientAllowed } from "../lib/staffSupportAlerts";

describe("staff support alert budget", () => {
  it("allows exactly two pushes across 100 unread requests per recipient", () => {
    let emitted: number | null = null;
    const allowed: boolean[] = [];
    for (let i = 0; i < 100; i++) {
      const next = nextSupportAlertBudget(i > 0, emitted);
      emitted = next.emitted;
      allowed.push(next.allowPush);
    }
    expect(allowed.filter(Boolean)).toHaveLength(2);
    expect(emitted).toBe(2);
  });
  it("does not reset until all relevant notices are read", () => {
    expect(nextSupportAlertBudget(true, 2).allowPush).toBe(false);
    expect(nextSupportAlertBudget(false, 2)).toEqual({ allowPush: true, emitted: 1 });
  });
  it("uses independent budgets for a recipient of a transferred ticket", () => {
    expect(nextSupportAlertBudget(true, 2).allowPush).toBe(false);
    expect(nextSupportAlertBudget(false, null).allowPush).toBe(true);
  });
  it("handles old unread rows conservatively", () => {
    expect(nextSupportAlertBudget(true, null)).toEqual({ allowPush: false, emitted: 2 });
  });
});

describe("country and escalation recipients", () => {
  const person = (id: number, role: string, fields = {}) => ({id,role,...fields}) as any;
  const customer = person(99,"user",{country:"Haiti",location:"Delmas"});
  const staff = [
    person(1,"admin",{adminScopeCountry:"Haiti"}),
    person(2,"admin",{adminScopeCountry:"USA"}),
    person(3,"superadmin"),
    person(4,"superadmin"),
    person(5,"admin"),
    person(6,"admin",{adminScopeCountry:"Haiti",adminScopeCity:"Jacmel"}),
    person(7,"admin",{adminScopeCountry:"Haiti",isAdminSuspended:true}),
    person(8,"superadmin",{isBanned:true}),
    person(9,"support",{isSuperAdmin:true}),
    person(10,"admin",{adminScopeCountry:"Haiti",adminScopeCity:"Delmas"}),
  ];
  it("initial alerts only go to authorized regional Admins, never Super Admin", () => {
    expect(staff.filter(s=>supportRecipientAllowed(s,customer,false)).map(s=>s.id)).toEqual([1,10]);
  });
  it("explicit escalation alerts all and only active Super Admins", () => {
    expect(staff.filter(escalationRecipientAllowed).map(s=>s.id)).toEqual([3,4]);
  });
  it("allows explicitly assigned Super Admin to see replies but never a different regional admin", () => {
    expect(supportRecipientAllowed(staff[2],customer,true)).toBe(true);
    expect(supportRecipientAllowed(staff[1],customer,true)).toBe(false);
  });
});
