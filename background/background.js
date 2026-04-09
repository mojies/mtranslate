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
    targetLang: 'zh-Hans',
    usageMode: 'light'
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
    return await translateWithDeepSeek(text, targetLang || config.targetLang, config.deepseekKey, config.usageMode);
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
    deepseekKey: '',
    usageMode: 'light'
  });

  if (!config.deepseekKey) {
    throw new Error('词典功能需要配置 DeepSeek API Key');
  }

  const { word } = request;
  return await lookupDictionary(word, config.deepseekKey, config.usageMode);
}

async function lookupDictionary(word, apiKey, usageMode) {
  // Short Chinese prompt for light usage (most token-efficient, ~15 tokens)
  const shortPrompt = '你是英语词典。输出JSON格式：{"word":"单词","parts":[{"pos":"n.","meaning":"含义"}],"phrases":["短语1"]}。不要输出其他内容。';

  // Long English prompt for heavy usage (enables DeepSeek context caching, requires >64 tokens, ~100 tokens)
  const longPrompt = `You are an authoritative English dictionary assistant. Your task is to provide comprehensive lexical information for English words in a structured format.

For each word, provide:
1. Part of speech classification (n./v./adj./adv./prep./conj./interj.)
2. Chinese meaning for each part of speech
3. Up to 3 common phrases or collocations

Output Format (strict JSON):
{
  "word": "the input word",
  "parts": [
    {"pos": "n.", "meaning": "Chinese meaning for noun form"},
    {"pos": "v.", "meaning": "Chinese meaning for verb form"}
  ],
  "phrases": ["phrase 1", "phrase 2", "phrase 3"]
}

Important Rules:
- Only include parts of speech that actually apply to the word
- If no common phrases exist, set phrases to empty array []
- Output ONLY the JSON object, no additional text or explanations`;

  const systemPrompt = usageMode === 'heavy' ? longPrompt : shortPrompt;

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
          content: systemPrompt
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

async function translateWithDeepSeek(text, targetLang, apiKey, usageMode) {
  const langMap = {
    'zh-Hans': '简体中文',
    'zh-Hant': '繁体中文',
    'en': 'English',
    'ja': '日本語',
    'ko': '한국어'
  };
  const targetLanguage = langMap[targetLang] || targetLang;

  // Short Chinese prompt for light usage (most token-efficient, ~10 tokens)
  const shortPrompt = '你是专业翻译。只输出翻译结果，不要添加任何解释或注释。';

  // Long English prompt for heavy usage (enables DeepSeek context caching, requires >64 tokens, ~100 tokens)
  const longPrompt = `You are a professional translator specializing in accurate and natural translations. Your task is to translate the given text into the target language while preserving the original meaning, tone, and style.

Translation Guidelines:
1. Maintain the original meaning without adding or removing information
2. Preserve the tone and style of the source text
3. Use natural and idiomatic expressions in the target language
4. Handle technical terms and proper nouns appropriately
5. Output ONLY the translated text without any explanations, notes, or additional commentary

Do not include any meta-information, alternatives, or explanations in your response.`;

  const systemPrompt = usageMode === 'heavy' ? longPrompt : shortPrompt;

  // Short user message for light usage
  const userMessage = usageMode === 'heavy'
    ? `Target language: ${targetLanguage}\nText to translate:\n${text}`
    : `翻译成${targetLanguage}：\n${text}`;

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
          content: systemPrompt
        },
        {
          role: 'user',
          content: userMessage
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