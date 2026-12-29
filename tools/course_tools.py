#!/usr/bin/env python3
"""Maintenance commands for the course memory (log.md, state.json, PLAN-*.md).

  python tools/course_tools.py backup              zip log.md, state.json, plans and content → backups/ (keeps the last 10)
  python tools/course_tools.py find <word>         is a word already in the vocabulary index? (headwords and listed forms)
  python tools/course_tools.py add-index "<line>"  insert one index line ("- word (…) — english — DN") in Polish alphabetical order
  python tools/course_tools.py sort-index          re-sort the whole vocabulary index (Polish alphabet); makes a backup first
  python tools/course_tools.py archive-notes       move older state.json notes into archive/state-notes-archive.md
  python tools/course_tools.py check-plan          check the current plan against lessons already written (duplicate topics)
  python tools/course_tools.py summary             print the learner summary (progress/learner-summary.json) if present
"""
import datetime
import glob
import json
import os
import re
import sys
import zipfile

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import pdi_common as C  # noqa: E402

LOG = os.path.join(C.ROOT, "log.md")
STATE = os.path.join(C.ROOT, "state.json")
BACKUPS = os.path.join(C.ROOT, "backups")
KEEP = 10


def backup(label="manual"):
    os.makedirs(BACKUPS, exist_ok=True)
    ts = datetime.datetime.now().strftime("%Y%m%d-%H%M%S")
    path = os.path.join(BACKUPS, "course-%s-%s.zip" % (ts, label))
    with zipfile.ZipFile(path, "w", zipfile.ZIP_DEFLATED) as z:
        for f in [LOG, STATE] + glob.glob(os.path.join(C.ROOT, "PLAN-*.md")) + glob.glob(os.path.join(C.CONTENT_DIR, "*.json")):
            if os.path.exists(f):
                z.write(f, os.path.relpath(f, C.ROOT))
    old = sorted(glob.glob(os.path.join(BACKUPS, "course-*.zip")))
    for f in old[:-KEEP]:
        os.remove(f)
    print("Backup written:", os.path.relpath(path, C.ROOT), "(%d kept)" % min(len(old), KEEP))
    return path


def _index_bounds(lines):
    start = lines.index("## Master vocabulary index")
    end = lines.index("## Grammar concepts covered")
    items = [i for i in range(start, end) if lines[i].startswith("- ")]
    return start, end, items


def _head(line):
    flat = re.sub(r"\s+", " ", C.strip_parens(line[2:]))
    return re.split(r"\s+—\s+", flat)[0].strip()


def sort_index():
    backup("pre-sort-index")
    lines = C.read(LOG).split("\n")
    start, end, items = _index_bounds(lines)
    first, last = items[0], items[-1]
    block = lines[first:last + 1]
    entries = [l for l in block if l.startswith("- ")]
    other = [l for l in block if not l.startswith("- ")]
    entries.sort(key=lambda l: C.pl_key(_head(l)))
    new = lines[:first] + entries + other + lines[last + 1:]
    assert len(new) == len(lines), "line count changed — aborting"
    with open(LOG, "w", encoding="utf-8") as f:
        f.write("\n".join(new))
    print("Sorted %d index lines (%d non-entry lines kept after them)." % (len(entries), len(other)))


def add_index(line):
    if not line.startswith("- "):
        line = "- " + line
    lines = C.read(LOG).split("\n")
    start, end, items = _index_bounds(lines)
    head = _head(line)
    pos = items[-1] + 1
    for i in items:
        if C.pl_key(_head(lines[i])) > C.pl_key(head):
            pos = i
            break
    lines.insert(pos, line)
    with open(LOG, "w", encoding="utf-8") as f:
        f.write("\n".join(lines))
    print("Inserted '%s' at line %d." % (head, pos + 1))


def find(word):
    w = word.lower().strip()
    p = C.strip_diacritics(w)
    hits = []
    for it in C.parse_vocab_index(C.read(LOG)):
        forms = C.forms_of(it)
        if w == it["lemma"].lower() or w in it["head"].lower().split() or w in forms or p == C.strip_diacritics(it["lemma"].lower()):
            hits.append(it)
    if not hits:
        print("NOT in the index:", word)
        return 1
    for it in hits:
        print("FOUND  D%s  %s — %s" % (it["day"], it["head"], it["gloss"]))
    return 0


def archive_notes():
    st = json.loads(C.read(STATE))
    notes = st.get("notes", "")
    marker = re.search(r"\n-{3}\s*EVERYTHING BELOW[^\n]*\n", notes)
    if not marker:
        print("No '--- EVERYTHING BELOW …' marker found; nothing archived.")
        return
    keep, old = notes[:marker.start()].rstrip(), notes[marker.end():]
    os.makedirs(os.path.join(C.ROOT, "archive"), exist_ok=True)
    arch = os.path.join(C.ROOT, "archive", "state-notes-archive.md")
    stamp = datetime.date.today().isoformat()
    with open(arch, "a", encoding="utf-8") as f:
        f.write("\n\n## Archived from state.json on %s\n\n%s\n" % (stamp, old.strip()))
    st["notes"] = keep + "\n\n(Older notes: archive/state-notes-archive.md)"
    with open(STATE, "w", encoding="utf-8") as f:
        json.dump(st, f, ensure_ascii=False, indent=2)
    print("Archived %d characters of old notes → archive/state-notes-archive.md; %d kept." % (len(old), len(st["notes"])))


def check_plan():
    import validate_course as V
    R = V.Report()
    lessons = {d: C.parse_lesson(p) for d, p in C.lesson_files()}
    V.check_plans(R, lessons)
    for lvl, area, msg in R.items:
        print(lvl, msg)
    if not R.items:
        print("Current plan: no duplicated topics.")
    return 1 if R.count("CRITICAL") else 0


def summary():
    p = os.path.join(C.ROOT, "progress", "learner-summary.json")
    if not os.path.exists(p):
        print("No progress/learner-summary.json (export it from the app: Postępy → Twoje dane).")
        return 1
    s = json.loads(C.read(p))
    print("Learner summary from", s.get("date"), "| 7-day accuracy:", s.get("accuracy7d"), "| mode:", s.get("mode"))
    print("Levels:", s.get("levels"))
    print("Weak words:", ", ".join(w["w"] for w in s.get("weakWords", [])[:20]))
    print("Mistake categories:", ", ".join("%s (%s)" % (c["label"], c["n"]) for c in s.get("mistakeCategories", [])))
    print("Weak grammar:", ", ".join(g["title"] for g in s.get("weakGrammar", [])))
    return 0


if __name__ == "__main__":
    if len(sys.argv) < 2:
        print(__doc__)
        sys.exit(0)
    cmd = sys.argv[1]
    if cmd == "backup":
        backup(sys.argv[2] if len(sys.argv) > 2 else "manual")
    elif cmd == "find":
        sys.exit(find(" ".join(sys.argv[2:])))
    elif cmd == "add-index":
        add_index(" ".join(sys.argv[2:]))
    elif cmd == "sort-index":
        sort_index()
    elif cmd == "archive-notes":
        archive_notes()
    elif cmd == "check-plan":
        sys.exit(check_plan())
    elif cmd == "summary":
        sys.exit(summary())
    else:
        print(__doc__)
        sys.exit(2)
