const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { isEditableRoot, resolveLinkUrl } = require('../dom-utils.js');

const root = path.resolve(__dirname, '..');

test('only the outer contenteditable element is a hint candidate', () => {
  const editor = { isContentEditable: true, parentElement: null };
  const paragraph = { isContentEditable: true, parentElement: editor };
  const span = { isContentEditable: true, parentElement: paragraph };
  const ordinary = { isContentEditable: false, parentElement: null };

  assert.equal(isEditableRoot(editor), true);
  assert.equal(isEditableRoot(paragraph), false);
  assert.equal(isEditableRoot(span), false);
  assert.equal(isEditableRoot(ordinary), false);
});

test('SVG animated href is resolved against the document base URL', () => {
  const svgLink = {
    href: { baseVal: '../docs/start.html' },
    ownerDocument: { baseURI: 'https://example.com/assets/icons.svg' }
  };

  assert.equal(resolveLinkUrl(svgLink), 'https://example.com/docs/start.html');
});

test('HTML anchor href strings are resolved without changing their destination', () => {
  const htmlLink = {
    href: 'https://example.org/path',
    ownerDocument: { baseURI: 'https://example.com/' }
  };

  assert.equal(resolveLinkUrl(htmlLink), 'https://example.org/path');
});

test('missing or invalid link URLs are ignored', () => {
  assert.equal(resolveLinkUrl({ href: '', ownerDocument: { baseURI: 'https://example.com/' } }), null);
  assert.equal(resolveLinkUrl({ href: { baseVal: 'relative/path' } }), null);
});

test('manifest loads DOM helpers before the content script', () => {
  const manifest = JSON.parse(fs.readFileSync(path.join(root, 'manifest.json'), 'utf8'));
  const scripts = manifest.content_scripts[0].js;
  assert.ok(scripts.indexOf('dom-utils.js') >= 0);
  assert.ok(scripts.indexOf('dom-utils.js') < scripts.indexOf('content.js'));
});

test('content script uses the DOM helpers for editable roots and new-tab URLs', () => {
  const source = fs.readFileSync(path.join(root, 'content.js'), 'utf8');
  assert.match(source, /VimfoxDomUtils\.isEditableRoot\(el\)/);
  assert.match(source, /VimfoxDomUtils\.resolveLinkUrl\(el\)/);
});
