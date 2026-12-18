(function (root, factory) {
  const api = factory();
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  root.VimfoxScrollEasing = api;
})(globalThis, function () {
  const REFERENCE_FRAME_MS = 1000 / 60;
  const REFERENCE_REMAINING = 0.7;

  function frameFactor(deltaMs) {
    const elapsed = Math.max(0, Math.min(50, Number(deltaMs) || 0));
    return 1 - Math.pow(REFERENCE_REMAINING, elapsed / REFERENCE_FRAME_MS);
  }

  return { frameFactor };
});
