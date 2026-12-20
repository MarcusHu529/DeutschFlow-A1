import importlib.util
import json
import tempfile
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
SCRIPT_PATH = ROOT / "scripts" / "obsidian_to_json.py"

spec = importlib.util.spec_from_file_location("obsidian_to_json", SCRIPT_PATH)
mod = importlib.util.module_from_spec(spec)
assert spec and spec.loader
spec.loader.exec_module(mod)


SAMPLE_MD = """## Kapitel 4: Meine Wohnung | My Apartment
source: Obsidian/Deutsch/Kapitel_04_Notes.md

### Vokabeln
- der Tisch (die Tische) - table | Der Tisch ist groß. | The table is big. | Maskulin
- die (Pl.) Möbel (nur Plural) - furniture | Die Möbel sind neu. | The furniture is new.
- wohnen (ich wohne, du wohnst) - to live | Ich wohne in München. | I live in Munich.

### Cloze
- prompt: Complete the sentence:
  sentence: Ich ___ in Berlin und ___ Deutsch.
  answers: wohne, lerne
  bank: wohne, wohnst, lerne, lernst
  en: With ich, regular verbs take -e.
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


class ObsidianToJsonTests(unittest.TestCase):
    def test_parse_and_validate_sample_markdown(self) -> None:
        chapters = mod.parse_markdown(SAMPLE_MD)
        self.assertEqual(len(chapters), 1)
        ch = chapters[0]
        self.assertEqual(ch["id"], "ch04")
        self.assertEqual(ch["number"], 4)
        self.assertEqual(ch["titleDe"], "Meine Wohnung")
        self.assertEqual(ch["titleEn"], "My Apartment")
        self.assertEqual(len(ch["vocab"]), 3)
        self.assertEqual(ch["vocab"][0]["article"], "der")
        self.assertEqual(ch["vocab"][1]["article"], "die (Pl.)")
        self.assertEqual(ch["vocab"][2]["article"], "")
        self.assertEqual(len(ch["cloze"]), 1)
        self.assertEqual(len(ch["cloze"][0]["sentenceParts"]), 3)
        self.assertEqual(ch["cloze"][0]["fullSentenceDe"], "Ich wohne in Berlin und lerne Deutsch.")
        self.assertEqual(len(ch["grammar"]), 3)
        self.assertEqual(ch["grammar"][0]["fullSentenceDe"], "Der Tisch ist groß.")
        self.assertEqual(ch["grammar"][1]["fullSentenceDe"], "Wo wohnst du?")
        self.assertEqual(ch["grammar"][2]["fullSentenceDe"], "Heute wohne ich in Berlin.")
        self.assertEqual(mod.validate_chapters(chapters), [])

    def test_cli_writes_valid_json_file(self) -> None:
        with tempfile.TemporaryDirectory() as tmp:
            md_path = Path(tmp) / "kapitel_04.md"
            out_path = Path(tmp) / "kapitel_04.json"
            md_path.write_text(SAMPLE_MD, encoding="utf-8")
            rc = mod.main([str(md_path), "-o", str(out_path)])
            self.assertEqual(rc, 0)
            payload = json.loads(out_path.read_text(encoding="utf-8"))
            self.assertEqual(payload["schemaVersion"], "1.0")
            self.assertEqual(payload["chapters"][0]["id"], "ch04")

    def test_malformed_cloze_blank_count_raises(self) -> None:
        bad_md = """## Kapitel 5: Bad | Bad
### Cloze
- sentence: Only one ___ blank.
  answers: eins, zwei
"""
        with self.assertRaises(ValueError):
            mod.parse_markdown(bad_md)

    def test_duplicate_ids_detected_by_validator(self) -> None:
        chapters = mod.parse_markdown(SAMPLE_MD)
        chapters[0]["vocab"][1]["id"] = chapters[0]["vocab"][0]["id"]
        errors = mod.validate_chapters(chapters)
        self.assertTrue(any("duplicate id" in err for err in errors))

    def test_multi_blank_mcq_and_plural_prefix_stripping(self) -> None:
        md = """## Kapitel 6: Zeit | Time
### Vokabeln
- die (Pl.) die Möbel (nur Plural) - furniture | Die Möbel sind neu. | The furniture is new.

### Grammar
- type: mcq
  topic: Zeitpräpositionen
  q_de: Wir treffen uns ___ Samstag ___ 14 Uhr.
  q_en: Choose the correct pair:
  options: um / am | am / um | im / um | am / im
  correct: 1
  en: Days use am; times use um.
  de: Tage: am; Uhrzeiten: um.

- type: mcq
  topic: Trennbare Verben
  q_de: Der Unterricht ___ um 8:30 Uhr ___.
  q_en: Choose the split form:
  options: anfängt ... / | fängt ... an | fangt ... an | an ... fängt
  correct: 1
  en: Separable verb anfangen.
  de: Trennbares Verb anfangen.
"""
        chapters = mod.parse_markdown(md)
        self.assertEqual(mod.validate_chapters(chapters), [])
        self.assertEqual(chapters[0]["vocab"][0]["word"], "Möbel")
        self.assertEqual(chapters[0]["grammar"][0]["fullSentenceDe"], "Wir treffen uns am Samstag um 14 Uhr.")
        self.assertEqual(chapters[0]["grammar"][1]["fullSentenceDe"], "Der Unterricht fängt um 8:30 Uhr an.")


if __name__ == "__main__":
    unittest.main()
