# 快译 Chrome 插件设计文档

## 1. 背景与目标

用户经常需要把网页上的英文单词或短句翻译成中文，也会把中文快速翻译成英文。现有翻译插件往往包含整页翻译、语言包、阅读工具等复杂功能，打开成本高。快译只解决“选中/输入一段文字后，尽快看到可直接使用的结果”这一件事。

成功标准：用户在 Chrome 中选中一个英文单词并点击插件后，能在一个弹窗内看到中文译文、音标、发音按钮和多个词典释义；输入中文后能快速切换为英文；历史记录和缓存不依赖账号或服务端。

## 2. 范围

### 第一版包含

- 点击扩展按钮后读取当前网页选中文字。
- 手动输入英文、中文、单词或短句。
- 自动识别、英译中、中译英三种方向。
- Google Cloud Translation Basic v2 翻译。
- 单个英文单词通过 Free Dictionary API 获取音标、音频、词性、多个释义和例句。
- 英文输入时将词典词性和释义翻译为中文，例句展示英文原句及中文对照；中文输入时反向展示英文释义，并将中文对照放在英文例句前。
- 复制译文、播放读音、交换方向、收藏。
- 最近 30 条本地历史记录和独立收藏页；点击收藏词条直接打开已保存结果，最多 100 条收藏。
- 最多 100 条缓存。
- 本地 API Key 设置、显示/隐藏、验证请求。
- 空输入、过长输入、网络错误、Key 错误、额度错误和词典无结果提示。

### 第一版不包含

- 整页翻译、PDF、图片 OCR、网页悬浮翻译气泡。
- 用户登录、云同步、服务端代理。
- AI 解释、语法批改、学习统计和多语言扩展。

## 3. 关键用户流程

### 选词翻译

1. 用户在网页选中英文。
2. 用户点击扩展图标。
3. Popup 通过 `activeTab + scripting` 获取选区并写入输入框。
4. 本地缓存命中则立即展示；否则请求 Google Translation。
5. 如果内容是一个英文单词，再请求词典接口并合并结果。
6. 用户可复制、播放、收藏或交换方向。

### 手动翻译

1. 用户点击扩展图标，输入框为空或保留上次内容。
2. 用户输入文本，按 Enter 或点击翻译。
3. 根据方向选择目标语言；自动模式通过中英文字符比例判断，混合文本默认中文目标。
4. 展示翻译结果并写入历史/缓存。

### 配置 Key

1. 用户打开设置。
2. 粘贴 Google Cloud API Key。
3. 点击“保存并测试”。
4. 扩展调用一个极短的测试翻译；成功后只在本地保存 Key，并提示额度与安全说明。

## 4. 视觉与交互

采用“纸张上的工具卡”方向：米白背景 `#f7f2ea`，深墨色正文 `#2c2925`，橙红色主操作 `#d65a3a`，柔和的黄橙高亮 `#f3d7a4`。弹窗宽约 390px，使用系统中文字体栈与 Georgia 作为英文/音标辅助字体，不引入远程字体。

界面分为：顶部品牌与设置、方向切换、输入卡片、结果卡片、词典详情、最近记录/收藏切换区。结果区域使用骨架加载和有节奏的状态变化；按钮必须有 title/aria-label。默认只展开核心结果，词典详情在单词结果下展示，最近记录和收藏通过底部两个标签切换，收藏项支持一键打开和取消收藏。

## 5. 技术架构

```text
popup.js
 ├─ shared/translation-utils.js   语言判断、输入校验、展示数据格式化
 ├─ api/google-translate.js       Cloud Translation v2 请求与错误归一化
 ├─ api/dictionary.js              Free Dictionary API 请求与词典响应归一化
 └─ storage/local-store.js         chrome.storage.local 的读写、缓存、历史、收藏

background.js                      安装时初始化、右键菜单预留、扩展生命周期日志
```

所有 API 模块接收 `fetchImpl` 参数，便于纯 Node 测试注入假的 fetch。Popup 只依赖归一化后的数据，不直接解析供应商响应。

### Google Translation

调用 `https://translation.googleapis.com/language/translate/v2?key=...`，POST JSON：`{ q, source?, target, format: "text" }`。源语言由方向决定；自动模式不传 source。只取 `data.translations[0].translatedText`，并统一处理 400/401/403/429/5xx。

### Dictionary

调用 `https://api.dictionaryapi.dev/api/v2/entries/en/{word}`。只对正则匹配的单个英文单词调用。响应统一为：`word, phonetic, audioUrls, meanings[{partOfSpeech, definitions[{definition, example}]}]`；缺少音频时使用 `speechSynthesis` 作为备用。

### 存储键

- `kuaiyi_api_key`: 用户本地 Key。
- `kuaiyi_history`: 最近 30 条查询。
- `kuaiyi_favorites`: 收藏查询，按原文去重。
- `kuaiyi_cache`: 最近 100 个结果，缓存 24 小时。
- `kuaiyi_preferences`: 方向、主题和最近输入。

## 6. 错误与隐私

只向服务商发送用户明确提交/选中的文本和必要的语言参数。不会发送网页 URL、网页全文或浏览历史。Key 只保存在 `chrome.storage.local`，不上传、不写入文件。

错误提示必须给出动作：未配置 Key 引导打开设置；403 引导检查 API 是否启用/Key；429 引导稍后重试并检查配额；网络错误提供重试；词典 404 只隐藏词典区，不影响翻译结果。

## 7. 测试与验收

- `node --test tests\\*.test.js` 验证语言识别、输入限制、缓存过期、Google/词典响应归一化、错误映射，以及收藏存储行为。
- `node --check` 验证所有扩展 JS。
- Chrome 手工验收核心流程：选区自动填入、手动翻译、方向切换、单词详情、音频/语音、复制、收藏、历史、Key 错误和离线状态。
- 检查 Manifest 权限最小化：`storage`, `activeTab`, `scripting`, `clipboardWrite`，以及两个明确的 host permissions。

## 8. 后续演进

真实使用超过一周后再根据日志/反馈决定是否增加快捷键、右键菜单、导出词库或服务端代理。任何扩展范围的功能都必须重新审查隐私、权限和 API 成本。
