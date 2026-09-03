const { validateInput, getLanguagePair, isEnglishWord, makeCacheKey, formatRelativeTime, formatPartOfSpeech } = KuaiyiUtils;
const store = KuaiyiStore.createLocalStore(chrome.storage.local);
const translator = KuaiyiGoogleTranslate.createGoogleTranslator();
const dictionaryClient = KuaiyiDictionary.createDictionaryClient();

const state = {
  direction: 'auto',
  latestResult: null,
  latestDictionary: null,
  requestId: 0,
  selectedInput: false,
  favoriteActive: false
};

const elements = {
  sourceInput: document.getElementById('sourceInput'),
  inputCounter: document.getElementById('inputCounter'),
  sourceHint: document.getElementById('sourceHint'),
  translateButton: document.getElementById('translateButton'),
  directionButtons: [...document.querySelectorAll('.direction-button')],
  appStatus: document.getElementById('appStatus'),
  resultSection: document.getElementById('resultSection'),
  loadingSection: document.getElementById('loadingSection'),
  detectedLanguage: document.getElementById('detectedLanguage'),
  resultSavedLabel: document.getElementById('resultSavedLabel'),
  translationText: document.getElementById('translationText'),
  dictionaryCard: document.getElementById('dictionaryCard'),
  dictionaryWord: document.getElementById('dictionaryWord'),
  phoneticText: document.getElementById('phoneticText'),
  pronunciationButtons: document.getElementById('pronunciationButtons'),
  meaningsList: document.getElementById('meaningsList'),
  historyList: document.getElementById('historyList'),
  emptyHistory: document.getElementById('emptyHistory'),
  historyCount: document.getElementById('historyCount'),
  favoritesList: document.getElementById('favoritesList'),
  emptyFavorites: document.getElementById('emptyFavorites'),
  favoriteCount: document.getElementById('favoriteCount'),
  historyTab: document.getElementById('historyTab'),
  favoritesTab: document.getElementById('favoritesTab'),
  historyView: document.getElementById('historyView'),
  favoritesView: document.getElementById('favoritesView'),
  toast: document.getElementById('toast'),
  settingsPanel: document.getElementById('settingsPanel'),
  settingsButton: document.getElementById('settingsButton'),
  closeSettingsButton: document.getElementById('closeSettingsButton'),
  apiKeyInput: document.getElementById('apiKeyInput'),
  toggleKeyButton: document.getElementById('toggleKeyButton'),
  saveKeyButton: document.getElementById('saveKeyButton'),
  clearKeyButton: document.getElementById('clearKeyButton'),
  settingsStatus: document.getElementById('settingsStatus'),
  copyButton: document.getElementById('copyButton'),
  swapButton: document.getElementById('swapButton'),
  favoriteButton: document.getElementById('favoriteButton'),
  speakTranslationButton: document.getElementById('speakTranslationButton'),
  clearHistoryButton: document.getElementById('clearHistoryButton'),
  clearFavoritesButton: document.getElementById('clearFavoritesButton')
};

document.addEventListener('DOMContentLoaded', initialize);

async function initialize() {
  bindEvents();
  const preferences = await store.getPreferences();
  state.direction = preferences.direction;
  setDirection(state.direction, false);
  elements.sourceInput.value = preferences.lastInput || '';
  updateInputCounter();
  await renderHistory();
  await renderFavorites();

  const selectedText = await readSelectedText();
  if (selectedText) {
    state.selectedInput = true;
    elements.sourceInput.value = selectedText;
    elements.sourceHint.textContent = '已读取当前网页选中的文字';
    updateInputCounter();
    await submitTranslation();
  } else {
    elements.sourceInput.focus();
  }
}

