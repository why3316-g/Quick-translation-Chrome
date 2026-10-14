(function (root, factory) {
  const api = factory(root.KuaiyiUtils);
  root.KuaiyiStore = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})(typeof globalThis !== 'undefined' ? globalThis : window, function (utils) {
  const KEYS = {
    apiKey: 'kuaiyi_api_key',
    history: 'kuaiyi_history',
    favorites: 'kuaiyi_favorites',
    cache: 'kuaiyi_cache',
    preferences: 'kuaiyi_preferences',
    inputHeight: 'kuaiyi_input_height'
  };
  const DEFAULT_PREFERENCES = { direction: 'auto', lastInput: '' };
  const CACHE_TTL = 24 * 60 * 60 * 1000;

  function createLocalStore(storageArea) {
    if (!storageArea || typeof storageArea.get !== 'function' || typeof storageArea.set !== 'function') {
      throw new Error('storageArea is required');
    }

    async function read(key, fallback) {
      const data = await storageArea.get(key);
      return data[key] ?? fallback;
    }

    async function getApiKey() {
      return read(KEYS.apiKey, '');
    }

    async function setApiKey(apiKey) {
      await storageArea.set({ [KEYS.apiKey]: String(apiKey || '').trim() });
    }

    async function getPreferences() {
      return { ...DEFAULT_PREFERENCES, ...(await read(KEYS.preferences, {})) };
    }

    async function setPreferences(patch) {
      const next = { ...(await getPreferences()), ...patch };
      await storageArea.set({ [KEYS.preferences]: next });
      return next;
    }

    function clampInputHeight(value) {
      const height = Number(value);
      return Number.isFinite(height) && height > 0 ? Math.min(400, Math.max(48, Math.round(height))) : 64;
    }

    async function getInputHeight() {
      return clampInputHeight(await read(KEYS.inputHeight, 64));
    }

    async function setInputHeight(height) {
      const next = clampInputHeight(height);
      await storageArea.set({ [KEYS.inputHeight]: next });
      return next;
    }

    async function getHistory() {
      const history = await read(KEYS.history, []);
      return Array.isArray(history) ? history : [];
    }

    async function saveResult(result) {
      const history = await getHistory();
      const item = { ...result, savedAt: Date.now() };
      const same = (entry) => entry.text === item.text && entry.direction === item.direction;
      const next = [item, ...history.filter((entry) => !same(entry))].slice(0, 30);
      await storageArea.set({ [KEYS.history]: next });
      return next;
    }

    async function getFavorites() {
      const favorites = await read(KEYS.favorites, []);
      return Array.isArray(favorites) ? favorites : [];
    }

    async function toggleFavorite(result) {
      const favorites = await getFavorites();
      const same = (entry) => entry.text === result.text && entry.direction === result.direction;
      const exists = favorites.some(same);
      const next = exists
        ? favorites.filter((entry) => !same(entry))
        : [{ ...result, savedAt: Date.now() }, ...favorites].slice(0, 100);
      await storageArea.set({ [KEYS.favorites]: next });
      return { active: !exists, favorites: next };
    }

    async function getCached(key) {
      const cache = await read(KEYS.cache, {});
      const entry = cache && cache[key];
      if (!entry) return null;
      if (Date.now() - entry.savedAt > CACHE_TTL) {
        delete cache[key];
        await storageArea.set({ [KEYS.cache]: cache });
        return null;
      }
      return entry.result;
    }

    async function setCached(key, result) {
      const cache = (await read(KEYS.cache, {})) || {};
      cache[key] = { savedAt: Date.now(), result };
      const entries = Object.entries(cache).sort(([, a], [, b]) => b.savedAt - a.savedAt).slice(0, 100);
      await storageArea.set({ [KEYS.cache]: Object.fromEntries(entries) });
    }

    async function getDictionaryCached(word) {
      const cache = (await read('kuaiyi_dictionary_cache', {})) || {};
      const key = String(word || '').trim().toLowerCase();
      const entry = cache[key];
      if (!entry) return null;
      if (Date.now() - entry.savedAt > CACHE_TTL) {
        delete cache[key];
        await storageArea.set({ kuaiyi_dictionary_cache: cache });
        return null;
      }
      return entry.result;
    }

    async function setDictionaryCached(word, result) {
      const key = String(word || '').trim().toLowerCase();
      if (!key || !result) return;
      const cache = (await read('kuaiyi_dictionary_cache', {})) || {};
      cache[key] = { savedAt: Date.now(), result };
      const entries = Object.entries(cache).sort(([, a], [, b]) => b.savedAt - a.savedAt).slice(0, 100);
      await storageArea.set({ kuaiyi_dictionary_cache: Object.fromEntries(entries) });
    }

    async function clearHistory() {
      await storageArea.set({ [KEYS.history]: [] });
    }

    async function clearFavorites() {
      await storageArea.set({ [KEYS.favorites]: [] });
    }

    return {
      getApiKey,
      setApiKey,
      getPreferences,
      setPreferences,
      getInputHeight,
      setInputHeight,
      getHistory,
      saveResult,
      getFavorites,
      toggleFavorite,
      getCached,
      setCached,
      getDictionaryCached,
      setDictionaryCached,
      clearHistory,
      clearFavorites
    };
  }

  return { KEYS, CACHE_TTL, createLocalStore };
});
