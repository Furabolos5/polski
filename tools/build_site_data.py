#!/usr/bin/env python3
"""Build the website's generated data from the course sources.

SOURCES OF TRUTH (never written by this script)
  lessons/day-NNN.html   lessons (written by the lesson generator)
  log.md                 vocabulary index, grammar list, session entries (generator)
  state.json             counters (generator)          — private, not published
  PLAN-*.md              topic plans (generator)       — private, not published
  content/*.json         hand-authored learning content (grammar topics, drills, scenarios, …)

GENERATED (this script) — one representation per dataset, as a script file that works over
http(s) *and* file://:  data/<name>.js  →  PDI.data["<name>"] = {...}
  lessons, vocab, vocab-details, sentences, questions, grammar-log, sessions, pages, meta,
  rounds (5-minute rounds on the home page, see build_rounds.py), one file per content/*.json,
  and data/lesson/day-NNN.js (lessons readable from disk)
plus sw.js (service worker with the precache list and a content hash).

Run:   python tools/build_site_data.py            (validates first; stops on critical errors)
       python tools/build_site_data.py --force    (build even if validation reports errors)
Needs: pip install beautifulsoup4
"""
import glob
import hashlib
import json
import os
import re
import sys
import time

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import pdi_common as C  # noqa: E402

CONTENT_FILES = ["grammar", "drills", "production", "scenarios", "conversations", "speaking", "listening",
                 "writing", "reading", "technical", "history", "declension"]


def write_data(name, obj):
    js = json.dumps(obj, ensure_ascii=False, separators=(",", ":"))
    with open(os.path.join(C.DATA_DIR, name + ".js"), "w", encoding="utf-8") as f:
        f.write('var PDI=window.PDI=window.PDI||{};PDI.data=PDI.data||{};PDI.data["%s"]=%s;\n' % (name, js))
    return len(js)


def level_for_sentence(n_words, base="A1"):
    lv = "A1" if n_words <= 7 else "A2" if n_words <= 13 else "A2+" if n_words <= 20 else "B1"
    order = ["A1", "A2", "A2+", "B1"]
    return order[max(order.index(lv), order.index(base))]


def clean_word(w):
    return re.split(r"\s*(?:[;\[←→+=]|\s—\s)", w)[0].strip() or w


def tokenize(s):
    return [re.sub(r"^[^\wąćęłńóśźżĄĆĘŁŃÓŚŹŻ]+|[^\wąćęłńóśźżĄĆĘŁŃÓŚŹŻ]+$", "", t).lower() for t in s.split(" ")]


