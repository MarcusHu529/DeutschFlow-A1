# DeutschFlow A1

面向德语 A1 学习者的零后端、单文件移动优先 PWA（EN / DE 双语）。将 Obsidian Vault 中的课本章节与习题笔记转换为每日 10 分钟微学习会话。

A zero-backend, single-file mobile-first PWA (EN / DE bilingual) for German A1 learners, designed for 10-minute daily sessions with exact resume persistence and 3-mastery spaced repetition.

---

## ✨ 核心功能 / Features

- **断点续学与微学习计时器（Resume Engine）**：支持 5 / 10 / 15 分钟与无计时模式；每 5 秒、每次评分、切后台（`visibilitychange`）或点击 `Save & Exit` 时自动持久化到 `localStorage`。倒计时归零温和提醒，支持继续延长 5 分钟；已有 `In Progress` 会话时开始新学习会弹窗确认是否覆盖。
- **强制 3 次掌握 SRS 单词卡（3-Mastery SRS）**：
  - `der`（蓝）/ `die`（红）/ `das`（绿）/ `die (Pl.)`（灰）/ 非名词（中性灰/紫）词性色标。
  - 极简三键评分：仅显示 **`Forgot`** / **`Fuzzy`** / **`Mastered`**，评分后不弹出 Toast 打断心流。
  - `Forgot` 重置为 `0/3` 并在当前会话 +2 题后插队复现；`Fuzzy` 不升阶（`2→1`）并在 +4 题后复现、`+4h` 再测；`Mastered` 需经过 `+12h → +2d → +7d` 三个独立时间窗口才达到 `3/3 Mastered`。
  - 当次会话因 `Forgot`/`Fuzzy` 插队复现的短期检测不会跳过独立时间窗口直接升阶。
- **iOS 原生德语发音（TTS）**：自动优选 `de-DE` 语音包（Anna / Helena / Martin / Sandy 等），支持 `1.0x` 常速与 `0.7x` 慢速朗读单词与例句。
- **小型完形填空（Mini Cloze）**：支持 `Word Bank` 点选与 `Typing` 拼写双模式切换，内置德语特殊字符栏（`ä ö ü ß Ä Ö Ü`），对名词大小写疏忽提供温和提示（`Check capitalization / Großschreibung beachten`）。
- **章节语法小测（Grammar Quiz）**：支持 `mcq`（单选）、`conjugation`（变位选择/拼写）、`reorder`（V2/V1/Satzklammer 词块重排）三种题型，附 EN/DE 双语解析。
- **专项训练页（Üben / Drills）**：
  - **der / die / das 冠词闪电战（Artikel-Sprint）**：仅显示名词与复数，底部蓝/红/绿三键极速盲按连击（2.0s / 3.5s / 无计时），支持记录最高连击与错词重练；**选错或超时会自动通过 SRS 写入全局复习队列（`Due Now` / `Hard & Mistakes` / `Lapsed`）**，答对不跳过独立时间窗口。
  - **盲听优先模式（Audio-First Flashcard）**：作为独立会话模式（`audio-first`）运行，不与跨章节混刷进度混淆；单词卡顶部随时开关，开启后正面隐藏德语拼写并自动播放发音，强化词尾（`-e / -st / -t`）与 `ie/ei` 听辨。
  - **本地跟读对比（Shadowing 自检）**：调用浏览器 `MediaRecorder` 纯本地内存录音（不上传服务器），可在 `Üben` 跟读实验室、单词卡背面例句与完形填空完整句旁按住跟读并与德语 TTS 回放对比。
- **复习中心与跨章节混刷（Review）**：
  - **Vocabulary 实时搜索**：苹果风搜索框（`font-size: 16px` 防手机聚焦放大），支持按德语单词、冠词组合（如 `der name`）、英语释义、复数、例句、笔记、章节号（如 `Ch 2`）以及变音折算（`fruhstuck` / `Fruehstueck` → `Frühstück`，`heissen` → `heißen`）实时检索，并可与 `All / Due / Learning / 3/3 Mastered / Lapsed` 状态标签叠加筛选。
  - **Cross-Chapter Mix（跨章节混刷）**：多选多个章节（含导入章节）打散混考词汇/完形/语法，默认隐藏题目所属章节号，打破语境依赖。
