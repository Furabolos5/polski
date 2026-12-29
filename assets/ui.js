/* Shared dashboard widgets (home, today, progress, mistakes). Needs app.js + engine.js. */
(function () {
  "use strict";
  var PDI = window.PDI, esc = PDI.esc;
  var W = PDI.ui = {};

  W.MASTERY_INFO = {
    vocab: ["Słownictwo", "Średnie opanowanie wszystkich słów kursu: trafność, stabilność w pamięci (odstęp powtórek) i — najważniejsze — poprawne użycie w zdaniach. Słowa jeszcze nieprzećwiczone liczą się jako 0."],
    grammar: ["Gramatyka", "Średnie opanowanie wszystkich tematów gramatycznych: trafność ostatnich 20 odpowiedzi, liczba ćwiczeń i stabilność. Temat nieprzećwiczony = 0."],
    reading: ["Czytanie", "Trafność odpowiedzi na pytania do tekstów (30 dni) × poziom tekstów (A1 = 55%, B1 = 100%) × pewność (min. 40 odpowiedzi)."],
    listening: ["Słuchanie", "Trafność dyktand i zadań ze słuchu (30 dni) × poziom × pewność."],
    speaking: ["Mówienie", "Wyniki zadań mówionych (rozpoznawanie mowy lub samoocena) × poziom × pewność."],
    writing: ["Pisanie", "Wyniki tłumaczeń, zdań i tekstów pisanych × poziom × pewność."]
  };

  W.placement = function (el, onDone) {
    var E = PDI.engine, s = E.settings();
    if (s.placementDone) { el.innerHTML = ""; return; }
    var last = E.data.lessons.length ? E.data.lessons[E.data.lessons.length - 1].day : 0;
    el.innerHTML = '<section class="card section" aria-labelledby="pl-h"><div class="eyebrow">Pierwsze ustawienie</div>' +
      '<h2 id="pl-h" style="margin:8px 0 6px">Gdzie jesteś w kursie?</h2>' +
      '<p class="muted">Słowa z przerobionych lekcji wejdą do powtórek stopniowo — po kilka dziennie, najpierw techniczne i morskie — żeby nie zasypać Cię setkami kart naraz.</p>' +
      '<div class="grid g3" style="margin-top:14px"><label class="field"><span>Przerobione lekcje: do dnia</span><input class="input" type="number" min="0" max="' + last + '" value="' + last + '" id="pl-day"></label>' +
      '<label class="field"><span>Nowe słowa do powtórek dziennie</span><select class="input" id="pl-new"><option value="6">6 — spokojnie</option><option value="10" selected>10 — normalnie</option><option value="15">15 — intensywnie</option></select></label>' +
      '<label class="field"><span>Czas dziennie</span><select class="input" id="pl-min"><option value="20">20 min</option><option value="30" selected>30 min</option><option value="45">45 min</option></select></label></div>' +
      '<div class="row" style="margin-top:14px"><button class="btn primary" type="button" id="pl-save">Zapisz i zacznij</button><span class="small muted">Możesz to zmienić później w Postępach → Ustawienia.</span></div></section>';
    el.querySelector("#pl-save").onclick = function () {
      var d = Math.max(0, Math.min(last, +el.querySelector("#pl-day").value || 0));
      E.setSetting("studiedThroughDay", d);
      E.setSetting("newPerDay", +el.querySelector("#pl-new").value);
      E.setSetting("dailyMinutes", +el.querySelector("#pl-min").value);
      E.setSetting("placementDone", true);
      var L = E.col("learner"); delete L.introducedOn[E.today()]; E.save("learner");
      E.introduceBacklog(E.dailyMode().newPerDay);
      el.innerHTML = ""; PDI.toast("Zapisano. Powodzenia!");
      if (onDone) onDone();
    };
  };

  W.steps = function (plan, opts) {
    opts = opts || {};
    var nextIdx = -1;
    plan.steps.forEach(function (s, i) { if (!s.done && nextIdx < 0) nextIdx = i; });
    var names = { lesson: "Lekcja", review: "Powtórki", practice: "Praktyka", speak: "Mówienie" };
    var subs = {
      lesson: function (s) { return s.lesson ? "Nowy materiał · " + esc(s.lesson.en || "") : "Brak nowej lekcji — powrót do lekcji ze słabymi słowami"; },
      review: function (s) { return s.count ? s.count + " elementów do powtórki" : "Nic do powtórki — świetnie"; },
      practice: function () { return "Gramatyka + słownictwo w zdaniach · 70% nowe / 30% starsze"; },
      speak: function () { return "Krótka rozmowa, na głos"; }
    };
    return plan.steps.map(function (s, i) {
      var cls = s.done ? "done" : i === nextIdx ? "next" : "";
      var href = opts.href ? opts.href(s) : "today.html#" + s.id;
      return '<a class="step ' + cls + '" href="' + href + '"><span class="num" aria-hidden="true">' + (s.done ? "✓" : i + 1) + "</span>" +
        '<span><span class="t">' + names[s.id] + (s.id === "lesson" && s.lesson ? ": " + esc(s.lesson.pl) : "") + '</span><br><span class="s">' + subs[s.id](s) + "</span></span>" +
        '<span class="time">~' + s.est + " min</span>" + '<span class="sr-only">' + (s.done ? "zrobione" : "do zrobienia") + "</span></a>";
    }).join("");
  };

  W.stats = function () {
    var E = PDI.engine, vs = E.vocabStats(), G = E.grammarTopics(), st = E.streak();
    var gm = G.filter(function (t) { return t.mastery >= 80; }).length, Dd = E.col("days"), wk = 0, today = E.today();
    for (var i = 0; i < 7; i++) { var d = Dd[E.addDays(today, -i)]; if (d) wk += d.sec; }
    var acc = E.recentAccuracy(7);
    return [
      ["Słownictwo", vs.course, vs.counts.MASTERED + " opanowanych · " + vs.introduced + " w powtórkach"],
      ["Gramatyka", G.length + " tematów", gm + " opanowanych"],
      ["Seria", st.cur + (st.cur === 1 ? " dzień" : " dni"), "rekord: " + st.best],
      ["Ten tydzień", Math.round(wk / 60) + " min", acc === null ? "trafność: —" : "trafność: " + Math.round(acc * 100) + "%"]
    ].map(function (s) { return '<div class="card stat"><div class="k">' + s[0] + '</div><div class="v">' + s[1] + '</div><div class="d">' + s[2] + "</div></div>"; }).join("");
  };

  W.weakList = function (n) {
    var E = PDI.engine, list = E.weakWords(n || 5);
    if (!list.length) return '<p class="muted small">Brak słabych słów. Pojawią się tu słowa, z którymi masz kłopot — wrócą automatycznie w powtórkach.</p>';
    return '<div class="list">' + list.map(function (x) {
      var r = x.rec, nr = r.next_review, when = !nr ? "" : nr <= E.today() ? "dziś" : nr === E.addDays(E.today(), 1) ? "jutro" : PDI.fmtDate(nr);
      var err = { form: "forma gramatyczna", "wrong-word": "inne słowo", diacritics: "znaki", spelling: "pisownia", incomplete: "niepełne", dunno: "nie pamiętałeś", "word-order": "szyk" }[r.last_error_type] || r.last_error_type || "—";
      var mode = { recognize: "rozpoznanie", recall: "przypomnienie", controlled: "forma w zdaniu", sentence: "budowa zdania", conversation: "własne zdanie", gender: "rodzaj", listening: "słuchanie" }[r.last_error_mode] || "";
      return '<div class="li"><div class="main-col"><div class="t serif" style="font-size:18px">' + esc(x.word.w) + ' <span class="badge state-' + x.state + '">' + E.STATE_LABELS[x.state] + "</span></div>" +
        '<div class="s">' + esc(x.word.en || "") + " · trafność " + x.acc + "% · ostatni błąd: " + esc(err) + (mode ? " (" + mode + ")" : "") + "</div></div>" +
        '<div class="small muted nowrap">powtórka: ' + when + "</div></div>";
    }).join("") + "</div>";
  };

  W.mistakeList = function (list, opts) {
    opts = opts || {};
    var E = PDI.engine;
    if (!list.length) return PDI.emptyState(opts.emptyTitle || "Brak błędów", opts.emptyText || "Błędy z ćwiczeń zapisują się tutaj automatycznie i wracają w powtórkach, aż je poprawisz.", "check");
    return '<div class="list">' + list.map(function (m) {
      return '<div class="li" style="align-items:flex-start"><div class="main-col">' +
        '<div class="row" style="gap:6px;margin-bottom:4px"><span class="badge ' + (m.corrected ? "green" : m.minor ? "ochre" : "red") + '">' + esc(E.CATEGORY_LABELS[m.cat] || m.cat) + "</span>" +
        (m.corrected ? '<span class="badge green">poprawione</span>' : "") + (m.reps > 1 ? '<span class="badge outline">×' + m.reps + "</span>" : "") +
        '<span class="tiny muted">' + PDI.fmtDate(m.date) + "</span></div>" +
        '<div class="t">' + esc(m.prompt) + "</div>" +
        (m.answer ? '<div class="small">Twoja odpowiedź: <span class="serif" style="color:var(--red)">' + esc(m.answer) + "</span></div>" : "") +
        (m.expected ? '<div class="small">Poprawnie: <span class="serif" style="color:var(--green)">' + esc(m.expected) + "</span></div>" : "") +
        (m.explain && opts.full ? '<div class="small muted" style="margin-top:4px">' + esc(m.explain) + "</div>" : "") +
        "</div></div>";
    }).join("") + "</div>";
  };

  W.masteryMeters = function () {
    var E = PDI.engine, m = E.skillMastery(), L = E.col("learner").level;
    return Object.keys(W.MASTERY_INFO).map(function (k) {
      return '<div class="meter" title="' + esc(W.MASTERY_INFO[k][1]) + '"><span class="t">' + W.MASTERY_INFO[k][0] + ' <span class="badge outline" style="margin-left:4px">' + (L[k] || "A1") + "</span></span>" +
        PDI.bar(m[k], k === "vocab" ? "navy" : k === "grammar" ? "" : k === "speaking" ? "red" : "green") + '<span class="n">' + m[k] + "%</span></div>";
    }).join("");
  };

  W.summary = function (s) {
    var tm = s.tomorrow;
    return '<div class="card" style="text-align:center;padding:30px 24px"><div class="eyebrow" style="justify-content:center">Dzień zakończony</div>' +
      '<h2 style="margin:10px 0 4px">Dzisiaj zrobione</h2><p class="muted">' + s.minutes + " min nauki · " + s.attempts + " odpowiedzi" + (s.accuracy !== null ? " · " + s.accuracy + "% trafnych" : "") + "</p>" +
      '<div class="grid g3" style="margin:20px 0;text-align:left">' +
      '<div class="card tint stat"><div class="k">Słownictwo</div><div class="v">+' + s.masteredWords + '</div><div class="d">opanowanych dziś</div></div>' +
      '<div class="card tint stat"><div class="k">Gramatyka</div><div class="v">+' + s.masteredGrammar + '</div><div class="d">tematów opanowanych dziś</div></div>' +
      '<div class="card tint stat"><div class="k">Słabe obszary</div><div class="v" style="font-size:18px">' + (s.weakAreas.length ? s.weakAreas.map(esc).join("<br>") : "—") + "</div></div></div>" +
      '<div class="note" style="text-align:left"><b>Jutro</b><br>Powtórki: ' + tm.vocab + " słów, " + tm.grammar + " gramatyka, " + tm.mistakes + " błędów do poprawy.<br>" +
      "Następna lekcja: " + (s.next ? "Dzień " + s.next.day + " — " + esc(s.next.pl) : PDI.meta && PDI.meta.nextTopic ? "Dzień " + PDI.meta.nextDay + " — " + esc(PDI.meta.nextTopic) + " (w przygotowaniu)" : "wkrótce") + "</div></div>";
  };
})();
