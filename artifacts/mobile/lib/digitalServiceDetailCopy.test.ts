import assert from "node:assert/strict";
import {
  digitalCountNoun,
  localizeDigitalPackageText,
} from "./digitalServiceDetailCopy.ts";

assert.equal(localizeDigitalPackageText("Starter package", "fr"), "Forfait de départ");
assert.equal(localizeDigitalPackageText("Professional delivery", "fr"), "Livraison professionnelle");
assert.equal(localizeDigitalPackageText("Source files when applicable", "fr"), "Fichiers sources si applicable");
assert.equal(localizeDigitalPackageText("Most popular", "ht"), "Pi popilè");
assert.equal(localizeDigitalPackageText("Best value", "es"), "Mejor oferta");
assert.equal(localizeDigitalPackageText("Starter package", "en"), "Starter package");
assert.equal(localizeDigitalPackageText("Custom seller note", "fr"), "Custom seller note");
assert.equal(digitalCountNoun(1, "révision", "révisions"), "révision");
assert.equal(digitalCountNoun(3, "révision", "révisions"), "révisions");
assert.equal(digitalCountNoun(1, "jour", "jours"), "jour");
assert.equal(digitalCountNoun(0, "jour", "jours"), "jours");

console.log("digitalServiceDetailCopy.test.ts: ok");
