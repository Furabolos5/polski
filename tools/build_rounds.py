#!/usr/bin/env python3
"""Units for the 5-minute rounds on the home page (index.html): data/rounds.js.

Called by build_site_data.py. Three tracks, all from existing sources:
  everyday  content/scenarios.json   dialogues + key phrases
  ships     content/technical.json   glossary terms with example sentences, five at a time
  lessons   every chapter: content/short.txt (hand-written A1 version: 5 words, a tip, 4 lines) first,
            then a few more words and short sentences from lessons/day-NNN.html for the longer round.
            A chapter without a block in short.txt still appears, with words and sentences from the lesson.
Unit: {id, t: Polish title, en, lines: [[speaker, pl, en]], items: [[pl, en]], short: n, tip}
short = how many of the items belong to the short version (its lines are always the first four).
"""
import re

import pdi_common as C

LEVELS = ["A1", "A2", "A2+", "B1"]


def read_short():
    """content/short.txt -> {day: {items, tip, lines}}"""
    import os
    out, path = {}, os.path.join(C.CONTENT_DIR, "short.txt")
    if not os.path.exists(path):
        return out
    parts = re.split(r"^@(\d+)\s*$", C.read(path), flags=re.M)[1:]
    for day, block in zip(parts[::2], parts[1::2]):
        rows = [r.strip() for r in block.strip().split("\n") if r.strip()]
        items = [x.strip().split(" = ", 1) for x in rows[0].split(" ; ") if " = " in x]
        tip = next((r[2:] for r in rows if r.startswith("? ")), "")
        lines = [r.split(" = ", 1) for r in rows[1:] if " = " in r and not r.startswith("? ")]
        out[int(day)] = {"items": items, "tip": tip, "lines": [["AB"[i % 2], pl, en] for i, (pl, en) in enumerate(lines)]}
    return out


def lesson_unit(day, path, short):
    from bs4 import BeautifulSoup
    soup = BeautifulSoup(C.read(path), "html.parser")
    L = C.parse_lesson(path)
    items, seen = [], set()
    for row in soup.select("div.vrow .vhead"):
        w, e = row.find(class_="w"), row.find(class_="e")
        if not w or not e:
            continue
        ws = re.split(r"\s+·\s+", re.sub(r"\s+", " ", w.get_text()).strip())
        es = re.split(r"\s+·\s+", re.sub(r"\s+", " ", e.get_text()).strip())
        pl = re.sub(r"\s*\([^)]*\)", "", ws[0]).split(" / ")[0].strip()
        en = re.sub(r"\s*\([^)]*\)", "", es[0]).strip()
        en = re.split(r"\s*[;→↔]\s*|, to switch", en)[0].strip()
        if not pl or not en or len(pl) > 34 or len(en) > 44 or re.search(r"[\[\]←+=…]", pl) or en in seen:
            continue
        seen.add(en)
        items.append([pl, en])
    lines = []
    for s in L["sentences"]:
        who = ""
        pl, en = s["pl"], s["en"]
        m, k = re.match(r"^([^:.,?!„]{2,24}):\s+(.*)$", pl), re.match(r"^([^:.,?!“]{2,24}):\s+(.*)$", en)
        if m and (k or m.group(1).istitle() or m.group(1).isupper()):
            who, pl, en = m.group(1).capitalize(), m.group(2), k.group(2) if k else en
        if 3 <= len(pl.split()) <= 13:
            lines.append([who, pl, en])
    lines.sort(key=lambda x: len(x[1].split()))
    unit = {"id": "d%d" % day, "day": day, "t": L["pl"], "en": L["en"]}
    if not short:
        unit.update(items=items[:8], lines=lines[:6], short=min(5, len(items)), tip="")
        return unit
    have = {w.lower() for w, _ in short["items"]} | {e.lower() for _, e in short["items"]}
    said = {l[1] for l in short["lines"]}
    extra = [i for i in items if i[0].lower() not in have and i[1].lower() not in have]
    unit.update(items=short["items"] + extra[:4], lines=short["lines"] + [l for l in lines if len(l[1].split()) <= 9 and l[1] not in said][:2],
                short=len(short["items"]), tip=short["tip"])
    return unit


def build_rounds(content):
    everyday = []
    scs = (content.get("scenarios") or {}).get("scenarios", [])
    for sc in sorted(scs, key=lambda s: LEVELS.index(s.get("level", "A2"))):
        everyday.append({"id": sc["id"], "lv": sc.get("level", "A2"), "t": sc["title"], "en": sc["en"],
                         "lines": sc["lines"], "items": sc["phrases"], "talk": True})
    ships = []
    for g in (content.get("technical") or {}).get("groups", []):
        terms = [t for t in g["terms"] if t.get("ex") and t.get("exEn")]
        n = max(1, round(len(terms) / 5))
        for i in range(n):
            part = terms[i * len(terms) // n:(i + 1) * len(terms) // n]
            ships.append({"id": "t-%s-%d" % (g["id"], i + 1), "t": g["title"] + (" %d" % (i + 1) if n > 1 else ""),
                          "en": g["en"] + (" %d" % (i + 1) if n > 1 else ""),
                          "items": [[t["pl"], t["en"]] for t in part], "lines": [["", t["ex"], t["exEn"]] for t in part]})
    short = read_short()
    lessons = [lesson_unit(d, p, short.get(d)) for d, p in C.lesson_files()]
    missing = [u["day"] for u in lessons if u["day"] not in short]
    if missing:
        print("  note: no short version in content/short.txt for day(s) " + ", ".join(map(str, missing)))
    return {"everyday": everyday, "ships": ships, "lessons": lessons}


def build_lesson_scripts():
    """data/lesson/day-NNN.js — each lesson as a script, so lesson.html can show it when opened from disk."""
    import json
    import os
    out = os.path.join(C.DATA_DIR, "lesson")
    os.makedirs(out, exist_ok=True)
    for day, path in C.lesson_files():
        s = C.read(path)
        s = s[s.find("<body"):]
        js = json.dumps(s, ensure_ascii=False).replace("</", "<\\/")
        with open(os.path.join(out, "day-%03d.js" % day), "w", encoding="utf-8") as f:
            f.write('var PDI=window.PDI=window.PDI||{};PDI.lessonHtml=PDI.lessonHtml||{};PDI.lessonHtml[%d]=%s;\n' % (day, js))
