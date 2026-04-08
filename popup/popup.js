// Popup script

document.addEventListener('DOMContentLoaded', () => {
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
  chrome.storage.sync.get({
    translatorType: 'microsoft',
    microsoftKey: '',
    deepseekKey: '',
    targetLang: 'zh-Hans'
  }, (config) => {
    translatorStatus.textContent = translatorNames[config.translatorType] || config.translatorType;
    targetLangStatus.textContent = langNames[config.targetLang] || config.targetLang;

    const hasKey = config.translatorType === 'microsoft'
      ? !!config.microsoftKey
      : !!config.deepseekKey;

    apiStatus.textContent = hasKey ? '已配置' : '未配置';
    apiStatus.classList.add(hasKey ? 'active' : 'inactive');
  });

  // Open settings page
  settingsBtn.addEventListener('click', () => {
    chrome.runtime.openOptionsPage();
  });

  // Open help (GitHub issues or similar)
  helpBtn.addEventListener('click', () => {
    // For now, just open the settings page as it contains help info
    chrome.runtime.openOptionsPage();
  });
});