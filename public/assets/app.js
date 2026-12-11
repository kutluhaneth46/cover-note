import { SAMPLES } from "./samples.js";

const $ = (s, el = document) => el.querySelector(s);
const $$ = (s, el = document) => [...el.querySelectorAll(s)];
const esc = (v) => String(v ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);

const KIND = {
  due: { label: "Due while I am away", short: "Due", icon: "fa-calendar-day" },
  routine: { label: "Check every day or week", short: "Routine", icon: "fa-sync-alt" },
  waiting: { label: "Waiting on someone", short: "Waiting", icon: "fa-hourglass-half" },
  careful: { label: "Do not touch", short: "Careful", icon: "fa-exclamation-triangle" },
  decision: { label: "Already decided", short: "Decided", icon: "fa-gavel" },
  contact: { label: "Who to ask", short: "Ask", icon: "fa-user-friends" },
  question: { label: "Answer before you leave", short: "Question", icon: "fa-question" },
};
const ORDER = ["due", "routine", "waiting", "careful", "decision", "contact"];

/* ---------- dates ---------- */
const pad = (n) => String(n).padStart(2, "0");
const localIso = (d = new Date()) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const parseIso = (s) => new Date(`${s}T12:00:00`);
const addDays = (iso, n) => { const d = parseIso(iso); d.setDate(d.getDate() + n); return localIso(d); };
const diff = (a, b) => Math.round((parseIso(b) - parseIso(a)) / 86400000);
const fmt = (iso, o = { weekday: "short", month: "short", day: "numeric" }) => parseIso(iso).toLocaleDateString("en-US", o);
const fmtLong = (iso) => fmt(iso, { weekday: "long", month: "long", day: "numeric" });
const fmtTime = (ts) => new Date(ts).toLocaleString("en-US", { month: "short", day: "numeric", hour: "2-digit", minute: "2-digit" });
const TODAY = localIso();

/* ---------- api ---------- */
async function api(path, opts = {}) {
  try {
    const res = await fetch(path, { headers: { "content-type": "application/json", ...(opts.headers || {}) }, ...opts });
    const ct = res.headers.get("content-type") || "";
    if (!ct.includes("json")) return { state: "unavailable", reason: `http_${res.status}` };
    return await res.json();
  } catch {
    return { state: "offline" };
  }
}

function mins(s) { const m = Math.ceil((s || 60) / 60); return m === 1 ? "1 minute" : `${m} minutes`; }

function explain(r) {
  switch (r.state) {
    case "too_short": return "Add a little more. At least 60 characters, so there is something to hand over.";
    case "too_long": return "That is more than 6,000 characters. Trim it to the parts your cover actually needs.";
    case "bad_dates": return "Pick both dates: your first day away and the day you are back.";
    case "dates_reversed": return "Your return date is before your first day away. Swap them and try again.";
    case "away_too_long": return "Cover Note plans up to 31 days away. Pick a shorter window.";
    case "rate_limited": return `You have written several handovers in the last hour. Try again in ${mins(r.retryAfter)}. The samples still open instantly.`;
    case "empty": return `The model answered, but none of its items could be matched word for word to your notes${r.struck ? `, so all ${r.struck} were struck` : ""}. Try notes with concrete tasks, names or dates.`;
    case "offline": return "Could not reach the server. Check your connection and try again.";
    case "no_draft": return "That draft has expired. Write the handover again, then create the link.";
    case "unavailable":
      if (r.reason === "daily_limit") return "The writer is paused for today to keep this free site inside its budget. The samples and saved handovers still work.";
      if (r.reason === "gateway_busy") return "The AI Gateway is busy right now. Nothing was saved. Try again in a minute.";
      return `The writer did not answer${r.reason ? ` (${String(r.reason).replace(/_/g, " ")})` : ""}. Nothing was saved. Try again in a minute.`;
    default: return "Something went wrong. Nothing was saved. Try again.";
  }
}

/* ---------- sidebar today box ---------- */
function setToday(sub, day = TODAY) {
  $(".today-label").textContent = day === TODAY ? "Today" : "Previewing";
  $("#today-date").textContent = fmtLong(day);
  if (sub) $("#today-sub").textContent = sub;
}

