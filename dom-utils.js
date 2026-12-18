(function (root, factory) {
  const api = factory();
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  root.VimfoxDomUtils = api;
})(globalThis, function () {
  function isEditableRoot(element) {
    return Boolean(element?.isContentEditable && !element.parentElement?.isContentEditable);
  }

  function resolveLinkUrl(element) {
    const href = element?.href?.baseVal ?? element?.href ?? element?.getAttribute?.('href');
    if (typeof href !== 'string' || !href.trim()) return null;

    try {
      return new URL(href, element.ownerDocument?.baseURI).href;
    } catch {
      return null;
    }
  }

  return { isEditableRoot, resolveLinkUrl };
});
