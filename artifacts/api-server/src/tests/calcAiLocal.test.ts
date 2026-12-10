import { describe, expect, it } from "vitest";
import { calcAiUnavailableHint, tryLocalCalcAnswer } from "../lib/calcAiLocal";

describe("tryLocalCalcAnswer", () => {
  it("answers 7% commission on a $50 sale", () => {
    const out = tryLocalCalcAnswer("7% commission on a $50 sale?");
    expect(out).toBeTruthy();
    expect(out!).toMatch(/\$3\.5/);
    expect(out!).toMatch(/\$46\.5/);
  });

  it("answers delivery moto same commune", () => {
    const out = tryLocalCalcAnswer("Delivery moto same commune?");
    expect(out).toMatch(/\$3/);
  });

  it("converts $20 to HTG", () => {
    const out = tryLocalCalcAnswer("Convert $20 to HTG");
    expect(out).toMatch(/2,?600/);
    expect(out!).toMatch(/approximate|apwoksimatif/i);
  });

  it("splits boost budget across days", () => {
    const out = tryLocalCalcAnswer("Boost budget $10 for 5 days");
    expect(out).toMatch(/\$2/);
    expect(out!).toMatch(/Daily spend/i);
  });

  it("handles kreyol commission phrasing", () => {
    const out = tryLocalCalcAnswer("Konbyen komisyon sou $50?");
    expect(out).toBeTruthy();
    expect(out!).toMatch(/Komisyon|resevwa/i);
  });

  it("returns null for unrelated chatter", () => {
    expect(tryLocalCalcAnswer("What's the weather in Port-au-Prince?")).toBeNull();
  });
});

describe("calcAiUnavailableHint", () => {
  it("points users at marketplace examples", () => {
    expect(calcAiUnavailableHint("en")).toMatch(/commission/i);
    expect(calcAiUnavailableHint("ht")).toMatch(/komisyon/i);
  });
});