def build():
    t0 = time.time()
    os.makedirs(C.DATA_DIR, exist_ok=True)
    log = C.read(os.path.join(C.ROOT, "log.md"))
    state = json.loads(C.read(os.path.join(C.ROOT, "state.json")))

    # ------------------------------------------------------------ lessons
    lessons, questions, lesson_sentences = [], [], []
    cat_by_day = {}
    for day, path in C.lesson_files():
        L = C.parse_lesson(path)
        cat_by_day[day] = L["cat"]
        level = (L["meta"] or {}).get("level") or ("A1" if day <= 30 else "A2")
        lessons.append({"day": day, "file": "lessons/day-%03d.html" % day, "pl": L["pl"], "en": L["en"],
                        "cycle": L["cycle"], "cat": L["cat"], "dom": C.CAT_TO_DOMAIN.get(L["cat"], "general"),
                        "quiz": L["quiz"], "level": level, "nQ": len(L["questions"]), "nS": len(L["sentences"]),
                        "nV": L["vrows"], "gt": (L["meta"] or {}).get("grammar_topics") or []})
        for q in L["questions"]:
            q.update({"id": "q%d-%d" % (day, q["n"]), "day": day})
            questions.append(q)
        for i, s in enumerate(L["sentences"]):
            lesson_sentences.append({"id": "s%d-%d" % (day, i + 1), "day": day, "pl": s["pl"], "en": s["en"],
                                     "src": "lesson", "dom": C.CAT_TO_DOMAIN.get(L["cat"], "general"),
                                     "base": level})

    # ------------------------------------------------------------ vocabulary (from log.md)
    raw_vocab = C.parse_vocab_index(log)
    vocab, details, used_ids = [], {}, set()
    form_index = {}
    for it in raw_vocab:
        base = "v%s-%s" % (it["day"] or 0, C.slug(it["lemma"]))
        vid, k = base, 2
        while vid in used_ids:
            vid, k = "%s-%d" % (base, k), k + 1
        used_ids.add(vid)
        # some log lines carry notes outside the brackets; the site shows only the word itself
        it = dict(it, head=clean_word(it["head"]), lemma=clean_word(it["lemma"]))
        forms = C.forms_of(it)
        g = C.gender_of(it)
        dom = C.CAT_TO_DOMAIN.get(cat_by_day.get(it["day"], "other"), "general")
        vocab.append({"id": vid, "w": it["head"], "l": it["lemma"], "en": it["gloss"], "g": g,
                      "pos": C.pos_of(it), "day": it["day"], "dom": dom, "f": forms, "src": "course"})
        details[vid] = it["raw"]
        for f in forms:
            if len(f) >= 3:
                form_index.setdefault(f, []).append(vid)

    # ------------------------------------------------------------ curated content
    content = {}
    for name in CONTENT_FILES:
        obj = C.load_content(name)
        if obj is not None:
            content[name] = obj

    # technical glossary terms join the vocabulary system (linked to course words when they exist)
    by_lemma = {v["l"].lower(): v for v in vocab}
    tech_terms = []
    for grp in (content.get("technical") or {}).get("groups", []):
        for t in grp.get("terms", []):
            tech_terms.append((grp, t))
    for grp, t in tech_terms:
        lemma = t["pl"].split(" ")[0].lower() if " " not in t["pl"] else t["pl"].lower()
        if t["pl"].lower() in by_lemma:
            t["course"] = by_lemma[t["pl"].lower()]["id"]
            continue
        tid = "t-" + C.slug(t["pl"])
        if tid in used_ids:
            continue
        used_ids.add(tid)
        forms = sorted(set([t["pl"].lower()] + [f.lower() for f in t.get("forms", [])]))
        vocab.append({"id": tid, "w": t["pl"], "l": t["pl"], "en": t["en"], "g": t.get("g"),
                      "pos": t.get("pos", "noun"), "day": None, "dom": grp.get("dom", "naval"), "f": forms,
                      "src": "technical", "grp": grp["id"]})
        t["vid"] = tid
        if " " not in t["pl"]:
            for f in forms:
                form_index.setdefault(f, []).append(tid)

    # ------------------------------------------------------------ sentence pool
    sentences = list(lesson_sentences)

    def add_sentence(sid, pl, en, src, dom, base="A1", ref=None):
        sentences.append({"id": sid, "day": None, "pl": pl, "en": en, "src": src, "dom": dom, "base": base,
                          "ref": ref})

    for grp, t in tech_terms:
        if t.get("ex") and t.get("exEn"):
            add_sentence("st-" + C.slug(t["pl"]), t["ex"], t["exEn"], "technical", grp.get("dom", "naval"),
                         t.get("level", "A2"), grp["id"])
    for mod in (content.get("history") or {}).get("modules", []):
        for i, (pl, en) in enumerate(mod.get("text", [])):
            add_sentence("sh-%s-%d" % (mod["id"], i + 1), pl, en, "history", "history", mod.get("level", "A2"), mod["id"])
    for sc in (content.get("scenarios") or {}).get("scenarios", []):
        for i, line in enumerate(sc.get("lines", [])):
            if len(line) >= 3 and len(line[1].split()) >= 3:
                add_sentence("sr-%s-%d" % (sc["id"], i + 1), line[1], line[2], "reallife",
                             "reallife" if sc.get("group") != "workplace" else "work", sc.get("level", "A2"), sc["id"])

    # corpus pass: inflected forms of nouns/adjectives that appear in the texts but are not written out in
    # the (sometimes terse) log entry — each token goes to the word with the longest matching stem
    stems = []
    for v in vocab:
        l = v["l"].lower()
        if v["pos"] in ("noun", "adj") and " " not in l and len(l) >= 4:
            stems.append((l[:max(4, len(l) - 2)], v))
    stems.sort(key=lambda x: -len(x[0]))
    corpus = set()
    for s in sentences:
        corpus.update(t for t in tokenize(s["pl"]) if len(t) >= 4)
    for tok in corpus:
        if tok in form_index:
            continue
        for st, v in stems:
            if tok.startswith(st) and len(tok) <= len(v["l"]) + 4:
                v["f"].append(tok)
                form_index.setdefault(tok, []).append(v["id"])
                break

    examples = {}
    for s in sentences:
        toks = tokenize(s["pl"])
        s["n"] = len(toks)
        s["lv"] = level_for_sentence(len(toks), s.pop("base", "A1"))
        hits = []
        for ti, tok in enumerate(toks):
            for vid in form_index.get(tok, [])[:1]:
                hits.append([ti, vid])
        s["m"] = hits
        for _, vid in hits:
            examples.setdefault(vid, []).append(s)
    for v in vocab:
        exs = sorted(examples.get(v["id"], []), key=lambda s: (s["day"] == v["day"], s["n"]))
        v["ex"] = [s["id"] for s in exs[:4]]
        v["nEx"] = len(examples.get(v["id"], []))

    # ------------------------------------------------------------ per-lesson word lists
    words_by_day = {}
    for v in vocab:
        if v["day"]:
            words_by_day.setdefault(v["day"], []).append(v["id"])
    for L in lessons:
        L["words"] = words_by_day.get(L["day"], [])

    # ------------------------------------------------------------ log-derived lists (public subset)
    grammar_log = C.parse_grammar_list(log)
    sessions = C.parse_sessions(log, public=True)

    # ------------------------------------------------------------ meta (next lesson, from private files)
    next_day = state.get("day_number")
    next_topic = ""
    for a, b, path in C.plan_files():
        if a <= (next_day or 0) <= b:
            for r in C.parse_plan(path):
                if r["day"] == next_day:
                    next_topic = re.split(r"\s—\s", r["topic"])[0]
    meta = {"lessonCount": len(lessons), "lastDay": lessons[-1]["day"] if lessons else 0,
            "lastLessonDate": state.get("last_lesson_date"), "nextDay": next_day, "nextTopic": next_topic,
            "vocabCount": sum(1 for v in vocab if v["src"] == "course"), "techCount": sum(1 for v in vocab if v["src"] == "technical"),
            "grammarLogCount": len(grammar_log), "sentenceCount": len(sentences), "questionCount": len(questions),
            "builtAt": time.strftime("%Y-%m-%d %H:%M")}

    # ------------------------------------------------------------ search index for static pages
    pages = build_pages_index()

    # ------------------------------------------------------------ write
    sizes = {}
    sizes["lessons"] = write_data("lessons", lessons)
    sizes["vocab"] = write_data("vocab", vocab)
    sizes["vocab-details"] = write_data("vocab-details", details)
    sizes["sentences"] = write_data("sentences", sentences)
    sizes["questions"] = write_data("questions", questions)
    sizes["grammar-log"] = write_data("grammar-log", grammar_log)
    sizes["sessions"] = write_data("sessions", sessions)
    sizes["pages"] = write_data("pages", pages)
    for name, obj in content.items():
        sizes[name] = write_data(name, obj)
    import build_rounds as R
    sizes["rounds"] = write_data("rounds", R.build_rounds(content))
    R.build_lesson_scripts()
    meta["sourceHash"] = source_hash()
    meta["datasets"] = sorted(sizes)
    sizes["meta"] = write_data("meta", meta)
    build_service_worker()
    print("Built %d datasets in %.1fs: %d lessons, %d course words + %d technical terms, %d sentences, %d questions"
          % (len(sizes), time.time() - t0, len(lessons), meta["vocabCount"], meta["techCount"], len(sentences),
             len(questions)))
    for k in sorted(sizes):
        print("  data/%-16s %8.1f KB" % (k + ".js", sizes[k] / 1024))


