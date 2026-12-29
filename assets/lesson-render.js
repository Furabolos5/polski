/* =====================================================================================
   Lesson renderer — shows an archived lesson (lessons/day-NNN.html) directly inside the app.
   The lesson file stays the untouched source; this script parses it, keeps its content,
   restyles it with the app design, adds navigation, resume, read-aloud buttons, the
   70/30 practice block and lesson completion.
   Over http(s) the HTML is fetched; when opened from disk (file://), where browsers block
   reading files, it loads the same lesson from data/lesson/day-NNN.js (built by build_rounds.py).
   Every lesson opens as its short version (five words, a tip, four lines: content/short.txt); one button shows the full lesson.
   ===================================================================================== */
(function () {
  "use strict";
  var PDI = window.PDI, $ = PDI.$, $$ = PDI.$$, esc = PDI.esc, E;
  var params = PDI.params(), day = parseInt(params.get("d"), 10) || 1, from = params.get("from");

  /* the archived lessons call these from inline onclick attributes */
  window.tog = function (el, cls) { el.classList.toggle(cls || "open"); };
  window.toggleAll = function (sel, cls) {
    var n = $$("#lesson " + sel), any = n.some(function (x) { return !x.classList.contains(cls); });
    n.forEach(function (x) { x.classList.toggle(cls, any); });
  };

  function fromScript() {
    return new Promise(function (res, rej) {
      var el = document.createElement("script");
      el.src = "data/lesson/day-" + ("00" + day).slice(-3) + ".js";
      el.onload = function () { PDI.lessonHtml && PDI.lessonHtml[day] ? res(PDI.lessonHtml[day]) : rej(new Error("empty")); };
      el.onerror = function () { rej(new Error("file")); };
      document.head.appendChild(el);
    });
  }
  function getHtml(file) {
    if (!/^https?:$/.test(location.protocol)) return fromScript();
    return fetch(file, { cache: "no-cache" }).then(function (r) { if (!r.ok) throw new Error("HTTP " + r.status); return r.text(); });
  }

  /* short version: the words and the reading text; full = everything */
  var MODE_KEY = "pdi:v2:lessonview";
  function isFull() { if (params.get("full")) return true; try { return localStorage.getItem(MODE_KEY) === "full"; } catch (e) { return false; } }
  function setView(full) {
    document.body.classList.toggle("brief", !full);
    $("#short").setAttribute("aria-pressed", !full); $("#full").setAttribute("aria-pressed", !!full);
  }
  function choose(full) { try { localStorage.setItem(MODE_KEY, full ? "full" : "short"); } catch (e) {} setView(full); window.scrollTo(0, 0); }

  function render(L, html) {
    var doc = new DOMParser().parseFromString(html, "text/html");
    var wrap = doc.querySelector(".wrap") || doc.body;
    $$("script, style", wrap).forEach(function (s) { s.remove(); });
    var head = wrap.querySelector("header.top");
    var metaTxt = head && head.querySelector(".meta") ? head.querySelector(".meta").textContent : "";
    var sections = $$("section", wrap);
    var out = '<header class="lesson-head"><h1 style="margin:4px 0 6px">' + esc(L.pl) + '</h1><p class="lead" style="margin:0">' + esc(L.en) + "</p>" +
      '<div class="row" style="margin-top:18px"><a class="btn red big" href="index.html#practice-' + L.day + '">Practise it →</a>' +
      '<div class="viewsw" role="group" aria-label="Lesson length"><button type="button" id="short">Short version</button><button type="button" id="full">Full lesson</button></div></div>' +
      (metaTxt ? '<div class="meta">' + esc(metaTxt) + "</div>" : "") + "</header>";
    var U = ((PDI.data.rounds || {}).lessons || []).filter(function (u) { return u.day === L.day; })[0];
    if (U) {
      var say = function (t) { return '<button type="button" class="iconbtn" data-say="' + esc(t) + '" aria-label="Listen: ' + esc(t) + '">' + PDI.icon("play") + "</button>"; };
      out += '<div id="mini"><h2>Five words</h2><div class="list">' + U.items.slice(0, U.short).map(function (x) { return '<div class="li"><div class="main-col"><b class="serif" lang="pl" style="font-size:19px">' + esc(x[0]) + '</b> <span class="muted">' + esc(x[1]) + "</span></div>" + say(x[0]) + "</div>"; }).join("") + "</div>" +
        (U.tip ? '<h2>Remember this</h2><p class="lead">' + esc(U.tip).replace(/\*([^*]+)\*/g, '<b lang="pl">$1</b>') + "</p>" : "") +
        '<h2>Conversation</h2><div class="list">' + U.lines.slice(0, 4).map(function (x) { return '<div class="li"><div class="main-col"><div class="serif" lang="pl" style="font-size:19px">' + esc(x[1]) + '</div><div class="s">' + esc(x[2]) + "</div></div>" + say(x[1]) + "</div>"; }).join("") + "</div></div>";
    }
    var toc = [];
    sections.forEach(function (s, i) {
      var h2 = s.querySelector("h2");
      var num = h2 && h2.querySelector(".num") ? h2.querySelector(".num").textContent.trim() : String(i);
      s.id = "s-" + num;
      toc.push([s.id, h2 ? h2.textContent.replace(/^\s*\d+\s*/, "").trim() : "Section " + (i + 1)]);
      out += s.outerHTML;
    });
    var root = $("#lesson");
    root.innerHTML = out;
    $("#toc").innerHTML = '<div class="label" style="margin:0 0 8px 10px">In this lesson</div>' + toc.map(function (t) { return '<a href="#' + t[0] + '">' + esc(t[1]) + "</a>"; }).join("") +
      '<a href="#practice-sec">Exercises</a>';
    enhance(root, L);
    $("#short").onclick = function () { choose(false); };
    $("#full").onclick = function () { choose(true); };
    setView(isFull() || /^#s-[^24]/.test(location.hash));
    return toc;
  }

  function enhance(root, L) {
    // keyboard access for the clickable rows of the archived markup
    $$(".vhead, .sent, .q", root).forEach(function (el) {
      el.setAttribute("tabindex", "0"); el.setAttribute("role", "button");
      if (el.classList.contains("vhead")) el.setAttribute("aria-expanded", "false");
      el.addEventListener("keydown", function (e) { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); el.click(); } });
      el.addEventListener("click", function () { if (el.classList.contains("vhead")) el.setAttribute("aria-expanded", el.parentNode.classList.contains("open")); });
    });
    // read-aloud buttons on vocabulary and reading sentences
    if (PDI.speech.canSpeak()) {
      $$(".vhead .w", root).forEach(function (w) {
        var b = document.createElement("button");
        b.type = "button"; b.className = "iconbtn"; b.style.width = b.style.height = "30px"; b.setAttribute("aria-label", "Listen: " + w.textContent);
        b.innerHTML = PDI.icon("play");
        b.onclick = function (e) { e.stopPropagation(); PDI.speech.speak(w.textContent.split(/[·/]/)[0]); };
        w.appendChild(b);
      });
      $$(".sent .p", root).forEach(function (p) {
        var b = document.createElement("button");
        b.type = "button"; b.className = "iconbtn"; b.style.width = b.style.height = "30px"; b.style.verticalAlign = "middle"; b.setAttribute("aria-label", "Listen to the sentence");
        b.innerHTML = PDI.icon("play");
        b.onclick = function (e) { e.stopPropagation(); PDI.speech.speak(p.textContent.replace(/^\s*\d+\.\s*/, "").replace(/^[—–]\s*/, "")); };
        p.appendChild(b);
      });
    }
  }

  function track(toc) {
    var ids = toc.map(function (t) { return t[0]; }), seen = -1, last = 0;
    var links = $$("#toc a");
    function save(i) {
      var pct = Math.min(0.95, (i + 1) / (ids.length + 1));
      if (Date.now() - last < 1500 && i <= seen) return;
      last = Date.now();
      E.lessonProgress(day, { pct: pct, section: ids[i], scroll: Math.round(window.scrollY) });
    }
    if ("IntersectionObserver" in window) {
      var io = new IntersectionObserver(function (ents) {
        ents.forEach(function (en) {
          if (!en.isIntersecting) return;
          var i = ids.indexOf(en.target.id);
          links.forEach(function (a) { a.classList.toggle("on", a.getAttribute("href") === "#" + en.target.id); });
          if (i > seen) { seen = i; save(i); }
        });
      }, { rootMargin: "-30% 0px -60% 0px" });
      ids.forEach(function (id) { var el = document.getElementById(id); if (el) io.observe(el); });
    }
    window.addEventListener("scroll", function () {
      var h = document.documentElement, p = h.scrollTop / Math.max(1, h.scrollHeight - h.clientHeight);
      $("#readbar").style.width = Math.round(100 * p) + "%";
    }, { passive: true });
  }

  function practiceBlock(L) {
    var sec = $("#practice-sec");
    var nOld = Math.max(1, Math.round(E.estimateMinutes ? 3 : 3));
    sec.innerHTML = '<div class="card"><div class="eyebrow">Exercises for this lesson</div><h2 id="pr-h" style="margin:8px 0 6px">Use what you learned</h2>' +
      '<p class="muted">A longer set, about 8 minutes, with typing and dictation: mostly this lesson, plus some older words.</p>' +
      '<button class="btn primary" type="button" id="pr-go">Start →</button></div><div id="pr-play"></div>';
    $("#pr-go").onclick = function () {
      var items = E.buildPractice({ day: L.day });
      if (!items.length) { PDI.toast("No exercises for this lesson."); return; }
      sec.querySelector(".card").classList.add("hidden");
      PDI.player($("#pr-play"), items, { backHref: "lesson.html?d=" + L.day, backLabel: "Back to the lesson",
        onDone: function (s, el) {
          el.innerHTML = '<div class="ex ex-done"><div class="label">Exercises for this lesson</div><div class="big">' + s.ok + " / " + s.n + '</div><p class="muted">These words are now in your reviews.</p></div>';
        } });
      $("#pr-play").scrollIntoView({ behavior: "smooth" });
    };
  }

  function foot(L) {
    var idx = E.data.lessons.indexOf(L), prev = E.data.lessons[idx - 1], next = E.data.lessons[idx + 1];
    var done = E.lessonDone(L.day) && (E.col("lessons")[L.day] || {}).status === "done";
    $("#foot").innerHTML = '<div class="row between">' +
      '<div class="row">' + (prev ? '<a class="btn small" href="lesson.html?d=' + prev.day + '" aria-label="Previous lesson">← ' + prev.day + "</a>" : "") +
      '<select class="input" id="jump" aria-label="Go to lesson" style="width:auto;min-height:34px;font-size:13.5px;padding:4px 30px 4px 10px">' +
      E.data.lessons.map(function (l) { return '<option value="' + l.day + '"' + (l.day === L.day ? " selected" : "") + ">D" + l.day + " · " + esc(l.pl.slice(0, 40)) + "</option>"; }).join("") + "</select>" +
      (next ? '<a class="btn small" href="lesson.html?d=' + next.day + '" aria-label="Next lesson">' + next.day + " →</a>" : "") + "</div>" +
      '<button class="btn ' + (done ? "" : "red") + '" type="button" id="complete">' + (done ? "✓ Finished" : "Mark as finished") + "</button></div>";
    $("#jump").onchange = function () { location.href = "lesson.html?d=" + this.value; };
    $("#complete").onclick = function () {
      var n = E.completeLesson(L.day);
      PDI.toast("Finished. " + n + " words added to your reviews.");
      if (from === "today") setTimeout(function () { location.href = "today.html#review"; }, 700);
      else foot(L);
    };
    document.addEventListener("keydown", function (e) {
      if (/INPUT|TEXTAREA|SELECT/.test((document.activeElement || {}).tagName || "")) return;
      if (e.altKey && e.key === "ArrowLeft" && prev) location.href = "lesson.html?d=" + prev.day;
      if (e.altKey && e.key === "ArrowRight" && next) location.href = "lesson.html?d=" + next.day;
    });
  }

  function resume(toc) {
    var r = E.col("lessons")[day];
    if (!r || !r.section || r.pct >= 1) return;
    var target = document.getElementById(r.section);
    if (!target) return;
    if (params.get("resume")) { setTimeout(function () { target.scrollIntoView(); }, 60); return; }
    var name = (toc.filter(function (t) { return t[0] === r.section; })[0] || [])[1] || "";
    $("#resume-note").innerHTML = '<div class="note" style="margin-bottom:16px">Last time you stopped at <b>' + esc(name) + '</b> (' + Math.round(100 * r.pct) + '%). <a href="#' + r.section + '">Go there →</a></div>';
  }

  function fallbackFrame(L) {
    $("#lesson").innerHTML = '<iframe src="' + L.file + '" title="Lesson ' + L.day + '" style="width:100%;height:80vh;border:1px solid var(--line);border-radius:14px;background:#fff"></iframe>';
    $("#toc").innerHTML = "";
  }

  document.addEventListener("DOMContentLoaded", function () {
    Promise.all([PDI.boot(), PDI.loadOptional(["rounds"])]).then(function (r) {
      E = r[0];
      var L = E.data.lByDay[day];
      if (!L) { $("#lesson").innerHTML = PDI.emptyState("No such lesson", "Lesson " + day + " does not exist yet. <a href='lessons.html'>All lessons →</a>", "lessons"); return; }
      document.title = "Day " + L.day + " — " + L.pl;
      $("#crumb").textContent = "Day " + L.day;
      E.lessonProgress(day, { pct: 0.02 });
      foot(L);
      practiceBlock(L);
      getHtml(L.file).then(function (html) {
        var toc = render(L, html);
        track(toc); resume(toc);
        if (location.hash) { var t = document.querySelector(location.hash); if (t) t.scrollIntoView(); }
      }).catch(function () { fallbackFrame(L); });
    }).catch(function (e) { $("#lesson").innerHTML = PDI.errorState(e.message); });
  });
})();
