const test = require('node:test');
const assert = require('node:assert/strict');
const { createGoogleTranslator } = require('../api/google-translate.js');
const { createDictionaryClient, detectAudioRegion } = require('../api/dictionary.js');

function response(body, status = 200) {
  return { ok: status >= 200 && status < 300, status, async json() { return body; } };
}

test('translates with Google Cloud v2 and includes source when provided', async () => {
  let request;
  const translator = createGoogleTranslator({
    fetchImpl: async (url, options) => {
      request = { url, options };
      return response({ data: { translations: [{ translatedText: '你好', detectedSourceLanguage: 'en' }] } });
    }
  });
  const result = await translator.translate({ text: 'hello', source: 'en', target: 'zh-CN', apiKey: 'local-key' });
  assert.equal(result.translation, '你好');
  assert.match(request.url, /translation\.googleapis\.com/);
  assert.equal(request.url.includes('key='), false);
  assert.equal(request.options.headers['x-goog-api-key'], 'local-key');
  assert.deepEqual(JSON.parse(request.options.body), { q: 'hello', target: 'zh-CN', format: 'text', source: 'en' });
});

test('maps Google errors to actionable codes', async () => {
  const translator = createGoogleTranslator({ fetchImpl: async () => response({ error: { message: 'quota' } }, 429) });
  await assert.rejects(() => translator.translate({ text: 'hello', target: 'zh-CN', apiKey: 'key' }), (error) => error.code === 'QUOTA');
  await assert.rejects(() => translator.translate({ text: 'hello', target: 'zh-CN' }), (error) => error.code === 'MISSING_KEY');
});

test('translates a batch of detail strings in one request', async () => {
  let payload;
  const translator = createGoogleTranslator({
    fetchImpl: async (url, options) => {
      payload = JSON.parse(options.body);
      return response({ data: { translations: [
        { translatedText: '公司' },
        { translatedText: '她很友善。' }
      ] } });
    }
  });
  const result = await translator.translateBatch({
    texts: ['a company', 'She is kind.'], source: 'en', target: 'zh-CN', apiKey: 'local-key'
  });
  assert.deepEqual(payload.q, ['a company', 'She is kind.']);
  assert.deepEqual(result.map((item) => item.translation), ['公司', '她很友善。']);
});

test('normalizes dictionary phonetics, audio, meanings and examples', async () => {
  let calledUrl = '';
  const dictionary = createDictionaryClient({
    fetchImpl: async (url) => {
      calledUrl = url;
      return response([{
        word: 'kind', phonetic: '/kaɪnd/', phonetics: [{ text: '/kaɪnd/', audio: 'https://audio.test/kind--_gb_1.mp3' }, { audio: 'https://audio.test/kind--_us_1.mp3' }],
        meanings: [{ partOfSpeech: 'adjective', definitions: [{ definition: 'having a friendly nature', example: 'She is kind.' }] }]
      }]);
    }
  });
  const result = await dictionary.lookup('kind');
  assert.match(calledUrl, /\/en\/kind$/);
  assert.equal(result.phonetic, '/kaɪnd/');
  assert.deepEqual(result.audioUrls, ['https://audio.test/kind--_gb_1.mp3', 'https://audio.test/kind--_us_1.mp3']);
  assert.deepEqual(result.audioVariants.map((item) => item.region), ['en-GB', 'en-US']);
  assert.equal(result.meanings[0].definitions[0].example, 'She is kind.');
});

test('keeps synonyms from every dictionary entry and part of speech', async () => {
  const dictionary = createDictionaryClient({
    fetchImpl: async () => response([
      { word: 'test', phonetics: [], meanings: [{
        partOfSpeech: 'noun', synonyms: ['exam'], definitions: [{ definition: 'an assessment', example: 'Take a test.', synonyms: ['trial'] }]
      }] },
      { word: 'test', phonetics: [], meanings: [{
        partOfSpeech: 'verb', synonyms: ['check'], definitions: [{ definition: 'to assess', synonyms: ['examine'] }]
      }] }
    ])
  });
  const result = await dictionary.lookup('test');
  assert.deepEqual(result.meanings.map((meaning) => meaning.partOfSpeech), ['noun', 'verb']);
  assert.deepEqual(result.meanings[0].synonyms, ['exam', 'trial']);
  assert.deepEqual(result.meanings[0].definitions[0].synonyms, ['trial']);
  assert.deepEqual(result.meanings[1].synonyms, ['check', 'examine']);
});

test('detects pronunciation regions without guessing unknown audio', () => {
  assert.equal(detectAudioRegion('https://audio.test/word--_gb_1.mp3'), 'en-GB');
  assert.equal(detectAudioRegion('https://audio.test/word--_us_1.mp3'), 'en-US');
  assert.equal(detectAudioRegion('https://audio.test/word.mp3'), null);
});

test('treats missing dictionary words as an optional result', async () => {
  const dictionary = createDictionaryClient({ fetchImpl: async () => response({}, 404) });
  assert.equal(await dictionary.lookup('not-a-word'), null);
});

test('dictionary requests reject Chinese before contacting the English dictionary', async () => {
  let calls = 0;
  const dictionary = createDictionaryClient({ fetchImpl: async () => { calls += 1; return response({}, 404); } });
  await assert.rejects(() => dictionary.lookup('审查'), (error) => error.code === 'INVALID_WORD');
  assert.equal(calls, 0);
});

test('dictionary timeout ends a hanging request with a distinguishable connection failure', { timeout: 500 }, async () => {
  let signal;
  const dictionary = createDictionaryClient({ timeoutMs: 20, fetchImpl: async (url, options) => {
    signal = options.signal;
    return new Promise(() => {});
  } });
  await assert.rejects(() => dictionary.lookup('review'), (error) => error.code === 'TIMEOUT');
  assert.equal(signal.aborted, true);
});