function bindEvents() {
  elements.translateButton.addEventListener('click', () => submitTranslation());
  elements.sourceInput.addEventListener('input', () => {
    state.selectedInput = false;
    elements.sourceHint.textContent = 'Shift + Enter 换行，Enter 直接翻译';
    updateInputCounter();
  });
  elements.sourceInput.addEventListener('keydown', (event) => {
    if (event.key === 'Enter' && !event.shiftKey) {
      event.preventDefault();
      submitTranslation();
    }
  });
  elements.directionButtons.forEach((button) => {
    button.addEventListener('click', () => setDirection(button.dataset.direction));
  });
  elements.settingsButton.addEventListener('click', openSettings);
  elements.closeSettingsButton.addEventListener('click', closeSettings);
  elements.toggleKeyButton.addEventListener('click', toggleApiKeyVisibility);
  elements.saveKeyButton.addEventListener('click', saveAndTestApiKey);
  elements.clearKeyButton.addEventListener('click', clearApiKey);
  elements.copyButton.addEventListener('click', () => copyText(state.latestResult?.translation || ''));
  elements.swapButton.addEventListener('click', swapAndTranslate);
  elements.favoriteButton.addEventListener('click', toggleFavorite);
  elements.speakTranslationButton.addEventListener('click', () => speak(state.latestResult?.translation || ''));
  elements.clearHistoryButton.addEventListener('click', clearHistory);
  elements.clearFavoritesButton.addEventListener('click', clearFavorites);
  elements.historyTab.addEventListener('click', () => setLibraryView('history'));
  elements.favoritesTab.addEventListener('click', () => setLibraryView('favorites'));
}

async function readSelectedText() {
  try {
    const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
    if (!tab?.id) return '';
    const results = await chrome.scripting.executeScript({
      target: { tabId: tab.id },
      func: () => window.getSelection ? window.getSelection().toString().trim() : ''
    });
    return String(results?.[0]?.result || '').trim();
  } catch (error) {
    console.debug('当前页面无法读取选区', error);
    return '';
  }
}

function setDirection(direction, persist = true) {
  state.direction = direction;
  elements.directionButtons.forEach((button) => {
    button.classList.toggle('is-active', button.dataset.direction === direction);
  });
  if (persist) store.setPreferences({ direction }).catch(console.error);
}

function updateInputCounter() {
  elements.inputCounter.textContent = `${elements.sourceInput.value.length} / ${KuaiyiUtils.MAX_INPUT_LENGTH}`;
}

async function submitTranslation() {
  const validation = validateInput(elements.sourceInput.value);
  if (!validation.valid) {
    setStatus(validation.message, 'error');
    elements.sourceInput.focus();
    return;
  }

  const text = validation.text;
  elements.sourceInput.value = text;
  updateInputCounter();
  const pair = getLanguagePair(state.direction, text);
  const cacheKey = makeCacheKey(text, pair.direction);
  const requestId = ++state.requestId;
  setLoading(true);
  setStatus('', 'normal');

  try {
    const cached = await store.getCached(cacheKey);
    if (cached) {
      if (requestId !== state.requestId) return;
      const preparedCached = await prepareResultForDisplay(cached, pair);
      if (preparedCached !== cached) await store.setCached(cacheKey, preparedCached);
      displayResult(preparedCached, true);
      setLoading(false);
      await store.setPreferences({ lastInput: text });
      return;
    }

    const apiKey = await store.getApiKey();
    if (!apiKey) {
      openSettings();
      throw makeUiError('还没有配置 Google API Key，打开设置粘贴后即可使用。', 'MISSING_KEY');
    }

    const translation = await translator.translate({
      text,
      source: pair.source,
      target: pair.target,
      apiKey
    });
    let dictionary = null;
    const dictionaryWord = pair.direction === 'en-zh' && isEnglishWord(text)
      ? text
      : pair.direction === 'zh-en' && isEnglishWord(translation.translation)
        ? translation.translation
        : '';
    if (dictionaryWord) {
      try {
        dictionary = await dictionaryClient.lookup(dictionaryWord);
        if (dictionary) dictionary = await localizeDictionary(dictionary, pair.direction, apiKey, {
          sourceWord: text,
          translatedWord: translation.translation
        });
      } catch (error) {
        console.debug('词典查询失败', error);
      }
    }
    const result = {
      text,
      translation: translation.translation,
      direction: pair.direction,
      sourceLanguage: pair.source,
      targetLanguage: pair.target,
      detectedSource: translation.detectedSource,
      dictionary
    };
    if (requestId !== state.requestId) return;
    await store.setCached(cacheKey, result);
    await store.saveResult(result);
    await store.setPreferences({ lastInput: text });
    displayResult(result, false);
    await renderHistory();
    setStatus('已翻译 · 结果只保存在本机', 'success');
  } catch (error) {
    if (requestId !== state.requestId) return;
    setStatus(getFriendlyError(error), 'error');
  } finally {
    if (requestId === state.requestId) setLoading(false);
  }
}

