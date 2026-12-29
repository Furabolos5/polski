/* Answer evaluation with error classification.
   PDI.evaluate(userText, acceptedAnswers, opts) → {
     verdict: exact | diacritics | spelling | word-order | form | incomplete | extra | wrong-word | empty,
     ok: bool (counts as correct for scheduling), quality: 0..3, expected, label, note, diff: [{w, s}] }
   opts: { flexOrder: bool (word order may legitimately differ), lemma: string (hint form, e.g. "stocznia"),
           prev: string (word before the gap, for preposition explanations) }
   Works in the browser (window.PDI) and in Node (module.exports) for tests. */
(function (root) {
  "use strict";
  var DIA = { "ą": "a", "ć": "c", "ę": "e", "ł": "l", "ń": "n", "ó": "o", "ś": "s", "ź": "z", "ż": "z" };

  function norm(s) {
    return String(s || "").toLowerCase().replace(/[„”"«»“‘’'.,;:!?()\[\]—–…]/g, " ").replace(/-/g, " ")
      .replace(/\s+/g, " ").trim();
  }
  function plain(s) { return norm(s).replace(/[ąćęłńóśźż]/g, function (c) { return DIA[c]; }); }
  function toks(s) { return norm(s).split(" ").filter(Boolean); }

  function lev(a, b) {
    if (a === b) return 0;
    var m = a.length, n = b.length, i, j, prev = [], cur = [];
    for (j = 0; j <= n; j++) prev[j] = j;
    for (i = 1; i <= m; i++) {
      cur = [i];
      for (j = 1; j <= n; j++) {
        cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
      }
      prev = cur;
    }
    return prev[n];
  }
  function sameMultiset(a, b) {
    if (a.length !== b.length) return false;
    var x = a.slice().sort(), y = b.slice().sort();
    for (var i = 0; i < x.length; i++) if (x[i] !== y[i]) return false;
    return true;
  }
  /* two forms of one word: they differ only in the last 1–3 letters (an ending), not in the middle */
  function endingOnly(a, b) {
    var cp = 0, n = Math.min(a.length, b.length);
    while (cp < n && a[cp] === b[cp]) cp++;
    // a different ending changes the last letter or the length (stocznia → stoczni, widzę → widzą);
    // a single slip inside the word (kadłub → kadłób) is a spelling mistake, not grammar
    return cp >= 3 && cp >= n - 3 && Math.abs(a.length - b.length) <= 3 &&
      (a.length !== b.length || a[a.length - 1] !== b[b.length - 1]);
  }

  /* word-level alignment (LCS) for a visual diff */
  function diff(target, mine) {
    var a = toks(target), b = toks(mine), n = a.length, m = b.length, T = [], i, j;
    for (i = 0; i <= n; i++) { T.push([]); for (j = 0; j <= m; j++) T[i].push(0); }
    for (i = n - 1; i >= 0; i--) for (j = m - 1; j >= 0; j--)
      T[i][j] = plain(a[i]) === plain(b[j]) ? T[i + 1][j + 1] + 1 : Math.max(T[i + 1][j], T[i][j + 1]);
    var out = []; i = 0; j = 0;
    while (i < n || j < m) {
      if (i < n && j < m && plain(a[i]) === plain(b[j])) { out.push({ w: b[j], s: a[i] === b[j] ? "ok" : "dia", exp: a[i] }); i++; j++; }
      else if (j < m && (i >= n || T[i][j + 1] >= T[i + 1][j])) { out.push({ w: b[j], s: "extra" }); j++; }
      else { out.push({ w: a[i], s: "missing" }); i++; }
    }
    return out;
  }

  /* preposition → case, for teaching explanations in cloze items */
  var PREP_CASE = {
    "do": "genitive", "bez": "genitive", "dla": "genitive", "od": "genitive", "u": "genitive",
    "około": "genitive", "podczas": "genitive", "według": "genitive", "wokół": "genitive", "obok": "genitive",
    "koło": "genitive", "wzdłuż": "genitive", "mimo": "genitive", "zamiast": "genitive", "oprócz": "genitive",
    "dzięki": "dative", "wbrew": "dative", "przeciw": "dative", "przeciwko": "dative", "ku": "dative",
    "przez": "accusative", "przy": "locative", "o": "locative or accusative",
    "w": "locative (where?) or accusative (where to?)", "we": "locative (where?) or accusative (where to?)",
    "na": "locative (where?) or accusative (where to?)", "po": "locative (after what?) or accusative (for what?)",
    "z": "instrumental (with whom/what?) or genitive (from where? of what?)", "ze": "instrumental or genitive",
    "nad": "instrumental (where?) or accusative (where to?)", "pod": "instrumental (where?) or accusative (where to?)",
    "przed": "instrumental", "za": "instrumental (where?) or accusative (for how much? for what?)", "między": "instrumental"
  };

  function evaluate(user, answers, opts) {
    opts = opts || {};
    answers = (Array.isArray(answers) ? answers : [answers]).filter(function (a) { return a !== undefined && a !== null; });
    var expected = answers[0] || "";
    var u = norm(user);
    var R = function (verdict, ok, quality, label, note, best) {
      best = best || expected;
      return { verdict: verdict, ok: ok, quality: quality, label: label, note: note || "", expected: best,
        diff: diff(best, user), user: user };
    };
    if (!u) return R("empty", false, 0, "No answer", "Write something, even part of it.");

    var best = null, bestScore = -1, i;
    for (i = 0; i < answers.length; i++) {
      var a = answers[i];
      if (norm(a) === u) return R("exact", true, 3, "Dobrze!", "", a);
      var s = 1 - lev(plain(a), plain(u)) / Math.max(plain(a).length, 1);
      if (s > bestScore) { bestScore = s; best = a; }
    }
    var ta = toks(best), tu = toks(user), pa = plain(best), pu = plain(user);

    if (pa === pu) {
      var missing = [];
      ta.forEach(function (w, k) { if (tu[k] && w !== tu[k]) missing.push(w); });
      var endingMark = missing.some(function (w) { return /[ęą]$/.test(w); });
      return R("diacritics", true, 2, "Right, but mind the Polish letters",
        "Missing Polish letters: " + missing.join(", ") + ". The grammar is right." +
        (endingMark ? " A final -ę or -ą is often an ending (pracuję = I, pracuje = he), so it is worth writing." : ""), best);
    }
    if (ta.length > 1 && sameMultiset(ta.map(plain), tu.map(plain))) {
      if (opts.flexOrder) return R("word-order", true, 2, "Dobrze — inny szyk",
        "Your word order differs from the model. Polish order is flexible: the new information usually goes last.", best);
      return R("word-order", false, 1, "Almost: word order", "All the words are right, but in a different order.", best);
    }
    var dist = lev(pa, pu), len = Math.max(pa.length, 1);
    if (dist <= (len >= 10 ? 2 : 1) && ta.length === tu.length) {
      // a single small slip: is it a real form error (different ending) or a typo?
      var formErr = false;
      ta.forEach(function (w, k) {
        var x = tu[k] || "";
        if (plain(w) !== plain(x) && endingOnly(plain(w), plain(x))) formErr = true;
      });
      if (!formErr) return R("spelling", true, 1, "Almost: a typo", "A small spelling slip. Compare below.", best);
    }
    // same number of words; differences only in endings → grammatical form error
    if (ta.length === tu.length) {
      var formDiffs = [], otherDiffs = 0;
      ta.forEach(function (w, k) {
        var x = tu[k];
        if (plain(w) === plain(x)) return;
        if (endingOnly(plain(w), plain(x))) formDiffs.push([x, w, k > 0 ? ta[k - 1] : ""]); else otherDiffs++;
      });
      if (formDiffs.length && !otherDiffs) {
        var note = formDiffs.map(function (p) { return p[0] + " → " + p[1]; }).join(", ");
        var expl = "";
        var prep = opts.prev || formDiffs[0][2] || "";
        if (prep && PREP_CASE[prep.toLowerCase()]) expl = " The preposition „" + prep + "” needs this case here: " + PREP_CASE[prep.toLowerCase()] + ".";
        return R("form", false, 0, "Wrong form (grammar)", "Right word, wrong form: " + note + "." + expl, best);
      }
    }
    // incomplete or extra words
    var mapU = {}, covered = 0;
    tu.forEach(function (w) { mapU[plain(w)] = (mapU[plain(w)] || 0) + 1; });
    ta.forEach(function (w) { var p = plain(w); if (mapU[p]) { mapU[p]--; covered++; } });
    if (tu.length < ta.length && covered === tu.length) return R("incomplete", false, 0, "Incomplete",
      "Missing words: " + diff(best, user).filter(function (d) { return d.s === "missing"; }).map(function (d) { return d.w; }).join(", ") + ".", best);
    if (tu.length > ta.length && covered === ta.length) return R("extra", !!opts.flexOrder, opts.flexOrder ? 1 : 0, "Extra words",
      "Your answer has words the model does not. Check whether you need them.", best);
    if (covered / Math.max(ta.length, 1) >= 0.6) return R("partial", false, 1, "Partly right",
      "Most words are right. Compare the marked differences.", best);
    return R("wrong-word", false, 0, "Not quite", ta.length === 1 ? "A different word was expected." : "Your answer is quite different from the model.", best);
  }

  /* keyword check for open answers (answer-in-Polish, speaking, writing): groups = [["pracuję","pracuje"], ...] */
  function keywords(text, groups) {
    var t = " " + plain(text) + " ", hit = [], miss = [];
    (groups || []).forEach(function (g) {
      var alts = Array.isArray(g) ? g : [g];
      var found = alts.some(function (k) { return t.indexOf(" " + plain(k)) >= 0; });
      (found ? hit : miss).push(alts[0]);
    });
    return { hit: hit, miss: miss, ratio: groups && groups.length ? hit.length / groups.length : 1 };
  }

  var api = { evaluate: evaluate, keywords: keywords, norm: norm, plain: plain, tokens: toks, lev: lev, diff: diff, PREP_CASE: PREP_CASE };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  else { root.PDI = root.PDI || {}; root.PDI.eval = api; }
})(this);
