#!/usr/bin/env python3
"""Convert structured Obsidian Markdown notes (and optional PDF text) into
DeutschFlow A1 Schema 1.0 JSON (Workflow Path B).

Example Markdown format:
    ## Kapitel 4: Meine Wohnung | My Apartment
    source: Obsidian/Deutsch/Kapitel_04_Notes.md

    ### Vokabeln
    - der Tisch (die Tische) - table | Der Tisch ist groß. | The table is big. | Maskulin
    - die Küche (die Küchen) - kitchen | Die Küche ist hell. | The kitchen is bright.
    - wohnen (ich wohne, du wohnst) - to live | Ich wohne hier. | I live here.

    ### Cloze
    - prompt: Complete the sentence:
      sentence: Ich ___ in Berlin und ___ Deutsch.
      answers: wohne, lerne
      bank: wohne, wohnst, lerne, lernst
      en: Use -e ending with ich.
      de: Bei ich endet das Verb auf -e.

    ### Grammar
    - type: mcq
      topic: Artikel
      q_de: ___ Tisch ist groß.
      q_en: Choose the article for Tisch:
      options: Der | Die | Das | Den
      correct: 0
      en: Tisch is masculine (der).
      de: Tisch ist maskulin (der).

    - type: conjugation
      topic: Verbkonjugation: wohnen
      infinitive: wohnen
      subject: du
      q_de: Wo ___ du?
      q_en: Conjugate wohnen for du:
      answer: wohnst
      options: wohne | wohnst | wohnt | wohnen
      correct: 1
      en: Second-person singular takes -st.
      de: Bei du bekommt das Verb -st.

    - type: reorder
      topic: Wortstellung (V2)
      q_en: Build: Today I live in Berlin.
      tokens: Berlin. | wohne | Heute | in | ich
      order: Heute | wohne | ich | in | Berlin.
      en: Verb stays in position 2.
      de: Das Verb steht auf Position 2.
"""

from __future__ import annotations

import argparse
from collections import Counter
import json
import re
import sys
from pathlib import Path
from typing import Any, Dict, List, Optional, Tuple

ALLOWED_ARTICLES = {"", "der", "die", "das", "die (Pl.)"}
ALLOWED_GRAMMAR_TYPES = {"mcq", "conjugation", "reorder"}

CHAPTER_RE = re.compile(r"^##\s+Kapitel\s+(\d+)\s*[:\-–—]?\s*(.+?)\s*$")
SECTION_RE = re.compile(r"^###\s+(.+?)\s*$")
VOCAB_RE = re.compile(
    r"^(?:(die\s+\(Pl\.\)|der|die|das)\s+)?([^(|]+?)(?:\s*\(([^)]*)\))?\s+[-–—]\s+([^|]+?)(?:\s*\|\s*(.*))?$",
    re.UNICODE,
)


def split_pipe(text: str) -> List[str]:
    return [part.strip() for part in text.split("|")]


def split_csv(text: str) -> List[str]:
    return [part.strip() for part in text.split(",") if part.strip()]


def parse_kv_line(line: str) -> Optional[Tuple[str, str]]:
    match = re.match(r"^([a-zA-Z_]+)\s*:\s*(.*)$", line.strip())
    if not match:
        return None
    return match.group(1).lower(), match.group(2).strip()


def extract_pdf_text(pdf_path: Path) -> str:
    """Optional PDF extraction using pypdf or pymupdf if available."""
    try:
        import pypdf  # type: ignore

        reader = pypdf.PdfReader(str(pdf_path))
        return "\n".join(page.extract_text() or "" for page in reader.pages)
    except ImportError:
        pass
    try:
        import fitz  # type: ignore

        doc = fitz.open(str(pdf_path))
        return "\n".join(page.get_text() for page in doc)
    except ImportError as exc:
        raise RuntimeError(
            "PDF extraction requires 'pypdf' or 'pymupdf'. Install one or pass Markdown only."
        ) from exc


