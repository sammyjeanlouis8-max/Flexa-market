import { describe, expect, it } from "vitest";
import {
  isWarehouseCompleteForAutoApprove,
  normalizeWarehousePhone,
  postalCodeError,
  validateWarehouse,
} from "../lib/wholesaleWarehouseValidation";

describe("validateWarehouse", () => {
  const valid = {
    name: "Central Distribution",
    country: "Haiti",
    city: "Port-au-Prince",
    address: "#12, Rue du Commerce, Delmas 33",
    email: "central@flexa.com",
    phone: "+509 37 12 34 56",
  };

  it("accepts valid warehouse information", () => {
    const result = validateWarehouse(valid);
    expect(result.valid).toBe(true);
    expect(result.data.email).toBe("central@flexa.com");
    expect(result.data.phone).toBe("+50937123456");
    expect(result.errors).toEqual({});
  });

  it("rejects missing address", () => {
    const result = validateWarehouse({ ...valid, address: "" });
    expect(result.valid).toBe(false);
    expect(result.errors.address).toBe("INVALID_ADDRESS");
  });

  it("rejects missing email", () => {
    const result = validateWarehouse({ ...valid, email: "" });
    expect(result.valid).toBe(false);
    expect(result.errors.email).toBe("INVALID_EMAIL");
  });

  it("rejects invalid phone", () => {
    const result = validateWarehouse({ ...valid, phone: "37123456" });
    expect(result.valid).toBe(false);
    expect(result.errors.phone).toBe("INVALID_PHONE");
  });

  it("normalizes international phone numbers", () => {
    expect(normalizeWarehousePhone("+1 (561) 555-7890")).toBe("+15615557890");
    expect(normalizeWarehousePhone("+509-37-12-34-56")).toBe("+50937123456");
  });

  it("allows legacy warehouses without contact when requireContact=false", () => {
    const result = validateWarehouse(
      {
        name: "Legacy Depot",
        country: "Haiti",
        city: "Cap-Haitien",
        address: "Rue 1",
        email: "",
        phone: "",
      },
      { requireContact: false },
    );
    expect(result.valid).toBe(true);
  });

  it("blocks incomplete warehouses from auto-approve completeness check", () => {
    expect(
      isWarehouseCompleteForAutoApprove({
        name: "X",
        country: "Haiti",
        city: "PAP",
        address: "",
        email: null,
        phone: null,
      }),
    ).toBe(false);

    expect(
      isWarehouseCompleteForAutoApprove({
        name: "Central Distribution",
        country: "Haiti",
        city: "Port-au-Prince",
        address: "Delmas 33",
        email: "central@flexa.com",
        phone: "+50937123456",
      }),
    ).toBe(true);
  });
});

describe("warehouse postal codes", () => {
  it("accepts Haiti four-digit codes and HT prefixes", () => {
    expect(postalCodeError("Haiti", "6110")).toBeNull();
    expect(postalCodeError("Haiti", "HT6110")).toBeNull();
    expect(postalCodeError("Haiti", "HT-6110")).toBeNull();
    expect(postalCodeError("Haiti", "")).toBeNull();
  });

  it("rejects a five-digit Haiti postal code", () => {
    expect(postalCodeError("Haiti", "61110")).toBe("INVALID_POSTAL_CODE");
  });
});

describe("resolveBuyerCountry seller mine isolation", () => {
  it("does not reject mine management for missing profile country", async () => {
    const { resolveBuyerCountry } = await import("../lib/wholesaleCountry");
    const mine = resolveBuyerCountry({
      queryCountry: null,
      profileCountry: null,
      mine: true,
    });
    expect(mine.error).toBeUndefined();
    expect(mine.country).toBeNull();
  });
});
