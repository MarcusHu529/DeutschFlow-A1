# DeutschFlow A1

面向德语 A1 学习者的零后端、单文件移动优先 PWA（EN / DE 双语）。将 Obsidian Vault 中的课本章节与习题笔记转换为每日 10 分钟微学习会话。

A zero-backend, single-file mobile-first PWA (EN / DE bilingual) for German A1 learners, designed for 10-minute daily sessions with exact resume persistence and 3-mastery spaced repetition.

---

## ✨ 核心功能 / Features

- **断点续学与微学习计时器（Resume Engine）**：支持 5 / 10 / 15 分钟与无计时模式；每 5 秒、每次评分、切后台（`visibilitychange`）或点击 `Save & Exit` 时自动持久化到 `localStorage`。倒计时归零温和提醒，支持继续延长 5 分钟。
- **强制 3 次掌握 SRS 单词卡（3-Mastery SRS）**：
  - `der`（蓝）/ `die`（红）/ `das`（绿）/ `die (Pl.)`（灰）/ 动词形容词（紫）词性色标。
  - `Forgot` 重置为 `0/3` 并在当前会话 +2 题后插队复现；`Fuzzy` 不升阶（`2→1`）并在 +4 题后复现、`+4h` 再测；`Mastered` 需经过 `+12h → +2d → +7d` 三个独立时间窗口才达到 `3/3 Mastered`。
  - 当次会话因 `Forgot`/`Fuzzy` 插队复现的短期检测不会跳过独立时间窗口直接升阶。
- **iOS 原生德语发音（TTS）**：自动优选 `de-DE` 语音包（Anna / Helena / Martin / Sandy 等），支持 `1.0x` 常速与 `0.7x` 慢速朗读单词与例句。
- **小型完形填空（Mini Cloze）**：支持 `Word Bank` 点选与 `Typing` 拼写双模式切换，内置德语特殊字符栏（`ä ö ü ß Ä Ö Ü`），对名词大小写疏忽提供温和提示（`Check capitalization / Großschreibung beachten`）。
- **章节语法小测（Grammar Quiz）**：支持 `mcq`（单选）、`conjugation`（变位选择/拼写）、`reorder`（V2/V1/Satzklammer 词块重排）三种题型，附 EN/DE 双语解析。
- **专项训练页（Üben / Drills）**：
  - **der / die / das 冠词闪电战（Speed Article Drill）**：仅显示名词与复数，底部蓝/红/绿三键极速盲按连击（2.0s / 3.5s / 无计时），支持记录最高连击与错词重练，独立运行不覆盖当前 `In Progress` 会话。
  - **盲听优先模式（Audio-First Flashcard）**：单词卡顶部随时开关，开启后正面隐藏德语拼写并自动播放发音，强化词尾（`-e / -st / -t`）与 `ie/ei` 听辨。
  - **本地跟读对比（Shadowing 自检）**：调用浏览器 `MediaRecorder` 纯本地内存录音（不上传服务器），可在 `Üben` 跟读实验室、单词卡背面例句与完形填空完整句旁按住跟读并与德语 TTS 回放对比。
- **跨章节混刷模式（Review → Cross-Chapter Mix）**：多选多个章节（含导入章节）打散混考词汇/完形/语法，默认隐藏题目所属章节号，打破语境依赖。
- **Light / Dark 双主题 & 答题音效**：首页右上角与 `Daten` 页均可切换深浅色模式；选择题与完形填空内置 Web Audio API 答对/答错不同音效（可开关与试听）。
- **Obsidian 数据导入与备份（Data / Daten）**：严格 JSON Schema 校验（自动剥离重复冠词并补全缺失的 `fullSentenceDe`）、增量合并（保留同 `id` 的 SRS 进度）、导入后自动同步至 `Üben` 与跨章节混刷、存储用量监控、导出/复制备份、二次确认恢复。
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
  # 如已安装 pypdf 或 pymupdf，可附带 PDF：
  python3 scripts/obsidian_to_json.py path/to/kapitel_04.md --pdf path/to/kapitel_04.pdf -o kapitel_04.json
  ```
- 参考模板：[sample-chapters/kapitel_01_03_starter.json](sample-chapters/kapitel_01_03_starter.json)

---

## 🧪 运行测试 / Tests

```bash
node --test tests/engine.test.mjs
python3 tests/obsidian_to_json.test.py -v
```
