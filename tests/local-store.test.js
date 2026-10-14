const test = require('node:test');
const assert = require('node:assert/strict');
const { createLocalStore } = require('../storage/local-store.js');

function makeStorage() {
  const data = {};
  return {
    data,
    async get(key) {
      if (typeof key === 'string') return { [key]: data[key] };
      return Object.fromEntries(key.map((item) => [item, data[item]]));
    },
    async set(values) { Object.assign(data, values); }
  };
}

test('stores API key and merges preferences', async () => {
  const storage = makeStorage();
  const store = createLocalStore(storage);
  await store.setApiKey('  secret  ');
  assert.equal(await store.getApiKey(), 'secret');
  assert.deepEqual(await store.setPreferences({ direction: 'en-zh' }), {
    direction: 'en-zh', lastInput: ''
  });
});

test('deduplicates and limits history', async () => {
  const storage = makeStorage();
  const store = createLocalStore(storage);
  await store.saveResult({ text: 'hello', direction: 'en-zh', translation: '你好' });
  await store.saveResult({ text: 'hello', direction: 'en-zh', translation: '您好' });
  assert.equal((await store.getHistory()).length, 1);
  for (let i = 0; i < 35; i += 1) {
    await store.saveResult({ text: `word-${i}`, direction: 'en-zh', translation: `词-${i}` });
  }
  assert.equal((await store.getHistory()).length, 30);
});

test('toggles favorites and expires stale cache', async () => {
  const storage = makeStorage();
  const store = createLocalStore(storage);
  const result = { text: 'kind', direction: 'en-zh', translation: '友善的' };
  assert.equal((await store.toggleFavorite(result)).active, true);
  assert.equal((await store.toggleFavorite(result)).active, false);
  await store.setCached('key', result);
  assert.equal((await store.getCached('key')).translation, '友善的');
  storage.data.kuaiyi_cache.key.savedAt = Date.now() - 25 * 60 * 60 * 1000;
  assert.equal(await store.getCached('key'), null);
});

test('caches candidate dictionaries case-insensitively and expires them', async () => {
  const storage = makeStorage();
  const store = createLocalStore(storage);
  await store.setDictionaryCached('Exam', { word: 'exam' });
  assert.deepEqual(await store.getDictionaryCached('exam'), { word: 'exam' });
  storage.data.kuaiyi_dictionary_cache.exam.savedAt = Date.now() - 25 * 60 * 60 * 1000;
  assert.equal(await store.getDictionaryCached('EXAM'), null);
});

test('limits candidate dictionary cache to 100 words', async () => {
  const storage = makeStorage();
  const store = createLocalStore(storage);
  for (let index = 0; index < 105; index += 1) {
    await store.setDictionaryCached(`word-${index}`, { word: `word-${index}` });
  }
  assert.equal(Object.keys(storage.data.kuaiyi_dictionary_cache).length, 100);
});

test('clears favorites without touching history', async () => {
  const storage = makeStorage();
  const store = createLocalStore(storage);
  await store.toggleFavorite({ text: 'kind', direction: 'en-zh', translation: '友善的' });
  await store.saveResult({ text: 'hello', direction: 'en-zh', translation: '你好' });
  await store.clearFavorites();
  assert.deepEqual(await store.getFavorites(), []);
  assert.equal((await store.getHistory()).length, 1);
});
