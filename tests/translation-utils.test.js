const test = require('node:test');
const assert = require('node:assert/strict');
const utils = require('../shared/translation-utils.js');

test('detects Chinese, English, mixed and unknown text', () => {
  assert.equal(utils.detectLanguage('你好，世界'), 'zh');
  assert.equal(utils.detectLanguage('hello world'), 'en');
  assert.equal(utils.detectLanguage('hello 世界'), 'mixed');
  assert.equal(utils.detectLanguage('  123 !!! '), 'unknown');
});

test('resolves translation direction and language pair', () => {
  assert.equal(utils.resolveDirection('auto', '你好'), 'zh-en');
  assert.equal(utils.resolveDirection('auto', 'hello'), 'en-zh');
  assert.deepEqual(utils.getLanguagePair('zh-en', '你好'), {
    direction: 'zh-en', source: 'zh-CN', target: 'en'
  });
});

test('validates and normalizes input', () => {
  assert.deepEqual(utils.validateInput('  hello\nworld  '), {
    valid: true, code: null, text: 'hello world', message: ''
  });
  assert.equal(utils.validateInput('   ').code, 'EMPTY');
  assert.equal(utils.validateInput('a'.repeat(utils.MAX_INPUT_LENGTH + 1)).code, 'TOO_LONG');
  assert.equal(utils.isEnglishWord("don't"), true);
  assert.equal(utils.isEnglishWord('hello world'), false);
});

test('creates stable cache keys and readable relative times', () => {
  assert.equal(utils.makeCacheKey(' Hello ', 'en-zh'), 'en-zh|hello');
  assert.equal(utils.formatRelativeTime(Date.now() - 30 * 1000), '刚刚');
  assert.equal(utils.formatRelativeTime(Date.now() - 3 * 60 * 1000), '3 分钟前');
});

test('formats parts of speech for both translation directions', () => {
  assert.equal(utils.formatPartOfSpeech('noun', 'en-zh'), '名词');
  assert.equal(utils.formatPartOfSpeech('verb', 'en-zh'), '动词');
  assert.equal(utils.formatPartOfSpeech('adjective', 'zh-en'), 'adj.');
  assert.equal(utils.formatPartOfSpeech('unknown', 'en-zh'), 'unknown');
});
