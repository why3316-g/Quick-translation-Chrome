# 本地 IPA 数据

`english-ipa.json` 是扩展最终发布的数据资源，按英文词映射到 `[美式 IPA, 英式 IPA]`，空字符串表示该地区未收录。保留源词表读音，少量经核验的词条修订记录在 `verified-pronunciations.json` 并附参考链接；review/please 已对照 Cambridge 的发音页面核验。仅在本机查表，不发送输入内容。

来源：[open-dict-data/ipa-dict](https://github.com/open-dict-data/ipa-dict) 的 en_US（General American）和 en_UK（Received Pronunciation）词表，MIT 许可证见 `IPA-DICT-LICENSE.txt`。上游通过人工与半自动方式编纂，音标记法可能与其他词典略有差异，也不保证收录每个生僻词或短语。

`ipa-source.json` 记录源链接、下载时间、条目数和 SHA-256。维护时运行 `node tools/import-pronunciations.cjs` 更新，随后验证元数据和方向显示；不要在插件运行时执行导入。
