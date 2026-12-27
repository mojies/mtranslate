// Options page script

document.addEventListener('DOMContentLoaded', () => {
  // Firefox exposes Promise-based APIs on `browser`; Chrome exposes them on `chrome`.
  const ext = globalThis.browser || globalThis.chrome;
  const translatorType = document.getElementById('translatorType');
  const microsoftSettings = document.getElementById('microsoftSettings');
  const deepseekSettings = document.getElementById('deepseekSettings');
  const microsoftKey = document.getElementById('microsoftKey');
  const microsoftRegion = document.getElementById('microsoftRegion');
  const deepseekKey = document.getElementById('deepseekKey');
  const targetLang = document.getElementById('targetLang');
  const triggerMode = document.getElementById('triggerMode');
  const maxConcurrent = document.getElementById('maxConcurrent');
  const wordCountThreshold = document.getElementById('wordCountThreshold');
  const usageModeRadios = document.querySelectorAll('input[name="usageMode"]');
  const saveBtn = document.getElementById('saveBtn');
  const status = document.getElementById('status');

  // Toggle settings sections based on translator type
  function updateSettingsVisibility() {
    if (translatorType.value === 'microsoft') {
      microsoftSettings.style.display = 'block';
      deepseekSettings.style.display = 'none';
    } else {
      microsoftSettings.style.display = 'none';
      deepseekSettings.style.display = 'block';
    }
  }

  translatorType.addEventListener('change', updateSettingsVisibility);

  // Load saved settings
  ext.storage.sync.get({
    translatorType: 'microsoft',
    microsoftKey: '',
    microsoftRegion: 'global',
    deepseekKey: '',
    targetLang: 'zh-Hans',
    triggerMode: 'hold',
    usageMode: 'light',
    maxConcurrent: 3,
    wordCountThreshold: 300
  }).then((config) => {
    translatorType.value = config.translatorType;
    microsoftKey.value = config.microsoftKey;
    microsoftRegion.value = config.microsoftRegion;
    deepseekKey.value = config.deepseekKey;
    targetLang.value = config.targetLang;
    triggerMode.value = config.triggerMode;
    maxConcurrent.value = config.maxConcurrent || 3;
    wordCountThreshold.value = config.wordCountThreshold || 300;
    // Set usage mode radio
    const usageRadio = document.querySelector(`input[name="usageMode"][value="${config.usageMode || 'light'}"]`);
    if (usageRadio) usageRadio.checked = true;
    updateSettingsVisibility();
  }).catch((error) => {
    showStatus('读取设置失败: ' + error.message, true);
  });

  // Save settings
  saveBtn.addEventListener('click', async () => {
    const usageMode = document.querySelector('input[name="usageMode"]:checked')?.value || 'light';
    const config = {
      translatorType: translatorType.value,
      microsoftKey: microsoftKey.value.trim(),
      microsoftRegion: microsoftRegion.value.trim() || 'global',
      deepseekKey: deepseekKey.value.trim(),
      targetLang: targetLang.value,
      triggerMode: triggerMode.value,
      usageMode: usageMode,
      maxConcurrent: parseInt(maxConcurrent.value) || 3,
      wordCountThreshold: parseInt(wordCountThreshold.value) || 300
    };

    // Validate
    if (config.translatorType === 'microsoft' && !config.microsoftKey) {
      showStatus('请输入微软翻译 API Key', true);
      return;
    }

    if (config.translatorType === 'deepseek' && !config.deepseekKey) {
      showStatus('请输入 DeepSeek API Key', true);
      return;
    }

    try {
      await ext.storage.sync.set(config);
      showStatus('设置已保存', false);

      // Notify content scripts
      const tabs = await ext.tabs.query({});
      await Promise.all(tabs.map(tab =>
        ext.tabs.sendMessage(tab.id, { action: 'configUpdated' }).catch(() => {
          // Ignore errors for tabs that don't have content scripts
        })
      ));
    } catch (error) {
      showStatus('保存设置失败: ' + error.message, true);
    }
  });

  function showStatus(message, isError) {
    status.textContent = message;
    status.classList.add('show');
    status.classList.toggle('error', isError);

    setTimeout(() => {
      status.classList.remove('show');
    }, 3000);
  }
});
