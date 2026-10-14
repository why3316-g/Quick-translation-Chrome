const { validateInput, getLanguagePair, isEnglishWord, makeCacheKey, formatRelativeTime, formatPartOfSpeech, isUntranslatedResult, getPronunciationWord } = KuaiyiUtils;
const store = KuaiyiStore.createLocalStore(chrome.storage.local);
const translator = KuaiyiGoogleTranslate.createGoogleTranslator();
const dictionaryClient = KuaiyiDictionary.createDictionaryClient();
const pronunciationClient = KuaiyiPronunciation.createPronunciationClient({ dataUrl: chrome.runtime.getURL('data/english-ipa.json') });
const candidateUtils = KuaiyiCandidates;

const state = {
  direction: 'auto',
  latestResult: null,
  latestDictionary: null,
  dictionaryRequestId: 0,
  selectedCandidate: '',
  requestId: 0,
  selectedInput: false,
  favoriteActive: false,
  pronunciationLoadRequested: false,
  pronunciationLoadFailed: false
};

const elements = {
  sourceInput: document.getElementById('sourceInput'),
  inputResizeHandle: document.getElementById('inputResizeHandle'),
  sourcePronunciation: document.getElementById('sourcePronunciation'),
  sourcePhoneticText: document.getElementById('sourcePhoneticText'),
  sourcePronunciationButtons: document.getElementById('sourcePronunciationButtons'),
  sourceDetailsButton: document.getElementById('sourceDetailsButton'),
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
  translationNotice: document.getElementById('translationNotice'),
  retryTranslationButton: document.getElementById('retryTranslationButton'),
  primaryWordPronunciation: document.getElementById('primaryWordPronunciation'),
  primaryPhoneticText: document.getElementById('primaryPhoneticText'),
  primaryPronunciationButtons: document.getElementById('primaryPronunciationButtons'),
  primaryDetailsButton: document.getElementById('primaryDetailsButton'),
  translationOptions: document.getElementById('translationOptions'),
  translationCandidateGroups: document.getElementById('translationCandidateGroups'),
  emptyTranslationCandidates: document.getElementById('emptyTranslationCandidates'),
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
  extensionVersion: document.getElementById('extensionVersion'),
  extensionModified: document.getElementById('extensionModified'),
  copyCredentialsLinkButton: document.getElementById('copyCredentialsLinkButton'),
  copyButton: document.getElementById('copyButton'),
  swapButton: document.getElementById('swapButton'),
  favoriteButton: document.getElementById('favoriteButton'),
  speakSourceButton: document.getElementById('speakSourceButton'),
  speakTranslationButton: document.getElementById('speakTranslationButton'),
  dictionaryEyebrow: document.getElementById('dictionaryEyebrow'),
  closeDictionaryButton: document.getElementById('closeDictionaryButton'),
  dictionaryStatus: document.getElementById('dictionaryStatus'),
  clearHistoryButton: document.getElementById('clearHistoryButton'),
  clearFavoritesButton: document.getElementById('clearFavoritesButton')
};

document.addEventListener('DOMContentLoaded', initialize);

async function initialize() {
  bindEvents();
  await initializeInputHeight();
  const preferences = await store.getPreferences();
  state.direction = preferences.direction;
  setDirection(state.direction, false);
  elements.sourceInput.value = preferences.lastInput || '';
  updateInputCounter();
  renderSourcePronunciation(elements.sourceInput.value);
  await renderHistory();
  await renderFavorites();

  const selectedText = await readSelectedText();
  if (selectedText) {
    state.selectedInput = true;
    elements.sourceInput.value = selectedText;
    elements.sourceHint.textContent = '已读取当前网页选中的文字';
    updateInputCounter();
    renderSourcePronunciation(selectedText);
    await submitTranslation();
  } else {
    elements.sourceInput.focus();
  }
}