- **Apple iOS 18 风格 UI、Light / OLED Dark 双主题 & 答题音效**：纯 EN/DE 双语界面（`index.html` 零中文字符）、线性 SVG 图标、隐藏全局滚动条、移动端防双击/聚焦缩放；首页右上角与 `Daten` 页均可切换浅色与纯黑 OLED 深色模式；选择题与完形填空内置 Web Audio API 答对/答错不同音效（可开关与试听）。
- **Obsidian 数据导入与备份（Data / Daten）**：严格 Schema 1.0 JSON 校验（自动剥离单数与 `die (Pl.)` 重复冠词、智能推导多空句 `fullSentenceDe` 并过滤残缺占位符）、增量合并（保留同 `id` 的 SRS 进度）、配套完整 AI Prompt 与样例 JSON、导入后自动同步至 `Üben` 与跨章节混刷、存储用量监控、导出/复制备份、二次确认恢复。
- **离线 PWA**：包含 `manifest.webmanifest`、`sw.js` 与高分辨率 iOS 图标；`index.html` 本身也内嵌了 `apple-touch-icon`，可单独作为单文件运行。

---

## 📱 部署与 iPhone 安装 / Deploy & Install

### 方案 1：GitHub Pages（推荐）
1. 在仓库 **Settings → Pages** 中将 **Source** 设为 `Deploy from a branch`，选择 `main` 分支与 `/ (root)` 目录。
2. 等待构建完成即可获得 HTTPS 访问地址（如 `https://<username>.github.io/DeutschFlow-A1/`）。

### 方案 2：Cloudflare Pages / Netlify Drop
直接连接本仓库或拖拽包含 `index.html` 的目录即可获得 HTTPS 静态托管链接。

### 在 iPhone 上安装为全屏 App
1. 使用 **iPhone Safari** 打开上述 HTTPS 链接。
2. 点击底部 **分享（Share）→ 添加到主屏幕（Add to Home Screen）**。
3. 从主屏幕图标启动即可全屏运行，并降低 iOS Safari 自动清理 `localStorage` 的风险。

> 建议每周在 **Daten** 页面点击一次 **Export Backup**，将 `deutschflow-backup-YYYY-MM-DD.json` 存回 iCloud / Obsidian Vault。

---

## 🗂️ Obsidian 到 App 数据流 / Obsidian Workflow

- **路径 A（AI 零代码）**：复制 [docs/obsidian_prompt_template.md](docs/obsidian_prompt_template.md) 中的指令（或在 App 内 **Daten → Copy AI Prompt** 一键复制），配合章节 PDF 文本与笔记生成 JSON 并导入。
- **路径 B（Python 脚本）**：
  ```bash
  python3 scripts/obsidian_to_json.py path/to/kapitel_04.md -o kapitel_04.json
  # 可选附带 PDF 仅用于校验提取字数并写入 sourceNote，PDF 自动解析请使用上方路径 A AI Prompt：
  python3 scripts/obsidian_to_json.py path/to/kapitel_04.md --pdf path/to/kapitel_04.pdf -o kapitel_04.json
  ```
- 参考模板：[sample-chapters/kapitel_01_03_starter.json](sample-chapters/kapitel_01_03_starter.json)

---

## 📝 迭代更新记录 / Changelog

