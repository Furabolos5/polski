#!/usr/bin/env python3
"""Validate the whole course before building or publishing.

Checks
  lessons     missing / duplicate numbers, malformed HTML, required sections (1–6), section 0 (quiz) exactly
              on sessions divisible by 3 (from day 3), minimum vocabulary rows, questions and reading sentences,
              optional <script id="lesson-meta"> JSON
  log.md      the three sections, one session entry per lesson, duplicate headwords, alphabetical order of the
              index (Polish collation), malformed index / grammar lines
  state.json  valid JSON, day_number = last lesson + 1, last_lesson_date = last session date, topic index in range
  plans       planned topics that repeat an existing lesson topic, duplicates inside a plan, plan days that
              already exist as lessons
  content     valid JSON, unique ids, required fields, valid levels, mc answers in range, topic references
  data        generated data present and not stale (source hash), invalid JSON
  links       broken internal links / assets in the site pages
Exit code 1 if any CRITICAL problem is found (the build refuses to run unless --force).

Run:  python tools/validate_course.py            (report)
      python tools/validate_course.py --strict   (warnings also fail)
"""
import glob
import json
import os
import re
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import pdi_common as C  # noqa: E402

LEVELS = {"A1", "A2", "A2+", "B1", "B2"}


class Report:
    def __init__(self):
        self.items = []

    def crit(self, area, msg):
        self.items.append(("CRITICAL", area, msg))

    def warn(self, area, msg):
        self.items.append(("WARNING", area, msg))

    def info(self, area, msg):
        self.items.append(("INFO", area, msg))

    def count(self, level):
        return sum(1 for i in self.items if i[0] == level)


def check_lessons(R):
    files = C.lesson_files()
    days = [d for d, _ in files]
    if not days:
        R.crit("lessons", "no lessons found in lessons/")
        return {}
    for d in range(1, max(days) + 1):
        if d not in days:
            R.crit("lessons", "missing lesson day-%03d.html" % d)
    for f in os.listdir(C.LESSON_DIR):
        if f.endswith(".html") and not re.fullmatch(r"day-\d{3}\.html", f):
            R.warn("lessons", "unexpected file name in lessons/: " + f)
    parsed = {}
    for d, path in files:
        try:
            L = C.parse_lesson(path)
        except Exception as e:  # noqa: BLE001
            R.crit("lessons", "day %d: cannot parse (%s)" % (d, e))
            continue
        parsed[d] = L
        if L["day"] != d:
            R.crit("lessons", "day-%03d.html has <h1> day %s" % (d, L["day"]))
        for n in "123456":
            if n not in L["sections"]:
                R.crit("lessons", "day %d: missing section %s" % (d, n))
        quiz_due = d >= 3 and d % 3 == 0
        if quiz_due and not L["quiz"]:
            R.warn("lessons", "day %d: review quiz (section 0) expected — session divisible by 3" % d)
        if L["quiz"] and not quiz_due:
            R.warn("lessons", "day %d: has a review quiz although the session is not divisible by 3" % d)
        if L["vrows"] < 3 and L["cat"] != "review":
            R.warn("lessons", "day %d: only %d vocabulary rows" % (d, L["vrows"]))
        if len(L["questions"]) < 3:
            R.warn("lessons", "day %d: fewer than 3 questions (%d)" % (d, len(L["questions"])))
        if len(L["sentences"]) < 4:
            R.warn("lessons", "day %d: fewer than 4 reading sentences (%d)" % (d, len(L["sentences"])))
        if not L["cycle"]:
            R.warn("lessons", "day %d: no 'Cykl:' label in .meta" % d)
        if L["meta"] and "_error" in L["meta"]:
            R.crit("lessons", "day %d: lesson-meta JSON is invalid" % d)
        html = C.read(path)
        if html.count("<section") != html.count("</section>"):
            R.crit("lessons", "day %d: unbalanced <section> tags" % d)
        if re.search(r'(src|href)="https?://', html):
            R.warn("lessons", "day %d: external request found (lessons must be self-contained)" % d)
    return parsed


