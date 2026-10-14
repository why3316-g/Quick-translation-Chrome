(function (root, factory) {
  const api = factory();
  root.KuaiyiPronunciation = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})(typeof globalThis !== 'undefined' ? globalThis : window, function () {
  function normalizeWord(value) {
    const word = String(value || '').trim().toLowerCase();
    return /^[a-z]+(?:[-'][a-z]+)*$/.test(word) ? word : '';
  }

  function createPronunciationClient({ dataUrl, fetchImpl = fetch }) {
    let data = null;
    let loading = null;
    function load() {
      if (!loading) loading = (async () => {
        const response = await fetchImpl(dataUrl);
        if (!response.ok) throw new Error('本地音标资源无法加载');
        const value = await response.json();
        if (!value || Array.isArray(value) || typeof value !== 'object') throw new Error('本地音标资源格式错误');
        data = value;
      })();
      return loading;
    }
    function get(value) {
      const word = normalizeWord(value);
      if (!word || !data || !Object.hasOwn(data, word)) return null;
      const variants = [];
      const regions = ['en-US', 'en-GB'];
      data[word].forEach((ipa, index) => {
        String(ipa || '').split(/,\s*/).filter(Boolean).forEach((text) => variants.push({ region: regions[index], text }));
      });
      return {
        word, phonetic: variants[0]?.text || '', phoneticVariants: variants,
        audioVariants: [], audioUrls: [], meanings: [], pronunciationSource: 'local-ipa'
      };
    }
    return { load, get, isLoaded: () => Boolean(data) };
  }

  function combinePronunciation(dictionary, local) {
    if (!local) return dictionary || null;
    if (!dictionary || normalizeWord(dictionary.word) !== normalizeWord(local.word)) return local;
    const remote = dictionary.phoneticVariants || [];
    const variants = remote.filter((entry) => entry.region);
    for (const region of ['en-US', 'en-GB']) {
      if (!variants.some((entry) => entry.region === region)) {
        variants.push(...local.phoneticVariants.filter((entry) => entry.region === region));
      }
    }
    return {
      ...dictionary,
      phonetic: dictionary.phonetic || local.phonetic,
      phoneticVariants: variants.length ? variants : remote,
      pronunciationSource: variants.some((entry) => local.phoneticVariants.includes(entry)) ? 'local-ipa' : 'dictionary'
    };
  }

  return { createPronunciationClient, combinePronunciation, normalizeWord };
});
