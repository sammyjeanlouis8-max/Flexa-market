import { test } from "node:test";
import assert from "node:assert/strict";
import { profileEditValues, profileEditPatch } from "./profileEditValues.ts";

test("profile data hydrates normalized form controls after auth loads", () => {
  const early = profileEditValues(null);
  assert.equal(early.name, "");
  const loaded = profileEditValues({name: "Samuel", dateOfBirth: "1990-01-02T00:00:00Z", gender: "male", bio: "Bio"});
  assert.equal(loaded.name, "Samuel");
  assert.equal(loaded.dateOfBirth, "1990-01-02");
  assert.deepEqual(profileEditPatch(loaded, loaded), {});
});
test("autosave sends only changed fields and never phone or country", () => {
  const loaded = profileEditValues({name: "Samuel", bio: "Bio", avatar: "photo"});
  assert.deepEqual(profileEditPatch(loaded, {...loaded, name: "Sam", phone: "changed", country: "other"} as any), {name: "Sam"});
  assert.deepEqual(profileEditPatch(loaded, {...loaded, bio: ""}), {bio: ""});
  assert.deepEqual(profileEditPatch({...loaded, gender: "other", dateOfBirth: "1990-01-02"}, {...loaded, gender: "", dateOfBirth: ""}), {gender: null, dateOfBirth: null});
});
