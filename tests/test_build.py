"""Tests for the course parsers and the generated data. Run: python -m unittest tests/test_build.py"""
import os
import sys
import unittest

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
sys.path.insert(0, os.path.join(ROOT, "tools"))
import pdi_common as C  # noqa: E402


class TestParsing(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.log = C.read(os.path.join(ROOT, "log.md")) if os.path.exists(os.path.join(ROOT, "log.md")) else None

    def test_polish_collation(self):
        words = ["żagiel", "zawór", "łożysko", "lina", "ćwiczenie", "cło", "śruba", "stal"]
        self.assertEqual(sorted(words, key=C.pl_key), ["cło", "ćwiczenie", "lina", "łożysko", "stal", "śruba", "zawór", "żagiel"])

    def test_strip_diacritics(self):
        self.assertEqual(C.strip_diacritics("Łódź żółć"), "Lodz zolc")

    def test_lesson_detection(self):
        files = C.lesson_files()
        self.assertGreater(len(files), 50)
        days = [d for d, _ in files]
        self.assertEqual(days, list(range(1, max(days) + 1)))

    def test_lesson_parse_and_quiz_detection(self):
        for d, path in C.lesson_files():
            if d in (12, 30, 54):
                L = C.parse_lesson(path)
                self.assertTrue(L["quiz"], "day %d should have a quiz" % d)
                self.assertGreaterEqual(len(L["questions"]), 3)
                self.assertGreaterEqual(len(L["sentences"]), 4)
            if d == 53:
                self.assertFalse(C.parse_lesson(path)["quiz"])

    @unittest.skipIf(not os.path.exists(os.path.join(ROOT, "log.md")), "private log.md not present")
    def test_vocab_extraction(self):
        items = C.parse_vocab_index(self.log)
        self.assertGreater(len(items), 700)
        glossed = sum(1 for i in items if i["gloss"])
        self.assertGreater(glossed / len(items), 0.95)
        stocznia = [i for i in items if i["lemma"] == "stocznia"][0]
        self.assertEqual(C.gender_of(stocznia), "f")
        self.assertIn("stoczni", C.forms_of(stocznia))

    @unittest.skipIf(not os.path.exists(os.path.join(ROOT, "log.md")), "private log.md not present")
    def test_sessions_public_fields_only(self):
        ses = C.parse_sessions(self.log, public=True)
        labels = {f["label"] for s in ses for f in s["fields"]}
        self.assertNotIn("RUN NOTE", labels)
        self.assertIn("Topic", labels)

    def test_topic_terms_detect_duplicates(self):
        a = C.topic_terms("Pędniki azymutalne i podwójny napęd")
        b = C.topic_terms("Stery strumieniowe i pędniki azymutalne")
        self.assertGreaterEqual(len(a & b), 2)


class TestGeneratedData(unittest.TestCase):
    def test_datasets_load(self):
        for name in ["lessons", "vocab", "sentences", "questions", "grammar", "drills", "production", "meta"]:
            obj = C.read_data_js(name)
            self.assertTrue(obj, name)

    def test_vocab_records(self):
        vocab = C.read_data_js("vocab")
        ids = [v["id"] for v in vocab]
        self.assertEqual(len(ids), len(set(ids)), "vocabulary ids must be unique")
        for v in vocab[:50]:
            for k in ("id", "w", "l", "en", "dom", "f", "src", "ex"):
                self.assertIn(k, v)

    def test_sentence_word_links(self):
        sents = C.read_data_js("sentences")
        vocab = {v["id"] for v in C.read_data_js("vocab")}
        linked = [s for s in sents if s["m"]]
        self.assertGreater(len(linked) / len(sents), 0.8)
        for s in linked[:200]:
            for _, vid in s["m"]:
                self.assertIn(vid, vocab)

    def test_drills_reference_topics(self):
        topics = {t["id"] for t in C.read_data_js("grammar")["topics"]}
        for d in C.read_data_js("drills")["items"]:
            self.assertIn(d["topic"], topics)
            if d["type"] == "mc":
                self.assertTrue(0 <= d["answer"] < len(d["options"]))

    def test_no_private_notes_published(self):
        for name in ["sessions", "meta", "lessons"]:
            text = C.read(os.path.join(C.DATA_DIR, name + ".js"))
            self.assertNotIn('"label":"RUN NOTE', text)
            self.assertNotIn("DUPLICATE-RUN GUARD", text)


if __name__ == "__main__":
    unittest.main()
