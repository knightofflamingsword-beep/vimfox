browser.runtime.onMessage.addListener(async (msg, sender) => {
  if (!msg.tab || !sender.tab) return;
  // вкладки именно того окна, где нажали клавишу; скрытые вкладки пропускаем
  const tabs = await browser.tabs.query({ windowId: sender.tab.windowId, hidden: false });
  const i = tabs.findIndex(t => t.id === sender.tab.id);
  const next = tabs[(i + msg.tab + tabs.length) % tabs.length];
  if (next) await browser.tabs.update(next.id, { active: true });
});
