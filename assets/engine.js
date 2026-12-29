/* =====================================================================================
   PDI learning engine — learner state, spaced repetition, mastery, mistakes, adaptive
   exercise selection. Pure JavaScript, no DOM access; works in the browser (PDI.engine)
   and in Node (module.exports) for tests.

   Learner state lives in localStorage under keys "pdi:v2:<collection>":
     learner   settings, per-skill level, streak, placement
     vocab     { wordId: WordRecord }            individual memory of every word
     grammar   { topicId: TopicRecord }          mastery per grammar topic
     items     { ref: ItemRecord }               scheduling of individual exercises
     days      { "YYYY-MM-DD": DayRecord }       time, attempts per skill, daily steps
     mistakes  [ MistakeRecord ]                 "My mistakes"
     lessons   { day: LessonRecord }             lesson progress / resume
     resume    { lesson, session }               where to continue
     speaking  [ SpeakingRecord ] · writing [ WritingRecord ]
   ===================================================================================== */
(function (root) {
  "use strict";
  var NS = "pdi:v2:";
  var E = {};
  var cache = {};
  var memStore = {};

  /* ------------------------------------------------------------------ storage */
  var backend = {
    get: function (k) {
      try { if (typeof localStorage !== "undefined") return localStorage.getItem(k); } catch (e) {}
      return Object.prototype.hasOwnProperty.call(memStore, k) ? memStore[k] : null;
    },
    set: function (k, v) {
      try { if (typeof localStorage !== "undefined") { localStorage.setItem(k, v); return true; } } catch (e) {}
      memStore[k] = v; return false;
    },
    del: function (k) {
      try { if (typeof localStorage !== "undefined") localStorage.removeItem(k); } catch (e) {}
      delete memStore[k];
    }
  };
  E.storageAvailable = function () {
    try { localStorage.setItem(NS + "t", "1"); localStorage.removeItem(NS + "t"); return true; } catch (e) { return false; }
  };

  var DEFAULTS = {
    learner: function () {
      return {
        version: 2, created: E.today(),
        settings: { dailyMinutes: 30, newPerDay: 10, studiedThroughDay: null, ttsRate: 0.95, theme: "auto",
          voice: "", srsMax: 180 },
        level: { vocab: "A1", grammar: "A1", reading: "A2", listening: "A1", speaking: "A1", writing: "A1" },
        lvStats: {}, streak: { cur: 0, best: 0, last: null }, introducedOn: {}, migrated: false
      };
    },
    vocab: function () { return {}; }, grammar: function () { return {}; }, items: function () { return {}; },
    days: function () { return {}; }, mistakes: function () { return []; }, lessons: function () { return {}; },
    resume: function () { return {}; }, speaking: function () { return []; }, writing: function () { return []; }
  };
  E.COLLECTIONS = Object.keys(DEFAULTS);

  function col(name) {
    if (!cache[name]) {
      var raw = backend.get(NS + name), v = null;
      if (raw) { try { v = JSON.parse(raw); } catch (e) { v = null; } }
      cache[name] = v || DEFAULTS[name]();
    }
    return cache[name];
  }
  function save(name) { backend.set(NS + name, JSON.stringify(cache[name])); }
  E.col = col; E.save = save;
  E.reset = function () { E.COLLECTIONS.forEach(function (n) { backend.del(NS + n); delete cache[n]; }); };
  E.exportAll = function () {
    var out = { app: "polski-dla-inzynierow", version: 2, exported: new Date().toISOString() };
    E.COLLECTIONS.forEach(function (n) { out[n] = col(n); });
    return out;
  };
  E.importAll = function (obj) {
    if (!obj || obj.app !== "polski-dla-inzynierow") throw new Error("To nie jest plik postępów tej aplikacji.");
    E.COLLECTIONS.forEach(function (n) { if (obj[n] !== undefined) { cache[n] = obj[n]; save(n); } });
  };
  /* small summary for the lesson generator (saved by the learner into progress/) */
  E.learnerSummary = function () {
    var weak = E.weakWords(25).map(function (x) { return { w: x.word.w, en: x.word.en, acc: x.acc, err: x.rec.last_error_type || "" }; });
    var cats = E.mistakeCategories().slice(0, 8);
    return { app: "polski-dla-inzynierow", kind: "learner-summary", date: E.today(),
      accuracy7d: E.recentAccuracy(7), mode: E.dailyMode().mode, levels: col("learner").level,
      mastery: E.skillMastery(), weakWords: weak, mistakeCategories: cats,
      weakGrammar: E.grammarTopics().filter(function (t) { return t.rec && t.mastery < 60; }).slice(0, 8)
        .map(function (t) { return { id: t.id, title: t.title, mastery: t.mastery }; }) };
  };

  /* ------------------------------------------------------------------ dates */
  E.now = function () { return new Date(); };
  function ymd(d) {
    var m = d.getMonth() + 1, day = d.getDate();
    return d.getFullYear() + "-" + (m < 10 ? "0" : "") + m + "-" + (day < 10 ? "0" : "") + day;
  }
  E.today = function () { return ymd(E.now()); };
  E.addDays = function (s, n) { var p = s.split("-"); var d = new Date(+p[0], +p[1] - 1, +p[2] + n); return ymd(d); };
  E.daysBetween = function (a, b) {
    var pa = a.split("-"), pb = b.split("-");
    return Math.round((new Date(+pb[0], +pb[1] - 1, +pb[2]) - new Date(+pa[0], +pa[1] - 1, +pa[2])) / 86400000);
  };

  /* ------------------------------------------------------------------ data access */
  var D = { vocab: [], byId: {}, sentences: [], sById: {}, drills: [], dById: {}, production: [], pById: {},
    questions: [], qById: {}, grammar: [], gById: {}, lessons: [], lByDay: {}, grammarLog: [] };
  E.data = D;
  E.setData = function (d) {
    if (d.vocab) { D.vocab = d.vocab; D.byId = {}; d.vocab.forEach(function (v) { D.byId[v.id] = v; }); }
    if (d.sentences) { D.sentences = d.sentences; D.sById = {}; d.sentences.forEach(function (s) { D.sById[s.id] = s; }); }
    if (d.drills) { D.drills = d.drills.items || d.drills; D.dById = {}; D.drills.forEach(function (x) { D.dById[x.id] = x; }); }
    if (d.production) { D.production = d.production.items || d.production; D.pById = {}; D.production.forEach(function (x) { D.pById[x.id] = x; }); }
    if (d.questions) { D.questions = d.questions; D.qById = {}; d.questions.forEach(function (x) { D.qById[x.id] = x; }); }
    if (d.grammar) { D.grammar = d.grammar.topics || d.grammar; D.gById = {}; D.grammar.forEach(function (t) { D.gById[t.id] = t; }); }
    if (d.lessons) { D.lessons = d.lessons; D.lByDay = {}; d.lessons.forEach(function (l) { D.lByDay[l.day] = l; }); }
    if (d.grammarLog) D.grammarLog = d.grammarLog;
  };

  /* ------------------------------------------------------------------ constants */
  var MODES = ["recognize", "recall", "controlled", "sentence", "conversation"];
  var MODE_WEIGHT = { recognize: 0.6, recall: 0.8, controlled: 0.9, sentence: 1.0, conversation: 1.1, listening: 0.8, gender: 0.5 };
  var MODE_NEED = { recognize: 1, recall: 2, controlled: 2, sentence: 2, conversation: 1 };
  var LEVELS = ["A1", "A2", "A2+", "B1"];
  var LEVEL_FACTOR = { "A1": 0.55, "A2": 0.7, "A2+": 0.85, "B1": 1 };
  var DOMAIN_WEIGHT = { naval: 2, mech: 1.2, history: 1.2, reallife: 1, work: 1.2, technical: 1.5, geo: 0.4, general: 0.6 };
  E.MODES = MODES; E.LEVELS = LEVELS;
  E.TASK_SECONDS = { mc: 15, gender: 10, recall: 25, cloze: 30, build: 40, translate: 60, produce: 60, "listen-type": 45,
    "listen-mc": 25, selfcheck: 75, speak: 45, type: 25, answer: 60, flash: 10 };
  E.CATEGORY_LABELS = { cases: "Cases", aspect: "Aspect", gender: "Gender", prepositions: "Prepositions",
    conjugation: "Conjugation", vocabulary: "Words", "word-order": "Word order", spelling: "Spelling",
    numerals: "Numbers", adjectives: "Adjectives", pronouns: "Pronouns", plurals: "Plurals", past: "Past tense",
    future: "Future tense", modals: "Modal verbs", listening: "Listening", comprehension: "Comprehension",
    writing: "Writing", speaking: "Speaking", clauses: "Longer sentences" };
  E.STATE_LABELS = { NEW: "new", LEARNING: "learning", FAMILIAR: "familiar", STRONG: "strong", MASTERED: "mastered",
    WEAK: "weak", LAPSED: "forgotten" };

  /* ------------------------------------------------------------------ word memory */
  function newWord(id) {
    return { id: id, first_seen: null, last_seen: null, times_seen: 0, times_correct: 0, times_wrong: 0,
      review_interval: 0, ease: 2.3, next_review: null, streak: 0, lapses: 0, peak_interval: 0,
      last_error_type: "", last_error_mode: "", modes: {}, history: "", current_state: "NEW", mastery_score: 0,
      lapsed: false, queued: null };
  }
  E.word = function (id) { return col("vocab")[id] || null; };
  E.wordRec = function (id) { return col("vocab")[id] || newWord(id); };

  function successRate(r) { return r.times_seen ? r.times_correct / r.times_seen : 0; }
  function modeCount(r, m) { var x = r.modes[m]; return x ? x[0] : 0; }
  function modeAcc(r, m) { var x = r.modes[m]; return x && x[0] + x[1] ? x[0] / (x[0] + x[1]) : 0; }
  function productionCorrect(r) { return modeCount(r, "controlled") + modeCount(r, "sentence") + modeCount(r, "conversation"); }

  E.wordState = function (r) {
    if (!r || !r.times_seen) return "NEW";
    var acc = successRate(r), last2 = r.history.slice(-2);
    if (r.lapsed && r.history.slice(-1) === "0") return "LAPSED";
    if ((r.times_seen >= 3 && acc < 0.6) || last2 === "00") return "WEAK";
    if (r.review_interval >= 60 && productionCorrect(r) >= 3 && acc >= 0.85 && r.times_correct >= 5) return "MASTERED";
    if (r.review_interval >= 14) return "STRONG";
    if (r.review_interval >= 3) return "FAMILIAR";
    return "LEARNING";
  };

  function retention(r, today) {
    if (!r.next_review || r.next_review >= today) return 1;
    var over = E.daysBetween(r.next_review, today);
    return Math.exp(-over / Math.max(1, r.review_interval));
  }
  E.wordMastery = function (r, today) {
    if (!r || !r.times_seen) return 0;
    today = today || E.today();
    var acc = (r.times_correct + 1) / (r.times_seen + 2);
    var stab = Math.min(1, Math.log(1 + r.review_interval) / Math.log(61));
    var pc = productionCorrect(r), pw = 0;
    ["controlled", "sentence", "conversation"].forEach(function (m) { if (r.modes[m]) pw += r.modes[m][1]; });
    var prod = Math.min(1, pc / 4) * (pc + pw ? pc / (pc + pw) : 0);
    var m = 100 * (0.35 * acc + 0.35 * stab + 0.3 * prod) * (0.6 + 0.4 * retention(r, today));
    return Math.round(Math.max(0, Math.min(100, m)));
  };

  /* quality: 0 wrong · 1 partly right (typo / order / hard) · 2 right · 3 right & easy */
  E.schedule = function (r, quality, mode, today) {
    today = today || E.today();
    var w = MODE_WEIGHT[mode] || 0.8, maxI = col("learner").settings.srsMax || 180;
    if (quality === 0) {
      if (r.peak_interval >= 14) r.lapsed = true;
      r.lapses += r.times_seen ? 1 : 0;
      r.streak = 0;
      r.ease = Math.max(1.3, r.ease - 0.2);
      r.review_interval = r.review_interval >= 7 ? 1 : 0;   // back to the start of the ladder
      r.next_review = E.addDays(today, r.review_interval === 0 ? 0 : 1);
    } else if (quality === 1) {
      r.ease = Math.max(1.3, r.ease - 0.05);
      r.review_interval = Math.max(1, Math.round(r.review_interval * 1.2));
      r.next_review = E.addDays(today, r.review_interval);
      r.streak += 1;
    } else {
      r.streak += 1;
      r.lapsed = false;
      var i = r.review_interval;
      if (i < 1) i = 1;
      else if (i < 3) i = 3;
      else i = Math.round(i * r.ease * w * (quality === 3 ? 1.15 : 1));
      if (i < r.review_interval + 1) i = r.review_interval + 1;      // always move forward a little
      if (r.streak < 3) i = Math.min(i, 7);                          // one correct answer is not mastery
      r.review_interval = Math.min(maxI, i);
      if (quality === 3) r.ease = Math.min(3, r.ease + 0.05);
      r.next_review = E.addDays(today, r.review_interval);
    }
    r.peak_interval = Math.max(r.peak_interval, r.review_interval);
    return r;
  };

  E.updateWord = function (id, quality, mode, verdict) {
    var V = col("vocab"), today = E.today();
    var r = V[id] || newWord(id), before = E.wordState(r);
    mode = mode || "recognize";
    r.first_seen = r.first_seen || today;
    r.last_seen = today;
    r.times_seen++;
    if (quality >= 2) r.times_correct++; else if (quality === 0) r.times_wrong++; else r.times_correct += 0.5, r.times_wrong += 0.5;
    var m = r.modes[mode] || [0, 0];
    if (quality >= 1) m[0]++; else m[1]++;
    r.modes[mode] = m;
    if (quality === 0) { r.last_error_type = verdict || "wrong"; r.last_error_mode = mode; }
    r.history = (r.history + (quality >= 1 ? "1" : "0")).slice(-12);
    r.queued = null;
    E.schedule(r, quality, mode, today);
    r.current_state = E.wordState(r);
    r.mastery_score = E.wordMastery(r, today);
    V[id] = r;
    if (r.current_state === "MASTERED" && before !== "MASTERED") dayRec().mastered++;
    return { id: id, from: before, to: r.current_state };
  };

  E.stageFor = function (r) {
    if (!r || !r.times_seen) return "recognize";
    for (var i = 0; i < MODES.length; i++) {
      var m = MODES[i];
      if (modeCount(r, m) < MODE_NEED[m] || (r.modes[m] && modeAcc(r, m) < 0.7)) return m;
    }
    return "conversation";
  };

  /* ------------------------------------------------------------------ introduction / placement */
  E.settings = function () { return col("learner").settings; };
  E.setSetting = function (k, v) { col("learner").settings[k] = v; save("learner"); };
  E.studiedThrough = function () {
    var s = E.settings().studiedThroughDay;
    if (s === null || s === undefined) return D.lessons.length ? D.lessons[D.lessons.length - 1].day : 0;
    return s;
  };
  E.lessonDone = function (day) {
    var L = col("lessons")[day];
    return (L && L.status === "done") || day <= E.studiedThrough();
  };
  E.queueWords = function (ids, when) {
    var V = col("vocab"), today = when || E.today(), n = 0;
    ids.forEach(function (id) {
      var r = V[id];
      if (!r) { r = newWord(id); r.queued = today; r.next_review = today; V[id] = r; n++; }
    });
    save("vocab");
    return n;
  };
  /* daily: bring a budget of words from already-studied lessons into the review system */
  E.introduceBacklog = function (budget) {
    var L = col("learner"), today = E.today();
    if (L.introducedOn[today] !== undefined) return L.introducedOn[today];
    var V = col("vocab"), through = E.studiedThrough();
    var cand = D.vocab.filter(function (v) { return v.src === "course" && v.day && v.day <= through && !V[v.id] && v.en; });
    cand.sort(function (a, b) {
      return (DOMAIN_WEIGHT[b.dom] || 0.5) - (DOMAIN_WEIGHT[a.dom] || 0.5) || b.day - a.day;
    });
    // half from the most relevant/recent, half from the oldest lessons (they fade first)
    var half = Math.ceil(budget / 2), pick = cand.slice(0, half);
    var oldest = cand.slice(half).sort(function (a, b) { return a.day - b.day; }).slice(0, budget - half);
    var ids = pick.concat(oldest).map(function (v) { return v.id; });
    var n = E.queueWords(ids, today);
    L.introducedOn[today] = n; save("learner");
    return n;
  };

  /* ------------------------------------------------------------------ grammar topics */
  function topicRec(id) {
    var G = col("grammar");
    return G[id] || (G[id] = { attempts: 0, correct: 0, recent: "", last_seen: null, next_review: null,
      review_interval: 0, ease: 2.3, streak: 0, lapses: 0, peak_interval: 0, mastery_score: 0, modes: {}, history: "",
      times_seen: 0, times_correct: 0, times_wrong: 0 });
  }
  E.topicMastery = function (t) {
    if (!t || !t.attempts) return 0;
    var recent = t.recent.split(""), n = recent.length, ok = recent.filter(function (x) { return x === "1"; }).length;
    var acc = (ok + 1) / (n + 2), coverage = Math.min(1, t.attempts / 30);
    var stab = Math.min(1, Math.log(1 + t.review_interval) / Math.log(31));
    return Math.round(100 * (0.55 * acc + 0.25 * coverage + 0.2 * stab));
  };
  E.updateTopic = function (id, ok, quality) {
    if (!id) return;
    var t = topicRec(id), before = t.mastery_score;
    t.attempts++; if (ok) t.correct++;
    t.recent = (t.recent + (ok ? "1" : "0")).slice(-20);
    t.last_seen = E.today();
    t.times_seen = t.attempts; t.times_correct = t.correct; t.times_wrong = t.attempts - t.correct;
    E.schedule(t, quality, "controlled");
    t.mastery_score = E.topicMastery(t);
    if (t.mastery_score >= 80 && before < 80) dayRec().grammarMastered++;
  };
  E.grammarTopics = function () {
    var G = col("grammar");
    return D.grammar.map(function (t) {
      var r = G[t.id];
      return { id: t.id, title: t.title, cat: t.cat, level: t.level, rec: r || null, mastery: r ? E.topicMastery(r) : 0,
        due: r && r.next_review && r.next_review <= E.today() };
    });
  };
  E.topicCategory = function (id) {
    var t = D.gById[id];
    if (t && t.cat) return t.cat;
    if (!id) return "";
    if (/^case|^neg/.test(id)) return "cases";
    return id.split("-")[0];
  };

  /* ------------------------------------------------------------------ item scheduling */
  E.updateItem = function (ref, quality) {
    if (!ref) return;
    var I = col("items"), r = I[ref] || { times_seen: 0, times_correct: 0, times_wrong: 0, review_interval: 0, ease: 2.3,
      streak: 0, lapses: 0, peak_interval: 0, next_review: null, last_seen: null, history: "" };
    r.times_seen++; if (quality >= 2) r.times_correct++; else if (quality === 0) r.times_wrong++;
    r.last_seen = E.today(); r.history = (r.history + (quality >= 1 ? "1" : "0")).slice(-10);
    E.schedule(r, quality, "controlled");
    I[ref] = r;
  };

  /* ------------------------------------------------------------------ day stats & streak */
  function dayRec(date) {
    var Dd = col("days"), d = date || E.today();
    if (!Dd[d]) Dd[d] = { sec: 0, n: 0, ok: 0, skills: {}, mastered: 0, grammarMastered: 0, steps: {}, lessons: [], cats: {} };
    return Dd[d];
  }
  E.dayRec = dayRec;
  E.addTime = function (sec) {
    var d = dayRec(); d.sec += sec; save("days"); E.touchStreak();
  };
  E.touchStreak = function () {
    var L = col("learner"), today = E.today(), d = dayRec();
    var active = d.sec >= 600 || d.steps.review || d.n >= 15;
    if (!active || L.streak.last === today) return;
    if (L.streak.last && E.daysBetween(L.streak.last, today) === 1) L.streak.cur++;
    else L.streak.cur = 1;
    L.streak.last = today; L.streak.best = Math.max(L.streak.best, L.streak.cur);
    save("learner");
  };
  E.streak = function () {
    var s = col("learner").streak, today = E.today();
    if (s.last && E.daysBetween(s.last, today) > 1) return { cur: 0, best: s.best };
    return s;
  };
  E.markStep = function (step) { var d = dayRec(); d.steps[step] = true; save("days"); E.touchStreak(); };

  /* ------------------------------------------------------------------ mistakes */
  E.MINOR = { diacritics: 1, spelling: 1, "word-order": 1 };
  E.addMistake = function (m) {
    var M = col("mistakes");
    var open = M.filter(function (x) { return x.ref === m.ref && !x.corrected; })[0];
    if (open && m.ref) {
      open.reps++; open.wrongCount++; open.rightAfter = 0; open.lastSeen = E.today(); open.answer = m.answer;
      open.ts = Date.now(); open.type = m.type;
    } else {
      m.id = "m" + Date.now().toString(36) + Math.random().toString(36).slice(2, 5);
      m.ts = Date.now(); m.date = E.today(); m.lastSeen = m.date; m.reps = 1; m.wrongCount = 1; m.rightAfter = 0;
      m.corrected = false;
      M.push(m);
      if (M.length > 600) M.splice(0, M.length - 600);
    }
    var d = dayRec(); d.cats[m.cat] = (d.cats[m.cat] || 0) + 1;
  };
  E.resolveMistake = function (ref) {
    col("mistakes").forEach(function (x) {
      if (x.ref === ref && !x.corrected) {
        x.rightAfter++; x.lastSeen = E.today();
        if (x.rightAfter >= 2 || (x.minor && x.rightAfter >= 1)) { x.corrected = true; x.correctedOn = E.today(); }
      }
    });
  };
  E.mistakes = function (filter) {
    return col("mistakes").filter(function (m) { return !filter || filter(m); }).sort(function (a, b) { return b.ts - a.ts; });
  };
  E.mistakeCategories = function (onlyOpen) {
    var c = {};
    col("mistakes").forEach(function (m) { if (onlyOpen && m.corrected) return; c[m.cat] = (c[m.cat] || 0) + (m.minor ? 0.5 : 1) * m.reps; });
    return Object.keys(c).map(function (k) { return { cat: k, label: E.CATEGORY_LABELS[k] || k, n: Math.round(c[k]) }; })
      .sort(function (a, b) { return b.n - a.n; });
  };
  function categoryFor(item, res) {
    if (res.verdict === "diacritics" || res.verdict === "spelling") return "spelling";
    if (res.verdict === "word-order") return "word-order";
    if (item.cat) return item.cat;
    if (item.topic) return E.topicCategory(item.topic);
    if (item.mode === "gender") return "gender";
    if (item.skill === "listening") return "listening";
    if (item.skill === "reading") return "comprehension";
    if (res.verdict === "form") {
      var w = item.words && D.byId[item.words[0]];
      return w && w.pos === "verb" ? "conjugation" : w && w.pos === "adj" ? "adjectives" : "cases";
    }
    return "vocabulary";
  }

  /* ------------------------------------------------------------------ recording a result */
  E.record = function (item, res) {
    var q = res.quality !== undefined ? res.quality : (res.ok ? 2 : 0);
    var changes = [];
    (item.words || []).forEach(function (id) { changes.push(E.updateWord(id, q, item.mode, res.verdict)); });
    if (item.topic) E.updateTopic(item.topic, !!res.ok, q);
    if (item.ref) E.updateItem(item.ref, q);
    var d = dayRec(), sk = item.skill || "vocab";
    d.n++; if (res.ok) d.ok++;
    var s = d.skills[sk] || [0, 0]; if (res.ok) s[0]++; else s[1]++; d.skills[sk] = s;
    levelStat(sk, item.level || "A1", res.ok);
    if (!res.ok || E.MINOR[res.verdict]) {
      E.addMistake({ ref: item.ref || (item.words && item.words[0] ? "w:" + item.words[0] + ":" + item.mode : item.id),
        cat: categoryFor(item, res), type: res.verdict, minor: !!(res.ok && E.MINOR[res.verdict]),
        prompt: stripTags(item.promptText || item.prompt || ""), answer: res.user || "", expected: res.expected || "",
        explain: [item.explain, res.note].filter(Boolean).join(" "), skill: sk, words: item.words || [],
        item: snapshot(item) });
    } else E.resolveMistake(item.ref || (item.words && item.words[0] ? "w:" + item.words[0] + ":" + item.mode : item.id));
    ["vocab", "grammar", "items", "days", "mistakes", "learner"].forEach(save);
    E.touchStreak();
    return changes;
  };
  function stripTags(s) { return String(s).replace(/<[^>]+>/g, "").replace(/\s+/g, " ").trim().slice(0, 300); }
  function snapshot(item) {
    var c = {};
    ["id", "type", "skill", "mode", "topic", "cat", "level", "prompt", "promptText", "sub", "options", "correct", "answers",
      "explain", "tts", "words", "ref", "flexOrder", "prev", "hint", "model", "tokens", "en"].forEach(function (k) {
      if (item[k] !== undefined) c[k] = item[k];
    });
    return c;
  }

  /* ------------------------------------------------------------------ levels (difficulty adaptation) */
  function levelStat(skill, level, ok) {
    var L = col("learner"), st = L.lvStats[skill] || (L.lvStats[skill] = {});
    var cur = L.level[skill] || "A1";
    if (level !== cur) return;
    st[cur] = ((st[cur] || "") + (ok ? "1" : "0")).slice(-25);
    var h = st[cur], n = h.length, acc = h.split("").filter(function (x) { return x === "1"; }).length / n;
    var i = LEVELS.indexOf(cur);
    if (n >= 15 && acc >= 0.85 && i < LEVELS.length - 1) { L.level[skill] = LEVELS[i + 1]; st[LEVELS[i + 1]] = ""; }
    else if (n >= 10 && acc <= 0.55 && i > 0) { L.level[skill] = LEVELS[i - 1]; st[LEVELS[i - 1]] = ""; }
  }
  E.level = function (skill) { return col("learner").level[skill] || "A1"; };
  E.levelOk = function (itemLevel, skill, stretch) {
    var cur = LEVELS.indexOf(E.level(skill)), it = LEVELS.indexOf(itemLevel || "A1");
    return it <= cur + (stretch ? 1 : 0);
  };

  /* ------------------------------------------------------------------ analytics */
  E.recentAccuracy = function (days) {
    var Dd = col("days"), today = E.today(), n = 0, ok = 0;
    for (var i = 0; i < days; i++) { var d = Dd[E.addDays(today, -i)]; if (d) { n += d.n; ok += d.ok; } }
    return n ? ok / n : null;
  };
  E.dailyMode = function () {
    var acc = E.recentAccuracy(7), n = 0, Dd = col("days"), today = E.today();
    for (var i = 0; i < 7; i++) { var d = Dd[E.addDays(today, -i)]; if (d) n += d.n; }
    var base = E.settings().newPerDay || 10;
    if (acc !== null && n >= 30 && acc < 0.65) return { mode: "struggling", acc: acc, newPerDay: Math.max(4, Math.round(base * 0.5)), reviewMin: 9, practiceMin: 7, focusWords: 8 };
    if (acc !== null && n >= 30 && acc > 0.85) return { mode: "strong", acc: acc, newPerDay: Math.round(base * 1.4), reviewMin: 6, practiceMin: 9, focusWords: 14 };
    return { mode: "normal", acc: acc, newPerDay: base, reviewMin: 7, practiceMin: 8, focusWords: 12 };
  };
  E.vocabStats = function () {
    var V = col("vocab"), today = E.today(), counts = { NEW: 0, LEARNING: 0, FAMILIAR: 0, STRONG: 0, MASTERED: 0, WEAK: 0, LAPSED: 0 };
    var introduced = 0, msum = 0;
    D.vocab.forEach(function (v) {
      var r = V[v.id];
      var st = r ? E.wordState(r) : "NEW";
      counts[st]++;
      if (r && r.times_seen) { introduced++; msum += E.wordMastery(r, today); }
    });
    return { counts: counts, total: D.vocab.length, course: D.vocab.filter(function (v) { return v.src === "course"; }).length,
      introduced: introduced, mastery: introduced ? Math.round(msum / introduced) : 0 };
  };
  /* skill mastery, 0–100, each defined explicitly (shown on the progress page) */
  E.skillMastery = function () {
    var vs = E.vocabStats(), courseN = vs.course || 1, V = col("vocab"), today = E.today();
    var vsum = 0;
    D.vocab.forEach(function (v) { if (v.src === "course" && V[v.id]) vsum += E.wordMastery(V[v.id], today); });
    var G = E.grammarTopics(), gsum = 0;
    G.forEach(function (t) { gsum += t.mastery; });
    function skillScore(sk) {
      var Dd = col("days"), keys = Object.keys(Dd).sort().slice(-30), c = 0, n = 0;
      keys.forEach(function (k) { var s = Dd[k].skills[sk]; if (s) { c += s[0]; n += s[0] + s[1]; } });
      if (!n) return 0;
      var conf = Math.min(1, n / 40);
      return Math.round(100 * (c / n) * LEVEL_FACTOR[E.level(sk)] * conf);
    }
    return { vocab: Math.round(vsum / courseN), grammar: G.length ? Math.round(gsum / G.length) : 0,
      reading: skillScore("reading"), listening: skillScore("listening"), speaking: skillScore("speaking"), writing: skillScore("writing") };
  };

  /* ------------------------------------------------------------------ queues */
  function priority(v, r, today, ctx) {
    var p = 0;
    if (r.next_review && r.next_review <= today) p += Math.min(10, E.daysBetween(r.next_review, today) + 1) * 1.5;
    var acc = r.times_seen ? successRate(r) : 0.5;
    p += (1 - acc) * 6;
    var st = E.wordState(r);
    if (st === "WEAK") p += 5;
    if (st === "LAPSED") p += 6;
    if (modeCount(r, "recognize") >= 2 && productionCorrect(r) === 0) p += 3;
    if (r.last_error_mode === "sentence" || r.last_error_mode === "controlled") p += 2;
    if (ctx && ctx.day && v.day === ctx.day) p += 3;
    else if (ctx && ctx.day && v.day && ctx.day - v.day <= 3 && v.day < ctx.day) p += 1.5;
    p += DOMAIN_WEIGHT[v.dom] || 0.5;
    if (r.queued) p += 1;
    return p;
  }
  E.dueWords = function (date) {
    var V = col("vocab"), day = date || E.today(), out = [];
    Object.keys(V).forEach(function (id) {
      var r = V[id], v = D.byId[id];
      if (v && r.next_review && r.next_review <= day) out.push({ word: v, rec: r });
    });
    return out;
  };
  E.weakWords = function (limit) {
    var V = col("vocab"), today = E.today(), out = [];
    Object.keys(V).forEach(function (id) {
      var r = V[id], v = D.byId[id];
      if (!v || !r.times_seen) return;
      var st = E.wordState(r);
      if (st === "WEAK" || st === "LAPSED" || (r.times_seen >= 2 && successRate(r) < 0.7)) {
        out.push({ word: v, rec: r, state: st, acc: Math.round(100 * successRate(r)), prio: priority(v, r, today) });
      }
    });
    out.sort(function (a, b) { return b.prio - a.prio; });
    return limit ? out.slice(0, limit) : out;
  };
  E.dueItems = function (date) {
    var I = col("items"), day = date || E.today(), out = [];
    Object.keys(I).forEach(function (ref) { var r = I[ref]; if (r.next_review && r.next_review <= day) out.push(ref); });
    return out;
  };
  E.openMistakes = function () { return col("mistakes").filter(function (m) { return !m.corrected && !m.minor; }); };
  E.reviewCounts = function (date) {
    var day = date || E.today();
    var words = E.dueWords(day).length, items = E.dueItems(day), gram = 0, listen = 0, sent = 0;
    items.forEach(function (ref) {
      if (/^d:/.test(ref)) gram++; else if (/^s:.*:(listen|dict)/.test(ref)) listen++; else sent++;
    });
    gram += E.grammarTopics().filter(function (t) { return t.due; }).length ? 1 : 0;
    var mist = E.openMistakes().filter(function (m) { return m.lastSeen < day; }).length;
    return { vocab: words, grammar: gram, listening: listen, sentences: sent + Math.min(mist, 6), mistakes: mist,
      total: words + gram + listen + sent + Math.min(mist, 6) };
  };
  E.forecast = function (days) {
    var day = E.addDays(E.today(), days || 1);
    return E.reviewCounts(day);
  };
  E.currentLessonDay = function () {
    var Ls = col("lessons"), best = 0;
    Object.keys(Ls).forEach(function (d) { if (Ls[d].status === "done" && +d > best) best = +d; });
    return Math.max(best, Math.min(E.studiedThrough(), D.lessons.length ? D.lessons[D.lessons.length - 1].day : 0));
  };
  E.nextLesson = function () {
    for (var i = 0; i < D.lessons.length; i++) if (!E.lessonDone(D.lessons[i].day)) return D.lessons[i];
    return null;
  };

  /* ------------------------------------------------------------------ exercise builders */
  function rnd(n) { return Math.floor(Math.random() * n); }
  function shuffle(a) { for (var i = a.length - 1; i > 0; i--) { var j = rnd(i + 1), t = a[i]; a[i] = a[j]; a[j] = t; } return a; }
  function pick(a) { return a[rnd(a.length)]; }
  E.shuffle = shuffle;
  function esc(s) { return String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;"); }
  var GNAME = { m: "męski", f: "żeński", n: "nijaki" };

  function distractorGlosses(v, n) {
    var pool = D.vocab.filter(function (x) { return x.id !== v.id && x.en && x.en !== v.en && x.pos === v.pos; });
    var same = pool.filter(function (x) { return x.dom === v.dom; });
    var src = shuffle(same.length >= n * 2 ? same : pool).slice(0, n);
    return src.map(function (x) { return x.en.split(/[;,]/)[0]; });
  }
  function distractorWords(v, n) {
    var pool = D.vocab.filter(function (x) { return x.id !== v.id && x.pos === v.pos && x.l !== v.l; });
    var same = pool.filter(function (x) { return x.dom === v.dom; });
    return shuffle(same.length >= n * 2 ? same : pool).slice(0, n).map(function (x) { return x.l; });
  }
  function exampleFor(v, maxWords) {
    var ids = (v.ex || []).filter(function (sid) { var s = D.sById[sid]; return s && (!maxWords || s.n <= maxWords); });
    return ids.length ? D.sById[pick(ids)] : null;
  }
  function tokensOf(s) { return s.pl.split(" "); }
  function cleanTok(t) { return t.replace(/^[^\wąćęłńóśźżĄĆĘŁŃÓŚŹŻ]+|[^\wąćęłńóśźżĄĆĘŁŃÓŚŹŻ]+$/g, ""); }
  function altAnswers(v) {
    var parts = v.w.split(/\s+[\/·]\s+/).map(function (x) { return x.replace(/\s*\(.*$/, "").trim(); }).filter(Boolean);
    return [v.l].concat(parts.filter(function (p) { return p !== v.l; }));
  }

  /* each builder returns a normalized exercise item (see exercise-ui.js) or null */
  var B = {};
  B.recognize = function (v) {
    if (!v.en) return null;
    var opts = shuffle([v.en.split(/[;]/)[0]].concat(distractorGlosses(v, 3)));
    var ex = exampleFor(v, 14);
    return { type: "mc", skill: "vocab", mode: "recognize", words: [v.id], level: "A1",
      prompt: '<span class="pl-big">' + esc(v.w) + "</span>" + (v.g ? ' <span class="gtag">' + v.g + "</span>" : ""),
      promptText: v.w, sub: "What does it mean?", options: opts, correct: opts.indexOf(v.en.split(/[;]/)[0]), tts: v.l,
      context: ex ? { pl: ex.pl, en: ex.en } : null, explain: ex ? "Example: " + ex.pl : "" };
  };
  B.recognizeRev = function (v) {
    if (!v.en) return null;
    var opts = shuffle([v.l].concat(distractorWords(v, 3)));
    return { type: "mc", skill: "vocab", mode: "recognize", words: [v.id], level: "A1",
      prompt: '<span class="en-big">' + esc(v.en) + "</span>", promptText: v.en, sub: "Choose the Polish word",
      options: opts, correct: opts.indexOf(v.l), tts: v.l };
  };
  B.gender = function (v) {
    if (!v.g) return null;
    return { type: "mc", skill: "grammar", mode: "gender", cat: "gender", topic: "gender", words: [v.id], level: "A1",
      prompt: '<span class="pl-big">' + esc(v.l) + "</span>", promptText: v.l, sub: "Which gender?",
      options: ["męski", "żeński", "nijaki"], correct: ["m", "f", "n"].indexOf(v.g),
      explain: v.g === "f" && !/[ai]$/.test(v.l) ? "Feminine even though it ends in a consonant. Worth memorising." :
        v.g === "m" && /a$/.test(v.l) ? "Masculine despite the -a: it means a man." : "Ending “-" + v.l.slice(-1) + "” → " + GNAME[v.g] + "." };
  };
  B.recall = function (v) {
    if (!v.en) return null;
    return { type: "type", skill: "vocab", mode: "recall", words: [v.id], level: "A1",
      prompt: '<span class="en-big">' + esc(v.en) + "</span>", promptText: v.en,
      sub: "Write it in Polish" + (v.g ? " (" + GNAME[v.g] + ")" : v.pos === "verb" ? " (infinitive)" : ""),
      answers: altAnswers(v), hint: v.l.slice(0, 2) + "…", tts: v.l };
  };
  B.controlled = function (v) {
    var ex = exampleFor(v, 18);
    if (!ex) return null;
    var hit = ex.m.filter(function (m) { return m[1] === v.id; })[0];
    if (!hit) return null;
    var toks = tokensOf(ex), raw = toks[hit[0]], form = cleanTok(raw);
    if (!form) return null;
    var before = toks.slice(0, hit[0]).join(" "), after = toks.slice(hit[0] + 1).join(" ");
    var lead = raw.slice(0, raw.indexOf(form)), trail = raw.slice(raw.indexOf(form) + form.length);
    var prev = hit[0] > 0 ? cleanTok(toks[hit[0] - 1]) : "";
    var same = form.toLowerCase() === v.l.toLowerCase();
    return { type: "cloze", skill: "grammar", mode: "controlled", words: [v.id], level: ex.lv,
      ref: "s:" + ex.id + ":cloze:" + v.id,
      prompt: esc(before) + " " + esc(lead) + "<span class=\"gap\">_____</span>" + esc(trail) + " " + esc(after),
      promptText: ex.pl, sub: "Type the right form of: (" + esc(v.l) + ")", answers: [form], prev: prev, en: ex.en,
      explain: same ? "Here the word is in its basic form." : "Form in this sentence: „" + form + "” (from „" + v.l + "”)." +
        (prev && E.PREP_HINT && E.PREP_HINT[prev.toLowerCase()] ? " After „" + prev + "”: " + E.PREP_HINT[prev.toLowerCase()] + "." : ""),
      tts: ex.pl };
  };
  B.build = function (s, words) {
    if (!s || s.n < 3 || s.n > 14 || /[—:;]/.test(s.pl)) return null;
    var m = s.pl.match(/^(.*?)([.?!…]*)$/), body = m[1].trim(), end = m[2];
    var toks = body.split(" ");
    return { type: "build", skill: "grammar", mode: "sentence", cat: "word-order", words: words || s.m.map(function (x) { return x[1]; }).slice(0, 3),
      level: s.lv, ref: "s:" + s.id + ":build", prompt: esc(s.en), promptText: s.en, sub: "Build the sentence in Polish",
      tokens: shuffle(toks.slice()), answers: [body], end: end, flexOrder: true, tts: s.pl,
      explain: "Model: " + s.pl };
  };
  B.translate = function (s, words) {
    if (!s || s.n > 16) return null;
    return { type: "translate", skill: "writing", mode: "sentence", words: words || s.m.map(function (x) { return x[1]; }).slice(0, 3),
      level: s.lv, ref: "s:" + s.id + ":tr", prompt: esc(s.en), promptText: s.en, sub: "Translate into Polish",
      answers: [s.pl], flexOrder: true, tts: s.pl, explain: "Model: " + s.pl };
  };
  B.dictation = function (s, words) {
    if (!s || s.n > 14 || s.n < 3) return null;
    return { type: "listen-type", skill: "listening", mode: "listening", words: words || [], level: s.lv,
      ref: "s:" + s.id + ":dict", prompt: "Listen and write what you hear.", promptText: s.pl, tts: s.pl,
      answers: [s.pl], en: s.en, explain: s.en };
  };
  B.listenMc = function (s) {
    if (!s || s.n > 16) return null;
    var others = shuffle(D.sentences.filter(function (x) { return x.id !== s.id && Math.abs(x.n - s.n) <= 4; })).slice(0, 2);
    if (others.length < 2) return null;
    var opts = shuffle([s.en].concat(others.map(function (o) { return o.en; })));
    return { type: "listen-mc", skill: "listening", mode: "listening", words: [], level: s.lv, ref: "s:" + s.id + ":listen",
      prompt: "Listen. What does the sentence mean?", promptText: s.pl, tts: s.pl, options: opts, correct: opts.indexOf(s.en),
      explain: "You heard: " + s.pl };
  };
  B.produce = function (v) {
    var ex = exampleFor(v, 16);
    return { type: "produce", skill: "writing", mode: "conversation", words: [v.id], level: "A2",
      prompt: "Write your own sentence with <b>" + esc(v.l) + "</b>" + (v.en ? ' <span class="muted">(' + esc(v.en) + ")</span>" : "") + ".",
      promptText: "Zdanie ze słowem " + v.l, sub: "At least 5 words", forms: v.f || [v.l], minWords: 5,
      model: ex ? ex.pl : "", en: ex ? ex.en : "", tts: ex ? ex.pl : v.l };
  };
  B.speakShadow = function (s) {
    if (!s || s.n > 14) return null;
    return { type: "speak", skill: "speaking", mode: "conversation", words: s.m.map(function (x) { return x[1]; }).slice(0, 3),
      level: s.lv, ref: "s:" + s.id + ":speak", prompt: esc(s.pl), promptText: s.pl, sub: "Listen and repeat aloud",
      answers: [s.pl], en: s.en, tts: s.pl };
  };
  B.drill = function (d) {
    if (!d) return null;
    var it = { type: d.type === "type" ? "type" : "mc", skill: d.skill || "grammar", mode: "controlled", topic: d.topic,
      cat: d.cat || E.topicCategory(d.topic), level: d.level || "A1", ref: "d:" + d.id, words: d.words || [],
      prompt: d.prompt.replace("___", '<span class="gap">_____</span>'), promptText: d.prompt.replace("___", "…"),
      sub: d.sub || "", explain: d.explain || "", tts: d.tts || null };
    if (it.type === "mc") {
      var order = shuffle(d.options.map(function (_, i) { return i; }));
      it.options = order.map(function (i) { return d.options[i]; });
      it.correct = order.indexOf(d.answer);
    }
    else { it.answers = Array.isArray(d.answer) ? d.answer : [d.answer]; }
    return it;
  };
  B.production = function (p) {
    if (!p) return null;
    var base = { skill: p.type === "answer" ? "speaking" : "writing", mode: "sentence", topic: p.topic, cat: p.cat || (p.topic ? E.topicCategory(p.topic) : ""),
      level: p.level || "A2", ref: "p:" + p.id, words: p.words || [], explain: p.explain || "", tts: (p.answers || [])[0] };
    if (p.type === "build") return Object.assign(base, { type: "build", cat: base.cat || "word-order", prompt: esc(p.en || ""), promptText: p.en || p.prompt,
      sub: p.prompt || "Build the sentence", tokens: shuffle(p.answers[0].replace(/[.?!]$/, "").split(" ")), answers: [p.answers[0].replace(/[.?!]$/, "")],
      end: (p.answers[0].match(/[.?!]$/) || [""])[0], flexOrder: true });
    if (p.type === "translate") return Object.assign(base, { type: "translate", prompt: esc(p.en), promptText: p.en, sub: "Translate into Polish", answers: p.answers, flexOrder: true });
    if (p.type === "complete") return Object.assign(base, { type: "cloze", prompt: esc(p.prompt).replace("___", '<span class="gap">_____</span>'),
      promptText: p.prompt, sub: p.sub || "Fill the gap", answers: p.answers, en: p.en || "" });
    if (p.type === "answer") return Object.assign(base, { type: "answer", prompt: esc(p.prompt), promptText: p.prompt, sub: "Answer in Polish in a full sentence",
      keywords: p.keywords || [], model: p.answers[0], answers: p.answers, en: p.en || "" });
    return null;
  };
  B.question = function (q) {
    if (!q) return null;
    return { type: "selfcheck", skill: "reading", mode: "sentence", level: "A2", ref: "q:" + q.id, words: [],
      prompt: q.q, promptText: q.q.replace(/<[^>]+>/g, ""), sub: (q.kind === "quiz" ? "Quiz z lekcji " : "Pytanie z lekcji ") + q.day + (q.hint ? " · " + q.hint : ""),
      model: q.a, day: q.day };
  };
  E.builders = B;

  /* resolve a stored reference (used to replay mistakes and due items) */
  E.itemFromRef = function (ref) {
    var m;
    if ((m = /^d:(.+)$/.exec(ref))) return B.drill(D.dById[m[1]]);
    if ((m = /^p:(.+)$/.exec(ref))) return B.production(D.pById[m[1]]);
    if ((m = /^q:(.+)$/.exec(ref))) return B.question(D.qById[m[1]]);
    if ((m = /^s:([^:]+):cloze:(.+)$/.exec(ref))) { var v = D.byId[m[2]]; return v ? B.controlled(v) : null; }
    if ((m = /^s:([^:]+):(build|tr|dict|listen|speak)$/.exec(ref))) {
      var s = D.sById[m[1]];
      return { build: B.build, tr: B.translate, dict: B.dictation, listen: B.listenMc, speak: B.speakShadow }[m[2]](s);
    }
    if ((m = /^w:([^:]+):(\w+)$/.exec(ref))) { var w = D.byId[m[1]]; return w ? E.wordTask(w, m[2]) : null; }
    return null;
  };

  /* words already met in a lesson but not yet practised here: cycle the first exercise types for variety */
  var FIRST_SEQ = ["recognize", "controlled", "recall", "gender", "controlled", "recall"], firstCounter = 0;
  /* choose an exercise for a word according to its stage on the recognition → production ladder */
  E.wordTask = function (v, forceMode, ctx) {
    var r = E.wordRec(v.id);
    var mode = forceMode || E.stageFor(r);
    if (!forceMode) {
      var roll = Math.random(), i = MODES.indexOf(mode);
      if (roll < 0.2 && i > 0) mode = MODES[i - 1];            // consolidate
      else if (roll > 0.9 && i < MODES.length - 1) mode = MODES[i + 1]; // stretch
      if (ctx && ctx.struggling && i > 2) mode = MODES[2];
      if (ctx && ctx.minMode && MODES.indexOf(mode) < MODES.indexOf(ctx.minMode) && r.times_seen) mode = ctx.minMode;
      // words already met in a lesson but not yet practised here: vary the first exercise
      if (!r.times_seen) { mode = FIRST_SEQ[firstCounter % FIRST_SEQ.length]; firstCounter++; }
    }
    var item = null;
    if (mode === "recognize") item = (Math.random() < 0.7 ? B.recognize(v) : B.recognizeRev(v));
    if (mode === "gender") item = B.gender(v);
    if (mode === "recall") item = B.recall(v);
    if (mode === "controlled") item = B.controlled(v) || B.recall(v);
    if (mode === "sentence") {
      var ex = exampleFor(v, 14);
      item = ex ? (Math.random() < 0.5 ? B.build(ex, [v.id]) : B.translate(ex, [v.id])) : null;
      item = item || B.controlled(v) || B.recall(v);
    }
    if (mode === "conversation") item = B.produce(v);
    if (!item) item = B.recognize(v) || B.recall(v);
    if (item) { item.words = item.words && item.words.length ? item.words : [v.id]; item.ref = item.ref || "w:" + v.id + ":" + item.mode; }
    return item;
  };

  /* ------------------------------------------------------------------ session building */
  var PATTERN = ["vocab", "grammar", "production", "listening", "grammar", "translation", "vocab", "speaking", "weak"];
  function slotOf(item) {
    if (item.type === "speak" || item.type === "answer") return "speaking";
    if (item.skill === "listening") return "listening";
    if (item.type === "translate") return "translation";
    if (item.type === "build" || item.type === "produce") return "production";
    if (item.skill === "grammar") return "grammar";
    return "vocab";
  }
  /* order a list so that types alternate and old/new material is interleaved */
  E.mix = function (items) {
    var buckets = {}, out = [], lastType = null, guard = 0;
    items.forEach(function (it) { (buckets[slotOf(it)] = buckets[slotOf(it)] || []).push(it); });
    var keys = Object.keys(buckets);
    var pi = 0;
    while (out.length < items.length && guard++ < 5000) {
      var want = PATTERN[pi % PATTERN.length]; pi++;
      if (want === "weak") want = keys[rnd(keys.length)];
      var b = buckets[want];
      if (!b || !b.length) continue;
      var k = 0;
      while (k < b.length && b[k].type === lastType && b.length > 1) k++;
      if (k >= b.length) k = 0;
      var it = b.splice(k, 1)[0];
      if (it.type === lastType && out.length && Object.keys(buckets).some(function (x) { return buckets[x].length && buckets[x][0].type !== lastType; })) {
        b.unshift(it); continue;
      }
      out.push(it); lastType = it.type;
    }
    // leftovers: round-robin over the buckets so no single type ends up in a long block (then a final de-clumping pass below)
    var left = keys.filter(function (k2) { return buckets[k2].length; });
    while (left.length) {
      left.forEach(function (k2) { if (buckets[k2].length) out.push(buckets[k2].shift()); });
      left = left.filter(function (k2) { return buckets[k2].length; });
    }
    // greedy de-clumping: always take the next item whose type differs from the previous one, if any is left
    var rest = out.slice(), res = [];
    while (rest.length) {
      var prevT = res.length ? res[res.length - 1].type : null, idx = 0;
      for (var j = 0; j < rest.length; j++) if (rest[j].type !== prevT) { idx = j; break; }
      res.push(rest.splice(idx, 1)[0]);
    }
    return res;
  };
  function secondsOf(list) { return list.reduce(function (s, it) { return s + (E.TASK_SECONDS[it.type] || 30); }, 0); }
  E.estimateMinutes = function (list) { return Math.max(1, Math.round(secondsOf(list) / 60)); };

  function topicsForDay(day) {
    var L = D.lByDay[day];
    if (L && L.gt && L.gt.length) return L.gt.filter(function (id) { return D.gById[id]; });
    var text = D.grammarLog.filter(function (g) { return g.day === day; }).map(function (g) { return g.text.toLowerCase(); }).join(" ");
    return D.grammar.filter(function (t) { return (t.keys || []).some(function (k) { return text.indexOf(k) >= 0; }); }).map(function (t) { return t.id; });
  }
  E.topicsForDay = topicsForDay;
  function drillsFor(topicIds, n, skill) {
    var pool = D.drills.filter(function (d) { return topicIds.indexOf(d.topic) >= 0 && E.levelOk(d.level, skill || "grammar", true); });
    var I = col("items"), today = E.today();
    pool.sort(function (a, b) {
      var ra = I["d:" + a.id], rb = I["d:" + b.id];
      var pa = !ra ? 1 : ra.next_review <= today ? 2 : 0, pb = !rb ? 1 : rb.next_review <= today ? 2 : 0;
      return pb - pa || Math.random() - 0.5;
    });
    return pool.slice(0, n).map(B.drill);
  }
  function weakestTopics(n) {
    var T = E.grammarTopics().filter(function (t) { return D.drills.some(function (d) { return d.topic === t.id; }); });
    T.sort(function (a, b) { return (a.rec ? a.mastery : 35) - (b.rec ? b.mastery : 35) || (b.due ? 1 : 0) - (a.due ? 1 : 0); });
    return T.slice(0, n).map(function (t) { return t.id; });
  }
  E.weakestTopics = weakestTopics;
  function productionFor(n, domains) {
    var I = col("items"), today = E.today();
    var pool = D.production.filter(function (p) { return E.levelOk(p.level, "writing", true); });
    pool.sort(function (a, b) {
      var da = (domains.indexOf(a.dom) >= 0 ? 2 : 0) + (!I["p:" + a.id] ? 1 : I["p:" + a.id].next_review <= today ? 1.5 : -1);
      var db = (domains.indexOf(b.dom) >= 0 ? 2 : 0) + (!I["p:" + b.id] ? 1 : I["p:" + b.id].next_review <= today ? 1.5 : -1);
      return db - da || Math.random() - 0.5;
    });
    return pool.slice(0, n).map(B.production);
  }
  function sentencesFor(day, n, maxN) {
    return shuffle(D.sentences.filter(function (s) { return s.day === day && s.n <= (maxN || 14) && s.n >= 3; })).slice(0, n);
  }
  function levelSentences(n, skill) {
    var lv = E.level(skill);
    return shuffle(D.sentences.filter(function (s) { return s.n >= 3 && s.n <= 14 && E.levelOk(s.lv, skill, false) && (s.lv === lv || Math.random() < 0.35); })).slice(0, n);
  }

  /* REVIEW: due words (by priority), uncorrected mistakes, due exercises, weak grammar, a little listening/speaking */
  E.buildReview = function (opts) {
    opts = opts || {};
    var minutes = opts.minutes || E.dailyMode().reviewMin, budget = minutes * 60, today = E.today();
    var ctx = { day: E.currentLessonDay(), struggling: E.dailyMode().mode === "struggling" };
    var V = col("vocab"), out = [], used = {};
    var due = Object.keys(V).filter(function (id) { var r = V[id]; return D.byId[id] && r.next_review && r.next_review <= today; })
      .map(function (id) { return { v: D.byId[id], r: V[id], p: priority(D.byId[id], V[id], today, ctx) }; })
      .sort(function (a, b) { return b.p - a.p; });
    // mistakes first (a few), then words
    E.openMistakes().filter(function (m) { return m.lastSeen < today || opts.includeToday; }).slice(0, 4).forEach(function (m) {
      var it = (m.ref && E.itemFromRef(m.ref)) || m.item;
      if (it && !used[m.ref]) { it.fromMistake = m.id; it.ref = it.ref || m.ref; out.push(it); used[m.ref] = 1; }
    });
    var wordBudget = budget * 0.62, ALT = ["recall", "controlled", "gender", "sentence", "recognize"];
    for (var i = 0; i < due.length && secondsOf(out) < wordBudget; i++) {
      var it = E.wordTask(due[i].v, null, ctx);
      // variety: never three exercises of the same type in a row
      var n = out.length;
      for (var a = 0; it && n >= 2 && out[n - 1].type === it.type && out[n - 2].type === it.type && a < ALT.length; a++) {
        var alt = E.wordTask(due[i].v, ALT[a], ctx);
        if (alt && alt.type !== it.type) it = alt;
      }
      if (it && !used[it.ref]) { out.push(it); used[it.ref] = 1; }
    }
    E.dueItems(today).filter(function (ref) { return !used[ref] && !/^w:/.test(ref); }).slice(0, 4).forEach(function (ref) {
      var it = E.itemFromRef(ref); if (it) { out.push(it); used[ref] = 1; }
    });
    drillsFor(weakestTopics(2), 3).forEach(function (it) { if (it && !used[it.ref]) { out.push(it); used[it.ref] = 1; } });
    if (secondsOf(out) < budget) {
      var dueWords = due.map(function (d) { return d.v.id; });
      var ls = D.sentences.filter(function (s) { return s.n <= 12 && s.m.some(function (m) { return dueWords.indexOf(m[1]) >= 0; }); });
      var s1 = ls.length ? pick(ls) : levelSentences(1, "listening")[0];
      var li = B.dictation(s1); if (li) out.push(li);
    }
    if (opts.speaking !== false && secondsOf(out) < budget + 60) { var sp = B.speakShadow(levelSentences(1, "speaking")[0]); if (sp) out.push(sp); }
    while (secondsOf(out) > budget * 1.25 && out.length > 6) out.pop();
    return E.mix(out.filter(Boolean));
  };

  /* PRACTICE: ~70 % current lesson material, ~30 % older material — in context, mostly production */
  E.buildPractice = function (opts) {
    opts = opts || {};
    var mode = E.dailyMode(), minutes = opts.minutes || mode.practiceMin, budget = minutes * 60;
    var day = opts.day || E.currentLessonDay(), lesson = D.lByDay[day];
    var ctx = { day: day, struggling: mode.mode === "struggling", minMode: "controlled", fresh: true };
    var cur = [], old = [], used = {};
    function add(list, it) { if (it && it.ref && !used[it.ref]) { list.push(it); used[it.ref] = 1; } else if (it && !it.ref) list.push(it); }
    var words = (lesson ? lesson.words : []).map(function (id) { return D.byId[id]; }).filter(function (v) { return v && v.en; });
    shuffle(words).slice(0, mode.focusWords).forEach(function (v) { add(cur, E.wordTask(v, null, ctx)); });
    var tIds = topicsForDay(day);
    if (!tIds.length) tIds = weakestTopics(1);
    drillsFor(tIds, 3).forEach(function (it) { add(cur, it); });
    sentencesFor(day, 3).forEach(function (s, k) {
      var builders = [B.build, B.translate, B.dictation];
      add(cur, builders[k % 3](s));
    });
    // 30 % older material: weak and due words from other lessons, recycled in sentences
    var oldWords = E.weakWords(12).map(function (x) { return x.word; }).filter(function (v) { return v.day !== day; });
    E.dueWords().forEach(function (x) { if (x.word.day !== day && oldWords.indexOf(x.word) < 0) oldWords.push(x.word); });
    if (oldWords.length < 4) oldWords = oldWords.concat(shuffle(D.vocab.filter(function (v) { return v.day && v.day < day && v.ex && v.ex.length && E.word(v.id); })).slice(0, 6));
    oldWords.slice(0, 6).forEach(function (v) {
      var ex = exampleFor(v, 14);
      add(old, ex && Math.random() < 0.5 ? (Math.random() < 0.5 ? B.build(ex, [v.id]) : B.translate(ex, [v.id])) : E.wordTask(v, "controlled", ctx));
    });
    drillsFor(weakestTopics(2).filter(function (t) { return tIds.indexOf(t) < 0; }), 2).forEach(function (it) { add(old, it); });
    var doms = ["naval", "work", "mech", lesson ? lesson.dom : "general"];
    productionFor(2, doms).forEach(function (it) { add(cur, it); });
    // trim to budget keeping the 70/30 ratio
    var target = budget, curT = target * 0.7, oldT = target * 0.3;
    while (secondsOf(cur) > curT && cur.length > 4) cur.pop();
    while (secondsOf(old) > oldT && old.length > 2) old.pop();
    var mixed = E.mix(cur.concat(old));
    mixed.forEach(function (it) { it.old = old.indexOf(it) >= 0; });
    return mixed;
  };

  /* custom sessions for the exercise library */
  E.buildCustom = function (kind, opts) {
    opts = opts || {};
    var n = opts.n || 12, items = [], i;
    var pool = D.vocab.filter(function (v) { return v.en && (!opts.dom || v.dom === opts.dom || v.grp === opts.dom) && (!opts.day || v.day === opts.day) && (!opts.src || v.src === opts.src); });
    if (opts.recent) { var last = E.currentLessonDay(); pool = pool.filter(function (v) { return v.day && v.day > last - opts.recent; }); }
    if (kind === "vocab-recognize") items = shuffle(pool).slice(0, n).map(B.recognize);
    else if (kind === "vocab-recall") items = shuffle(pool).slice(0, n).map(B.recall);
    else if (kind === "vocab-cloze") items = shuffle(pool.filter(function (v) { return v.ex && v.ex.length; })).slice(0, n * 2).map(B.controlled).filter(Boolean).slice(0, n);
    else if (kind === "vocab-gender") items = shuffle(pool.filter(function (v) { return v.g; })).slice(0, n).map(B.gender);
    else if (kind === "vocab-produce") items = shuffle(pool.filter(function (v) { return v.ex && v.ex.length; })).slice(0, Math.min(n, 6)).map(B.produce);
    else if (kind === "weak") items = E.weakWords(n).map(function (x) { return E.wordTask(x.word); });
    else if (kind === "mistakes") items = E.openMistakes().slice(0, n).map(function (m) { return (m.ref && E.itemFromRef(m.ref)) || m.item; });
    else if (kind === "drill") {
      var dpool = D.drills.filter(function (d) { return (!opts.topic || d.topic === opts.topic || E.topicCategory(d.topic) === opts.topic) && (!opts.level || d.level === opts.level); });
      items = shuffle(dpool).slice(0, n).map(B.drill);
    } else if (kind === "production") {
      var ppool = D.production.filter(function (p) { return (!opts.ptype || p.type === opts.ptype) && (!opts.dom || p.dom === opts.dom); });
      items = shuffle(ppool).slice(0, n).map(B.production);
    } else {
      var spool = D.sentences.filter(function (s) { return (!opts.day || s.day === opts.day) && (!opts.dom || s.dom === opts.dom) && (!opts.level || s.lv === opts.level); });
      var fn = { build: B.build, translate: B.translate, dictation: B.dictation, "listen-mc": B.listenMc, speak: B.speakShadow }[kind];
      if (fn) { for (i = 0, spool = shuffle(spool); i < spool.length && items.length < n; i++) { var it = fn(spool[i]); if (it) items.push(it); } }
      if (kind === "questions") items = shuffle(D.questions.filter(function (q) { return !opts.day || q.day === opts.day; })).slice(0, n).map(B.question);
    }
    items = items.filter(Boolean);
    return opts.noMix ? items : E.mix(items);
  };

  /* ------------------------------------------------------------------ the day */
  E.planToday = function () {
    var mode = E.dailyMode(), d = dayRec(), next = E.nextLesson();
    if (d.steps.lesson && d.lessons.length) next = D.lByDay[d.lessons[d.lessons.length - 1]] || next;
    var rc = E.reviewCounts();
    var reviewMin = Math.min(mode.reviewMin + 3, Math.max(3, Math.round((rc.total * 22) / 60)));
    if (!rc.total) reviewMin = 0;
    var steps = [
      { id: "lesson", title: next ? "Dzień " + next.day + " — " + next.pl : "Lekcja dnia", est: next ? 10 : 8,
        lesson: next, done: !!d.steps.lesson },
      { id: "review", title: "Powtórki", est: Math.max(reviewMin, rc.total ? 3 : 0), count: rc.total, done: !!d.steps.review },
      { id: "practice", title: "Praktyka", est: mode.practiceMin, done: !!d.steps.practice },
      { id: "speak", title: "Mówienie", est: 5, done: !!d.steps.speak }
    ];
    var total = steps.reduce(function (s, x) { return s + x.est; }, 0), done = steps.filter(function (s) { return s.done; }).length;
    return { date: E.today(), mode: mode, steps: steps, total: total, doneCount: done, complete: done === steps.length };
  };
  E.daySummary = function (date) {
    var d = dayRec(date), plan = E.planToday(), cats = Object.keys(d.cats).sort(function (a, b) { return d.cats[b] - d.cats[a]; });
    var weakT = weakestTopics(2).map(function (id) { return (D.gById[id] || {}).title || id; });
    return { minutes: Math.round(d.sec / 60), attempts: d.n, accuracy: d.n ? Math.round(100 * d.ok / d.n) : null,
      masteredWords: d.mastered, masteredGrammar: d.grammarMastered,
      weakAreas: cats.slice(0, 2).map(function (c) { return E.CATEGORY_LABELS[c] || c; }).concat(cats.length ? [] : weakT).slice(0, 3),
      tomorrow: E.forecast(1), next: E.nextLesson(), plan: plan };
  };

  /* ------------------------------------------------------------------ lessons progress / resume */
  E.lessonProgress = function (day, info) {
    var Ls = col("lessons"), r = Ls[day] || { status: "started", pct: 0, section: null, ts: 0 };
    if (info.pct !== undefined) r.pct = Math.max(r.pct || 0, info.pct);
    if (info.section !== undefined) r.section = info.section;
    if (info.scroll !== undefined) r.scroll = info.scroll;
    r.ts = Date.now();
    Ls[day] = r; save("lessons");
    var R = col("resume"); R.lesson = { day: +day, pct: r.pct, section: r.section, ts: r.ts }; save("resume");
  };
  E.completeLesson = function (day) {
    var Ls = col("lessons"), r = Ls[day] || {};
    r.status = "done"; r.pct = 1; r.done = E.today(); r.ts = Date.now(); Ls[day] = r; save("lessons");
    var L = D.lByDay[day], mode = E.dailyMode();
    var ids = L ? L.words.filter(function (id) { return D.byId[id] && D.byId[id].en; }) : [];
    // struggling: bring only the most relevant words in today; the rest follow through the daily budget
    if (mode.mode === "struggling") ids = ids.slice(0, mode.focusWords);
    E.queueWords(ids);
    var d = dayRec(); if (d.lessons.indexOf(+day) < 0) d.lessons.push(+day); d.steps.lesson = true; save("days");
    if (E.settings().studiedThroughDay !== null && day > E.settings().studiedThroughDay) E.setSetting("studiedThroughDay", +day);
    var R = col("resume"); if (R.lesson && R.lesson.day === +day) { R.lesson.pct = 1; save("resume"); }
    E.touchStreak();
    return ids.length;
  };
  E.saveSession = function (s) { var R = col("resume"); R.session = s; save("resume"); };
  E.getSession = function (kind) { var R = col("resume"), s = R.session; return s && s.kind === kind && s.date === E.today() ? s : null; };
  E.clearSession = function () { var R = col("resume"); delete R.session; save("resume"); };

  /* ------------------------------------------------------------------ migration from the previous site */
  E.migrate = function () {
    var L = col("learner");
    if (L.migrated) return;
    try {
      if (typeof localStorage !== "undefined") {
        var missed = JSON.parse(localStorage.getItem("pl-missed") || "{}");
        Object.keys(missed).forEach(function (k) {
          var p = k.split("-");
          E.addMistake({ ref: "q:q" + p[0] + "-" + p[1], cat: "comprehension", type: "self", prompt: "Pytanie z lekcji D" + p[0],
            answer: "", expected: "", explain: "Zaznaczone wcześniej jako „nie wyszło” (stara wersja strony).", skill: "reading", words: [], item: null });
        });
        save("mistakes");
      }
    } catch (e) {}
    L.migrated = true; save("learner");
  };

  E.PREP_HINT = (root && root.PDI && root.PDI.eval && root.PDI.eval.PREP_CASE) || null;
  var api = E;
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  else { root.PDI = root.PDI || {}; root.PDI.engine = api; }
})(this);
