#!/usr/bin/env python3
"""Shared parsing helpers for the course files (log.md, lessons/, PLAN-*.md, content/).

Used by build_site_data.py, validate_course.py and the tests. No third-party imports here except
BeautifulSoup in the lesson parser (imported lazily).
"""
import json
import os
import re
import unicodedata

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
LESSON_DIR = os.path.join(ROOT, "lessons")
CONTENT_DIR = os.path.join(ROOT, "content")
DATA_DIR = os.path.join(ROOT, "data")

PL_LETTERS = "aąbcćdeęfghijklłmnńoóprqsśtuvwxyzźż"
PL_DIACRITICS = set("ąćęłńóśźżĄĆĘŁŃÓŚŹŻ")


# --------------------------------------------------------------------------- text helpers
def pl_key(word):
    """Sort key using the Polish alphabet (diacritic letters sort after their base letter)."""
    out = []
    for ch in word.lower():
        i = PL_LETTERS.find(ch)
        out.append(i + 1 if i >= 0 else (0 if not ch.isalpha() else 99))
    return out


def strip_diacritics(s):
    s = s.replace("ł", "l").replace("Ł", "L")
    return "".join(c for c in unicodedata.normalize("NFD", s) if unicodedata.category(c) != "Mn")


def slug(s):
    s = strip_diacritics(s.lower())
    s = re.sub(r"[^a-z0-9]+", "-", s).strip("-")
    return s[:40] or "x"


def strip_parens(s):
    out, depth = [], 0
    for ch in s:
        if ch == "(":
            depth += 1
            continue
        if ch == ")" and depth > 0:
            depth -= 1
            continue
        if depth == 0:
            out.append(ch)
    return "".join(out)


def read(path):
    with open(path, encoding="utf-8") as f:
        return f.read()


# --------------------------------------------------------------------------- categories
CATS = [("review", ["powtórka", "review"]), ("polish", ["historia polski", "polish history"]),
        ("geo", ["geopolit"]), ("maritime", ["historia morska", "maritime history"]),
        ("mechanical", ["mechani"]), ("general", ["ogóln", "general"]), ("marine", ["morsk", "marine", "ocean"]),
        ("reallife", ["real-life", "życie codzienne", "workplace", "praca"])]

# lesson category -> learning domain used by the engine's weighting
CAT_TO_DOMAIN = {"marine": "naval", "mechanical": "mech", "general": "mech", "maritime": "history",
                 "polish": "history", "geo": "geo", "review": "general", "reallife": "reallife", "other": "general"}


def category(label):
    l = (label or "").lower()
    for key, words in CATS:
        if any(w in l for w in words):
            return key
    return "other"


# --------------------------------------------------------------------------- log.md
def log_sections(text):
    """Return (index_text, grammar_text, sessions_text)."""
    a = text.find("## Master vocabulary index")
    b = text.find("## Grammar concepts covered")
    c = text.find("## Sessions")
    if min(a, b, c) < 0:
        raise ValueError("log.md is missing one of the three required sections")
    return text[a:b], text[b:c], text[c:]


def _english(seg):
    seg = seg.strip().split(";")[0].strip().rstrip(",.")
    if not seg or len(seg) > 90:
        return None
    if any(c in PL_DIACRITICS for c in seg):
        return None
    if re.search(r"\b(D\d+|ndk|dk|przym|BIERNIK|DOP|MIEJSC|NARZ|CEL|SPOSÓB|ROZBIÓR)\b", seg):
        return None
    letters = [c for c in seg if c.isalpha()]
    if not letters or not seg[0].isalpha() and seg[0] not in "\"'(":
        return None
    ascii_ratio = sum(1 for c in letters if c.isascii()) / len(letters)
    return seg if ascii_ratio > 0.95 else None


def parse_vocab_index(text):
    """Parse the master vocabulary index into a list of dicts (source order)."""
    idx, _, _ = log_sections(text)
    items = []
    for raw in idx.split("\n"):
        if not raw.startswith("- "):
            continue
        line = raw[2:].strip()
        flat = re.sub(r"\s+", " ", strip_parens(line)).strip()
        parts = re.split(r"\s+—\s+", flat)
        head = parts[0].rstrip(";,:").strip()
        gloss = None
        for p in parts[1:]:
            if re.match(r"^D\d+", p):
                break
            gloss = _english(p)
            if gloss:
                break
        dm = re.search(r"—\s*D(\d+)", flat) or re.search(r"—\s*D(\d+)", line)
        day = int(dm.group(1)) if dm else None
        m = re.match(r"([^\s(/·]+)\s*\(([^;,)]*)", line)
        tag = m.group(2).strip().lower() if m else ""
        lemma = re.split(r"\s+[/·]\s+|\s*\(", head)[0].strip()
        items.append({"head": head, "lemma": lemma, "gloss": gloss or "", "day": day, "tag": tag, "raw": line})
    return items


