import { afterEach, expect, it, vi } from "vitest";
import { db, adminLogsTable, notificationsTable } from "@workspace/db";
import router from "../routes/admin";

vi.mock("../lib/referralCommissions", () => ({
  reverseReferralCommissionForTransaction: vi.fn(),
}));

afterEach(() => vi.restoreAllMocks());

function payment(status: string, method = "cash") {
  const writes: unknown[] = [];
  const tx = { paymentStatus: status, paymentMethod: method, amount: 12, userId: 2 };
  const store = {
    select: () => ({ from: () => ({ where: () => ({
      for: async (lock: string) => {
        expect(lock).toBe("update");
        return [tx];
      },
    }) }) }),
    update: () => ({ set: (patch: object) => ({
      where: async () => Object.assign(tx, patch),
    }) }),
    insert: (table: unknown) => ({ values: async () => writes.push(table) }),
  };
  vi.spyOn(db, "transaction").mockImplementation(async (run: any) => run(store));
  vi.spyOn(db, "execute").mockResolvedValue({rows: []} as any);
  return { writes, tx };
}

// Invoke the actual final route handler with isolated Drizzle operations.
async function record(reason = "receipt 123") {
  const route = router.stack.find(layer => layer.route?.path === "/admin/payments/:id/refund")!.route!;
  const handler = route.stack.at(-1)!.handle;
  const response = {status: vi.fn().mockReturnThis(), json: vi.fn()};
  await (handler as any)({params:{id:"4"}, body:{reason}, userId:1, get:()=>undefined}, response);
  return response;
}

it("records one offline refund, notification and audit entry even after a retry", async () => {
  const {writes,tx} = payment("completed");
  expect((await record()).json).toHaveBeenCalledWith({ok:true});
  expect(tx.paymentStatus).toBe("refunded");
  expect((await record()).status).toHaveBeenCalledWith(409);
  expect(writes).toEqual([notificationsTable,adminLogsTable]);
});

it.each([["pending","cash"],["refunded","cash"],["completed","stripe"],["completed","apple_pay"]])(
  "rejects %s %s in the offline flow", async (status,method) => {
    const {writes,tx} = payment(status,method);
    expect((await record()).status).toHaveBeenCalledWith(409);
    expect(tx.paymentStatus).toBe(status);
    expect(writes).toEqual([]);
  });

it("requires evidence and blocks processing when MFA status cannot be checked", async () => {
  payment("completed");
  expect((await record(" ")).status).toHaveBeenCalledWith(400);
  vi.mocked(db.execute).mockRejectedValueOnce(new Error("test outage"));
  expect((await record()).status).toHaveBeenCalledWith(403);
  expect(db.transaction).not.toHaveBeenCalled();
});