async function prepareResultForDisplay(result, pair) {
  const existingDictionary = result.dictionary;
  const dictionaryWord = existingDictionary?.word || (pair.direction === 'zh-en' && isEnglishWord(result.translation) ? result.translation : '');
  if (!dictionaryWord) return result;
  const hasHighlights = Boolean(existingDictionary?.highlightWord && existingDictionary?.highlightTranslation);
  const alreadyPrepared = hasHighlights && existingDictionary?.detailDirection === pair.direction && (
    pair.direction === 'zh-en' || existingDictionary.meanings?.some((meaning) => meaning.definitions?.some((definition) => definition.definitionTranslation !== undefined))
  );
  if (alreadyPrepared) return result;
  const apiKey = await store.getApiKey();
  if (!apiKey) return result;
  try {
    const dictionary = existingDictionary || await dictionaryClient.lookup(dictionaryWord);
    if (!dictionary) return result;
    return { ...result, dictionary: await localizeDictionary(dictionary, pair.direction, apiKey, {
      sourceWord: result.text,
      translatedWord: result.translation
    }) };
  } catch (error) {
    console.debug('补充详细释义失败', error);
    return result;
  }
}

async function localizeDictionary(dictionary, direction, apiKey, keywords = {}) {
  const requests = [];
  dictionary.meanings.forEach((meaning, meaningIndex) => {
    meaning.definitions.forEach((definition, definitionIndex) => {
      if (direction === 'en-zh') {
        requests.push({ meaningIndex, definitionIndex, field: 'definitionTranslation', text: definition.definition });
      }
      if (definition.example) {
        requests.push({ meaningIndex, definitionIndex, field: 'exampleTranslation', text: definition.example });
      }
    });
  });
  if (requests.length === 0) {
    return {
      ...dictionary,
      detailDirection: direction,
      highlightWord: keywords.sourceWord || dictionary.word,
      highlightTranslation: keywords.translatedWord || dictionary.word
    };
  }

  const uniqueTexts = [...new Set(requests.map((request) => request.text))];
  const translated = await translator.translateBatch({
    texts: uniqueTexts,
    source: 'en',
    target: 'zh-CN',
    apiKey
  });
  const translatedByText = new Map(translated.map((item) => [item.text, item.translation]));
  const meanings = dictionary.meanings.map((meaning, meaningIndex) => ({
    ...meaning,
    definitions: meaning.definitions.map((definition, definitionIndex) => {
      const additions = {};
      requests.filter((request) => request.meaningIndex === meaningIndex && request.definitionIndex === definitionIndex)
        .forEach((request) => { additions[request.field] = translatedByText.get(request.text) || ''; });
      return { ...definition, ...additions };
    })
  }));
  return {
    ...dictionary,
    meanings,
    detailDirection: direction,
    highlightWord: keywords.sourceWord || dictionary.word,
    highlightTranslation: keywords.translatedWord || dictionary.word
  };
}