def _build_cloze_item(ch_prefix: str, idx: int, fields: Dict[str, str]) -> Dict[str, Any]:
    raw_sentence = fields.get("sentence", "")
    if not raw_sentence:
        raise ValueError(f"{ch_prefix} cloze #{idx}: missing 'sentence:' field.")
    sentence_parts = raw_sentence.split("___")
    answers = split_csv(fields.get("answers", ""))
    if not answers:
        raise ValueError(f"{ch_prefix} cloze #{idx}: missing 'answers:' field.")
    if len(sentence_parts) != len(answers) + 1:
        raise ValueError(
            f"{ch_prefix} cloze #{idx}: sentenceParts length ({len(sentence_parts)}) "
            f"must equal answers length + 1 ({len(answers) + 1})."
        )
    bank = split_csv(fields.get("bank", "")) or list(answers)
    answer_counts = Counter(answers)
    bank_counts = Counter(bank)
    for ans, needed in answer_counts.items():
        found = bank_counts.get(ans, 0)
        if found < needed:
            raise ValueError(
                f"{ch_prefix} cloze #{idx}: wordBank missing expected answer '{ans}' "
                f"(needed {needed}, found {found})."
            )
    # Assemble full sentence if not explicitly provided
    if fields.get("full"):
        full_sentence = fields["full"]
    else:
        pieces: List[str] = []
        for i, part in enumerate(sentence_parts):
            pieces.append(part)
            if i < len(answers):
                pieces.append(answers[i])
        full_sentence = "".join(pieces)

    return {
        "id": fields.get("id") or f"{ch_prefix}_c{idx:02d}",
        "promptEn": fields.get("prompt") or "Complete the sentence:",
        "sentenceParts": sentence_parts,
        "answers": answers,
        "wordBank": bank,
        "fullSentenceDe": full_sentence,
        "explanationEn": fields.get("en", ""),
        "explanationDe": fields.get("de", ""),
    }


def _derive_grammar_full_sentence(question_de: str, fill: str) -> str:
    if not question_de or not fill or "___" not in question_de:
        return ""
    blank_count = question_de.count("___")
    if blank_count == 1:
        out = question_de.replace("___", fill, 1).strip()
        return "" if "___" in out else out
    parts = [p.strip() for p in re.split(r"\s*(?:/|\.\.\.|…)\s*", fill) if p.strip()]
    if len(parts) != blank_count:
        return ""
    out = question_de
    for part in parts:
        out = out.replace("___", part, 1)
    out = out.strip()
    return "" if "___" in out else out


def _build_grammar_item(ch_prefix: str, idx: int, fields: Dict[str, str]) -> Dict[str, Any]:
    g_type = fields.get("type", "").lower()
    if g_type not in ALLOWED_GRAMMAR_TYPES:
        raise ValueError(f"{ch_prefix} grammar #{idx}: invalid type '{g_type}'.")

    item: Dict[str, Any] = {
        "id": fields.get("id") or f"{ch_prefix}_g{idx:02d}",
        "type": g_type,
        "grammarTopic": fields.get("topic") or "Grammatik",
        "questionDe": fields.get("q_de", ""),
        "questionEn": fields.get("q_en", ""),
        "explanationEn": fields.get("en", ""),
        "explanationDe": fields.get("de", ""),
    }

    if g_type == "mcq":
        options = split_pipe(fields.get("options", ""))
        if len(options) < 2:
            raise ValueError(f"{ch_prefix} grammar #{idx}: mcq requires at least 2 options.")
        correct = int(fields.get("correct", "-1"))
        if correct < 0 or correct >= len(options):
            raise ValueError(f"{ch_prefix} grammar #{idx}: correct index {correct} out of bounds.")
        item["options"] = options
        item["correctIndex"] = correct
        if fields.get("full"):
            item["fullSentenceDe"] = fields["full"]
        else:
            derived = _derive_grammar_full_sentence(item["questionDe"], options[correct])
            if derived:
                item["fullSentenceDe"] = derived
    elif g_type == "conjugation":
        item["infinitive"] = fields.get("infinitive", "")
        item["subject"] = fields.get("subject", "")
        if fields.get("answer"):
            item["answer"] = fields["answer"]
        if fields.get("options"):
            options = split_pipe(fields["options"])
            if len(options) < 2:
                raise ValueError(f"{ch_prefix} grammar #{idx}: conjugation options must have at least 2 entries.")
            correct_raw = fields.get("correct")
            if correct_raw is None or not str(correct_raw).strip():
                raise ValueError(f"{ch_prefix} grammar #{idx}: conjugation with options requires 'correct' index.")
            correct = int(correct_raw)
            if correct < 0 or correct >= len(options):
                raise ValueError(f"{ch_prefix} grammar #{idx}: correct index {correct} out of bounds.")
            if "answer" in item and options[correct].strip() != item["answer"].strip():
                raise ValueError(
                    f"{ch_prefix} grammar #{idx}: options[{correct}] ('{options[correct]}') "
                    f"does not match answer ('{item['answer']}')."
                )
            item["options"] = options
            item["correctIndex"] = correct
        if "answer" not in item and "options" not in item:
            raise ValueError(f"{ch_prefix} grammar #{idx}: conjugation requires 'answer' or 'options'.")
        if fields.get("full"):
            item["fullSentenceDe"] = fields["full"]
        else:
            fill = item.get("answer") or (
                item["options"][item["correctIndex"]] if "options" in item else ""
            )
            derived = _derive_grammar_full_sentence(item["questionDe"], fill)
            if derived:
                item["fullSentenceDe"] = derived
    elif g_type == "reorder":
        tokens = split_pipe(fields.get("tokens", ""))
        order = split_pipe(fields.get("order", ""))
        if len(tokens) < 2 or len(tokens) != len(order):
            raise ValueError(f"{ch_prefix} grammar #{idx}: reorder tokens and order lengths must match (>=2).")
        if sorted(t.strip() for t in tokens) != sorted(o.strip() for o in order):
            raise ValueError(f"{ch_prefix} grammar #{idx}: reorder tokens and order must contain the exact same tokens.")
        item["tokens"] = tokens
        item["correctOrder"] = order
        item["fullSentenceDe"] = fields.get("full") or " ".join(order)

    return item


