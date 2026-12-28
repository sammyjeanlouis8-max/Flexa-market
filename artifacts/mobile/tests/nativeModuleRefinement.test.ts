import assert from "node:assert/strict";
import test from "node:test";
import { canAccessWholesaleAdmin } from "../lib/wholesaleAccess.ts";
import { vehicleFitmentStatus } from "../lib/autopartsFitmentMatch.ts";
import { readFileSync } from "node:fs";
import { URL } from "node:url";

const vehicle = { make: "Toyota", model: "Camry", year: "2020", engine: "2.5L" };
const confirmed = { make: "Toyota", model: "Camry", yearFrom: 2018, yearTo: 2022, engine: "2.5L", status: "verified" };
test("fitment requires seller evidence and the correct vehicle", () => {
  assert.equal(vehicleFitmentStatus(vehicle, [confirmed]), "verified");
  assert.equal(vehicleFitmentStatus({...vehicle, engine:"3.5L"}, [confirmed]), "unknown");
  assert.equal(vehicleFitmentStatus({...vehicle, year:"2017"}, [confirmed]), "unknown");
  assert.equal(vehicleFitmentStatus({...vehicle, engine:undefined}, [confirmed]), "possible");
  assert.equal(vehicleFitmentStatus(vehicle, [{...confirmed, yearFrom:null, yearTo:null}]), "possible");
  assert.equal(vehicleFitmentStatus(vehicle, [{...confirmed,status:"possible"}]), "possible");
  assert.equal(vehicleFitmentStatus(vehicle, []), "unknown");
  assert.equal(vehicleFitmentStatus({...vehicle, year:undefined}, [confirmed]), "unknown");
});
test("category focus cleanup uses stable latest state and aborts obsolete requests", () => {
  const src = readFileSync(new URL("../app/(tabs)/search.tsx", import.meta.url), "utf8");
  const params = readFileSync(new URL("../lib/searchCatalog.ts", import.meta.url), "utf8");
  assert.match(src, /\.\.\.latestFilters\.current/);
  assert.match(src, /persistBrowseState = useCallback\([\s\S]*?\}, \[\]\)/);
  assert.match(src, /listingSlot\.cancel\(\);\s*categorySlot\.cancel\(\);/);
  assert.match(src, /if \(!next\) \{\s*setQuery\(""\);\s*setSearchQuery\(""\);\s*setBoostedOnly\(false\)/);
  assert.match(params, /scope: "country" as const,\s*catalogBrowse: true/);
  assert.match(src, /onEndReached=/);
});
test("wholesale product counts have a scoped native drilldown", () => {
  const src = readFileSync(new URL("../app/wholesale/admin/products.tsx", import.meta.url), "utf8");
  assert.match(src, /fetchAdminWholesaleProducts\(\{ country, status, q: search, page \}/);
  assert.match(src, /AdminPager/);
  const api = readFileSync(new URL("../lib/wholesaleApi.ts", import.meta.url), "utf8");
  assert.match(api, /\/wholesale\/admin\/products/);
});

test("legacy flags do not promote a moderator or support account into wholesale administration", () => {
  assert.equal(canAccessWholesaleAdmin({role:"moderator", isAdmin:true}), false);
  assert.equal(canAccessWholesaleAdmin({role:"support", isSuperAdmin:true}), false);
  assert.equal(canAccessWholesaleAdmin({role:"admin"}), true);
  assert.equal(canAccessWholesaleAdmin({role:"user"}), false);
});