function displayResult(result, fromCache) {
  state.latestResult = result;
  state.latestDictionary = result.dictionary || null;
  state.favoriteActive = false;
  elements.resultSection.classList.remove('is-hidden');
  elements.translationText.textContent = result.translation;
  elements.detectedLanguage.textContent = result.direction === 'zh-en' ? '中译英' : '英译中';
  elements.resultSavedLabel.textContent = fromCache ? '来自本地缓存' : '已保存到本机';
  elements.favoriteButton.classList.remove('is-active');
  elements.favoriteButton.textContent = '♡ 收藏';
  renderDictionary(result.dictionary ? {
    ...result.dictionary,
    highlightWord: result.dictionary.highlightWord || result.text,
    highlightTranslation: result.dictionary.highlightTranslation || result.translation
  } : null);
  syncFavoriteButton(result);
}

function renderDictionary(dictionary) {
  if (!dictionary) {
    elements.dictionaryCard.classList.add('is-hidden');
    return;
  }
  elements.dictionaryCard.classList.remove('is-hidden');
  elements.dictionaryWord.textContent = dictionary.word;
  elements.phoneticText.textContent = formatPhonetics(dictionary);
  renderPronunciationButtons(dictionary);
  elements.meaningsList.replaceChildren();
  dictionary.meanings.slice(0, 6).forEach((meaning) => {
    const block = document.createElement('div');
    block.className = 'meaning-block';
    const part = document.createElement('span');
    part.className = 'part-of-speech';
    const detailDirection = dictionary.detailDirection || 'en-zh';
    part.textContent = formatPartOfSpeech(meaning.partOfSpeech, detailDirection);
    block.appendChild(part);
    meaning.definitions.slice(0, 4).forEach((definition, index) => {
      const row = document.createElement('div');
      row.className = 'definition-row';
      const number = document.createElement('span');
      number.className = 'definition-index';
      number.textContent = `${index + 1}.`;
      const content = document.createElement('span');
      content.textContent = detailDirection === 'en-zh'
        ? (definition.definitionTranslation || '中文释义暂时无法获取')
        : definition.definition;
      row.append(number, content);
      block.appendChild(row);
      if (definition.example) {
        const primaryExample = detailDirection === 'en-zh'
          ? definition.example
          : (definition.exampleTranslation || '中文例句暂时无法获取');
        const primary = document.createElement('p');
        primary.className = 'example';
        appendExampleLine(
          primary,
          detailDirection === 'en-zh' ? '“' : '中文：',
          primaryExample,
          detailDirection === 'en-zh' ? dictionary.highlightWord : dictionary.highlightWord,
          detailDirection === 'en-zh' ? '”' : ''
        );
        block.appendChild(primary);

        const secondary = document.createElement('p');
        secondary.className = 'example example-translation';
        if (detailDirection === 'en-zh') {
          appendExampleLine(secondary, '中文：', definition.exampleTranslation || '翻译暂时无法获取', dictionary.highlightTranslation, '');
        } else {
          appendExampleLine(secondary, '“', definition.example, dictionary.highlightTranslation, '”');
        }
        block.appendChild(secondary);
      }
    });
    elements.meaningsList.appendChild(block);
  });
}

function appendExampleLine(container, prefix, text, keyword, suffix) {
  if (prefix) container.appendChild(document.createTextNode(prefix));
  appendHighlightedText(container, text, keyword);
  if (suffix) container.appendChild(document.createTextNode(suffix));
}

function appendHighlightedText(container, text, keyword) {
  const value = String(text || '');
  const term = String(keyword || '').trim();
  if (!value || !term) {
    container.appendChild(document.createTextNode(value));
    return;
  }
  const pattern = new RegExp(escapeRegExp(term), /[A-Za-z]/.test(term) ? 'gi' : 'g');
  let cursor = 0;
  let match;
  while ((match = pattern.exec(value)) !== null) {
    if (match.index > cursor) container.appendChild(document.createTextNode(value.slice(cursor, match.index)));
    const highlighted = document.createElement('mark');
    highlighted.className = 'keyword-highlight';
    highlighted.textContent = match[0];
    container.appendChild(highlighted);
    cursor = match.index + match[0].length;
    if (match[0].length === 0) pattern.lastIndex += 1;
  }
  if (cursor < value.length) container.appendChild(document.createTextNode(value.slice(cursor)));
}

