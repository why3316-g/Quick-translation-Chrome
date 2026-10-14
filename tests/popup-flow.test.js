const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

function makePopup({ translatedText = '控制', data = {}, dictionaryEntries = null, localIpaFails = false } = {}) {
  const nodes = new Map();
  const documentEvents = {};
  const requests = [];
  const dictionaryRequests = [];
  const spoken = [];
  function node() {
    const classes = new Set(['is-hidden']);
    const events = {};
    const attributes = {};
    return {
      value: '', textContent: '', style: {}, dataset: {}, children: [], disabled: false, events, attributes,
      classList: {
        add: (...items) => items.forEach((item) => classes.add(item)),
        remove: (...items) => items.forEach((item) => classes.delete(item)),
        contains: (item) => classes.has(item),
        toggle(item, enabled) { if (enabled ?? !classes.has(item)) classes.add(item); else classes.delete(item); }
      },
      addEventListener(type, handler) { events[type] = handler; },
      setAttribute(name, value) { attributes[name] = String(value); },
      setPointerCapture(id) { this.capturedPointer = id; },
      hasPointerCapture(id) { return this.capturedPointer === id; },
      releasePointerCapture() { this.capturedPointer = null; },
      focus() {}, scrollIntoView() {},
      appendChild(child) { this.children.push(child); },
      append(...children) { this.children.push(...children); },
      replaceChildren(...children) { this.children = children; },
      querySelectorAll() { return []; },
      getBoundingClientRect() { return { height: parseFloat(this.style.height) || 64 }; }
    };
  }
  const context = vm.createContext({
    console, setTimeout, clearTimeout, AbortController,
    SpeechSynthesisUtterance: class { constructor(text) { this.text = text; } },
    document: {
      getElementById(id) { if (!nodes.has(id)) nodes.set(id, node()); return nodes.get(id); },
      querySelectorAll() { return []; }, createElement: node,
      addEventListener(event, handler) { documentEvents[event] = handler; }
    },
    window: { setTimeout, clearTimeout, speechSynthesis: { cancel() {}, speak: (utterance) => spoken.push(utterance) } },
    ResizeObserver: class { observe() {} },
    chrome: {
      storage: { local: {
        async get(key) { return { [key]: structuredClone(data[key]) }; },
        async set(patch) { Object.assign(data, structuredClone(patch)); }
      } }, runtime: { getManifest: () => ({ version: 'test' }), getURL: (resource) => `extension-test/${resource}` }
    },
    fetch: async (url, options) => {
      if (url === 'extension-test/data/english-ipa.json' && localIpaFails) throw new Error('missing local resource');
      if (url === 'extension-test/data/english-ipa.json') return { ok: true, json: async () => ({
        control: ['/kənˈtroʊl/', '/kənˈtrəʊl/'], review: ['/rɪˈvjuː/', '/rɪˈvjuː/'], please: ['/pliːz/', '/pliːz/']
      }) };
      if (url.includes('dictionaryapi.dev')) {
        dictionaryRequests.push(url);
        return dictionaryEntries
          ? { status: 200, ok: true, json: async () => typeof dictionaryEntries === 'function' ? dictionaryEntries(url) : dictionaryEntries }
          : { status: 404, ok: false };
      }
      const payload = JSON.parse(options.body);
      requests.push(payload);
      const translations = Array.isArray(payload.q)
        ? payload.q.map(() => ({ translatedText: '中文释义' }))
        : [{ translatedText }];
      return { ok: true, status: 200, json: async () => ({ data: { translations } }) };
    }
  });
  for (const file of ['shared/translation-utils.js', 'shared/translation-candidates.js', 'shared/pronunciation.js', 'storage/local-store.js', 'api/google-translate.js', 'api/dictionary.js', 'shared/release-info.js', 'popup.js']) {
    vm.runInContext(fs.readFileSync(path.join(__dirname, '..', file), 'utf8'), context, { filename: file });
  }
  return { context, nodes, data, requests, dictionaryRequests, spoken, documentEvents };
}

test('English to Chinese renders a fresh Chinese result even without dictionary data', async () => {
  const app = makePopup({ data: { kuaiyi_api_key: 'test-key' } });
  app.nodes.get('sourceInput').value = 'control';
  await vm.runInContext('submitTranslation()', app.context);
  assert.equal(app.nodes.get('translationText').textContent, '控制');
  assert.equal(app.nodes.get('sourcePronunciation').classList.contains('is-hidden'), false);
  assert.ok(app.nodes.get('sourcePronunciationButtons').children.length);
  assert.doesNotMatch(app.nodes.get('appStatus').textContent, /Cannot read/);
});

