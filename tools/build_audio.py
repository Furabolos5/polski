#!/usr/bin/env python3
"""Generate natural Polish audio (Microsoft Edge neural voices, free) for the texts the app speaks.

    pip install edge-tts
    python tools/build_audio.py            # generate missing clips, rewrite audio/index.js
    python tools/build_audio.py --dry-run  # only count what would be generated
    python tools/build_audio.py --limit 50 # generate at most 50 new clips (for a test)

Every spoken string is normalised exactly like PDI.speech.speak() does (tags stripped, whitespace
collapsed), hashed, and saved as audio/<hash>.mp3. The app looks the text up by the same hash and
plays the clip; any string without a clip falls back to the browser's speech synthesis, so a
missing clip is never an error. Re-run after new lessons/content are built: existing clips are kept.

The hash (two FNV-1a 32-bit passes over UTF-16 code units) must match audioKey() in assets/app.js.
"""
import asyncio
import glob
import json
import os
import re
import struct
import sys

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
DATA = os.path.join(ROOT, "data")
OUT = os.path.join(ROOT, "audio")
FEMALE, MALE = "pl-PL-ZofiaNeural", "pl-PL-MarekNeural"
CONCURRENCY = 6
LETTERS = re.compile(r"[A-Za-ząćęłńóśźżĄĆĘŁŃÓŚŹŻ]")


def audio_key(text):
    units = struct.unpack("<%dH" % (len(text.encode("utf-16-le")) // 2), text.encode("utf-16-le"))
    out = ""
    for seed in (2166136261, 0x9747B28C):
        h = seed
        for u in units:
            h = ((h ^ u) * 16777619) & 0xFFFFFFFF
        out += "%08x" % h
    return out


def normalise(s):
    return re.sub(r"\s+", " ", re.sub(r"<[^>]+>", "", s)).strip()


def load(name):
    p = os.path.join(DATA, name + ".js")
    if not os.path.exists(p):
        return None
    s = open(p, encoding="utf-8").read().strip().rstrip(";")
    return json.loads(s[s.index("=", s.index("PDI.data[")) + 1:])


def collect():
    """-> {normalised text: voice}; the first role that claims a text decides its voice."""
    found = {}

    def add(text, voice=FEMALE):
        if not isinstance(text, str):
            return
        t = normalise(text)
        if t and LETTERS.search(t) and len(t) <= 700 and t not in found:
            found[t] = voice

    for v in load("vocab") or []:
        add(v.get("l"))
        add(v.get("w"))
    for s in load("sentences") or []:
        add(s.get("pl"))
    d = load("listening") or {}
    for t in d.get("texts", []):
        add(t.get("text", "").replace(" — ", ". "))       # listening.html does the same replace
    d = load("conversations") or {}
    for c in d.get("conversations", []):
        for n in c.get("nodes", {}).values():
            add(n.get("say"))
            for r in n.get("replies", []):
                add(r.get("hint"), MALE)                   # the learner's side
    d = load("scenarios") or {}
    for sc in d.get("scenarios", []):
        for ln in sc.get("lines", []):
            if len(ln) >= 2:
                add(ln[1], MALE if ln[0] == "B" else FEMALE)
        for ph in sc.get("phrases", []) or []:
            add(ph[0] if isinstance(ph, list) else ph)
    for key in ("reading", "history"):
        d = load(key) or {}
        for m in d.get("texts", d.get("modules", [])):
            lines = [x[0] for x in m.get("text", []) if isinstance(x, list) and x]
            for x in lines:
                add(x)
            add(" ".join(lines))                           # "read it all aloud" buttons
            for vv in m.get("vocab", []) or []:
                add(vv[0] if isinstance(vv, list) else vv)
    d = load("speaking") or {}
    for t in d.get("scripted", []):
        add(t.get("model"))
        for p in t.get("phrases", []) or []:
            add(p[0] if isinstance(p, list) else p)
    for t in d.get("free", []):
        for q in t.get("questions", []) or []:
            add(q)
    d = load("rounds") or {}
    for u in d.get("lessons", []):                         # chapters on the home page
        for it in u.get("items", []):
            add(it[0])
        for ln in u.get("lines", []):
            add(ln[1], MALE if ln[0] == "B" else FEMALE)
    d = load("technical") or {}
    for g in d.get("groups", []):
        for t in g.get("terms", []):
            add(t.get("pl"))
            add(t.get("ex"))
    return found


async def synth(items, limit):
    import edge_tts
    os.makedirs(OUT, exist_ok=True)
    todo = [(t, v) for t, v in items if not os.path.exists(os.path.join(OUT, audio_key(t) + ".mp3"))]
    if limit:
        todo = todo[:limit]
    sem, done, failed = asyncio.Semaphore(CONCURRENCY), [0], []

    async def one(text, voice):
        path = os.path.join(OUT, audio_key(text) + ".mp3")
        async with sem:
            for attempt in range(4):
                try:
                    await edge_tts.Communicate(text, voice, proxy=os.environ.get("HTTPS_PROXY")).save(path + ".part")
                    os.replace(path + ".part", path)
                    break
                except Exception as e:                   # network hiccup / throttling: back off, retry
                    await asyncio.sleep(1.5 * (attempt + 1))
                    if attempt == 3:
                        failed.append((text, repr(e)))
        done[0] += 1
        if done[0] % 100 == 0 or done[0] == len(todo):
            print("  %d / %d" % (done[0], len(todo)), flush=True)

    await asyncio.gather(*(one(t, v) for t, v in todo))
    return failed


def write_index(texts):
    keys = sorted({audio_key(t) for t in texts if os.path.exists(os.path.join(OUT, audio_key(t) + ".mp3"))})
    with open(os.path.join(OUT, "index.js"), "w", encoding="utf-8") as f:
        f.write('var PDI=window.PDI=window.PDI||{};PDI.audioIndex=%s;\n' % json.dumps(keys))
    return len(keys)


def main():
    dry = "--dry-run" in sys.argv
    limit = int(sys.argv[sys.argv.index("--limit") + 1]) if "--limit" in sys.argv else 0
    found = collect()
    items = sorted(found.items())
    have = sum(os.path.exists(os.path.join(OUT, audio_key(t) + ".mp3")) for t, _ in items)
    chars = sum(len(t) for t, _ in items)
    print("%d texts to voice (%d chars), %d clips already exist" % (len(items), chars, have))
    if dry:
        return 0
    failed = asyncio.run(synth(items, limit))
    n = write_index(found)
    size = sum(os.path.getsize(p) for p in glob.glob(os.path.join(OUT, "*.mp3")))
    print("audio/index.js lists %d clips; audio/ is %.1f MB" % (n, size / 1e6))
    for t, e in failed:
        print("FAILED:", t[:60], e)
    return 1 if failed else 0


if __name__ == "__main__":
    sys.exit(main())
