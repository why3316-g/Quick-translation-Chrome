# 快译 Chrome 插件 Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 构建一个无需构建工具、个人可直接加载的 Chrome Manifest V3 轻量翻译插件，支持中英互译、选区读取、英文词典详情、发音、本地历史和缓存。

**Architecture:** Popup 负责交互；Google Cloud Translation v2 和 Free Dictionary API 分别封装在独立 API 模块；本地存储集中在 storage 模块；语言识别、输入限制和响应归一化保持为可测试的纯函数。通过 `activeTab + scripting` 在用户点击扩展时读取当前选区，不读取网页全文。

**Tech Stack:** Chrome Manifest V3、原生 HTML/CSS/JavaScript、Chrome Storage/Scripting API、Node.js 内置 `node:test`，无第三方依赖和构建步骤。

---

### Task 1: 建立扩展骨架与最小权限

**Files:**
- Create: `快译/manifest.json`
- Create: `快译/background.js`
- Create: `快译/icons/icon.svg`
- Create: `快译/icons/icon16.png`, `icon48.png`, `icon128.png`

- [ ] **Step 1: 写入 Manifest V3 配置**

配置 `storage`, `activeTab`, `scripting`, `clipboardWrite`，host permissions 只允许 Google Translation 和 Dictionary API，action 指向 `popup.html`，service worker 指向 `background.js`。

- [ ] **Step 2: 添加生命周期初始化**

在 `background.js` 的 `runtime.onInstalled` 中初始化版本和默认偏好，不创建额外标签页、不请求网页权限。

- [ ] **Step 3: 生成三种 PNG 图标**

使用现有可用的 SVG 作为源，生成 16/48/128 尺寸图标；图标采用橙红底色与白色双语字形。

- [ ] **Step 4: 检查 Manifest 和 JS 语法**

运行 `node --check background.js`，并用 JSON 解析确认 `manifest.json` 是合法 JSON。

### Task 2: 实现可测试的业务纯函数与本地存储

**Files:**
- Create: `快译/shared/translation-utils.js`
- Create: `快译/storage/local-store.js`
- Create: `快译/tests/translation-utils.test.js`
- Create: `快译/tests/local-store.test.js`

- [ ] **Step 1: 写语言识别、方向和输入限制测试**

覆盖英文、中文、混合文本、空文本、最大长度和单词正则判断；测试明确期望语言和错误码。

- [ ] **Step 2: 实现纯函数**

提供 `detectLanguage`, `resolveDirection`, `validateInput`, `isEnglishWord`, `normalizeWhitespace`, `makeCacheKey`，Node 环境和浏览器环境都可通过 `module.exports`/`globalThis.KuaiyiUtils` 使用。

- [ ] **Step 3: 写存储行为测试**

用 fake storage 验证 Key、偏好、历史去重/截断、收藏去重、缓存保存与 24 小时过期。

- [ ] **Step 4: 实现存储适配器**

提供 `createLocalStore(storageArea)`，所有方法返回 Promise，包含 `getApiKey`, `setApiKey`, `getPreferences`, `saveResult`, `getHistory`, `toggleFavorite`, `getCached`, `setCached`。

- [ ] **Step 5: 运行纯函数测试**

运行 `node --test tests\\*.test.js`，预期所有测试通过。

### Task 3: 封装 Google 翻译和词典 API

**Files:**
- Create: `快译/api/google-translate.js`
- Create: `快译/api/dictionary.js`
- Create: `快译/tests/api.test.js`

- [ ] **Step 1: 写 fake fetch 测试**

覆盖 Google 成功响应、403、429、超时/网络错误、词典成功响应和词典 404；断言请求 URL、方法、目标语言和归一化结果。

- [ ] **Step 2: 实现 Google 翻译客户端**

导出 `createGoogleTranslator({fetchImpl})`，实现 `translate({text, source, target, apiKey})`，对响应状态统一抛出带 `code` 的错误。

- [ ] **Step 3: 实现词典客户端**

导出 `createDictionaryClient({fetchImpl})`，实现 `lookup(word)`，只返回 UI 需要的规范化字段；404 返回 `null`，其他错误保留错误码。

- [ ] **Step 4: 运行 API 测试和语法检查**

运行 `node --test tests/api.test.js` 与两个模块的 `node --check`。

### Task 4: 构建弹窗 UI

**Files:**
- Create: `快译/popup.html`
- Create: `快译/popup.css`

- [ ] **Step 1: 写入语义化 HTML**

包含品牌头、设置面板、方向切换、输入框、翻译按钮、状态提示、结果卡、音标/音频、词典详情、操作按钮、历史列表、toast 和空/错误状态。

- [ ] **Step 2: 实现视觉系统**

使用 CSS 变量定义米白、墨色、橙红和高亮色；实现 390px 弹窗、卡片层次、按钮 hover/focus、骨架加载、移动宽度适配和 `prefers-reduced-motion`。

- [ ] **Step 3: 加入无障碍语义**

为 icon button 添加 `aria-label`，状态区域使用 `aria-live`，输入框和设置表单有 label，所有可操作元素可用键盘完成。

### Task 5: 实现 Popup 交互和组合业务

**Files:**
- Create: `快译/popup.js`

- [ ] **Step 1: 初始化 DOM、store 和 API 客户端**

读取偏好和最近输入；查询当前活动标签的选区；若选区为空则聚焦输入框；不阻塞弹窗初始渲染。

- [ ] **Step 2: 实现提交、缓存和 API 编排**

提交时校验 Key 与输入，展示 loading，先查缓存，再调用翻译；单个英文单词并行查询词典；组合结果后保存缓存、历史和最近输入。

- [ ] **Step 3: 实现方向切换和交换**

方向切换保留原文；交换按钮把原文和译文互换、推导反向方向并自动提交。

- [ ] **Step 4: 实现音频、复制、收藏和历史**

音频 URL 使用 `Audio` 播放，无音频时调用 `speechSynthesis`；复制使用 Clipboard API；历史点击可恢复查询；收藏按原文去重。

- [ ] **Step 5: 实现设置与可行动错误提示**

支持 Key 显示/隐藏、保存并测试、清除 Key；映射 400/401/403/429/网络错误为中文提示和下一步操作。

- [ ] **Step 6: 运行全部语法检查**

运行 `node --check popup.js` 和全部测试，确认无未定义的 Node-only 全局依赖。

### Task 6: 文档、安装验收和回归

**Files:**
- Create: `快译/README.md`
- Modify: `快译/AGENTS.md`
- Modify: `快译/claude.md`

- [ ] **Step 1: 写安装和 Key 配置说明**

说明 Google Cloud 项目、启用 Cloud Translation API、创建 API Key、设置 API 限制与预算、在扩展设置中粘贴 Key 的步骤，并明确免费额度和个人使用风险。

- [ ] **Step 2: 写权限与隐私说明**

解释 `activeTab`, `scripting`, `storage`, `clipboardWrite` 和两个 host permissions 的用途，说明只读取用户点击后选中的文本。

- [ ] **Step 3: 执行项目级验证**

运行 `node --test tests\\*.test.js`、全部 `node --check`、JSON 解析和 `git status --short`；检查没有 API Key、node_modules、构建产物和临时文件。

- [ ] **Step 4: 按核心回归流程手工检查**

在 `chrome://extensions` 开启开发者模式并加载 `快译`，验证选区带入、英中/中英、单词释义、音频/语音、复制、收藏、历史、错误提示和重新打开后的本地数据。
