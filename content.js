(() => {
  const DEFAULT_SETTINGS = Object.freeze({
    hintCharacters: 'asdfghjkl',
    scrollSpeed: 0.9,
    scrollSmoothing: 30,
    minimumKeyPress: 85
  });
  let settings = { ...DEFAULT_SETTINGS };
  let CH = DEFAULT_SETTINGS.hintCharacters;
  let SPEED = DEFAULT_SETTINGS.scrollSpeed;
  let TAU = DEFAULT_SETTINGS.scrollSmoothing;
  let MIN = DEFAULT_SETTINGS.minimumKeyPress;

  function applySettings(values) {
    settings = { ...settings, ...values };
    const chars = String(settings.hintCharacters ?? DEFAULT_SETTINGS.hintCharacters).toLowerCase();
    CH = /^[a-z]{2,26}$/.test(chars) && new Set(chars).size === chars.length
      ? chars : DEFAULT_SETTINGS.hintCharacters;
    const number = (value, fallback, min, max) => {
      const parsed = Number(value);
      return Number.isFinite(parsed) ? Math.min(max, Math.max(min, parsed)) : fallback;
    };
    SPEED = number(settings.scrollSpeed, DEFAULT_SETTINGS.scrollSpeed, 0.2, 3);
    TAU = number(settings.scrollSmoothing, DEFAULT_SETTINGS.scrollSmoothing, 5, 150);
    MIN = number(settings.minimumKeyPress, DEFAULT_SETTINGS.minimumKeyPress, 10, 250);
  }

  if (typeof browser !== 'undefined' && browser.storage?.local) {
    browser.storage.local.get(DEFAULT_SETTINGS).then(applySettings).catch(() => {});
    browser.storage.onChanged.addListener((changes, area) => {
      if (area !== 'local') return;
      const updated = {};
      for (const key of Object.keys(DEFAULT_SETTINGS)) {
        if (changes[key]) updated[key] = changes[key].newValue ?? DEFAULT_SETTINGS[key];
      }
      if (Object.keys(updated).length) applySettings(updated);
    });
  }

  const gSequence = globalThis.VimfoxKeySequence.create({ timeoutMs: 600 });
  const isField = el => el.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(el.tagName);
  let hints = [], buf = '', newTab = false, hintPositionFrame = 0;
  const hintScrollRoots = new Set();

  // ---------- что скроллить: в чатах и веб-приложениях прокручивается не окно, а внутренний блок ----------
  let lastEl = null; // последний элемент, по которому кликнули (как в Vimium)
  addEventListener('mousedown', e => { lastEl = e.composedPath()[0]; }, true);
  const rootEl = () => document.scrollingElement || document.documentElement;
  const canScroll = el => el.scrollHeight > el.clientHeight + 1 && /^(auto|scroll|overlay)$/.test(getComputedStyle(el).overflowY);
  const scrollableUp = el => { for (; el && el !== document.documentElement; el = el.parentElement) if (canScroll(el)) return el; };
  const scroller = () =>
    scrollableUp(lastEl?.isConnected ? lastEl : null) ||               // 1) где кликнули
    scrollableUp(document.elementFromPoint(innerWidth / 2, innerHeight / 2)) || // 2) под центром экрана
    rootEl();                                                          // 3) страница целиком
  const by = (el, x, y) => (el === rootEl() ? window : el).scrollBy(x, y);
  const pos = el => (el === rootEl() ? scrollY : el.scrollTop);
  const viewH = el => (el === rootEl() ? innerHeight : el.clientHeight);

  // ---------- плавный скролл hjkl: одна скорость, без пауз ----------
  const DIR = { h: [-1, 0], l: [1, 0], j: [0, 1], k: [0, -1] };
  const held = new Set(), since = {}, rel = {};
  let tv = [0, 0], cv = [0, 0], acc = [0, 0], raf = 0, t0 = 0, target = null;

  function loop(t) {
    const dt = Math.max(0, Math.min(50, t - t0)); t0 = t;
    const a = 1 - Math.exp(-dt / TAU);
    for (let i = 0; i < 2; i++) { cv[i] += (tv[i] - cv[i]) * a; acc[i] += cv[i] * dt; }
    const mx = Math.trunc(acc[0]), my = Math.trunc(acc[1]);
    acc[0] -= mx; acc[1] -= my;
    if (mx || my) by(target, mx, my);
    raf = tv[0] || tv[1] || Math.abs(cv[0]) > 0.02 || Math.abs(cv[1]) > 0.02
      ? requestAnimationFrame(loop) : 0;
  }
  function update() {
    tv = [0, 0];
    held.forEach(k => { tv[0] += DIR[k][0] * SPEED; tv[1] += DIR[k][1] * SPEED; });
    if (!raf) { target = scroller(); t0 = performance.now(); raf = requestAnimationFrame(loop); }
  }
  function press(k) {
    clearTimeout(rel[k]);
    held.add(k); since[k] = performance.now(); update();
  }
  addEventListener('keyup', e => {
    const k = e.code.slice(3).toLowerCase();
    if (!held.has(k)) return;
    clearTimeout(rel[k]);
    rel[k] = setTimeout(() => { held.delete(k); update(); }, Math.max(0, MIN - (performance.now() - since[k])));
  }, true);
  addEventListener('blur', () => { held.clear(); update(); gSequence.reset(); });

  // ---------- одиночные прыжки (d, u, G, gg) ----------
  let pend = [0, 0], jr = 0, jt = null, lastFrameTime = null;
  const sc = (x, y, el = scroller()) => {
    if (jt !== el) pend = [0, 0];
    jt = el; pend[0] += x; pend[1] += y;
    jr ||= requestAnimationFrame(function f(timestamp) {
      const dt = lastFrameTime === null ? 1000 / 60 : timestamp - lastFrameTime;
      lastFrameTime = timestamp;
      const factor = VimfoxScrollEasing.frameFactor(dt);
      const [dx, dy] = pend.map(v => Math.abs(v) < 1 ? v : v * factor);
      by(jt, dx, dy);
      pend = [pend[0] - dx, pend[1] - dy];
      if (pend.some(v => Math.abs(v) >= 1)) {
        jr = requestAnimationFrame(f);
      } else {
        jr = 0;
        lastFrameTime = null;
      }
    });
  };
  const to = (y, el = scroller()) => { pend = [0, 0]; sc(0, y - pos(el), el); };

  // ---------- hints ----------
  function clearHints() {
    if (hintPositionFrame) cancelAnimationFrame(hintPositionFrame);
    hintPositionFrame = 0;
    for (const root of hintScrollRoots) root.removeEventListener('scroll', scheduleHintPositions, true);
    hintScrollRoots.clear();
    hints.forEach(hint => hint.div.remove());
    hints = [];
    buf = '';
  }

  // ---------- обнаружение кликабельных элементов ----------
  const ROLES = new Set([
    'button', 'link', 'tab', 'checkbox', 'radio', 'textbox',
    'menuitem', 'menuitemcheckbox', 'menuitemradio', 'option', 'switch'
  ]);

  function isCandidate(el) {
    const tag = el.localName;
    if (!tag || el.getAttribute('aria-disabled') === 'true') return false;

    // Нативные интерактивные элементы.
    if (tag === 'a' && el.hasAttribute('href')) return true;
    if (tag === 'area' && el.hasAttribute('href')) return true;
    if (tag === 'button' || tag === 'select' || tag === 'textarea')
      return !el.disabled;
    if (tag === 'input')
      return el.type !== 'hidden' && !el.disabled;
    if (tag === 'summary' || tag === 'object' || tag === 'embed')
      return true;
    if (tag === 'label')
      return !!el.control && !el.control.disabled;

    // ARIA и явно заданное поведение.
    const role = (el.getAttribute('role') || '').toLowerCase().trim();
    if (ROLES.has(role) || el.hasAttribute('onclick') || el.hasAttribute('jsaction'))
      return true;
    if (VimfoxDomUtils.isEditableRoot(el)) return true;
    if (el.hasAttribute('tabindex') && el.tabIndex >= 0) return true;

    // AngularJS: ng-click, data-ng-click, x-ng-click и варианты разделителей.
    for (const attr of el.attributes) {
      if (/^(?:data-|x-)?ng[-:_]click$/i.test(attr.name)) return true;
    }
    return false;
  }

  function collectElements(root, out) {
    for (const el of root.querySelectorAll('*')) {
      if (isCandidate(el)) out.push(el);
      // querySelectorAll не входит в открытые Shadow DOM — обходим их отдельно.
      if (el.shadowRoot) collectElements(el.shadowRoot, out);
    }
  }

  function visibleRect(el) {
    const style = getComputedStyle(el);
    if (style.visibility === 'hidden' || style.visibility === 'collapse' ||
        style.display === 'none' ||
        (Number(style.opacity) === 0 && el.localName !== 'input')) return null;

    const rects = [...el.getClientRects()];
    // Берём первый реально видимый прямоугольник, а не пустой bounding box.
    for (const r of rects) {
      const left = Math.max(0, r.left);
      const top = Math.max(0, r.top);
      const right = Math.min(innerWidth, r.right);
      const bottom = Math.min(innerHeight, r.bottom);
      if (right > left && bottom > top) {
        return { left, top, right, bottom, width: right - left, height: bottom - top };
      }
    }
    return null;
  }

  // Position: fixed badges follow their targets when a scroll container moves.
  function scheduleHintPositions() {
    if (!hints.length || hintPositionFrame) return;
    hintPositionFrame = requestAnimationFrame(() => {
      hintPositionFrame = 0;
      const active = [];
      for (const hint of hints) {
        if (!hint.el.isConnected) {
          hint.div.remove();
          continue;
        }
        const rect = visibleRect(hint.el);
        if (!rect) {
          hint.div.style.display = 'none';
        } else {
          hint.div.style.display = '';
          hint.div.style.left = rect.left + 'px';
          hint.div.style.top = rect.top + 'px';
        }
        active.push(hint);
      }
      hints = active;
      if (!hints.length) buf = '';
    });
  }

  addEventListener('scroll', scheduleHintPositions, true);
  addEventListener('resize', scheduleHintPositions, true);

  function makeLabel(index, length) {
    let label = '';
    for (let i = 0; i < length; i++) {
      label = CH[index % CH.length] + label;
      index = Math.floor(index / CH.length);
    }
    return label;
  }

  function showHints(nt) {
    newTab = nt;
    const found = [];
    collectElements(document, found);

    // Убираем повторяющиеся ссылки на один и тот же DOM-элемент.
    const items = [...new Set(found)]
      .map(el => ({ el, rect: visibleRect(el) }))
      .filter(item => item.rect);

    // label и его input — одна цель, оставляем одну подсказку:
    // на input, а если он крошечный (visually-hidden) — на label.
    const byEl = new Map(items.map(i => [i.el, i]));
    const small = r => r.width < 8 || r.height < 8;
    const els = items.filter(({ el, rect }) => {
      if (el.localName === 'label' && byEl.has(el.control)) return small(byEl.get(el.control).rect);
      if (el.localName === 'input' && small(rect)) return !el.labels?.length;
      return true;
    });

    // Все подсказки имеют одинаковую длину: префиксы не конфликтуют.
    const length = Math.max(1, Math.ceil(Math.log(Math.max(1, els.length)) / Math.log(CH.length)));
    els.forEach(({ el, rect }, i) => {
      const label = makeLabel(i, length);
      const div = document.createElement('div');
      div.textContent = label;
      div.style.cssText = `position:fixed;z-index:2147483647;left:${rect.left}px;top:${rect.top}px;` +
        'background:#ffd54f;color:#000;font:bold 12px monospace;padding:1px 3px;border:1px solid #000;border-radius:3px;text-transform:uppercase;pointer-events:none';
      const hintRoot = el.getRootNode();
      (hintRoot instanceof ShadowRoot ? hintRoot : document.documentElement).append(div);
      if (hintRoot instanceof ShadowRoot && !hintScrollRoots.has(hintRoot)) {
        hintRoot.addEventListener('scroll', scheduleHintPositions, true);
        hintScrollRoots.add(hintRoot);
      }
      hints.push({ el, label, div });
    });
  }

  function hintKey(k) {
    if (!CH.includes(k)) return clearHints();
    buf += k;
    hints.forEach(h => { if (!h.label.startsWith(buf)) h.div.style.display = 'none'; });
    const hit = hints.find(h => h.label === buf);
    if (hit) { clearHints(); go(hit.el); }
    else if (!hints.some(h => h.label.startsWith(buf))) clearHints();
  }

  // ---------- активация элементов ----------
  // Сайты часто слушают не только click, но и pointer/mouse down/up.
  // События синтетические (isTrusted=false), как и в оригинальном Vimium.
  function clickTarget(el) {
    // Некоторые интерфейсы слушают события на дочернем элементе,
    // находящемся под центром клика, а не на контейнере-предке.
    const r = el.getBoundingClientRect();
    const x = r.left + r.width / 2;
    const y = r.top + r.height / 2;
    const under = el.ownerDocument.elementFromPoint(x, y);
    return under && under !== el && el.contains(under) ? under : el;
  }

  function dispatchMouse(el, type, detail = 1) {
    const r = el.getBoundingClientRect();
    const x = r.left + r.width / 2;
    const y = r.top + r.height / 2;
    const common = {
      bubbles: true,
      cancelable: true,
      composed: true,
      view: el.ownerDocument.defaultView,
      detail,
      clientX: x,
      clientY: y,
      button: 0,
      buttons: type.endsWith('down') ? 1 : 0
    };

    let event;
    if (type.startsWith('pointer') && typeof PointerEvent === 'function') {
      event = new PointerEvent(type, {
        ...common,
        pointerId: 1,
        pointerType: 'mouse',
        isPrimary: true,
        width: 1,
        height: 1
      });
    } else {
      event = new MouseEvent(type, common);
    }
    return el.dispatchEvent(event);
  }

  function simulateClick(el) {
    const target = clickTarget(el);
    const sequence = [
      'pointerover', 'mouseover',
      'pointerdown', 'mousedown',
      'pointerup', 'mouseup',
      'click'
    ];
    for (const type of sequence) dispatchMouse(target, type);
  }

  function simulateDoubleClick(el) {
    const target = clickTarget(el);
    dispatchMouse(target, 'pointerover');
    dispatchMouse(target, 'mouseover');
    for (const count of [1, 2]) {
      for (const type of [
        'pointerdown', 'mousedown', 'pointerup', 'mouseup', 'click'
      ]) dispatchMouse(target, type, count);
    }
    dispatchMouse(target, 'dblclick', 2);
  }

  const CLICK_INPUT = /^(checkbox|radio|button|submit|reset|image|file|color)$/;
  function go(el) {
    const clickInput = el.localName === 'input' && CLICK_INPUT.test(el.type);
    if (!clickInput && (isField(el) || ['object', 'embed', 'select'].includes(el.localName))) {
      el.focus();
      return;
    }
    const href = VimfoxDomUtils.resolveLinkUrl(el);
    if (newTab && href) {
      browser.runtime.sendMessage({ type: 'open-tab', url: href }).catch(() => {});
      return;
    }

    // Google Drive открывает строки и плитки только двойным кликом.
    if (location.hostname === 'drive.google.com' &&
        el.matches('[role="row"][jsaction*="dblclick:"], [role="gridcell"][jsaction*="dblclick:"]')) {
      simulateDoubleClick(el);
    } else {
      simulateClick(el);
    }
  }

  // ---------- search: как в Vim (/ ? n N, incsearch, hlsearch, smartcase) ----------
  let bar = null, cnt = null, matches = [], mi = -1, sq = '', sdir = 1, startX = 0, startY = 0, startT = null, startTop = 0;

  function findAll(q) {
    if (!q) return [];
    const out = [], cs = /[A-Z]/.test(q), needle = cs ? q : q.toLowerCase(); // smartcase

    function walkRoot(root) {
      const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT, {
        acceptNode: n => (bar && bar.contains(n)) ||
          /^(SCRIPT|STYLE|NOSCRIPT|TEXTAREA)$/.test(n.parentElement?.tagName)
          ? NodeFilter.FILTER_REJECT : NodeFilter.FILTER_ACCEPT
      });

      for (let n; (n = walker.nextNode()) && out.length < 3000;) {
        const text = cs ? n.data : n.data.toLowerCase();
        for (let p = text.indexOf(needle); p >= 0 && out.length < 3000;
             p = text.indexOf(needle, p + needle.length)) {
          const range = document.createRange();
          range.setStart(n, p);
          range.setEnd(n, p + needle.length);
          if (range.getClientRects().length) out.push(range);
        }
      }

      // TreeWalker не пересекает границы Shadow DOM: явно обходим каждый открытый root.
      for (const el of root.querySelectorAll?.('*') || []) {
        if (el.shadowRoot) walkRoot(el.shadowRoot);
      }
    }

    walkRoot(document);
    return out;
  }

  // с какого совпадения начинать: от позиции страницы в момент открытия поиска
  function pick() {
    if (!matches.length) return -1;
    const ys = matches.map(r => r.getBoundingClientRect().top + scrollY);
    if (sdir > 0) { const i = ys.findIndex(y => y >= startY); return i < 0 ? 0 : i; }
    for (let i = ys.length - 1; i >= 0; i--) if (ys[i] < startY) return i;
    return ys.length - 1;
  }

  let fallbackMarks = [], fallbackFrame = 0;

  function clearFallbackMarks() {
    if (fallbackFrame) cancelAnimationFrame(fallbackFrame);
    fallbackFrame = 0;
    fallbackMarks.forEach(item => item.element.remove());
    fallbackMarks = [];
  }

  function paintFallback() {
    clearFallbackMarks();
    const layer = document.documentElement;
    matches.forEach((range, matchIndex) => {
      const current = matchIndex === mi;
      [...range.getClientRects()].forEach((rect, rectIndex) => {
        if (!rect.width || !rect.height) return;
        const element = document.createElement('div');
        element.setAttribute('aria-hidden', 'true');
        element.style.cssText = 'position:fixed;z-index:2147483646;pointer-events:none;' +
          'box-sizing:border-box;border-radius:2px;' +
          (current
            ? 'background:rgba(255,143,0,.32);outline:2px solid rgba(255,143,0,.9);'
            : 'background:rgba(255,213,79,.22);outline:1px solid rgba(255,213,79,.55);');
        element.style.left = rect.left + 'px';
        element.style.top = rect.top + 'px';
        element.style.width = rect.width + 'px';
        element.style.height = rect.height + 'px';
        layer.append(element);
        fallbackMarks.push({ element, range, rectIndex });
      });
    });
  }

  function refreshFallbackMarks() {
    if (!fallbackMarks.length || fallbackFrame) return;
    fallbackFrame = requestAnimationFrame(() => {
      fallbackFrame = 0;
      paintFallback();
    });
  }

  addEventListener('scroll', refreshFallbackMarks, true);
  addEventListener('resize', refreshFallbackMarks, true);

  function installHighlightStyles(root) {
    const styleRoot = root.nodeType === Node.DOCUMENT_NODE ? root.documentElement : root;
    if (styleRoot && !styleRoot.querySelector('#mv-style')) {
      const style = document.createElement('style');
      style.id = 'mv-style';
      style.textContent =
        '::highlight(mv-all){background:#ffd54f;color:#000}' +
        '::highlight(mv-cur){background:#ff8f00;color:#000}';
      styleRoot.append(style);
    }
    for (const el of root.querySelectorAll?.('*') || []) {
      if (el.shadowRoot) installHighlightStyles(el.shadowRoot);
    }
  }

  function clearHL() {
    try {
      if (typeof CSS !== 'undefined' && CSS.highlights) {
        CSS.highlights.delete('mv-all');
        CSS.highlights.delete('mv-cur');
      }
    } catch {}
    clearFallbackMarks();
    matches = [];
    mi = -1;
  }

  function paint() {
    const cur = matches[mi];
    clearFallbackMarks();
    try {
      if (typeof CSS === 'undefined' || !CSS.highlights || typeof Highlight === 'undefined') {
        paintFallback();
        return;
      }
      installHighlightStyles(document);
      CSS.highlights.set('mv-all', new Highlight(...matches));
      CSS.highlights.set('mv-cur', new Highlight(...(cur ? [cur] : [])));
    } catch {
      // Не используем Selection API: fallback не должен стирать выделение пользователя.
      paintFallback();
    }
  }

  function show() {
    paint();
    const r = matches[mi];
    if (r) {
      const b = r.getBoundingClientRect();
      if (b.top < 0 || b.bottom > innerHeight) r.startContainer.parentElement?.scrollIntoView({ block: 'center', inline: 'nearest' });
    }
    if (cnt) cnt.textContent = matches.length ? `${mi + 1}/${matches.length}` : bar?.querySelector('input').value ? 'не найдено' : '';
  }

  let searchNotice = null, searchNoticeTimer = 0;

  function clearSearchNotice() {
    if (searchNoticeTimer) clearTimeout(searchNoticeTimer);
    searchNoticeTimer = 0;
    searchNotice?.remove();
    searchNotice = null;
  }

  function showSearchNotice(message) {
    clearSearchNotice();
    searchNotice = document.createElement('div');
    searchNotice.setAttribute('role', 'status');
    searchNotice.setAttribute('aria-live', 'polite');
    searchNotice.textContent = message;
    searchNotice.style.cssText = 'position:fixed;left:8px;bottom:8px;z-index:2147483647;' +
      'background:#222;color:#eee;font:14px monospace;padding:6px 10px;border-radius:4px;' +
      'pointer-events:none;box-shadow:0 2px 8px #0006';
    document.documentElement.append(searchNotice);
    searchNoticeTimer = setTimeout(clearSearchNotice, 1800);
  }

  function run(q) {
    clearSearchNotice();
    matches = findAll(q);
    mi = pick();
    show();
  }

  function step(d) { // n: d = 1, N: d = -1
    if (!sq) return;
    if (!matches.length || !matches[0].startContainer.isConnected) {
      const keep = sdir; startY = scrollY; sdir *= d;
      matches = findAll(sq); mi = pick(); sdir = keep;
    } else mi = (mi + d * sdir + matches.length) % matches.length;

    show();
    if (!matches.length) showSearchNotice('Совпадений не найдено');
    else clearSearchNotice();
  }

  const closeBar = () => { bar && bar.remove(); bar = cnt = null; };
  const cancelSearch = () => {
    clearSearchNotice();
    closeBar(); clearHL();
    startT === rootEl() ? scrollTo(startX, startY) : startT && (startT.scrollTop = startTop);
  }; // Esc: вернуть позицию, как в Vim

  function openBar(dir) {
    sdir = dir; startX = scrollX; startY = scrollY; startT = scroller(); startTop = pos(startT);
    bar = document.createElement('div');
    bar.style.cssText = 'position:fixed;bottom:0;left:0;width:100%;z-index:2147483647;display:flex;gap:8px;align-items:center;' +
      'background:#222;color:#eee;font:15px monospace;padding:4px 8px;box-sizing:border-box';
    const pre = document.createElement('span'), inp = document.createElement('input');
    pre.textContent = dir > 0 ? '/' : '?';
    inp.style.cssText = 'flex:1;background:transparent;color:inherit;border:0;outline:0;font:inherit;padding:0';
    cnt = document.createElement('span');
    inp.oninput = () => run(inp.value);
    inp.onkeydown = e => {
      if (e.key !== 'Enter') return;
      e.preventDefault();
      if (inp.value) sq = inp.value;       // пустой Enter повторяет прошлый поиск
      else if (sq) run(sq);
      closeBar();                          // подсветка остаётся, n / N листают
      if (sq && !matches.length) showSearchNotice('Совпадений не найдено');
      else clearSearchNotice();
    };
    bar.append(pre, inp, cnt);
    document.documentElement.append(bar);
    inp.focus();
  }

  // ---------- gi: фокус на поле ввода (Tab / Shift+Tab листают поля) ----------
  const TEXT_TYPE = /^(text|search|email|url|password|number|tel)$/;
  let giList = null;

  function textInputs() {
    const found = [];
    collectElements(document, found);
    return [...new Set(found)].filter(el => {
      const tag = el.localName;
      const ok = tag === 'textarea' ||
                 (tag === 'input' && TEXT_TYPE.test(el.type)) ||
                 (el.isContentEditable && !el.parentElement?.isContentEditable);
      return ok && !el.disabled && !el.readOnly && visibleRect(el);
    });
  }

  function focusInput() {
    const list = textInputs();
    if (!list.length) return;
    giList = list;
    list[0].focus();
  }

  addEventListener('focusin', e => {
    gSequence.reset();
    if (giList && !giList.includes(e.composedPath()[0])) giList = null;
  }, true);

  // ---------- insert mode (i): все клавиши уходят странице, выход — Esc ----------
  let insert = false, hud = null;
  function setInsert(on) {
    insert = on;
    hud?.remove(); hud = null;
    if (!on) return;
    hud = document.createElement('div');
    hud.textContent = '-- INSERT --';
    hud.style.cssText = 'position:fixed;left:8px;bottom:8px;z-index:2147483647;pointer-events:none;' +
      'background:#222;color:#ffd54f;font:bold 13px monospace;padding:3px 8px;border-radius:4px;opacity:.9';
    document.documentElement.append(hud);
  }

  // ---------- keys ----------
  addEventListener('keydown', e => {
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    if (e.key === 'Escape' && insert) { gSequence.reset(); setInsert(false); e.preventDefault(); e.stopImmediatePropagation(); return; }
    if (insert) return;
    if (e.key === 'Escape') { gSequence.reset(); clearHints(); bar ? cancelSearch() : clearHL(); giList = null; document.activeElement?.blur(); return; }
    if (e.key === 'Tab' && giList?.includes(e.composedPath()[0])) {
      e.preventDefault(); e.stopImmediatePropagation();
      const i = giList.indexOf(e.composedPath()[0]);
      giList[(i + (e.shiftKey ? -1 : 1) + giList.length) % giList.length].focus();
      return;
    }
    const eventTarget = e.composedPath()[0] || e.target;
    if (isField(eventTarget)) return;

    // e.code => работает и в русской раскладке
    const m = /^Key([A-Z])$/.exec(e.code);
    const sl = e.key === '/' || e.key === '?' ? e.key : e.code === 'Slash' ? (e.shiftKey ? '?' : '/') : null;
    const k = m ? (e.shiftKey ? m[1] : m[1].toLowerCase()) : sl;
    if (!k) return;

    if (hints.length) { e.preventDefault(); e.stopImmediatePropagation(); return hintKey(k.toLowerCase()); }

    const sequenceAction = gSequence.consume(k);
    if (sequenceAction !== null) {
      e.preventDefault();
      e.stopImmediatePropagation();
      if (sequenceAction === 'focus-input') focusInput();
      else if (sequenceAction === 'top') to(0);
      return;
    }

    if (DIR[k]) {
      e.preventDefault(); e.stopImmediatePropagation();
      if (!e.repeat) press(k); // автоповтор ОС игнорируем
      return;
    }

    const tab = d => browser.runtime.sendMessage({ tab: d }).catch(() => {});
    const acts = {
      d: () => { const el = scroller(); sc(0, viewH(el) / 2, el); },
      u: () => { const el = scroller(); sc(0, -viewH(el) / 2, el); },
      G: () => { const el = scroller(); to(el.scrollHeight, el); },
      f: () => showHints(false), F: () => showHints(true),
      '/': () => openBar(1), '?': () => openBar(-1), n: () => step(1), N: () => step(-1),
      i: () => setInsert(true),
      J: () => tab(-1), K: () => tab(1),
      H: () => history.back(), L: () => history.forward(),
    };
    if (acts[k]) { e.preventDefault(); e.stopImmediatePropagation(); acts[k](); }
  }, true);
})();
