// Popup script

document.addEventListener('DOMContentLoaded', () => {
  // Firefox exposes Promise-based APIs on `browser`; Chrome exposes them on `chrome`.
  const ext = globalThis.browser || globalThis.chrome;
  const translatorStatus = document.getElementById('translatorStatus');
  const apiStatus = document.getElementById('apiStatus');
  const targetLangStatus = document.getElementById('targetLangStatus');
  const settingsBtn = document.getElementById('settingsBtn');
  const helpBtn = document.getElementById('helpBtn');

  const langNames = {
    'zh-Hans': '简体中文',
    'zh-Hant': '繁体中文',
    'en': 'English',
    'ja': '日本語',
    'ko': '한국어'
  };

  const translatorNames = {
    'microsoft': '微软翻译',
    'deepseek': 'DeepSeek'
  };

  // Load and display status
  ext.storage.sync.get({
    translatorType: 'microsoft',
    microsoftKey: '',
    deepseekKey: '',
    targetLang: 'zh-Hans'
  }).then((config) => {
    translatorStatus.textContent = translatorNames[config.translatorType] || config.translatorType;
    targetLangStatus.textContent = langNames[config.targetLang] || config.targetLang;

    const hasKey = config.translatorType === 'microsoft'
      ? !!config.microsoftKey
      : !!config.deepseekKey;

    apiStatus.textContent = hasKey ? '已配置' : '未配置';
    apiStatus.classList.add(hasKey ? 'active' : 'inactive');
  }).catch((error) => {
    console.error('Failed to load status:', error);
  });

  // Open settings page
  settingsBtn.addEventListener('click', () => {
    ext.runtime.openOptionsPage().catch((error) => {
      console.error('Failed to open settings:', error);
    });
  });

  // Open help (GitHub issues or similar)
  helpBtn.addEventListener('click', () => {
    // For now, just open the settings page as it contains help info
    ext.runtime.openOptionsPage().catch((error) => {
      console.error('Failed to open settings:', error);
    });
  });
});
