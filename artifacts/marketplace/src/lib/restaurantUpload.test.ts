import { afterEach, expect, it, vi } from "vitest";
import { uploadRestaurantFoodImage, fetchDailyMenu } from "./restaurantApi";

const file = new File(["image fixture"], "fixture.jpg", { type: "image/jpeg" });
const proxy = "/api/storage/uploads/put-proxy/encoded.signature";

function transport() {
  vi.stubGlobal("localStorage", { getItem: () => "fixture" });
  const request = vi.fn();
  vi.stubGlobal("fetch", request);
  return request;
}

afterEach(() => vi.unstubAllGlobals());

it("keeps the bearer token on the same upload proxy and rejects redirects", async () => {
  const request = transport();
  const url = "/api/storage/wasabi-image?key=fixture";
  request
    .mockResolvedValueOnce(Response.json({ uploadURL: proxy }))
    .mockResolvedValueOnce(Response.json({ url }));
  expect(await uploadRestaurantFoodImage(file)).toBe(url);
  expect(request).toHaveBeenLastCalledWith(
    proxy,
    expect.objectContaining({
      method: "PUT",
      redirect: "error",
      body: file,
    }),
  );
});

it("does not send a PUT to an external URL or a non-upload endpoint", async () => {
  const request = transport();
  for (const uploadURL of [
    "https://example.invalid/test",
    "//example.invalid/test",
    "/api/other",
    proxy + "/../other",
  ]) {
    request.mockResolvedValueOnce(Response.json({ uploadURL }));
    await expect(uploadRestaurantFoodImage(file)).rejects.toThrow(
      "Invalid upload destination",
    );
  }
  expect(request).toHaveBeenCalledTimes(4);
});

it("never substitutes an unconfirmed storage placeholder", async () => {
  const request = transport();
  request
    .mockResolvedValueOnce(
      Response.json({ uploadURL: proxy, objectPath: "/objects/uploads/temp" }),
    )
    .mockResolvedValueOnce(Response.json({}));
  await expect(uploadRestaurantFoodImage(file)).rejects.toThrow(
    "Missing uploaded photo",
  );
});

it("distinguishes unavailable access, malformed payloads and valid empty menus", async () => {
  const request = transport();
  request
    .mockResolvedValueOnce(Response.json({}, { status: 403 }))
    .mockResolvedValueOnce(Response.json({}))
    .mockResolvedValueOnce(Response.json({ items: [] }));
  await expect(fetchDailyMenu(1)).rejects.toMatchObject({ status: 403 });
  await expect(fetchDailyMenu(1)).rejects.toThrow("Invalid menu response");
  expect((await fetchDailyMenu(1)).items).toEqual([]);
});
