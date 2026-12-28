"use strict";

const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");

const root = path.join(__dirname, "..");

function read(rel) {
  return fs.readFileSync(path.join(root, rel), "utf8");
}

test("warehouse form labels description and photos, and opens the library picker", () => {
  const form = read("components/wholesale/WarehouseForm.tsx");
  assert.match(form, /wholesale_description/);
  assert.match(form, /wholesale_warehousePhotos/);
  assert.match(form, /wholesale_addPhotos/);
  assert.match(form, /placeholderTextColor/);
  assert.match(form, /name="image"/);
  assert.doesNotMatch(form, /<Text>\+<\/Text>/);

  const picker = read("lib/warehouseImagePicker.ts");
  assert.match(picker, /launchImageLibraryAsync/);
  assert.doesNotMatch(picker, /launchCameraAsync/);
  assert.doesNotMatch(picker, /Alert\.alert/);

  const expected = {
    "locales/wholesaleEn.ts": [
      'wholesale_description: "Warehouse description (optional)"',
      'wholesale_warehousePhotos: "Warehouse photos"',
      'wholesale_addPhotos: "Add photos"',
    ],
    "locales/wholesaleFr.ts": [
      'wholesale_description: "Description du dépôt (facultatif)"',
      'wholesale_warehousePhotos: "Photos du dépôt"',
      'wholesale_addPhotos: "Ajouter des photos"',
    ],
    "locales/wholesaleHt.ts": [
      'wholesale_description: "Deskripsyon depo a (opsyonèl)"',
      'wholesale_warehousePhotos: "Foto depo a"',
      'wholesale_addPhotos: "Ajoute foto"',
    ],
    "locales/wholesaleEs.ts": [
      'wholesale_description: "Descripción del almacén (opcional)"',
      'wholesale_warehousePhotos: "Fotos del almacén"',
      'wholesale_addPhotos: "Añadir fotos"',
    ],
  };
  for (const [file, lines] of Object.entries(expected)) {
    const src = read(file);
    for (const line of lines) assert.ok(src.includes(line), `${file} missing ${line}`);
  }
});
