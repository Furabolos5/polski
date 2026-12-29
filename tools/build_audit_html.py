#!/usr/bin/env python3
"""Render PROJECT-AUDIT.md → PROJECT-AUDIT.html (self-contained, no external requests).
Run:  python tools/build_audit_html.py      (needs: pip install markdown)
"""
import os, re, html
import markdown

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
src = open(os.path.join(ROOT, "PROJECT-AUDIT.md"), encoding="utf-8").read()

SVG = """
<figure class="diagram">
<svg viewBox="0 0 900 600" xmlns="http://www.w3.org/2000/svg" role="img" aria-label="Architecture map">
  <defs><marker id="ar" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse"><path d="M0,0 L10,5 L0,10 z" fill="#6b6b6b"/></marker></defs>
  <style>
    .bx{fill:#fff;stroke:#d9d3ca;stroke-width:1.4}
    .pv{fill:#fbeaec;stroke:#c1121f;stroke-width:1.4}
    .t{font:700 14px ui-sans-serif,system-ui,sans-serif;fill:#1a1a1a}
    .s{font:12px ui-sans-serif,system-ui,sans-serif;fill:#6b6b6b}
    .ln{stroke:#6b6b6b;stroke-width:1.5;fill:none;marker-end:url(#ar)}
    .lb{font:600 11px ui-sans-serif,system-ui,sans-serif;fill:#c1121f}
    .zone{font:800 11px ui-monospace,monospace;letter-spacing:.12em;fill:#9a948a}
  </style>
  <text class="zone" x="20" y="24">PRIVATE (git-ignored)</text>
  <text class="zone" x="470" y="24">PUBLIC (GitHub Pages)</text>
  <line x1="450" y1="10" x2="450" y2="590" stroke="#e2ddd2" stroke-dasharray="6 6"/>
  <rect class="pv" x="20" y="40" width="400" height="80" rx="10"/>
  <text class="t" x="220" y="68" text-anchor="middle">Course memory</text>
  <text class="s" x="220" y="88" text-anchor="middle">log.md · state.json · PLAN-*.md</text>
  <text class="s" x="220" y="106" text-anchor="middle">archive/ · backups/ · progress/learner-summary.json</text>
  <rect class="bx" x="20" y="170" width="400" height="80" rx="10" style="stroke:#c1121f"/>
  <text class="t" x="220" y="198" text-anchor="middle">Scheduled task → lesson-generator.md</text>
  <text class="s" x="220" y="218" text-anchor="middle">backup · write lesson · update memory</text>
  <text class="s" x="220" y="236" text-anchor="middle">validate · build</text>
  <rect class="bx" x="20" y="300" width="400" height="70" rx="10"/>
  <text class="t" x="220" y="328" text-anchor="middle">content/*.json (hand-written)</text>
  <text class="s" x="220" y="348" text-anchor="middle">grammar · drills · production · speaking · listening · …</text>
  <rect class="bx" x="20" y="420" width="400" height="70" rx="10" style="stroke:#2d6a2d"/>
  <text class="t" x="220" y="448" text-anchor="middle">tools/build_site_data.py</text>
  <text class="s" x="220" y="468" text-anchor="middle">validate_course.py · course_tools.py · run_tests.py</text>
  <rect class="bx" x="470" y="170" width="410" height="80" rx="10"/>
  <text class="t" x="675" y="198" text-anchor="middle">lessons/day-NNN.html</text>
  <text class="s" x="675" y="218" text-anchor="middle">source lessons, rendered inside the app</text>
  <rect class="bx" x="470" y="300" width="410" height="90" rx="10"/>
  <text class="t" x="675" y="328" text-anchor="middle">data/*.js (generated, sanitised)</text>
  <text class="s" x="675" y="348" text-anchor="middle">lessons · vocab · sentences · questions · sessions</text>
  <text class="s" x="675" y="366" text-anchor="middle">+ one file per content dataset · sw.js</text>
  <rect class="bx" x="470" y="430" width="410" height="80" rx="10" style="stroke:#0b4f6c"/>
  <text class="t" x="675" y="458" text-anchor="middle">App: pages + app.js + engine.js + exercise-ui.js</text>
  <text class="s" x="675" y="478" text-anchor="middle">today · review · exercises · speaking · listening · …</text>
  <rect class="bx" x="470" y="540" width="410" height="46" rx="10" style="stroke:#8a6d1f"/>
  <text class="t" x="675" y="568" text-anchor="middle">localStorage pdi:v2:* (learner state) · SW cache</text>
  <path class="ln" d="M220,170 L220,120"/><text class="lb" x="228" y="150">reads / updates</text>
  <path class="ln" d="M420,210 L470,210"/><text class="lb" x="424" y="200">writes</text>
  <path class="ln" d="M220,370 L220,420"/>
  <path class="ln" d="M120,120 C60,250 60,380 120,420"/>
  <path class="ln" d="M420,455 L470,345"/><text class="lb" x="424" y="410">builds</text>
  <path class="ln" d="M675,250 L675,300"/><text class="lb" x="682" y="282">parsed</text>
  <path class="ln" d="M675,390 L675,430"/><text class="lb" x="682" y="414">&lt;script&gt;</text>
  <path class="ln" d="M675,510 L675,540"/>
  <path class="ln" d="M875,250 C900,320 900,420 870,440"/><text class="lb" x="806" y="420">fetch</text>
</svg>
<figcaption>Private course memory stays on the computer; the published app uses only lessons and sanitised generated data. Learner progress stays in the browser.</figcaption>
</figure>
"""