def parse_markdown(md_text: str, source_note: str = "") -> List[Dict[str, Any]]:
    chapters: List[Dict[str, Any]] = []
    current_chapter: Optional[Dict[str, Any]] = None
    section: Optional[str] = None
    pending_kind: Optional[str] = None
    pending_fields: Dict[str, str] = {}

    def flush_pending() -> None:
        nonlocal pending_kind, pending_fields
        if not current_chapter or not pending_kind or not pending_fields:
            pending_kind = None
            pending_fields = {}
            return
        ch_prefix = current_chapter["id"]
        if pending_kind == "cloze":
            idx = len(current_chapter["cloze"]) + 1
            current_chapter["cloze"].append(_build_cloze_item(ch_prefix, idx, pending_fields))
        elif pending_kind == "grammar":
            idx = len(current_chapter["grammar"]) + 1
            current_chapter["grammar"].append(_build_grammar_item(ch_prefix, idx, pending_fields))
        pending_kind = None
        pending_fields = {}

    for raw_line in md_text.splitlines():
        line = raw_line.rstrip()
        stripped = line.strip()
        if not stripped:
            continue

        ch_match = CHAPTER_RE.match(stripped)
        if ch_match:
            flush_pending()
            num = int(ch_match.group(1))
            titles = split_pipe(ch_match.group(2))
            title_de = titles[0]
            title_en = titles[1] if len(titles) > 1 else titles[0]
            ch_id = f"ch{num:02d}"
            current_chapter = {
                "id": ch_id,
                "number": num,
                "titleDe": title_de,
                "titleEn": title_en,
                "level": "A1",
                "sourceNote": source_note,
                "vocab": [],
                "cloze": [],
                "grammar": [],
            }
            chapters.append(current_chapter)
            section = None
            continue

        if current_chapter is None:
            continue

        sec_match = SECTION_RE.match(stripped)
        if sec_match:
            flush_pending()
            heading = sec_match.group(1).lower()
            if "vokabel" in heading or "vocab" in heading:
                section = "vocab"
            elif "cloze" in heading or "lücken" in heading:
                section = "cloze"
            elif "gramm" in heading:
                section = "grammar"
            else:
                section = None
            continue

        if section is None:
            kv = parse_kv_line(stripped)
            if kv and kv[0] == "source":
                current_chapter["sourceNote"] = kv[1]
            continue

        if section == "vocab" and stripped.startswith("- "):
            body = stripped[2:].strip()
            vm = VOCAB_RE.match(body)
            if not vm:
                raise ValueError(f"{current_chapter['id']} vocab line could not be parsed: {body}")
            article = (vm.group(1) or "").strip()
            if article:
                article = re.sub(r"\s+", " ", article)
            word = vm.group(2).strip()
            prefix_article = "die" if article == "die (Pl.)" else article
            if prefix_article in ("der", "die", "das"):
                word = re.sub(
                    rf"^{re.escape(prefix_article)}\s+", "", word, flags=re.IGNORECASE
                ).strip()
            plural_or_forms = (vm.group(3) or "").strip()
            meaning_en = vm.group(4).strip()
            tail = split_pipe(vm.group(5)) if vm.group(5) else []
            example_de = tail[0] if len(tail) > 0 else ""
            example_en = tail[1] if len(tail) > 1 else ""
            note = tail[2] if len(tail) > 2 else ""

            v_idx = len(current_chapter["vocab"]) + 1
            current_chapter["vocab"].append(
                {
                    "id": f"{current_chapter['id']}_v{v_idx:02d}",
                    "article": article,
                    "word": word,
                    "plural": plural_or_forms,
                    "partOfSpeech": "Nomen" if article else "Verb / Phrase",
                    "meaningEn": meaning_en,
                    "exampleDe": example_de,
                    "exampleEn": example_en,
                    "note": note,
                }
            )
            continue

        if section in ("cloze", "grammar"):
            if stripped.startswith("- "):
                flush_pending()
                pending_kind = section
                kv = parse_kv_line(stripped[2:])
                if kv:
                    pending_fields[kv[0]] = kv[1]
            else:
                kv = parse_kv_line(stripped)
                if kv and pending_kind == section:
                    pending_fields[kv[0]] = kv[1]

    flush_pending()
    return chapters