/* ---------- components ---------- */
function calendar(items, away, { tickable = false, today = TODAY } = {}) {
  const dated = items.filter((i) => i.due && !i.isQuestion);
  if (!dated.length) return `<div class="cal"><h4>Your time away</h4><p class="cal-note">None of the items has a date that your notes state clearly, so nothing is pinned to a day.</p></div>`;
  const last = addDays(away.until, -1);
  const before = dated.filter((i) => i.due < away.from);
  const after = dated.filter((i) => i.due > last);
  const days = [];
  for (let d = away.from; d <= last; d = addDays(d, 1)) days.push(d);
  if (!days.length) days.push(away.from);
  const pill = (i) => `<button type="button" class="cal-pill k-${i.kind}${i.done ? " done" : ""}" data-jump="${i.key}" title="${esc(i.title)}">${esc(i.title)}</button>`;
  const col = (label, num, list, cls = "") => `<div class="cal-day ${cls}"><span class="cal-dow">${label}</span><span class="cal-num">${num}</span>${list.map(pill).join("")}</div>`;
  let html = "";
  if (before.length) html += col("Before", "you go", before, "outside");
  for (const d of days) {
    const dow = parseIso(d).getDay();
    const cls = [dow === 0 || dow === 6 ? "weekend" : "", d === today ? "is-today" : ""].join(" ");
    html += col(fmt(d, { weekday: "short" }), `${fmt(d, { month: "short" })} ${parseIso(d).getDate()}`, dated.filter((i) => i.due === d), cls);
  }
  if (after.length) html += col("After", "you're back", after, "outside");
  const n = days.length;
  return `<div class="cal"><h4>Your ${n} ${n === 1 ? "day" : "days"} away, day by day</h4>
    <div class="cal-scroll" tabindex="0" role="region" aria-label="Calendar of items by day"><div class="cal-row">${html}</div></div>
    <p class="cal-note">Each coloured block is an item with a date taken from your notes. ${tickable ? "Ticked items fade out." : "Select one to jump to it."}</p></div>`;
}

function itemCard(i, { tickable }) {
  const meta = [];
  if (i.due) meta.push(`<span class="tag">${esc(fmt(i.due))}</span>`);
  if (i.owner) meta.push(`<span class="tag">${i.kind === "contact" ? "Ask" : i.kind === "waiting" ? "Waiting on" : "Owner"}: ${esc(i.owner)}</span>`);
  const tick = tickable
    ? `<button type="button" class="tick" data-tick="${i.idx}" aria-pressed="${i.done ? "true" : "false"}" aria-label="${i.done ? "Mark as not done" : "Mark as done"}: ${esc(i.title)}"></button>`
    : "";
  return `<li class="item k-${i.kind}${i.done ? " is-done" : ""}" id="item-${i.key}">
    <div class="item-top">${tick}<h5>${esc(i.title)}</h5></div>
    ${meta.length ? `<div class="meta">${meta.join("")}</div>` : ""}
    ${i.detail ? `<p>${esc(i.detail)}</p>` : ""}
    <button type="button" class="quote" data-show="${i.key}"><span class="q-src">From your notes, line ${lineOf(i.start)}:</span> ${esc(i.quote)}</button>
    ${tickable && i.done && i.doneAt ? `<span class="done-at">Done ${esc(fmtTime(i.doneAt))}</span>` : ""}
  </li>`;
}

function groups(items, { tickable = false } = {}) {
  return ORDER.map((k) => {
    const list = items.filter((i) => i.kind === k && !i.isQuestion);
    if (!list.length) return "";
    return `<div class="group k-${k}"><h4 class="group-title"><span class="diamond"><span class="icon solid ${KIND[k].icon}" aria-hidden="true"></span></span>${KIND[k].label} <span class="count">${list.length}</span></h4>
      <ul class="items">${list.map((i) => itemCard(i, { tickable })).join("")}</ul></div>`;
  }).join("");
}

