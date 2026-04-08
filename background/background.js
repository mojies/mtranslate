// Background service worker for handling translation API calls

// Listen for messages from content script
chrome.runtime.onMessage.addListener((request, sender, sendResponse) => {
  if (request.action === 'translate') {
    handleTranslation(request)
      .then(sendResponse)
      .catch(error => sendResponse({ error: error.message }));
    return true;
  }

  if (request.action === 'dictionary') {
    handleDictionaryLookup(request)
      .then(sendResponse)
      .catch(error => sendResponse({ error: error.message }));
    return true;
  }

  if (request.action === 'getConfig') {
    chrome.storage.sync.get({
      translatorType: 'microsoft',
      microsoftKey: '',
      microsoftRegion: 'global',
      deepseekKey: '',
      targetLang: 'zh-Hans',
      triggerMode: 'hold'
    }, (config) => {
      sendResponse(config);
    });
    return true;
  }
});

async function handleTranslation(request) {
  const config = await chrome.storage.sync.get({
    translatorType: 'microsoft',
    microsoftKey: '',
    microsoftRegion: 'global',
    deepseekKey: '',
    targetLang: 'zh-Hans'
  });

  const { text, targetLang } = request;

  if (config.translatorType === 'microsoft') {
    if (!config.microsoftKey) {
      throw new Error('请先配置微软翻译 API Key');
    }
    return await translateWithMicrosoft(text, targetLang || config.targetLang, config.microsoftKey, config.microsoftRegion);
  } else if (config.translatorType === 'deepseek') {
    if (!config.deepseekKey) {
      throw new Error('请先配置 DeepSeek API Key');
    }
    return await translateWithDeepSeek(text, targetLang || config.targetLang, config.deepseekKey);
  }

  throw new Error('未知的翻译服务类型');
}

async function translateWithMicrosoft(text, targetLang, subscriptionKey, region) {
  const endpoint = 'https://api.cognitive.microsofttranslator.com';
  const url = new URL(`${endpoint}/translate`);
  url.searchParams.append('api-version', '3.0');
  url.searchParams.append('to', targetLang);

  const response = await fetch(url.toString(), {
    method: 'POST',
    headers: {
      'Ocp-Apim-Subscription-Key': subscriptionKey,
      'Ocp-Apim-Subscription-Region': region,
      'Content-Type': 'application/json'
    },
    body: JSON.stringify([{ Text: text }])
  });

  if (!response.ok) {
    const error = await response.json();
    throw new Error(error.error?.message || '微软翻译 API 错误');
  }

  const data = await response.json();
  return { translation: data[0]?.translations[0]?.text || '' };
}

async function handleDictionaryLookup(request) {
  const config = await chrome.storage.sync.get({
    deepseekKey: ''
  });

  if (!config.deepseekKey) {
    throw new Error('词典功能需要配置 DeepSeek API Key');
  }

  const { word } = request;
  return await lookupDictionary(word, config.deepseekKey);
}

async function lookupDictionary(word, apiKey) {
  const response = await fetch('https://api.deepseek.com/v1/chat/completions', {
    method: 'POST',
    headers: {
      'Authorization': `Bearer ${apiKey}`,
      'Content-Type': 'application/json'
    },
    body: JSON.stringify({
      model: 'deepseek-chat',
      messages: [
        {
          role: 'system',
          content: 'You are an English dictionary. For the given word, output a structured response with: 1. Part of speech (n./v./adj./adv./prep./conj./interj.) 2. Chinese meaning for each part of speech 3. Up to 3 common phrases. Format strictly as JSON: {"word":"xxx","parts":[{"pos":"n.","meaning":"含义"},{"pos":"v.","meaning":"含义"}],"phrases":["短语1","短语2"]}. If no common phrases, set phrases to empty array [].'
        },
        {
          role: 'user',
          content: word
        }
      ],
      temperature: 0.1,
      max_tokens: 500
    })
  });

  if (!response.ok) {
    const error = await response.json();
    throw new Error(error.error?.message || 'DeepSeek API 错误');
  }

  const data = await response.json();
  const content = data.choices[0]?.message?.content?.trim() || '';

  // Parse JSON response
  try {
    // Extract JSON from response (handle potential markdown code blocks)
    let jsonStr = content;
    if (content.includes('```json')) {
      jsonStr = content.match(/```json\s*([\s\S]*?)\s*```/)?.[1] || content;
    } else if (content.includes('```')) {
      jsonStr = content.match(/```\s*([\s\S]*?)\s*```/)?.[1] || content;
    }

    const result = JSON.parse(jsonStr);
    return { dictionary: result };
  } catch (e) {
    // If JSON parsing fails, return raw content
    return { dictionary: { word, raw: content } };
  }
}

async function translateWithDeepSeek(text, targetLang, apiKey) {
  const langMap = {
    'zh-Hans': '简体中文',
    'zh-Hant': '繁体中文',
    'en': 'English',
    'ja': '日本語',
    'ko': '한국어'
  };
  const targetLanguage = langMap[targetLang] || targetLang;

  const response = await fetch('https://api.deepseek.com/v1/chat/completions', {
    method: 'POST',
    headers: {
      'Authorization': `Bearer ${apiKey}`,
      'Content-Type': 'application/json'
    },
    body: JSON.stringify({
      model: 'deepseek-chat',
      messages: [
        {
          role: 'system',
          content: 'You are a professional translator. Output only the translated text without any explanations or notes.'
        },
        {
          role: 'user',
          content: `Translate the following to ${targetLanguage}:\n${text}`
        }
      ],
      temperature: 0.1,
      max_tokens: Math.max(100, Math.floor(text.length * 2))
    })
  });

  if (!response.ok) {
    const error = await response.json();
    throw new Error(error.error?.message || 'DeepSeek API 错误');
  }

  const data = await response.json();
  return { translation: data.choices[0]?.message?.content?.trim() || '' };
}