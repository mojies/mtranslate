# 段落翻译插件 (Paragraph Translator)

一个类似 Immersive Translate 的浏览器翻译插件，支持鼠标悬停段落 + Ctrl 键触发翻译。

## 功能特点

- 🖱️ **便捷操作**: 按住 Ctrl 键，鼠标悬停在段落上即可翻译
- 🌐 **多语言支持**: 支持翻译为中文、英文、日文、韩文等
- 🔧 **多种翻译服务**: 默认使用微软翻译，可选 DeepSeek AI 翻译
- 🎨 **美观显示**: 翻译结果优雅地显示在段落下方
- 🌙 **深色模式**: 自动适配网页深色模式

## 安装方法

### Chrome / Edge 浏览器

1. 打开浏览器扩展管理页面:
   - Chrome: `chrome://extensions/`
   - Edge: `edge://extensions/`

2. 开启「开发者模式」（右上角开关）

3. 点击「加载已解压的扩展程序」

4. 选择本项目文件夹（translate_plugin）

5. 扩展安装成功！

## 使用方法

### 基本使用

1. 配置翻译服务 API Key（见下方说明）
2. 在任意网页上，**按住 Ctrl 键**
3. 将鼠标移动到想要翻译的段落上
4. 翻译结果会显示在段落下方
5. 松开 Ctrl 键后，翻译结果会在 3 秒后自动消失

### 配置 API Key

点击扩展图标，然后点击「设置」按钮，进入设置页面：

#### 微软翻译 API（默认）

1. 访问 [Azure Translator](https://azure.microsoft.com/services/cognitive-services/translator/)
2. 创建翻译服务资源（有免费额度：每月 200 万字符）
3. 在 Azure Portal 获取「密钥」和「区域」
4. 在设置页面填入密钥和区域

#### DeepSeek API

1. 访问 [DeepSeek 平台](https://platform.deepseek.com)
2. 注册/登录账号
3. 在 API Keys 页面创建新的 API Key
4. 在设置页面填入 API Key

## API 获取详细步骤

### 微软翻译 API

**免费额度**: 每月 200 万字符翻译，对于个人使用完全足够。

1. 注册 Azure 账号（需要绑定银行卡验证）
2. 进入 Azure Portal: https://portal.azure.com
3. 创建资源 → AI + Machine Learning → Translator
4. 填写信息:
   - 名称: 任意
   - 区域: 选择离你最近的（如 East Asia）
   - 定价层: Free F0（免费）
5. 创建成功后，进入资源页面
6. 左侧菜单 → 密钥和终结点
7. 复制「密钥 1」和「区域」信息

### DeepSeek API

**特点**: AI 驱动的翻译，翻译质量更好，特别适合专业文章。

1. 访问 https://platform.deepseek.com
2. 注册账号并完成充值（价格很低）
3. 左侧菜单 → API Keys
4. 点击「Create API Key」
5. 复制生成的 API Key

## 项目结构

```
translate_plugin/
├── manifest.json          # 扩展配置
├── background/            # 后台脚本（处理翻译 API）
│   └── background.js
├── content/               # 内容脚本（页面交互）
│   ├── content.js
│   └── content.css
├── popup/                 # 弹出界面
│   ├── popup.html
│   ├── popup.css
│   └── popup.js
├── options/               # 设置页面
│   ├── options.html
│   ├── options.css
│   └── options.js
├── icons/                 # 扩展图标
│   ├── icon16.png
│   ├── icon48.png
│   └── icon128.png
└── utils/                 # 工具函数
    └── translators.js
```

## 技术说明

- **Manifest V3**: 使用最新的 Chrome 扩展规范
- **Service Worker**: 后台脚本作为 Service Worker 运行
- **Content Script**: 在网页中注入脚本和样式
- **Storage API**: 使用 chrome.storage.sync 保存设置

## 浏览器兼容性

- Chrome 88+ (支持 Manifest V3)
- Edge 88+ (支持 Manifest V3)
- 其他 Chromium 内核浏览器

## 常见问题

**Q: 为什么翻译不生效？**
A: 请确保已正确配置 API Key，并检查网络是否能访问翻译服务。

**Q: 微软翻译免费额度够用吗？**
A: 每月 200 万字符，正常阅读英文文档完全够用。

**Q: DeepSeek 翻译和微软翻译有什么区别？**
A: DeepSeek 使用 AI 大模型翻译，翻译质量更高，适合专业文章；微软翻译速度快，免费额度大。

**Q: 可以翻译其他语言吗？**
A: 支持：简体中文、繁体中文、英文、日文、韩文。

## 许可证

MIT License