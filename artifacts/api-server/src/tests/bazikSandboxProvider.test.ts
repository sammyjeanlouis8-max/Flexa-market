import { describe, expect, it } from "vitest";
import {
  BazikApiError,
  createBazikTransferQuote,
  getBazikAccessToken,
  retrieveBazikWalletBalance,
} from "../lib/bazik";

// Explicit opt-in only. Never fall back to live credentials.
describe.skipIf(process.env.FLEXA_BAZIK_SANDBOX !== "1")(
  "real Bazik sandbox provider (no money movement)",
  () => {
    let token: string;

    async function safely<T>(operation: string, call: () => Promise<T>): Promise<T> {
      try {
        return await call();
      } catch (error) {
        // Do not expose provider response bodies or credentials in CI logs.
        const status = error instanceof BazikApiError ? error.status : "unknown";
        throw new Error(`Bazik sandbox ${operation}: HTTP/status ${status}`);
      }
    }

    it("authenticates with the isolated sandbox account", async () => {
      const userId = process.env.BAZIK_SANDBOX_USER_ID?.trim() ?? "";
      const secretKey = process.env.BAZIK_SANDBOX_SECRET_KEY?.trim() ?? "";
      if (!userId.startsWith("bzk_sandbox_") || !secretKey) {
        throw new Error("Explicit Bazik sandbox credentials are required");
      }
      token = await safely("authentication", () =>
        getBazikAccessToken({ userId, secretKey, webhookSecret: "" }),
      );
      expect(Boolean(token)).toBe(true);
    }, 25_000);

    it("retrieves an HTG sandbox wallet balance without debiting it", async () => {
      if (!token) throw new Error("Sandbox authentication did not pass");
      const result = await safely("wallet balance", () => retrieveBazikWalletBalance(token));
      expect(result.currency).toBe("HTG");
      expect(Number.isFinite(result.availableHtg) && result.availableHtg >= 0).toBe(true);
      expect(Number.isFinite(result.reservedHtg) && result.reservedHtg >= 0).toBe(true);
    }, 25_000);

    it("quotes a MonCash sandbox transfer without executing it", async () => {
      if (!token) throw new Error("Sandbox authentication did not pass");
      const result = await safely("transfer quote", () => createBazikTransferQuote(token, 100));
      expect(result.currency).toBe("HTG");
      expect(result.provider).toBe("moncash");
      expect(result.deliveryAmountHtg).toBe(100);
      expect(Math.abs(result.totalCostHtg - result.deliveryAmountHtg - result.feeHtg) < 0.01).toBe(true);
    }, 25_000);
  },
);
