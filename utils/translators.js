// Translation service providers

class TranslatorFactory {
  static async create(type, config) {
    switch (type) {
      case 'microsoft':
        return new MicrosoftTranslator(config);
      case 'deepseek':
        return new DeepSeekTranslator(config);
      default:
        throw new Error(`Unknown translator type: ${type}`);
    }
  }
}

class MicrosoftTranslator {
  constructor(config) {
    this.subscriptionKey = config.subscriptionKey;
    this.region = config.region || 'global';
    this.endpoint = 'https://api.cognitive.microsofttranslator.com';
  }

  async translate(text, targetLang = 'zh-Hans') {
    const url = new URL(`${this.endpoint}/translate`);
    url.searchParams.append('api-version', '3.0');
    url.searchParams.append('to', targetLang);

    const response = await fetch(url.toString(), {
      method: 'POST',
      headers: {
        'Ocp-Apim-Subscription-Key': this.subscriptionKey,
        'Ocp-Apim-Subscription-Region': this.region,
        'Content-Type': 'application/json'
      },
      body: JSON.stringify([{ Text: text }])
    });

    if (!response.ok) {
      const error = await response.json();
      throw new Error(error.error?.message || 'Microsoft Translation API error');
    }

    const data = await response.json();
    return data[0]?.translations[0]?.text || '';
  }
}

class DeepSeekTranslator {
  constructor(config) {
    this.apiKey = config.apiKey;
    this.endpoint = 'https://api.deepseek.com/v1/chat/completions';
  }

  async translate(text, targetLang = '中文') {
    const langMap = {
      'zh-Hans': '简体中文',
      'zh-Hant': '繁体中文',
      'en': 'English',
      'ja': '日本語',
      'ko': '한국어'
    };
    const targetLanguage = langMap[targetLang] || targetLang;

    const response = await fetch(this.endpoint, {
      method: 'POST',
      headers: {
        'Authorization': `Bearer ${this.apiKey}`,
        'Content-Type': 'application/json'
      },
      body: JSON.stringify({
        model: 'deepseek-flash',
        messages: [
          {
            role: 'system',
            content: `You are a professional translator. Translate the following text to ${targetLanguage}. Only output the translated text, do not add any explanations or notes.`
          },
          {
            role: 'user',
            content: text
          }
        ],
        temperature: 0.3
      })
    });

    if (!response.ok) {
      const error = await response.json();
      throw new Error(error.error?.message || 'DeepSeek API error');
    }

    const data = await response.json();
    return data.choices[0]?.message?.content?.trim() || '';
  }
}

// Export for use in other contexts
if (typeof module !== 'undefined' && module.exports) {
  module.exports = { TranslatorFactory, MicrosoftTranslator, DeepSeekTranslator };
}