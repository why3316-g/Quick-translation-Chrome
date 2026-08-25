(function (root, factory) {
  const api = factory();
  root.KuaiyiGoogleTranslate = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})(typeof globalThis !== 'undefined' ? globalThis : window, function () {
  function makeError(message, code, status) {
    const error = new Error(message);
    error.code = code;
    if (status) error.status = status;
    return error;
  }

  function mapStatus(status) {
    if (status === 400) return 'BAD_REQUEST';
    if (status === 401 || status === 403) return 'AUTH';
    if (status === 429) return 'QUOTA';
    if (status >= 500) return 'SERVER';
    return 'API_ERROR';
  }

  function createGoogleTranslator({ fetchImpl = fetch } = {}) {
    async function request({ texts, source, target, apiKey }) {
      if (!apiKey) throw makeError('还没有配置 Google API Key', 'MISSING_KEY');
      const url = 'https://translation.googleapis.com/language/translate/v2';
      const queryTexts = Array.isArray(texts) ? texts : [texts];
      const payload = { q: texts, target, format: 'text' };
      if (source) payload.source = source;

      let response;
      try {
        response = await fetchImpl(url, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'x-goog-api-key': apiKey
          },
          body: JSON.stringify(payload)
        });
      } catch (error) {
        throw makeError('网络连接失败，请检查网络后重试', 'NETWORK', null, error);
      }

      let data = {};
      try { data = await response.json(); } catch { /* malformed response handled below */ }
      if (!response.ok) {
        const providerMessage = data?.error?.message || `翻译接口返回 ${response.status}`;
        throw makeError(providerMessage, mapStatus(response.status), response.status);
      }

      const translations = data?.data?.translations;
      if (!Array.isArray(translations) || translations.length !== queryTexts.length) {
        throw makeError('翻译接口没有返回完整结果，请稍后重试', 'BAD_RESPONSE');
      }
      return translations.map((item, index) => ({
        text: queryTexts[index],
        translation: item.translatedText,
        detectedSource: item.detectedSourceLanguage || source || null
      }));
    }

    async function translate({ text, source, target, apiKey }) {
      const [result] = await request({ texts: text, source, target, apiKey });
      return result;
    }

    async function translateBatch({ texts, source, target, apiKey }) {
      if (!Array.isArray(texts) || texts.length === 0) return [];
      return request({ texts, source, target, apiKey });
    }

    return { translate, translateBatch };
  }

  return { createGoogleTranslator, mapStatus };
});
