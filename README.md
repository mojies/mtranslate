# 段落翻译插件 (Paragraph Translator)

一个类似 Immersive Translate 的浏览器翻译插件，支持鼠标悬停段落 + Ctrl 键触发翻译。

## 功能特点

- 🖱️ **便捷操作**: 按住 Ctrl 键，鼠标悬停在段落上即可翻译
- 📖 **单词词典**: 选中英文单词自动显示词性、含义、常用词组
- 🌐 **多语言支持**: 支持翻译为中文、英文、日文、韩文等
- 🔧 **多种翻译服务**: 默认使用微软翻译，可选 DeepSeek AI 翻译
- 🎨 **美观显示**: 翻译结果优雅地嵌入网页中
- 🌙 **深色模式**: 自动适配网页深色模式
- 🔒 **多种触发方式**: 按住 Ctrl 2s / Ctrl+Z / Ctrl+悬停，防止误触发

## 安装方法

### Chrome / Edge 浏览器

1. 打开浏览器扩展管理页面:
   - Chrome: `chrome://extensions/`
   - Edge: `edge://extensions/`

2. 开启「开发者模式」（右上角开关）

3. 点击「加载已解压的扩展程序」

4. 选择 `dist/chrome` 文件夹（或直接选择项目根目录）

### Firefox 浏览器

#### 方法一：临时加载（开发测试）

1. 打开 Firefox
2. 地址栏输入 `about:debugging#/runtime/this-firefox`
3. 点击「临时载入附加组件」
4. 选择 `dist/firefox/manifest.json` 文件

#### 方法二：签名后安装（正式使用）

Firefox 要求扩展必须签名才能正式安装。

**步骤 1: 获取 API Key**

1. 登录 https://addons.mozilla.org/developers/
2. 点击右上角「Manage API Keys」
3. 生成新的 API Key 和 Secret，保存好

**步骤 2: 安装 web-ext 工具**

```bash
npm install -g web-ext
```

**步骤 3: 签名扩展**

```bash
web-ext sign \
  --source-dir dist/firefox \
  --api-key YOUR_AMO_KEY \
  --api-secret YOUR_AMO_SECRET
```

签名成功后，会生成已签名的 `.xpi` 文件，可以直接安装到 Firefox。

#### 方法三：发布到 Mozilla Add-ons

1. 访问 https://addons.mozilla.org/developers/
2. 注册开发者账号
3. 提交扩展进行审核
4. 审核通过后，用户可以从 Mozilla Add-ons 直接安装

#### 方法四：禁用签名验证（仅限开发）

在 Firefox Developer Edition 或 Nightly 版本中可以禁用签名检查：

1. 安装 [Firefox Developer Edition](https://www.mozilla.org/firefox/developer/)
2. 地址栏输入 `about:config`
3. 设置 `xpinstall.signatures.required` 为 `false`
4. 然后可以直接拖拽 `.xpi` 文件到 Firefox 安装

## 构建打包

```bash
# 构建 Chrome 版本 (Manifest V3)
./build.sh chrome

# 构建 Firefox 版本 (Manifest V2)
./build.sh firefox

# 构建产物
# dist/translate_plugin_chrome.zip  - Chrome 安装包
# dist/translate_plugin_firefox.xpi - Firefox 安装包
```

## 使用方法

### 基本使用

1. 配置翻译服务 API Key（见下方说明）
2. 根据设置的触发方式操作：
   - **按住 Ctrl 2s**: 先按住 Ctrl 2 秒，段落高亮后点击翻译
   - **Ctrl+Z**: 鼠标悬停段落，然后按 Ctrl+Z
   - **Ctrl+悬停**: 按住 Ctrl 同时鼠标悬停（容易误触发）
3. 翻译结果会嵌入网页中，点击 × 可关闭

### 单词词典

选中一个英文单词（如 "example"），按触发键，会显示：
- 词性（名词/动词/形容词等）
- 各词性的中文含义
- 常用词组（最多3个）

**注意**: 词典功能需要配置 DeepSeek API Key。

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
├── manifest.json            # 扩展配置（Chrome V3）
├── manifest_chrome.json     # Chrome 专用配置
├── manifest_firefox.json    # Firefox 专用配置（V2）
├── build.sh                 # 构建脚本
├── background/              # 后台脚本（处理翻译 API）
│   └── background.js
├── content/                 # 内容脚本（页面交互）
│   ├── content.js
│   └── content.css
├── popup/                   # 弹出界面
│   ├── popup.html
│   └── popup.js
├── options/                 # 设置页面
│   ├── options.html
│   ├── options.css
│   └── options.js
├── icons/                   # 扩展图标
│   ├── icon16.png
│   ├── icon48.png
│   └── icon128.png
└── utils/                   # 工具函数
    └── translators.js
```

## 浏览器兼容性

| 浏览器 | Manifest 版本 | 说明 |
|--------|---------------|------|
| Chrome 88+ | V3 | 完全支持 |
| Edge 88+ | V3 | 完全支持 |
| Firefox | V2 | 需要签名才能正式安装 |
| Firefox Developer Edition | V2 | 可禁用签名验证 |

## 常见问题

**Q: 为什么翻译不生效？**
A: 请确保已正确配置 API Key，并检查网络是否能访问翻译服务。

**Q: 微软翻译免费额度够用吗？**
A: 每月 200 万字符，正常阅读英文文档完全够用。

**Q: DeepSeek 翻译和微软翻译有什么区别？**
A: DeepSeek 使用 AI 大模型翻译，翻译质量更高，适合专业文章；微软翻译速度快，免费额度大。词典功能只能用 DeepSeek。

**Q: 可以翻译其他语言吗？**
A: 支持：简体中文、繁体中文、英文、日文、韩文。

**Q: Firefox 为什么不能直接安装？**
A: Firefox 要求扩展必须经过 Mozilla 签名。开发测试可用临时加载，正式使用需要签名或发布到 Mozilla Add-ons。

## 许可证

MIT License