def validate_chapters(chapters: List[Dict[str, Any]]) -> List[str]:
    errors: List[str] = []
    if not chapters:
        return ["No chapters found. Expected headings like '## Kapitel 4: Title DE | Title EN'."]

    seen_chapter_ids = set()
    seen_item_ids = set()

    for c_idx, ch in enumerate(chapters):
        cid = ch.get("id", "")
        if not cid:
            errors.append(f"chapters[{c_idx}]: missing id")
        elif cid in seen_chapter_ids:
            errors.append(f"chapters[{c_idx}]: duplicate chapter id '{cid}'")
        else:
            seen_chapter_ids.add(cid)

        for v_idx, v in enumerate(ch.get("vocab", [])):
            vid = v.get("id", "")
            if vid in seen_item_ids:
                errors.append(f"{cid}.vocab[{v_idx}]: duplicate id '{vid}'")
            seen_item_ids.add(vid)
            if v.get("article", "") not in ALLOWED_ARTICLES:
                errors.append(f"{cid}.vocab[{v_idx}]: invalid article '{v.get('article')}'")
            if not str(v.get("word", "")).strip():
                errors.append(f"{cid}.vocab[{v_idx}]: missing word")
            if not str(v.get("meaningEn", "")).strip():
                errors.append(f"{cid}.vocab[{v_idx}]: missing meaningEn")

        for cl_idx, cl in enumerate(ch.get("cloze", [])):
            clid = cl.get("id", "")
            if clid in seen_item_ids:
                errors.append(f"{cid}.cloze[{cl_idx}]: duplicate id '{clid}'")
            seen_item_ids.add(clid)
            parts = cl.get("sentenceParts", [])
            ans = cl.get("answers", [])
            if not ans or any(not str(a).strip() for a in ans):
                errors.append(f"{cid}.cloze[{cl_idx}]: answers must be a non-empty list of non-empty strings")
            if len(parts) != len(ans) + 1:
                errors.append(
                    f"{cid}.cloze[{cl_idx}]: sentenceParts ({len(parts)}) != answers + 1 ({len(ans) + 1})"
                )
            bank = cl.get("wordBank", [])
            if bank:
                ans_counts = Counter(str(a).strip() for a in ans if str(a).strip())
                bank_counts = Counter(str(b).strip() for b in bank if str(b).strip())
                for word, needed in ans_counts.items():
                    found = bank_counts.get(word, 0)
                    if found < needed:
                        errors.append(
                            f"{cid}.cloze[{cl_idx}]: wordBank missing expected answer '{word}' "
                            f"(needed {needed}, found {found})"
                        )

        for g_idx, g in enumerate(ch.get("grammar", [])):
            gid = g.get("id", "")
            if gid in seen_item_ids:
                errors.append(f"{cid}.grammar[{g_idx}]: duplicate id '{gid}'")
            seen_item_ids.add(gid)
            g_type = g.get("type")
            if g_type not in ALLOWED_GRAMMAR_TYPES:
                errors.append(f"{cid}.grammar[{g_idx}]: invalid grammar type '{g_type}'")
            elif g_type == "mcq":
                options = g.get("options")
                c_idx = g.get("correctIndex")
                if not isinstance(options, list) or len(options) < 2:
                    errors.append(f"{cid}.grammar[{g_idx}]: mcq requires at least 2 options")
                elif not isinstance(c_idx, int) or isinstance(c_idx, bool) or c_idx < 0 or c_idx >= len(options):
                    errors.append(f"{cid}.grammar[{g_idx}]: mcq correctIndex out of bounds")
            elif g_type == "conjugation":
                has_answer = isinstance(g.get("answer"), str) and bool(g.get("answer", "").strip())
                has_options = "options" in g and g.get("options") is not None
                if has_options:
                    options = g.get("options")
                    c_idx = g.get("correctIndex")
                    if not isinstance(options, list) or len(options) < 2:
                        errors.append(f"{cid}.grammar[{g_idx}]: conjugation options must have at least 2 entries")
                    elif not isinstance(c_idx, int) or isinstance(c_idx, bool) or c_idx < 0 or c_idx >= len(options):
                        errors.append(f"{cid}.grammar[{g_idx}]: conjugation correctIndex out of bounds")
                    elif has_answer and str(options[c_idx]).strip() != str(g["answer"]).strip():
                        errors.append(f"{cid}.grammar[{g_idx}]: conjugation options[correctIndex] must match answer")
                elif not has_answer:
                    errors.append(f"{cid}.grammar[{g_idx}]: conjugation requires answer or valid options + correctIndex")
            elif g_type == "reorder":
                tokens = g.get("tokens")
                order = g.get("correctOrder")
                if not isinstance(tokens, list) or not isinstance(order, list) or len(tokens) < 2 or len(tokens) != len(order):
                    errors.append(f"{cid}.grammar[{g_idx}]: reorder tokens and correctOrder lengths must match (>=2)")
                elif sorted(str(t).strip() for t in tokens) != sorted(str(o).strip() for o in order):
                    errors.append(f"{cid}.grammar[{g_idx}]: reorder tokens and correctOrder must contain the exact same tokens")

    return errors


