(function (root, factory) {
  const api = factory();
  root.KuaiyiDictionary = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})(typeof globalThis !== 'undefined' ? globalThis : window, function () {
  function makeError(message, code, status) {
    const error = new Error(message);
    error.code = code;
    if (status) error.status = status;
    return error;
  }

  function normalizeEntry(entry) {
    const phonetics = Array.isArray(entry.phonetics) ? entry.phonetics : [];
    const audioUrls = [...new Set(phonetics.map((item) => item.audio).filter(Boolean))];
    const phonetic = entry.phonetic || phonetics.map((item) => item.text).find(Boolean) || '';
    const meanings = (entry.meanings || []).map((meaning) => ({
      partOfSpeech: meaning.partOfSpeech || '',
      definitions: (meaning.definitions || []).map((definition) => ({
        definition: definition.definition || '',
        example: definition.example || ''
      })).filter((definition) => definition.definition)
    })).filter((meaning) => meaning.definitions.length > 0);
    return { word: entry.word || '', phonetic, audioUrls, meanings };
  }

  function createDictionaryClient({ fetchImpl = fetch } = {}) {
    async function lookup(word) {
      const url = `https://api.dictionaryapi.dev/api/v2/entries/en/${encodeURIComponent(word)}`;
      let response;
      try {
        response = await fetchImpl(url, { headers: { Accept: 'application/json' } });
      } catch (error) {
        throw makeError('词典服务暂时不可用', 'NETWORK', null, error);
      }
      if (response.status === 404) return null;
      if (!response.ok) throw makeError(`词典服务返回 ${response.status}`, 'DICTIONARY_ERROR', response.status);
      let data;
      try { data = await response.json(); } catch { throw makeError('词典结果无法读取', 'BAD_RESPONSE'); }
      if (!Array.isArray(data) || !data[0]) return null;
      return normalizeEntry(data[0]);
    }

    return { lookup };
  }

  return { createDictionaryClient, normalizeEntry };
});