# replace the ASCII map (first fenced block) with the SVG
src_html = re.sub(r"```\n([^`]*?┌[^`]*?)```", "@@DIAGRAM@@", src, count=1, flags=re.S)
body = markdown.markdown(src_html, extensions=["tables", "fenced_code", "toc", "sane_lists"])
body = body.replace("<p>@@DIAGRAM@@</p>", SVG).replace("@@DIAGRAM@@", SVG)
# checklist boxes
body = body.replace("<li>[ ]", '<li class="chk"><input type="checkbox">')
# severity badges in findings table
body = re.sub(r"<td><strong>H</strong></td>", '<td><span class="sev h">H</span></td>', body)
body = re.sub(r"<td>L \(fixed\)</td>", '<td><span class="sev f">fixed</span></td>', body)
body = re.sub(r"<td><strong>M</strong></td>", '<td><span class="sev m">M</span></td>', body)
body = re.sub(r"<td>L</td>", '<td><span class="sev l">L</span></td>', body)
body = body.replace("<td>M</td>", '<td><span class="sev m">M</span></td>')

heads = re.findall(r'<h2 id="([^"]+)">(.*?)</h2>', body)
toc = "".join('<a href="#%s">%s</a>' % (i, re.sub("<[^>]+>", "", t)) for i, t in heads)

page = """<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Project audit — Polski dla inżynierów</title>
<style>
:root{color-scheme:light;--bg:#fbfaf8;--card:#fff;--ink:#1a1a1a;--muted:#6b6b6b;--line:#e6e2dc;--accent:#c1121f;
  --accent-soft:#fdf0f0;--blue:#0b4f6c;--blue-soft:#eef5f8;--gold:#8a6d1f;--gold-soft:#fbf6e8;--green:#2d6a2d;--green-soft:#eef7ee}
*{box-sizing:border-box}
body{margin:0;background:var(--bg);color:var(--ink);font:15.5px/1.6 "Iowan Old Style",Georgia,serif}
.layout{display:grid;grid-template-columns:250px minmax(0,1fr);max-width:1240px;margin:0 auto}
nav.toc{position:sticky;top:0;height:100vh;overflow:auto;padding:28px 18px;border-right:1px solid var(--line);
  font:13px/1.5 ui-sans-serif,system-ui,sans-serif}
nav.toc .k{font-size:10.5px;letter-spacing:.14em;text-transform:uppercase;color:var(--accent);font-weight:800;margin-bottom:10px}
nav.toc a{display:block;color:var(--muted);text-decoration:none;padding:4px 8px;border-radius:6px}
nav.toc a:hover{background:#f1eee9;color:var(--ink)}
nav.toc .back{margin-top:16px;border-top:1px solid var(--line);padding-top:12px}
main{padding:30px 34px 80px;min-width:0}
h1{font-size:32px;line-height:1.2;margin:0 0 14px;border-bottom:3px solid var(--accent);padding-bottom:12px}
h2{font:800 13px ui-sans-serif,system-ui,sans-serif;letter-spacing:.1em;text-transform:uppercase;color:var(--accent);
  margin:42px 0 12px;padding-bottom:6px;border-bottom:1px solid var(--line)}
h3{font-size:18px;margin:24px 0 8px;color:var(--blue)}
table{width:100%;border-collapse:collapse;margin:12px 0;font-size:14px;background:var(--card);display:block;overflow-x:auto}
th,td{border:1px solid var(--line);padding:7px 10px;text-align:left;vertical-align:top}
th{background:#f6f4f0;font:700 11px ui-sans-serif,system-ui,sans-serif;letter-spacing:.06em;text-transform:uppercase;color:var(--muted)}
code{font:12.5px ui-monospace,Menlo,Consolas,monospace;background:#f3f1ed;padding:1px 5px;border-radius:4px}
pre{background:#1f1f1f;color:#f3f1ed;padding:14px 16px;border-radius:10px;overflow:auto}
pre code{background:none;color:inherit;padding:0}
hr{border:0;border-top:1px solid var(--line);margin:24px 0}
.diagram{background:var(--card);border:1px solid var(--line);border-radius:12px;padding:14px;margin:14px 0}
.diagram svg{width:100%;height:auto}
.diagram figcaption{font:12px ui-sans-serif,system-ui,sans-serif;color:var(--muted);margin-top:6px}
.sev{display:inline-block;font:800 11px ui-sans-serif,system-ui,sans-serif;padding:2px 8px;border-radius:12px}
.sev.h{background:var(--accent);color:#fff}.sev.m{background:var(--gold-soft);color:var(--gold);border:1px solid var(--gold)}
.sev.l{background:#f1f1f1;color:#555}.sev.f{background:var(--green-soft);color:var(--green)}
li.chk{list-style:none;margin-left:-20px}
li.chk input{margin-right:8px;transform:scale(1.15)}
.stamp{font:12px ui-sans-serif,system-ui,sans-serif;color:var(--muted)}
@media(max-width:900px){.layout{grid-template-columns:1fr}nav.toc{position:static;height:auto;border-right:0;border-bottom:1px solid var(--line)}main{padding:22px 18px}}
@media print{nav.toc{display:none}.layout{display:block}body{background:#fff}}
</style>
</head>
<body>
<div class="layout">
<nav class="toc"><div class="k">Project audit</div>@@TOC@@
<div class="back"><a href="index.html">← Website home</a><a href="PROJECT-AUDIT.md">Markdown source</a></div></nav>
<main>
@@BODY@@
<p class="stamp">Generated from PROJECT-AUDIT.md by tools/build_audit_html.py.</p>
</main>
</div>
</body>
</html>
""".replace("@@TOC@@", toc).replace("@@BODY@@", body)

open(os.path.join(ROOT, "PROJECT-AUDIT.html"), "w", encoding="utf-8").write(page)
print("PROJECT-AUDIT.html written,", len(heads), "sections")
