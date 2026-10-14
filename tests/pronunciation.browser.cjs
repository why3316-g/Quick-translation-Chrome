// Local browser validation with the shipped IPA data and mocked translation.
// The dictionary request is deliberately hung/aborted; no real API key is used.
const assert = require('node:assert/strict');
const path = require('node:path');
const os = require('node:os');
const { pathToFileURL } = require('node:url');
const { chromium } = require('playwright');

(async () => {
  const browser = await chromium.launch({ headless: true, args: ['--allow-file-access-from-files'],
    ...(process.env.CHROME_TEST_EXECUTABLE ? { executablePath: process.env.CHROME_TEST_EXECUTABLE } : {})
  });
  try {
    const context = await browser.newContext({ viewport: { width: 400, height: 720 } });
    await context.addInitScript(() => {
      localStorage.setItem('kuaiyi_api_key', JSON.stringify('browser-test-key'));
      Object.defineProperty(window, 'chrome', { configurable: true, value: {
        storage: { local: {
          async get(key) { return { [key]: JSON.parse(localStorage.getItem(key) || 'null') ?? undefined }; },
          async set(values) { for (const [key, value] of Object.entries(values)) localStorage.setItem(key, JSON.stringify(value)); }
        } }, runtime: { getManifest: () => ({ version: 'browser-test' }), getURL: (resource) => new URL(resource, location.href).href },
        tabs: { query: async () => [] }
      } });
    });
    await context.route('https://**/*', (route) => route.abort());
    await context.route('https://translation.googleapis.com/**', async (route) => {
      const request = route.request().postDataJSON();
      const map = { review: '审查', please: '请', '审查': 'review' };
      await route.fulfill({ contentType: 'application/json', body: JSON.stringify({ data: { translations: [
        { translatedText: map[request.q] || request.q }
      ] } }) });
    });
    const dictionaryWords = [];
    let hangDictionary = true;
    await context.route('https://api.dictionaryapi.dev/**', (route) => {
      dictionaryWords.push(decodeURIComponent(route.request().url().split('/').pop()));
      if (!hangDictionary) return route.abort();
      // Leave the request pending to exercise the app's six-second timeout.
    });
    const page = await context.newPage();
    const errors = [];
    page.on('pageerror', (error) => errors.push(error.message));
    await page.goto(pathToFileURL(path.resolve(__dirname, '..', 'popup.html')).href);
    await page.locator('#sourceInput').fill('review');
    const start = Date.now();
    await page.waitForFunction(() => document.getElementById('sourcePhoneticText').textContent.includes('/rɪˈvjuː/'));
    const offlineReadyMs = Date.now() - start;
    assert.equal(await page.locator('#sourcePronunciationButtons button').count(), 2);
    await page.locator('#translateButton').click();
    await page.waitForFunction(() => document.getElementById('translationText').textContent === '审查');
    assert.equal(await page.locator('#primaryWordPronunciation').isVisible(), false);
    await page.waitForFunction(() => document.getElementById('emptyTranslationCandidates').textContent.includes('失败'), { timeout: 9000 });
    assert.match(await page.locator('#sourcePhoneticText').textContent(), /rɪˈvjuː/);
    const enZhScreenshot = path.join(os.tmpdir(), 'kuaiyi-ipa-en-zh.png');
    await page.screenshot({ path: enZhScreenshot });
    hangDictionary = false;
    await page.locator('#sourceInput').fill('please');
    await page.waitForFunction(() => document.getElementById('sourcePhoneticText').textContent.includes('/pliːz/'));
    await page.locator('#translateButton').click();
    await page.waitForFunction(() => document.getElementById('translationText').textContent === '请');
    assert.equal(await page.locator('#primaryWordPronunciation').isVisible(), false);
    await page.locator('#sourceInput').fill('审查');
    await page.locator('#translateButton').click();
    await page.waitForFunction(() => document.getElementById('primaryPhoneticText').textContent.includes('/rɪˈvjuː/'));
    assert.equal(await page.locator('#translationText').textContent(), 'review');
    assert.equal(await page.locator('#sourcePronunciation').isVisible(), false);
    assert.equal(await page.locator('#primaryPronunciationButtons button').count(), 2);
    assert.ok(dictionaryWords.includes('review') && dictionaryWords.includes('please'));
    assert.ok(dictionaryWords.every((word) => /^[a-z]+$/.test(word)));
    const zhEnScreenshot = path.join(os.tmpdir(), 'kuaiyi-ipa-zh-en.png');
    await page.screenshot({ path: zhEnScreenshot });
    assert.deepEqual(errors, []);
    console.log(JSON.stringify({ offlineReadyMs, dictionaryWords, enZhSourceIPA: true, zhEnResultIPA: true, IPAStillVisibleAfterTimeout: true, errors, enZhScreenshot, zhEnScreenshot }));
  } finally {
    await browser.close();
  }
})().catch((error) => { console.error(error); process.exitCode = 1; });