def check_log(R, lessons):
    path = os.path.join(C.ROOT, "log.md")
    if not os.path.exists(path):
        R.crit("log", "log.md not found")
        return None
    text = C.read(path)
    try:
        idx, gram, ses = C.log_sections(text)
    except ValueError as e:
        R.crit("log", str(e))
        return None
    items = C.parse_vocab_index(text)
    seen, prev = {}, None
    out_of_order = 0
    for it in items:
        key = it["head"].lower()
        if key in seen:
            R.warn("log", "duplicate vocabulary headword: %s (D%s and D%s)" % (it["head"], seen[key], it["day"]))
        seen[key] = it["day"]
        if it["day"] is None:
            R.warn("log", "index line without '— DN': " + it["head"][:60])
        if prev and C.pl_key(it["head"]) < C.pl_key(prev):
            out_of_order += 1
            if out_of_order <= 5:
                R.warn("log", "index not in Polish alphabetical order: '%s' after '%s'" % (it["head"][:40], prev[:40]))
        prev = it["head"]
    if out_of_order > 5:
        R.warn("log", "%d index lines out of order in total — run: python tools/course_tools.py sort-index" % out_of_order)
    for line in gram.split("\n"):
        if line.startswith("- ") and not re.match(r"^- D\d+\s*[—-]", line):
            R.warn("log", "grammar line without '- DN —' prefix: " + line[:70])
    sessions = C.parse_sessions(text, public=False)
    sdays = [s["day"] for s in sessions]
    for d in lessons:
        if d not in sdays:
            R.crit("log", "no session entry for day %d" % d)
    for d in set(sdays):
        if sdays.count(d) > 1:
            R.warn("log", "day %d has %d session entries" % (d, sdays.count(d)))
    if len(text) > 1500000:
        R.warn("log", "log.md is %.1f MB — consider archiving old session entries" % (len(text) / 1e6))
    return {"items": items, "sessions": sessions}


def check_state(R, lessons, log):
    path = os.path.join(C.ROOT, "state.json")
    try:
        st = json.loads(C.read(path))
    except Exception as e:  # noqa: BLE001
        R.crit("state", "state.json invalid: %s" % e)
        return None
    last = max(lessons) if lessons else 0
    if st.get("day_number") != last + 1:
        R.crit("state", "day_number is %s but the last lesson is %d (expected %d)" % (st.get("day_number"), last, last + 1))
    if log and log["sessions"]:
        lastdate = [s for s in log["sessions"] if s["day"] == last]
        if lastdate and st.get("last_lesson_date") != lastdate[-1]["date"]:
            R.warn("state", "last_lesson_date %s differs from the last session date %s" % (st.get("last_lesson_date"), lastdate[-1]["date"]))
    rot = st.get("topic_rotation") or []
    if not (1 <= int(st.get("next_topic_index", 0)) <= len(rot)):
        R.crit("state", "next_topic_index out of range")
    if len(st.get("notes", "")) > 20000:
        R.warn("state", "state.json notes are %d characters — run: python tools/course_tools.py archive-notes" % len(st.get("notes", "")))
    return st


def check_plans(R, lessons):
    titles = {d: L["pl"] + " " + L["en"] for d, L in lessons.items()}
    terms = {d: C.topic_terms(t) for d, t in titles.items()}
    plans = C.plan_files()
    if not plans:
        R.warn("plans", "no PLAN-*.md files")
        return
    current = [p for p in plans if p[1] >= (max(lessons) if lessons else 0)]
    for a, b, path in (current or plans[-1:]):
        rows = C.parse_plan(path)
        name = os.path.basename(path)
        seen = {}
        for r in rows:
            if r["day"] in lessons:
                continue  # already written — history, not a plan any more
            tt = C.topic_terms(r["topic"])
            if not tt or "review" in r["slot"].lower() or "powtórk" in r["topic"].lower() or "na jednej stronie" in r["topic"].lower():
                continue
            for d, lt in terms.items():
                if lessons[d]["cat"] == "review":
                    continue
                common = tt & lt
                if len(common) >= 2 or (len(common) == 1 and len(tt) <= 2 and len(lt) <= 3):
                    R.crit("plans", "%s day %d '%s' repeats lesson D%d '%s' (shared: %s)" % (name, r["day"], r["topic"][:60], d, titles[d][:60], ", ".join(sorted(common))))
            for d2, t2 in seen.items():
                if len(tt & t2) >= 2:
                    R.warn("plans", "%s: days %d and %d plan similar topics" % (name, d2, r["day"]))
            seen[r["day"]] = tt


SCHEMAS = {
    "drills": ("items", ["id", "topic", "type", "prompt", "answer"]),
    "production": ("items", ["id", "type", "answers"]),
    "grammar": ("topics", ["id", "cat", "title", "explain"]),
    "scenarios": ("scenarios", ["id", "group", "title", "lines"]),
    "conversations": ("conversations", ["id", "title", "start", "nodes"]),
    "listening": ("texts", ["id", "level", "text", "questions"]),
    "writing": ("prompts", ["id", "level", "task", "model"]),
    "reading": ("texts", ["id", "level", "text", "questions"]),
    "history": ("modules", ["id", "title", "text", "questions"]),
    "technical": ("groups", ["id", "title", "terms"]),
}