function questionsBox(qs, who, { tickable = false } = {}) {
  if (!qs.length) return "";
  const title = who ? `Questions ${esc(who)} should answer before leaving` : "Answer these before you log off";
  return `<div class="questions k-question"><h4>${title}</h4><p>Gaps the model found in the notes. Each one quotes the line that raised it.</p><ol>${qs
    .map((q) => `<li id="item-${q.key}">${tickable ? `<button type="button" class="tick" data-tick="${q.idx}" aria-pressed="${q.done ? "true" : "false"}" aria-label="${q.done ? "Mark as open" : "Mark as answered"}: ${esc(q.title)}"></button> ` : ""}${esc(q.title)}<button type="button" class="quote" data-show="${q.key}"><span class="q-src">From your notes, line ${lineOf(q.start)}:</span> ${esc(q.quote)}</button></li>`)
    .join("")}</ol></div>`;
}

function notesPanel(notes, items) {
  const ranges = items.map((i) => ({ s: i.start, e: i.end, key: i.key, kind: i.isQuestion ? "question" : i.kind })).filter((r) => r.e > r.s).sort((a, b) => a.s - b.s);
  let out = "";
  let at = 0;
  for (const r of ranges) {
    if (r.s < at) continue; // overlapping quote: the first one keeps the highlight
    out += esc(notes.slice(at, r.s));
    out += `<mark class="k-${r.kind}" data-mark="${r.key}" data-jump="${r.key}">${esc(notes.slice(r.s, r.e))}</mark>`;
    at = r.e;
  }
  out += esc(notes.slice(at));
  return `<div class="notes-panel"><h4>Your notes, with every quoted line highlighted</h4><div class="notes-text" tabindex="0" role="region" aria-label="Original notes">${out}</div></div>`;
}

function struckBox(struck) {
  if (!struck?.length) return "";
  const why = { quote_not_found: "quote not found in your notes", quote_too_short: "quote too short to prove anything", bad_kind: "unknown kind", duplicate: "same line used twice", over_limit: "over the item limit" };
  return `<div class="struck"><h4>Struck by the server: ${struck.length}</h4><p>These came back from the model but could not be proven from your notes, so your cover never sees them.</p><ul>${struck
    .slice(0, 12)
    .map((s) => `<li><del>${esc(s.title)}</del> · ${esc(why[s.reason] || s.reason)}</li>`)
    .join("")}</ul></div>`;
}

function wireInteractions(root) {
  root.addEventListener("click", (e) => {
    const jump = e.target.closest("[data-jump]");
    const show = e.target.closest("[data-show]");
    if (jump) {
      const card = document.getElementById(`item-${jump.dataset.jump}`);
      if (card) {
        card.scrollIntoView({ behavior: "smooth", block: "center" });
        card.classList.add("flash");
        setTimeout(() => card.classList.remove("flash"), 1400);
        const btn = card.querySelector(".tick, .quote");
        btn?.focus({ preventScroll: true });
      }
    } else if (show) {
      const mark = root.querySelector(`[data-mark="${show.dataset.show}"]`);
      if (mark) {
        $$("mark.active", root).forEach((m) => m.classList.remove("active"));
        mark.classList.add("active");
        const box = mark.closest(".notes-text");
        box.scrollIntoView({ behavior: "smooth", block: "nearest" });
        box.scrollTop = Math.max(0, mark.offsetTop - box.offsetTop - 40);
      }
    }
  });
}

function keyed(draft) {
  const items = draft.items.map((i, n) => ({ ...i, idx: n, key: `d${n}` }));
  const qs = draft.questions.map((q, n) => ({ ...q, title: q.text, idx: items.length + n, key: `q${n}`, isQuestion: true }));
  return { items, qs };
}

/* ---------- landing: composer ---------- */
const form = $("#composer");
const statusEl = $("#status");
let lastInput = null;
let previewDay = null;
let currentNotes = "";
const lineOf = (start) => currentNotes.slice(0, start).split("\n").length;

function setStatus(text, cls = "") {
  statusEl.hidden = !text;
  statusEl.className = `status ${cls}`;
  statusEl.textContent = text || "";
}

function loadSample(id) {
  const s = SAMPLES.find((x) => x.id === id);
  if (!s) return null;
  form.fromLabel.value = s.fromLabel;
  form.coverLabel.value = s.coverLabel;
  form.awayFrom.value = s.awayFrom;
  form.awayUntil.value = s.awayUntil;
  form.notes.value = s.notes;
  updateCount();
  $$("[data-sample]").forEach((b) => b.setAttribute("aria-pressed", String(b.dataset.sample === id)));
  return s;
}

