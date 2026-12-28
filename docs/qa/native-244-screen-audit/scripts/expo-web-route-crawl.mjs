#!/usr/bin/env node
/**
 * Expo-web route crawl (NOT iOS Simulator / NOT physical device).
 * Captures screenshots and records PASS/FAIL/BLOCKED for reachable routes.
 * Uses Super Admin secrets only for authenticated subset; never logs passwords.
 */
import fs from "fs";
import path from "path";
import { chromium } from "playwright-core";

const ROOT = "/agent/repos/Flexa-market";
const INV = JSON.parse(
  fs.readFileSync(path.join(ROOT, "docs/qa/native-244-screen-audit/SCREEN_INVENTORY.json"), "utf8"),
);
const OUT_DIR = "/opt/cursor/artifacts/native-244-qa";
const BASE = process.env.EXPO_WEB_BASE || "http://127.0.0.1:8081";
const TRACK = path.join(ROOT, "docs/qa/native-244-screen-audit/TRACKING.json");

fs.mkdirSync(OUT_DIR, { recursive: true });

const GUEST_STATIC = [
  "/",
  "/auth/login",
  "/auth/register",
  "/auth/forgot-password",
  "/auth/login-phone",
  "/search",
  "/music",
  "/music/search",
  "/music/playlists",
  "/cart",
  "/offers",
  "/videos",
  "/tv",
  "/wholesale",
  "/wholesale/search",
  "/wholesale/help",
  "/wholesale/featured",
  "/restaurant",
  "/restaurant/discover",
  "/restaurant/restaurants",
  "/beauty",
  "/beauty/discover",
  "/beauty/categories",
  "/services",
  "/services/discover",
  "/services/categories",
  "/services/digital",
  "/autoparts",
  "/autoparts/categories",
  "/autoparts/stores",
  "/settings",
  "/help-center",
  "/track",
  "/esim",
  "/language-picker",
  "/login",
  "/saved",
];

const SUPERADMIN_STATIC = [
  "/admin",
  "/admin/more",
  "/admin/analytics",
  "/admin/orders",
  "/admin/payments",
  "/wholesale/admin",
  "/profile",
  "/settings",
  "/notifications",
  "/orders",
  "/my-listings",
  "/analytics",
  "/support",
];

