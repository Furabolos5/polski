/* Flow tests: drives the main learning flows in jsdom and checks that state is recorded.
   Usage: cd tests && npm install && node flows_dom.js */
"use strict";
const path = require("path");
const { JSDOM, VirtualConsole } = require("jsdom");
const ROOT = path.resolve(__dirname, "..");
let failures = 0;
const store = {};
const storage = { getItem: k => (k in store ? store[k] : null), setItem: (k, v) => { store[k] = String(v); }, removeItem: k => { delete store[k]; },
  key: i => Object.keys(store)[i], get length() { return Object.keys(store).length; }, clear: () => { for (const k in store) delete store[k]; } };
const sleep = ms => new Promise(r => setTimeout(r, ms));
function check(name, cond, info) { if (!cond) { failures++; console.log("  ✗ " + name + (info ? " — " + info : "")); } else console.log("  ✓ " + name); }

async function open(page, wait) {
  const vc = new VirtualConsole(), errs = [];
  vc.on("jsdomError", e => errs.push(String(e.message || e).slice(0, 300)));
  const [file, q] = page.split("?");
  const [f2, hash] = file.split("#");
  const dom = await JSDOM.fromFile(path.join(ROOT, f2), {
    url: "file://" + path.join(ROOT, f2) + (q ? "?" + q.split("#")[0] : "") + (hash ? "#" + hash : (q && q.indexOf("#") > 0 ? "#" + q.split("#")[1] : "")),
    runScripts: "dangerously", resources: "usable", virtualConsole: vc, pretendToBeVisual: true,
    beforeParse(w) {
      Object.defineProperty(w, "localStorage", { value: storage, configurable: true });
      w.HTMLElement.prototype.scrollIntoView = function () {};
      w.scrollTo = function () {};
      w.HTMLMediaElement.prototype.play = () => Promise.resolve(); w.HTMLMediaElement.prototype.pause = function () {};
      w.matchMedia = () => ({ matches: false, addListener() {}, removeListener() {} });
      w.speechSynthesis = { getVoices: () => [{ lang: "pl-PL", name: "Test" }], cancel() {}, speak(u) { w.__spoken = u.text; if (u.onend) setTimeout(u.onend, 5); } };
      w.SpeechSynthesisUtterance = function (t) { this.text = t; };
      w.confirm = () => true;
    }
  });
  await sleep(wait || 2200);
  return { w: dom.window, d: dom.window.document, errs, $: s => dom.window.document.querySelector(s), $$: s => [...dom.window.document.querySelectorAll(s)] };
}
/* answer whatever exercise is on screen (correctly when the answer is known) */
async function answer(p, right) {
  const d = p.d, w = p.w;
  const ex = d.querySelector(".ex"); if (!ex) return false;
  const opt = d.querySelector(".opt:not([disabled])");
  if (opt) { const opts = p.$$(".opt"); opts[right ? 0 : opts.length - 1].click(); }
  else if (d.querySelector(".tokens:not(.built) .tok")) { while (d.querySelector(".tokens:not(.built) .tok")) d.querySelector(".tokens:not(.built) .tok").click(); const c = d.querySelector("[data-check]"); if (c) c.click(); }
  else if (d.querySelector(".ex .answer-row .input, .ex textarea.input")) { const i = d.querySelector(".ex .answer-row .input, .ex textarea.input"); i.value = right ? "Pracuję w stoczni od dwóch lat i projektuję kadłub" : "xyz"; const c = d.querySelector("[data-check]"); if (c) c.click(); }
  else if (d.querySelector("[data-reveal]")) { d.querySelector("[data-reveal]").click(); await sleep(50); const q = d.querySelector("[data-q='2']"); if (q) q.click(); }
  else if (d.querySelector("[data-skip]")) d.querySelector("[data-skip]").click();
  else if (d.querySelector("[data-q]")) d.querySelector("[data-q='1']").click();
  await sleep(120);
  const n = d.querySelector("[data-next]"); if (n) n.click();
  await sleep(120);
  return true;
}
const J = k => JSON.parse(store["pdi:v2:" + k] || "null");