function updateCount() {
  const n = form.notes.value.length;
  $("#count").textContent = n.toLocaleString("en-US");
  $("#notes-help").classList.toggle("over", n > 6000);
}

function defaultDates() {
  // Default to the coming holiday break.
  const from = TODAY > "2026-12-24" ? addDays(TODAY, 1) : "2026-12-24";
  form.awayFrom.value = from;
  form.awayUntil.value = addDays(from, 12);
}

async function writeHandover() {
  const input = {
    notes: form.notes.value.trim(),
    awayFrom: form.awayFrom.value,
    awayUntil: form.awayUntil.value,
    fromLabel: form.fromLabel.value.trim(),
    coverLabel: form.coverLabel.value.trim(),
  };
  if (input.notes.length < 60) return setStatus(explain({ state: "too_short" }), "is-error");
  if (input.notes.length > 6000) return setStatus(explain({ state: "too_long" }), "is-error");
  if (!input.awayFrom || !input.awayUntil) return setStatus(explain({ state: "bad_dates" }), "is-error");
  if (input.awayUntil < input.awayFrom) return setStatus(explain({ state: "dates_reversed" }), "is-error");

  const go = $("#go");
  go.disabled = true;
  setStatus("Writing your handover and checking every quote against your notes. This takes about 5 to 15 seconds.", "is-busy");
  const t0 = performance.now();
  const r = await api("/api/draft", { method: "POST", body: JSON.stringify(input) });
  go.disabled = false;
  if (r.state !== "ok") {
    $("#result").hidden = true;
    return setStatus(explain(r), "is-error");
  }
  setStatus("");
  lastInput = input;
  renderDraft(r, input, Math.round(performance.now() - t0));
}

function renderDraft(r, input, ms) {
  const { draft } = r;
  const { items, qs } = keyed(draft);
  currentNotes = input.notes;
  const checked = items.length + qs.length + draft.struck.length;
  const away = { from: input.awayFrom, until: input.awayUntil };
  const facts = [
    `<li class="good">${items.length + qs.length} of ${checked} items proven by a quote</li>`,
    draft.struck.length ? `<li class="warn">${draft.struck.length} struck</li>` : `<li class="good">0 struck</li>`,
    draft.datesDropped ? `<li class="warn">${draft.datesDropped} unsupported ${draft.datesDropped === 1 ? "date" : "dates"} removed</li>` : "",
    `<li class="info">${r.cached ? "From cache, no model call" : `Written by ${esc(r.model)} via Netlify AI Gateway`} · ${(ms / 1000).toFixed(1)}s</li>`,
  ].join("");
  const who = input.coverLabel || "your cover";
  $("#result-body").innerHTML = `
    <div class="result-head"><div><h3>${esc(draft.headline)}</h3>
    <p>${esc(input.fromLabel || "You")} away ${esc(fmt(away.from))}, back ${esc(fmt(away.until))}. Covered by ${esc(input.coverLabel || "a colleague")}.</p></div></div>
    <ul class="facts">${facts}</ul>
    <div class="share-box"><h4>Give ${esc(who)} one link for the whole break</h4>
      <p>A cover link opens to today's view every morning: what is due, what is overdue and what to check. Ticks are saved, so you can read what happened when you are back.</p>
      <ul class="actions"><li><button type="button" class="button primary" id="share">Create the cover link</button></li></ul>
      <p class="help" id="share-status" role="status" aria-live="polite"></p></div>
    ${calendar(items, away)}
    ${questionsBox(qs)}
    ${groups(items)}
    ${struckBox(draft.struck)}
    ${notesPanel(input.notes, [...items, ...qs])}`;
  const section = $("#result");
  section.hidden = false;
  section.scrollIntoView({ behavior: "smooth", block: "start" });
  $("#share").addEventListener("click", share);
}

async function share() {
  if (!lastInput) return;
  const btn = $("#share");
  const st = $("#share-status");
  btn.disabled = true;
  st.textContent = "Saving the handover to Netlify Database…";
  const r = await api("/api/handovers", { method: "POST", body: JSON.stringify(lastInput) });
  btn.disabled = false;
  if (r.state !== "ok") { st.textContent = explain(r); return; }
  try { localStorage.setItem(`cover-note:${r.id}`, r.ownerKey); } catch {}
  history.pushState({}, "", `/h/${r.id}`);
  route();
}

