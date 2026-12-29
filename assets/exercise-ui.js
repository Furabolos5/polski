/* =====================================================================================
   Exercise player — renders any normalized exercise item, evaluates the answer with
   PDI.eval, records the result in the learning engine and explains mistakes.

   Item types: mc · listen-mc · type · cloze · translate · listen-type · build · produce ·
               answer · selfcheck · speak
   To add a new type: add a renderer to RENDER below (it must call done(result)).
   ===================================================================================== */
(function () {
  "use strict";
  var PDI = window.PDI = window.PDI || {};
  var esc = function (s) { return PDI.esc(s); };
  var SKILL = { vocab: "Words", grammar: "Grammar", reading: "Reading", listening: "Listening", speaking: "Speaking", writing: "Writing" };
  var SKILL_CLS = { vocab: "navy", grammar: "violet", reading: "ochre", listening: "green", speaking: "red", writing: "ochre" };
  var MODE = { recognize: "recognise", recall: "recall", controlled: "form in context", sentence: "sentence", conversation: "your own words", listening: "listening", gender: "gender" };

  function plKeyboard() {
    return '<div class="kbd-pl" aria-label="Polish letters">' + "ą ć ę ł ń ó ś ź ż".split(" ").map(function (l) {
      return '<button type="button" data-l="' + l + '" tabindex="-1">' + l + "</button>";
    }).join("") + "</div>";
  }
  function wireKeyboard(root, input) {
    var k = root.querySelector(".kbd-pl"); if (!k) return;
    k.addEventListener("mousedown", function (e) { e.preventDefault(); });
    k.onclick = function (e) {
      var l = e.target.getAttribute("data-l"); if (!l) return;
      var s = input.selectionStart || input.value.length, en = input.selectionEnd || s;
      input.value = input.value.slice(0, s) + l + input.value.slice(en);
      input.focus(); input.setSelectionRange(s + 1, s + 1);
    };
  }
  function diffHtml(diff) {
    return '<div class="diff">' + diff.map(function (d) {
      var cls = d.s === "ok" ? "w-ok" : d.s === "dia" ? "w-dia" : d.s === "extra" ? "w-extra" : "w-missing";
      var title = d.s === "dia" ? ' title="correct: ' + esc(d.exp) + '"' : d.s === "missing" ? ' title="missing"' : d.s === "extra" ? ' title="extra"' : "";
      return '<span class="' + cls + '"' + title + ">" + esc(d.s === "dia" ? d.w : d.w) + "</span>";
    }).join(" ") + "</div>";
  }
  function playButtons(text) {
    if (!PDI.speech.canSpeak()) return '<p class="muted small">This browser cannot read aloud. Read the text in the answer.</p>';
    return '<div class="row">' + PDI.sayButton(text, "Play") + PDI.sayButton(text, "Slower", 0.65) + "</div>";
  }

  /* ---------------------------------------------------------------- renderers */
  var RENDER = {};
  function mcRender(item, box, done, listen) {
    var opts = item.options || [];
    box.querySelector(".ex-body").innerHTML = (listen ? playButtons(item.tts) : "") +
      '<div class="opts' + (opts.length === 3 && opts.join("").length < 40 ? "" : "") + '" role="group" aria-label="Answers">' +
      opts.map(function (o, i) { return '<button type="button" class="opt" data-i="' + i + '"><span class="k">' + (i + 1) + "</span><span>" + esc(o) + "</span></button>"; }).join("") + "</div>";
    if (listen) setTimeout(function () { PDI.speech.speak(item.tts); }, 250);
    var answered = false;
    function choose(i) {
      if (answered) return; answered = true;
      var ok = i === item.correct;
      PDI.$$(".opt", box).forEach(function (b, k) { b.disabled = true; if (k === item.correct) b.classList.add("ok"); if (k === i && !ok) b.classList.add("bad"); });
      done({ ok: ok, quality: ok ? 2 : 0, verdict: ok ? "exact" : "wrong-word", user: opts[i], expected: opts[item.correct],
        label: ok ? "Correct!" : "Not quite", note: "" });
    }
    box.querySelector(".opts").onclick = function (e) { var b = e.target.closest(".opt"); if (b) choose(+b.getAttribute("data-i")); };
    box._key = function (e) { var n = +e.key; if (n >= 1 && n <= opts.length) { choose(n - 1); return true; } };
  }
  RENDER.mc = function (item, box, done) { mcRender(item, box, done, false); };
  RENDER["listen-mc"] = function (item, box, done) { mcRender(item, box, done, true); };

  function typed(item, box, done, opts) {
    opts = opts || {};
    var multi = opts.multi;
    box.querySelector(".ex-body").innerHTML = (opts.listen ? playButtons(item.tts) : "") +
      (item.hint ? '<p class="muted small">Hint: ' + esc(item.hint) + "</p>" : "") +
      '<div class="answer-row">' + (multi ? '<textarea class="input" rows="2" aria-label="Your answer" autocapitalize="off" spellcheck="false"></textarea>' :
        '<input class="input" aria-label="Your answer" autocomplete="off" autocapitalize="off" spellcheck="false">') + "</div>" + plKeyboard() +
      '<div class="ex-actions"><button type="button" class="btn ghost" data-dunno>I don’t know</button><button type="button" class="btn primary" data-check>Check</button></div>';
    if (opts.listen) setTimeout(function () { PDI.speech.speak(item.tts); }, 250);
    var inp = box.querySelector(".input"); wireKeyboard(box, inp);
    setTimeout(function () { inp.focus(); }, 60);
    function check(dunno) {
      var r = dunno ? { ok: false, quality: 0, verdict: "dunno", label: "Answer", note: "", expected: item.answers[0], user: "", diff: [] } :
        PDI.eval.evaluate(inp.value, item.answers, { flexOrder: item.flexOrder, prev: item.prev });
      if (!dunno && r.verdict === "empty") { inp.focus(); PDI.toast("Type an answer or choose “I don’t know”."); return; }
      inp.disabled = true;
      done(r);
    }
    box.querySelector("[data-check]").onclick = function () { check(false); };
    box.querySelector("[data-dunno]").onclick = function () { check(true); };
    inp.addEventListener("keydown", function (e) { if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); check(false); } });
  }
  RENDER.type = function (item, box, done) { typed(item, box, done); };
  RENDER.cloze = function (item, box, done) { typed(item, box, done); };
  RENDER.translate = function (item, box, done) { typed(item, box, done, { multi: true }); };
  RENDER["listen-type"] = function (item, box, done) { typed(item, box, done, { multi: true, listen: true }); };

  RENDER.build = function (item, box, done) {
    var built = [], toks = item.tokens.slice();
    function draw() {
      box.querySelector(".ex-body").innerHTML =
        '<div class="tokens built" aria-label="Your sentence">' + (built.length ? built.map(function (k, j) { return '<button type="button" class="tok" data-j="' + j + '">' + esc(toks[k]) + "</button>"; }).join("") + '<span class="serif" style="align-self:center">' + esc(item.end || "") + "</span>" : '<span class="muted small" style="align-self:center">Tap the words below to build the sentence…</span>') + "</div>" +
        '<div class="tokens" aria-label="Words to choose from">' + toks.map(function (t, k) { return built.indexOf(k) >= 0 ? "" : '<button type="button" class="tok" data-k="' + k + '">' + esc(t) + "</button>"; }).join("") + "</div>" +
        '<div class="ex-actions"><button type="button" class="btn ghost" data-clear>Clear</button><button type="button" class="btn ghost" data-dunno>I don’t know</button><button type="button" class="btn primary" data-check' + (built.length < toks.length ? " disabled" : "") + ">Check</button></div>";
      box.querySelector(".ex-body").onclick = function (e) {
        var k = e.target.closest("[data-k]"), j = e.target.closest("[data-j]");
        if (k) { built.push(+k.getAttribute("data-k")); draw(); }
        else if (j) { built.splice(+j.getAttribute("data-j"), 1); draw(); }
        else if (e.target.closest("[data-clear]")) { built = []; draw(); }
        else if (e.target.closest("[data-dunno]")) done({ ok: false, quality: 0, verdict: "dunno", label: "Answer", expected: item.answers[0] + (item.end || ""), user: "", diff: [], note: "" });
        else if (e.target.closest("[data-check]")) {
          var mine = built.map(function (x) { return toks[x]; }).join(" ");
          var r = PDI.eval.evaluate(mine, item.answers, { flexOrder: true });
          r.expected = item.answers[0] + (item.end || "");
          if (r.verdict === "word-order") r.note = "Your word order differs from the model. Polish allows many orders; new information usually goes last. Compare both out loud.";
          done(r);
        }
      };
    }
    draw();
  };

  RENDER.produce = function (item, box, done) {
    box.querySelector(".ex-body").innerHTML = '<textarea class="input" rows="3" aria-label="Your sentence" placeholder="Write a full sentence in Polish…"></textarea>' + plKeyboard() +
      '<div class="ex-actions"><button type="button" class="btn ghost" data-dunno>Show an example</button><button type="button" class="btn primary" data-check>Check</button></div>';
    var inp = box.querySelector("textarea"); wireKeyboard(box, inp); setTimeout(function () { inp.focus(); }, 60);
    function check(dunno) {
      var text = inp.value.trim(), words = PDI.eval.tokens(text);
      var forms = (item.forms || []).map(PDI.eval.plain);
      var used = words.some(function (w) { var p = PDI.eval.plain(w); return forms.some(function (f) { return p === f || (f.length > 4 && p.indexOf(f.slice(0, f.length - 2)) === 0); }); });
      var enough = words.length >= (item.minWords || 4);
      var ok = !dunno && used && enough;
      var miss = [];
      if (!used) miss.push("the sentence does not contain “" + (item.forms || [""])[0] + "” in any form");
      if (!enough) miss.push("too short: write at least " + (item.minWords || 4) + " words");
      done({ ok: ok, quality: ok ? 2 : 0, verdict: ok ? "exact" : dunno ? "dunno" : "incomplete", user: text,
        label: ok ? "Good, you used the word" : dunno ? "Example" : "Not yet", expected: item.model || "",
        note: ok ? "Only the word and the length are checked. Read your sentence aloud and compare the endings with the example." : miss.join("; ") + ".", diff: [] });
    }
    box.querySelector("[data-check]").onclick = function () { check(false); };
    box.querySelector("[data-dunno]").onclick = function () { check(true); };
  };

  function micBlock(target) {
    if (!PDI.speech.canListen()) return '<p class="muted small">Speech recognition needs Chrome or Edge. Say the answer aloud, then type it.</p>';
    return '<div class="center"><button type="button" class="speak-orb" data-mic aria-label="Press to speak">' + PDI.icon("mic") + '</button><div class="muted small" data-mic-status>Press and speak Polish</div></div>';
  }
  function wireMic(box, onText) {
    var orb = box.querySelector("[data-mic]"); if (!orb) return null;
    var st = box.querySelector("[data-mic-status]");
    var rec = PDI.speech.recognizer({
      onText: function (f, i) { onText(f + (i ? " " + i : ""), false); },
      onEnd: function (f) { orb.classList.remove("rec"); st.textContent = f ? "Done. You can edit the text" : "Press and speak Polish"; onText(f, true); },
      onError: function (m) { orb.classList.remove("rec"); st.textContent = m; }
    });
    orb.onclick = function () {
      if (rec.active()) { rec.stop(); return; }
      PDI.speech.stop(); rec.start(); orb.classList.add("rec"); st.textContent = "Listening… (press again to stop)";
    };
    return rec;
  }

  RENDER.answer = function (item, box, done) {
    box.querySelector(".ex-body").innerHTML = micBlock() + '<textarea class="input" rows="3" aria-label="Your answer" placeholder="Answer in a full sentence…" style="margin-top:12px"></textarea>' + plKeyboard() +
      '<div class="ex-actions"><button type="button" class="btn ghost" data-dunno>Show the model answer</button><button type="button" class="btn primary" data-check>Check</button></div>';
    var inp = box.querySelector("textarea"); wireKeyboard(box, inp);
    wireMic(box, function (t) { inp.value = t; });
    function check(dunno) {
      var text = inp.value.trim();
      var kw = PDI.eval.keywords(text, item.keywords || []);
      var direct = PDI.eval.evaluate(text, item.answers || [], { flexOrder: true });
      var ok = !dunno && (direct.ok || (PDI.eval.tokens(text).length >= 3 && kw.ratio >= 0.6));
      done({ ok: ok, quality: ok ? (direct.ok ? 3 : 2) : 0, verdict: ok ? "exact" : dunno ? "dunno" : "incomplete", user: text, expected: item.model,
        label: ok ? "Correct!" : dunno ? "Model answer" : "Try again next time",
        note: (kw.miss.length && !dunno ? "Missing: " + kw.miss.join(", ") + ". " : "") + "Your answer can be right even if it differs from the model.", diff: [] });
    }
    box.querySelector("[data-check]").onclick = function () { check(false); };
    box.querySelector("[data-dunno]").onclick = function () { check(true); };
  };

  RENDER.selfcheck = function (item, box, done) {
    box.querySelector(".ex-body").innerHTML = '<textarea class="input" rows="3" aria-label="Your answer" placeholder="Write your answer in Polish before you see the model…"></textarea>' + plKeyboard() +
      '<div class="ex-actions"><button type="button" class="btn primary" data-reveal>Show the model answer</button></div><div data-model></div>';
    var inp = box.querySelector("textarea"); wireKeyboard(box, inp);
    box.querySelector("[data-reveal]").onclick = function () {
      this.remove();
      box.querySelector("[data-model]").innerHTML = '<div class="feedback"><div class="label">Model from the lesson</div><div class="model" style="margin-top:6px">' + item.model + "</div></div>" +
        '<p class="small muted" style="margin-top:12px">How did it go?</p><div class="row"><button type="button" class="btn" data-q="0">✗ I couldn’t</button><button type="button" class="btn" data-q="1">≈ Partly</button><button type="button" class="btn primary" data-q="2">✓ I could</button></div>';
      box.querySelector("[data-model]").onclick = function (e) {
        var b = e.target.closest("[data-q]"); if (!b) return;
        var q = +b.getAttribute("data-q");
        done({ ok: q >= 1, quality: q, verdict: q === 2 ? "exact" : q === 1 ? "partial" : "self", user: inp.value, expected: "", label: "", note: "", diff: [], silent: true });
      };
    };
  };

  RENDER.speak = function (item, box, done) {
    var can = PDI.speech.canListen();
    box.querySelector(".ex-body").innerHTML = playButtons(item.tts) + (item.en ? '<p class="muted small">' + esc(item.en) + "</p>" : "") + micBlock() +
      '<div class="transcript" aria-live="polite" data-tr>' + (can ? "" : "") + "</div>" +
      '<div class="ex-actions">' + (can ? '<button type="button" class="btn ghost" data-skip>I can’t speak now</button><button type="button" class="btn primary" data-check disabled>Check</button>' :
        '<button type="button" class="btn" data-q="0">✗ Hard</button><button type="button" class="btn" data-q="1">≈ Almost</button><button type="button" class="btn primary" data-q="2">✓ Said it fluently</button>') + "</div>";
    var heard = "";
    var tr = box.querySelector("[data-tr]");
    if (!can) tr.innerHTML = '<span class="muted small">Say it aloud two or three times, stressing the second-last syllable, then rate yourself.</span>';
    wireMic(box, function (t, fin) { heard = t; tr.textContent = t; var c = box.querySelector("[data-check]"); if (c) c.disabled = !t; });
    box.querySelector(".ex-actions").onclick = function (e) {
      if (e.target.closest("[data-check]")) {
        var r = PDI.eval.evaluate(heard, item.answers, { flexOrder: true });
        var exp = PDI.eval.tokens(item.answers[0]), got = {};
        PDI.eval.tokens(heard).forEach(function (w) { got[PDI.eval.plain(w)] = 1; });
        var hit = exp.filter(function (w) { return got[PDI.eval.plain(w)]; }).length, ratio = hit / Math.max(1, exp.length);
        var ok = ratio >= 0.8;
        done({ ok: ok, quality: ratio >= 0.95 ? 3 : ok ? 2 : ratio >= 0.6 ? 1 : 0, verdict: ok ? "exact" : "partial", user: heard, expected: item.answers[0],
          label: Math.round(ratio * 100) + "% of words recognised", diff: r.diff,
          note: ok ? "You were understood." : "The words in red were not recognised. Say them more clearly or check the stress." });
      } else if (e.target.closest("[data-skip]")) done({ ok: true, quality: 1, verdict: "skipped", user: "", expected: item.answers[0], label: "Skipped", note: "", diff: [], silent: true, skip: true });
      else { var b = e.target.closest("[data-q]"); if (b) { var q = +b.getAttribute("data-q"); done({ ok: q >= 1, quality: q, verdict: "self", user: "", expected: item.answers[0], label: "", note: "", diff: [], silent: true }); } }
    };
  };
  PDI.RENDER = RENDER;
  PDI.micBlock = micBlock; PDI.wireMic = wireMic; PDI.plKeyboard = plKeyboard; PDI.wireKeyboard = wireKeyboard; PDI.diffHtml = diffHtml;

  /* ---------------------------------------------------------------- feedback panel */
  function feedbackHtml(item, r) {
    var cls = r.ok && r.quality >= 2 ? "ok" : r.ok || r.quality === 1 ? "near" : "bad";
    var html = '<div class="feedback ' + cls + '" role="status"><div class="verdict">' + esc(r.label || (r.ok ? "Correct!" : "Not quite")) + "</div><dl>";
    if (r.user && r.verdict !== "exact" && item.type !== "mc" && item.type !== "listen-mc") html += "<dt>Your answer</dt><dd>" + (r.diff && r.diff.length ? diffHtml(r.diff) : '<span class="model">' + esc(r.user) + "</span>") + "</dd>";
    if (r.expected && (r.verdict !== "exact" || item.type === "listen-type" || item.type === "produce" || item.type === "answer"))
      html += "<dt>" + (r.ok ? "Model" : "Correct") + '</dt><dd class="model">' + esc(r.expected) + "</dd>";
    var why = [r.note, item.explain].filter(Boolean).join(" ");
    if (why) html += "<dt>" + (r.ok ? "Note" : "Why?") + "</dt><dd>" + esc(why) + "</dd>";
    if (item.cat && !r.ok) html += "<dt>Category</dt><dd>" + esc((PDI.engine.CATEGORY_LABELS[item.cat] || item.cat)) + "</dd>";
    if (item.en && (item.type === "listen-type" || item.type === "cloze")) html += '<dt>Meaning</dt><dd class="muted">' + esc(item.en) + "</dd>";
    html += "</dl>";
    if (item.tts && PDI.speech.canSpeak()) html += '<div class="row" style="margin-top:10px">' + PDI.sayButton(item.tts, "Hear the correct version") + "</div>";
    return html + "</div>";
  }

  /* ---------------------------------------------------------------- the player */
  PDI.player = function (el, items, opts) {
    opts = opts || {};
    var E = PDI.engine, idx = opts.startAt || 0, results = opts.results || [], t0 = Date.now(), changes = [];
    items = items.filter(Boolean);
    function persist() { if (opts.sessionKind) E.saveSession({ kind: opts.sessionKind, date: E.today(), items: items, idx: idx, results: results }); }
    function finish() {
      if (opts.sessionKind) E.clearSession();
      var ok = results.filter(function (r) { return r.ok; }).length;
      var up = changes.filter(function (c) { return c.to !== c.from; });
      var summary = { n: results.length, ok: ok, minutes: Math.max(1, Math.round((Date.now() - t0) / 60000)), changes: up };
      if (opts.onDone) { opts.onDone(summary, el); return; }
      el.innerHTML = '<div class="ex ex-done"><div class="label">Set finished</div><div class="big">' + ok + " / " + results.length + "</div>" +
        '<p class="muted">right · about ' + summary.minutes + " min</p>" +
        (up.length ? '<p class="small">Words that moved: ' + up.slice(0, 8).map(function (c) { var v = E.data.byId[c.id]; return (v ? esc(v.l) : c.id) + " → " + (E.STATE_LABELS[c.to] || c.to); }).join(", ") + "</p>" : "") +
        '<div class="row" style="justify-content:center;margin-top:16px">' + (opts.again ? '<button class="btn" type="button" data-again>Again</button>' : "") +
        '<a class="btn primary" href="' + (opts.backHref || "today.html") + '">' + (opts.backLabel || "Back to the plan") + "</a></div></div>";
      var ag = el.querySelector("[data-again]"); if (ag) ag.onclick = opts.again;
    }
    function render() {
      if (idx >= items.length) return finish();
      var item = items[idx];
      var tags = '<span class="badge ' + (SKILL_CLS[item.skill] || "") + '">' + (SKILL[item.skill] || "Exercise") + "</span>" +
        (item.mode && MODE[item.mode] ? '<span class="badge outline">' + MODE[item.mode] + "</span>" : "") +
        (item.level ? '<span class="badge outline">' + item.level + "</span>" : "") +
        (item.old ? '<span class="badge ochre">review</span>' : "") +
        (item.fromMistake ? '<span class="badge red">a mistake you made: second chance</span>' : "");
      el.innerHTML = '<div class="player"><div class="player-top"><span class="count">' + (idx + 1) + " / " + items.length + "</span>" + PDI.bar(100 * idx / items.length, "red") +
        '<button type="button" class="btn small ghost" data-quit aria-label="End the set">End</button></div>' +
        '<article class="ex" aria-live="polite"><div class="tags">' + tags + "</div>" +
        (item.sub ? '<div class="sub">' + item.sub + "</div>" : "") +
        '<div class="prompt">' + (item.type === "listen-type" || item.type === "listen-mc" ? esc(item.prompt) : item.prompt) + "</div>" +
        (item.context && opts.showContext !== false ? "" : "") +
        '<div class="ex-body"></div><div class="ex-fb"></div></article></div>';
      var box = el.querySelector(".ex");
      el.querySelector("[data-quit]").onclick = function () { if (results.length) finish(); else if (opts.onQuit) opts.onQuit(); else finish(); };
      var r = RENDER[item.type];
      if (!r) { idx++; return render(); }
      r(item, box, function (res) {
        results.push({ ok: !!res.ok, q: res.quality, type: item.type });
        if (!res.skip) changes = changes.concat(E.record(item, res) || []);
        idx++; persist();
        if (res.silent) { setTimeout(render, 150); return; }
        var fb = box.querySelector(".ex-fb");
        fb.innerHTML = feedbackHtml(item, res) + '<div class="ex-actions"><button type="button" class="btn primary" data-next>Next ' + PDI.icon("arrow") + "</button></div>";
        if (!res.ok && item.skill !== "listening" && item.tts && /mc|cloze|type/.test(item.type)) { /* audio on demand only */ }
        var nb = fb.querySelector("[data-next]"); nb.focus({ preventScroll: true });
        nb.onclick = render;
        fb.scrollIntoView({ block: "nearest", behavior: "smooth" });
        PDI.updateBadges && PDI.updateBadges();
      });
    }
    el.onkeydown = null;
    document.addEventListener("keydown", function key(e) {
      if (!document.body.contains(el)) { document.removeEventListener("keydown", key); return; }
      var box = el.querySelector(".ex"); if (!box) return;
      var typing = /INPUT|TEXTAREA/.test((document.activeElement || {}).tagName || "");
      if (!typing && box._key && box._key(e)) { e.preventDefault(); return; }
      if (e.key === "Enter" && !typing) { var nb = el.querySelector("[data-next]"); if (nb) { e.preventDefault(); nb.click(); } }
    });
    persist();
    render();
    return { items: items };
  };
})();