(async () => {
  console.log("=== today: lesson → review → practice → speak → summary");
  let p = await open("today.html");
  check("placement card shown on first visit", !!p.$("#pl-save"));
  p.$("#pl-save").click(); await sleep(200);
  check("placement saved", J("learner").settings.placementDone === true);
  p.w.location.hash = "lesson"; await sleep(300);
  const markBtn = p.$("#l-done") || p.$("#l-skip");
  check("lesson step offers an action", !!markBtn);
  markBtn.click(); await sleep(400);
  check("lesson step done", J("days")[Object.keys(J("days"))[0]].steps.lesson === true);
  for (const step of ["review", "practice", "speak"]) {
    p.w.location.hash = step; await sleep(400);
    let n = 0;
    while (p.d.querySelector("#stage .ex:not(.ex-done)") && n < 40) { await answer(p, n % 3 !== 0); n++; }
    const cont = p.$("#cont"); if (cont) cont.click();
    await sleep(300);
    check(step + " step completed (" + n + " items)", Object.values(J("days"))[0].steps[step] === true);
  }
  p.w.location.hash = "done"; await sleep(300);
  check("summary shows 'Dzień zakończony'", /Dzień zakończony/.test(p.$("#stage").textContent));
  check("today without errors", p.errs.length === 0, p.errs.join(" | "));
  p.w.close();

  const V = J("vocab"), M = J("mistakes"), G = J("grammar");
  check("vocab memory has records", Object.keys(V).length > 5);
  const anyRec = Object.values(V).find(r => r.times_seen > 0);
  check("word record has spec fields", anyRec && ["first_seen", "last_seen", "times_seen", "times_correct", "times_wrong", "mastery_score", "current_state", "next_review", "review_interval", "streak", "last_error_type"].every(k => k in anyRec));
  check("mistakes recorded", M && M.length > 0);
  check("grammar topic records exist", G && Object.keys(G).length > 0);

  console.log("=== mistakes page");
  p = await open("mistakes.html");
  check("categories listed", p.$$("#cats .meter").length > 0);
  p.$("#practice").click(); await sleep(200);
  check("mistake practice starts", !!p.$("#play .ex"));
  check("mistakes page without errors", p.errs.length === 0, p.errs.join(" | ")); p.w.close();

  console.log("=== progress page");
  p = await open("progress.html");
  check("six mastery meters", p.$$("#mastery .meter").length === 6);
  check("vocab state chart", p.$$("#vstates .badge").length === 7);
  check("progress without errors", p.errs.length === 0, p.errs.join(" | ")); p.w.close();

  console.log("=== grammar topic flow");
  p = await open("grammar.html#case-gen");
  check("topic view shows explanation", /Dopełniacz/.test(p.$("#topic-view").textContent));
  p.$("#t-go").click(); await sleep(200);
  let k = 0; while (p.d.querySelector("#t-play .ex:not(.ex-done)") && k < 15) { await answer(p, true); k++; }
  check("topic drill answered (" + k + ")", k >= 5);
  check("grammar without errors", p.errs.length === 0, p.errs.join(" | ")); p.w.close();

  console.log("=== exercises library");
  for (const kind of ["vocab-cloze", "drill:aspect", "production:translate", "production:answer", "build", "dictation", "speak", "questions", "flash", "match"]) {
    p = await open("exercises.html?start=" + encodeURIComponent(kind), 2000);
    const ok = !!(p.$("#play .ex") || p.$("#play .opt") || p.$("#play #card"));
    check("exercise kind " + kind + " starts", ok, p.$("#play") && p.$("#play").textContent.slice(0, 80));
    if (p.errs.length) check(kind + " without errors", false, p.errs.join(" | "));
    p.w.close();
  }

  console.log("=== speaking: branching conversation");
  p = await open("speaking.html?convo=c2", 2500);
  check("conversation started", p.$$("#chat .line").length === 1);
  p.$("#turn textarea").value = "Poproszę kawę z mlekiem"; p.$("#send").click(); await sleep(100);
  check("branch to size question", /Dużą czy małą/.test(p.$("#chat").textContent));
  p.$("#turn textarea").value = "zupełnie coś innego"; p.$("#send").click(); await sleep(100);
  check("fallback offers hints", p.$$("#hints [data-h]").length > 0);
  check("speaking without errors", p.errs.length === 0, p.errs.join(" | ")); p.w.close();

  console.log("=== listening / writing / reading / history / scenarios / technical / cases");
  p = await open("listening.html");
  p.$("#texts [data-t]").click(); await sleep(100);
  p.$("#p1").click(); p.$("#chk").click(); await sleep(100);
  check("listening graded", p.$$("#texts .feedback").length > 0);
  check("listening without errors", p.errs.length === 0, p.errs.join(" | ")); p.w.close();

  p = await open("writing.html");
  p.$("[data-p]").click(); await sleep(100);
  p.$("#txt").value = "mam na imie Marek. Pracuje w stoczni i lubie zeglowac"; p.$("#chk").click(); await sleep(100);
  check("writing analysis flags missing diacritics", /Brak polskich znaków/.test(p.$("#fb").textContent));
  p.$("#save").click(); await sleep(100);
  check("writing saved", (J("writing") || []).length === 1);
  check("writing without errors", p.errs.length === 0, p.errs.join(" | ")); p.w.close();

  p = await open("reading.html");
  p.$("[data-t]").click(); await sleep(100); p.$("#chk").click(); await sleep(100);
  check("reading graded", p.$$(".feedback").length > 0);
  check("reading without errors", p.errs.length === 0, p.errs.join(" | ")); p.w.close();

  p = await open("history.html#h5");
  check("history module renders", /Niepodległość/.test(p.d.body.textContent));
  p.$("#drill").click(); await sleep(150);
  check("history sentence drill starts", !!p.$("#play .ex"));
  check("history without errors", p.errs.length === 0, p.errs.join(" | ")); p.w.close();

  p = await open("scenarios.html#sc-cafe");
  check("scenario dialogue renders", p.$$("#dlg .line").length >= 5);
  p.$("#role").click(); await sleep(150);
  check("role-play starts", !!p.$("#play .ex"));
  check("scenarios without errors", p.errs.length === 0, p.errs.join(" | ")); p.w.close();

  p = await open("technical.html");
  check("technical groups render", p.$$("#groups section").length >= 8);
  p.$("[data-add='hull']").click(); await sleep(100);
  p.$("[data-practice='hull']").click(); await sleep(150);
  check("technical practice starts", !!p.$("#play .ex"));
  check("technical without errors", p.errs.length === 0, p.errs.join(" | ")); p.w.close();

  p = await open("cases.html");
  check("visualizer shows 7 cases", p.$$("#vis .vis-row").length === 7);
  p.$("#v-adj").value = "nowy"; p.$("#v-adj").dispatchEvent(new p.w.Event("change")); await sleep(50);
  check("adjective agreement shown", /nowego/.test(p.$("#vis").textContent));
  check("cases without errors", p.errs.length === 0, p.errs.join(" | ")); p.w.close();

  p = await open("vocabulary.html?state=weak");
  check("vocabulary renders", !!p.$("#count").textContent);
  p.w.close();

  console.log("\n" + (failures ? failures + " FAILED" : "ALL PASSED"));
  process.exit(failures ? 1 : 0);
})();
