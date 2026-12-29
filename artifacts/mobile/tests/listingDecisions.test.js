const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const ts = require("typescript");

// Execute the screen component and real API helper with a simulated native
// confirmation dialog and HTTP transport. Never send a moderation request.
function load(source, imports = {}, fetch) {
  const code = fs.readFileSync(path.join(__dirname, "..", source), "utf8");
  const { outputText } = ts.transpileModule(code, { fileName: source, compilerOptions: {
    module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, jsx: ts.JsxEmit.React,
  } });
  const exports = {};
  new Function("exports", "require", "fetch", outputText)(exports, name => {
    assert.ok(imports[name], name);
    return imports[name];
  }, fetch);
  return exports;
}

const roles = load("lib/adminAccess.ts");
const labels = load("locales/controlCopy.ts");
function render(user, props = {}, token = "test-only", status = 200) {
  const calls = [], alerts = [];
  let completed = 0;
  const request = load("lib/request.ts", {
    "./api": { getApiBase: () => "/api" },
    "./nativeStoreUa": { withNativeStoreHeaders: headers => headers },
  }, async (url, options) => {
    calls.push({ url, ...options });
    return { ok: status < 400, status, json: async () => ({}) };
  });
  const { ListingDecisions } = load("components/admin/ListingDecisions.tsx", {
    react: {
      default: { createElement: (tag, props, ...children) => ({ tag, ...props, children }) },
      useRef: current => ({ current }), useState: value => [value, () => {}],
    },
    "@/lib/actionAlert": load("lib/actionAlert.ts", {
      "react-native": { Alert: { alert: (...args) => alerts.push(args) } },
    }),
    "react-native": { StyleSheet: { create: x => x },
      Pressable: "button", Text: "text", View: "view" },
    "@/context/AuthContext": { useAuth: () => ({ user, token }) },
    "@/context/LanguageContext": { useLanguage: () => ({ lang: "ht" }) },
    "@/lib/adminAccess": roles, "@/lib/request": request, "@/locales/controlCopy": labels,
  });
  const view = ListingDecisions({ id: 42, title: "Test", onComplete: () => completed++, ...props });
  return { buttons: view?.children.filter(Boolean) ?? [], calls, alerts, completed: () => completed };
}

test("Only signed-in, eligible admins get listing actions", () => {
  for (const user of [null, {role:"user"}, {role:"support", isAdmin:true}, {role:"moderator"},
    {role:"admin", isAdminSuspended:true}]) assert.equal(render(user).buttons.length, 0);
  assert.equal(render({role:"admin"}, {}, null).buttons.length, 0);
  assert.equal(render({role:"admin"}, {id:0}).buttons.length, 0);
  assert.deepEqual(render({role:"admin"}, {rejected:true}).buttons.map(x => x.testID), ["admin-delete-42"]);
  for (const lang of ["en","ht","es","fr"]) {
    for (const value of Object.values(labels.controlCopy(lang))) assert.ok(value.trim());
  }
});

for (const role of ["admin", "super_admin"]) {
  for (const [index, label] of ["Rejte", "Efase"].entries()) {
    test(role + " " + label + " requires confirmation and sends exactly one authorized request", async () => {
      const ui = render({ role });
      const button = ui.buttons[index];
      assert.equal(button.children[0].children[0], label);
      button.onPress();
      button.onPress();
      assert.equal(ui.alerts.length, 1);
      ui.alerts[0][2][0].onPress();
      assert.equal(ui.calls.length, 0);
      button.onPress();
      const accept = ui.alerts[1][2][1].onPress;
      await Promise.all([accept(), accept()]);
      assert.equal(ui.calls.length, 1);
      const call = ui.calls[0];
      assert.equal(call.headers.Authorization, "Bearer test-only");
      assert.equal(call.method, index ? "DELETE" : "POST");
      assert.equal(call.url, index ? "/api/listings/42" : "/api/admin/moderation/42/reject");
      if (!index) assert.ok(JSON.parse(call.body).reason.trim());
      assert.equal(ui.completed(), 1);
    });
  }
}

test("Scope denial does not dismiss the listing or report success", async () => {
  const ui = render({role:"admin"}, {}, "test-only", 403);
  ui.buttons[1].onPress();
  await ui.alerts[0][2][1].onPress();
  assert.equal(ui.completed(), 0);
  assert.equal(ui.alerts[1][0], labels.controlCopy("ht").failure);
  ui.buttons[0].onPress();
  assert.equal(ui.alerts.length, 3);
});
