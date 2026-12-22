import { expect, it } from "vitest";
import {
  decodeDraft,
  dishDraftKey,
  encodeDraft,
} from "../../../../lib/restaurant/dishDraft";

const draft = {
  name: "Draft",
  description: "",
  ingredients: "",
  allergens: "",
  price: "0.",
  currency: "HTG",
  prep: "",
  photos: ["/api/storage/b", "/api/storage/a"],
  category: "",
  attributes: {},
  publish: false,
};

it("isolates new and edit drafts by owner and restaurant", () => {
  expect(
    new Set([
      dishDraftKey(1, 2),
      dishDraftKey(2, 2),
      dishDraftKey(1, 3),
      dishDraftKey(1, 2, { id: 1 }),
      dishDraftKey(1, 2, { id: 2 }),
    ]).size,
  ).toBe(5);
});

it("restores incomplete inputs and primary image only against the original dish revision", () => {
  const saved = encodeDraft(draft, "v1");
  expect(decodeDraft(saved, "v1")).toEqual(draft);
  expect(decodeDraft(saved, "v2")).toBeNull();
  expect(decodeDraft(saved)).toBeNull();
});

it("rejects corrupt, expired and temporary photo data", () => {
  expect(decodeDraft("{")).toBeNull();
  expect(decodeDraft(JSON.stringify({ fields: draft, savedAt: 0 }))).toBeNull();
  for (const url of [
    "file:///camera",
    "blob:temporary",
    "data:image/jpeg;base64,x",
  ]) {
    expect(decodeDraft(encodeDraft({ ...draft, photos: [url] }))).toBeNull();
  }
});