test('unchanged English cache is bypassed so a new Chinese response can replace it', async () => {
  const app = makePopup({ data: {
    kuaiyi_api_key: 'test-key',
    kuaiyi_cache: { 'en-zh|control': { savedAt: Date.now(), result: { text: 'control', translation: 'control', direction: 'en-zh' } } }
  } });
  app.nodes.get('sourceInput').value = 'control';
  await vm.runInContext('submitTranslation()', app.context);
  assert.equal(app.requests.length, 1);
  assert.equal(app.nodes.get('translationText').textContent, '控制');
});

test('dictionary enrichment adds source IPA and candidates without replacing the Chinese main translation', async () => {
  const app = makePopup({ data: { kuaiyi_api_key: 'test-key' }, dictionaryEntries: [{
    word: 'control', phonetics: [{ text: '/kənˈtroʊl/', audio: 'https://audio.test/control-us.mp3' }],
    meanings: [{ partOfSpeech: 'verb', synonyms: ['manage'], definitions: [{ definition: 'to manage' }] }]
  }] });
  app.nodes.get('sourceInput').value = 'control';
  await vm.runInContext('submitTranslation()', app.context);
  await new Promise(setImmediate);
  assert.equal(app.nodes.get('translationText').textContent, '控制');
  assert.match(app.nodes.get('sourcePhoneticText').textContent, /kənˈtroʊl/);
  assert.equal(app.nodes.get('translationCandidateGroups').children.length, 1);
});

test('a provider returning the English input unchanged is not labelled or saved as a successful Chinese translation', async () => {
  const app = makePopup({ translatedText: 'rendens', data: { kuaiyi_api_key: 'test-key' } });
  app.nodes.get('sourceInput').value = 'rendens';
  await vm.runInContext('submitTranslation()', app.context);
  assert.equal(app.nodes.get('translationText').textContent, '暂未找到中文译文');
  assert.equal(app.nodes.get('retryTranslationButton').classList.contains('is-hidden'), false);
  assert.equal(app.data.kuaiyi_cache?.['en-zh|rendens'], undefined);
  assert.equal(app.data.kuaiyi_history?.length || 0, 0);
});

test('input height defaults to a compact size and the dragged height survives reopening and preference changes', async () => {
  const data = {};
  const app = makePopup({ data });
  await vm.runInContext('initializeInputHeight()', app.context);
  assert.equal(app.nodes.get('sourceInput').style.height, '64px');
  app.nodes.get('sourceInput').style.height = '128px';
  await app.documentEvents.pointerup();
  await vm.runInContext("store.setPreferences({ direction: 'zh-en' })", app.context);
  data.kuaiyi_api_key = 'test-key';
  app.nodes.get('sourceInput').value = 'control';
  await vm.runInContext('submitTranslation()', app.context);
  assert.equal(app.nodes.get('sourceInput').style.height, '128px');
  const reopened = makePopup({ data });
  await vm.runInContext('initializeInputHeight()', reopened.context);
  assert.equal(reopened.nodes.get('sourceInput').style.height, '128px');
});

test('the resize handle responds to pointer dragging and saves the height when the pointer is released', async () => {
  const app = makePopup();
  await vm.runInContext('initializeInputHeight()', app.context);
  const handle = app.nodes.get('inputResizeHandle');
  const event = (screenY) => ({ pointerId: 1, button: 0, screenY, preventDefault() {} });
  handle.events.pointerdown(event(200));
  handle.events.pointermove(event(280));
  assert.equal(app.nodes.get('sourceInput').style.height, '144px');
  await handle.events.pointerup(event(280));
  assert.equal(app.data.kuaiyi_input_height, 144);
  assert.equal(handle.capturedPointer, null);
  assert.equal(handle.attributes['aria-valuenow'], '144');
});

test('resize dragging clamps the height and the keyboard can adjust and persist it', async () => {
  const app = makePopup();
  await vm.runInContext('initializeInputHeight()', app.context);
  const handle = app.nodes.get('inputResizeHandle');
  const event = (screenY) => ({ pointerId: 1, button: 0, screenY, preventDefault() {} });
  handle.events.pointerdown(event(200));
  handle.events.pointermove(event(-200));
  assert.equal(app.nodes.get('sourceInput').style.height, '48px');
  handle.events.pointermove(event(1000));
  assert.equal(app.nodes.get('sourceInput').style.height, '400px');
  await handle.events.pointercancel(event(1000));
  await handle.events.keydown({ key: 'ArrowUp', preventDefault() {} });
  assert.equal(app.nodes.get('sourceInput').style.height, '392px');
  assert.equal(app.data.kuaiyi_input_height, 392);
});

