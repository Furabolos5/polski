#!/usr/bin/env python3
"""Publish new lessons: commit and push if the course changed and is safe to publish.

    python tools/publish.py          # waits until no file changed for 15 minutes
    python tools/publish.py --now    # no waiting

Writes one line per action to backups/publish.log (private).
"""
import datetime
import os
import re
import subprocess
import sys
import time

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
QUIET_SECONDS = 15 * 60
NO_WINDOW = getattr(subprocess, "CREATE_NO_WINDOW", 0)


def run(*cmd):
    env = dict(os.environ, GIT_TERMINAL_PROMPT="0", GCM_INTERACTIVE="never", PYTHONIOENCODING="utf-8")
    return subprocess.run(cmd, cwd=ROOT, env=env, capture_output=True, encoding="utf-8",
                          errors="replace", creationflags=NO_WINDOW, timeout=900)


def log(message):
    os.makedirs(os.path.join(ROOT, "backups"), exist_ok=True)
    line = "%s  %s" % (datetime.datetime.now().isoformat(" ", "seconds"), message)
    with open(os.path.join(ROOT, "backups", "publish.log"), "a", encoding="utf-8") as f:
        f.write(line + "\n")
    if sys.stdout:
        print(line)


def still_being_written():
    files = run("git", "ls-files", "-z", "-m", "-o", "--exclude-standard").stdout.split("\0")
    files += ["state.json", "log.md"]
    times = [os.path.getmtime(os.path.join(ROOT, f)) for f in files if f and os.path.exists(os.path.join(ROOT, f))]
    return bool(times) and time.time() - max(times) < QUIET_SECONDS


def personal_data():
    """Added lines that mention the computer user's name or a local path."""
    user = os.environ.get("USERNAME", "")
    words = [r"[A-Z]:\\+Users", r"[\w.+-]+@gmail\.com"]
    if len(user) > 3:
        words.append(r"\b(?:%s|%sa)\b" % (re.escape(user), re.escape(user[:-1])))
    pattern = re.compile("|".join(words), re.I)
    diff = run("git", "diff", "--cached", "--unified=0", "--no-color").stdout
    return [m.group(0) for ln in diff.split("\n") if ln.startswith("+") for m in [pattern.search(ln)] if m]


def main():
    changed = run("git", "status", "--porcelain").stdout.strip()
    ahead = run("git", "rev-list", "--count", "origin/main..HEAD").stdout.strip()
    if not changed and ahead in ("", "0"):
        return 0
    if changed:
        if "--now" not in sys.argv and still_being_written():
            return 0
        check = run(sys.executable, "tools/validate_course.py")
        if check.returncode:
            log("NOT published: course validation failed")
            return 1
        run("git", "add", "-A")
        found = personal_data()
        if found:
            run("git", "reset", "-q")
            log("NOT published: personal data in new text (%d lines)" % len(found))
            return 1
        meta = re.search(r'"lastDay":\s*(\d+)', open(os.path.join(ROOT, "data", "meta.js"), encoding="utf-8").read())
        commit = run("git", "commit", "-q", "-m", "Update course up to day %s" % (meta.group(1) if meta else "?"))
        if commit.returncode:
            log("NOT published: commit failed: " + commit.stderr.strip()[-200:])
            return 1
    push = run("git", "push", "-q", "origin", "main")
    if push.returncode:
        log("push failed: " + push.stderr.strip()[-200:])
        return 1
    log("published " + run("git", "log", "-1", "--format=%h %s").stdout.strip())
    return 0


if __name__ == "__main__":
    sys.exit(main())
