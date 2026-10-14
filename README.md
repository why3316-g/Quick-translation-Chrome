# 快译 · Quick Translate

一个给自己用的轻量 Chrome 翻译插件：选中网页文字后点击插件，或者直接输入单词/短句，即可查看中英翻译；英文单词会额外展示音标、发音、多个词性释义和例句。

## 已实现功能

- 点击插件后自动读取当前网页选中文字
- 英文 → 中文、中文 → 英文、自动识别
- Google Cloud Translation Basic v2 翻译
- 英译中的音标显示在英文原文旁，中译英显示在英文译文旁；随插件提供约 14.6 万词的本地英美 IPA，在线词典失败不影响已收录词的音标
- 英文单词的音频、多个词性释义和例句；词典返回英式/美式音频时优先播放录音，无录音时按美式/英式调用浏览器朗读，例句中的原词和译词会标红
- 单词可显示按词性分组的常见近义译法；点开候选后按需读取它自己的音标、音频和释义
- 英文原文或英文译文可朗读；单词优先使用词典音频，句子和无词典音频时使用浏览器朗读
- 浏览器朗读兜底
- 复制、交换方向、收藏
- 原文框默认紧凑显示，鼠标移到原文卡片底边时显示“↕”，可上下拖动调整高度，关闭再打开会保留所设高度；也可聚焦底边后按上下方向键微调。
- 英译中返回原词时提示检查拼写并允许重新翻译，旧的原词缓存会重新查询。
- 本地最近查询和独立收藏夹，点击收藏词条即可快速查看
- 24 小时缓存
- 本地 API Key 设置与测试
- 错误提示会告诉你下一步怎么处理

## 安装

1. 打开 Chrome，访问 `chrome://extensions`。
2. 打开右上角“开发者模式”。
3. 点击“加载已解压的扩展程序”。
4. 选择本目录：`快译`。

## 配置 Google Translation API

### 1. 创建 Google Cloud 项目

进入 [Google Cloud Console](https://console.cloud.google.com/)，创建或选择一个项目。

### 2. 启用 Cloud Translation API

在“API 和服务”中启用 **Cloud Translation API**。

### 3. 创建 API Key

在“凭据”中创建 API Key，并在 API 限制中只允许 **Cloud Translation API**。建议同时设置预算和用量提醒。

### 4. 粘贴到插件

点击插件右上角的设置按钮，粘贴 Key，点击“保存并测试”。Key 只写入当前 Chrome 用户的 `chrome.storage.local`，不会写入项目文件。

Google Cloud Translation 当前每月前 500,000 个字符免费；超出后按官方价格计费。即便只用免费额度，Google Cloud Translation 仍要求项目绑定有效结算账户。请以 [Google 官方价格说明](https://cloud.google.com/products/translate/pricing) 和 [官方配置说明](https://docs.cloud.google.com/translate/docs/setup) 为准。

### API Key 安全边界

- Key 不在 `manifest.json`、JavaScript、README 或 Git 历史中；项目也配置了 `.gitignore`，避免以后误提交本地密钥文件。
- Key 存在 Chrome 当前用户的 `chrome.storage.local` 中，不会通过 Git 或 `storage.sync` 上传。
- 翻译请求使用 `x-goog-api-key` 请求头，不把 Key 放在 URL 查询参数中。
- 这是个人自用插件，不是适合公开分发的密钥方案；本机扩展代码和浏览器调试工具仍可能读取 Key。
- 建议把 Key 限制为仅能调用 Cloud Translation API，并设置每日配额。预算提醒只是提醒，不会自动阻止超额使用；如果怀疑 Key 泄露，应立即删除/轮换 Key。

## 隐私与权限

插件只申请以下权限：

- `storage`：保存 Key、历史、收藏和缓存，仅在本机。
- `activeTab` + `scripting`：只有点击插件按钮时，读取当前网页用户选中的文字。
- `clipboardWrite`：复制译文。
- `translation.googleapis.com`：调用 Google 翻译。
- `api.dictionaryapi.dev`：查询英文单词释义和发音。

不会读取网页全文、网页地址、浏览历史或 Google 账号信息。只有用户主动输入或选中的文本会发送给对应翻译/词典服务。

### 多候选与发音范围

Google Cloud Translation 返回主译文；额外候选来自 Free Dictionary API 按词性提供的同义词，因此仅适用于词典能识别的单词，属于常见近义表达，不保证适合所有上下文。英译中会使用现有 Google 翻译接口批量翻译这些短候选词。候选的词典详情只在点击时查询，并在本机缓存 24 小时，最多缓存 100 个词。主词释义与例句的翻译也在点击“释义”时执行，不阻塞音标。

主词音标先查随插件发布的 [MIT 许可 IPA 词表](https://github.com/open-dict-data/ipa-dict)，美国英语和英国英语标签由词表地区确定。来源、核验修订和许可证见 [data/README.md](data/README.md)。本地词表不会覆盖每个生僻词或短语，词表外单词在翻译后尝试在线补查；在线词典最多等待 6 秒。没有音标时明确提示，不生成或猜测。句子只朗读，不提供整句 IPA。浏览器朗读的具体音色取决于系统已安装的英语语音。

## 开发与验证

本项目没有 Node 依赖，也不需要构建。修改后在项目目录运行：

```powershell
node --test tests\*.test.js
node --check popup.js
node --check background.js
node --check api/google-translate.js
node --check api/dictionary.js
node --check storage/local-store.js
Get-Content -Raw manifest.json | ConvertFrom-Json | Out-Null
```

## 项目边界

当前版本不做整页翻译、PDF、OCR、云同步、账号系统和 AI 长解释。先使用一段时间，再根据真实频率决定是否增加功能，避免重新变成一个臃肿的翻译工具。
