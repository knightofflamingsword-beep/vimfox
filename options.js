(() => {
  'use strict';

  const defaults = {
    hintCharacters: 'asdfghjkl',
    scrollSpeed: 0.9,
    scrollSmoothing: 30,
    minimumKeyPress: 85
  };
  const form = document.getElementById('settings');
  const status = document.getElementById('status');
  const fields = {
    hintCharacters: document.getElementById('hintCharacters'),
    scrollSpeed: document.getElementById('scrollSpeed'),
    scrollSmoothing: document.getElementById('scrollSmoothing'),
    minimumKeyPress: document.getElementById('minimumKeyPress')
  };

  function showValues() {
    document.getElementById('speedValue').value = Number(fields.scrollSpeed.value).toFixed(1);
    document.getElementById('smoothingValue').value = fields.scrollSmoothing.value + ' мс';
    document.getElementById('pressValue').value = fields.minimumKeyPress.value + ' мс';
  }

  async function restore() {
    try {
      const settings = await browser.storage.local.get(defaults);
      Object.entries(fields).forEach(([key, field]) => { field.value = settings[key]; });
      showValues();
    } catch (error) {
      status.textContent = 'Не удалось прочитать настройки: ' + error.message;
    }
  }

  Object.values(fields).forEach(field => field.addEventListener('input', showValues));

  form.addEventListener('submit', async event => {
    event.preventDefault();
    const hintCharacters = fields.hintCharacters.value.trim().toLowerCase();
    if (!/^[a-z]{2,26}$/.test(hintCharacters) || new Set(hintCharacters).size !== hintCharacters.length) {
      status.textContent = 'Используйте 2–26 уникальных латинских букв.';
      fields.hintCharacters.focus();
      return;
    }

    const settings = {
      hintCharacters,
      scrollSpeed: Number(fields.scrollSpeed.value),
      scrollSmoothing: Number(fields.scrollSmoothing.value),
      minimumKeyPress: Number(fields.minimumKeyPress.value)
    };
    try {
      await browser.storage.local.set(settings);
      status.textContent = 'Настройки сохранены.';
    } catch (error) {
      status.textContent = 'Не удалось сохранить настройки: ' + error.message;
    }
  });

  document.getElementById('reset').addEventListener('click', async () => {
    try {
      await browser.storage.local.set(defaults);
      Object.entries(fields).forEach(([key, field]) => { field.value = defaults[key]; });
      showValues();
      status.textContent = 'Настройки сброшены.';
    } catch (error) {
      status.textContent = 'Не удалось сбросить настройки: ' + error.message;
    }
  });

  restore();
})();