function bindEvents() {
  elements.extensionVersion.textContent = chrome.runtime.getManifest().version;
  elements.extensionModified.textContent = KuaiyiReleaseInfo.modifiedAt;
  elements.translateButton.addEventListener('click', () => submitTranslation());
  elements.retryTranslationButton.addEventListener('click', () => submitTranslation({ forceRefresh: true }));
  elements.sourceInput.addEventListener('input', () => {
    state.selectedInput = false;
    elements.sourceHint.textContent = 'Shift + Enter 换行，Enter 直接翻译';
    updateInputCounter();
    renderSourcePronunciation(elements.sourceInput.value);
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
  elements.copyCredentialsLinkButton.addEventListener('click', () => copyText(
    document.getElementById('googleCredentialsLink').href,
    'Google Cloud 凭据页网址已复制'
  ));
  elements.copyButton.addEventListener('click', () => copyText(state.latestResult?.translation || ''));
  elements.swapButton.addEventListener('click', swapAndTranslate);
  elements.favoriteButton.addEventListener('click', toggleFavorite);
  elements.speakSourceButton.addEventListener('click', () => {
    const result = state.latestResult;
    if (result) playEnglishText(result.text, result.direction === 'en-zh' ? result.dictionary : null);
  });
  elements.speakTranslationButton.addEventListener('click', () => {
    const result = state.latestResult;
    if (result) playEnglishText(result.translation, result.direction === 'zh-en' ? result.dictionary : null);
  });
  elements.translationCandidateGroups.addEventListener('click', (event) => {
    const button = event.target.closest('[data-candidate-word]');
    if (button) openCandidateDetails(button);
  });
  elements.closeDictionaryButton.addEventListener('click', closeDictionaryDetails);
  elements.primaryDetailsButton.addEventListener('click', () => openCandidateDetails(elements.primaryDetailsButton));
  elements.sourceDetailsButton.addEventListener('click', () => openCandidateDetails(elements.sourceDetailsButton));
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

async function initializeInputHeight() {
  let savedHeight = await store.getInputHeight();
  const handle = elements.inputResizeHandle;
  const applyHeight = (value) => {
    const height = Math.min(400, Math.max(48, Math.round(value)));
    elements.sourceInput.style.height = `${height}px`;
    handle.setAttribute('aria-valuenow', height);
    return height;
  };
  applyHeight(savedHeight);
  let timer;
  const saveHeight = async () => {
    const height = Math.round(elements.sourceInput.getBoundingClientRect().height);
    if (height === savedHeight || height <= 0) return;
    savedHeight = await store.setInputHeight(height);
  };
  const observer = new ResizeObserver(() => {
    window.clearTimeout(timer);
    timer = window.setTimeout(() => saveHeight().catch(console.error), 180);
  });
  observer.observe(elements.sourceInput);
  document.addEventListener('pointerup', () => {
    window.clearTimeout(timer);
    return saveHeight().catch(console.error);
  });

  let drag = null;
  handle.addEventListener('pointerdown', (event) => {
    if (event.button !== 0 || drag) return;
    event.preventDefault();
    drag = { pointerId: event.pointerId, screenY: event.screenY, height: elements.sourceInput.getBoundingClientRect().height };
    handle.setPointerCapture(event.pointerId);
    handle.classList.add('is-dragging');
  });
  handle.addEventListener('pointermove', (event) => {
    if (!drag || event.pointerId !== drag.pointerId) return;
    event.preventDefault();
    applyHeight(drag.height + event.screenY - drag.screenY);
  });
  const finishDrag = (event) => {
    if (!drag || event.pointerId !== drag.pointerId) return;
    const pointerId = drag.pointerId;
    drag = null;
    handle.classList.remove('is-dragging');
    if (handle.hasPointerCapture(pointerId)) handle.releasePointerCapture(pointerId);
    window.clearTimeout(timer);
    return saveHeight().catch(console.error);
  };
  handle.addEventListener('pointerup', finishDrag);
  handle.addEventListener('pointercancel', finishDrag);
  handle.addEventListener('lostpointercapture', finishDrag);
  handle.addEventListener('keydown', (event) => {
    const current = elements.sourceInput.getBoundingClientRect().height;
    const heights = { ArrowUp: current - 8, ArrowDown: current + 8, Home: 48, End: 400 };
    if (!(event.key in heights)) return;
    event.preventDefault();
    applyHeight(heights[event.key]);
    return saveHeight().catch(console.error);
  });
}

async function persistTranslationResult(cacheKey, result) {
  if (isUntranslatedResult(result)) return;
  await store.setCached(cacheKey, result);
  await store.saveResult(result);
}

async function submitTranslation({ forceRefresh = false } = {}) {
  const validation = validateInput(elements.sourceInput.value);
  if (!validation.valid) {
    setStatus(validation.message, 'error');
    elements.sourceInput.focus();
    return;
  }

  const text = validation.text;
  elements.sourceInput.value = text;
  renderSourcePronunciation(text);
  updateInputCounter();
  const pair = getLanguagePair(state.direction, text);
  const cacheKey = makeCacheKey(text, pair.direction);
  const requestId = ++state.requestId;
  setLoading(true);
  setStatus('', 'normal');

  try {
    const cached = forceRefresh ? null : await store.getCached(cacheKey);
    if (cached && !isUntranslatedResult(cached)) {
      if (requestId !== state.requestId) return;
      displayResult(cached, true);
      setLoading(false);
      await store.setPreferences({ lastInput: text });
      void prepareResultForDisplay(cached, pair).then(async (preparedCached) => {
        if (requestId !== state.requestId || state.latestResult !== cached) return;
        Object.assign(cached, preparedCached);
        state.latestDictionary = cached.dictionary || null;
        renderPrimaryWordPronunciation(cached);
        renderSourcePronunciation(cached.text, cached.direction === 'en-zh' ? cached.dictionary : null, cached);
        renderTranslationCandidates(cached);
        await store.setCached(cacheKey, cached);
      }).catch((error) => console.debug('读取缓存词典信息失败', error));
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
    const dictionaryWord = getPronunciationWord({ direction: pair.direction, text, translation: translation.translation });
    const result = {
      text,
      translation: translation.translation,
      direction: pair.direction,
      sourceLanguage: pair.source,
      targetLanguage: pair.target,
      detectedSource: translation.detectedSource,
      dictionary: null,
      rawDictionary: null,
      translationCandidateGroups: [],
      dictionaryLookupComplete: false,
      dictionaryLookupFailed: false
    };
    if (requestId !== state.requestId) return;
    await persistTranslationResult(cacheKey, result);
    await store.setPreferences({ lastInput: text });
    if (requestId !== state.requestId) return;
    displayResult(result, false);
    await renderHistory();
    setStatus(isUntranslatedResult(result)
      ? '未获得中文译文，请检查拼写或重新翻译。'
      : '已翻译 · 结果只保存在本机', isUntranslatedResult(result) ? 'error' : 'success');
    if (dictionaryWord) void enrichResultDetails(result, dictionaryWord, pair, apiKey, cacheKey, requestId);
  } catch (error) {
    if (requestId !== state.requestId) return;
    setStatus(getFriendlyError(error), 'error');
  } finally {
    if (requestId === state.requestId) setLoading(false);
  }
}

async function enrichResultDetails(result, dictionaryWord, pair, apiKey, cacheKey, requestId) {
  try {
    const rawDictionary = await store.getDictionaryCached(dictionaryWord) || await dictionaryClient.lookup(dictionaryWord);
    if (requestId !== state.requestId || state.latestResult !== result) return;
    if (!rawDictionary) {
      Object.assign(result, { dictionaryLookupComplete: true, dictionaryLookupFailed: false });
      if (state.latestResult === result) {
        renderPrimaryWordPronunciation(result);
        renderSourcePronunciation(result.text, null, result);
        renderTranslationCandidates(result);
      }
      await persistTranslationResult(cacheKey, result);
      return;
    }
    await store.setDictionaryCached(dictionaryWord, rawDictionary);
    const dictionary = rawDictionary;
    Object.assign(result, { dictionary, rawDictionary, dictionaryLookupComplete: true, dictionaryLookupFailed: false });
    state.latestDictionary = dictionary;
    renderPrimaryWordPronunciation(result);
    renderSourcePronunciation(result.text, result.direction === 'en-zh' ? dictionary : null, result);
    const translationCandidateGroups = await createTranslationCandidateGroups(rawDictionary, pair.direction, apiKey);
    if (requestId !== state.requestId || state.latestResult !== result) return;
    Object.assign(result, { dictionary, rawDictionary, translationCandidateGroups, dictionaryLookupComplete: true, dictionaryLookupFailed: false });
    state.latestDictionary = dictionary;
    renderPrimaryWordPronunciation(result);
    renderSourcePronunciation(result.text, result.direction === 'en-zh' ? dictionary : null, result);
    renderTranslationCandidates(result);
    await persistTranslationResult(cacheKey, result);
  } catch (error) {
    console.debug('补充词典信息失败，主翻译保持可用', error);
    if (requestId === state.requestId && state.latestResult === result) {
      Object.assign(result, { dictionaryLookupComplete: true, dictionaryLookupFailed: true });
      renderPrimaryWordPronunciation(result);
      renderSourcePronunciation(result.text, null, result);
      renderTranslationCandidates(result);
    }
  }
}

async function prepareResultForDisplay(result, pair) {
  const dictionaryWord = getPronunciationWord({ ...result, direction: pair.direction });
  if (!dictionaryWord) return result;
  const apiKey = await store.getApiKey();
  let rawDictionary = matchingDictionary(result.rawDictionary, dictionaryWord);
  try {
    rawDictionary = rawDictionary || await store.getDictionaryCached(dictionaryWord) || await dictionaryClient.lookup(dictionaryWord);
    if (!rawDictionary) return { ...result, dictionaryLookupComplete: true, dictionaryLookupFailed: false };
    if (!result.rawDictionary) await store.setDictionaryCached(dictionaryWord, rawDictionary);
    const existingDictionary = matchingDictionary(result.dictionary, dictionaryWord);
    const hasHighlights = Boolean(existingDictionary?.highlightWord && existingDictionary?.highlightTranslation);
    const alreadyPrepared = hasHighlights && isDictionaryLocalized(existingDictionary, pair.direction);
    const dictionary = alreadyPrepared
      ? existingDictionary
      : rawDictionary;
    if (state.latestResult === result) {
      Object.assign(result, { dictionary, rawDictionary, dictionaryLookupComplete: true, dictionaryLookupFailed: false });
      renderPrimaryWordPronunciation(result);
      renderSourcePronunciation(result.text, pair.direction === 'en-zh' ? dictionary : null, result);
    }
    const translationCandidateGroups = result.translationCandidateGroups?.length
      ? result.translationCandidateGroups
      : await createTranslationCandidateGroups(rawDictionary, pair.direction, apiKey);
    return { ...result, dictionary, rawDictionary, translationCandidateGroups, dictionaryLookupComplete: true, dictionaryLookupFailed: false };
  } catch (error) {
    console.debug('补充详细释义失败', error);
    return { ...result, dictionaryLookupComplete: true, dictionaryLookupFailed: true };
  }
}

function isDictionaryLocalized(dictionary, direction) {
  if (!dictionary || dictionary.detailDirection !== direction) return false;
  return (dictionary.meanings || []).every((meaning) => (meaning.definitions || []).every((definition) => (
    (direction !== 'en-zh' || definition.definitionTranslation !== undefined) &&
    (!definition.example || definition.exampleTranslation !== undefined)
  )));
}

async function createTranslationCandidateGroups(dictionary, direction, apiKey) {
  const words = candidateUtils.collectCandidateWords(dictionary, 6);
  if (words.length === 0) return [];
  const translatedLabels = {};
  if (direction === 'en-zh') {
    if (!apiKey) return [];
    try {
      const translated = await translator.translateBatch({ texts: words, source: 'en', target: 'zh-CN', apiKey });
      translated.forEach((item) => { translatedLabels[item.text.toLowerCase()] = item.translation; });
    } catch (error) {
      console.debug('候选译法翻译失败', error);
      return [];
    }
  }
  return candidateUtils.buildCandidateGroups({ dictionary, direction, translatedLabels, limit: 6 });
}

function isShortChineseTerm(value) {
  return /^[\u3400-\u9fff]{1,6}$/.test(String(value || '').trim());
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
  const untranslated = isUntranslatedResult(result);
  state.latestResult = result;
  state.latestDictionary = result.dictionary || null;
  state.selectedCandidate = '';
  state.dictionaryRequestId += 1;
  state.favoriteActive = false;
  elements.resultSection.classList.remove('is-hidden');
  elements.translationText.textContent = untranslated ? '暂未找到中文译文' : result.translation;
  elements.translationNotice.classList.toggle('is-hidden', !untranslated);
  elements.retryTranslationButton.classList.toggle('is-hidden', !untranslated);
  elements.copyButton.disabled = untranslated;
  elements.swapButton.disabled = untranslated;
  elements.favoriteButton.disabled = untranslated;
  elements.detectedLanguage.textContent = result.direction === 'zh-en' ? '中译英' : '英译中';
  elements.resultSavedLabel.textContent = untranslated ? '原文未被翻译' : fromCache ? '来自本地缓存' : '已保存到本机';
  elements.favoriteButton.classList.remove('is-active');
  elements.favoriteButton.textContent = '♡ 收藏';
  elements.speakSourceButton.classList.toggle('is-hidden', !containsEnglish(result.text));
  elements.speakTranslationButton.classList.toggle('is-hidden', untranslated || !containsEnglish(result.translation));
  renderSourcePronunciation(result.text, result.direction === 'en-zh' ? result.dictionary : null, result);
  elements.dictionaryCard.classList.add('is-hidden');
  renderPrimaryWordPronunciation(result);
  renderTranslationCandidates(result);
  syncFavoriteButton(result);
}

function renderPrimaryWordPronunciation(result) {
  const word = getPronunciationWord(result);
  const dictionary = matchingDictionary(result.dictionary, word);
  if (result.direction !== 'zh-en' || !word) {
    elements.primaryWordPronunciation.classList.add('is-hidden');
    elements.primaryPhoneticText.textContent = '';
    elements.primaryPronunciationButtons.replaceChildren();
    elements.primaryDetailsButton.classList.add('is-hidden');
    return;
  }
  elements.primaryWordPronunciation.classList.remove('is-hidden');
  const pronunciation = getWordPronunciation(word, dictionary);
  if (dictionary?.meanings?.length) {
    elements.primaryDetailsButton.classList.remove('is-hidden');
    elements.primaryDetailsButton.dataset.candidateWord = dictionary.word;
    elements.primaryDetailsButton.dataset.primary = 'true';
    elements.primaryDetailsButton.dataset.candidateLabel = result.translation;
  } else {
    elements.primaryDetailsButton.classList.add('is-hidden');
  }
  elements.primaryPhoneticText.textContent = hasPhonetic(pronunciation) ? formatPhonetics(pronunciation) : getPhoneticStatus(result);
  renderPronunciationButtons(pronunciation, elements.primaryPronunciationButtons, word);
}

function renderSourcePronunciation(text, dictionary = null, result = null) {
  const value = String(text || '').trim();
  if (result && KuaiyiUtils.normalizeWhitespace(value) !== KuaiyiUtils.normalizeWhitespace(elements.sourceInput.value)) return;
  elements.sourceDetailsButton.classList.add('is-hidden');
  if (!containsEnglish(value)) {
    elements.sourcePronunciation.classList.add('is-hidden');
    elements.sourcePhoneticText.textContent = '';
    elements.sourcePronunciationButtons.replaceChildren();
    return;
  }

  elements.sourcePronunciation.classList.remove('is-hidden');
  const word = isEnglishWord(value) ? value.toLowerCase() : '';
  const matching = matchingDictionary(dictionary, word);
  const pronunciation = word ? getWordPronunciation(word, matching) : null;
  elements.sourcePhoneticText.textContent = isEnglishWord(value)
    ? hasPhonetic(pronunciation) ? formatPhonetics(pronunciation) : getPhoneticStatus(result)
    : '';
  if (result?.direction === 'en-zh' && matching?.meanings?.length) {
    elements.sourceDetailsButton.classList.remove('is-hidden');
    elements.sourceDetailsButton.dataset.primary = 'true';
    elements.sourceDetailsButton.dataset.candidateWord = word;
    elements.sourceDetailsButton.dataset.candidateLabel = result.translation;
  }
  renderPronunciationButtons(pronunciation, elements.sourcePronunciationButtons, value);
}

function matchingDictionary(dictionary, word) {
  return dictionary && word && String(dictionary.word || '').toLowerCase() === word.toLowerCase() ? dictionary : null;
}

function hasPhonetic(pronunciation) {
  return Boolean(pronunciation?.phonetic || pronunciation?.phoneticVariants?.some((entry) => entry.text));
}

function getPhoneticStatus(result) {
  if (state.pronunciationLoadFailed) return '本地音标加载失败，请刷新插件；可先朗读';
  if (!pronunciationClient.isLoaded()) return '加载本地音标…';
  if (result?.dictionaryLookupFailed) return '音标服务连接失败，可先朗读';
  if (result?.dictionaryLookupComplete) return '未收录该词音标';
  return result ? '正在补查音标…' : '本地词表未收录，翻译后补查';
}

function getWordPronunciation(word, dictionary) {
  if (!state.pronunciationLoadRequested) {
    state.pronunciationLoadRequested = true;
    void pronunciationClient.load().then(() => {
      const result = state.latestResult;
      const sameInput = result && KuaiyiUtils.normalizeWhitespace(result.text) === KuaiyiUtils.normalizeWhitespace(elements.sourceInput.value);
      renderSourcePronunciation(elements.sourceInput.value, sameInput && result.direction === 'en-zh' ? result.dictionary : null, sameInput ? result : null);
      if (result) renderPrimaryWordPronunciation(result);
    }).catch((error) => {
      state.pronunciationLoadFailed = true;
      console.debug('本地音标资源加载失败', error);
      const result = state.latestResult;
      const sameInput = result && KuaiyiUtils.normalizeWhitespace(result.text) === KuaiyiUtils.normalizeWhitespace(elements.sourceInput.value);
      renderSourcePronunciation(elements.sourceInput.value, sameInput && result.direction === 'en-zh' ? result.dictionary : null, sameInput ? result : null);
      if (result) renderPrimaryWordPronunciation(result);
    });
  }
  return KuaiyiPronunciation.combinePronunciation(dictionary, pronunciationClient.get(word));
}

function renderTranslationCandidates(result) {
  elements.translationCandidateGroups.replaceChildren();
  const groups = result.translationCandidateGroups || [];
  const dictionary = result.rawDictionary || result.dictionary;
  const hasPrimaryDetails = Boolean(dictionary?.word);
  const hasLookupTarget = result.direction === 'en-zh'
    ? isEnglishWord(result.text)
    : isShortChineseTerm(result.text) && isEnglishWord(result.translation);
  elements.translationOptions.classList.toggle('is-hidden', !hasLookupTarget && !hasPrimaryDetails && groups.length === 0);
  elements.emptyTranslationCandidates.classList.toggle('is-hidden', groups.length > 0);
  if (groups.length === 0) {
    elements.emptyTranslationCandidates.textContent = result.dictionaryLookupFailed
      ? '词典查询暂时失败；主译文仍可用，请稍后重试。'
      : !result.dictionaryLookupComplete
        ? '正在查询词典近义表达…'
        : hasPrimaryDetails
          ? '词典暂未提供更多近义表达'
          : '词典暂未收录这个词；英文朗读仍可用。';
  }
  groups.forEach((group) => {
    const row = document.createElement('div');
    row.className = 'translation-candidate-group';
    const label = document.createElement('span');
    label.className = 'translation-candidate-pos';
    label.textContent = group.label;
    const candidates = document.createElement('div');
    candidates.className = 'translation-candidate-list';
    group.candidates.forEach((candidate) => {
      const button = document.createElement('button');
      button.type = 'button';
      button.className = 'translation-candidate';
      button.dataset.candidateWord = candidate.word;
      button.dataset.candidateLabel = candidate.label;
      button.setAttribute('aria-expanded', 'false');
      button.title = `查看 ${candidate.word} 的发音和释义`;
      button.textContent = candidate.label;
      candidates.appendChild(button);
    });
    row.append(label, candidates);
    elements.translationCandidateGroups.appendChild(row);
  });
}

async function openCandidateDetails(button) {
  const result = state.latestResult;
  if (!result) return;
  const word = button.dataset.candidateWord;
  const requestId = ++state.dictionaryRequestId;
  state.selectedCandidate = word;
  elements.translationCandidateGroups.querySelectorAll('[data-candidate-word]').forEach((item) => {
    item.setAttribute('aria-expanded', String(item === button));
  });
  elements.primaryDetailsButton.setAttribute('aria-expanded', String(button === elements.primaryDetailsButton));
  elements.sourceDetailsButton.setAttribute('aria-expanded', String(button === elements.sourceDetailsButton));
  elements.dictionaryEyebrow.textContent = '正在查词';
  elements.dictionaryStatus.textContent = '';
  elements.dictionaryStatus.classList.add('is-hidden');
  elements.dictionaryStatus.textContent = '正在读取读音和词典释义…';
  elements.dictionaryStatus.classList.remove('is-hidden');
  elements.meaningsList.replaceChildren();
  elements.phoneticText.textContent = '';
  elements.pronunciationButtons.replaceChildren();
  elements.dictionaryWord.textContent = word;
  elements.dictionaryCard.classList.remove('is-hidden');
  elements.dictionaryCard.scrollIntoView({ block: 'nearest', behavior: 'smooth' });

  try {
    const isPrimary = button.dataset.primary === 'true';
    let dictionary = isPrimary ? (result.dictionary || result.rawDictionary) : await store.getDictionaryCached(word);
    if (!dictionary) {
      dictionary = await dictionaryClient.lookup(word);
      if (dictionary) await store.setDictionaryCached(word, dictionary);
    }
    if (requestId !== state.dictionaryRequestId || state.latestResult !== result) return;
    if (!dictionary) {
      elements.dictionaryEyebrow.textContent = '详细释义';
      elements.dictionaryStatus.textContent = '这个译法暂时查不到发音或词典解释。';
      return;
    }
    const apiKey = await store.getApiKey();
    const detailDirection = result.direction;
    let keywords = result.direction === 'en-zh'
      ? { sourceWord: word, translatedWord: button.dataset.candidateLabel || result.translation }
      : { sourceWord: result.text, translatedWord: word };
    if (isPrimary && isDictionaryLocalized(dictionary, detailDirection)) {
      // The primary dictionary was already localized during the main translation.
    } else if (apiKey) {
      try {
        dictionary = await localizeDictionary(dictionary, detailDirection, apiKey, keywords);
      } catch (error) {
        console.debug('候选释义翻译失败', error);
        dictionary = { ...dictionary, detailDirection, highlightWord: keywords.sourceWord, highlightTranslation: keywords.translatedWord };
        elements.dictionaryStatus.textContent = '读音可用；中文释义暂时无法翻译。';
        elements.dictionaryStatus.classList.remove('is-hidden');
      }
    } else {
      dictionary = { ...dictionary, detailDirection, highlightWord: keywords.sourceWord, highlightTranslation: keywords.translatedWord };
      elements.dictionaryStatus.textContent = '读音可用；配置翻译 Key 后可查看中文释义。';
      elements.dictionaryStatus.classList.remove('is-hidden');
    }
    if (requestId !== state.dictionaryRequestId || state.latestResult !== result) return;
    if (elements.dictionaryStatus.textContent === '正在读取读音和词典释义…') {
      elements.dictionaryStatus.textContent = '';
      elements.dictionaryStatus.classList.add('is-hidden');
    }
    renderDictionary(dictionary);
    if (isPrimary) {
      result.dictionary = dictionary;
      await persistTranslationResult(makeCacheKey(result.text, result.direction), result);
    }
  } catch (error) {
    if (requestId !== state.dictionaryRequestId || state.latestResult !== result) return;
    console.debug('加载候选词典详情失败', error);
    elements.dictionaryEyebrow.textContent = '详细释义';
    elements.dictionaryStatus.textContent = '词典暂时不可用，请稍后再点一次。';
    elements.dictionaryStatus.classList.remove('is-hidden');
  }
}

function closeDictionaryDetails() {
  state.dictionaryRequestId += 1;
  state.selectedCandidate = '';
  elements.dictionaryCard.classList.add('is-hidden');
  elements.dictionaryStatus.textContent = '';
  elements.translationCandidateGroups.querySelectorAll('[data-candidate-word]').forEach((button) => button.setAttribute('aria-expanded', 'false'));
  elements.primaryDetailsButton.setAttribute('aria-expanded', 'false');
  elements.sourceDetailsButton.setAttribute('aria-expanded', 'false');
}

function renderDictionary(dictionary) {
  if (!dictionary) {
    elements.dictionaryCard.classList.add('is-hidden');
    return;
  }
  elements.dictionaryCard.classList.remove('is-hidden');
  elements.dictionaryEyebrow.textContent = '详细释义';
  if (!elements.dictionaryStatus.textContent) elements.dictionaryStatus.classList.add('is-hidden');
  elements.dictionaryWord.textContent = dictionary.word;
  elements.phoneticText.textContent = formatPhonetics(dictionary);
  renderPronunciationButtons(dictionary, elements.pronunciationButtons);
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
  if (!dictionary) return '词典暂未提供音标';
  const variants = dictionary.phoneticVariants || [];
  if (variants.length > 0) {
    const unique = [];
    const seen = new Set();
    variants.forEach((variant) => {
      const key = `${variant.region || 'generic'}|${variant.text}`;
      if (!seen.has(key)) {
        seen.add(key);
        const region = variant.region === 'en-US' ? '美' : variant.region === 'en-GB' ? '英' : '';
        unique.push(`${region} ${variant.text}`.trim());
      }
    });
    return unique.join('   ·   ');
  }
  return dictionary.phonetic || '暂无音标';
}

function renderPronunciationButtons(dictionary, container = elements.pronunciationButtons, fallbackText = '') {
  container.replaceChildren();
  const variants = getAudioVariants(dictionary);
  if (variants.length === 0) {
    const regions = [...new Set((dictionary?.phoneticVariants || []).map((entry) => entry.region).filter(Boolean))];
    if (regions.length) {
      regions.forEach((region) => container.appendChild(createAudioButton(formatAudioRegion(region), { region, url: null }, dictionary, fallbackText)));
      return;
    }
    const button = createAudioButton('通用发音', null, dictionary, fallbackText);
    container.appendChild(button);
    return;
  }
  variants.forEach((variant) => {
    container.appendChild(createAudioButton(formatAudioRegion(variant.region), variant, dictionary));
  });
}

function getAudioVariants(dictionary) {
  if (!dictionary) return [];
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

function createAudioButton(label, variant, dictionary, fallbackText = '') {
  const button = document.createElement('button');
  button.type = 'button';
  button.className = 'audio-button pronunciation-button';
  button.setAttribute('aria-label', `播放${label}发音`);
  button.title = variant?.url ? `播放${label}词典音频` : `${label}朗读（浏览器语音）`;
  button.textContent = `🔊 ${label}`;
  button.addEventListener('click', () => dictionary ? playWordAudio(dictionary, variant) : speak(fallbackText));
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

async function copyText(text, successMessage = '已复制译文') {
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
  showToast(successMessage);
}

function playWordAudio(dictionary, variant = null) {
  if (!dictionary) return;
  const audioUrl = variant ? variant.url : getAudioVariants(dictionary)[0]?.url;
  if (audioUrl) {
    const audio = new Audio(audioUrl);
    audio.play().catch(() => speak(dictionary.word, variant?.region));
  } else {
    speak(dictionary.word, variant?.region);
  }
}

function speak(text, language = null) {
  if (!text || !('speechSynthesis' in window)) {
    showToast('当前浏览器不支持朗读');
    return;
  }
  window.speechSynthesis.cancel();
  const utterance = new SpeechSynthesisUtterance(text);
  utterance.lang = language || (/[\u3400-\u9fff]/.test(text) ? 'zh-CN' : 'en-US');
  window.speechSynthesis.speak(utterance);
}

function playEnglishText(text, dictionary = null) {
  if (!text) return;
  if (dictionary && isEnglishWord(text)) {
    playWordAudio(dictionary);
    return;
  }
  speak(text);
}

function containsEnglish(text) {
  return /[A-Za-z]/.test(String(text || ''));
}

function setLoading(loading) {
  elements.loadingSection.classList.toggle('is-hidden', !loading);
  elements.translateButton.disabled = loading;
  elements.retryTranslationButton.disabled = loading;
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
