// Content script - handles paragraph detection and translation display

(function() {
  'use strict';

  let currentParagraph = null;
  let hoveredParagraph = null;
  let isCtrlPressed = false;
  let ctrlHoldTimer = null;
  let isCtrlHoldReady = false;
  let isTranslating = false;
  let config = {
    translatorType: 'microsoft',
    targetLang: 'zh-Hans',
    triggerMode: 'hold'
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

  // Generate unique ID for paragraph
  function getParagraphId(paragraph) {
    if (paragraph.dataset.ptId) {
      return paragraph.dataset.ptId;
    }
    const id = 'pt-' + Date.now() + '-' + Math.random().toString(36).substr(2, 9);
    paragraph.dataset.ptId = id;
    return id;
  }

  // Check if paragraph already has translation
  function hasTranslation(paragraph) {
    const id = getParagraphId(paragraph);
    return document.querySelector(`[data-pt-for="${id}"]`) !== null;
  }

  // Create translation display container (persistent)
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

  // Show translation result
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

  // Show dictionary result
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
      // JSON parsing failed, show raw content
      contentDiv.innerHTML = `<div class="pt-translation-text">${data.raw}</div>`;
      return;
    }

    // Build dictionary HTML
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

  // Translate text
  async function translate(paragraph) {
    if (isTranslating) return;
    if (hasTranslation(paragraph)) return;

    const text = paragraph.innerText.trim();
    if (!text) return;

    isTranslating = true;

    // Check if it's a single English word
    if (isEnglishWord(text)) {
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
        isTranslating = false;
      }
      return;
    }

    // Regular translation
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
      isTranslating = false;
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
    if (element.closest('.pt-translation-container')) return false;
    if (element.classList.contains('pt-has-translation')) return false;

    return true;
  }

  // Find the most suitable paragraph element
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

  // Mouse move handler
  function handleMouseMove(event) {
    const paragraph = findParagraphElement(event.target);
    hoveredParagraph = paragraph;

    if (config.triggerMode === 'hold' && isCtrlHoldReady && paragraph) {
      paragraph.classList.add('pt-ready');
    }

    if (config.triggerMode === 'hover' && isCtrlPressed && paragraph && paragraph !== currentParagraph) {
      currentParagraph = paragraph;
      translate(paragraph);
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

    if (config.triggerMode === 'shortcut' && event.key === 'z' && event.ctrlKey && hoveredParagraph) {
      event.preventDefault();
      translate(hoveredParagraph);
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

  // Click handler
  function handleClick(event) {
    if (config.triggerMode === 'hold' && isCtrlHoldReady) {
      const paragraph = findParagraphElement(event.target);
      if (paragraph && paragraph.classList.contains('pt-ready')) {
        translate(paragraph);
      }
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