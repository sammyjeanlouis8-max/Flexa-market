import { afterEach, expect, it, vi } from "vitest";
import { db } from "@workspace/db";
import {
  createBeautyPaymentIntent,
  markBeautyAppointmentPaidFromStripe,
} from "../lib/beautyStripe";

const { create, retrieve } = vi.hoisted(() => ({
  create: vi.fn(),
  retrieve: vi.fn(),
}));
vi.mock("../lib/stripeClient", () => ({
  getStripeClient: async () => ({ paymentIntents: { create, retrieve } }),
}));
afterEach(() => {
  vi.restoreAllMocks();
  vi.resetAllMocks();
});

const input = {
  appointmentId: 12,
  amountMinor: 200,
  currency: "USD",
  customerId: 4,
  businessId: 5,
  mode: "deposit" as const,
};
function fixture(patch = {}) {
  const appointment = {
    ...input,
    id: 12,
    paymentMode: "deposit",
    paymentStatus: "unpaid",
    status: "pending_confirmation",
    depositMinorSnapshot: 200,
    totalMinor: 1000,
    stripePaymentIntentId: null,
    ...patch,
  };
  const select = () => ({
    from: () => ({ where: () => ({ limit: async () => [appointment] }) }),
  });
  const update = () => ({
    set: (values: object) => ({
      where: () => {
        Object.assign(appointment, values);
        return { returning: async () => [{ id: 12 }] };
      },
    }),
  });
  const notify = vi.fn();
  const tx = {
    select,
    update,
    execute: vi.fn(),
    insert: () => ({ values: notify }),
  };
  vi.spyOn(db, "select").mockImplementation(select as never);
  vi.spyOn(db, "update").mockImplementation(update as never);
  vi.spyOn(db, "transaction").mockImplementation(async (run) =>
    run(tx as never),
  );
  return { appointment, notify };
}
it("binds one intent per booking and reuses it on retry with a different request key", async () => {
  fixture();
  const pi = {
    id: "pi_fixture",
    client_secret: "fixture",
    amount: 200,
    currency: "usd",
    status: "requires_action",
  };
  create.mockResolvedValue(pi);
  retrieve.mockResolvedValue(pi);
  const result = await createBeautyPaymentIntent(input);
  expect(result.paymentIntentId).toBe(pi.id);
  expect(
    await createBeautyPaymentIntent({ ...input, idempotencyKey: "retry" }),
  ).toEqual(result);
  expect(create).toHaveBeenCalledExactlyOnceWith(
    expect.objectContaining({ amount: 200, currency: "usd" }),
    { idempotencyKey: "beauty-appt-12-deposit-initial" },
  );
});
it("does not create another charge on uncertain provider status", async () => {
  fixture({ stripePaymentIntentId: "pi_fixture" });
  retrieve
    .mockRejectedValueOnce(new Error("offline"))
    .mockResolvedValueOnce({ id: "pi_fixture", status: "processing" });
  for (let i = 0; i < 2; i++)
    expect((await createBeautyPaymentIntent(input)).clientSecret).toBeNull();
  expect(create).not.toHaveBeenCalled();
});
it.each([
  [200, "cad"],
  [1000, "usd"],
  [199, "usd"],
] as const)("rejects mismatched settlement %i %s", async (amount, currency) => {
  const { appointment, notify } = fixture({
    stripePaymentIntentId: "pi_fixture",
  });
  await markBeautyAppointmentPaidFromStripe("pi_fixture", amount, currency);
  expect(appointment.paymentStatus).toBe("failed");
  expect(notify).not.toHaveBeenCalled();
});
it("accepts the matching deposit once", async () => {
  const { appointment, notify } = fixture({
    stripePaymentIntentId: "pi_fixture",
  });
  await markBeautyAppointmentPaidFromStripe("pi_fixture", 200, "usd");
  await markBeautyAppointmentPaidFromStripe("pi_fixture", 200, "usd");
  expect(appointment.paymentStatus).toBe("deposit_paid");
  expect(notify).toHaveBeenCalledTimes(1);
});
