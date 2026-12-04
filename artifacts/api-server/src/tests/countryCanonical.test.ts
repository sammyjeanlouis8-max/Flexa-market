import { describe, expect, it } from "vitest";
import {
  canonicalCountryLabel,
  countryDisplayName,
  countryToIso,
  mergeCountryVisitorCounts,
} from "../lib/countryCanonical";

describe("countryCanonical", () => {
  it("maps Haiti and HT to the same ISO code", () => {
    expect(countryToIso("Haiti")).toBe("HT");
    expect(countryToIso("HT")).toBe("HT");
    expect(countryToIso("ht")).toBe("HT");
    expect(countryToIso("Ayiti")).toBe("HT");
  });

  it("maps USA aliases to US", () => {
    expect(countryToIso("USA")).toBe("US");
    expect(countryToIso("United States")).toBe("US");
    expect(countryToIso("US")).toBe("US");
  });

  it("merges duplicate country visitor buckets without double-counting identity", () => {
    const merged = mergeCountryVisitorCounts([
      { country: "Haiti", visitors: 10 },
      { country: "HT", visitors: 5 },
      { country: "Dominican Republic", visitors: 3 },
      { country: "DO", visitors: 2 },
      { country: "Unknownia", visitors: 1 },
    ]);
    const haiti = merged.find((c) => c.iso === "HT");
    const dr = merged.find((c) => c.iso === "DO");
    const unknown = merged.find((c) => c.country === "Unknownia");
    expect(haiti?.visitors).toBe(15);
    expect(haiti?.country).toBe("Haiti");
    expect(dr?.visitors).toBe(5);
    expect(unknown?.visitors).toBe(1);
    expect(unknown?.iso).toBeNull();
  });

  it("canonicalizes write labels to display names", () => {
    expect(canonicalCountryLabel("HT")).toBe("Haiti");
    expect(canonicalCountryLabel("usa")).toBe("United States");
    expect(countryDisplayName("BR")).toBe("Brazil");
  });
});
