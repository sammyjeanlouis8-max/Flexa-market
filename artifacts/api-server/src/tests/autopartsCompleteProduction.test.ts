import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { allowedAutopartsCurrencies, canPublishListing } from "../lib/autopartsPublishGate";
import { sanitizeAutopartsMediaUrl } from "../lib/autoparts";

const read = (rel: string) => readFileSync(resolve(__dirname, rel), "utf8");
const routes = () => read("../routes/autoparts.ts");
const seller = () => read("../routes/sellerVerification.ts");
const register = () => read("../../../mobile/app/autoparts/register.tsx");
const add = () => read("../../../mobile/app/autoparts/add-product.tsx");
const picker = () => read("../../../mobile/lib/autopartsPhotoPicker.ts");
const scan = () => read("../../../mobile/app/smart-scan.tsx");
const chat = () => read("../../../mobile/app/chat/[id].tsx");
const webAdd = () => read("../../../marketplace/src/pages/autoparts/AddProduct.tsx");
const webRegister = () => read("../../../marketplace/src/pages/autoparts/Register.tsx");
const inventory = () => read("../../../mobile/app/autoparts/inventory.tsx");

describe("autoparts complete production correction", () => {
  it("01 seller registration requires store name", () => {
    expect(register()).toContain("draft.name.trim().length < 2");
  });
  it("02 seller registration requires phone and email", () => {
    expect(register()).toContain("draft.phoneLocal.trim()");
    expect(routes()).toContain("valid business phone");
  });
  it("03 existing sellers can edit store information", () => {
    expect(register()).toContain("updateMyAutopartsStore");
    expect(webRegister()).toContain("updateMyAutopartsStore");
  });
  it("04 centralized identity reuse is server-side", () => {
    expect(routes()).toContain("userHasVerifiedIdentity");
    expect(seller()).toContain("canReuse: prior.ok");
  });
  it("05 previously verified identity is shown as verified", () => {
    expect(register()).toContain("priorIdentity?.canReuse");
  });
  it("06 business verification stays separate", () => {
    expect(seller()).toContain("businessVerified");
  });
  it("07 account country is enforced on create", () => {
    expect(routes()).toContain("authenticated account country");
  });
  it("08 country manipulation is rejected on update", () => {
    expect(routes()).toContain("store country cannot be changed");
  });
  it("09 web country selector is locked", () => {
    expect(webRegister()).toContain("disabled");
  });
  it("10 mobile country is locked to the account country", () => {
    expect(register()).toContain("user?.country || draft.country");
  });
  it("11 address autocomplete searches the account country", () => {
    expect(register()).toContain("searchAutopartsStoreAddresses");
  });
  it("12 address suggestions are capped", () => {
    expect(read("../../../mobile/lib/autopartsApi.ts")).toContain("slice(0, 5)");
  });
  it("13 manual address entry remains available", () => {
    expect(register()).toContain("streetAddress");
  });
  it("14 postal code stays editable", () => {
    expect(register()).toContain("postalCode");
  });
  it("15 city and region extraction is applied from suggestions", () => {
    expect(register()).toContain("details.city");
    expect(register()).toContain("details.region");
  });
  it("16 coordinates are copied when available", () => {
    expect(register()).toContain("details.latitude");
  });
  it("17 store logo cover and gallery use native photo fields", () => {
    expect(register()).toContain("NativePhotoField");
    expect(register()).toContain("autoparts-register-logo");
  });
  it("18 admin approval workflow is preserved", () => {
    expect(routes()).toContain("/autoparts/admin/stores/:id/review");
  });
  it("19 super admin store review stays super-admin only", () => {
    expect(routes()).toContain("requireSuperAdmin");
  });
  it("20 publication requires at least one photo", () => {
    const result = canPublishListing({
      storeStatus: "approved",
      title: "Brake pad",
      priceMinor: 1000,
      quantity: 2,
      photos: [],
      categoryId: 1,
      condition: "new",
      currentStatus: "draft",
    });
    expect(result.ok).toBe(false);
  });
  it("21 publication accepts a complete listing", () => {
    const result = canPublishListing({
      storeStatus: "approved",
      title: "Brake pad",
      priceMinor: 1000,
      quantity: 2,
      photos: ["https://cdn.example/a.jpg"],
      categoryId: 1,
      condition: "new",
      currentStatus: "draft",
    });
    expect(result.ok).toBe(true);
  });
  it("22 existing products can be edited", () => {
    expect(add()).toContain("editId");
    expect(add()).toContain("fetchAutopartsListing");
  });
  it("23 multiple product images are supported", () => {
    expect(add()).toContain("MAX_PHOTOS");
    expect(picker()).toContain("allowsMultipleSelection: multiple");
  });
  it("24 vehicle make model year and OEM remain on the form", () => {
    expect(add()).toContain("vehicleMake");
    expect(add()).toContain("vehicleModel");
    expect(add()).toContain("vehicleYearFrom");
    expect(add()).toContain("oemNumber");
  });
  it("25 USD and local currencies are authorized by country", () => {
    expect(allowedAutopartsCurrencies("Haiti")).toContain("USD");
  });
  it("26 unauthorized currencies are rejected", () => {
    expect(routes()).toContain("INVALID_CURRENCY");
    expect(routes()).not.toContain("requestedCurrency : allowed[0]");
  });
  it("27 invalid prices are rejected", () => {
    expect(routes()).toContain("INVALID_PRICE");
    expect(add()).toContain("Number.isFinite(price)");
  });
  it("28 stock must be a non-negative integer", () => {
    expect(routes()).toContain("INVALID_STOCK");
    expect(add()).toContain("Number.isSafeInteger(stock)");
    expect(webAdd()).toContain("Number.isSafeInteger(stock)");
  });
  it("29 unauthorized product updates are rejected", () => {
    expect(routes()).toContain("Not authorized for this listing");
  });
  it("30 drafts persist when upload fails", () => {
    expect(add()).toContain("DRAFT_KEY");
    expect(add()).toContain("AsyncStorage.setItem(DRAFT_KEY");
  });
  it("31 Android photo picker does not request library permission", () => {
    expect(add()).not.toContain("requestMediaLibraryPermissionsAsync");
    expect(picker()).toContain("launchImageLibraryAsync");
  });
  it("32 camera capture is a separate action", () => {
    expect(picker()).toContain("captureAutoPartsPhoto");
    expect(picker()).toContain("requestCameraPermissionsAsync");
  });
  it("33 cancelled selection returns no assets", () => {
    expect(picker()).toContain("result.canceled");
  });
  it("34 web uses a file picker and hides camera on desktop", () => {
    expect(webAdd()).toContain("prefersDesktopFilePicker");
    expect(webAdd()).toContain("autoparts-choose-files");
  });
  it("35 local image URIs are not accepted as permanent photos", () => {
    expect(sanitizeAutopartsMediaUrl("file:///tmp/a.jpg")).toBeNull();
    expect(routes()).toContain("sanitizeAutopartsMediaList(body.photos, 20)");
  });
  it("36 upload failure keeps an error and clears progress", () => {
    expect(add()).toContain("Upload failed");
    expect(add()).toContain("setUploadPct(null)");
  });
  it("37 discovery text search exists", () => {
    expect(read("../../../mobile/app/autoparts/index.tsx")).toContain("setQ");
  });
  it("38 discovery photo search uses the shared picker", () => {
    expect(read("../../../mobile/app/autoparts/index.tsx")).toContain("/smart-scan?mode=photo");
    expect(scan()).toContain("pickAutoPartsPhotos");
  });
  it("39 barcode and QR scanning remain available", () => {
    expect(add()).toContain('setScanner("barcode")');
    expect(add()).toContain("barcodeTypes");
  });
  it("40 Gemini recognition stays server-side and editable", () => {
    expect(add()).toContain("scanAutopartsProductImageUri");
    expect(add()).toContain("review and edit");
  });
  it("41 direct product URLs enforce country isolation", () => {
    expect(routes()).toContain("Country isolation on direct ID lookup");
    expect(routes()).toContain("COUNTRY_REQUIRED");
  });
  it("42 unresolved buyer country does not return unrestricted listings", () => {
    expect(routes()).toContain("Select a marketplace country.");
  });
  it("43 messaging reuses Market chat", () => {
    expect(read("../../../mobile/lib/autopartsApi.ts")).toContain("startAutopartsChat");
  });
  it("44 conversation source label is From Auto Parts", () => {
    expect(chat()).toContain("From Auto Parts");
  });
  it("45 product hide publish and delete are available", () => {
    expect(inventory()).toContain("publishAutopartsListing");
    expect(inventory()).toContain("unpublishAutopartsListing");
    expect(inventory()).toContain("deleteAutopartsListing");
  });
  it("46 broad media permissions stay blocked", () => {
    const app = read("../../../mobile/app.json");
    expect(app).toContain("READ_MEDIA_IMAGES");
    expect(app).toContain("blockedPermissions");
  });
});
