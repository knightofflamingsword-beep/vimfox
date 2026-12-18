const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { frameFactor } = require('../scroll-easing.js');

const root = path.resolve(__dirname, '..');
const backgroundSource = fs.readFileSync(path.join(root, 'background.js'), 'utf8');

test('d/u easing has the same one-second decay at common refresh rates', () => {
  const expectedRemaining = Math.pow(0.7, 60);
  for (const refreshRate of [30, 60, 75, 90, 120, 144, 165, 240]) {
    const frameDuration = 1000 / refreshRate;
    let remaining = 1;
    for (let frame = 0; frame < refreshRate; frame += 1) {
      remaining *= 1 - frameFactor(frameDuration);
    }
    assert.ok(
      Math.abs(remaining - expectedRemaining) < 1e-10,
      `different decay at ${refreshRate} Hz: ${remaining}`
    );
  }
});

test('scroll easing clamps frame deltas and never returns an invalid factor', () => {
  assert.equal(frameFactor(0), 0);
  assert.equal(frameFactor(-10), 0);
  assert.ok(frameFactor(16.6667) > 0 && frameFactor(16.6667) < 1);
  assert.equal(frameFactor(100), frameFactor(50));
  assert.ok(Number.isFinite(frameFactor(Number.NaN)));
});

function loadBackground(tabs) {
  let onMessage;
  const calls = { created: [], queried: [], updated: [] };
  const browser = {
    runtime: {
      onMessage: {
        addListener(callback) { onMessage = callback; }
      }
    },
    tabs: {
      async create(properties) { calls.created.push(properties); },
      async query(query) { calls.queried.push(query); return tabs; },
      async update(id, properties) { calls.updated.push({ id, ...properties }); }
    }
  };

  vm.runInNewContext(backgroundSource, { browser, URL });
  assert.equal(typeof onMessage, 'function');
  return { onMessage, calls };
}

test('new-tab handler rejects file URLs and accepts web URLs', async () => {
  const { onMessage, calls } = loadBackground([]);
  const sender = { tab: { id: 1, windowId: 7 } };

  await onMessage({ type: 'open-tab', url: 'file:///home/user/private.txt' }, sender);
  assert.equal(calls.created.length, 0);

  await onMessage({ type: 'open-tab', url: 'javascript:alert(1)' }, sender);
  assert.equal(calls.created.length, 0);

  await onMessage({ type: 'open-tab', url: 'https://example.com/path' }, sender);
  assert.equal(calls.created.length, 1);
  assert.equal(calls.created[0].url, 'https://example.com/path');
  assert.equal(calls.created[0].active, true);
});

test('tab navigation wraps large positive and negative offsets', async () => {
  const tabs = [{ id: 1 }, { id: 2 }, { id: 3 }];
  const { onMessage, calls } = loadBackground(tabs);
  const sender = { tab: { id: 1, windowId: 12 } };

  await onMessage({ tab: -100 }, sender);
  await onMessage({ tab: 100 }, sender);

  assert.equal(calls.queried.length, 2);
  assert.equal(calls.queried[0].windowId, 12);
  assert.equal(calls.queried[0].hidden, false);
  assert.equal(calls.updated.length, 2);
  assert.equal(calls.updated[0].id, 3);
  assert.equal(calls.updated[1].id, 2);
});
