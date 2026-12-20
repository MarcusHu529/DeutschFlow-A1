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
   （后续更新同一章节时保持已有条目的 id 不变，这样不会丢失 3/3 掌握进度。）
4. vocab 字段规范（同时服务于单词卡、盲听优先、冠词闪电战与跟读对比）：
   - article：名词单数填 "der" / "die" / "das"，仅复数名词填 "die (Pl.)"；动词/形容词/短语留空 ""。
   - word：不要在 word 里重复写定冠词（例如 article 填 "der"，word 填 "Tisch"，切勿填 "der Tisch"），以便冠词闪电战不泄露答案。
   - plural：名词填写复数形式（如 "die Tische"），动词可填常见人称变位（如 "ich komme, du kommst, er kommt"）以强化盲听区分词尾 -e / -st / -t。
   - 必填字段：id, article, word, plural, partOfSpeech, meaningEn, exampleDe, exampleEn, note。
   - 每个词汇尽量提供自然口语化的 exampleDe 与 exampleEn（将自动进入「本地跟读对比 Shadowing Lab」），并优先收录易混发音（ie vs ei、变音 ä/ö/ü）。
   - note 保留我在 Obsidian 中写下的易错点或语法备注。
5. cloze 字段规范：
   - 必填字段：id, promptEn, sentenceParts, answers, wordBank, fullSentenceDe, explanationEn, explanationDe。
   - sentenceParts 的数组长度【必须】等于 answers 的数组长度 + 1。
   - wordBank 必须包含 answers 中的全部正确答案，并额外补充 2–3 个强干扰项（例如同一动词的不同人称变位或不同性/格冠词）。
   - 必须填写完整句 fullSentenceDe（供判题朗读与 Shadowing 跟读对比使用）。
6. grammar 字段规范（支持三种题型，均建议补全 fullSentenceDe 供跟读对比与跨章节混刷使用）：
   - mcq：id, type="mcq", grammarTopic, questionDe, questionEn, options (4项), correctIndex (0-3), fullSentenceDe, explanationEn, explanationDe。
   - conjugation：id, type="conjugation", grammarTopic, infinitive, subject, questionDe, questionEn, answer, options, correctIndex, fullSentenceDe, explanationEn, explanationDe。
   - reorder：id, type="reorder", grammarTopic, questionEn, tokens (打乱顺序的词块), correctOrder (正确语序), fullSentenceDe, explanationEn, explanationDe。
7. 优先把我在 Obsidian 笔记中标注的错题/难点转化为 cloze 和 grammar 题，所有解析必须同时提供英语 (explanationEn) 和德语 (explanationDe)。

以下是本章节原始资料：
[在此粘贴 PDF 文本与 Obsidian Markdown 笔记]
```

---

## 导入步骤（iPhone / Windows）
1. 将大模型输出的 JSON 保存为 `kapitel_04.json`（或直接复制文本）。
2. 打开 DeutschFlow A1 → 点击底部 **Daten** → **Import Chapters**。
3. 选择 `.json` 文件（iCloud Drive / Obsidian 同步目录）或点 **Paste JSON** 粘贴 → **Validate & Import**。
4. 若提示字段错误，App 不会覆盖任何现有数据；按提示修正后重新导入即可。
