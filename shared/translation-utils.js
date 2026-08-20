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

  function makeCacheKey(text, direction) {
    return `${direction}|${normalizeWhitespace(text).toLowerCase()}`;
  }

  function formatRelativeTime(timestamp, now = Date.now()) {
    const diff = Math.max(0, now - timestamp);
    if (diff < 60 * 1000) return '刚刚';
    if (diff < 60 * 60 * 1000) return `${Math.floor(diff / 60000)} 分钟前`;
    if (diff < 24 * 60 * 60 * 1000) return `${Math.floor(diff / 3600000)} 小时前`;
    return new Date(timestamp).toLocaleDateString('zh-CN', { month: 'short', day: 'numeric' });
  }

  return {
    MAX_INPUT_LENGTH,
    normalizeWhitespace,
    detectLanguage,
    resolveDirection,
    getLanguagePair,
    validateInput,
    isEnglishWord,
    makeCacheKey,
    formatRelativeTime
  };
});
