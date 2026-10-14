const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

function makePopup({ translatedText = '控制', data = {}, dictionaryEntries = null } = {}) {
  const nodes = new Map();
  const documentEvents = {};
  const requests = [];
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
    console, setTimeout, clearTimeout,
    document: {
      getElementById(id) { if (!nodes.has(id)) nodes.set(id, node()); return nodes.get(id); },
      querySelectorAll() { return []; }, createElement: node,
      addEventListener(event, handler) { documentEvents[event] = handler; }
    },
    window: { setTimeout, clearTimeout },
    ResizeObserver: class { observe() {} },
    chrome: {
      storage: { local: {
        async get(key) { return { [key]: structuredClone(data[key]) }; },
        async set(patch) { Object.assign(data, structuredClone(patch)); }
      } }, runtime: { getManifest: () => ({ version: 'test' }) }
    },
    fetch: async (url, options) => {
      if (url.includes('dictionaryapi.dev')) return dictionaryEntries
        ? { status: 200, ok: true, json: async () => dictionaryEntries }
        : { status: 404, ok: false };
      const payload = JSON.parse(options.body);
      requests.push(payload);
      const translations = Array.isArray(payload.q)
        ? payload.q.map(() => ({ translatedText: '中文释义' }))
        : [{ translatedText }];
      return { ok: true, status: 200, json: async () => ({ data: { translations } }) };
    }
  });
  for (const file of ['shared/translation-utils.js', 'shared/translation-candidates.js', 'storage/local-store.js', 'api/google-translate.js', 'api/dictionary.js', 'shared/release-info.js', 'popup.js']) {
    vm.runInContext(fs.readFileSync(path.join(__dirname, '..', file), 'utf8'), context, { filename: file });
  }
  return { context, nodes, data, requests, documentEvents };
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
