#!/usr/bin/env python3
"""Run every check: course validation, Python parser tests, engine unit tests (Node) and — if jsdom is
installed in tests/node_modules — the DOM smoke and flow tests.

    python tools/run_tests.py            (all available)
    python tools/run_tests.py --quick    (skip the slower DOM tests)

One-time setup for the DOM tests:  cd tests && npm install
"""
import os
import shutil
import subprocess
import sys

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))


def step(name, cmd, cwd=ROOT):
    print("\n=== %s" % name)
    r = subprocess.run(cmd, cwd=cwd)
    ok = r.returncode == 0
    print(">>> %s: %s" % (name, "OK" if ok else "FAILED"))
    return ok


def main():
    results = []
    results.append(step("course validation", [sys.executable, "tools/validate_course.py", "--quiet"]))
    results.append(step("python parser/data tests", [sys.executable, "-m", "unittest", "-q", "tests.test_build"]))
    node = shutil.which("node")
    if node:
        results.append(step("engine unit tests", [node, "tests/test_engine.js"]))
        if "--quick" not in sys.argv:
            if os.path.isdir(os.path.join(ROOT, "tests", "node_modules", "jsdom")):
                results.append(step("DOM smoke test (all pages)", [node, "tests/smoke_dom.js"]))
                results.append(step("DOM flow tests", [node, "tests/flows_dom.js"]))
            else:
                print("\n(jsdom not installed — run `cd tests && npm install` to enable the DOM tests)")
    else:
        print("\n(node not found — engine and DOM tests skipped)")
    print("\n%d/%d test groups passed." % (sum(results), len(results)))
    sys.exit(0 if all(results) else 1)


if __name__ == "__main__":
    main()
