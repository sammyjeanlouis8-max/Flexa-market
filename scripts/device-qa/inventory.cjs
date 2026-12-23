// Run from artifacts/mobile. Resolve literal t("key") calls against runtime dictionaries.
const fs = require("node:fs");
const path = require("node:path");
const { createRequire } = require("node:module");
const local = createRequire(path.resolve("package.json"));
const ts = local("typescript");
const cache = new Map();
function dictionary(file) {
  let source = fs.readFileSync(file, "utf8");
  if (cache.has(file)) return cache.get(file);
  if (file.endsWith("LanguageContext.tsx")) {
    source = source.slice(0, source.indexOf("const ALL_LANGS")) + "\nexport { T };";
  }
  const exports = {};
  cache.set(file, exports);
  const { outputText } = ts.transpileModule(source, {
    compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.CommonJS, jsx: ts.JsxEmit.ReactJSX }
  });
  function resolve(name) {
    const base = name.startsWith("@/") ? name.slice(2) : path.join(path.dirname(file), name);
    for (const suffix of [".ts", "/index.ts", ".tsx"]) {
      if (fs.existsSync(base + suffix)) return dictionary(base + suffix);
    }
    throw Error("Unknown locale dependency " + name);
  }
  new Function("exports", "require", outputText)(exports, resolve);
  return exports;
}
const { T } = dictionary("context/LanguageContext.tsx");
const locales = ["ht", "fr", "en", "es"];
const routes = fs.readdirSync("app", { recursive: true }).filter(s => /\.[jt]sx?$/.test(s)).sort();
for (const file of routes) {
  const src = fs.readFileSync(path.join("app", file), "utf8");
  const ast = ts.createSourceFile(file, src, ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
  const keys = new Set();
  let presses = 0, ids = 0;
  function visit(n) {
    if (ts.isCallExpression(n) && ts.isIdentifier(n.expression) && n.expression.text === "t" &&
        n.arguments.length && ts.isStringLiteralLike(n.arguments[0])) keys.add(n.arguments[0].text);
    if (ts.isJsxAttribute(n)) {
      if (n.name.getText() === "onPress") presses++;
      if (n.name.getText() === "testID") ids++;
    }
    ts.forEachChild(n, visit);
  }
  visit(ast);
  const gaps = Object.fromEntries(locales.map(lang => [lang, [...keys].filter(k => !T[lang][k])]));
  console.log("SCREEN", JSON.stringify({file, keys:keys.size, presses, ids, gaps,
    safeArea:/SafeArea|insets/.test(src), scroll:/ScrollView|FlatList|SectionList/.test(src)}));
}
