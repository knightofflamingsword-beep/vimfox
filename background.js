browser.runtime.onMessage.addListener(async (msg, sender) => {
  if (!sender.tab) return;

  if (msg?.type === 'open-tab') {
    let target;
    try {
      target = new URL(msg.url);
    } catch {
      return;
    }

    // Не передаём javascript: и другие исполняемые/неподдерживаемые схемы в tabs.create.
    if (!['http:', 'https:', 'ftp:'].includes(target.protocol)) return;
    await browser.tabs.create({ url: target.href, active: true });
    return;
  }

  if (!Number.isInteger(msg?.tab) || msg.tab === 0) return;

  // Переключаем вкладки только в том окне, где нажали клавишу.
  const tabs = await browser.tabs.query({ windowId: sender.tab.windowId, hidden: false });
  if (!tabs.length) return;
  const index = tabs.findIndex(tab => tab.id === sender.tab.id);
  if (index < 0) return;
  const offset = ((msg.tab % tabs.length) + tabs.length) % tabs.length;
  const next = tabs[(index + offset) % tabs.length];
  if (next) await browser.tabs.update(next.id, { active: true });
});
