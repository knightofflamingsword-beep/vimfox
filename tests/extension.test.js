const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const root = path.resolve(__dirname, '..');
const manifest = JSON.parse(fs.readFileSync(path.join(root, 'manifest.json'), 'utf8'));

test('manifest references files that exist', () => {
  const referenced = [
    ...manifest.background.scripts,
    ...manifest.content_scripts.flatMap(script => script.js),
    manifest.options_ui.page,
    'options.js'
  ];
  for (const file of referenced) {
    assert.ok(fs.existsSync(path.join(root, file)), `missing manifest file: ${file}`);
  }
});

test('extension JavaScript files parse', () => {
  const files = [
    ...manifest.background.scripts,
    ...manifest.content_scripts.flatMap(script => script.js),
    'options.js'
  ];
  for (const file of new Set(files)) {
    const source = fs.readFileSync(path.join(root, file), 'utf8');
    assert.doesNotThrow(() => new vm.Script(source, { filename: file }), file);
  }
});

test('storage permission and options page are declared', () => {
  assert.ok(manifest.permissions.includes('storage'));
  assert.equal(manifest.options_ui.page, 'options.html');
});

test('content script has no stray identifier after key-sequence initialization', () => {
  const source = fs.readFileSync(path.join(root, 'content.js'), 'utf8');
  assert.ok(source.includes('const gSequence = globalThis.VimfoxKeySequence.create({ timeoutMs: 600 });'));
  assert.equal(source.includes(');ium'), false);
  assert.equal(source.includes('actsk;'), false);
});

test('Firefox Gecko ID is stable and configured', () => {
  assert.match(manifest.browser_specific_settings.gecko.id, /^\{[0-9a-f-]{36}\}$/i);
});

test('hint overlays are repositioned after window and shadow-root scrolling', () => {
  const source = fs.readFileSync(path.join(root, 'content.js'), 'utf8');
  assert.match(source, /addEventListener\('scroll', scheduleHintPositions, true\)/);
  assert.match(source, /hintRoot\.addEventListener\('scroll', scheduleHintPositions, true\)/);
  assert.match(source, /hint\.div\.style\.left = rect\.left \+ 'px'/);
  assert.match(source, /hint\.div\.style\.top = rect\.top \+ 'px'/);
});

test('empty searches show feedback after the search bar has closed', () => {
  const source = fs.readFileSync(path.join(root, 'content.js'), 'utf8');
  assert.match(source, /showSearchNotice\('Совпадений не найдено'\)/);
  assert.match(source, /aria-live', 'polite'/);
});

test('J/K tab messages handle rejected runtime promises', () => {
  const source = fs.readFileSync(path.join(root, 'content.js'), 'utf8');
  assert.match(source, /browser\.runtime\.sendMessage\(\{ tab: d \}\)\.catch\(\(\) => \{\}\)/);
});
