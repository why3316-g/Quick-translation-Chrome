// Optional browser validation: provide Playwright through NODE_PATH and an installed
// Chromium through CHROME_TEST_EXECUTABLE. No API key or network service is used.
const assert = require('node:assert/strict');
const path = require('node:path');
const os = require('node:os');
const { pathToFileURL } = require('node:url');
const { chromium } = require('playwright');

(async () => {
  const browser = await chromium.launch({
    headless: true,
    args: ['--allow-file-access-from-files'],
    ...(process.env.CHROME_TEST_EXECUTABLE ? { executablePath: process.env.CHROME_TEST_EXECUTABLE } : {})
  });
  try {
    const context = await browser.newContext({ viewport: { width: 400, height: 650 } });
    await context.addInitScript(() => {
      Object.defineProperty(window, 'chrome', { configurable: true, value: {
        storage: { local: {
          async get(key) { return { [key]: JSON.parse(localStorage.getItem(key) || 'null') ?? undefined }; },
          async set(values) { for (const [key, value] of Object.entries(values)) localStorage.setItem(key, JSON.stringify(value)); }
        } },
        runtime: { getManifest: () => ({ version: 'browser-validation' }), getURL: (resource) => new URL(resource, location.href).href },
        tabs: { query: async () => [] }
      } });
    });
    const page = await context.newPage();
    const errors = [];
    page.on('pageerror', (error) => errors.push(error.message));
    await page.goto(pathToFileURL(path.resolve(__dirname, '..', 'popup.html')).href);
    const height = () => page.locator('#sourceInput').evaluate((input) => input.getBoundingClientRect().height);
    await page.waitForFunction(() => document.getElementById('sourceInput').style.height === '64px');
    assert.equal(await height(), 64);
    const handle = page.locator('#inputResizeHandle');
    const arrow = handle.locator('span');
    const handleBox = await handle.boundingBox();
    const cardBox = await page.locator('.input-card').boundingBox();
    assert.ok(Math.abs(handleBox.y + handleBox.height / 2 - cardBox.y - cardBox.height) <= 2);
    assert.equal(await arrow.evaluate((element) => getComputedStyle(element).opacity), '0');
    await handle.hover();
    await page.waitForFunction(() => getComputedStyle(document.querySelector('#inputResizeHandle span')).opacity === '1');
    await page.mouse.move(10, 10);
    await page.waitForFunction(() => getComputedStyle(document.querySelector('#inputResizeHandle span')).opacity === '0');
    async function drag(delta) {
      const box = await page.locator('#inputResizeHandle').boundingBox();
      const x = box.x + box.width / 2;
      const y = box.y + box.height / 2;
      await page.mouse.move(x, y);
      await page.mouse.down();
      await page.mouse.move(x, y + delta, { steps: 8 });
      await page.mouse.up();
    }
    await drag(96);
    assert.equal(await height(), 160);
    await page.waitForFunction(() => JSON.parse(localStorage.getItem('kuaiyi_input_height')) === 160);
    await page.reload();
    await page.waitForFunction(() => document.getElementById('sourceInput').style.height === '160px');
    assert.equal(await height(), 160);
    await drag(-80);
    assert.equal(await height(), 80);
    await page.waitForFunction(() => JSON.parse(localStorage.getItem('kuaiyi_input_height')) === 80);
    await page.locator('#inputResizeHandle').focus();
    await page.keyboard.press('ArrowDown');
    assert.equal(await height(), 88);
    await page.waitForFunction(() => JSON.parse(localStorage.getItem('kuaiyi_input_height')) === 88);
    await page.reload();
    await page.waitForFunction(() => document.getElementById('sourceInput').style.height === '88px');
    await page.locator('#sourceInput').fill('languages');
    await page.mouse.move(10, 10);
    await page.waitForFunction(() => getComputedStyle(document.querySelector('#inputResizeHandle span')).opacity === '0');
    const screenshot = path.join(os.tmpdir(), 'kuaiyi-input-resize-validated.png');
    await page.screenshot({ path: screenshot });
    await handle.hover();
    await page.waitForFunction(() => getComputedStyle(document.querySelector('#inputResizeHandle span')).opacity === '1');
    const hoverScreenshot = path.join(os.tmpdir(), 'kuaiyi-input-resize-hover.png');
    await page.screenshot({ path: hoverScreenshot });
    assert.deepEqual(errors, []);
    console.log(JSON.stringify({ arrowHiddenNormally: true, arrowShownOnHover: true, initial: 64, dragDown: 160, restored: 160, dragUp: 80, keyboard: 88, errors, screenshot, hoverScreenshot }));
  } finally {
    await browser.close();
  }
})().catch((error) => { console.error(error); process.exitCode = 1; });