test('English to Chinese keeps IPA at the English source and hides it below the Chinese result', async () => {
  const app = makePopup({ translatedText: '审查', data: { kuaiyi_api_key: 'test-key' } });
  app.nodes.get('sourceInput').value = 'review';
  await vm.runInContext('submitTranslation()', app.context);
  await new Promise(setImmediate);
  assert.match(app.nodes.get('sourcePhoneticText').textContent, /rɪˈvjuː/);
  assert.equal(app.nodes.get('primaryWordPronunciation').classList.contains('is-hidden'), true);
  assert.equal(app.nodes.get('primaryPhoneticText').textContent, '');
  assert.match(app.dictionaryRequests[0], /\/en\/review$/);
});

test('Chinese to English queries the translated English word and shows its IPA only in the result', async () => {
  const app = makePopup({ translatedText: 'review', data: { kuaiyi_api_key: 'test-key' } });
  app.nodes.get('sourceInput').value = '审查';
  await vm.runInContext('submitTranslation()', app.context);
  await new Promise(setImmediate);
  assert.equal(app.nodes.get('sourcePronunciation').classList.contains('is-hidden'), true);
  assert.match(app.nodes.get('primaryPhoneticText').textContent, /rɪˈvjuː/);
  assert.match(app.dictionaryRequests[0], /\/en\/review$/);
});

test('a stale cached headword never decides which English word to query', async () => {
  const app = makePopup({ translatedText: '审查', data: {
    kuaiyi_api_key: 'test-key', kuaiyi_cache: { 'en-zh|review': { savedAt: Date.now(), result: {
      text: 'review', translation: '审查', direction: 'en-zh', rawDictionary: { word: '审查', meanings: [] }
    } } }
  } });
  app.nodes.get('sourceInput').value = 'review';
  await vm.runInContext('submitTranslation()', app.context);
  await new Promise(setImmediate);
  assert.match(app.dictionaryRequests[0], /\/en\/review$/);
  assert.match(app.nodes.get('sourcePhoneticText').textContent, /rɪˈvjuː/);
});

test('late dictionary data cannot overwrite the new English input pronunciation', async () => {
  let resolve;
  const response = new Promise((done) => { resolve = done; });
  const app = makePopup({ translatedText: '审查', data: { kuaiyi_api_key: 'test-key' }, dictionaryEntries: () => response });
  app.nodes.get('sourceInput').value = 'review';
  await vm.runInContext('submitTranslation()', app.context);
  app.nodes.get('sourceInput').value = 'please';
  vm.runInContext("renderSourcePronunciation('please')", app.context);
  resolve([{ word: 'review', phonetics: [{ text: '/rɪˈvjuː/' }], meanings: [] }]);
  await new Promise(setImmediate);
  assert.match(app.nodes.get('sourcePhoneticText').textContent, /pliːz/);
  assert.doesNotMatch(app.nodes.get('sourcePhoneticText').textContent, /vju/);
});

test('regional pronunciation buttons choose corresponding browser speech language when no recording exists', async () => {
  const app = makePopup();
  app.nodes.get('sourceInput').value = 'review';
  vm.runInContext("renderSourcePronunciation('review')", app.context);
  await new Promise(setImmediate);
  const buttons = app.nodes.get('sourcePronunciationButtons').children;
  assert.equal(buttons.length, 2);
  buttons[0].events.click();
  buttons[1].events.click();
  assert.deepEqual(app.spoken.map((utterance) => utterance.lang), ['en-US', 'en-GB']);
  assert.deepEqual(app.spoken.map((utterance) => utterance.text), ['review', 'review']);
});

test('a broken packaged IPA resource gives an actionable message instead of loading forever', async () => {
  const app = makePopup({ localIpaFails: true });
  app.nodes.get('sourceInput').value = 'review';
  vm.runInContext("renderSourcePronunciation('review')", app.context);
  await new Promise(setImmediate);
  assert.match(app.nodes.get('sourcePhoneticText').textContent, /本地音标加载失败.*刷新插件/);
  assert.ok(app.nodes.get('sourcePronunciationButtons').children.length);
});
