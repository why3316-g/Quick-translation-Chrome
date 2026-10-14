const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const { createPronunciationClient, combinePronunciation } = require('../shared/pronunciation.js');
const { getPronunciationWord } = require('../shared/translation-utils.js');

test('pronunciation target is English source for en-zh and English result for zh-en', () => {
  assert.equal(getPronunciationWord({ direction: 'en-zh', text: 'Review', translation: '审查' }), 'review');
  assert.equal(getPronunciationWord({ direction: 'zh-en', text: '审查', translation: 'Review' }), 'review');
  assert.equal(getPronunciationWord({ direction: 'en-zh', text: 'a whole sentence', translation: '一句话' }), '');
  assert.equal(getPronunciationWord({ direction: 'en-zh', text: '中文', translation: '中文' }), '');
});

test('local IPA is loaded once and resolves English words without any external dictionary request', async () => {
  let calls = 0;
  const client = createPronunciationClient({ dataUrl: 'local-ipa.json', fetchImpl: async (url) => {
    assert.equal(url, 'local-ipa.json');
    calls += 1;
    return { ok: true, json: async () => ({ review: ['/rɪˈvjuː/', '/rɪˈvjuː/'] }) };
  } });
  await Promise.all([client.load(), client.load()]);
  assert.equal(calls, 1);
  assert.deepEqual(client.get('Review').phoneticVariants.map((entry) => entry.region), ['en-US', 'en-GB']);
  assert.equal(client.get('审查'), null);
  assert.equal(client.get('review this'), null);
  assert.equal(client.get('unknown-word'), null);
});

test('a stale dictionary headword cannot provide another word pronunciation', () => {
  const local = { word: 'review', phonetic: '/rɪˈvjuː/', phoneticVariants: [{ region: 'en-US', text: '/rɪˈvjuː/' }] };
  const result = combinePronunciation({ word: 'teacher', phonetic: '/tiːtʃə/' }, local);
  assert.equal(result.word, 'review');
  assert.equal(result.phonetic, '/rɪˈvjuː/');
});

test('shipped IPA data is complete, reproducible and includes the reported common words', () => {
  const raw = fs.readFileSync(path.join(__dirname, '..', 'data', 'english-ipa.json'));
  const data = JSON.parse(raw);
  const meta = require('../data/ipa-source.json');
  assert.ok(Object.keys(data).length > 100000);
  assert.equal(Object.keys(data).length, meta.totalEntries);
  assert.equal(crypto.createHash('sha256').update(raw).digest('hex'), meta.dataSha256);
  for (const word of ['review', 'please', 'teacher', 'control', 'languages']) assert.ok(data[word]?.some(Boolean), word);
});