def build_pages_index():
    """Headings + short text of every static reference page, for the global search."""
    from bs4 import BeautifulSoup
    out = []
    for path in sorted(glob.glob(os.path.join(C.ROOT, "*.html"))):
        name = os.path.basename(path)
        soup = BeautifulSoup(C.read(path), "html.parser")
        body = soup.find(attrs={"data-search": "page"})
        if not body:
            continue
        title = (soup.find("h1").get_text(" ", strip=True) if soup.find("h1") else name)
        for sec in body.find_all(["section"]):
            h = sec.find(["h2", "h3"])
            if not h:
                continue
            text = re.sub(r"\s+", " ", sec.get_text(" ", strip=True))[:600]
            out.append({"page": name, "title": title, "h": h.get_text(" ", strip=True), "id": sec.get("id") or "",
                        "t": text})
    return out


def source_hash():
    h = hashlib.sha1()
    files = [os.path.join(C.ROOT, "log.md")] + [p for _, p in C.lesson_files()] + \
        sorted(glob.glob(os.path.join(C.CONTENT_DIR, "*.json")))
    for p in files:
        h.update(os.path.basename(p).encode())
        with open(p, "rb") as f:
            h.update(f.read())
    return h.hexdigest()[:12]


def build_service_worker():
    tpl = os.path.join(C.ROOT, "tools", "sw-template.js")
    if not os.path.exists(tpl):
        return
    shell = sorted(os.path.basename(p) for p in glob.glob(os.path.join(C.ROOT, "*.html")) if not os.path.basename(p).startswith("PROJECT-AUDIT"))
    assets = sorted("assets/" + os.path.basename(p) for p in glob.glob(os.path.join(C.ROOT, "assets", "*")))
    data = sorted("data/" + os.path.basename(p) for p in glob.glob(os.path.join(C.DATA_DIR, "*.js")))
    icons = sorted("icons/" + os.path.basename(p) for p in glob.glob(os.path.join(C.ROOT, "icons", "*")))
    precache = ["./"] + shell + assets + data + icons + ["manifest.webmanifest"]
    h = hashlib.sha1()
    for rel in precache[1:]:
        p = os.path.join(C.ROOT, rel)
        if os.path.isfile(p):
            with open(p, "rb") as f:
                h.update(f.read())
    sw = C.read(tpl).replace("__VERSION__", h.hexdigest()[:10]).replace(
        "__PRECACHE__", json.dumps(precache, ensure_ascii=False, indent=1))
    with open(os.path.join(C.ROOT, "sw.js"), "w", encoding="utf-8") as f:
        f.write(sw)


if __name__ == "__main__":
    force = "--force" in sys.argv
    try:
        import validate_course
        errors = validate_course.run(quiet=True, before_build=True)
        if errors and not force:
            print("\nBuild stopped: validation found %d critical problem(s). Fix them or run with --force." % errors)
            sys.exit(1)
    except ImportError:
        pass
    build()
