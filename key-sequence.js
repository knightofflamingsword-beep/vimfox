(function (root, factory) {
  const api = factory();
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  root.VimfoxKeySequence = api;
})(globalThis, function () {
  function create({ timeoutMs = 600, schedule = setTimeout, cancel = clearTimeout } = {}) {
    let timer = null;
    let pending = false;

    function reset() {
      if (timer !== null) cancel(timer);
      timer = null;
      pending = false;
    }

    function consume(key) {
      if (pending) {
        reset();
        if (key === 'i') return 'focus-input';
        if (key === 'g') return 'top';
        return 'cancelled';
      }
      if (key === 'g') {
        pending = true;
        timer = schedule(reset, timeoutMs);
        return 'pending';
      }
      return null;
    }

    return {
      consume,
      reset,
      get pending() { return pending; }
    };
  }

  return { create };
});