### 迭代 8（2026-12-22 · `1115c98`）— 沉浸滑动体验、词汇搜索与冠词闪电战联动复习
- **隐藏全局滚动条**：通过 `scrollbar-width: none`、`-ms-overflow-style: none` 与 `::-webkit-scrollbar { display: none; }` 隐藏桌面与移动端右侧滚动条，保持正常滚轮/触控滑动。
- **极简记忆度评分卡**：去掉单词卡背面评分按钮的德语副标题与间隔/进度文案，仅保留 **`Forgot`** / **`Fuzzy`** / **`Mastered`**。
- **移除评分弹窗提醒**：删除 `handleVocabRating` 内的 Toast 提示（达成 `3/3 Mastered` 及 `Forgot`/`Fuzzy` 重排提示），评分后直接平滑切卡，保留插队与统计逻辑。
- **Vocabulary 实时搜索**：在 `Review → Vocabulary` 新增苹果风搜索框（带放大镜与清空 `×` 按钮、`font-size: 16px`），支持德语单词、冠词组合、英语释义、复数、例句、笔记、章节号及变音折算（`fruhstuck` / `Fruehstueck` → `Frühstück`，`heissen` → `heißen`），可与状态筛选标签叠加。
- **Artikel-Sprint 错词同步复习**：新增 `SRS.recordArticleDrillMiss`，冠词闪电战选错或超时立即重置该词为 `masteryCount: 0`、`lapseCount + 1`、`status: 'learning'`、`nextReviewAt: now`，同步进入 `Due Now`、`Hard & Mistakes` 及 `Lapsed` 复习队列，并在结算页增加提示（答对不跳过独立时间窗口）。
- **测试**：新增隐藏滚动条 / 极简评分卡 / 无评分 Toast、`filterVocabularyEntries` 与 `recordArticleDrillMiss` 单元测试。

### 迭代 7（2026-12-20 · `223bdd1`）— 样例 JSON、AI Prompt 与多空句推导全功能对齐
- **补全样例与内置章节**：为 `sample-chapters/kapitel_01_03_starter.json` 与内置 `BUILTIN_CHAPTERS` 的全部 12 道 `mcq` / `conjugation` 语法题补齐干净完整的 `fullSentenceDe`（消除多空题错误拼接）；清空形容词重复的 `plural` 字段；统一动词 `ich / du / er` 变位提示。
- **多空句推导与前缀剥离**：在前端校验/Shadowing 及 `scripts/obsidian_to_json.py` 中新增按 `/`、`...`、`…` 拆分的多空句推导逻辑，过滤残缺占位符句子；新增 `article: "die (Pl.)"` 误写 `"die "` 前缀的自动剥离。
- **AI Prompt 全面升级**：同步更新 App 内纯英文 `OBSIDIAN_PROMPT_TEMPLATE` 与 [docs/obsidian_prompt_template.md](docs/obsidian_prompt_template.md)，补全 `vocab.plural`、`cloze.sentenceParts`、双模式 `conjugation`、`reorder` 去泄题、无占位符 `fullSentenceDe`、纯 EN/DE 语言及盲测无章节号约束。
- **测试**：新增样例与内置章节一致性/质量不变量检查、多空句推导与 `die (Pl.)` 剥离测试，并强化 AI Prompt 关键字段覆盖断言。

### 迭代 6（2026-12-20 · `e9061fe`）— Apple iOS 18 / SwiftUI 视觉重塑
- **双模式色彩体系**：浅色采用 iOS 18 分组背景（`#F2F2F7`）、纯白圆角卡片与 `#007AFF` 主色；深色升级为纯黑 OLED（`#000000` / `#1C1C1E` / `#2C2C2E` / `#0A84FF`）并配顶部细高光描边；同步 `manifest.webmanifest` 与动态 `<meta name="theme-color">`。
- **核心组件焕新**：重做通透微渐变 Resume 卡片、Apple Health 一体化三栏统计卡、毛玻璃底部导航栏（移除选中态方框底色）、iOS 分段控件与自定义下拉箭头、大标题（Large Title）及 Inset Grouped List 弹窗列表。
- **细节与图标**：Toast 移至底部导航栏上方避免遮挡标题；将界面内原始 Emoji 全部替换为极简线性 SVG 图标。

