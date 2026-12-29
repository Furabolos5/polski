/* =====================================================================================
   App shell: navigation (sidebar / mobile tab bar + sheets), theme, global search,
   data loading (works over http and file://), speech helpers, activity timer, PWA.
   Loaded in <head>; builds the shell on DOMContentLoaded around <main id="main">.
   ===================================================================================== */
(function () {
  "use strict";
  var PDI = window.PDI = window.PDI || {};
  PDI.data = PDI.data || {};

  /* ---------- theme (applied before first paint) */
  var THEME_KEY = "pdi:v2:theme";
  function applyTheme(t) {
    var root = document.documentElement;
    if (t === "light" || t === "dark") root.setAttribute("data-theme", t); else root.removeAttribute("data-theme");
  }
  try { applyTheme(localStorage.getItem(THEME_KEY) || "auto"); } catch (e) {}
  PDI.setTheme = function (t) { try { localStorage.setItem(THEME_KEY, t); } catch (e) {} applyTheme(t); };
  PDI.getTheme = function () { try { return localStorage.getItem(THEME_KEY) || "auto"; } catch (e) { return "auto"; } };

  /* ---------- icons */
  var I = {
    home: '<path d="M3 11l9-7 9 7"/><path d="M5 10v10h14V10"/>',
    today: '<circle cx="12" cy="12" r="9"/><circle cx="12" cy="12" r="4"/><path d="M12 3v2M12 19v2M3 12h2M19 12h2"/>',
    lessons: '<path d="M4 5a2 2 0 012-2h13v16H6a2 2 0 00-2 2z"/><path d="M4 21V5"/><path d="M8 7h7"/>',
    vocab: '<path d="M4 6h16M4 12h10M4 18h7"/><circle cx="18" cy="16" r="3"/>',
    grammar: '<path d="M12 3l9 5-9 5-9-5 9-5z"/><path d="M3 13l9 5 9-5"/>',
    backlog: '<rect x="3" y="4" width="18" height="5" rx="1"/><path d="M5 9v10h14V9M10 13h4"/>',
    review: '<path d="M20 11a8 8 0 10-2.3 5.7"/><path d="M20 5v6h-6"/>',
    exercises: '<path d="M4 20l4-1 11-11-3-3L5 16z"/><path d="M14 6l3 3"/>',
    speaking: '<rect x="9" y="3" width="6" height="11" rx="3"/><path d="M5 11a7 7 0 0014 0M12 18v3"/>',
    listening: '<path d="M4 15v-3a8 8 0 0116 0v3"/><rect x="3" y="14" width="4" height="6" rx="1.5"/><rect x="17" y="14" width="4" height="6" rx="1.5"/>',
    writing: '<path d="M4 20h16"/><path d="M6 16l10-10 3 3-10 10H6z"/>',
    reading: '<path d="M3 5h7a3 3 0 013 3v12a2 2 0 00-2-2H3zM21 5h-7a3 3 0 00-3 3v12a2 2 0 012-2h8z"/>',
    scenarios: '<path d="M4 5h16v10H9l-5 4z"/><path d="M8 9h8M8 12h5"/>',
    progress: '<path d="M4 20V10M10 20V4M16 20v-7M22 20H2"/>',
    mistakes: '<path d="M12 3l10 18H2z"/><path d="M12 10v5M12 18v.5"/>',
    stats: '<circle cx="12" cy="12" r="9"/><path d="M12 3v9l6 5"/>',
    cases: '<rect x="3" y="3" width="18" height="18" rx="2"/><path d="M3 9h18M9 9v12"/>',
    verbs: '<path d="M13 2L4 14h7l-1 8 9-12h-7z"/>',
    pron: '<path d="M4 9v6h4l5 4V5L8 9z"/><path d="M17 8a5 5 0 010 8"/>',
    phrases: '<path d="M7 7h4v4H7zM13 7h4v4h-4z"/><path d="M7 11c0 3-1 5-3 6M13 11c0 3-1 5-3 6"/>',
    technical: '<circle cx="12" cy="12" r="3"/><path d="M12 2v3M12 19v3M4.2 4.2l2.1 2.1M17.7 17.7l2.1 2.1M2 12h3M19 12h3M4.2 19.8l2.1-2.1M17.7 6.3l2.1-2.1"/>',
    history: '<path d="M3 21h18M5 21V10M19 21V10M9 21V10M15 21V10M2 10l10-6 10 6z"/>',
    resources: '<path d="M10 14a5 5 0 007 0l3-3a5 5 0 00-7-7l-1 1"/><path d="M14 10a5 5 0 00-7 0l-3 3a5 5 0 007 7l1-1"/>',
    start: '<circle cx="12" cy="12" r="9"/><path d="M12 8v.5M12 11v5"/>',
    background: '<circle cx="12" cy="12" r="9"/><path d="M3 12h18M12 3c3 3 3 15 0 18M12 3c-3 3-3 15 0 18"/>',
    essentials: '<path d="M5 4h14v16H5z"/><path d="M9 8h6M9 12h6M9 16h4"/>',
    search: '<circle cx="11" cy="11" r="7"/><path d="M20 20l-4-4"/>',
    moon: '<path d="M20 15A8 8 0 019 4a8 8 0 1011 11z"/>',
    sun: '<circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4"/>',
    more: '<circle cx="5" cy="12" r="1.5"/><circle cx="12" cy="12" r="1.5"/><circle cx="19" cy="12" r="1.5"/>',
    play: '<path d="M7 4l13 8-13 8z"/>',
    mic: '<rect x="9" y="3" width="6" height="11" rx="3"/><path d="M5 11a7 7 0 0014 0M12 18v3"/>',
    check: '<path d="M4 12l5 5L20 6"/>',
    x: '<path d="M6 6l12 12M18 6L6 18"/>',
    arrow: '<path d="M5 12h14M13 6l6 6-6 6"/>',
    slow: '<path d="M3 17h18M6 17c0-6 3-9 7-9s6 3 6 9"/><circle cx="9" cy="12" r="1"/>'
  };
  PDI.icon = function (name, cls) {
    return '<svg class="' + (cls || "") + '" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' + (I[name] || "") + "</svg>";
  };

  /* ---------- navigation model */
  /* first group = the menu; second group sits folded under "More practice" */
  var NAV = [
    { group: null, items: [["index.html", "Home", "home"], ["lessons.html", "Lessons", "lessons"], ["vocabulary.html", "Words", "vocab"],
      ["scenarios.html", "Dialogues", "scenarios"], ["grammar.html", "Grammar", "grammar"]] },
    { group: "More practice", items: [["today.html", "Long session (30 min)", "today"], ["review.html", "Review", "review"], ["exercises.html", "Exercises", "exercises"],
      ["speaking.html", "Speaking", "speaking"], ["listening.html", "Listening", "listening"], ["writing.html", "Writing", "writing"], ["reading.html", "Reading", "reading"],
      ["mistakes.html", "My mistakes", "mistakes"], ["progress.html", "Progress and settings", "progress"], ["technical.html", "Technical Polish", "technical"], ["history.html", "History", "history"],
      ["cases.html", "Cases", "cases"], ["verbs.html", "Verbs", "verbs"], ["essentials.html", "Grammar basics", "essentials"], ["pronunciation.html", "Pronunciation", "pron"],
      ["phrases.html", "Phrases", "phrases"], ["background.html", "About Polish", "background"], ["backlog.html", "Lesson log", "backlog"], ["resources.html", "Resources", "resources"], ["start.html", "How it works", "start"]] }
  ];
  var TABS = [["index.html", "Home", "home"], ["lessons.html", "Lessons", "lessons"], ["vocabulary.html", "Words", "vocab"], ["scenarios.html", "Dialogues", "scenarios"], ["#more", "More", "more", 1]];
  var here = (location.pathname.split("/").pop() || "index.html");
  PDI.page = here;

  function navLink(it) {
    var cur = it[0] === here || (here === "lesson.html" && it[0] === "lessons.html");
    return '<a class="navlink" href="' + it[0] + '"' + (cur ? ' aria-current="page"' : "") + ">" + PDI.icon(it[2]) +
      "<span>" + it[1] + "</span>" + (it[3] ? '<span class="count hidden" data-count="' + it[3] + '"></span>' : "") + "</a>";
  }
  var MARK = '<svg class="mark" viewBox="0 0 32 32" aria-hidden="true"><rect x="1" y="1" width="30" height="30" rx="8" fill="var(--ink)"/>' +
    '<path d="M6 19h20l-3 5H9z" fill="var(--red)"/><path d="M16 6v12M16 7l7 10h-7" fill="none" stroke="var(--paper)" stroke-width="2" stroke-linejoin="round"/></svg>';

  function buildShell() {
    var main = document.getElementById("main");
    if (!main || document.querySelector(".topbar")) return;
    document.body.classList.add("with-side");
    var skip = '<a class="skip" href="#main">Skip to content</a>';
    var top = '<header class="topbar" role="banner"><a class="brand" href="index.html" aria-label="Home">' + MARK +
      '<span>Five-minute Polish</span></a><div class="spacer"></div>' +
      '<button class="searchbtn" type="button" data-search-open aria-label="Search (Ctrl+K)">' + PDI.icon("search") + "<span>Search…</span><kbd>Ctrl K</kbd></button>" +
      '<button class="iconbtn" type="button" data-theme-toggle aria-label="Switch light or dark">' + PDI.icon("moon") + "</button></header>";
    var side = '<nav class="sidebar" aria-label="Main menu">' + NAV.map(function (g) {
      var links = g.items.map(navLink).join("");
      if (!g.group) return '<div class="nav-group">' + links + "</div>";
      var open = g.items.some(function (it) { return it[0] === here; });
      return '<details class="nav-group"' + (open ? " open" : "") + '><summary class="navlink">' + PDI.icon("more") + "<span>" + g.group + "</span></summary>" + links + "</details>";
    }).join("") + "</nav>";
    var activeTab = 4;
    TABS.forEach(function (t, i) { if (t[0] === here || (here === "lesson.html" && t[0] === "lessons.html")) activeTab = i; });
    var tabs = '<nav class="tabbar" aria-label="Bottom menu">' + TABS.map(function (t, i) {
      var on = activeTab === i;
      if (t[0].charAt(0) === "#") return '<button type="button" data-sheet="' + t[3] + '" class="' + (on ? "on" : "") + '" aria-haspopup="dialog">' + PDI.icon(t[2]) + "<span>" + t[1] + "</span></button>";
      return '<a href="' + t[0] + '"' + (on ? ' aria-current="page"' : "") + ">" + PDI.icon(t[2]) + "<span>" + t[1] + '</span></a>';
    }).join("") + "</nav>";
    var sheets = '<div class="sheet-backdrop" data-sheet-close></div><div class="sheet" role="dialog" aria-modal="true" aria-label="Menu" id="sheet"></div>';
    var search = '<div class="search-ov" id="search-ov" role="dialog" aria-modal="true" aria-label="Search"><div class="search-box">' +
      '<div class="q">' + PDI.icon("search") + '<input id="search-q" type="search" placeholder="Search words, lessons, grammar…" autocomplete="off" aria-label="Search">' +
      '<button class="btn small ghost" type="button" data-search-close>Esc</button></div><div class="search-res" id="search-res" role="listbox"></div></div></div>';
    var toast = '<div class="toast" id="toast" role="status" aria-live="polite"></div>';
    document.body.insertAdjacentHTML("afterbegin", skip + top + side);
    document.body.insertAdjacentHTML("beforeend", tabs + sheets + search + toast);
    main.setAttribute("tabindex", "-1");

    document.querySelector("[data-theme-toggle]").onclick = function () {
      var cur = PDI.getTheme(), dark = cur === "dark" || (cur === "auto" && window.matchMedia("(prefers-color-scheme: dark)").matches);
      PDI.setTheme(dark ? "light" : "dark"); PDI.toast(dark ? "Light" : "Dark");
    };
    var sheet = document.getElementById("sheet"), back = document.querySelector(".sheet-backdrop");
    document.querySelectorAll("[data-sheet]").forEach(function (b) {
      b.onclick = function () {
        var g = NAV[+b.getAttribute("data-sheet")];
        var items = g.items;
        items = [["grammar.html", "Grammar", "grammar"]].concat(items);
        sheet.innerHTML = '<div class="label" style="padding:0 10px 8px">' + g.group + "</div>" + items.map(navLink).join("");
        sheet.classList.add("open"); back.classList.add("open");
        var f = sheet.querySelector("a"); if (f) f.focus();
      };
    });
    function closeSheet() { sheet.classList.remove("open"); back.classList.remove("open"); }
    back.onclick = closeSheet;
    document.addEventListener("keydown", function (e) { if (e.key === "Escape") { closeSheet(); closeSearch(); } });
    var foot = document.createElement("footer");
    foot.className = "footer";
    foot.innerHTML = '<span>Five-minute Polish</span><a href="progress.html#data">Back up my progress</a><a href="start.html">How it works</a><a href="resources.html">Resources</a>';
    main.appendChild(foot);
    initSearch();
  }

  /* ---------- toast */
  var toastT;
  PDI.toast = function (msg) {
    var t = document.getElementById("toast"); if (!t) return;
    t.textContent = msg; t.classList.add("show");
    clearTimeout(toastT); toastT = setTimeout(function () { t.classList.remove("show"); }, 2600);
  };

  /* ---------- helpers */
  PDI.esc = function (s) { return String(s === undefined || s === null ? "" : s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;"); };
  PDI.$ = function (s, r) { return (r || document).querySelector(s); };
  PDI.$$ = function (s, r) { return Array.prototype.slice.call((r || document).querySelectorAll(s)); };
  PDI.params = function () { return new URLSearchParams(location.search); };
  PDI.plain = function (s) {
    return String(s || "").toLowerCase().replace(/[ąćęłńóśźż]/g, function (c) { return { "ą": "a", "ć": "c", "ę": "e", "ł": "l", "ń": "n", "ó": "o", "ś": "s", "ź": "z", "ż": "z" }[c]; });
  };
  PDI.ring = function (pct, size, color) {
    size = size || 64; var r = size / 2 - 5, c = 2 * Math.PI * r, v = Math.max(0, Math.min(100, pct || 0));
    return '<span class="ring" style="width:' + size + "px;height:" + size + 'px" role="img" aria-label="' + v + ' procent"><svg width="' + size + '" height="' + size + '">' +
      '<circle cx="' + size / 2 + '" cy="' + size / 2 + '" r="' + r + '" fill="none" stroke="var(--surface-2)" stroke-width="6"/>' +
      '<circle cx="' + size / 2 + '" cy="' + size / 2 + '" r="' + r + '" fill="none" stroke="' + (color || "var(--red)") + '" stroke-width="6" stroke-linecap="round" stroke-dasharray="' +
      (c * v / 100) + " " + c + '"/></svg><span class="v">' + v + "</span></span>";
  };
  PDI.bar = function (pct, cls) { return '<div class="bar ' + (cls || "") + '" role="progressbar" aria-valuemin="0" aria-valuemax="100" aria-valuenow="' + Math.round(pct) + '"><i style="width:' + Math.max(0, Math.min(100, pct)) + '%"></i></div>'; };
  PDI.emptyState = function (title, text, icon) {
    return '<div class="empty">' + PDI.icon(icon || "today", "ic") + "<h3>" + PDI.esc(title) + "</h3><p>" + (text || "") + "</p></div>";
  };
  PDI.errorState = function (text) { return '<div class="error-state" role="alert"><b>Something went wrong.</b> ' + PDI.esc(text) + "</div>"; };
  PDI.fmtDate = function (s) {
    if (!s) return "";
    var p = s.split("-"), m = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
    return +p[2] + " " + m[+p[1] - 1] + " " + p[0];
  };

  /* ---------- data loading: data/<name>.js sets PDI.data[name]; works over http and file:// */
  var loading = {};
  PDI.load = function (names) {
    names = Array.isArray(names) ? names : [names];
    return Promise.all(names.map(function (n) {
      if (PDI.data[n] !== undefined) return Promise.resolve(PDI.data[n]);
      if (!loading[n]) loading[n] = new Promise(function (res, rej) {
        var s = document.createElement("script");
        s.src = "data/" + n + ".js";
        s.async = true;
        s.onload = function () { PDI.data[n] !== undefined ? res(PDI.data[n]) : rej(new Error("Missing data: " + n)); };
        s.onerror = function () { delete loading[n]; rej(new Error("Could not load data/" + n + ".js. Run tools/build_site_data.py")); };
        document.head.appendChild(s);
      });
      return loading[n];
    })).then(function (arr) { var o = {}; names.forEach(function (n, i) { o[n] = arr[i]; }); return o; });
  };
  PDI.loadOptional = function (names) {
    return Promise.all(names.map(function (n) { return PDI.load(n).catch(function () { return null; }); }))
      .then(function (arr) { var o = {}; names.forEach(function (n, i) { o[n] = arr[i] && arr[i][n]; }); return o; });
  };
  /* boot the learning engine with the standard datasets */
  /* boot the engine. extra: additional datasets; pass "light" for pages that only show state (smaller download) */
  PDI.boot = function (extra) {
    extra = extra || [];
    var light = extra.indexOf("light") >= 0;
    extra = extra.filter(function (x) { return x !== "light"; });
    var core = (light ? ["vocab", "lessons", "grammar", "meta"] : ["vocab", "sentences", "lessons", "grammar", "drills", "production", "grammar-log", "meta"]).concat(extra);
    return PDI.loadOptional(core).then(function (d) {
      var E = PDI.engine;
      E.setData({ vocab: d.vocab || [], sentences: d.sentences || [], lessons: d.lessons || [], grammar: d.grammar || { topics: [] },
        drills: d.drills || { items: [] }, production: d.production || { items: [] }, questions: d.questions || [], grammarLog: d["grammar-log"] || [] });
      E.migrate();
      if (!d.vocab) throw new Error("Course data is missing (data/vocab.js). Run: python tools/build_site_data.py");
      E.introduceBacklog(E.dailyMode().newPerDay);
      PDI.meta = d.meta || {};
      updateBadges();
      return E;
    });
  };
  function updateBadges() {
    var E = PDI.engine; if (!E || !E.data.vocab.length) return;
    try {
      var rc = E.reviewCounts(), plan = E.planToday(), mist = E.openMistakes().length;
      setCount("review", rc.total); setCount("mistakes", mist, true);
      setCount("today", plan.steps.length - plan.doneCount);
      PDI.$$('[data-dot="today"]').forEach(function (d) { d.classList.toggle("hidden", plan.complete); });
    } catch (e) {}
  }
  PDI.updateBadges = updateBadges;
  function setCount(k, n, quiet) {   // used only where a page asks for a counter; the menu has none
    PDI.$$('[data-count="' + k + '"]').forEach(function (el) { el.textContent = n; el.classList.toggle("hidden", !n); el.classList.toggle("quiet", !!quiet); });
  }

  /* ---------- speech: synthesis (TTS) and recognition (STT), both optional */
  var voices = [];
  function loadVoices() { try { voices = window.speechSynthesis ? speechSynthesis.getVoices() : []; } catch (e) { voices = []; } }
  if (window.speechSynthesis) { loadVoices(); speechSynthesis.onvoiceschanged = loadVoices; }
  // Browsers fire `end` for an utterance that was cancelled, drop an utterance spoken right after
  // cancel(), garbage-collect utterances that nobody references (no `end`, speech cut off), and stop
  // long utterances after ~15 s. So: one token per speak() call, a held reference, short chunks.
  var speakToken = 0, held = [], warnedNoVoice = false, clip = null, clipSet = null;
  function chunks(text) {
    var parts = text.replace(/\s+/g, " ").trim().match(/[^.!?…;:]+[.!?…;:]*\s*/g) || [text], out = [], cur = "";
    parts.forEach(function (p) {
      if (cur && (cur + p).length > 140) { out.push(cur.trim()); cur = ""; }
      cur += p;
    });
    if (cur.trim()) out.push(cur.trim());
    return out.length ? out : [text];
  }
  /* Pre-generated neural clips: audio/<key>.mp3, listed in audio/index.js (tools/build_audio.py).
     The key is two FNV-1a passes over the UTF-16 code units of the normalised text; it must match
     audio_key() in tools/build_audio.py. Anything without a clip falls back to speech synthesis. */
  function audioKey(text) {
    var out = "";
    [2166136261, 0x9747b28c].forEach(function (seed) {
      var h = seed >>> 0;
      for (var i = 0; i < text.length; i++) { h = Math.imul(h ^ text.charCodeAt(i), 16777619) >>> 0; }
      out += ("00000000" + h.toString(16)).slice(-8);
    });
    return out;
  }
  function hasClip(key) {
    if (!clipSet && PDI.audioIndex) { clipSet = {}; PDI.audioIndex.forEach(function (k) { clipSet[k] = 1; }); }
    return !!(clipSet && clipSet[key]);
  }
  try {
    var idx = document.createElement("script");
    idx.src = "audio/index.js"; idx.async = true; idx.onerror = function () {};
    document.head.appendChild(idx);
  } catch (e) {}
  PDI.audioKey = audioKey;
  function stopClip() {
    if (!clip) return;
    var a = clip; clip = null;
    a.onended = a.onerror = null;
    try { a.pause(); } catch (e) {}
  }
  function playClip(key, rate, token, onend, fallback) {
    var a = new Audio("audio/" + key + ".mp3"), done = function () { if (token === speakToken && onend) onend(); };
    clip = a;
    a.playbackRate = Math.min(1.5, rate);
    a.preservesPitch = a.webkitPreservesPitch = true;
    a.onended = function () { if (clip === a) { clip = null; done(); } };
    a.onerror = function () { if (clip === a) { clip = null; fallback(); } };
    var p; try { p = a.play(); } catch (e) { clip = null; fallback(); return; }
    if (p && p.catch) p.catch(function (e) {
      if (clip !== a) return;                            // superseded: nothing to do
      clip = null;
      if (e && e.name === "NotAllowedError") done(); else fallback();
    });
  }
  PDI.speech = {
    canSpeak: function () { return !!window.speechSynthesis || !!window.Audio; },
    hasClip: function (text) { return hasClip(audioKey(text)); },
    clipCount: function () { hasClip(""); return clipSet ? Object.keys(clipSet).length : 0; },
    plVoice: function () {
      if (!voices.length) loadVoices();   // some browsers only fill the list after the first call
      var pl = voices.filter(function (v) { return /^pl([-_]|$)/i.test(v.lang); });
      // neural voices ("... Online (Natural)" in Edge, "Google polski" in Chrome) sound far better
      // than the old SAPI ones, so rank them first; then local voices (work offline).
      function score(v) { return (/natural|neural|online|google/i.test(v.name) ? 2 : 0) + (v.localService ? 1 : 0); }
      return pl.slice().sort(function (a, b) { return score(b) - score(a); })[0] || null;
    },
    speak: function (text, rate, onend) {
      text = String(text || "").replace(/<[^>]+>/g, "").replace(/\s+/g, " ").trim();
      var key = text ? audioKey(text) : "", clipped = !!text && hasClip(key);
      if (!text || (!clipped && !window.speechSynthesis)) { if (onend) onend(); return false; }
      var token = ++speakToken, queue = chunks(text), i = 0;
      var base = 0.95; try { base = PDI.engine.settings().ttsRate || 0.95; } catch (e) {}
      rate = Math.min(2, Math.max(0.5, rate || base));
      stopClip();
      function synthesise() {
        var synth = window.speechSynthesis;
        if (!synth || token !== speakToken) { if (token === speakToken && onend) onend(); return; }
        var v = PDI.speech.plVoice();
        if (!v && !warnedNoVoice && voices.length) {
          warnedNoVoice = true;
          PDI.toast("No Polish voice on this device, so pronunciation may sound wrong.");
        }
        function finish() { if (token === speakToken) { held = []; if (onend) onend(); } }
        function next() {
          if (token !== speakToken) return;               // superseded by a newer speak()/stop()
          if (i >= queue.length) { finish(); return; }
          var u = new SpeechSynthesisUtterance(queue[i++]);
          u.lang = "pl-PL"; u.rate = rate;
          if (v) u.voice = v;
          u.onend = next;
          u.onerror = function (e) {
            if (token !== speakToken) return;
            if (e && (e.error === "interrupted" || e.error === "canceled")) return;
            if (e && (e.error === "not-allowed" || e.error === "audio-busy" || e.error === "synthesis-unavailable")) { finish(); return; }
            next();                                        // a bad chunk must not stall the rest
          };
          held.push(u);
          try { synth.resume(); synth.speak(u); } catch (err) { finish(); }
        }
        var busy = false;
        try { busy = synth.speaking || synth.pending; synth.cancel(); } catch (e) {}
        // Chrome drops an utterance queued in the same tick as cancel(); give the engine a moment.
        if (busy) setTimeout(next, 80); else next();
      }
      if (clipped) {
        try { if (window.speechSynthesis) speechSynthesis.cancel(); } catch (e) {}
        playClip(key, rate, token, onend, synthesise);
      } else synthesise();
      return true;
    },
    stop: function () { speakToken++; held = []; stopClip(); if (window.speechSynthesis) speechSynthesis.cancel(); },
    hasPolishVoice: function () { return !!PDI.speech.plVoice(); },
    canListen: function () { return !!(window.SpeechRecognition || window.webkitSpeechRecognition); },
    /* returns a controller {start, stop}; callbacks: onText(final, interim), onEnd(final), onError(msg) */
    recognizer: function (cb) {
      var R = window.SpeechRecognition || window.webkitSpeechRecognition;
      if (!R) return null;
      var r = new R(), finalText = "", active = false;
      r.lang = "pl-PL"; r.interimResults = true; r.continuous = true; r.maxAlternatives = 1;
      r.onresult = function (e) {
        var interim = "";
        for (var i = e.resultIndex; i < e.results.length; i++) {
          if (e.results[i].isFinal) finalText += e.results[i][0].transcript + " ";
          else interim += e.results[i][0].transcript;
        }
        if (cb.onText) cb.onText(finalText.trim(), interim);
      };
      r.onerror = function (e) {
        var msg = { "not-allowed": "No microphone access. Allow it in the browser settings.", "no-speech": "Nothing heard. Try again.",
          "network": "Speech recognition needs an internet connection in this browser." }[e.error] || ("Recognition error: " + e.error);
        if (cb.onError) cb.onError(msg);
      };
      r.onend = function () { active = false; if (cb.onEnd) cb.onEnd(finalText.trim()); };
      return {
        start: function () { finalText = ""; try { r.start(); active = true; } catch (e) {} },
        stop: function () { try { r.stop(); } catch (e) {} },
        active: function () { return active; }
      };
    }
  };
  PDI.sayButton = function (text, label, rate) {
    return '<button type="button" class="btn small" data-say="' + PDI.esc(text) + '"' + (rate ? ' data-rate="' + rate + '"' : "") + ' aria-label="Listen">' +
      PDI.icon("play") + (label === undefined ? "Listen" : label) + "</button>";
  };
  document.addEventListener("click", function (e) {
    var b = e.target.closest && e.target.closest("[data-say]");
    if (b) { e.preventDefault(); PDI.speech.speak(b.getAttribute("data-say"), +b.getAttribute("data-rate") || undefined); }
  });

  /* ---------- activity timer (counts only while the page is visible and the learner is active) */
  var lastAct = Date.now();
  ["pointerdown", "keydown", "scroll", "touchstart"].forEach(function (ev) { window.addEventListener(ev, function () { lastAct = Date.now(); }, { passive: true }); });
  setInterval(function () {
    if (!PDI.engine || document.visibilityState !== "visible") return;
    if (Date.now() - lastAct < 90000) { try { PDI.engine.addTime(15); } catch (e) {} }
  }, 15000);

  /* ---------- global search */
  var searchIdx = null, searchSel = 0;
  function closeSearch() { var ov = document.getElementById("search-ov"); if (ov) ov.classList.remove("open"); }
  function openSearch() {
    var ov = document.getElementById("search-ov"); if (!ov) return;
    ov.classList.add("open");
    var q = document.getElementById("search-q"); q.focus(); q.select();
    if (!searchIdx) {
      document.getElementById("search-res").innerHTML = '<div class="skeleton" style="margin:12px"></div>';
      buildSearchIndex().then(function () { runSearch(q.value); });
    }
  }
  PDI.openSearch = openSearch;
  function buildSearchIndex() {
    return PDI.loadOptional(["lessons", "vocab", "grammar", "technical", "history", "scenarios", "pages", "drills", "production", "reading"]).then(function (d) {
      var out = [];
      var drillText = ((d.drills && d.drills.items) || []).map(function (x) { return PDI.plain(x.prompt + " " + JSON.stringify(x.options || x.answer)); });
      (d.vocab || []).forEach(function (v) {
        var p = PDI.plain(v.l), nd = drillText.filter(function (t) { return t.indexOf(p.slice(0, Math.max(3, p.length - 2))) >= 0; }).length;
        out.push({ g: v.src === "technical" ? "Technical Polish" : "Words", t: v.w, s: (v.en || "") + (v.day ? " · D" + v.day : "") +
          ((v.nEx || 0) + nd ? " · " + ((v.nEx || 0) + nd) + " sentences" : ""),
          h: v.src === "technical" ? "technical.html#" + v.id : "vocabulary.html?q=" + encodeURIComponent(v.l), k: PDI.plain(v.w + " " + (v.en || "")) });
      });
      (d.lessons || []).forEach(function (l) { out.push({ g: "Lessons", t: "Day " + l.day + " — " + l.pl, s: l.en + " · " + l.cycle, h: "lesson.html?d=" + l.day, k: PDI.plain(l.pl + " " + l.en + " " + l.cycle + " d" + l.day) }); });
      ((d.grammar && d.grammar.topics) || []).forEach(function (t) { out.push({ g: "Grammar", t: t.title, s: t.en || "", h: "grammar.html#" + t.id, k: PDI.plain(t.title + " " + (t.en || "") + " " + (t.keys || []).join(" ")) }); });
      ((d.history && d.history.modules) || []).forEach(function (m) { out.push({ g: "History", t: m.title, s: m.en || "", h: "history.html#" + m.id, k: PDI.plain(m.title + " " + (m.en || "") + " " + (m.text || []).map(function (x) { return x[0]; }).join(" ")) }); });
      ((d.scenarios && d.scenarios.scenarios) || []).forEach(function (s) { out.push({ g: "Dialogues", t: s.title, s: s.en || "", h: "scenarios.html#" + s.id, k: PDI.plain(s.title + " " + (s.en || "") + " " + (s.lines || []).map(function (x) { return x[1]; }).join(" ")) }); });
      ((d.reading && d.reading.texts) || []).forEach(function (s) { out.push({ g: "Reading", t: s.title, s: s.level + " · " + (s.en || ""), h: "reading.html#" + s.id, k: PDI.plain(s.title + " " + (s.text || []).join(" ")) }); });
      (d.pages || []).forEach(function (p) { out.push({ g: "Guides", t: p.h, s: p.title, h: p.page + (p.id ? "#" + p.id : ""), k: PDI.plain(p.h + " " + p.t) }); });
      searchIdx = out;
    });
  }
  function runSearch(q) {
    var box = document.getElementById("search-res"); if (!box || !searchIdx) return;
    var p = PDI.plain(q).trim();
    if (p.length < 2) { box.innerHTML = '<p class="muted small" style="padding:12px">Type at least 2 letters. Search covers words, lessons, grammar and dialogues.</p>'; return; }
    var terms = p.split(/\s+/), groups = {}, order = [];
    searchIdx.forEach(function (r) {
      var ok = terms.every(function (t) { return r.k.indexOf(t) >= 0; });
      if (!ok) return;
      var score = PDI.plain(r.t).indexOf(p) === 0 ? 3 : PDI.plain(r.t).indexOf(p) >= 0 ? 2 : 1;
      if (!groups[r.g]) { groups[r.g] = []; order.push(r.g); }
      groups[r.g].push({ r: r, score: score });
    });
    if (!order.length) { box.innerHTML = '<p class="muted" style="padding:14px">Nothing found for „' + PDI.esc(q) + "”.</p>"; return; }
    var re = new RegExp("(" + q.trim().replace(/[.*+?^${}()|[\]\\]/g, "\\$&") + ")", "ig");
    var pri = ["Words", "Technical Polish", "Lessons", "Grammar", "History", "Dialogues", "Reading", "Guides"];
    order.sort(function (a, b) { return pri.indexOf(a) - pri.indexOf(b); });
    box.innerHTML = order.map(function (g) {
      var list = groups[g].sort(function (a, b) { return b.score - a.score; }).slice(0, g === "Words" ? 8 : 5);
      return '<div class="grp">' + g + " · " + groups[g].length + "</div>" + list.map(function (x) {
        return '<a href="' + x.r.h + '" role="option"><div>' + PDI.esc(x.r.t).replace(re, "<mark>$1</mark>") + '</div><div class="s">' + PDI.esc(x.r.s) + "</div></a>";
      }).join("");
    }).join("");
    searchSel = 0; markSel();
  }
  function markSel() { var a = PDI.$$("#search-res a"); a.forEach(function (x, i) { x.classList.toggle("sel", i === searchSel); }); if (a[searchSel]) a[searchSel].scrollIntoView({ block: "nearest" }); }
  function initSearch() {
    PDI.$$("[data-search-open]").forEach(function (b) { b.onclick = openSearch; });
    var ov = document.getElementById("search-ov");
    ov.addEventListener("click", function (e) { if (e.target === ov || e.target.closest("[data-search-close]")) closeSearch(); });
    var q = document.getElementById("search-q"), t;
    q.addEventListener("input", function () { clearTimeout(t); t = setTimeout(function () { runSearch(q.value); }, 120); });
    q.addEventListener("keydown", function (e) {
      var a = PDI.$$("#search-res a");
      if (e.key === "ArrowDown") { searchSel = Math.min(a.length - 1, searchSel + 1); markSel(); e.preventDefault(); }
      if (e.key === "ArrowUp") { searchSel = Math.max(0, searchSel - 1); markSel(); e.preventDefault(); }
      if (e.key === "Enter" && a[searchSel]) { location.href = a[searchSel].getAttribute("href"); }
    });
    document.addEventListener("keydown", function (e) {
      var typing = /INPUT|TEXTAREA|SELECT/.test((document.activeElement || {}).tagName || "");
      if ((e.key === "k" && (e.ctrlKey || e.metaKey)) || (e.key === "/" && !typing)) { e.preventDefault(); openSearch(); }
    });
  }

  /* ---------- PWA: register the service worker (http/https only) */
  if ("serviceWorker" in navigator && /^https?:$/.test(location.protocol)) {
    window.addEventListener("load", function () { navigator.serviceWorker.register("sw.js").catch(function () {}); });
  }

  document.addEventListener("DOMContentLoaded", buildShell);
})();
