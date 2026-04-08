// Content script - handles paragraph detection and translation display

(function() {
  'use strict';

  let currentParagraph = null;
  let hoveredParagraph = null;  // For shortcut mode, track hovered element
  let isCtrlPressed = false;
  let ctrlHoldTimer = null;     // For hold mode timer
  let isCtrlHoldReady = false;  // For hold mode, whether Ctrl has been held for 2s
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
  function createTranslationContainer(paragraph) {
    const id = getParagraphId(paragraph);

    // Remove existing translation for this paragraph if any
    const existing = document.querySelector(`[data-pt-for="${id}"]`);
    if (existing) {
      existing.remove();
    }

    const container = document.createElement('div');
    container.className = 'pt-translation-container';
    container.dataset.ptFor = id;
    container.innerHTML = `
      <div class="pt-translation-header">
        <span class="pt-translation-label">翻译</span>
        <button class="pt-close-btn" title="关闭">×</button>
      </div>
      <div class="pt-translation-content">
        <div class="pt-translation-loading">
          <span class="pt-spinner"></span>
          <span>翻译中...</span>
        </div>
      </div>
    `;

    // Close button handler
    container.querySelector('.pt-close-btn').addEventListener('click', () => {
      container.remove();
      paragraph.classList.remove('pt-has-translation');
    });

    // Insert after the paragraph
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

  // Translate text
  async function translate(paragraph) {
    if (isTranslating) return;
    if (hasTranslation(paragraph)) return;

    const text = paragraph.innerText.trim();
    if (!text) return;

    isTranslating = true;
    createTranslationContainer(paragraph);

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
    if (!text || text.length < 5) return false;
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

  // Mouse move handler - tracks hovered paragraph
  function handleMouseMove(event) {
    const paragraph = findParagraphElement(event.target);
    hoveredParagraph = paragraph;

    // For hold mode: show ready indicator when Ctrl is held for 2s
    if (config.triggerMode === 'hold' && isCtrlHoldReady && paragraph) {
      paragraph.classList.add('pt-ready');
    }

    // For hover mode: translate immediately when Ctrl pressed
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

      // For hold mode: start 2s timer
      if (config.triggerMode === 'hold') {
        ctrlHoldTimer = setTimeout(() => {
          isCtrlHoldReady = true;
          document.body.classList.add('pt-translate-ready');
        }, 2000);
      }
    }

    // For shortcut mode: Ctrl+Z triggers translation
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

      // Clear hold timer
      if (ctrlHoldTimer) {
        clearTimeout(ctrlHoldTimer);
        ctrlHoldTimer = null;
      }

      // Remove ready indicator
      document.querySelectorAll('.pt-ready').forEach(el => {
        el.classList.remove('pt-ready');
      });

      currentParagraph = null;
    }
  }

  // For hold mode: translate when clicking on ready paragraph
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