### 迭代 5（2026-12-20 · `4ae3a1a`）— 纯英德双语界面、盲听模式独立化与移动端防缩放
- **纯 EN/DE 双语**：清理 `index.html` 中残留的中文界面文案，并通过单元测试保障零 CJK 字符。
- **独立 `audio-first` 会话模式**：将盲听优先训练与 `cross-mix` 状态彻底分离，避免保存的 `In Progress` 进度显示混淆。
- **移动端防误触缩放**：配置 `maximum-scale=1.0, user-scalable=no`、全局 `touch-action: manipulation`、输入框 `font-size: 16px` 以及 `dblclick` / `gesturestart` 拦截。

### 迭代 4（2026-12-20 · `cfb22f0`）— 新增 Üben 专项训练页与跨章节混刷模式
- **新增第 4 标签页 `Üben`**：
  - **der / die / das 冠词闪电战（Speed Article Drill）**：纯名词与复数 + 底部蓝/红/绿三键盲按连击（2.0s / 3.5s / 无计时），记录最高连击与错词重练，独立运行不覆盖当前 `In Progress` 会话。
  - **盲听优先模式（Audio-First Flashcard）**：单词卡顶部开关，正面隐藏拼写并自动播放发音。
  - **本地跟读对比（Shadowing）**：调用浏览器 `MediaRecorder` 纯本地内存录音，覆盖 `Üben` 跟读实验室、单词卡背面例句与完形填空完整句。
- **Review 跨章节混刷（Cross-Chapter Mix）**：新增多选章节勾选框（支持导入章节），打散混考词汇/完形/语法并默认隐藏题目所属章节号。
- **导入与工具链同步**：升级前端 JSON 规范化（剥离单数重复冠词、补全缺失 `fullSentenceDe`）、AI Prompt、Python 脚本与 `README.md`。

### 迭代 3（2026-12-20 · `2391846`）— 图标修复、深浅色主题与答题音效
- **修复 App 图标**：修复 `scripts/generate_icons.py` 中字母 `D` 左侧多余圆弧，重新生成 `icons/*.png` 并更新 `index.html` 内嵌 `apple-touch-icon`。
- **Light / Dark 主题切换**：在首页右上角与 `Daten` 页新增深浅色模式开关，支持持久化与备份。
- **离线答题音效**：基于 Web Audio API 新增选择题与完形填空答对（上行正弦和弦）与答错（下行三角波）音效，并支持开关与试听。

### 迭代 2（2026-12-20 · `26d9225`）— 弹窗防闪烁、评分标签统一与未完成进度保护
- **消除弹窗切换闪烁**：选择章节后切换学习时长时改为原地更新 DOM，避免整窗重绘。
- **统一评分标签标准**：将单词卡三档评分按钮副标题统一为 `<mastery>/3 · <interval>` 格式（后于迭代 8 精简为纯标题）。
- **未完成进度保护**：存在 `In Progress` 学习会话时，发起新学习前增加确认弹窗提示。
- **修复标签重复**：修正 Resume Banner 中重复的 `"Grammar · Grammatik · Grammar"` 文案。

### 迭代 1 / MVP（2026-12-20 · `ed374c3`）— 初始单文件 PWA 发布
- **零后端单文件离线 PWA**：构建 `index.html`、`manifest.webmanifest`、`sw.js`、`icons/*.png` 与 `scripts/generate_icons.py`。
- **核心学习引擎**：实现 10 分钟微学习会话计时与精确断点续学、强制 3 次独立掌握 SRS 单词卡、iOS 原生德语 TTS（1.0x / 0.7x）、Mini Cloze（Word Bank / Typing + 德语变音栏 + 大小写提示）与 Grammar Quiz（MCQ / 变位 / 语序重排）。
- **Obsidian 数据工作流与测试**：交付 Schema 1.0 严格校验导入/备份恢复、内置 Kapitel 1–3、`sample-chapters/kapitel_01_03_starter.json`、`docs/obsidian_prompt_template.md`、`scripts/obsidian_to_json.py` 以及 JS/Python 单元测试框架。

---

## 🧪 运行测试 / Tests

当前覆盖 **43 项 JS 单元测试**与 **8 项 Python 转换脚本测试**：

```bash
node --test tests/engine.test.mjs
python3 tests/obsidian_to_json.test.py -v
```
