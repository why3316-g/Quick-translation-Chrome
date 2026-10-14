(function (root, factory) {
  const api = factory();
  root.KuaiyiUtils = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})(typeof globalThis !== 'undefined' ? globalThis : window, function () {
  const MAX_INPUT_LENGTH = 5000;

  function normalizeWhitespace(value) {
    return String(value ?? '').replace(/\s+/g, ' ').trim();
  }

  function detectLanguage(value) {
    const text = normalizeWhitespace(value);
    const chineseCount = (text.match(/[\u3400-\u9fff]/g) || []).length;
    const latinCount = (text.match(/[A-Za-z]/g) || []).length;
    if (chineseCount === 0 && latinCount === 0) return 'unknown';
    if (chineseCount > 0 && latinCount > 0) return 'mixed';
    return chineseCount > latinCount ? 'zh' : 'en';
  }

  function resolveDirection(direction, value) {
    if (direction === 'en-zh' || direction === 'zh-en') return direction;
    return detectLanguage(value) === 'zh' ? 'zh-en' : 'en-zh';
  }

  function getLanguagePair(direction, value) {
    const resolved = resolveDirection(direction, value);
    return resolved === 'zh-en'
      ? { direction: resolved, source: 'zh-CN', target: 'en' }
      : { direction: resolved, source: 'en', target: 'zh-CN' };
  }

  function validateInput(value) {
    const text = normalizeWhitespace(value);
    if (!text) return { valid: false, code: 'EMPTY', text, message: '先输入一个单词或句子' };
    if (text.length > MAX_INPUT_LENGTH) {
      return { valid: false, code: 'TOO_LONG', text, message: `内容太长了，请控制在 ${MAX_INPUT_LENGTH} 个字符以内` };
    }
    return { valid: true, code: null, text, message: '' };
  }

  function isEnglishWord(value) {
    return /^[A-Za-z]+(?:[-'][A-Za-z]+)?$/.test(normalizeWhitespace(value));
  }

  function getPronunciationWord(result) {
    const word = result?.direction === 'en-zh' ? result.text : result?.direction === 'zh-en' ? result.translation : '';
    return isEnglishWord(word) ? normalizeWhitespace(word).toLowerCase() : '';
  }

  function makeCacheKey(text, direction) {
    return `${direction}|${normalizeWhitespace(text).toLowerCase()}`;
  }

  function isUntranslatedResult(result) {
    const translation = normalizeWhitespace(result?.translation);
    return result?.direction === 'en-zh' && /[A-Za-z]/.test(translation) &&
      !/[\u3400-\u9fff]/.test(translation) &&
      normalizeWhitespace(result.text).toLowerCase() === translation.toLowerCase();
  }

  function formatRelativeTime(timestamp, now = Date.now()) {
    const diff = Math.max(0, now - timestamp);
    if (diff < 60 * 1000) return '刚刚';
    if (diff < 60 * 60 * 1000) return `${Math.floor(diff / 60000)} 分钟前`;
    if (diff < 24 * 60 * 60 * 1000) return `${Math.floor(diff / 3600000)} 小时前`;
    return new Date(timestamp).toLocaleDateString('zh-CN', { month: 'short', day: 'numeric' });
  }

  const PART_OF_SPEECH_ZH = {
    noun: '名词',
    verb: '动词',
    adjective: '形容词',
    adverb: '副词',
    pronoun: '代词',
    preposition: '介词',
    conjunction: '连词',
    interjection: '感叹词',
    article: '冠词',
    determiner: '限定词',
    auxiliary: '助动词',
    modal: '情态动词',
    'phrasal verb': '短语动词',
    idiom: '习语'
  };

  const PART_OF_SPEECH_EN = {
    noun: 'n.',
    verb: 'v.',
    adjective: 'adj.',
    adverb: 'adv.',
    pronoun: 'pron.',
    preposition: 'prep.',
    conjunction: 'conj.',
    interjection: 'interj.',
    article: 'article',
    determiner: 'det.',
    auxiliary: 'aux.',
    modal: 'modal v.',
    'phrasal verb': 'phr. v.',
    idiom: 'idiom'
  };

  function formatPartOfSpeech(value, direction) {
    const key = String(value || '').trim().toLowerCase();
    if (direction === 'en-zh') return PART_OF_SPEECH_ZH[key] || value || '解释';
    return PART_OF_SPEECH_EN[key] || value || 'meaning';
  }

  return {
    MAX_INPUT_LENGTH,
    normalizeWhitespace,
    detectLanguage,
    resolveDirection,
    getLanguagePair,
    validateInput,
    isEnglishWord,
    getPronunciationWord,
    makeCacheKey,
    isUntranslatedResult,
    formatRelativeTime,
    formatPartOfSpeech
  };
});