/* ---------- shared handover view ---------- */
async function showHandover(id) {
  $("#landing").hidden = true;
  const view = $("#handover");
  view.hidden = false;
  view.innerHTML = `<div class="hv-head"><p class="status is-busy">Opening the handover…</p></div>`;
  const r = await api(`/api/handovers/${encodeURIComponent(id)}?view=1`);
  if (r.state !== "ok") {
    document.title = "Handover not found · Cover Note";
    view.innerHTML = `<div class="lost"><h1>This handover is not here.</h1><p>${r.state === "missing" ? "The link is wrong, it was deleted, or it expired. Handovers are removed 45 days after the return date." : esc(explain(r))}</p><ul class="actions"><li><a class="button primary big" href="/">Write a handover</a></li></ul></div>`;
    return;
  }
  renderHandover(r.handover);
}

function readLocal(id) {
  try { return JSON.parse(localStorage.getItem(`cover-note:ticks:${id}`) || "{}") || {}; } catch { return {}; }
}

/** Example links are shared by everyone, so their ticks live only in this browser. */
function applyLocalTicks(h) {
  if (!h.featured) return h;
  const local = readLocal(h.id);
  const events = [];
  const items = h.items.map((i) => {
    const t = local[i.idx];
    if (!t) return { ...i, done: false, doneAt: null };
    if (t.done) events.push({ idx: i.idx, action: "done", at: t.at, title: i.title });
    return { ...i, done: !!t.done, doneAt: t.done ? t.at : null };
  });
  events.sort((a, b) => String(b.at).localeCompare(String(a.at)));
  return { ...h, items, events };
}

