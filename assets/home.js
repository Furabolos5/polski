/* Home dashboard */
(function () {
  "use strict";
  var PDI = window.PDI, $ = PDI.$, esc = PDI.esc;
  function render() {
    var E = PDI.engine, plan = E.planToday();
    $("#today-date").textContent = PDI.fmtDate(E.today());
    PDI.ui.placement($("#placement"), render);
    $("#hero-steps").innerHTML = PDI.ui.steps(plan);
    var doneMin = plan.steps.filter(function (s) { return s.done; }).reduce(function (a, s) { return a + s.est; }, 0);
    $("#hero-meta").textContent = plan.total + " min · " + plan.doneCount + "/" + plan.steps.length;
    $("#hero-bar").innerHTML = PDI.bar(plan.total ? 100 * doneMin / plan.total : 0);
    var start = $("#hero-start");
    if (plan.complete) { start.textContent = "Zobacz podsumowanie dnia →"; start.href = "today.html#done"; }
    else if (plan.doneCount) start.textContent = "Kontynuuj →";
    var modeTxt = { struggling: "Tryb wzmocnienia: mniej nowych słów, więcej powtórek i przykładów.", strong: "Świetna trafność — dziś więcej produkcji i trudniejsze zdania.", normal: "" }[plan.mode.mode];
    $("#hero-mode").textContent = modeTxt;

    // resume an unfinished lesson
    var R = E.col("resume");
    if (R.lesson && R.lesson.pct < 1 && E.data.lByDay[R.lesson.day]) {
      var L = E.data.lByDay[R.lesson.day];
      $("#resume").innerHTML = '<a class="card li" style="display:flex;gap:16px;align-items:center;text-decoration:none;color:inherit" href="lesson.html?d=' + L.day + '&resume=1">' +
        PDI.ring(Math.round(100 * (R.lesson.pct || 0)), 58) + '<div class="main-col"><div class="label">Kontynuuj lekcję</div><div class="t serif" style="font-size:20px">Dzień ' + L.day + " — " + esc(L.pl) + '</div><div class="s">Postęp: ' + Math.round(100 * (R.lesson.pct || 0)) + "%</div></div>" + PDI.icon("arrow") + "</a>";
    }
    $("#stats").innerHTML = PDI.ui.stats();
    $("#weak").innerHTML = PDI.ui.weakList(5);
    $("#mist").innerHTML = PDI.ui.mistakeList(E.mistakes(function (m) { return !m.corrected; }).slice(0, 4), { emptyText: "Błędy z ćwiczeń zapisują się tutaj i wracają, aż je poprawisz." });
    $("#mastery").innerHTML = PDI.ui.masteryMeters();
    var more = [
      ["speaking.html", "Mówienie", "Rozmowy z rozgałęzieniami i mówienie na głos", "speaking"],
      ["listening.html", "Słuchanie", "Od wolnej, wyraźnej mowy do naturalnego tempa", "listening"],
      ["technical.html", "Polski techniczny", "Kadłub, napęd, instalacje, dokumentacja", "technical"],
      ["history.html", "Historia", "Polska, Bałtyk, stocznie — czytanie i mówienie", "history"],
      ["scenarios.html", "Polska na co dzień", "Sklep, urząd, praca, spotkania", "scenarios"],
      ["writing.html", "Pisanie", "Wiadomości, maile, raporty techniczne", "writing"]
    ];
    $("#more").innerHTML = more.map(function (m) {
      return '<a class="card li" style="display:flex;gap:14px;align-items:center;text-decoration:none;color:inherit;padding:16px 18px" href="' + m[0] + '"><span style="color:var(--red)">' + PDI.icon(m[3]) +
        '</span><span class="main-col"><span class="t" style="display:block">' + m[1] + '</span><span class="s">' + m[2] + "</span></span></a>";
    }).join("");
  }
  document.addEventListener("DOMContentLoaded", function () {
    PDI.boot(["light"]).then(render).catch(function (e) { $("#hero-steps").innerHTML = PDI.errorState(e.message); });
  });
})();
