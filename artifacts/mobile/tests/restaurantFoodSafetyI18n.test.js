"use strict";

const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");

const root = path.join(__dirname, "..");
const read = (rel) => fs.readFileSync(path.join(root, rel), "utf8");

test("food-safety screen localizes quiz by question id", () => {
  const src = read("app/restaurant/owner/food-safety.tsx");
  assert.match(src, /localizeFoodSafetyQuiz/);
  assert.match(src, /restaurant_quizIncorrect/);
  assert.doesNotMatch(src, />Incorrect</);
});

test("food-safety quiz i18n keys exist in EN/FR/HT/ES", () => {
  for (const loc of ["restaurantEn", "restaurantFr", "restaurantHt", "restaurantEs"]) {
    const src = read(`locales/${loc}.ts`);
    assert.match(src, /restaurant_fs_q1_prompt/);
    assert.match(src, /restaurant_fs_q6_b/);
    assert.match(src, /restaurant_submitQuiz/);
  }
});
