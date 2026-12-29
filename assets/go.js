/* Home page and rounds of 2 or 5 minutes. Content: data/rounds.js (built by tools/build_rounds.py).
   Progress is stored in this browser under "pdi:go:v1". Speech comes from app.js (PDI.speech). */
{
const PDI = window.PDI, R = PDI.data.rounds, KEY = "pdi:go:v1", $ = s => document.querySelector(s);
const esc = PDI.esc, say = (t, r) => PDI.speech.speak(clean(t), r), clean = t => PDI.speech.hasClip(t) ? t : t.replace(/…/g, "").replace(/\s*\/\s*/g, ", ").trim();
const TRACKS = { lessons: "My chapters", everyday: "Everyday life in Poland", ships: "Ships and engineering" };
/* rounds = rounds needed to reach the port from the previous one; x = place on the 1200-wide picture */
const PORTS = [
  { n: "Warszawa", x: 95, r: 0, pl: "Warszawa leży nad Wisłą.", en: "Warsaw lies on the Vistula." },
  { n: "Płock", x: 225, r: 2, pl: "W Płocku jest duża rafineria.", en: "There is a big refinery in Płock." },
  { n: "Toruń", x: 350, r: 3, pl: "Mikołaj Kopernik urodził się w Toruniu.", en: "Nicolaus Copernicus was born in Toruń." },
  { n: "Gdańsk", x: 490, r: 4, pl: "W Gdańsku jest stara stocznia.", en: "There is an old shipyard in Gdańsk." },
  { n: "Kopenhaga", x: 645, r: 4, pl: "Kopenhaga jest stolicą Danii.", en: "Copenhagen is the capital of Denmark." },
  { n: "Rotterdam", x: 800, r: 5, pl: "Port w Rotterdamie jest bardzo duży.", en: "The port of Rotterdam is very big." },
  { n: "Brest", x: 950, r: 5, pl: "Brest leży nad Atlantykiem.", en: "Brest lies on the Atlantic." },
  { n: "A Coruña", x: 1100, r: 5, pl: "Wieża Herkulesa to bardzo stara latarnia morska.", en: "The Tower of Hercules is a very old lighthouse." }];
let acc = 0; PORTS.forEach(p => p.at = acc += p.r);
const TOTAL = acc;

/* ---------- state */
let S = { v: 2, len: "short", track: "lessons", done: {}, box: {}, days: {}, rounds: 0, cur: null };
try { const old = JSON.parse(localStorage.getItem(KEY)); if (old) S = Object.assign(S, { v: 1 }, old); } catch (e) {}
if (!R[S.track]) S.track = "lessons";
if (S.v !== 2) { /* v1: the word order inside the chapters changed, so their old word boxes no longer fit */
  Object.keys(S.box).forEach(k => { if (/^d\d/.test(k)) delete S.box[k]; }); S.cur = null; S.v = 2; S.len = S.len || "short"; S.track = "lessons"; }
const save = () => { try { localStorage.setItem(KEY, JSON.stringify(S)); } catch (e) {} };
const ymd = d => d.getFullYear() + "-" + String(d.getMonth() + 1).padStart(2, "0") + "-" + String(d.getDate()).padStart(2, "0");
const today = () => ymd(new Date()), plus = n => { const d = new Date(); d.setDate(d.getDate() + n); return ymd(d); };
const UNITS = {}; Object.values(R).flat().forEach(u => UNITS[u.id] = u);
const rnd = n => Math.floor(Math.random() * n);
const shuffle = a => { a = a.slice(); for (let i = a.length - 1; i > 0; i--) { const j = rnd(i + 1); [a[i], a[j]] = [a[j], a[i]]; } return a; };
const trackOf = u => Object.keys(R).find(k => R[k].includes(u));
const nextUnit = tr => R[tr].slice().sort((a, b) => (S.done[a.id] || 0) - (S.done[b.id] || 0))[0];
const item = key => { const [id, i] = key.split("#"), u = UNITS[id]; return u && u.items[i] ? { key, pl: u.items[i][0], en: u.items[i][1], u } : null; };
const known = () => Object.keys(S.box).filter(item);
const due = () => known().filter(k => S.box[k].d <= today()).sort((a, b) => S.box[a].b - S.box[b].b);
const GAPS = [0, 1, 3, 7, 16, 35, 80];
function mark(key, ok) { const r = S.box[key] || { b: 0 }; r.b = ok ? Math.min(6, r.b + 1) : Math.max(0, r.b - 1); r.d = plus(GAPS[r.b]); S.box[key] = r; }

/* ---------- picture */
const pos = n => { const i = PORTS.findIndex(p => p.at > n); if (i < 0) return PORTS.at(-1).x; const a = PORTS[i - 1], b = PORTS[i]; return a.x + (b.x - a.x) * (n - a.at) / (b.at - a.at); };
const nextPort = n => PORTS.find(p => p.at > n);
function scene(el, n, from) {
  const w = el.clientWidth || 800, h = el.clientHeight || 300, vw = Math.min(1200, Math.max(430, 420 * w / h)), x = pos(n), x0 = Math.max(0, Math.min(1200 - vw, x - vw * .38)), start = from == null ? x : pos(from);
  const wave = (y, o) => `<path d="M0 ${y}${Array.from({ length: 30 }, (_, i) => `q10 -7 20 0t20 0`).join("")}" fill="none" stroke="#fff" stroke-opacity="${o}" stroke-width="2.5" stroke-linecap="round"/>`;
  el.innerHTML = `<svg viewBox="${x0} 0 ${vw} 420" preserveAspectRatio="xMidYMid slice" aria-hidden="true">
<circle cx="${x0 + vw * .74}" cy="150" r="52" fill="var(--sun)"/>
<path d="M0 262V205Q150 170 300 214T560 200T860 216T1200 176V262Z" fill="var(--far)" opacity=".55"/>
<g fill="var(--far)">
 <path d="M40 262v-70h34v-46h12v-34h10v-26l5-26 5 26v26h10v34h12v46h34v70z"/><path d="M178 262v-52h22v52zM206 262v-78h16v78zM232 262v-40h34v40z"/>
 <path d="M318 262v-66l16-22 16 22v66zM356 262v-44h44v44zM406 262v-84l9-20 9 20v84z"/>
 <path d="M452 262V150h8v18l62-26v8l-62 27v85zM534 262V160h8v16l54-24v8l-54 25v77z"/><path d="M604 262v-36h30v36z"/>
 <path d="M668 262v-60h20v-30l8-34 8 34v30h20v60z"/><path d="M738 262v-44h30v44z"/>
 <path d="M806 262V148h8l50 82h-50v32zM870 262v-56h30v56z"/><path d="M928 262v-34h70v34zM950 228v-44h14v44z"/>
 <path d="M1084 262v-96h6v-26h22v26h6v96z"/><path d="M1094 140v-12h14v12zM1040 262q50-34 120 0z"/></g>
<rect y="260" width="1200" height="160" fill="var(--sea)"/>
<path d="M0 268H1200" stroke="#fff" stroke-opacity=".28" stroke-width="3"/>
${wave(302, .16)}${wave(352, .13)}${wave(396, .1)}
<path d="M95 330H1100" stroke="#fff" stroke-opacity=".5" stroke-width="3" stroke-dasharray="2 12" stroke-linecap="round"/>
${PORTS.map(p => `<g><circle cx="${p.x}" cy="330" r="9" fill="${p.at <= n ? "#fff" : "var(--sea)"}" stroke="#fff" stroke-width="3"/><text x="${p.x}" y="366" text-anchor="middle">${p.n}</text></g>`).join("")}
<g class="ship" style="transform:translate(${start}px,322px)"><g class="bob">
 <path d="M-62 -26H66L52 6H-50Z" fill="#d4213d"/><path d="M-55 -8H60L52 6H-50Z" fill="#8f1329"/><path d="M-62 -26H66l-3 7H-59Z" fill="#fff"/>
 <path d="M-50 -26v-34h34v34z" fill="#fff"/><path d="M-26 -26v-34h10v34z" fill="#c9dde0"/><path d="M-46 -52h24v8h-24z" fill="#12323f"/><path d="M-42 -60v-18h12v18z" fill="#f2a33a"/>
 <path d="M-8 -26v-18h22v18z" fill="#f2a33a"/><path d="M16 -26v-18h22v18z" fill="#0f8a77"/><path d="M4 -44v-16h22v16z" fill="#e9f4f4"/><path d="M50 -26v-26" stroke="#12323f" stroke-width="3"/><path d="M50 -52h16v5H50z" fill="#fff"/><path d="M50 -47h16v5H50z" fill="#d4213d"/>
 <path d="M-54 8q50 9 104 0" stroke="#fff" stroke-opacity=".6" stroke-width="3" fill="none"/></g></g></svg>`;
  if (from != null) setTimeout(() => { const s = el.querySelector(".ship"); if (s) s.style.transform = `translate(${x}px,322px)`; }, 500);
}

/* ---------- home */
const ICON = '<svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M4 9v6h4l6 5V4L8 9z"/><path d="M17 8.5a5 5 0 010 7M19.500 6a8.500 8.500 0 010 12" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"/></svg>';
const spk = (t, c = "") => `<button type="button" class="spk ${c}" data-voice="${esc(t)}" aria-label="Listen: ${esc(t)}">${ICON}</button>`;
let all = false, chap = null;
function home() {
  $("#play").hidden = true; $("#home").hidden = false; PDI.speech.stop();
  scene($("#scene"), S.rounds);
  const np = nextPort(S.rounds), left = np ? np.at - S.rounds : 0, u = (S.track === "lessons" && UNITS[chap]) || nextUnit(S.track), d = due().length, cur = S.cur && S.cur.steps ? S.cur : null;
  $("#leg").textContent = np ? "Next port: " + np.n : "You made it to A Coruña";
  $("#legsub").textContent = np ? (left === 1 ? "One round" : left + " rounds") + " to go." : S.rounds + " rounds sailed. Keep practising to keep your Polish afloat.";
  $("#acts").innerHTML = (cur ? `<button type="button" class="big" id="cont">Continue your round<small>${esc(cur.title)}</small></button><button type="button" class="alt" id="start">Start a new one</button>`
    : `<button type="button" class="big" id="start">Start<small>${u.day ? "Chapter " + u.day + ": " : ""}${esc(u.en)}</small></button>`) +
    (d >= 4 ? `<button type="button" class="alt" id="rev">Two-minute review (${Math.min(d, 8)} phrases)</button>` : "");
  $("#acts").insertAdjacentHTML("beforeend", `<div class="len" role="group" aria-label="Round length">${[["short", "2 minutes"], ["long", "5 minutes"]].map(([k, v]) => `<button type="button" data-len="${k}" aria-pressed="${S.len === k}">${v}</button>`).join("")}</div>`);
  if (cur) $("#cont").onclick = () => run();
  $("#start").onclick = () => begin(u);
  if ($("#rev")) $("#rev").onclick = beginReview;
  const now = new Date(), mon = new Date(now); mon.setDate(now.getDate() - (now.getDay() + 6) % 7);
  let c = 0;
  const dots = "MTWTFSS".split("").map((l, i) => { const x = new Date(mon); x.setDate(mon.getDate() + i); const on = S.days[ymd(x)]; if (on) c++; return `<i class="${on ? "on" : ""}${ymd(x) === today() ? " now" : ""}">${on ? "✓" : l}</i>`; }).join("");
  $("#week").innerHTML = dots + `<span>${c >= 4 ? c + " days this week. Weekly goal reached." : c + " of 4 days this week"}</span>`;
  $("#tracks").innerHTML = Object.entries(TRACKS).map(([k, v]) => `<button type="button" data-t="${k}" aria-pressed="${k === S.track}">${v}</button>`).join("");
  $("#units").className = S.track === "lessons" ? "chaps" : "";
  if (S.track === "lessons") chapters(u); else units();
  $("#ports").innerHTML = PORTS.filter(p => p.at <= S.rounds).reverse().map(p => `<div><b>${p.n}</b><span><span lang="pl">${p.pl}</span> ${p.en}</span>${spk(p.pl, "sm")}</div>`).join("");
  $("#foot").innerHTML = PDI.solo ? "<span>Your progress is saved in this browser.</span>" :
    `<a href="lesson.html?d=${R.lessons.at(-1).day}">Read the latest chapter (${R.lessons.at(-1).day})</a><a href="lessons.html">All chapters</a><a href="vocabulary.html">My words</a><a href="grammar.html">Grammar</a><a href="scenarios.html">Dialogues</a><a href="exercises.html">More exercises</a>`;
}
function units() {
  const list = R[S.track], show = all ? list : list.slice(0, 12);
  $("#units").innerHTML = show.map(x => `<button type="button" data-u="${x.id}"><b lang="pl">${esc(x.t)}</b><span>${esc(x.en)}</span><em>${S.done[x.id] ? "✓" : ""}</em></button>`).join("") +
    (list.length > show.length ? `<button type="button" class="more">Show all ${list.length}</button>` : "");
}
/* every chapter as a numbered tile, plus one panel for the chosen chapter */
function chapters(u) {
  const list = R.lessons, n = list.filter(x => S.done[x.id]).length;
  $("#units").innerHTML = `<div class="chosen"><div><h3 lang="pl">${u.day}. ${esc(u.t)}</h3><p>${esc(u.en)}</p><p class="ws">${u.items.slice(0, u.short).map(x => `<span><b lang="pl">${esc(x[0])}</b> ${esc(x[1])}</span>`).join("")}</p></div>
<div class="go2"><button type="button" class="alt" data-u="${u.id}">Practise chapter ${u.day}</button>${PDI.solo ? "" : `<a href="lesson.html?d=${u.day}">Read it</a>`}</div></div>
<p class="cnt">${n} of ${list.length} chapters practised</p>
<div class="nums">${list.map(x => `<button type="button" data-c="${x.id}" class="${S.done[x.id] ? "on" : ""}" aria-pressed="${x === u}" aria-label="Chapter ${x.day}: ${esc(x.en)}${S.done[x.id] ? ", practised" : ""}" title="${esc(x.t)}">${x.day}</button>`).join("")}</div>`;
}
$("#acts").addEventListener("click", e => { const b = e.target.closest("[data-len]"); if (b) { S.len = b.dataset.len; save(); home(); } });
$("#tracks").onclick = e => { const b = e.target.closest("[data-t]"); if (b) { S.track = b.dataset.t; all = false; chap = null; save(); home(); } };
$("#units").onclick = e => { const b = e.target.closest("button"); if (!b) return; if (b.dataset.c) { chap = b.dataset.c; home(); $(`[data-c="${chap}"]`).focus({ preventScroll: true }); } else if (b.dataset.u) begin(UNITS[b.dataset.u]); else { all = true; home(); } };

/* ---------- building a round: plain JSON steps, so a round can be resumed */
const words = s => s.split(/\s+/), bare = w => w.replace(/^[^\p{L}\d]+|[^\p{L}\d]+$/gu, ""), n = s => words(s).length;
function others(it, count, side) {
  const tr = R[trackOf(it.u)], near = it.u.items.map((x, i) => item(it.u.id + "#" + i)), far = shuffle(tr.filter(u => u !== it.u)).slice(0, 8).flatMap(u => u.items.map((x, i) => item(u.id + "#" + i)));
  const seen = new Set([it.pl, it.en]), out = [];
  shuffle(near).concat(shuffle(far)).forEach(x => { if (out.length < count && !seen.has(x.pl) && !seen.has(x.en)) { seen.add(x.pl); seen.add(x.en); out.push(x[side]); } });
  return out;
}
const pick = (key, type) => { const it = item(key), side = type === "say2pl" ? "pl" : "en"; return { type, key, pl: it.pl, en: it.en, ok: it[side], opts: shuffle([it[side], ...others(it, 2, side)]) }; };
function gap(u, l) {
  const w = words(l[1]), c = w.map((x, i) => [bare(x), i]).filter(([x, i]) => x.length > 3 && x.length < 15 && (i > 0 || w.length < 4)); if (!c.length) return null;
  const [ok, i] = c[rnd(c.length)], low = x => x.toLowerCase(), used = new Set(w.map(x => low(bare(x)))), pool = [];
  shuffle(u.lines.concat(R[trackOf(u)][rnd(R[trackOf(u)].length)].lines)).forEach(o => words(o[1]).forEach((x, j) => { x = bare(x); if (j && x.length > 3 && !used.has(low(x))) { used.add(low(x)); pool.push(x); } }));
  if (pool.length < 2) return null;
  pool.sort((a, b) => Math.abs(a.length - ok.length) - Math.abs(b.length - ok.length));
  return { type: "gap", pl: l[1], en: l[2], i, ok, opts: shuffle([ok, ...shuffle(pool.slice(0, 4)).slice(0, 2)]) };
}
const build = l => ({ type: "build", pl: l[1], en: l[2] });
function reply(u) {
  const c = u.lines.slice(0, -1).map((l, i) => [l, u.lines[i + 1]]).filter(([a, b]) => a[0] !== b[0] && a[1].includes("?")); if (!c.length) return null;
  const [q, a] = c[rnd(c.length)], far = shuffle(R[trackOf(u)].filter(x => x !== u)).slice(0, 2).map(x => x.lines[1]);
  return { type: "reply", pl: q[1], en: q[2], ok: a[1], okEn: a[2], opts: shuffle([a[1], ...far.map(x => x[1])]) };
}
function beginShort(u) {   /* about two minutes: five words, a four-line conversation, a tip, three questions */
  const k = shuffle(u.items.slice(0, u.short || 5).map((x, i) => u.id + "#" + i)), four = u.lines.slice(0, 4), old = due().filter(x => !k.includes(x))[0];
  const g = shuffle(four).map(l => gap(u, l)).find(Boolean), b = shuffle(four).find(l => n(l[1]) >= 3 && n(l[1]) <= 6);
  const st = u.talk ? [{ type: "chat", lines: u.lines, en: u.en, t: u.t }, pick(k[0], "hear"), reply(u), pick(k[1], "say2pl"), g]
    : u.day ? [{ type: "words", w: u.items.slice(0, u.short || 5) }, { type: "chat", lines: four, en: u.en, t: u.t }, u.tip && { type: "tip", text: u.tip }, pick(k[0], "hear"), pick(k[1], "say2pl"), b ? build(b) : g]
    : [{ type: "words", w: u.items.slice(0, 5) }, pick(k[0], "hear"), pick(k[1], "say2pl"), g, b && build(b)];
  if (old) st.push(pick(old, "read"));
  launch(u, st);
}
function launch(u, st) { S.cur = { id: u.id, title: u.en, steps: st.filter(Boolean), i: 0, ok: 0, n: 0 }; save(); run(); }
function begin(u) {
  if (S.len === "short") return beginShort(u);
  const keys = u.items.map((x, i) => u.id + "#" + i), lines = shuffle(u.lines), short = lines.filter(l => n(l[1]) >= 3 && n(l[1]) <= 8);
  const old = due().filter(k => !keys.includes(k)).slice(0, 2).map(k => pick(k, rnd(2) ? "read" : "say2pl"));
  const gaps = lines.filter(l => n(l[1]) >= 3 && n(l[1]) <= 13).map(l => gap(u, l)).filter(Boolean);
  let st;
  if (u.talk) {
    const k = shuffle(keys);
    st = [{ type: "chat", lines: u.lines, en: u.en, t: u.t }, pick(k[0], "hear"), pick(k[1], "hear"), gaps[0], pick(k[2], "say2pl"), reply(u), old[0], short[0] && build(short[0]), k[3] && pick(k[3], "say2pl"), gaps.find(g => g !== gaps[0] && g.pl !== gaps[0].pl), old[1], short[1] && build(short[1])];
  } else {
    const fresh = keys.filter(k => !S.box[k]).concat(keys.filter(k => S.box[k])).slice(0, 5);
    const ex = pl => { const stem = clean(pl).split(/[ ,]/)[0].slice(0, 5).toLowerCase(); return u.lines.find(l => l[1].toLowerCase().includes(stem)); };
    st = [...fresh.slice(0, 3).map(k => ({ type: "meet", key: k, ...strip(item(k)), ex: ex(item(k).pl) })), pick(fresh[0], "hear"), ...fresh.slice(3).map(k => ({ type: "meet", key: k, ...strip(item(k)), ex: ex(item(k).pl) })),
      fresh.length > 3 && { type: "pairs", p: fresh.map(k => [k, item(k).pl, item(k).en]) }, fresh[1] && pick(fresh[1], "say2pl"), gaps[0], old[0], fresh[3] && pick(fresh[3], "hear"), short[0] && build(short[0]), old[1], fresh[4] && pick(fresh[4], "say2pl"), gaps.find(g => g !== gaps[0])];
  }
  const loud = short.at(-1) || lines[0]; if (loud) st.push({ type: "aloud", pl: loud[1], en: loud[2] });
  if (u.day && u.tip) st.splice(3, 0, { type: "chat", lines: u.lines.slice(0, 4), en: u.en, t: u.t }, { type: "tip", text: u.tip });
  launch(u, st);
}
const strip = x => ({ pl: x.pl, en: x.en });
function beginReview() { S.cur = { id: null, title: "Two-minute review", steps: due().slice(0, 8).map((k, i) => pick(k, ["read", "say2pl", "hear"][i % 3])), i: 0, ok: 0, n: 0 }; save(); run(); }

/* ---------- playing */
function run() {
  const C = S.cur; if (!C) return home();
  $("#home").hidden = true; const P = $("#play"); P.hidden = false; scrollTo(0, 0);
  if (C.i >= C.steps.length) return finish();
  const s = C.steps[C.i];
  P.innerHTML = `<div class="bar"><button type="button" id="quit" aria-label="Pause and go home">×</button><div class="track" role="progressbar" aria-label="Round progress" aria-valuemin="0" aria-valuemax="${C.steps.length}" aria-valuenow="${C.i}"><i style="width:${100 * C.i / C.steps.length}%"></i></div></div><div class="step"></div><div class="fb"></div>`;
  $("#quit").onclick = home;
  VIEW[s.type](s, P.querySelector(".step"), P.querySelector(".fb"));
}
const next = () => { S.cur.i++; save(); run(); };
function foot(fb, label, go, html = "<span></span>", cls = "") {
  fb.className = "fb " + cls; fb.innerHTML = `<div aria-live="polite">${html}</div><button type="button" class="big" id="nx">${label}</button>`;
  const b = $("#nx"); b.onclick = go; b.focus({ preventScroll: true });
}
const wait = fb => { fb.className = "fb"; fb.hidden = true; };
/* res: true / false, or "near" for a sentence in an unusual but possible order */
function judge(s, fb, res, html, speak) {
  const C = S.cur; fb.hidden = false; C.n++;
  if (res === true) C.ok++; else if (!res && !s.again) C.steps.push(Object.assign({}, s, { again: 1 }, s.opts && { opts: shuffle(s.opts) }));
  if (s.key && !s.again) mark(s.key, !!res);
  save(); if (speak) say(speak);
  const good = ["Dobrze!", "Świetnie!", "Super!", "Brawo!"][rnd(4)];
  foot(fb, "Continue", next, `<b>${res === "near" ? "Nearly" : res ? good : s.again ? "It will come back another day" : "Not yet. You’ll see it again."}</b><p>${html}</p>`, res ? "y" : "n");
}
function options(s, st, fb, html, speak) {
  wait(fb);
  const box = document.createElement("div"); box.className = "opts"; box.innerHTML = s.opts.map(o => `<button type="button">${esc(o)}</button>`).join(""); st.append(box);
  const bs = [...box.children];
  bs.forEach((b, i) => b.onclick = () => { const ok = s.opts[i] === s.ok; bs.forEach((x, j) => { x.disabled = true; if (s.opts[j] === s.ok) x.className = "good"; }); if (!ok) b.className = "bad"; judge(s, fb, ok, html, speak); });
}
const both = s => `<span lang="pl"><b style="display:inline;font-size:inherit">${esc(s.pl)}</b></span> = ${esc(s.en)}`;
const tip = t => esc(t).replace(/\*([^*]+)\*/g, '<b lang="pl">$1</b>');
const VIEW = {
  words(s, st, fb) {
    st.innerHTML = `<p class="ask">Five words. Tap each one to hear it.</p><div class="five">${s.w.map(x => `<button type="button" data-voice="${esc(x[0])}"><b lang="pl">${esc(x[0])}</b><span>${esc(x[1])}</span>${ICON}</button>`).join("")}</div>`;
    s.w.forEach((x, i) => { const key = S.cur.id + "#" + i; if (!S.box[key]) S.box[key] = { b: 0, d: plus(1) }; }); save();
    st.querySelector(".five").addEventListener("click", e => { const b = e.target.closest("button"); if (b) b.classList.add("heard"); });
    say(s.w[0][0]); foot(fb, "Continue", next);
  },
  tip(s, st, fb) { st.innerHTML = `<p class="ask">Remember this</p><p class="tip">${tip(s.text)}</p>`; foot(fb, "Got it", next); },
  chat(s, st, fb) {
    st.innerHTML = `<p class="ask">${esc(s.en)}: listen to the conversation</p><div class="chat"></div>`;
    const box = st.querySelector(".chat"), first = s.lines[0][0]; let i = 0;
    const add = () => {
      const l = s.lines[i++]; box.insertAdjacentHTML("beforeend", `<div class="msg ${l[0] === first ? "" : "b"}"><div><b lang="pl">${esc(l[1])}</b><span>${esc(l[2])}</span></div>${spk(l[1], "sm")}</div>`);
      say(l[1]); fb.hidden = false; foot(fb, i < s.lines.length ? "Next line" : "Continue", i < s.lines.length ? add : next);
      box.lastElementChild.scrollIntoView({ block: "center", behavior: "smooth" });
    };
    add();
  },
  meet(s, st, fb) {
    st.innerHTML = `<div class="meet"><p>New word</p><strong lang="pl">${esc(s.pl)}</strong>${spk(s.pl)}<p class="cue">${esc(s.en)}</p>${s.ex ? `<div class="ex"><b lang="pl">${esc(s.ex[1])}</b><span>${esc(s.ex[2])}</span></div>` : ""}</div>`;
    if (!S.box[s.key]) { S.box[s.key] = { b: 0, d: plus(1) }; save(); }
    say(s.pl); foot(fb, "Got it", next);
  },
  hear(s, st, fb) { st.innerHTML = `<p class="ask">What does it mean?</p><div class="mid">${spk(s.pl, "xl")}<button type="button" class="alt" id="see">Show the words</button></div>`; $("#see").onclick = e => { const p = document.createElement("p"); p.className = "cue"; p.lang = "pl"; p.textContent = s.pl; e.target.replaceWith(p); }; say(s.pl); options(s, st, fb, both(s)); },
  read(s, st, fb) { st.innerHTML = `<p class="ask">What does it mean?</p><div class="row">${spk(s.pl)}<p class="cue" lang="pl">${esc(s.pl)}</p></div>`; options(s, st, fb, both(s), s.pl); },
  say2pl(s, st, fb) { st.innerHTML = `<p class="ask">How do you say this in Polish?</p><p class="cue">${esc(s.en)}</p>`; options(s, st, fb, both(s), s.pl); },
  gap(s, st, fb) { const w = words(s.pl); w[s.i] = w[s.i].replace(s.ok, "\u0001"); st.innerHTML = `<p class="ask">Which word is missing?</p><p class="cue" lang="pl">${esc(w.join(" ")).replace("\u0001", '<span class="gap">&nbsp;</span>')}</p><p>${esc(s.en)}</p>`; options(s, st, fb, both(s), s.pl); },
  reply(s, st, fb) { st.innerHTML = `<p class="ask">What do you answer?</p><div class="msg"><div><b lang="pl">${esc(s.pl)}</b><span>${esc(s.en)}</span></div>${spk(s.pl, "sm")}</div>`; say(s.pl); options(s, st, fb, both({ pl: s.ok, en: s.okEn }), s.ok); },
  pairs(s, st, fb) {
    st.innerHTML = `<p class="ask">Match the pairs</p><div class="pairs"></div>`; wait(fb);
    const a = shuffle(s.p.map((x, i) => i)), b = shuffle(s.p.map((x, i) => i)), box = st.querySelector(".pairs"); let sel = null, left = s.p.length; const miss = new Set();
    box.innerHTML = a.map((x, i) => `<button type="button" data-s="1" data-i="${x}" lang="pl">${esc(s.p[x][1])}</button><button type="button" data-s="2" data-i="${b[i]}">${esc(s.p[b[i]][2])}</button>`).join("");
    box.onclick = e => {
      const t = e.target.closest("button"); if (!t || t.disabled) return;
      if (t.dataset.s === "1") say(s.p[t.dataset.i][1]);
      if (!sel || sel.dataset.s === t.dataset.s) { if (sel) sel.className = ""; sel = t; t.className = "sel"; return; }
      const o = sel; sel = null;
      if (o.dataset.i === t.dataset.i) { [o, t].forEach(x => { x.className = "good"; x.disabled = true; }); mark(s.p[t.dataset.i][0], !miss.has(t.dataset.i)); if (!--left) { S.cur.n++; S.cur.ok++; save(); fb.hidden = false; foot(fb, "Continue", next, "<b>Świetnie!</b><p>All matched.</p>", "y"); } }
      else { miss.add(o.dataset.i); miss.add(t.dataset.i); [o, t].forEach(x => x.className = "bad"); setTimeout(() => [o, t].forEach(x => { if (!x.disabled && x !== sel) x.className = ""; }), 600); }
    };
  },
  build(s, st, fb) {
    st.innerHTML = `<p class="ask">Build the sentence</p><p class="cue">${esc(s.en)}</p><div class="line" lang="pl" aria-label="Your sentence"></div><div class="tiles" lang="pl"></div>`; wait(fb);
    const w = words(s.pl).map(x => /^[–—-]$/.test(x) ? x : x.replace(/[.,!?…„”]+$/g, "").replace(/^„/, "")).filter(x => bare(x)), line = st.querySelector(".line"), tiles = st.querySelector(".tiles");
    let order = shuffle(w.map((x, i) => i)); if (order.every((x, i) => x === i)) order.reverse();
    order.forEach(i => { const b = document.createElement("button"); b.type = "button"; b.className = "tile"; b.textContent = i || /^(Polsk|Warszaw|Gdań|Pan)/.test(w[i]) ? w[i] : w[i][0].toLowerCase() + w[i].slice(1); tiles.append(b);
      b.onclick = () => { (b.parentNode === line ? tiles : line).append(b); if (tiles.children.length) { fb.hidden = true; return; } fb.hidden = false;
        foot(fb, "Check", () => { const got = [...line.children].map(x => x.textContent.toLowerCase()).join(" "), ok = got === w.join(" ").toLowerCase(); [...line.children].forEach(x => x.disabled = true); judge(s, fb, ok || "near", ok ? esc(s.pl) : "Right words. The usual order: <b style=\"font-size:inherit\" lang=\"pl\">" + esc(s.pl) + "</b>", s.pl); }); }; });
  },
  aloud(s, st, fb) { st.innerHTML = `<p class="ask">Say it out loud</p><div class="mid">${spk(s.pl, "xl")}<p class="cue" lang="pl" style="text-align:center">${esc(s.pl)}</p><p>${esc(s.en)}</p><button type="button" class="alt" id="slow">Slower</button></div>`; $("#slow").onclick = () => say(s.pl, .65); say(s.pl); foot(fb, "I said it", next); }
};
function finish() {
  const C = S.cur, before = S.rounds, short = !C.id, P = $("#play");
  S.cur = null; S.days[today()] = (S.days[today()] || 0) + 1;
  if (!short) { S.done[C.id] = (S.done[C.id] || 0) + 1; S.rounds++; }
  save();
  chap = null;
  const u = UNITS[C.id], port = PORTS.find(p => p.at === S.rounds && !short), np = nextPort(S.rounds), left = np ? np.at - S.rounds : 0;
  P.innerHTML = `<div class="step end"><div id="scene2"></div><h1>${port ? "You reached " + port.n : short ? "Review done" : "Round finished"}</h1>
<p>${C.ok} of ${C.n} right.${np && !port ? " " + (left === 1 ? "One more round" : left + " more rounds") + " to " + np.n + "." : ""}</p>
${port ? `<div class="port row" style="text-align:left">${spk(port.pl)}<p><b lang="pl">${port.pl}</b><br>${port.en}</p></div>` : ""}
${u ? `<ul>${u.items.slice(0, 5).map(x => `<li><div><b lang="pl">${esc(x[0])}</b><br><span>${esc(x[1])}</span></div>${spk(x[0], "sm")}</li>`).join("")}</ul>` : ""}
<button type="button" class="big" id="homeb">Done for today</button><button type="button" class="alt" id="again">One more round</button></div>`;
  scene($("#scene2"), S.rounds, before); scrollTo(0, 0);
  $("#homeb").onclick = () => { if (location.hash) history.replaceState(null, "", location.pathname + location.search); home(); scrollTo(0, 0); };
  $("#again").onclick = () => { chap = null; begin(nextUnit(u ? trackOf(u) : S.track)); };
}
document.addEventListener("click", e => { const b = e.target.closest("[data-voice]"); if (b) say(b.dataset.voice); });
document.addEventListener("keydown", e => {
  if ($("#play").hidden || e.ctrlKey || e.metaKey || e.altKey) return;
  const b = document.querySelectorAll(".opts button:not(:disabled)")[+e.key - 1]; if (b) { e.preventDefault(); b.click(); }
});
let rs; addEventListener("resize", () => { clearTimeout(rs); rs = setTimeout(() => { if (!$("#home").hidden) scene($("#scene"), S.rounds); }, 150); });
/* index.html#practice-93 starts chapter 93 in the chosen length */
const m = location.hash.match(/^#practice-(\d+)$/);
if (m && UNITS["d" + m[1]]) { S.track = "lessons"; begin(UNITS["d" + m[1]]); } else home();
}
