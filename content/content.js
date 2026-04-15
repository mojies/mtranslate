// Content script - handles paragraph detection and translation display

(function() {
  'use strict';

  let currentParagraph = null;
  let hoveredParagraph = null;
  let isCtrlPressed = false;
  let ctrlHoldTimer = null;
  let isCtrlHoldReady = false;
  let activeTranslations = 0;  // Track active translation count
  let config = {
    translatorType: 'microsoft',
    targetLang: 'zh-Hans',
    triggerMode: 'hold',
    maxConcurrent: 3,
    wordCountThreshold: 300
  };

  // Load configuration
  function loadConfig() {
    chrome.runtime.sendMessage({ action: 'getConfig' }, (response) => {
      if (response) {
        config = response;
      }
    });
  }

  loadConfig();

  // Check if text is a single English word
  function isEnglishWord(text) {
    const trimmed = text.trim();
    return /^[a-zA-Z]+$/.test(trimmed) && trimmed.length >= 2 && trimmed.length <= 30;
  }

  // Count words in text (English words + CJK characters)
  // English: sequences of letters (min 2 chars)
  // CJK: each character counts as one word unit
  function countWords(text) {
    const trimmed = text.trim();
    if (!trimmed) return 0;

    // Count English words (sequences of 2+ letters)
    const englishWords = trimmed.match(/[a-zA-Z]{2,}/g) || [];
    const englishCount = englishWords.length;

    // Count CJK characters (Chinese, Japanese, Korean)
    // Unicode ranges: CJK Unified Ideographs, Hiragana, Katakana, Hangul
    const cjkPattern = /[\u4e00-\u9fff\u3040-\u309f\u30a0-\u30ff\uac00-\ud7af]/g;
    const cjkChars = trimmed.match(cjkPattern) || [];
    const cjkCount = cjkChars.length;

    return englishCount + cjkCount;
  }

  // Create and show confirmation dialog for large text
  // Returns a Promise that resolves to true (confirm) or false (cancel)
  function showConfirmDialog(wordCount) {
    return new Promise((resolve) => {
      // Remove existing dialog if any
      const existingDialog = document.querySelector('.pt-confirm-dialog');
      if (existingDialog) {
        existingDialog.remove();
      }

      const dialog = document.createElement('div');
      dialog.className = 'pt-confirm-dialog';
      dialog.innerHTML = `
        <div class="pt-confirm-overlay"></div>
        <div class="pt-confirm-box">
          <div class="pt-confirm-header">
            <span class="pt-confirm-icon">⚠️</span>
            <span class="pt-confirm-title">文本过长确认</span>
          </div>
          <div class="pt-confirm-body">
            <p>您选择的文本包含 <strong>${wordCount}</strong> 个词，翻译可能需要较长时间并消耗较多资源。</p>
            <p>是否继续翻译？</p>
          </div>
          <div class="pt-confirm-footer">
            <button class="pt-confirm-btn pt-confirm-cancel">取消</button>
            <button class="pt-confirm-btn pt-confirm-ok">确认翻译</button>
          </div>
        </div>
      `;

      document.body.appendChild(dialog);

      // Handle button clicks
      const cancelBtn = dialog.querySelector('.pt-confirm-cancel');
      const okBtn = dialog.querySelector('.pt-confirm-ok');
      const overlay = dialog.querySelector('.pt-confirm-overlay');

      const closeAndResolve = (result) => {
        dialog.remove();
        resolve(result);
      };

      cancelBtn.addEventListener('click', () => closeAndResolve(false));
      okBtn.addEventListener('click', () => closeAndResolve(true));
      overlay.addEventListener('click', () => closeAndResolve(false));

      // Handle Escape key
      const handleEscape = (e) => {
        if (e.key === 'Escape') {
          document.removeEventListener('keydown', handleEscape);
          closeAndResolve(false);
        }
      };
      document.addEventListener('keydown', handleEscape);
    });
  }

  // Get selected text
  function getSelectedText() {
    const selection = window.getSelection();
    if (selection && selection.toString().trim()) {
      return selection.toString().trim();
    }
    return null;
  }

  // Generate unique ID
  function generateId() {
    return 'pt-' + Date.now() + '-' + Math.random().toString(36).substr(2, 9);
  }

  // Create container for selected text (dictionary or translation)
  // For dictionary: use floating popup
  // For translation: embed after selection end
  function createContainerForSelection(text, isDictionary = false) {
    // Remove existing selection container
    const existing = document.querySelector('.pt-selection-container');
    if (existing) {
      existing.remove();
    }
    const existingMarker = document.querySelector('.pt-selection-end');
    if (existingMarker) {
      existingMarker.remove();
    }

    const container = document.createElement('div');
    container.className = isDictionary ? 'pt-selection-container pt-dictionary' : 'pt-translation-container';
    container.innerHTML = `
      <div class="pt-translation-header ${isDictionary ? 'pt-draggable-header' : ''}">
        <span class="pt-translation-label">${isDictionary ? '📖 dictionary' : '翻译'}</span>
        <button class="pt-close-btn" title="关闭">×</button>
      </div>
      <div class="pt-translation-content">
        <div class="pt-translation-loading">
          <span class="pt-spinner"></span>
          <span>${isDictionary ? '查词典中...' : '翻译中...'}</span>
        </div>
      </div>
    `;

    container.querySelector('.pt-close-btn').addEventListener('click', () => {
      container.remove();
      const marker = document.querySelector('.pt-selection-end');
      if (marker) marker.remove();
    });

    const selection = window.getSelection();

    if (isDictionary) {
      // Dictionary: floating popup near selection
      if (selection && selection.rangeCount > 0) {
        const range = selection.getRangeAt(0);
        const rect = range.getBoundingClientRect();
        container.classList.add('pt-floating');
        container.style.position = 'fixed';
        container.style.left = rect.left + 'px';
        container.style.top = (rect.bottom + 10) + 'px';
        container.style.zIndex = '999999';
      }
      document.body.appendChild(container);

      // Make dictionary popup draggable
      makeDraggable(container);
    } else {
      // Translation: embed after selection end
      if (selection && selection.rangeCount > 0) {
        const range = selection.getRangeAt(0);

        // Create a marker span at the end of selection
        const marker = document.createElement('span');
        marker.className = 'pt-selection-end';
        marker.style.display = 'inline';

        // Insert marker at end of selection
        const endRange = range.cloneRange();
        endRange.collapse(false); // Collapse to end
        endRange.insertNode(marker);

        // Insert container after marker
        marker.parentNode.insertBefore(container, marker.nextSibling);
      } else {
        // Fallback: append to body
        document.body.appendChild(container);
      }
    }

    return container;
  }

  // Make element draggable by its header
  function makeDraggable(element) {
    const header = element.querySelector('.pt-draggable-header');
    if (!header) return;

    let isDragging = false;
    let startX, startY, startLeft, startTop;

    header.addEventListener('mousedown', (e) => {
      // Don't drag if clicking close button
      if (e.target.classList.contains('pt-close-btn')) return;

      isDragging = true;
      startX = e.clientX;
      startY = e.clientY;
      startLeft = parseInt(element.style.left) || 0;
      startTop = parseInt(element.style.top) || 0;

      header.style.cursor = 'grabbing';
      e.preventDefault(); // Prevent text selection
    });

    document.addEventListener('mousemove', (e) => {
      if (!isDragging) return;

      const deltaX = e.clientX - startX;
      const deltaY = e.clientY - startY;

      element.style.left = (startLeft + deltaX) + 'px';
      element.style.top = (startTop + deltaY) + 'px';
    });

    document.addEventListener('mouseup', () => {
      if (isDragging) {
        isDragging = false;
        header.style.cursor = 'grab';
      }
    });

    // Set initial cursor
    header.style.cursor = 'grab';
  }

  // Show dictionary result
  function showDictionaryResult(container, data, isError = false) {
    const contentDiv = container.querySelector('.pt-translation-content');

    if (isError) {
      contentDiv.innerHTML = `<div class="pt-translation-error">${data}</div>`;
      return;
    }

    if (data.raw) {
      contentDiv.innerHTML = `<div class="pt-translation-text">${data.raw}</div>`;
      return;
    }

    let html = `<div class="pt-dictionary-word">${data.word}</div>`;

    if (data.parts && data.parts.length > 0) {
      html += '<div class="pt-dictionary-parts">';
      data.parts.forEach(part => {
        html += `<div class="pt-dictionary-part"><span class="pt-pos">${part.pos}</span> <span class="pt-meaning">${part.meaning}</span></div>`;
      });
      html += '</div>';
    }

    if (data.phrases && data.phrases.length > 0) {
      html += '<div class="pt-dictionary-phrases">';
      html += '<div class="pt-phrases-label">常用词组：</div>';
      data.phrases.forEach(phrase => {
        html += `<div class="pt-phrase">• ${phrase}</div>`;
      });
      html += '</div>';
    }

    contentDiv.innerHTML = html;
  }

  // Show translation result
  function showTranslationResult(container, text, isError = false) {
    const contentDiv = container.querySelector('.pt-translation-content');
    if (isError) {
      contentDiv.innerHTML = `<div class="pt-translation-error">${text}</div>`;
    } else {
      contentDiv.innerHTML = `<div class="pt-translation-text">${text}</div>`;
    }
  }

  // Handle selected text (dictionary or translation)
  async function handleSelectedText() {
    if (activeTranslations >= config.maxConcurrent) return false;

    const selectedText = getSelectedText();
    if (!selectedText) return false;

    // Check if it's a single English word (dictionary case - no word limit check)
    if (isEnglishWord(selectedText)) {
      activeTranslations++;
      const container = createContainerForSelection(selectedText, true);

      try {
        const response = await chrome.runtime.sendMessage({
          action: 'dictionary',
          word: selectedText.toLowerCase()
        });

        if (response.error) {
          showDictionaryResult(container, response.error, true);
        } else {
          showDictionaryResult(container, response.dictionary);
        }
      } catch (error) {
        showDictionaryResult(container, '查词典失败: ' + error.message, true);
      } finally {
        activeTranslations--;
      }
      return true;
    }

    // Check word count before translation
    const wordCount = countWords(selectedText);
    const threshold = config.wordCountThreshold || 300;
    console.log('Word count:', wordCount, 'Threshold:', threshold);
    if (threshold > 0 && wordCount > threshold) {
      const confirmed = await showConfirmDialog(wordCount);
      if (!confirmed) return true; // User cancelled, but we handled the selection
    }

    activeTranslations++;

    // Regular translation for selected text
    const container = createContainerForSelection(selectedText, false);

    try {
      const response = await chrome.runtime.sendMessage({
        action: 'translate',
        text: selectedText,
        targetLang: config.targetLang
      });

      if (response.error) {
        showTranslationResult(container, response.error, true);
      } else {
        showTranslationResult(container, response.translation);
      }
    } catch (error) {
      showTranslationResult(container, '翻译失败: ' + error.message, true);
    } finally {
      activeTranslations--;
    }
    return true;
  }

  // Paragraph translation (existing logic)
  function getParagraphId(paragraph) {
    if (paragraph.dataset.ptId) {
      return paragraph.dataset.ptId;
    }
    const id = generateId();
    paragraph.dataset.ptId = id;
    return id;
  }

  function hasTranslation(paragraph) {
    const id = getParagraphId(paragraph);
    return document.querySelector(`[data-pt-for="${id}"]`) !== null;
  }

  function createTranslationContainer(paragraph, isDictionary = false) {
    const id = getParagraphId(paragraph);

    const existing = document.querySelector(`[data-pt-for="${id}"]`);
    if (existing) {
      existing.remove();
    }

    const container = document.createElement('div');
    container.className = isDictionary ? 'pt-translation-container pt-dictionary' : 'pt-translation-container';
    container.dataset.ptFor = id;
    container.innerHTML = `
      <div class="pt-translation-header">
        <span class="pt-translation-label">${isDictionary ? '📖 dictionary' : '翻译'}</span>
        <button class="pt-close-btn" title="关闭">×</button>
      </div>
      <div class="pt-translation-content">
        <div class="pt-translation-loading">
          <span class="pt-spinner"></span>
          <span>${isDictionary ? '查词典中...' : '翻译中...'}</span>
        </div>
      </div>
    `;

    container.querySelector('.pt-close-btn').addEventListener('click', () => {
      container.remove();
      paragraph.classList.remove('pt-has-translation');
    });

    paragraph.parentNode.insertBefore(container, paragraph.nextSibling);
    paragraph.classList.add('pt-has-translation');

    return container;
  }

  function showTranslation(paragraph, text, isError = false) {
    const id = getParagraphId(paragraph);
    const container = document.querySelector(`[data-pt-for="${id}"]`);

    if (!container) return;

    const contentDiv = container.querySelector('.pt-translation-content');
    if (isError) {
      contentDiv.innerHTML = `<div class="pt-translation-error">${text}</div>`;
    } else {
      contentDiv.innerHTML = `<div class="pt-translation-text">${text}</div>`;
    }
  }

  function showDictionary(paragraph, data, isError = false) {
    const id = getParagraphId(paragraph);
    const container = document.querySelector(`[data-pt-for="${id}"]`);

    if (!container) return;

    const contentDiv = container.querySelector('.pt-translation-content');

    if (isError) {
      contentDiv.innerHTML = `<div class="pt-translation-error">${data}</div>`;
      return;
    }

    if (data.raw) {
      contentDiv.innerHTML = `<div class="pt-translation-text">${data.raw}</div>`;
      return;
    }

    let html = `<div class="pt-dictionary-word">${data.word}</div>`;

    if (data.parts && data.parts.length > 0) {
      html += '<div class="pt-dictionary-parts">';
      data.parts.forEach(part => {
        html += `<div class="pt-dictionary-part"><span class="pt-pos">${part.pos}</span> <span class="pt-meaning">${part.meaning}</span></div>`;
      });
      html += '</div>';
    }

    if (data.phrases && data.phrases.length > 0) {
      html += '<div class="pt-dictionary-phrases">';
      html += '<div class="pt-phrases-label">常用词组：</div>';
      data.phrases.forEach(phrase => {
        html += `<div class="pt-phrase">• ${phrase}</div>`;
      });
      html += '</div>';
    }

    contentDiv.innerHTML = html;
  }

  async function translateParagraph(paragraph) {
    if (activeTranslations >= config.maxConcurrent) return;
    if (hasTranslation(paragraph)) return;

    const text = paragraph.innerText.trim();
    if (!text) return;

    // Check if it's a single English word (dictionary case - no word limit check)
    if (isEnglishWord(text)) {
      activeTranslations++;
      createTranslationContainer(paragraph, true);

      try {
        const response = await chrome.runtime.sendMessage({
          action: 'dictionary',
          word: text.toLowerCase()
        });

        if (response.error) {
          showDictionary(paragraph, response.error, true);
        } else {
          showDictionary(paragraph, response.dictionary);
        }
      } catch (error) {
        showDictionary(paragraph, '查词典失败: ' + error.message, true);
      } finally {
        activeTranslations--;
      }
      return;
    }

    // Check word count before translation
    const wordCount = countWords(text);
    const threshold = config.wordCountThreshold || 300;
    console.log('Paragraph word count:', wordCount, 'Threshold:', threshold);
    if (threshold > 0 && wordCount > threshold) {
      const confirmed = await showConfirmDialog(wordCount);
      if (!confirmed) return; // User cancelled
    }

    activeTranslations++;
    createTranslationContainer(paragraph, false);

    try {
      const response = await chrome.runtime.sendMessage({
        action: 'translate',
        text: text,
        targetLang: config.targetLang
      });

      if (response.error) {
        showTranslation(paragraph, response.error, true);
      } else {
        showTranslation(paragraph, response.translation);
      }
    } catch (error) {
      showTranslation(paragraph, '翻译失败: ' + error.message, true);
    } finally {
      activeTranslations--;
    }
  }

  // Check if element is a translatable paragraph
  function isTranslatableElement(element) {
    if (!element) return false;

    const tagName = element.tagName.toLowerCase();
    const translatableTags = ['p', 'div', 'article', 'section', 'li', 'td', 'th', 'span', 'h1', 'h2', 'h3', 'h4', 'h5', 'h6', 'blockquote', 'pre'];

    if (!translatableTags.includes(tagName)) return false;

    const text = element.innerText?.trim();
    if (!text || text.length < 2) return false;
    if (text.length > 5000) return false;
    if (element.closest('.pt-translation-container') || element.closest('.pt-selection-container')) return false;
    if (element.classList.contains('pt-has-translation')) return false;

    return true;
  }

  function findParagraphElement(element) {
    let current = element;

    while (current && current !== document.body) {
      if (isTranslatableElement(current)) {
        const children = Array.from(current.children);
        const matchingChild = children.find(child =>
          isTranslatableElement(child) &&
          child.innerText?.trim() === current.innerText?.trim()
        );

        if (matchingChild) {
          current = matchingChild;
          continue;
        }

        return current;
      }
      current = current.parentElement;
    }

    return null;
  }

  // Trigger translation based on mode
  async function triggerTranslation() {
    // Priority: selected text > hovered paragraph
    const handled = await handleSelectedText();
    if (handled) return;

    // No selection, fallback to hovered paragraph
    if (hoveredParagraph) {
      await translateParagraph(hoveredParagraph);
    }
  }

  // Mouse move handler
  function handleMouseMove(event) {
    const paragraph = findParagraphElement(event.target);
    hoveredParagraph = paragraph;

    if (config.triggerMode === 'hold' && isCtrlHoldReady && paragraph) {
      paragraph.classList.add('pt-ready');
    }

    if (config.triggerMode === 'hover' && isCtrlPressed && paragraph && paragraph !== currentParagraph) {
      currentParagraph = paragraph;
      triggerTranslation();
    }
  }

  // Key down handler
  function handleKeyDown(event) {
    if (event.key === 'Control' && !isCtrlPressed) {
      isCtrlPressed = true;
      document.body.classList.add('pt-translate-mode');

      if (config.triggerMode === 'hold') {
        ctrlHoldTimer = setTimeout(() => {
          isCtrlHoldReady = true;
          document.body.classList.add('pt-translate-ready');
        }, 2000);
      }
    }

    if (config.triggerMode === 'shortcut' && event.key === 'z' && event.altKey) {
      event.preventDefault();
      triggerTranslation();
    }
  }

  // Key up handler
  function handleKeyUp(event) {
    if (event.key === 'Control') {
      isCtrlPressed = false;
      isCtrlHoldReady = false;
      document.body.classList.remove('pt-translate-mode');
      document.body.classList.remove('pt-translate-ready');

      if (ctrlHoldTimer) {
        clearTimeout(ctrlHoldTimer);
        ctrlHoldTimer = null;
      }

      document.querySelectorAll('.pt-ready').forEach(el => {
        el.classList.remove('pt-ready');
      });

      currentParagraph = null;
    }
  }

  // Click handler (for hold mode)
  function handleClick(event) {
    if (config.triggerMode === 'hold' && isCtrlHoldReady) {
      triggerTranslation();
    }
  }

  // Add event listeners
  document.addEventListener('mousemove', handleMouseMove, true);
  document.addEventListener('keydown', handleKeyDown, true);
  document.addEventListener('keyup', handleKeyUp, true);
  document.addEventListener('click', handleClick, true);

  // Listen for config updates
  chrome.runtime.onMessage.addListener((request, sender, sendResponse) => {
    if (request.action === 'configUpdated') {
      loadConfig();
    }
  });

  console.log('Paragraph Translator loaded');
})();