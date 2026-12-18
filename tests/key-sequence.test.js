const test = require('node:test');
const assert = require('node:assert/strict');
const { create } = require('../key-sequence.js');

function createFakeTimers() {
  let nextId = 1;
  const callbacks = new Map();
  return {
    callbacks,
    schedule(callback) {
      const id = nextId++;
      callbacks.set(id, callback);
      return id;
    },
    cancel(id) {
      callbacks.delete(id);
    },
    runAll() {
      const pending = [...callbacks.values()];
      callbacks.clear();
      pending.forEach(callback => callback());
    }
  };
}

function createSequence() {
  const timers = createFakeTimers();
  const sequence = create({
    timeoutMs: 600,
    schedule: callback => timers.schedule(callback),
    cancel: id => timers.cancel(id)
  });
  return { sequence, timers };
}

test('gi focuses the first input', () => {
  const { sequence } = createSequence();
  assert.equal(sequence.consume('g'), 'pending');
  assert.equal(sequence.pending, true);
  assert.equal(sequence.consume('i'), 'focus-input');
  assert.equal(sequence.pending, false);
});

test('gg scrolls to the top', () => {
  const { sequence } = createSequence();
  assert.equal(sequence.consume('g'), 'pending');
  assert.equal(sequence.consume('g'), 'top');
});

test('an invalid second key cancels the prefix immediately', () => {
  const { sequence } = createSequence();
  assert.equal(sequence.consume('g'), 'pending');
  assert.equal(sequence.consume('x'), 'cancelled');
  assert.equal(sequence.consume('i'), null);
});

test('an expired prefix cannot consume a later key', () => {
  const { sequence, timers } = createSequence();
  assert.equal(sequence.consume('g'), 'pending');
  timers.runAll();
  assert.equal(sequence.pending, false);
  assert.equal(sequence.consume('i'), null);
});

test('reset cancels the pending timeout', () => {
  const { sequence, timers } = createSequence();
  assert.equal(sequence.consume('g'), 'pending');
  assert.equal(timers.callbacks.size, 1);
  sequence.reset();
  assert.equal(sequence.pending, false);
  assert.equal(timers.callbacks.size, 0);
});
