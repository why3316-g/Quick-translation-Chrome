# 快译项目交付标准

## 项目目标

快译是一个只服务个人高频查词/短句翻译的 Chrome Manifest V3 扩展：读取当前网页选中文字或接受手动输入，提供中英互译、英文词典释义、音标、发音、复制、交换和本地历史记录。

## 工作边界

- 不做整页翻译、PDF/OCR、账号系统、云同步或服务端。
- Google Cloud Translation API Key 只能由用户在设置页本地输入，禁止写入源码、提交到 Git 或打包进示例配置。
- 只处理短词和短句；界面需明确提示超长输入。
- 不读取网页全文；只在用户点击扩展按钮后通过 `activeTab` 获取当前选区。

## 技术栈与目录

- Chrome Manifest V3，原生 HTML/CSS/JavaScript，无构建依赖。
- `popup.*` 负责界面与交互。
- `api/` 负责外部接口调用和响应归一化。
- `storage/` 负责 API Key、历史、收藏和缓存。
- `shared/` 负责纯函数和业务规则，优先写可独立验证的逻辑。
- `tests/` 使用 Node 内置测试运行器验证纯函数；浏览器行为通过加载扩展后的手工检查清单验证。

## 验证命令

在项目目录执行：

```powershell
node --test tests\*.test.js
node --check popup.js
node --check background.js
node --check api/google-translate.js
node --check api/dictionary.js
node --check storage/local-store.js
```

如增加或修改 JS 文件，必须增加对应 `node --check` 或纯函数测试。

## 生产数据红线

- API Key 不进入 Git，不进入 README 示例，不写入测试夹具。
- 翻译文本、历史和缓存只保存在用户本机 `chrome.storage.local`。
- 网络请求只发送用户主动输入或主动选中的文本，不发送网页地址、全文或账号信息。
- 不使用未公开的 Google Translate 网页内部接口作为正式实现。

## 核心回归流程

1. 无选中文本打开弹窗，能手动输入英文并翻译。
2. 网页选中英文后点击扩展，输入框自动带入选区并翻译。
3. 单个英文单词显示中文翻译、音标、英式/美式发音按钮（接口提供时）、多个词性释义和例句；例句中的关键词需标红。
4. 中文输入切换为“中 → 英”后可翻译；交换按钮能反转方向并重新翻译。
5. 复制、播放、收藏、历史记录可用。
6. 缓存命中时不重复请求；网络错误、Key 错误和词典无结果有可行动提示。
7. Chrome 扩展管理页能加载且无 Manifest/Service Worker 错误。

## 完成定义

- 设计文档和实现计划已落盘。
- 核心 JS 通过语法检查，纯函数测试通过。
- `manifest.json` 可被 Chrome 加载。
- README 写清 API Key 配置、额度风险、权限和安装方法。
- `git status` 检查后没有把密钥、依赖目录或构建产物混入项目。