function escapeRegExp(value) {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function formatPhonetics(dictionary) {
  const variants = dictionary.phoneticVariants || [];
  if (variants.length > 0) {
    const unique = [];
    const seen = new Set();
    variants.forEach((variant) => {
      const key = `${variant.region || 'generic'}|${variant.text}`;
      if (!seen.has(key)) {
        seen.add(key);
        unique.push(`${formatAudioRegion(variant.region)} ${variant.text}`.trim());
      }
    });
    return unique.join('   ·   ');
  }
  return dictionary.phonetic || '暂无音标';
}

function renderPronunciationButtons(dictionary) {
  elements.pronunciationButtons.replaceChildren();
  const variants = getAudioVariants(dictionary);
  if (variants.length === 0) {
    const button = createAudioButton('通用发音', null, dictionary);
    elements.pronunciationButtons.appendChild(button);
    return;
  }
  variants.forEach((variant) => {
    elements.pronunciationButtons.appendChild(createAudioButton(formatAudioRegion(variant.region), variant, dictionary));
  });
}

function getAudioVariants(dictionary) {
  if (Array.isArray(dictionary.audioVariants) && dictionary.audioVariants.length > 0) return dictionary.audioVariants;
  return (dictionary.audioUrls || []).map((url) => ({ url, region: detectAudioRegionFromUrl(url), phonetic: '' }));
}

function detectAudioRegionFromUrl(url) {
  if (/(?:^|[_-])(?:gb|uk)(?:[_\-.]|$)/i.test(url)) return 'en-GB';
  if (/(?:^|[_-])us(?:[_\-.]|$)/i.test(url)) return 'en-US';
  return null;
}

function formatAudioRegion(region) {
  if (region === 'en-GB') return '英式';
  if (region === 'en-US') return '美式';
  return '通用';
}

function createAudioButton(label, variant, dictionary) {
  const button = document.createElement('button');
  button.type = 'button';
  button.className = 'audio-button pronunciation-button';
  button.setAttribute('aria-label', `播放${label}发音`);
  button.title = `播放${label}发音`;
  button.textContent = `🔊 ${label}`;
  button.addEventListener('click', () => playWordAudio(dictionary, variant));
  return button;
}

async function renderHistory() {
  const history = await store.getHistory();
  elements.historyCount.textContent = history.length;
  elements.historyList.replaceChildren();
  elements.emptyHistory.classList.toggle('is-hidden', history.length > 0);
  history.slice(0, 8).forEach((item) => {
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'history-item';
    const copy = document.createElement('span');
    copy.className = 'history-copy';
    const source = document.createElement('span');
    source.className = 'history-source';
    source.textContent = item.text;
    const translation = document.createElement('span');
    translation.className = 'history-translation';
    translation.textContent = item.translation;
    copy.append(source, translation);
    const time = document.createElement('span');
    time.className = 'history-time';
    time.textContent = formatRelativeTime(item.savedAt);
    button.append(copy, time);
    button.addEventListener('click', () => {
      elements.sourceInput.value = item.text;
      setDirection(item.direction);
      updateInputCounter();
      submitTranslation();
    });
    elements.historyList.appendChild(button);
  });
}

async function renderFavorites() {
  const favorites = await store.getFavorites();
  elements.favoriteCount.textContent = favorites.length;
  elements.favoritesList.replaceChildren();
  elements.emptyFavorites.classList.toggle('is-hidden', favorites.length > 0);
  favorites.slice(0, 100).forEach((item) => {
    const row = document.createElement('div');
    row.className = 'favorite-item';

    const main = document.createElement('button');
    main.type = 'button';
    main.className = 'favorite-main';
    const source = document.createElement('span');
    source.className = 'history-source';
    source.textContent = item.text;
    const translation = document.createElement('span');
    translation.className = 'history-translation';
    translation.textContent = item.translation;
    main.append(source, translation);
    main.addEventListener('click', () => openSavedResult(item));

    const remove = document.createElement('button');
    remove.type = 'button';
    remove.className = 'favorite-remove';
    remove.setAttribute('aria-label', `取消收藏 ${item.text}`);
    remove.title = '取消收藏';
    remove.textContent = '×';
    remove.addEventListener('click', async () => {
      await store.toggleFavorite(item);
      if (isSameResult(state.latestResult, item)) {
        state.favoriteActive = false;
        updateFavoriteButton(false);
      }
      await renderFavorites();
      showToast('已取消收藏');
    });

    row.append(main, remove);
    elements.favoritesList.appendChild(row);
  });
}

async function toggleFavorite() {
  if (!state.latestResult) return;
  const outcome = await store.toggleFavorite(state.latestResult);
  state.favoriteActive = outcome.active;
  updateFavoriteButton(outcome.active);
  await renderFavorites();
  showToast(outcome.active ? '已加入收藏' : '已取消收藏');
}

async function syncFavoriteButton(result) {
  const favorites = await store.getFavorites();
  if (!isSameResult(state.latestResult, result)) return;
  state.favoriteActive = favorites.some((item) => isSameResult(item, result));
  updateFavoriteButton(state.favoriteActive);
}

function updateFavoriteButton(active) {
  elements.favoriteButton.classList.toggle('is-active', active);
  elements.favoriteButton.textContent = active ? '♥ 已收藏' : '♡ 收藏';
}

function isSameResult(left, right) {
  return Boolean(left && right && left.text === right.text && left.direction === right.direction);
}

function setLibraryView(view) {
  const favorites = view === 'favorites';
  elements.historyView.classList.toggle('is-hidden', favorites);
  elements.favoritesView.classList.toggle('is-hidden', !favorites);
  elements.historyTab.classList.toggle('is-active', !favorites);
  elements.favoritesTab.classList.toggle('is-active', favorites);
  elements.historyTab.setAttribute('aria-selected', String(!favorites));
  elements.favoritesTab.setAttribute('aria-selected', String(favorites));
}

function openSavedResult(item) {
  elements.sourceInput.value = item.text;
  setDirection(item.direction);
  updateInputCounter();
  displayResult(item, true);
  setStatus('已从收藏打开 · 不会重复消耗翻译额度', 'success');
}

async function swapAndTranslate() {
  if (!state.latestResult) return;
  elements.sourceInput.value = state.latestResult.translation;
  setDirection(state.latestResult.direction === 'en-zh' ? 'zh-en' : 'en-zh');
  updateInputCounter();
  await submitTranslation();
}

async function copyText(text) {
  if (!text) return;
  try {
    await navigator.clipboard.writeText(text);
  } catch {
    const helper = document.createElement('textarea');
    helper.value = text;
    document.body.appendChild(helper);
    helper.select();
    document.execCommand('copy');
    helper.remove();
  }
  showToast('已复制译文');
}

function playWordAudio(dictionary, variant = null) {
  if (!dictionary) return;
  const audioUrl = variant?.url || getAudioVariants(dictionary)[0]?.url;
  if (audioUrl) {
    const audio = new Audio(audioUrl);
    audio.play().catch(() => speak(dictionary.word));
  } else {
    speak(dictionary.word);
  }
}

function speak(text) {
  if (!text || !('speechSynthesis' in window)) {
    showToast('当前浏览器不支持朗读');
    return;
  }
  window.speechSynthesis.cancel();
  const utterance = new SpeechSynthesisUtterance(text);
  utterance.lang = /[\u3400-\u9fff]/.test(text) ? 'zh-CN' : 'en-US';
  window.speechSynthesis.speak(utterance);
}

function setLoading(loading) {
  elements.loadingSection.classList.toggle('is-hidden', !loading);
  elements.translateButton.disabled = loading;
}

function setStatus(message, type = 'normal') {
  elements.appStatus.textContent = message;
  elements.appStatus.className = 'app-status';
  if (type === 'error') elements.appStatus.classList.add('is-error');
  if (type === 'success') elements.appStatus.classList.add('is-success');
}

function showToast(message) {
  elements.toast.textContent = message;
  elements.toast.classList.add('is-visible');
  window.clearTimeout(showToast.timer);
  showToast.timer = window.setTimeout(() => elements.toast.classList.remove('is-visible'), 1800);
}

function openSettings() {
  elements.settingsPanel.classList.remove('is-hidden');
  store.getApiKey().then((key) => { elements.apiKeyInput.value = key; }).catch(console.error);
  elements.apiKeyInput.focus();
}

function closeSettings() {
  elements.settingsPanel.classList.add('is-hidden');
}

function toggleApiKeyVisibility() {
  const showing = elements.apiKeyInput.type === 'text';
  elements.apiKeyInput.type = showing ? 'password' : 'text';
  elements.toggleKeyButton.textContent = showing ? '显示' : '隐藏';
}

async function saveAndTestApiKey() {
  const apiKey = elements.apiKeyInput.value.trim();
  if (!apiKey) {
    elements.settingsStatus.textContent = '请先粘贴 API Key';
    return;
  }
  elements.saveKeyButton.disabled = true;
  elements.settingsStatus.textContent = '正在测试 Key…';
  try {
    await translator.translate({ text: 'hello', source: 'en', target: 'zh-CN', apiKey });
    await store.setApiKey(apiKey);
    elements.settingsStatus.textContent = 'Key 可用，已经安全保存在本机。';
    setStatus('翻译服务已连接，可以开始查词了。', 'success');
    showToast('设置完成');
  } catch (error) {
    elements.settingsStatus.textContent = getFriendlyError(error, true);
  } finally {
    elements.saveKeyButton.disabled = false;
  }
}

async function clearApiKey() {
  await store.setApiKey('');
  elements.apiKeyInput.value = '';
  elements.settingsStatus.textContent = '本机 Key 已清除';
}

async function clearHistory() {
  const history = await store.getHistory();
  if (!history.length) return showToast('历史记录已经是空的');
  if (!window.confirm('清空这台电脑上的全部查询记录？')) return;
  await store.clearHistory();
  await renderHistory();
  showToast('历史记录已清空');
}

async function clearFavorites() {
  const favorites = await store.getFavorites();
  if (!favorites.length) return showToast('收藏夹已经是空的');
  if (!window.confirm('清空这台电脑上的全部收藏？')) return;
  await store.clearFavorites();
  state.favoriteActive = false;
  updateFavoriteButton(false);
  await renderFavorites();
  showToast('收藏已清空');
}

function makeUiError(message, code) {
  const error = new Error(message);
  error.code = code;
  return error;
}

function getFriendlyError(error, settings = false) {
  if (error.code === 'MISSING_KEY') return '还没有配置 Google API Key，请在设置里粘贴。';
  if (error.code === 'AUTH') return settings ? 'Key 无效，或 Cloud Translation API 尚未启用。' : 'Google API Key 无效，请打开设置检查。';
  if (error.code === 'QUOTA') return 'Google 翻译额度或请求频率已达到上限，请稍后重试。';
  if (error.code === 'NETWORK') return '网络连接失败，请检查网络后重试。';
  if (error.code === 'BAD_REQUEST') return '这段内容无法翻译，请缩短后重试。';
  if (error.code === 'SERVER') return 'Google 翻译服务暂时不稳定，请稍后重试。';
  return error.message || '翻译失败，请稍后重试。';
}
