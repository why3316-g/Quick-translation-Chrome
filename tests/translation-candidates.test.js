const test = require('node:test');
const assert = require('node:assert/strict');
require('../shared/translation-utils.js');
const { buildCandidateGroups, collectCandidateWords } = require('../shared/translation-candidates.js');

const dictionary = {
  word: 'test',
  meanings: [
    { partOfSpeech: 'noun', synonyms: ['exam', 'trial', 'test'], definitions: [{ synonyms: ['assessment'] }] },
    { partOfSpeech: 'verb', synonyms: ['check', 'examine', 'try'] }
  ]
};

test('groups unique synonyms by part of speech and uses Chinese labels', () => {
  const groups = buildCandidateGroups({
    dictionary,
    direction: 'en-zh',
    translatedLabels: { exam: '考试', trial: '试验', assessment: '评估', check: '检查', examine: '检验', try: '尝试' }
  });
  assert.deepEqual(groups.map((group) => group.label), ['名词', '动词']);
  assert.deepEqual(groups[0].candidates.map((candidate) => candidate.label), ['考试', '试验', '评估']);
  assert.equal(groups[1].candidates[0].word, 'check');
});

test('collects at most six unique English candidates and excludes the headword', () => {
  assert.deepEqual(collectCandidateWords(dictionary), ['exam', 'trial', 'assessment', 'check', 'examine', 'try']);
  assert.equal(collectCandidateWords(dictionary, 2).length, 2);
});

test('Chinese to English candidates display the English synonyms directly', () => {
  const groups = buildCandidateGroups({ dictionary, direction: 'zh-en' });
  assert.equal(groups[0].candidates[0].label, 'exam');
  assert.equal(groups[0].candidates[0].word, 'exam');
});

test('omits candidates without a translated label and rejects unsafe terms', () => {
  const groups = buildCandidateGroups({
    dictionary: { word: 'safe', meanings: [{ partOfSpeech: 'noun', synonyms: ['unsafe<script>', 'good word'] }] },
    direction: 'en-zh',
    translatedLabels: { 'good word': '好词' }
  });
  assert.deepEqual(groups[0].candidates.map((candidate) => candidate.label), ['好词']);
});
