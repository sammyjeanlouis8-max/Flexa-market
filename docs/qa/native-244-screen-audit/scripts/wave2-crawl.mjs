import { chromium } from 'playwright-core';
import fs from 'fs';

const BASE = 'http://127.0.0.1:8081';
const OUT = '/opt/cursor/artifacts/native-244-qa/wave2';
fs.mkdirSync(OUT, { recursive: true });
const creds = JSON.parse(fs.readFileSync('/cursor/stores/self/flexa-qa-role-credentials.json', 'utf8'));
const byKey = Object.fromEntries(creds.accounts.map((a) => [a.key, a]));
const adminEmail = process.env.FLEXA_TEST_SUPERADMIN_EMAIL;
const adminPassword = process.env.FLEXA_TEST_SUPERADMIN_PASSWORD;

const STATIC_ROUTES = [
  '/(tabs)', '/(tabs)/search', '/(tabs)/inbox', '/(tabs)/music', '/(tabs)/profile', '/(tabs)/cart', '/(tabs)/sell',
  '/+not-found', '/admin-hub-OLD', '/admin-reports', '/admin-moderation',
  '/checkout', '/checkout-success', '/stripe-checkout', '/delivery-tracking',
  '/boost-analytics', '/boost-video', '/boost', '/my-boosts', '/my-videos', '/sales',
  '/addresses', '/notifications', '/edit-profile', '/delete-account', '/kyc', '/subscription',
  '/autoparts/add-product', '/autoparts/center', '/autoparts/inventory', '/autoparts/offers',
  '/autoparts/register', '/autoparts/status', '/autoparts/verification',
  '/beauty/barbershop', '/beauty/book', '/beauty/center', '/beauty/center-calendar',
  '/beauty/center-portfolio', '/beauty/center-services', '/beauty/center-settings',
  '/beauty/center-staff', '/beauty/my-appointments', '/beauty/studio',
  '/music/library', '/music/now-playing', '/music/profile', '/music/upload', '/music/sponsored-ads', '/music/playlist/1',
  '/restaurant/add', '/restaurant/cart', '/restaurant/checkout', '/restaurant/owner',
  '/restaurant/owner/dishes', '/restaurant/owner/menu', '/restaurant/owner/orders',
  '/restaurant/owner/reservations', '/restaurant/owner/settings', '/restaurant/owner/identity',
  '/restaurant/owner/food-safety', '/restaurant/food-trucks', '/restaurant/home-kitchens',
  '/restaurant/admin/countries', '/restaurant/my-orders', '/restaurant/my-reservations', '/restaurant/favorites',
  '/services/book', '/services/center', '/services/center-calendar', '/services/center-portfolio',
  '/services/center-revenue', '/services/center-reviews', '/services/center-services',
  '/services/center-settings', '/services/center-staff', '/services/favorites', '/services/incident',
  '/services/map', '/services/my-bookings', '/services/pins', '/services/quote',
  '/services/safety', '/services/studio', '/services/verification', '/services/barbershop',
  '/services/digital/sell',
  '/settings/help', '/settings/identity', '/settings/notifications', '/settings/payments',
  '/settings/privacy', '/settings/security', '/settings/videos',
  '/delivery/deliveries', '/driver/dashboard', '/driver-job',
  '/wholesale/blocked', '/wholesale/compare', '/wholesale/deals', '/wholesale/disputes',
  '/wholesale/favorites', '/wholesale/featured', '/wholesale/map', '/wholesale/notifications',
  '/wholesale/pickup', '/wholesale/recent', '/wholesale/verification', '/wholesale/warehouses',
  '/wholesale/categories', '/wholesale/inquiries', '/wholesale/seller', '/wholesale/seller/dashboard',
  '/wholesale/seller/new', '/wholesale/seller/inventory', '/wholesale/seller/warehouse',
  '/wholesale/seller/profile', '/wholesale/seller/settings', '/wholesale/seller/analytics',
  '/wholesale/seller/customers', '/wholesale/seller/earnings', '/wholesale/seller/documents',
  '/wholesale/seller/drafts', '/wholesale/seller/media', '/wholesale/seller/onboarding',
  '/wholesale/seller/plans', '/wholesale/seller/reviews', '/wholesale/seller/team',
  '/wholesale/seller/tiers', '/wholesale/seller/hours', '/wholesale/seller/availability',
  '/wholesale/seller/archived', '/wholesale/seller/boost', '/wholesale/seller/inquiries',
  '/wholesale/admin/categories', '/wholesale/admin/chats', '/wholesale/admin/countries',
  '/wholesale/admin/flags', '/wholesale/admin/products', '/wholesale/admin/reports',
  '/wholesale/admin/sellers', '/wholesale/admin/warehouses',
  '/listing/1', '/listings/1', '/shop/1', '/profile/1', '/chat/75',
  '/orders', '/orders/1', '/support/1', '/admin/support/1',
  '/autoparts/1', '/autoparts/product/1', '/beauty/1', '/restaurant/1', '/services/1',
  '/services/digital/1', '/wholesale/products/1', '/wholesale/stores/1',
  '/wholesale/country/HT', '/wholesale/city/Port-au-Prince', '/wholesale/categories/food',
  '/wholesale/inquiries/1', '/wholesale/quotes/1', '/wholesale/seller/products/1/edit',
  '/videos/watch', '/track/TEST', '/legal/privacy',
];

