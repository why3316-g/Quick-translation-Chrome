(function (root, factory) {
  const api = factory(root.KuaiyiUtils);
  root.KuaiyiCandidates = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})(typeof globalThis !== 'undefined' ? globalThis : window, function (utils) {
  const DEFAULT_LIMIT = 6;
  const ENGLISH_TERM = /^[A-Za-z]+(?:[ '-][A-Za-z]+)*$/;

  function normalizeTerm(value) {
    return String(value || '').trim().replace(/\s+/g, ' ');
  }

  function buildCandidateGroups({ dictionary, direction, translatedLabels = {}, limit = DEFAULT_LIMIT }) {
    const maxCandidates = Math.max(0, Math.min(Number(limit) || 0, DEFAULT_LIMIT));
    const mainWord = normalizeTerm(dictionary?.word).toLowerCase();
    const labels = new Map(Object.entries(translatedLabels).map(([word, label]) => [normalizeTerm(word).toLowerCase(), String(label || '').trim()]));
    const groups = [];
    const seen = new Set();
    let count = 0;

    for (const meaning of dictionary?.meanings || []) {
      if (count >= maxCandidates) break;
      const partOfSpeech = meaning.partOfSpeech || '';
      const words = [...(meaning.synonyms || []), ...(meaning.definitions || []).flatMap((definition) => definition.synonyms || [])];
      const candidates = [];
      for (const rawWord of words) {
        const word = normalizeTerm(rawWord);
        const key = word.toLowerCase();
        const groupKey = `${String(partOfSpeech).toLowerCase()}|${key}`;
        if (!word || !ENGLISH_TERM.test(word) || key === mainWord || seen.has(groupKey)) continue;
        const label = direction === 'en-zh' ? (labels.get(key) || '') : word;
        if (!label) continue;
        seen.add(groupKey);
        candidates.push({ word, label, partOfSpeech });
        count += 1;
        if (count >= maxCandidates) break;
      }
      if (candidates.length > 0) {
        groups.push({
          partOfSpeech,
          label: utils?.formatPartOfSpeech(partOfSpeech, direction) || partOfSpeech || (direction === 'en-zh' ? '词义' : 'meaning'),
          candidates
        });
      }
    }
    return groups;
  }

  function collectCandidateWords(dictionary, limit = DEFAULT_LIMIT) {
    const maxCandidates = Math.max(0, Math.min(Number(limit) || 0, DEFAULT_LIMIT));
    if (maxCandidates === 0) return [];
    const mainWord = normalizeTerm(dictionary?.word).toLowerCase();
    const seen = new Set([mainWord]);
    const words = [];
    for (const meaning of dictionary?.meanings || []) {
      const candidates = [...(meaning.synonyms || []), ...(meaning.definitions || []).flatMap((definition) => definition.synonyms || [])];
      for (const rawWord of candidates) {
        const word = normalizeTerm(rawWord);
        const key = word.toLowerCase();
        if (!word || !ENGLISH_TERM.test(word) || seen.has(key)) continue;
        seen.add(key);
        words.push(word);
        if (words.length >= maxCandidates) return words;
      }
    }
    return words;
  }

  return { DEFAULT_LIMIT, buildCandidateGroups, collectCandidateWords };
});