def gender_of(item):
    """m / f / n for single-word nouns, else None."""
    word, tag = item["lemma"], item["tag"]
    if not re.fullmatch(r"[a-ząćęłńóśźż]+", word):
        return None
    if "pl" in tag or "tantum" in tag:
        return None
    if tag.startswith(("f.", "ż.", "f ")):
        g = "f"
    elif tag.startswith("n."):
        g = "n"
    elif tag.startswith("m.") or tag == "m":
        g = "m"
    else:
        return None
    if (g == "f" and word.endswith("e")) or (g == "n" and word.endswith("a")):
        return None  # plural-only headwords (sankcje, drgania)
    return g


def pos_of(item):
    tag, lemma = item["tag"], item["lemma"]
    if re.match(r"(ndk|dk|impf|pf)\b", tag):
        return "verb"
    if tag.startswith(("przym", "adj")):
        return "adj"
    if gender_of(item) or tag.startswith(("m", "f", "n", "ż")):
        return "noun"
    if re.search(r"(ać|eć|ić|yć|ąć|ść)$", lemma):
        return "verb"
    return "other"


def forms_of(item):
    """Inflected forms of the lemma that are written out inside the log entry itself."""
    lemma = item["lemma"].lower()
    if not re.fullmatch(r"[a-ząćęłńóśźż]+", lemma) or len(lemma) < 3:
        return [lemma] if lemma else []
    is_verb = re.match(r"(ndk|dk|impf|pf)\b", item["tag"]) is not None
    pref = lemma[:max(3, len(lemma) - (4 if is_verb else 2))]
    toks = set(re.findall(r"[a-ząćęłńóśźż]+", item["raw"].lower()))
    forms = {lemma}
    for t in toks:
        if t.startswith(pref) and abs(len(t) - len(lemma)) <= 4 and len(t) >= 3:
            forms.add(t)
    return sorted(forms, key=lambda x: (x != lemma, len(x)))


def parse_grammar_list(text):
    _, gram, _ = log_sections(text)
    out = []
    for line in gram.split("\n"):
        m = re.match(r"^- D(\d+)\s*[—-]\s*(.*)$", line)
        if m:
            out.append({"day": int(m.group(1)), "text": m.group(2)})
    return out


PUBLIC_SESSION_FIELDS = ["Topic", "New vocabulary", "Grammar covered", "Facts learned", "Etymology"]


def parse_sessions(text, public=True):
    _, _, ses = log_sections(text)
    out = []
    for chunk in re.split(r"\n(?=### Date: )", ses):
        h = re.match(r"### Date: (\S+) · Day (\d+) · Session (\d+)", chunk)
        if not h:
            continue
        fields, cur = [], None
        for ln in chunk.split("\n")[1:]:
            m = re.match(r"^\*\*([^*]{1,80}?):\*\*\s*(.*)$", ln)
            if m:
                cur = {"label": m.group(1).strip(), "text": m.group(2)}
                fields.append(cur)
            elif cur and ln.strip():
                cur["text"] += "\n" + ln
        if public:
            fields = [f for f in fields if f["label"] in PUBLIC_SESSION_FIELDS]
            for f in fields:  # the site is public: no learner name
                f["text"] = re.sub(r"\bDario\b", "the learner", f["text"])
        out.append({"date": h.group(1), "day": int(h.group(2)), "session": int(h.group(3)), "fields": fields})
    return out


# --------------------------------------------------------------------------- lessons
def lesson_files():
    out = []
    for f in sorted(os.listdir(LESSON_DIR)):
        m = re.fullmatch(r"day-(\d{3})\.html", f)
        if m:
            out.append((int(m.group(1)), os.path.join(LESSON_DIR, f)))
    return out


