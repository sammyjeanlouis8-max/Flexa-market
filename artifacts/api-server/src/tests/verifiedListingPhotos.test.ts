import { describe, it, vi, expect, beforeEach } from "vitest";
import sharp from "sharp";
import { verifiedListingPhotos } from "../lib/verifiedListingPhotos";
import { getWasabiObject } from "../lib/s3";
vi.mock("../lib/s3", () => ({ getWasabiObject: vi.fn() }));

const photo = (owner = "7/", id = 1) =>
  "/api/storage/wasabi-image?key=" + encodeURIComponent(`uploads/images/${owner}00000000-0000-4000-a000-00000000000${id}.jpeg`);
const legacyPhoto = (id = 1, cloud = process.env.CLOUDINARY_CLOUD_NAME ?? "dvkbgodbk") =>
  `https://res.cloudinary.com/${cloud}/image/upload/v1779033564/flexa-market/old-product-${id}.webp`;
const approvedEdit = { allowRetainedLegacyCloudinary: true };
const read = vi.mocked(getWasabiObject);
function serve(bytes: Buffer) {
  read.mockResolvedValue({
    ContentLength: bytes.length,
    Body: { transformToByteArray: async () => bytes },
  } as unknown as Awaited<ReturnType<typeof getWasabiObject>>);
}
describe("seller photos", () => {
  beforeEach(async () => {
    read.mockReset();
    serve(await sharp({ create: { width: 48, height: 48, channels: 3, background: "red" } }).jpeg().toBuffer());
  });
  it("rejects invalid input before reading storage", async () => {
    for (const input of [null, [], [""], ["https://example.invalid/photo.jpg"], [photo("8/")],
      [photo("")], [photo(), photo()], Array.from({ length: 6 }, (_, i) => photo("7/", i))]) {
      expect(await verifiedListingPhotos(input, 7)).toBeNull();
    }
    expect(read).not.toHaveBeenCalled();
  });
  it("allows five distinct uploaded images and normalizes mobile URLs", async () => {
    const urls = Array.from({ length: 5 }, (_, i) => photo("7/", i));
    expect(await verifiedListingPhotos(urls.map(url => "https://flexamarket.com" + url), 7)).toEqual(urls);
    expect(read).toHaveBeenCalledTimes(5);
  });
  it("checks an existing legacy key only for its original listing", async () => {
    expect(await verifiedListingPhotos([photo("")], 7, [photo("")])).toEqual([photo("")]);
    expect(await verifiedListingPhotos([photo("", 2)], 7, [photo("")])).toBeNull();
  });
  it("keeps all four original Cloudinary photos when editing an approved legacy listing", async () => {
    const originals = [1, 2, 3, 4].map(id => legacyPhoto(id));
    expect(await verifiedListingPhotos(originals, 7, originals, approvedEdit)).toEqual(originals);
    expect(read).not.toHaveBeenCalled();
  });
  it("does not allow legacy Cloudinary photos during creation or unapproved edits", async () => {
    const original = legacyPhoto();
    expect(await verifiedListingPhotos([original], 7)).toBeNull();
    expect(await verifiedListingPhotos([original], 7, [original])).toBeNull();
    expect(read).not.toHaveBeenCalled();
  });
  it("rejects a new legacy URL even from the same Cloudinary account", async () => {
    expect(await verifiedListingPhotos([legacyPhoto(2)], 7, [legacyPhoto()], approvedEdit)).toBeNull();
    expect(read).not.toHaveBeenCalled();
  });
  it("rejects legacy photos outside Flexa storage even when present in old data", async () => {
    const account = process.env.CLOUDINARY_CLOUD_NAME ?? "dvkbgodbk";
    const foreign = legacyPhoto(1, account + "-other");
    for (const url of [foreign, "https://example.invalid/photo.webp", legacyPhoto().replace("/flexa-market/", "/other-folder/")]) {
      expect(await verifiedListingPhotos([url], 7, [url], approvedEdit)).toBeNull();
    }
    expect(read).not.toHaveBeenCalled();
  });
  it("retains an old photo while still checking every new Wasabi photo", async () => {
    const original = legacyPhoto();
    expect(await verifiedListingPhotos([original, photo()], 7, [original], approvedEdit)).toEqual([original, photo()]);
    expect(read).toHaveBeenCalledTimes(1);
    expect(await verifiedListingPhotos([original, photo("8/")], 7, [original], approvedEdit)).toBeNull();
    read.mockRejectedValueOnce(new Error("NoSuchKey"));
    expect(await verifiedListingPhotos([original, photo()], 7, [original], approvedEdit)).toBeNull();
  });
  it("rejects deleting the last photo or duplicating a retained legacy photo", async () => {
    const original = legacyPhoto();
    expect(await verifiedListingPhotos([], 7, [original], approvedEdit)).toBeNull();
    expect(await verifiedListingPhotos([original, original], 7, [original], approvedEdit)).toBeNull();
    expect(read).not.toHaveBeenCalled();
  });
  it("fails closed when the object is missing or storage is offline", async () => {
    read.mockRejectedValueOnce(new Error("NoSuchKey"));
    expect(await verifiedListingPhotos([photo()], 7)).toBeNull();
  });
  it("rejects truncated images, empty bytes and video bytes even with a JPEG extension", async () => {
    for (const bytes of [Buffer.alloc(0), Buffer.from([255,216,255,224]), Buffer.from("0000ftypmp42")]) {
      serve(bytes);
      expect(await verifiedListingPhotos([photo()], 7)).toBeNull();
    }
  });
});
