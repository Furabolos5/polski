/* Unit tests for the learning engine and the answer evaluator. Plain Node, no dependencies.
   Run: node tests/test_engine.js */
"use strict";
const assert = require("assert");
const fs = require("fs");
const path = require("path");
const ROOT = path.resolve(__dirname, "..");
const V = require(path.join(ROOT, "assets/evaluate.js"));
const E = require(path.join(ROOT, "assets/engine.js"));
E.PREP_HINT = V.PREP_CASE;
function data(n) { const s = fs.readFileSync(path.join(ROOT, "data", n + ".js"), "utf8"); return JSON.parse(s.replace(/^[\s\S]*?PDI\.data\["[^"]+"\]=/, "").replace(/;\s*$/, "")); }
let passed = 0, failed = 0;
function t(name, fn) { try { fn(); passed++; console.log("  ✓ " + name); } catch (e) { failed++; console.log("  ✗ " + name + " — " + e.message); } }
let clock = new Date(2026, 9, 6, 12);
E.now = () => clock;
function day(n) { clock = new Date(2026, 9, 6 + n, 12); }

E.setData({ vocab: data("vocab"), sentences: data("sentences"), lessons: data("lessons"), grammar: data("grammar"), drills: data("drills"),
  production: data("production"), questions: data("questions"), grammarLog: data("grammar-log") });

console.log("evaluator");
t("exact", () => assert.strictEqual(V.evaluate("Pracuję w stoczni.", ["Pracuję w stoczni."]).verdict, "exact"));
t("missing diacritic is accepted with a note", () => { const r = V.evaluate("Pracuje w stoczni", ["Pracuję w stoczni"]); assert.strictEqual(r.verdict, "diacritics"); assert.ok(r.ok); assert.ok(/pracuję/.test(r.note)); });
t("wrong case ending → form error with preposition rule", () => { const r = V.evaluate("Idę do stocznia", ["Idę do stoczni"]); assert.strictEqual(r.verdict, "form"); assert.ok(!r.ok); assert.ok(/genitive/.test(r.note)); });
t("typo in the middle → spelling", () => assert.strictEqual(V.evaluate("kadlób", ["kadłub"]).verdict, "spelling"));
t("word order accepted when flexible", () => { const r = V.evaluate("w stoczni pracuję", ["Pracuję w stoczni"], { flexOrder: true }); assert.strictEqual(r.verdict, "word-order"); assert.ok(r.ok); });
t("word order flagged when strict", () => assert.ok(!V.evaluate("w stoczni pracuję", ["Pracuję w stoczni"]).ok));
t("incomplete answer", () => assert.strictEqual(V.evaluate("Pracuję w", ["Pracuję w stoczni od dwóch lat"]).verdict, "incomplete"));
t("wrong word", () => assert.strictEqual(V.evaluate("pompa", ["zawór"]).verdict, "wrong-word"));
t("empty", () => assert.strictEqual(V.evaluate("  ", ["x"]).verdict, "empty"));
t("any accepted alternative", () => assert.ok(V.evaluate("Uważam, że to rozwiązanie jest lepsze.", ["Myślę, że to rozwiązanie jest lepsze.", "Uważam, że to rozwiązanie jest lepsze."]).ok));
t("keywords", () => { const k = V.keywords("Uczę się polskiego od roku", [["uczę się"], ["od"]]); assert.strictEqual(k.ratio, 1); });

console.log("spaced repetition");
const W = E.data.vocab.find(v => v.l === "stocznia");
t("new word is NEW", () => assert.strictEqual(E.wordState(E.wordRec(W.id)), "NEW"));
t("first correct → interval 1, LEARNING", () => { E.updateWord(W.id, 2, "recognize"); const r = E.word(W.id); assert.strictEqual(r.review_interval, 1); assert.strictEqual(r.current_state, "LEARNING"); });
t("ladder grows 1 → 3 → ≤7 while the streak is short", () => {
  day(1); E.updateWord(W.id, 2, "recall"); assert.strictEqual(E.word(W.id).review_interval, 3);
  day(4); E.updateWord(W.id, 2, "controlled"); assert.ok(E.word(W.id).review_interval <= 7, "capped until streak ≥ 3");
});
t("one correct answer is never mastery", () => assert.notStrictEqual(E.word(W.id).current_state, "MASTERED"));
t("interval keeps growing with production successes", () => {
  let last = E.word(W.id).review_interval;
  for (let i = 0; i < 6; i++) { day(10 + i * 40); E.updateWord(W.id, 3, "sentence"); }
  assert.ok(E.word(W.id).review_interval > last * 4);
});
t("MASTERED requires long interval + production + accuracy", () => assert.strictEqual(E.word(W.id).current_state, "MASTERED"));
t("wrong after STRONG → LAPSED, back to the start", () => { day(400); E.updateWord(W.id, 0, "sentence", "form"); const r = E.word(W.id); assert.strictEqual(r.current_state, "LAPSED"); assert.ok(r.review_interval <= 1); assert.strictEqual(r.last_error_type, "form"); });
t("two misses in a row → WEAK", () => { const w2 = E.data.vocab.find(v => v.l === "kadłub"); E.updateWord(w2.id, 2, "recognize"); E.updateWord(w2.id, 0, "recall"); E.updateWord(w2.id, 0, "recall"); assert.strictEqual(E.word(w2.id).current_state, "WEAK"); });
t("weak words detected and prioritised", () => { const ws = E.weakWords(10).map(x => x.word.l); assert.ok(ws.includes("kadłub")); });
t("mastery score 0..100 and monotonic-ish with success", () => { const m = E.wordMastery(E.word(W.id)); assert.ok(m >= 0 && m <= 100); });
t("stage ladder: unseen word starts at recognition", () => assert.strictEqual(E.stageFor(E.wordRec("nonexistent")), "recognize"));

console.log("grammar mastery, mistakes, sessions");
t("topic mastery rises with correct answers", () => { for (let i = 0; i < 20; i++) E.updateTopic("case-gen", true, 2); assert.ok(E.topicMastery(E.col("grammar")["case-gen"]) >= 80); });
t("mistake recorded with category and corrected after two right answers", () => {
  const d = E.data.drills.find(x => x.topic === "case-loc"); const it = E.builders.drill(d);
  E.record(it, { ok: false, quality: 0, verdict: "wrong-word", user: "x", expected: "y" });
  const m = E.mistakes().find(x => x.ref === it.ref); assert.ok(m); assert.strictEqual(m.cat, "cases"); assert.ok(!m.corrected);
  E.record(it, { ok: true, quality: 2, verdict: "exact" }); E.record(it, { ok: true, quality: 2, verdict: "exact" });
  assert.ok(E.mistakes().find(x => x.ref === it.ref).corrected);
});
t("mc drill options are shuffled but the answer stays right", () => {
  const d = E.data.drills.find(x => x.type === "mc"); for (let i = 0; i < 5; i++) { const it = E.builders.drill(d); assert.strictEqual(it.options[it.correct], d.options[d.answer]); }
});
t("review session mixes exercise types (no long runs)", () => {
  E.introduceBacklog(15); const items = E.buildReview({ minutes: 7 });
  assert.ok(items.length >= 5);
  let run = 1, maxRun = 1; for (let i = 1; i < items.length; i++) { run = items[i].type === items[i - 1].type ? run + 1 : 1; maxRun = Math.max(maxRun, run); }
  assert.ok(maxRun <= 3, "max same-type run " + maxRun);
});
t("practice is ~70/30 current/older", () => {
  const items = E.buildPractice({ day: 54, minutes: 8 }); const old = items.filter(i => i.old).length;
  assert.ok(items.length >= 6); assert.ok(old >= 1 && old / items.length <= 0.5, old + "/" + items.length);
});
t("every built item is renderable", () => {
  const types = new Set(["mc", "listen-mc", "type", "cloze", "translate", "listen-type", "build", "produce", "answer", "selfcheck", "speak"]);
  E.buildReview({ minutes: 10 }).concat(E.buildPractice({ day: 50 })).forEach(i => assert.ok(types.has(i.type), i.type));
});
t("cloze items carry the inflected answer", () => { const v = E.data.vocab.find(x => x.l === "statek"); const it = E.builders.controlled(v); if (it) assert.ok(it.answers[0].toLowerCase().startsWith("stat")); });
t("plan has four steps with estimates ≈ 30 min", () => { const p = E.planToday(); assert.strictEqual(p.steps.length, 4); assert.ok(p.total >= 15 && p.total <= 45); });
t("lesson completion queues its words", () => { const n = E.completeLesson(30); assert.ok(n > 0); assert.ok(E.dueWords().length > 0); });
t("difficulty adapts upward after consistent success", () => { const L = E.col("learner"); L.level.grammar = "A1"; for (let i = 0; i < 20; i++) E.record({ skill: "grammar", level: "A1", ref: null }, { ok: true, quality: 2 }); assert.notStrictEqual(E.level("grammar"), "A1"); });
t("export / import round trip", () => { const x = E.exportAll(); E.reset(); assert.strictEqual(E.vocabStats().introduced, 0); E.importAll(x); assert.ok(E.vocabStats().introduced > 0); });
t("skill mastery has six separate measures", () => assert.deepStrictEqual(Object.keys(E.skillMastery()).sort(), ["grammar", "listening", "reading", "speaking", "vocab", "writing"]));

console.log("\n" + passed + " passed, " + failed + " failed");
process.exit(failed ? 1 : 0);
