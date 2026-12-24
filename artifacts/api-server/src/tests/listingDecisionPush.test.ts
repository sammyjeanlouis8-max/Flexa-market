import { beforeEach, describe, expect, it, vi } from "vitest";
const state = vi.hoisted(() => ({
  reads: [] as object[],
  messages: [] as { content: string; messageType: string; imageUrl?: string }[],
  web: vi.fn(),
  native: vi.fn(),
  bell: vi.fn(),
  warn: vi.fn(),
}));
vi.mock("../lib/push", () => ({ sendPushToUser: state.web }));
vi.mock("../lib/expo-push", () => ({ sendExpoPushToUser: state.native }));
vi.mock("../lib/logger", () => ({ logger: { warn: state.warn } }));
vi.mock("drizzle-orm", () => ({ and: vi.fn(), eq: vi.fn() }));
vi.mock("@workspace/db", () => {
  const messagesTable = {},
    notificationsTable = {};
  return {
    messagesTable,
    notificationsTable,
    usersTable: {},
    conversationsTable: {},
    listingsTable: {},
    db: {
      select: () => ({
        from: () => ({ where: () => ({ limit: () => [state.reads.shift()] }) }),
      }),
      insert: (table: object) => ({
        values: (data: any) => {
          if (table === messagesTable) state.messages.push(...data);
          if (table === notificationsTable) state.bell(data);
          return { returning: () => [{ id: 29 }] };
        },
      }),
      update: () => ({ set: () => ({ where: () => Promise.resolve() }) }),
    },
  };
});
import { notifySellerListingModeration as notify } from "../lib/listingModerationNotify";
const base = { sellerId: 4, listingId: 13, listingTitle: "Chemiz ble" };
function seed(status: string | null, optIn = true) {
  state.reads.push({ preferredLanguage: "ht", notifyPush: optIn });
  if (status) state.reads.push({ status, images: ["/chemiz.jpg"], flags: [] });
  state.reads.push({ id: 5 }, { id: 28 });
}
beforeEach(() => {
  vi.clearAllMocks();
  state.reads.length = 0;
  state.messages.length = 0;
});
describe("Listing decisions reach only the seller", () => {
  it("sends the estimate and opens the exact system chat", async () => {
    seed("pending");
    await notify({ ...base, event: "pending" });
    expect(state.web).toHaveBeenCalledWith(
      4,
      expect.objectContaining({ url: "/messages/28" }),
    );
    expect(state.native).toHaveBeenCalledWith(
      4,
      expect.objectContaining({
        data: expect.objectContaining({ screen: "chat", conversationId: 28 }),
      }),
    );
    expect(state.messages[0]?.content).toContain("mwens pase 24 èdtan");
    expect(state.messages[0]?.content).not.toContain("16 minit");
  });
  it("attaches the product image for an approval", async () => {
    seed("approved");
    await notify({ ...base, event: "approved" });
    expect(
      state.messages.find((m) => m.messageType === "image")?.imageUrl,
    ).toBe("/chemiz.jpg");
    expect(state.native.mock.calls[0]?.[1].title).toContain(
      "apwouve avèk siksè",
    );
  });
  it("respects the moderator's reason in both the push and chat", async () => {
    const reason = "Foto a montre yon pantalon, men tit la di chemiz.";
    seed("rejected");
    await notify({ ...base, event: "rejected", reason, actorId: 7 });
    expect(state.native.mock.calls[0]?.[1].body).toContain(reason);
    expect(state.messages[0]?.content).toContain(reason);
    expect(state.bell).toHaveBeenCalledWith(
      expect.objectContaining({ actorId: 7, userId: 4 }),
    );
  });
  it("explains rejection before a listing ID exists", async () => {
    seed(null);
    await notify({
      ...base,
      event: "rejected",
      listingId: null,
      code: "PROHIBITED_COUNTERFEIT",
    });
    expect(state.native.mock.calls[0]?.[1].body).toContain("kontrefè");
    expect(state.bell).toHaveBeenCalledWith(
      expect.objectContaining({ listingId: null, actorId: 5 }),
    );
  });
  it("never announces an approval after a status change", async () => {
    seed("rejected");
    await notify({ ...base, event: "approved" });
    expect(state.native).not.toHaveBeenCalled();
    expect(state.bell).not.toHaveBeenCalled();
  });
  it("keeps the bell and chat when push is disabled", async () => {
    seed("rejected", false);
    await notify({ ...base, event: "rejected" });
    expect(state.web).not.toHaveBeenCalled();
    expect(state.native).not.toHaveBeenCalled();
    expect(state.bell).toHaveBeenCalledOnce();
    expect(state.messages).toHaveLength(1);
  });
});