function slug(route) {
  return route.replace(/^\//, "").replace(/\//g, "__") || "home";
}

function moduleFor(route) {
  if (route.startsWith("/wholesale")) return "wholesale";
  if (route.startsWith("/restaurant")) return "restaurant";
  if (route.startsWith("/beauty")) return "beauty";
  if (route.startsWith("/services")) return "services";
  if (route.startsWith("/autoparts")) return "autoparts";
  if (route.startsWith("/music")) return "music";
  if (route.startsWith("/admin")) return "admin";
  if (route.startsWith("/auth") || route === "/login") return "auth";
  if (route.startsWith("/settings") || route === "/profile") return "account";
  return "market";
}

async function shot(page, route, role) {
  const mod = moduleFor(route);
  const dir = path.join(OUT_DIR, mod);
  fs.mkdirSync(dir, { recursive: true });
  const file = path.join(dir, `${role}_${slug(route)}.png`);
  await page.screenshot({ path: file, fullPage: true });
  return file;
}

async function openRoute(page, route) {
  const url = `${BASE}${route}`;
  const consoleErrors = [];
  const onConsole = (msg) => {
    if (msg.type() === "error") consoleErrors.push(msg.text().slice(0, 200));
  };
  page.on("console", onConsole);
  let status = "PASS";
  let problems = [];
  try {
    const resp = await page.goto(url, { waitUntil: "networkidle", timeout: 45000 });
    await page.waitForTimeout(1200);
    const bodyText = (await page.locator("body").innerText().catch(() => "")) || "";
    const titleish = bodyText.slice(0, 240).replace(/\s+/g, " ");
    if (!resp || resp.status() >= 500) {
      status = "FAIL";
      problems.push(`HTTP ${resp?.status()}`);
    }
    if (/something went wrong|application error|uncaught|cannot read prop/i.test(bodyText)) {
      status = "FAIL";
      problems.push("error copy visible");
    }
    // blank / near-empty root
    const box = await page.locator("#root, body").first().boundingBox().catch(() => null);
    if (box && box.height < 40) {
      status = "FAIL";
      problems.push("near-empty viewport");
    }
    if (consoleErrors.some((e) => /Invariant Violation|undefined is not|Render Error/i.test(e))) {
      status = "FAIL";
      problems.push(`console: ${consoleErrors[0]}`);
    }
    const evidence = await shot(page, route, "open");
    page.off("console", onConsole);
    return { route, status, problems, evidence, snippet: titleish, consoleErrors: consoleErrors.slice(0, 3) };
  } catch (e) {
    page.off("console", onConsole);
    return { route, status: "FAIL", problems: [String(e).slice(0, 240)], evidence: null, snippet: "", consoleErrors };
  }
}

async function loginSuperAdmin(page) {
  const email = process.env.FLEXA_TEST_SUPERADMIN_EMAIL;
  const password = process.env.FLEXA_TEST_SUPERADMIN_PASSWORD;
  if (!email || !password) return { ok: false, reason: "missing FLEXA_TEST_SUPERADMIN_* secrets" };

  // Prefer API session injection (AsyncStorage web keys) — avoids brittle form automation.
  try {
    const res = await fetch("https://flexamarket.com/api/auth/login", {
      method: "POST",
      headers: { "Content-Type": "application/json", "x-do-app-origin": "1" },
      body: JSON.stringify({ email, password, eulaAccepted: true }),
    });
    const data = await res.json();
    const token = data.token || data.accessToken;
    if (token && data.user) {
      await page.goto(`${BASE}/`, { waitUntil: "domcontentloaded", timeout: 45000 });
      await page.evaluate(
        ([t, u]) => {
          localStorage.setItem("flexamarket_token", t);
          localStorage.setItem("flexamarket_user_cache", JSON.stringify(u));
        },
        [token, data.user],
      );
      await page.goto(`${BASE}/`, { waitUntil: "networkidle", timeout: 45000 });
      await page.waitForTimeout(1500);
      const body = (await page.locator("body").innerText().catch(() => "")) || "";
      const ok = /Fanfan|Super Admin|Admin|Sign out|Log out|My Account/i.test(body) || !/Welcome back/i.test(body);
      if (ok) return { ok: true, reason: "session_injected" };
    }
  } catch (e) {
    // fall through to form login
  }

  await page.goto(`${BASE}/auth/login`, { waitUntil: "networkidle", timeout: 45000 });
  await page.waitForTimeout(800);
  await page.getByTestId("input-email").fill(email);
  await page.getByTestId("input-password").fill(password);
  await page.getByTestId("checkbox-eula").click();
  await page.getByTestId("btn-login").click();
  await page.waitForTimeout(4000);
  const url = page.url();
  const text = await page.locator("body").innerText().catch(() => "");
  const ok = !url.includes("/auth/login") || /Fanfan|Super Admin/i.test(text);
  return { ok, reason: ok ? "form_logged_in" : `still_on_auth url=${url}` };
}

async function main() {
  const browser = await chromium.launch({
    headless: true,
    executablePath: process.env.CHROME_PATH || "/usr/bin/google-chrome-stable",
    args: ["--no-sandbox", "--disable-dev-shm-usage"],
  });
  const page = await browser.newPage({ viewport: { width: 390, height: 844 } });
  const results = [];

  for (const route of GUEST_STATIC) {
    results.push({ ...(await openRoute(page, route)), role: "guest", platform: "expo-web" });
  }

  const login = await loginSuperAdmin(page);
  let authResults = [];
  if (login.ok) {
    for (const route of SUPERADMIN_STATIC) {
      authResults.push({ ...(await openRoute(page, route)), role: "superadmin", platform: "expo-web" });
    }
  } else {
    for (const route of SUPERADMIN_STATIC) {
      authResults.push({
        route,
        status: "BLOCKED",
        problems: [login.reason],
        evidence: null,
        role: "superadmin",
        platform: "expo-web",
      });
    }
  }

  await browser.close();

  const all = [...results, ...authResults];
  const tracking = {
    generatedAt: new Date().toISOString(),
    platform: "expo-web",
    notIosSimulator: true,
    notPhysicalDevice: true,
    inventoryTotalScreens: INV.summary.totalScreens,
    openedAndTested: all.length,
    pass: all.filter((r) => r.status === "PASS").length,
    fail: all.filter((r) => r.status === "FAIL").length,
    blocked: all.filter((r) => r.status === "BLOCKED").length,
    loginSuperAdmin: { ok: login.ok, reason: login.reason },
    results: all,
  };
  fs.writeFileSync(TRACK, JSON.stringify(tracking, null, 2));
  console.log(
    JSON.stringify(
      {
        openedAndTested: tracking.openedAndTested,
        pass: tracking.pass,
        fail: tracking.fail,
        blocked: tracking.blocked,
        login: tracking.loginSuperAdmin,
      },
      null,
      2,
    ),
  );
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
