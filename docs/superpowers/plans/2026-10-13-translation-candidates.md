# 多候选翻译与英文朗读 Implementation Plan

> **For agentic workers:** implement in the current project checkout and keep each task independently verifiable.

**Goal:** Add word-level alternate translations grouped by part of speech, on-demand pronunciation/definition details, and English speech controls for all English text.

**Architecture:** Keep Google Cloud Translation as the source of the primary translation. Normalize English dictionary synonyms and use them as explicitly labeled lexical alternatives. Translate alternative labels in one bounded batch for English-to-Chinese; fetch each alternative's dictionary detail only when clicked and cache it locally.

**Tech Stack:** Chrome MV3, vanilla JavaScript/HTML/CSS, Node built-in test runner, `chrome.storage.local`.

---

## Files

- Modify `api/dictionary.js`: normalize entry arrays, phonetics, word-level and definition-level synonyms.
- Create `shared/translation-candidates.js`: pure bounded grouping and candidate generation.
- Modify `storage/local-store.js`: bounded 24-hour candidate dictionary cache.
- Modify `popup.html`, `popup.css`, `popup.js`: candidate groups, lazy detail loading, speech controls, fallback states.
- Modify `tests/api.test.js`, `tests/local-store.test.js`; create `tests/translation-candidates.test.js`; extend `tests/extension-smoke.test.js`.
- Update `README.md` and both synced project instruction files to state the API limitations and regression flow.

## Task 1: Preserve dictionary synonyms

- [x] Add a fixture that has multiple entries, two parts of speech, meaning-level synonyms and definition-level synonyms.
- [x] Assert normalized output keeps phonetics, POS, examples, and both synonym sources while deduplicating.
- [x] Implement `normalizeEntry(entries)` to merge entries without losing POS boundaries.
- [x] Verify 404 remains optional and unknown region remains unknown.

## Task 2: Pure candidate grouping

- [x] Add tests for POS grouping, duplicate removal, primary-word filtering, invalid terms, translation labels, and a hard cap of six alternatives.
- [x] Implement an exported `buildCandidateGroups({ dictionary, direction, translatedLabels, limit })` pure function.
- [x] Map POS through `formatPartOfSpeech`; en-zh uses translated labels when available and retains the associated English lemma for lookup.
- [x] Verify with `node --test tests/translation-candidates.test.js`.

## Task 3: Local dictionary cache

- [x] Add tests for case-insensitive lookup, 24-hour expiry, 100-item cap, and unrelated storage preservation.
- [x] Implement `getDictionaryCached(word)` and `setDictionaryCached(word, value)` with independent key `kuaiyi_dictionary_cache`.
- [x] Verify with `node --test tests/local-store.test.js`.

## Task 4: Candidate creation and detail loading

- [x] Build candidate groups from the primary dictionary result for single English words and short Chinese terms whose primary result is one English term.
- [x] For en-zh, batch translate at most six unique synonym lemmas once; if this fails, keep the main translation and show no unlabelled raw English as Chinese.
- [x] Add a delegated click handler to candidate controls; load the primary dictionary from result data or use the local cache before making one dictionary request.
- [x] Localize detail definitions/examples with existing Cloud Translation methods when an API key is available; keep pronunciation/audio usable if detail localization fails.
- [x] Cache successful dictionary responses and prevent stale async clicks from replacing the currently selected candidate.

## Task 5: Result UI and English speech

- [x] Add a semantic candidate region with POS sections, buttons, selected/loading/error states, and empty state.
- [x] Add source-English speech alongside translation-English speech; keep word playback on dictionary audio when available and use `SpeechSynthesisUtterance` fallback.
- [x] Clicking a candidate expands its detail card and populates IPA/audio/definitions/examples; empty IPA or audio stays absent rather than fabricated.
- [x] Preserve current favorite, copy, swap, history, and cache behavior.
- [x] Extend smoke tests for all new required elements and runtime handlers.

## Task 6: Documentation and full verification

- [x] Update README and AGENTS/claude instructions with the word-only candidate scope, best-effort dictionary coverage, TTS fallback, and IPA limitation.
- [x] Run `node --test tests\*.test.js`.
- [x] Run `node --check popup.js`, `node --check api\dictionary.js`, `node --check shared\translation-candidates.js`, `node --check storage\local-store.js`, and existing checks.
- [x] Parse `manifest.json`, run `git diff --check`, and inspect `git status`.