function renderHandover(raw) {
  const h = applyLocalTicks(raw);
  const T = previewDay && previewDay >= addDays(h.away.from, -1) && previewDay <= h.away.until ? previewDay : TODAY;
  const view = $("#handover");
  const items = h.items.filter((i) => !i.isQuestion).map((i) => ({ ...i, key: `h${i.idx}` }));
  const qs = h.items.filter((i) => i.isQuestion).map((i) => ({ ...i, key: `h${i.idx}` }));
  currentNotes = h.notes;
  const from = h.from || "Your colleague";
  const cover = h.cover;
  document.title = `${cover ? `${cover}'s` : "A"} handover from ${from} · Cover Note`;

  const total = items.length;
  const done = items.filter((i) => i.done).length;
  const pct = total ? Math.round((done / total) * 100) : 0;
  const lastDay = addDays(h.away.until, -1);
  const away = diff(h.away.from, h.away.until);
  let phase;
  if (T < h.away.from) phase = `${from} leaves in ${diff(T, h.away.from)} ${diff(T, h.away.from) === 1 ? "day" : "days"}.`;
  else if (T > lastDay) phase = `${from} is back. Here is what happened.`;
  else phase = `Day ${diff(h.away.from, T) + 1} of ${away}.`;
  setToday(phase, T);

  const open = (i) => !i.done;
  const dueToday = items.filter((i) => i.due === T && open(i));
  const overdue = items.filter((i) => i.due && i.due < T && open(i) && T >= h.away.from && i.kind !== "waiting");
  const soon = items.filter((i) => i.due && i.due > T && diff(T, i.due) <= 3 && open(i));
  const routines = items.filter((i) => i.kind === "routine");
  const li = (i) => `<li><a href="#item-${i.key}" data-jump="${i.key}">${esc(i.title)}</a>${i.due && i.due !== T ? ` · ${esc(fmt(i.due))}` : ""}</li>`;
  const list = (arr, none) => (arr.length ? `<ul>${arr.map(li).join("")}</ul>` : `<p class="none">${none}</p>`);

  let morning;
  if (T > lastDay) {
    const doneList = items.filter((i) => i.done);
    const still = items.filter(open);
    morning = `<div class="morning">
      <div class="morning-card k-routine"><h4>Done while you were away</h4>${list(doneList, "Nothing was ticked.")}</div>
      <div class="morning-card k-careful"><h4>Still open</h4>${list(still, "Everything is done.")}</div></div>`;
  } else if (T < h.away.from) {
    const firstWeek = items.filter((i) => i.due && i.due <= addDays(h.away.from, 6) && open(i));
    morning = `<div class="morning">
      <div class="morning-card k-due"><h4>First week from ${esc(fmt(h.away.from))}</h4>${list(firstWeek, "Nothing is dated in the first week.")}</div>
      <div class="morning-card k-routine"><h4>Every morning</h4>${list(routines, "No routines in these notes.")}</div>
      <div class="morning-card k-waiting"><h4>Waiting on someone</h4>${list(items.filter((i) => i.kind === "waiting"), "Nobody to wait on.")}</div>
      <div class="morning-card k-careful"><h4>Do not touch</h4>${list(items.filter((i) => i.kind === "careful"), "Nothing flagged as fragile.")}</div></div>`;
  } else {
    morning = `<div class="morning">
      <div class="morning-card k-due"><h4>Due today · ${esc(fmt(T))}</h4>${list(dueToday, "Nothing is due today.")}</div>
      <div class="morning-card k-careful"><h4>Overdue</h4>${list(overdue, "Nothing is overdue.")}</div>
      <div class="morning-card k-waiting"><h4>Next three days</h4>${list(soon, "Nothing in the next three days.")}</div>
      <div class="morning-card k-routine"><h4>Every morning</h4>${list(routines, "No routines in these notes.")}</div></div>`;
  }

  const ownerKey = (() => { try { return localStorage.getItem(`cover-note:${h.id}`); } catch { return null; } })();
  const log = h.events.length
    ? `<ul class="log">${h.events.map((e) => `<li><time datetime="${esc(e.at)}">${esc(fmtTime(e.at))}</time><span>${e.action === "done" ? "Done" : "Reopened"}: ${esc(e.title)}</span></li>`).join("")}</ul>`
    : `<p>No ticks yet. Every tick is saved with its time, so ${esc(from)} can read this list on the way back.</p>`;

  view.innerHTML = `
    <div class="hv-head">
      <p class="hv-sub">Cover Note · away ${esc(fmt(h.away.from))}, back ${esc(fmt(h.away.until))}</p>
      <h1>${T > lastDay ? `Welcome back, ${esc(from)}.` : cover ? `Good morning, ${esc(cover)}.` : "Good morning."}<br>${T > lastDay ? "Here is what happened." : `Here is ${esc(from)}'s handover.`}</h1>
      <p class="hv-headline">${esc(h.headline || "")}</p>
      <div class="progress"><div class="progress-bar" role="progressbar" aria-label="Items done" aria-valuemin="0" aria-valuemax="${total}" aria-valuenow="${done}"><span style="width:${pct}%"></span></div>
      <span class="progress-label" id="progress-label">${done} of ${total} done</span></div>
      <ul class="actions"><li><button type="button" class="button primary" id="copy-link">Copy this link</button></li><li><a class="button" href="/">Write your own</a></li></ul>
      <p class="help" id="copy-status" role="status" aria-live="polite"></p>
    </div>
    <div class="preview-day"><label for="preview-day">Preview any morning of the break</label>
      <select id="preview-day">${(() => { const opts = [`<option value="">Today, ${esc(fmt(TODAY))}</option>`]; for (let d = addDays(h.away.from, -1); d <= h.away.until; d = addDays(d, 1)) opts.push(`<option value="${d}"${d === previewDay ? " selected" : ""}>${esc(fmtLong(d))}</option>`); return opts.join(""); })()}</select>
      ${T !== TODAY ? `<p class="help">Showing the page as it will look on ${esc(fmtLong(T))}. Ticks are real.</p>` : ""}</div>
    ${morning}
    ${calendar(items, h.away, { tickable: true, today: T })}
    ${groups(items, { tickable: true })}
    ${questionsBox(qs, h.from, { tickable: true })}
    <h4>What happened so far</h4>${log}
    ${notesPanel(h.notes, [...items, ...qs])}
    <div class="owner-box">
      <p class="help">${h.featured ? "This is an example handover. Your ticks on it are saved only in your own browser, so the example stays clean for the next visitor." : "Anyone with this link can read it and tick items."} It was opened ${h.views} ${h.views === 1 ? "time" : "times"} and is removed on ${esc(fmt(h.expiresAt.slice(0, 10), { month: "long", day: "numeric", year: "numeric" }))}.</p>
      ${ownerKey ? `<ul class="actions"><li><button type="button" class="button" id="delete">Delete this handover</button></li></ul>` : ""}
    </div>`;

  $("#preview-day").addEventListener("change", (e) => { previewDay = e.target.value || null; const y = scrollY; renderHandover(h); scrollTo(0, y); $("#preview-day").focus(); });
  $("#copy-link").addEventListener("click", async () => {
    try { await navigator.clipboard.writeText(location.href); $("#copy-status").textContent = "Link copied. Send it to your cover."; }
    catch { $("#copy-status").textContent = `Copy this link: ${location.href}`; }
  });
  $("#delete")?.addEventListener("click", async () => {
    if (!confirm("Delete this handover for everyone? This cannot be undone.")) return;
    const r = await api(`/api/handovers/${h.id}`, { method: "DELETE", headers: { "x-owner-key": ownerKey } });
    if (r.state === "deleted") { try { localStorage.removeItem(`cover-note:${h.id}`); } catch {} history.replaceState({}, "", "/"); location.reload(); }
    else $("#copy-status").textContent = "Could not delete it. Only the browser that created the link can delete it.";
  });
  view.querySelectorAll("[data-tick]").forEach((b) => b.addEventListener("click", () => tick(h, Number(b.dataset.tick), b)));
}

async function tick(h, idx, btn) {
  const item = h.items.find((i) => i.idx === idx);
  if (!item) return;
  const want = !item.done;
  if (h.featured) {
    const local = readLocal(h.id);
    local[idx] = { done: want, at: new Date().toISOString() };
    try { localStorage.setItem(`cover-note:ticks:${h.id}`, JSON.stringify(local)); } catch {}
    const y = scrollY;
    renderHandover(h);
    scrollTo(0, y);
    $(`[data-tick="${idx}"]`)?.focus({ preventScroll: true });
    return;
  }
  btn.disabled = true;
  const r = await api(`/api/handovers/${h.id}`, { method: "POST", body: JSON.stringify({ idx, done: want }) });
  btn.disabled = false;
  if (r.state !== "ok") {
    $("#copy-status").textContent = r.state === "example" ? "This is an example link. Reload the page to tick items in your own browser." : r.state === "rate_limited" ? `Too many ticks in a short time. Try again in ${mins(r.retryAfter)}.` : "That tick was not saved. Check your connection and try again.";
    return;
  }
  const fresh = await api(`/api/handovers/${h.id}`);
  if (fresh.state === "ok") {
    const y = scrollY;
    renderHandover(fresh.handover);
    scrollTo(0, y);
    $(`[data-tick="${idx}"]`)?.focus({ preventScroll: true });
  }
}

/* ---------- routing ---------- */
function route() {
  const m = location.pathname.match(/^\/h\/([a-z2-9]{10})\/?$/);
  if (m) return showHandover(m[1]);
  if (location.pathname.startsWith("/h/")) {
    $("#landing").hidden = true;
    $("#handover").hidden = false;
    $("#handover").innerHTML = `<div class="lost"><h1>This handover is not here.</h1><p>The link looks incomplete. Check that you copied all of it.</p><ul class="actions"><li><a class="button primary big" href="/">Write a handover</a></li></ul></div>`;
    return;
  }
  $("#handover").hidden = true;
  $("#landing").hidden = false;
  setToday(TODAY <= "2026-12-24" ? `${diff(TODAY, "2026-12-24")} days to Christmas Eve. Hand over before you go.` : "Hand over before your next day off.");
}

/* ---------- live examples ---------- */
async function loadFeatured() {
  const r = await api("/api/featured");
  const list = r.state === "ok" ? r.handovers : [];
  if (!list.length) return;
  const first = list[0];
  const live = $("#live-example");
  live.innerHTML = `<a class="button big" href="/h/${esc(first.id)}">Open a live cover link</a>`;
  live.hidden = false;
  $("#live-list").innerHTML = list.map((h) => `<li><a href="/h/${esc(h.id)}">${esc(h.cover || "Cover")} covering ${esc(h.from || "a colleague")}</a><span>${(() => { const n = Object.values(readLocal(h.id)).filter((t) => t && t.done).length; return n ? `${n} of ${h.total} done by you` : `${h.total} items`; })()}</span></li>`).join("");
  $("#live-box").hidden = false;
}

/* ---------- init ---------- */
function init() {
  $("#sample-buttons").innerHTML = SAMPLES.map((s) => `<button type="button" class="chip-btn" data-sample="${s.id}" aria-pressed="false">${esc(s.tab)}</button>`).join(" ");
  $("#menu-samples").innerHTML = SAMPLES.map((s) => `<li><a href="/#write" data-run-sample="${s.id}">${esc(s.tab)} · ${esc(s.fromLabel)} to ${esc(s.coverLabel)}</a></li>`).join("");
  defaultDates();
  form.notes.addEventListener("input", updateCount);
  form.addEventListener("submit", (e) => { e.preventDefault(); writeHandover(); });
  form.addEventListener("reset", () => setTimeout(() => { defaultDates(); updateCount(); setStatus(""); $$("[data-sample]").forEach((b) => b.setAttribute("aria-pressed", "false")); }));
  document.addEventListener("click", (e) => {
    const s = e.target.closest("[data-sample]");
    const run = e.target.closest("[data-run-sample]");
    if (s) loadSample(s.dataset.sample);
    if (run) {
      e.preventDefault();
      if (location.pathname !== "/") { history.pushState({}, "", "/"); route(); }
      loadSample(run.dataset.runSample);
      $("#write").scrollIntoView({ behavior: "smooth" });
      writeHandover();
    }
  });
  // Editorial's sidebar submenu opener, made keyboard friendly.
  $$(".opener").forEach((o) => o.addEventListener("keydown", (e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); o.click(); o.setAttribute("aria-expanded", String(o.classList.contains("active"))); } }));
  $$(".opener").forEach((o) => o.addEventListener("click", () => setTimeout(() => o.setAttribute("aria-expanded", String(o.classList.contains("active"))))));
  wireInteractions($("#result-body"));
  wireInteractions($("#handover"));
  addEventListener("popstate", route);
  setToday();
  route();
  loadFeatured();
}

/* ---------- Phone menu button: keep it in the page flow so it scrolls away and never covers text ---------- */
function placeMenuToggle() {
  const toggle = document.querySelector("#sidebar > .toggle");
  const header = $("#header");
  if (!toggle || !header) return;
  const narrow = matchMedia("(max-width: 1280px)").matches;
  if (narrow && toggle.parentElement !== header) {
    header.appendChild(toggle);
    toggle.classList.add("in-header");
    toggle.setAttribute("aria-label", "Open the menu");
  } else if (!narrow && toggle.parentElement !== $("#sidebar")) {
    $("#sidebar").appendChild(toggle);
    toggle.classList.remove("in-header");
  }
}
function watchMenuToggle() {
  const start = () => {
    if (!document.querySelector("#sidebar > .toggle") && !document.querySelector("#header > .toggle")) return false;
    placeMenuToggle();
    addEventListener("resize", placeMenuToggle);
    return true;
  };
  if (!start()) {
    const mo = new MutationObserver(() => { if (start()) mo.disconnect(); });
    mo.observe(document.documentElement, { childList: true, subtree: true });
  }
}

/* ---------- Netlify badge: dock it in the page footer so it never covers content ---------- */
function dockBadge() {
  const slot = $("#badge-slot");
  const place = (frame) => {
    const r = slot.getBoundingClientRect();
    if (!r.width) return;
    frame.classList.add("is-docked");
    frame.style.setProperty("top", `${Math.round(r.top + scrollY + (r.height - frame.offsetHeight) / 2)}px`, "important");
    frame.style.setProperty("left", `${Math.round(r.left + scrollX)}px`, "important");
  };
  const watch = () => {
    const frame = document.getElementById("nl-badge-frame");
    if (!frame) return false;
    const update = () => place(frame);
    addEventListener("resize", update);
    new ResizeObserver(update).observe(document.body);
    new ResizeObserver(update).observe(frame);
    update();
    return true;
  };
  if (!watch()) {
    const mo = new MutationObserver(() => { if (watch()) mo.disconnect(); });
    mo.observe(document.documentElement, { childList: true, subtree: true });
  }
}

init();
dockBadge();
watchMenuToggle();