def check_content(R):
    topics = set()
    g = None
    try:
        g = C.load_content("grammar")
        topics = {t["id"] for t in g["topics"]}
    except Exception as e:  # noqa: BLE001
        R.crit("content", "grammar.json: %s" % e)
    for path in sorted(glob.glob(os.path.join(C.CONTENT_DIR, "*.json"))):
        name = os.path.basename(path)[:-5]
        try:
            obj = json.loads(C.read(path))
        except Exception as e:  # noqa: BLE001
            R.crit("content", "%s.json is not valid JSON: %s" % (name, e))
            continue
        if name not in SCHEMAS:
            continue
        key, req = SCHEMAS[name]
        lst = obj.get(key)
        if not isinstance(lst, list):
            R.crit("content", "%s.json: missing list '%s'" % (name, key))
            continue
        ids = [x.get("id") for x in lst]
        for i in set(ids):
            if ids.count(i) > 1:
                R.crit("content", "%s.json: duplicate id %s" % (name, i))
        for x in lst:
            for f in req:
                if f not in x:
                    R.crit("content", "%s.json %s: missing '%s'" % (name, x.get("id"), f))
            lv = x.get("level")
            if lv is not None and name != "listening" and lv not in LEVELS:
                R.warn("content", "%s.json %s: unknown level %s" % (name, x.get("id"), lv))
            if name == "drills":
                if x.get("topic") not in topics:
                    R.crit("content", "drills.json %s: unknown topic %s" % (x.get("id"), x.get("topic")))
                if x.get("type") == "mc" and not (isinstance(x.get("answer"), int) and 0 <= x["answer"] < len(x.get("options", []))):
                    R.crit("content", "drills.json %s: mc answer index out of range" % x.get("id"))
            if name == "production" and x.get("topic") and x["topic"] not in topics:
                R.warn("content", "production.json %s: unknown topic %s" % (x.get("id"), x.get("topic")))
            if name == "conversations":
                nodes = x["nodes"]
                if x["start"] not in nodes:
                    R.crit("content", "conversation %s: start node missing" % x["id"])
                for nid, n in nodes.items():
                    for rep in n.get("replies", []):
                        if rep.get("next") not in nodes:
                            R.crit("content", "conversation %s node %s: reply to missing node %s" % (x["id"], nid, rep.get("next")))
                    if not n.get("end") and not n.get("replies"):
                        R.crit("content", "conversation %s node %s: dead end without end:true" % (x["id"], nid))
            if name in ("listening", "reading"):
                for q in x.get("questions", []):
                    if q.get("type") == "mc" and not (0 <= q.get("answer", -1) < len(q.get("options", []))):
                        R.crit("content", "%s %s: mc answer out of range" % (name, x["id"]))


def check_data(R):
    meta_path = os.path.join(C.DATA_DIR, "meta.js")
    if not os.path.exists(meta_path):
        R.crit("data", "data/meta.js missing — run tools/build_site_data.py")
        return
    for path in glob.glob(os.path.join(C.DATA_DIR, "*.js")):
        try:
            C.read_data_js(os.path.basename(path)[:-3])
        except Exception as e:  # noqa: BLE001
            R.crit("data", "%s is not a valid data file: %s" % (os.path.basename(path), e))
    try:
        meta = C.read_data_js("meta")
        import build_site_data as B
        if meta.get("sourceHash") != B.source_hash():
            R.warn("data", "generated data is stale (sources changed since %s) — run tools/build_site_data.py" % meta.get("builtAt"))
        lessons = C.read_data_js("lessons")
        if len(lessons) != len(C.lesson_files()):
            R.warn("data", "data/lessons.js lists %d lessons, lessons/ has %d" % (len(lessons), len(C.lesson_files())))
    except Exception as e:  # noqa: BLE001
        R.warn("data", "could not compare data freshness: %s" % e)


def check_links(R):
    for path in sorted(glob.glob(os.path.join(C.ROOT, "*.html"))):
        if os.path.basename(path).startswith("PROJECT-AUDIT"):
            continue  # generated documentation, not part of the site
        s = C.read(path)
        for m in re.finditer(r'(?:href|src)="([^"#?:]+)(?:[#?][^"]*)?"', s):
            target = m.group(1)
            if target.startswith(("http", "mailto", "data:", "javascript")) or "' +" in target or "+" in target:
                continue
            if not os.path.exists(os.path.join(C.ROOT, target)):
                R.crit("links", "%s → %s (missing)" % (os.path.basename(path), target))


def run(quiet=False, before_build=False, strict=False):
    R = Report()
    lessons = check_lessons(R)
    log = check_log(R, lessons)
    check_state(R, lessons, log)
    check_plans(R, lessons)
    check_content(R)
    if not before_build:
        check_data(R)
    check_links(R)
    crit, warn = R.count("CRITICAL"), R.count("WARNING")
    if not quiet or crit:
        for lvl, area, msg in R.items:
            if lvl == "CRITICAL" or not quiet:
                print("%-8s [%s] %s" % (lvl, area, msg))
    print("Validation: %d critical, %d warnings (%d lessons, %d vocabulary lines)." %
          (crit, warn, len(lessons), len(log["items"]) if log else 0))
    return crit + (warn if strict else 0)


if __name__ == "__main__":
    n = run(quiet="--quiet" in sys.argv, strict="--strict" in sys.argv)
    sys.exit(1 if n else 0)