async function login(page, email, password) {
  const res = await fetch('https://flexamarket.com/api/auth/login', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'x-do-app-origin': '1' },
    body: JSON.stringify({ email, password, eulaAccepted: true }),
  });
  const data = await res.json();
  if (!data.token) throw new Error(`login failed ${res.status}`);
  await page.goto(BASE + '/', { waitUntil: 'domcontentloaded', timeout: 45000 });
  await page.evaluate(([t, u]) => {
    localStorage.setItem('flexamarket_token', t);
    localStorage.setItem('flexamarket_user_cache', JSON.stringify(u));
  }, [data.token, data.user]);
  await page.reload({ waitUntil: 'networkidle', timeout: 45000 });
  await page.waitForTimeout(400);
  return data.user;
}

async function open(page, route, role) {
  try {
    const resp = await page.goto(BASE + route, { waitUntil: 'domcontentloaded', timeout: 35000 });
    await page.waitForTimeout(500);
    const text = (await page.locator('body').innerText().catch(() => '')) || '';
    let status = 'PASS';
    const problems = [];
    if (/something went wrong|application error|uncaught|cannot read prop/i.test(text)) {
      status = 'FAIL';
      problems.push('error chrome');
    }
    if (!text.trim() || text.trim().length < 3) {
      status = 'FAIL';
      problems.push('empty body');
    }
    const slug = route.replace(/\//g, '__').replace(/[^\w.-]+/g, '_').slice(0, 100);
    const file = `${OUT}/${role}_${slug}.png`;
    await page.screenshot({ path: file, fullPage: true });
    return { route, role, status, problems, evidence: file, http: resp?.status() ?? 0, snippet: text.slice(0, 100).replace(/\s+/g, ' ') };
  } catch (e) {
    return { route, role, status: 'FAIL', problems: [String(e).slice(0, 180)], evidence: null, http: 0, snippet: '' };
  }
}

const browser = await chromium.launch({
  headless: true,
  executablePath: '/usr/bin/google-chrome-stable',
  args: ['--no-sandbox', '--disable-dev-shm-usage'],
});
const page = await browser.newPage({ viewport: { width: 390, height: 844 } });
const results = [];

for (const route of [
  '/listing/1', '/listings/1', '/shop/1', '/music/library', '/music/playlist/1',
  '/beauty/barbershop', '/beauty/studio', '/services/barbershop', '/services/studio',
  '/restaurant/food-trucks', '/restaurant/home-kitchens', '/wholesale/featured',
  '/wholesale/categories', '/wholesale/warehouses', '/wholesale/map', '/+not-found',
  '/legal/privacy', '/track/TEST', '/videos/watch',
]) {
  results.push(await open(page, route, 'guest'));
}

const sessions = [
  ['buyer', byKey.buyer],
  ['seller', byKey.seller],
  ['admin', byKey.admin],
  ['superadmin', { email: adminEmail, password: adminPassword }],
];

for (const [role, c] of sessions) {
  if (!c?.email || !c?.password) {
    results.push({ route: '*', role, status: 'BLOCKED', problems: ['missing creds'] });
    continue;
  }
  try {
    await login(page, c.email, c.password);
  } catch (e) {
    results.push({ route: '*', role, status: 'BLOCKED', problems: [String(e)] });
    continue;
  }
  let subset = STATIC_ROUTES;
  if (role === 'buyer') {
    subset = STATIC_ROUTES.filter((r) => !r.startsWith('/wholesale/seller') && !r.startsWith('/wholesale/admin') && !r.startsWith('/admin') && !r.includes('/owner'));
  }
  for (const route of subset) {
    results.push(await open(page, route, role));
  }
}

await browser.close();
const summary = {
  generatedAt: new Date().toISOString(),
  platform: 'expo-web',
  opened: results.length,
  pass: results.filter((r) => r.status === 'PASS').length,
  fail: results.filter((r) => r.status === 'FAIL').length,
  blocked: results.filter((r) => r.status === 'BLOCKED').length,
  fails: results.filter((r) => r.status === 'FAIL'),
  results,
};
fs.writeFileSync('/agent/repos/Flexa-market/docs/qa/native-244-screen-audit/WAVE2_CRAWL.json', JSON.stringify(summary, null, 2));
console.log(JSON.stringify({
  opened: summary.opened,
  pass: summary.pass,
  fail: summary.fail,
  blocked: summary.blocked,
  failRoutes: summary.fails.slice(0, 40).map((f) => ({ route: f.route, role: f.role, problems: f.problems })),
}, null, 2));
