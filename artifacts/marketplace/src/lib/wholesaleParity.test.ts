import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  fetchWholesaleProducts,
  fetchWholesaleStore,
  wholesaleDiscussion,
  wholesaleFavoriteIds,
  wholesaleSellerSettings,
} from "./wholesaleApi";

describe("Wholesale browser API parity", () => {
  const request = vi.fn();
  beforeEach(() => {
    request.mockReset();
    vi.stubGlobal("fetch", request);
    vi.stubGlobal("localStorage", {
      getItem: (key: string) =>
        key === "flexamarket_shopping_location" ? '{"country":"Haiti"}' : null,
    });
  });
  afterEach(() => vi.unstubAllGlobals());

  it("passes guest country and offset and keeps store media and pagination", async () => {
    const page = {
      seller: { id: 7 },
      profile: { settings: { logoUrl: "https://example.org/logo.png" } },
      pagination: { limit: 20, offset: 20, total: 42, hasMore: true },
      warehouses: [],
      products: [],
    };
    request.mockResolvedValueOnce(Response.json(page));
    expect(await fetchWholesaleStore(7, 20)).toEqual(page);
    const url = new URL(request.mock.calls[0][0], "https://example.org");
    expect(url.searchParams.get("country")).toBe("Haiti");
    expect(url.searchParams.get("offset")).toBe("20");
  });

  it("skips country for owner store and mine product lists", async () => {
    request.mockResolvedValueOnce(
      Response.json({
        seller: { id: 7 },
        profile: {},
        pagination: { limit: 20, offset: 0, total: 0, hasMore: false },
        warehouses: [],
        products: [],
      }),
    );
    await fetchWholesaleStore(7, 0, "");
    expect(new URL(request.mock.calls[0][0], "https://example.org").searchParams.has("country")).toBe(
      false,
    );

    request.mockResolvedValueOnce(Response.json({ products: [] }));
    await fetchWholesaleProducts({ mine: true });
    const mineUrl = new URL(request.mock.calls[1][0], "https://example.org");
    expect(mineUrl.searchParams.get("mine")).toBe("1");
    expect(mineUrl.searchParams.has("country")).toBe(false);
  });

  it("sends comment, like, unlike and delete to social, never favorites", async () => {
    for (const action of [
      { action: "comment", body: "Bonjou" },
      { action: "like" },
      { action: "unlike" },
      { action: "delete", commentId: 9 },
    ] as const) {
      request.mockResolvedValueOnce(Response.json({ comments: [] }));
      await wholesaleDiscussion(7, "Haiti", 0, action);
      const [url, opts] = request.mock.calls.at(-1)!;
      expect(url).toMatch(/^\/api\/wholesale\/products\/7\/social\?/);
      expect(opts.method).toBe("POST");
      expect(JSON.parse(opts.body)).toEqual({ ...action, country: "Haiti" });
    }
  });

  it("rejects a failed write without treating it as a successful update", async () => {
    request.mockResolvedValueOnce(new Response(null, { status: 403 }));
    await expect(
      wholesaleDiscussion(7, "Haiti", 0, { action: "like" }),
    ).rejects.toThrow("403");
  });

  it("finds favorites past a filtered first page", async () => {
    request
      .mockResolvedValueOnce(
        Response.json({
          favorites: [],
          pagination: { limit: 20, hasMore: true },
        }),
      )
      .mockResolvedValueOnce(
        Response.json({
          favorites: [{ product: { id: 12 } }],
          pagination: { hasMore: false },
        }),
      );
    expect(await wholesaleFavoriteIds("Haiti")).toEqual([12]);
    expect(request.mock.calls[1][0]).toContain("offset=20");
  });

  it("round trips store photos with stock changes", async () => {
    const settings = {
      company: "Test",
      chatAuto: false,
      showStock: false,
      logoUrl: "https://example.org/a",
      coverUrl: "https://example.org/b",
    };
    request.mockResolvedValueOnce(Response.json({ settings }));
    expect(await wholesaleSellerSettings(settings)).toEqual(settings);
    expect(JSON.parse(request.mock.calls[0][1].body)).toEqual(settings);
  });
});
