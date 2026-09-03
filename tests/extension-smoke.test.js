const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const root = path.resolve(__dirname, '..');

test('manifest uses MV3 and only declares the planned permissions', () => {
  const manifest = JSON.parse(fs.readFileSync(path.join(root, 'manifest.json'), 'utf8'));
  assert.equal(manifest.manifest_version, 3);
  assert.deepEqual(manifest.permissions.sort(), ['activeTab', 'clipboardWrite', 'scripting', 'storage'].sort());
  assert.deepEqual(manifest.host_permissions.sort(), [
    'https://api.dictionaryapi.dev/*',
    'https://translation.googleapis.com/*'
  ].sort());
  assert.equal('key' in manifest, false);
  assert.equal('oauth2' in manifest, false);
});

test('popup references every script and required interaction element', () => {
  const html = fs.readFileSync(path.join(root, 'popup.html'), 'utf8');
  const scriptRefs = [
    'shared/translation-utils.js',
    'storage/local-store.js',
    'api/google-translate.js',
    'api/dictionary.js',
    'popup.js'
  ];
  scriptRefs.forEach((ref) => assert.match(html, new RegExp(`src="${ref.replaceAll('/', '\\/')}"`)));
  [
    'sourceInput', 'translateButton', 'settingsPanel', 'apiKeyInput', 'saveKeyButton',
    'translationText', 'dictionaryCard', 'historyList', 'favoritesList', 'historyTab',
    'favoritesTab', 'copyButton', 'swapButton', 'favoriteButton', 'pronunciationButtons'
  ].forEach((id) => assert.match(html, new RegExp(`id="${id}"`)));
});

test('source does not contain a likely hard-coded API key', () => {
  const source = fs.readFileSync(path.join(root, 'popup.js'), 'utf8');
  assert.doesNotMatch(source, /AIza[0-9A-Za-z_-]{20,}/);
});

test('history rows constrain long text so it cannot widen the popup', () => {
  const html = fs.readFileSync(path.join(root, 'popup.js'), 'utf8');
  const css = fs.readFileSync(path.join(root, 'popup.css'), 'utf8');
  assert.match(html, /copy\.className\s*=\s*['"]history-copy['"]/);
  assert.match(css, /\.history-copy\s*\{[^}]*min-width\s*:\s*0/);
});
