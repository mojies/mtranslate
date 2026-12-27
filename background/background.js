// Background script for handling translation API calls

// Firefox exposes Promise-based APIs on `browser`; Chrome exposes them on `chrome`.
const ext = globalThis.browser || globalThis.chrome;

// Listen for messages from content script
ext.runtime.onMessage.addListener((request, sender, sendResponse) => {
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
    }).then(sendResponse).catch(error => sendResponse({ error: error.message }));
    return true;
  }
});

async function handleTranslation(request) {
  const config = await ext.storage.sync.get({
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
  const config = await ext.storage.sync.get({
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

  // Long Chinese prompt for heavy usage (enables DeepSeek context caching, requires >64 tokens)
  const longPrompt = `你是权威的英语词典助手。为英语单词提供结构化的词汇信息。

每个单词提供：
1. 词性分类（n./v./adj./adv./prep./conj./interj.）
2. 每个词性的中文含义
3. 最多3个常用短语或搭配

输出格式（严格JSON）：
{
  "word": "输入单词",
  "parts": [
    {"pos": "n.", "meaning": "名词含义"},
    {"pos": "v.", "meaning": "动词含义"}
  ],
  "phrases": ["短语1", "短语2", "短语3"]
}

规则：
- 只包含实际适用的词性
- 无常用短语时 phrases 设为空数组 []
- 只输出JSON对象，不要其他文字
- 确保JSON格式正确可解析`;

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

  // Long Chinese prompt for heavy usage (enables DeepSeek context caching, requires >64 tokens)
  const longPrompt = `你是专业翻译，擅长准确自然的翻译工作。
翻译准则：
1. 保持原意，不增减信息
2. 保持原文语气和风格
3. 使用目标语言的自然表达
4. 合理处理专业术语和专有名词
5. 缩写/应用文档标题不要翻译
6. 只输出翻译结果，不要解释或注释

输出规则：
- 不要输出任何额外信息
- 不要提供备选方案
- 不要添加解释说明
- 确保翻译准确流畅`;

  const systemPrompt = usageMode === 'heavy' ? longPrompt : shortPrompt;

  // Short user message for light usage
  const userMessage = usageMode === 'heavy'
    ? `目标语言：${targetLanguage}\n待翻译文本：\n${text}`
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
