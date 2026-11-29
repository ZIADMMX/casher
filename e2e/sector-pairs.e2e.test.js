// Every two sectors on the same install: the store is provisioned as sector A, then switched to sector B (forceOverride),
// like an owner who changes the business type. For each state the app must render without crashing, the data of the first
// sector must survive the switch, and the smart-insights engine must run every detector of both sectors against the real schema.
// 8 sectors have an onboarding preset -> 28 pairs.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const test = require('node:test');
const { _electron: electron } = require('playwright');

const appDirectory = path.resolve(__dirname, '..');
const SECTORS = ['retail', 'grocery', 'cafe_restaurant', 'auto_workshop', 'subscriptions_gym', 'law_firm', 'salon_barbershop', 'crm'];
const PAIRS = SECTORS.flatMap((a, i) => SECTORS.slice(i + 1).map((b) => [a, b]));
const CRASH = /تعذر عرض الصفحة|ReferenceError|TypeError/;

function launch(userData) {
  return electron.launch({
    args: [appDirectory],
    env: { ...process.env, FOX_E2E_USER_DATA_DIR: userData, SESSION_SECRET: 'e2e-test-session-secret' },
    timeout: 60_000,
  });
}

// Provisions `sectorKey`, reloads, and returns what the app and the backend say about the result.
async function provisionAndInspect(page, crashes, sectorKey, { override = false } = {}) {
  const provisioned = await page.evaluate(async ({ sectorKey: key, override: force }) => window.electronAPI.provisionOnboarding({
    sectorKey: key, storeName: `متجر اختبار ${key}`, forceOverride: force,
  }), { sectorKey, override });
  assert.equal(provisioned?.success, true, `provisioning ${sectorKey} failed: ${provisioned?.message}`);

  await page.reload();
  await page.locator('#login-username').waitFor({ state: 'hidden', timeout: 30_000 });
  await page.waitForTimeout(4_000); // let the first page and its lazy chunks mount, where render crashes show up
  assert.equal(await page.getByText('حصلت مشكلة').count(), 0, `${sectorKey}: the app shows its crash screen`);
  assert.deepEqual(crashes, [], `${sectorKey}: renderer errors: ${crashes.join(' | ')}`);

  return page.evaluate(async () => {
    const state = await window.electronAPI.getOnboardingState();
    const products = await window.electronAPI.getAllProductsWithVariants();
    return { selected: state?.data?.selected_sector, completed: state?.data?.is_completed, products: Array.isArray(products) ? products.length : -1 };
  });
}

const insightsOf = (page, sectorKey) => page.evaluate((key) => window.electronAPI.getSmartInsights({ sectorKey: key, limit: 100 }), sectorKey);

function assertInsightsHealthy(result, sectorKey, context) {
  assert.equal(result?.supported, true, `${context}: insights not supported for ${sectorKey}`);
  assert.equal(result.summary.failedDetectors, 0, `${context}: a ${sectorKey} detector failed against the real schema`);
}

for (const [a, b] of PAIRS) {
  test(`${a} + ${b} work together on one install`, async () => {
    const userData = fs.mkdtempSync(path.join(os.tmpdir(), `casher-pair-${a}-${b}-`));
    const crashes = [];
    let app;
    try {
      app = await launch(userData);
      const page = await app.firstWindow();
      page.on('pageerror', (e) => crashes.push(e.message));
      page.on('console', (m) => { if (m.type() === 'error' && CRASH.test(m.text())) crashes.push(m.text().slice(0, 200)); });
      await page.locator('#business-name').waitFor({ state: 'visible' });

      await page.evaluate(async () => {
        const admin = { username: 'pair-admin', password: 'secure-password' };
        await window.electronAPI.createInitialAdmin({ ...admin, phone: '01012345678', email: 'pair-admin@gmail.com' });
        await window.electronAPI.login(admin);
      });

      const first = await provisionAndInspect(page, crashes, a);
      assert.equal(first.selected, a);
      assert.equal(first.completed, 1);
      assert.ok(first.products > 0 || a === 'crm' || a === 'law_firm', `${a}: no catalog was seeded`);
      assertInsightsHealthy(await insightsOf(page, a), a, `after ${a}`);

      const second = await provisionAndInspect(page, crashes, b, { override: true });
      assert.equal(second.selected, b, 'the active sector must switch to the second one');
      assert.ok(second.products >= first.products, `switching to ${b} must not remove ${a}'s catalog (${first.products} -> ${second.products})`);
      assertInsightsHealthy(await insightsOf(page, b), b, `after ${b}`);
      assertInsightsHealthy(await insightsOf(page, a), a, `${a} while ${b} is active`);
    } finally {
      if (app) await app.close();
      fs.rmSync(userData, { recursive: true, force: true });
    }
  });
}
