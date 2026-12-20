# DeutschFlow A1 — Obsidian AI 转换指令模板（路径 A）

每学完课本的一个新章节，将该章的 **PDF 词汇/课文文本** 与你对应的 **Obsidian Markdown 习题笔记** 粘贴到大模型（ChatGPT / Gemini / Claude），附上以下指令即可直接生成可导入 App 的 JSON 文件（例如 `kapitel_04.json`）。

---

## 复制粘贴指令（Prompt）

```text
请将下面提供的德语 A1 课本章节内容和我的 Obsidian Markdown 笔记，转换为严格符合 DeutschFlow A1 Schema 1.0 的纯 JSON。

要求：
1. 只输出合法的纯 JSON（不要包含 ```json 代码块标记、不要添加解释文字）。
2. 根结构必须为：
   {
     "schemaVersion": "1.0",
     "chapters": [
       {
         "id": "ch04",
         "number": 4,
         "titleDe": "德语章节标题",
         "titleEn": "English Chapter Title",
         "level": "A1",
         "sourceNote": "Obsidian/Deutsch/Kapitel_04_Notes.md",
         "vocab": [],
         "cloze": [],
         "grammar": []
       }
     ]
   }
3. ID 命名规则（全局唯一）：
   - 单词：ch04_v01, ch04_v02, ...
   - 完形：ch04_c01, ch04_c02, ...
   - 语法：ch04_g01, ch04_g02, ...
   （后续更新同一章节时保持已有条目的 id 不变，这样不会丢失 3/3 掌握进度与做题记录。）
4. vocab 字段规范（服务于单词卡、3/3 SRS、盲听优先 Audio-First、冠词闪电战 Speed Article Drill 与跟读对比 Shadowing）：
   - 必填字段：id, article, word, plural, partOfSpeech, meaningEn, exampleDe, exampleEn, note。
   - article：名词单数填 "der" / "die" / "das"（供冠词闪电战筛选），仅复数名词填 "die (Pl.)"；动词/形容词/短语留空 ""。
   - word：切勿在 word 里重复写定冠词（例如 article 填 "der"，word 填 "Tisch"，不要填 "der Tisch"；article 填 "die (Pl.)"，word 填 "Leute"，不要填 "die Leute"），防止冠词闪电战泄露答案。
   - plural：可数名词填复数形式（如 "die Tische"）；不可数名词填 "nur Singular"；仅复数名词填 "nur Plural"；动词统一填完整 "ich ..., du ..., er ..." 变位（如 "ich komme, du kommst, er kommt"，可分离动词如 "ich stehe ... auf, du stehst ... auf, er steht ... auf"），以强化盲听区分词尾 -e / -st / -t；形容词/副词/短语留空 ""，不要重复填写 partOfSpeech。
   - 每个词汇均须提供自然口语化的 exampleDe 与 exampleEn（将自动进入单词卡背面与「Shadowing Lab」本地跟读对比），并优先收录易混发音（ie vs ei、变音 ä/ö/ü）。
   - note 保留我在 Obsidian 中写下的易错点或语法备注。
5. cloze 字段规范（服务于 Word Bank / Typing 双模式、大小写提示与 Shadowing）：
   - 必填字段：id, promptEn, sentenceParts, answers, wordBank, fullSentenceDe, explanationEn, explanationDe。
   - sentenceParts 的数组长度【必须】等于 answers 的数组长度 + 1；sentenceParts 内【不要】包含 "___"，并保留挖空前后的空格（如 ["Ich ", " aus Deutschland."]）。
   - wordBank 必须包含 answers 中的全部正确答案（严格区分大小写），并额外补充 2–3 个强干扰项（例如同一动词的不同人称变位或不同性/格冠词）。
   - answers 与 wordBank 请保留正确的德语名词首字母大写与句首大写（供 Typing 模式大小写提示判定）。
   - 必须填写完整句 fullSentenceDe（供判题朗读与 Shadowing Lab 跟读对比使用）。
6. grammar 字段规范（支持三种题型，公共必填字段：id, type, grammarTopic, questionEn, fullSentenceDe, explanationEn, explanationDe）：
   - mcq：另需 questionDe（用 ___ 标出挖空）、options（4 个选项）、correctIndex（0–3）。
   - conjugation：另需 infinitive, subject, questionDe（用 ___ 标出挖空）, answer（精确答案字符串）, options（4 个选项，且必须满足 options[correctIndex] === answer，以同时支持 Choices 与 Typing 双模式）, correctIndex（0–3）。
   - reorder：另需 tokens（打乱顺序且保留原标点符号的词块数组）、correctOrder（正确德语语序数组）；请省略 questionDe（或留空 ""），以免提前泄露答案。
   - 所有题型均必须填写干净完整的德语原句 fullSentenceDe，严禁残留 "___"、"/" 或 "..." 等占位符（尤其是包含多个挖空的多选题，如 "Wir treffen uns ___ Samstag ___ 14 Uhr." 的 fullSentenceDe 必须是 "Wir treffen uns am Samstag um 14 Uhr."）。
7. 语言与跨章节混刷规范（Cross-Chapter Mix）：
   - JSON 所有字段内容必须保持纯英德双语（*En 用英语，*De / word / plural / partOfSpeech 用德语，note 用英语或德语，不要在 JSON 值里夹杂中文或其他语言）。
   - 题目与提示（promptEn, questionEn, questionDe, explanationEn, explanationDe）须独立自包含，不要出现章节号或 "Kapitel 4" / "this chapter" 等字样，确保「Cross-Chapter Mix」隐藏章节号盲测时不泄露来源章节。
   - 优先把我在 Obsidian 笔记中标注的错题/难点转化为 cloze 和 grammar 题。

以下是本章节原始资料：
[在此粘贴 PDF 文本与 Obsidian Markdown 笔记]
```

---

## 导入步骤（iPhone / Windows）
1. 将大模型输出的 JSON 保存为 `kapitel_04.json`（或直接复制文本）。
2. 打开 DeutschFlow A1 → 点击底部 **Daten** → **Import Chapters**（也可在此点击 **Sample JSON** 查看最新标准样例，或点击 **Copy AI Prompt** 一键复制纯英文 Prompt）。
3. 选择 `.json` 文件（iCloud Drive / Obsidian 同步目录）或点 **Paste JSON** 粘贴 → **Validate & Import**。
4. 若提示字段错误，App 不会覆盖任何现有数据；按提示修正后重新导入即可；导入成功后会自动同步至 **Üben**（冠词闪电战 / 盲听优先 / Shadowing Lab）与 **Review → Cross-Chapter Mix**。
