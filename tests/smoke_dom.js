/* DOM smoke test: loads every page in jsdom (as file:// and, if a server URL is given, over http),
   checks that the shell renders, that there are no script errors, and drives a few interactions.
   Usage:  cd tests && npm install && node smoke_dom.js [http://localhost:8765/]
   (jsdom is the only dependency; it is listed in tests/package.json) */
"use strict";
const path = require("path");
const fs = require("fs");
const { JSDOM, VirtualConsole } = require("jsdom");
const ROOT = path.resolve(__dirname, "..");
const BASE = process.argv[2] || null;
const PAGES = fs.readdirSync(ROOT).filter(f => f.endsWith(".html") && !/^(PROJECT-AUDIT|index)/.test(f));   // index.html has its own test below
let failures = 0;

function fakeStorage() {
  const m = {};
  return { getItem: k => (k in m ? m[k] : null), setItem: (k, v) => { m[k] = String(v); }, removeItem: k => { delete m[k]; },
    clear: () => { for (const k in m) delete m[k]; }, key: i => Object.keys(m)[i], get length() { return Object.keys(m).length; }, _m: m };
}
const shared = fakeStorage();   // one learner across pages, like a real browser

async function load(page, opts = {}) {
  const vc = new VirtualConsole(), errs = [];
  vc.on("jsdomError", e => errs.push(String(e.message || e).slice(0, 300)));
  vc.on("error", e => errs.push(String(e).slice(0, 300)));
  const [file, query] = page.split("?");
  const cfg = {
    runScripts: "dangerously", resources: "usable", virtualConsole: vc, pretendToBeVisual: true,
    beforeParse(w) {
      Object.defineProperty(w, "localStorage", { value: shared, configurable: true });
      w.HTMLElement.prototype.scrollIntoView = function () {};
      w.scrollTo = function () {};
      w.HTMLMediaElement.prototype.play = () => Promise.resolve(); w.HTMLMediaElement.prototype.pause = function () {};
      w.matchMedia = w.matchMedia || (() => ({ matches: false, addListener() {}, removeListener() {} }));
      w.speechSynthesis = { getVoices: () => [{ lang: "pl-PL", name: "Test PL" }], cancel() {}, speak(u) { w.__spoken = u.text; if (u.onend) u.onend(); } };
      w.SpeechSynthesisUtterance = function (t) { this.text = t; };
      w.confirm = () => true;
      if (opts.http) w.fetch = (u, o) => fetch(new URL(u, w.location.href).href, o);
    }
  };
  const dom = opts.http ? await JSDOM.fromURL(BASE + page, cfg)
    : await JSDOM.fromFile(path.join(ROOT, file), { ...cfg, url: "file://" + path.join(ROOT, file) + (query ? "?" + query : "") });
  await new Promise(r => setTimeout(r, opts.wait || 2500));
  return { dom, w: dom.window, d: dom.window.document, errs };
}
function check(name, cond, info) {
  if (!cond) { failures++; console.log("  ✗ " + name + (info ? " — " + info : "")); }
  else console.log("  ✓ " + name);
}

(async () => {
  for (const mode of BASE ? ["file", "http"] : ["file"]) {
    console.log("\n=== mode: " + mode);
    for (const p of PAGES) {
      const r = await load(p, { http: mode === "http" });
      const nav = r.d.querySelectorAll(".sidebar .navlink").length;
      const err = r.d.querySelector(".error-state");
      check(p + " renders shell (" + nav + " links)", nav >= 20);
      check(p + " no script errors", r.errs.length === 0, r.errs.join(" | "));
      check(p + " no error state", !err, err && err.textContent);
      r.w.close();
    }
  }
  // interactions
  console.log("\n=== interactions");
  let r = await load("review.html");
  r.d.querySelector("#go").click();
  await new Promise(x => setTimeout(x, 300));
  let answered = 0;
  for (let i = 0; i < 6; i++) {
    const opt = r.d.querySelector(".opt:not([disabled])"), inp = r.d.querySelector(".ex .input"), tok = r.d.querySelector(".tokens:not(.built) .tok");
    if (opt) opt.click();
    else if (tok) { while (r.d.querySelector(".tokens:not(.built) .tok")) r.d.querySelector(".tokens:not(.built) .tok").click(); const c = r.d.querySelector("[data-check]"); if (c) c.click(); }
    else if (inp) { inp.value = "test"; const c = r.d.querySelector("[data-check]"); if (c) c.click(); }
    else { const q = r.d.querySelector("[data-reveal]") || r.d.querySelector("[data-skip]") || r.d.querySelector("[data-q]"); if (q) q.click(); const q2 = r.d.querySelector("[data-q]"); if (q2) q2.click(); }
    await new Promise(x => setTimeout(x, 200));
    const n = r.d.querySelector("[data-next]"); if (n) { answered++; n.click(); }
    await new Promise(x => setTimeout(x, 200));
  }
  check("review player answers items (" + answered + ")", answered >= 3);
  check("review recorded attempts", JSON.parse(shared.getItem("pdi:v2:days") || "{}") && Object.values(JSON.parse(shared.getItem("pdi:v2:days"))).some(d => d.n > 0));
  check("review interactions without errors", r.errs.length === 0, r.errs.join(" | "));
  r.w.close();

  r = await load("lesson.html?d=12");
  check("lesson renders directly (vocab rows)", r.d.querySelectorAll(".lesson-doc .vrow").length > 5, r.d.querySelector("#lesson") && r.d.querySelector("#lesson").textContent.slice(0, 200));
  const vh = r.d.querySelector(".lesson-doc .vhead"); if (vh) vh.click();
  check("lesson vocab row toggles", vh && vh.parentNode.classList.contains("open"));
  const done = r.d.querySelector("#complete"); if (done) done.click();
  await new Promise(x => setTimeout(x, 300));
  check("lesson completion stored", JSON.parse(shared.getItem("pdi:v2:lessons") || "{}")["12"] !== undefined);
  check("lesson page without errors", r.errs.length === 0, r.errs.join(" | "));
  r.w.close();

  r = await load("index.html");
  check("home offers one start button", r.d.querySelectorAll("#start").length === 1);
  check("home lists scenes", r.d.querySelectorAll("#units [data-u]").length >= 9);
  r.d.querySelector("#start").click();
  check("a round starts with a conversation", !!r.d.querySelector("#play .chat .msg"));
  check("home without errors", r.errs.length === 0, r.errs.join(" | "));
  r.w.close();

  console.log("\n" + (failures ? failures + " FAILED" : "ALL PASSED"));
  process.exit(failures ? 1 : 0);
})();
