# iirose 消息翻译插件（iirose-translate）

自动识别房间公屏里不同语言的消息，翻译成你选的母语，**译文显示在原消息框下面**。

> **作者**：[@Northseacaviar](https://github.com/Northseacaviar)

## 功能与行为口径

① 自动识别语种（中文/日文/韩文/俄文/阿拉伯文/泰文/印地文按文字判断，英法德西葡意越按常用词打分），**和母语相同就跳过**，只翻非母语 ② 译文以灰色小字 `译 …` 显示在原消息下方，原文一律不动 ③ 面板里选母语（14 种），换母语后已显示的消息会重翻 ④ 翻译源三选一：**MyMemory（默认，免费免 key）** / Google（免费，需能访问谷歌）/ 自配 OpenAI 兼容 LLM（填接口地址、API Key、模型） ⑤ 只影响自己屏幕，不向站内发任何消息 ⑥ 开关随时可关，关掉即移除全部译文 ⑦ 相同文本走缓存，不重复请求 ⑧ 翻译失败会显示原因，点那行可重试。

首版范围：**只翻房间公屏消息**（`.msgholderBox` 里的 `.msg` 行）；私聊、弹幕、信箱暂不翻。点播卡片行不翻。

## 安装：给朋友用（一行地址）

在 iirose 页面注入（终端里 `js -s` 开开关 → `js` 粘贴地址，`extJs` 支持空格分隔多个）：

```
https://cdn.jsdelivr.net/gh/Northseacaviar/iirose-translate/loader.js
```

loader 每次带时间戳取主脚本并挑最高版本，以后发新版刷新页面即最新。手机与电脑同一行地址。

注入成功后右下角出现蓝色「译」悬浮球（手机贴右边缘竖直居中），控制台打印 `[翻译] vX.Y.Z 已加载`。

## 使用

点悬浮球开面板：

- **启用翻译**：总开关
- **我的母语**：点一个语言按钮即切换
- **翻译源**：MyMemory / Google / 自配 LLM。选「自配 LLM」时填写接口地址（如 `https://api.deepseek.com/v1`）、API Key、模型名，点「保存 LLM 配置」。Key 只存在本机浏览器存储里，只发给所填的接口地址
- 底部两行状态：当前开关/母语/源，以及「已翻 · 跳过 · 失败 · 缓存命中 · 队列」计数

悬浮球和面板都能拖动，位置记在本机；拖不出页面。

控制台入口：`__IIROSE_TRANSLATE__.version`、`.setEnabled(true/false)`、`.setTarget('ja')`、`.setProvider('google')`、`.diagText()`、`._diag.rows()`。

## 自测

```
node tests/core.test.js          # 核心纯函数单测（语种识别、判据、三种接口的 URL/解析、配置、存储）
node tools/publish.js            # 把 src 同步到 release/ 与仓库根
# 交互自测：浏览器打开 tests/harness.html（假 DOM + 假 fetch，52 条）
```

## 已知边界

- MyMemory 匿名免费额度有限（按 IP 每天限量），用量大时会报「免费额度已用完」；可切 Google 或自配 LLM
- Google 接口在国内直连不通，需要能访问谷歌的网络
- 语种识别是本地启发式：只含汉字的日文可能被当成中文跳过；短拉丁词认不准语种时，母语是拉丁语系的不翻
- 首次加载会翻最近 50 条历史消息；不翻私聊与弹幕
- 站点 DOM 改版可能让识别失效，用 `__IIROSE_TRANSLATE__._diag.rows()` 看当前识别到的行

## 版本

| 版本 | 说明 |
|---|---|
| v0.1.1 | 切换母语/翻译源时改为从最新消息开始往旧的翻；面板界面语言跟随所选母语（14 种文案） |
| v0.1.0 | 首版：房间公屏自动翻译、母语选择、三翻译源、缓存与失败重试 |

## 署名

作者：[@Northseacaviar](https://github.com/Northseacaviar)