def build_payload(chapters: List[Dict[str, Any]]) -> Dict[str, Any]:
    return {"schemaVersion": "1.0", "chapters": chapters}


def main(argv: Optional[List[str]] = None) -> int:
    parser = argparse.ArgumentParser(
        description="Convert structured Obsidian Markdown notes into DeutschFlow A1 Schema 1.0 JSON."
    )
    parser.add_argument("inputs", nargs="+", help="One or more Obsidian .md files")
    parser.add_argument("-o", "--output", default="chapters.json", help="Output JSON file path")
    parser.add_argument(
        "--pdf",
        help="Optional companion textbook PDF path (text length check & source note only; use Path A AI prompt for PDF parsing)",
    )
    args = parser.parse_args(argv)

    all_chapters: List[Dict[str, Any]] = []
    try:
        pdf_name: Optional[str] = None
        if args.pdf:
            pdf_path = Path(args.pdf)
            pdf_text = extract_pdf_text(pdf_path)
            pdf_name = pdf_path.name
            print(
                f"Extracted {len(pdf_text)} chars from {args.pdf} "
                "(informational only — PDF text is not auto-parsed into schema items; "
                "use docs/obsidian_prompt_template.md for AI PDF conversion).",
                file=sys.stderr,
            )

        for input_str in args.inputs:
            path = Path(input_str)
            text = path.read_text(encoding="utf-8")
            fallback_source = f"{path.as_posix()} + {pdf_name}" if pdf_name else path.as_posix()
            parsed = parse_markdown(text, source_note=fallback_source)
            all_chapters.extend(parsed)

        errors = validate_chapters(all_chapters)
        if errors:
            for err in errors:
                print(f"ERROR: {err}", file=sys.stderr)
            return 1

        out_path = Path(args.output)
        out_path.write_text(
            json.dumps(build_payload(all_chapters), ensure_ascii=False, indent=2) + "\n",
            encoding="utf-8",
        )
        print(f"Wrote {len(all_chapters)} chapter(s) to {out_path}")
        return 0
    except Exception as exc:
        print(f"ERROR: {exc}", file=sys.stderr)
        return 1


if __name__ == "__main__":
    raise SystemExit(main())