def parse_lesson(path):
    """Return dict with metadata, questions and sentences of one lesson file."""
    from bs4 import BeautifulSoup
    s = read(path)
    soup = BeautifulSoup(s, "html.parser")
    h1 = soup.find("h1")
    title = re.sub(r"\s+", " ", h1.get_text()).strip() if h1 else ""
    pl, en = (title.split(" / ", 1) + [""])[:2]
    pl = re.sub(r"^Dzień \d+\s*[—-]\s*", "", pl).strip()
    dm = re.match(r"Dzień (\d+)", title)
    meta = soup.find(class_="meta")
    cyc = ""
    if meta:
        mm = re.search(r"Cykl:\s*([^·]*)", meta.get_text())
        cyc = mm.group(1).strip() if mm else ""
    sec_nums = [h.find(class_="num").get_text().strip() for h in soup.find_all("h2") if h.find(class_="num")]
    quiz = "0" in sec_nums
    meta_json = None
    tag = soup.find("script", attrs={"type": "application/json", "id": "lesson-meta"})
    if tag:
        try:
            meta_json = json.loads(tag.string or "{}")
        except ValueError:
            meta_json = {"_error": "invalid JSON"}
    questions = []
    for i, q in enumerate(soup.select("div.q")):
        sec = q.find_parent("section")
        h2 = sec.find("h2").get_text() if sec and sec.find("h2") else ""
        kind = "quiz" if ("quiz" in h2.lower() or q.find_parent(class_="quizbox")) else "pytanie"
        qt, qh, a = q.find(class_="qt"), q.find(class_="qh"), q.find(class_="a")
        if not qt or not a:
            continue
        questions.append({"n": i + 1, "kind": kind, "write": "NAPISZ" in qt.get_text(),
                          "q": re.sub(r"^\s*\d+\.\s*", "", "".join(str(c) for c in qt.contents).strip()),
                          "hint": qh.get_text(" ", strip=True) if qh else "",
                          "a": "".join(str(c) for c in a.contents).strip()})
    sentences = []
    for snt in soup.select("div.sent"):
        p, t = snt.find(class_="p"), snt.find(class_="t")
        if not p or not t:
            continue
        ptxt = re.sub(r"\s+", " ", p.get_text(" ")).strip()
        ptxt = re.sub(r"\s+([,.;:?!])", r"\1", ptxt)
        ptxt = re.sub(r"^\d+\.\s*", "", ptxt).lstrip("—– ").strip()
        etxt = re.sub(r"\s+", " ", t.get_text(" ")).strip()
        etxt = re.sub(r"\s+([,.;:?!])", r"\1", etxt).lstrip("—– ").strip()
        if ptxt and etxt and len(ptxt) < 400:
            sentences.append({"pl": ptxt, "en": etxt})
    return {"day": int(dm.group(1)) if dm else None, "title": title, "pl": pl, "en": en.strip(), "cycle": cyc,
            "cat": category(cyc), "quiz": quiz, "sections": sec_nums, "questions": questions,
            "sentences": sentences, "vrows": len(soup.select("div.vrow")), "meta": meta_json}


# --------------------------------------------------------------------------- plans
def plan_files():
    out = []
    for f in os.listdir(ROOT):
        m = re.fullmatch(r"PLAN-D(\d+)-D(\d+)\.md", f)
        if m:
            out.append((int(m.group(1)), int(m.group(2)), os.path.join(ROOT, f)))
    return sorted(out)


def parse_plan(path):
    """Rows of the plan table: [{day, slot, topic}]"""
    rows = []
    for line in read(path).split("\n"):
        m = re.match(r"^\|\s*(\d+)\s*\|\s*([^|]*)\|\s*([^|]*)\|", line)
        if m:
            topic = re.sub(r"\*\*", "", m.group(3)).strip()
            rows.append({"day": int(m.group(1)), "slot": m.group(2).strip(), "topic": topic})
    return rows


STOP = set("""i a w na z ze do o od po the and of in on for to jako oraz czy jak dla przez przy pod nad
między bez lub albo — - / · na jednej stronie blok część pierwsza druga szósty siódmy one page block part""".split())


def topic_terms(text):
    """Significant lower-case stems of a topic title, used for duplicate detection."""
    text = strip_diacritics(text.lower())
    text = re.split(r"\s—\s|\s-\s", text)[0]
    words = re.findall(r"[a-z0-9]+", text)
    return {w[:6] for w in words if len(w) > 3 and w not in STOP}


def load_content(name):
    path = os.path.join(CONTENT_DIR, name + ".json")
    if not os.path.exists(path):
        return None
    return json.loads(read(path))


def read_data_js(name):
    """Read a generated data/<name>.js file back into Python (for tests / validation)."""
    s = read(os.path.join(DATA_DIR, name + ".js"))
    m = re.search(r'PDI\.data\["[^"]+"\]\s*=\s*(.*);\s*$', s, re.S)
    return json.loads(m.group(1))
