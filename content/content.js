// Content script - handles paragraph detection and translation display

(function() {
  'use strict';

  // Firefox exposes Promise-based APIs on `browser`; Chrome exposes them on `chrome`.
  const ext = globalThis.browser || globalThis.chrome;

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
    return ext.runtime.sendMessage({ action: 'getConfig' })
      .then((response) => {
        if (response && !response.error) {
          config = response;
        }
      })
      .catch((error) => {
        console.error('Failed to load configuration:', error);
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

  // Build extension UI with DOM APIs so API responses stay plain text.
  function createElement(tagName, className, text) {
    const element = document.createElement(tagName);
    if (className) element.className = className;
    if (text !== undefined) element.textContent = text;
    return element;
  }

  // Shared loading frame for selection and paragraph results.
  function createResultFrame(isDictionary, draggable = false) {
    const containerClass = draggable
      ? 'pt-selection-container pt-dictionary'
      : (isDictionary ? 'pt-translation-container pt-dictionary' : 'pt-translation-container');
    const container = createElement('div', containerClass);
    const header = createElement('div', 'pt-translation-header');
    if (draggable) header.classList.add('pt-draggable-header');
    header.appendChild(createElement('span', 'pt-translation-label', isDictionary ? '📖 dictionary' : '翻译'));

    const closeButton = createElement('button', 'pt-close-btn', '×');
    closeButton.type = 'button';
    closeButton.title = '关闭';
    header.appendChild(closeButton);

    const content = createElement('div', 'pt-translation-content');
    const loading = createElement('div', 'pt-translation-loading');
    loading.appendChild(createElement('span', 'pt-spinner'));
    loading.appendChild(createElement('span', '', isDictionary ? '查词典中...' : '翻译中...'));
    content.appendChild(loading);
    container.append(header, content);

    return container;
  }

  function renderTranslationContent(contentDiv, text, isError) {
    const result = createElement('div', isError ? 'pt-translation-error' : 'pt-translation-text', String(text ?? ''));
    contentDiv.replaceChildren(result);
  }

  function renderDictionaryContent(contentDiv, data, isError) {
    if (isError) {
      renderTranslationContent(contentDiv, data, true);
      return;
    }

    if (data.raw) {
      renderTranslationContent(contentDiv, data.raw, false);
      return;
    }

    const elements = [createElement('div', 'pt-dictionary-word', String(data.word ?? ''))];

    if (data.parts && data.parts.length > 0) {
      const parts = createElement('div', 'pt-dictionary-parts');
      data.parts.forEach(part => {
        const partElement = createElement('div', 'pt-dictionary-part');
        partElement.append(
          createElement('span', 'pt-pos', String(part.pos ?? '')),
          ' ',
          createElement('span', 'pt-meaning', String(part.meaning ?? ''))
        );
        parts.appendChild(partElement);
      });
      elements.push(parts);
    }

    if (data.phrases && data.phrases.length > 0) {
      const phrases = createElement('div', 'pt-dictionary-phrases');
      phrases.appendChild(createElement('div', 'pt-phrases-label', '常用词组：'));
      data.phrases.forEach(phrase => {
        phrases.appendChild(createElement('div', 'pt-phrase', `• ${phrase}`));
      });
      elements.push(phrases);
    }

    contentDiv.replaceChildren(...elements);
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

      const overlay = createElement('div', 'pt-confirm-overlay');
      const box = createElement('div', 'pt-confirm-box');
      const header = createElement('div', 'pt-confirm-header');
      header.append(
        createElement('span', 'pt-confirm-icon', '⚠️'),
        createElement('span', 'pt-confirm-title', '文本过长确认')
      );

      const body = createElement('div', 'pt-confirm-body');
      const summary = createElement('p');
      summary.append(
        '您选择的文本包含 ',
        createElement('strong', '', String(wordCount)),
        ' 个词，翻译可能需要较长时间并消耗较多资源。'
      );
      body.append(summary, createElement('p', '', '是否继续翻译？'));

      const footer = createElement('div', 'pt-confirm-footer');
      const cancelBtn = createElement('button', 'pt-confirm-btn pt-confirm-cancel', '取消');
      const okBtn = createElement('button', 'pt-confirm-btn pt-confirm-ok', '确认翻译');
      cancelBtn.type = 'button';
      okBtn.type = 'button';
      footer.append(cancelBtn, okBtn);
      box.append(header, body, footer);
      dialog.append(overlay, box);

      document.body.appendChild(dialog);

      // Handle button clicks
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

    const container = createResultFrame(isDictionary, isDictionary);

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
    renderDictionaryContent(contentDiv, data, isError);
  }

  // Show translation result
  function showTranslationResult(container, text, isError = false) {
    const contentDiv = container.querySelector('.pt-translation-content');
    renderTranslationContent(contentDiv, text, isError);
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
        const response = await ext.runtime.sendMessage({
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
      const response = await ext.runtime.sendMessage({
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

    const container = createResultFrame(isDictionary);
    container.dataset.ptFor = id;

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
    renderTranslationContent(contentDiv, text, isError);
  }

  function showDictionary(paragraph, data, isError = false) {
    const id = getParagraphId(paragraph);
    const container = document.querySelector(`[data-pt-for="${id}"]`);

    if (!container) return;

    const contentDiv = container.querySelector('.pt-translation-content');
    renderDictionaryContent(contentDiv, data, isError);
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
        const response = await ext.runtime.sendMessage({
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
      const response = await ext.runtime.sendMessage({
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
  ext.runtime.onMessage.addListener((request, sender, sendResponse) => {
    if (request.action === 'configUpdated') {
      loadConfig();
    }
  });

  console.log('Paragraph Translator loaded');
})();
