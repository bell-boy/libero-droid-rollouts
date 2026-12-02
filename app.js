"use strict";

const FPS = 15;
const $ = (id) => document.getElementById(id);
const pct = (x) => `${+(x * 100).toFixed(1)}%`;
const store = {
  get(k, d) { try { const v = localStorage.getItem(k); return v === null ? d : JSON.parse(v); } catch { return d; } },
  set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch {} },
};

let DATA, MODELS;
const state = {
  suite: "all",
  query: "",
  anySuccess: false,
  task: null,      // task object
  trial: 0,
  hidden: new Set(store.get("hidden", [])),
  view: null,      // "videos" | "stats"
  metric: store.get("metric", "sr"),
};

// ---------- playback clock ----------
const clock = { t: 0, playing: false, last: 0, rate: 2, loop: true, tiles: [] };

function maxDuration() {
  let m = 0;
  for (const tl of clock.tiles) m = Math.max(m, tl.duration());
  return m || 1;
}

function syncVideos(force) {
  for (const tl of clock.tiles) {
    const v = tl.video;
    if (!v) continue;
    const dur = tl.duration();
    const target = Math.min(clock.t, Math.max(dur - 0.02, 0));
    const ended = clock.t >= dur - 0.02;
    tl.wrap.classList.toggle("ended", ended && clock.t > 0);
    if (clock.playing && !ended) {
      if (v.playbackRate !== clock.rate) v.playbackRate = clock.rate;
      if (Math.abs(v.currentTime - target) > 0.25 * clock.rate || force) v.currentTime = target;
      if (v.paused && v.readyState >= 2) v.play().catch(() => {});
    } else {
      if (!v.paused) v.pause();
      if (force || Math.abs(v.currentTime - target) > 0.04) v.currentTime = target;
    }
  }
}

function renderClock() {
  const md = maxDuration();
  $("scrub").value = Math.round((clock.t / md) * 1000);
  $("clock").textContent = `step ${Math.round(clock.t * FPS)} / ${Math.round(md * FPS)}`;
  $("play").textContent = clock.playing ? "❚❚ Pause" : "▶ Play";
}

function tick(now) {
  if (clock.playing) {
    const dt = Math.min((now - clock.last) / 1000, 0.1);
    clock.t += dt * clock.rate;
    const md = maxDuration();
    if (clock.t >= md) {
      if (clock.loop) { clock.t = 0; syncVideos(true); }
      else { clock.t = md; setPlaying(false); }
    }
    syncVideos(false);
    renderClock();
  }
  clock.last = now;
  requestAnimationFrame(tick);
}

function setPlaying(p) {
  clock.playing = p;
  if (p && clock.t >= maxDuration() - 0.02) clock.t = 0;
  syncVideos(true);
  renderClock();
}

function seek(t) {
  clock.t = Math.max(0, Math.min(t, maxDuration()));
  syncVideos(true);
  renderClock();
}

// ---------- header ----------
function renderModels() {
  const el = $("models");
  el.innerHTML = "";
  for (const m of MODELS) {
    let n = 0, s = 0, tp = 0;
    for (const t of DATA.tasks) for (const r of t.runs[m.id] || []) { n++; s += r.success; tp += r.tp; }
    const b = document.createElement("button");
    b.className = "model" + (state.hidden.has(m.id) ? " off" : "");
    b.title = `${m.label} (${m.detail}). Click to show or hide.`;
    b.innerHTML = `<span class="sw" style="background:${m.color}"></span>
      <span class="name">${m.label}</span>
      <span class="stats">SR <b>${pct(s / n)}</b> · TP <b>${pct(tp / n)}</b> · ${s}/${n}</span>`;
    b.onclick = () => {
      state.hidden.has(m.id) ? state.hidden.delete(m.id) : state.hidden.add(m.id);
      if (state.hidden.size === MODELS.length) state.hidden.delete(m.id);
      store.set("hidden", [...state.hidden]);
      renderModels(); renderTasks();
      if (state.view === "stats") renderStats(); else renderTask();
    };
    el.appendChild(b);
  }
}

// ---------- sidebar ----------
function dotsHTML(task, trial) {
  return `<span class="dots">${MODELS.filter((m) => !state.hidden.has(m.id)).map((m) => {
    const runs = (task.runs[m.id] || []).filter((r) => trial === undefined || r.trial === trial);
    return `<span class="m" title="${m.label}: ${runs.filter((r) => r.success).length}/${runs.length} success">${
      runs.map((r) => `<i style="${r.success ? `background:${m.color}` : ""}"></i>`).join("")}</span>`;
  }).join("")}</span>`;
}

function visibleTasks() {
  const q = state.query.trim().toLowerCase();
  return DATA.tasks.filter((t) =>
    (state.suite === "all" || t.suite === state.suite) &&
    (!q || t.prompt.toLowerCase().includes(q)) &&
    (!state.anySuccess || MODELS.some((m) => !state.hidden.has(m.id) && (t.runs[m.id] || []).some((r) => r.success))));
}

function renderSuites() {
  const el = $("suites");
  el.innerHTML = "";
  for (const s of [{ id: "all", label: "All" }, ...DATA.suites]) {
    const b = document.createElement("button");
    b.textContent = s.label;
    b.className = state.suite === s.id ? "on" : "";
    b.onclick = () => { state.suite = s.id; renderSuites(); renderTasks(); };
    el.appendChild(b);
  }
}

function renderTasks() {
  const el = $("tasks");
  el.innerHTML = "";
  let lastSuite = null;
  const list = visibleTasks();
  if (!list.length) el.innerHTML = `<li class="suite-h">No tasks match.</li>`;
  for (const t of list) {
    if (t.suite !== lastSuite) {
      lastSuite = t.suite;
      const h = document.createElement("li");
      h.className = "suite-h";
      h.textContent = DATA.suites.find((s) => s.id === t.suite).label;
      el.appendChild(h);
    }
    const li = document.createElement("li");
    li.className = t === state.task ? "on" : "";
    li.innerHTML = `<span class="tp"><small>${t.task_id}</small>${t.prompt}</span>${dotsHTML(t)}`;
    li.onclick = () => selectTask(t, state.trial);
    el.appendChild(li);
  }
  // Scroll only the list, never the page.
  const on = el.querySelector("li.on");
  if (on) {
    const top = on.offsetTop - el.offsetTop, bottom = top + on.offsetHeight;
    if (top < el.scrollTop) el.scrollTop = top - 30;
    else if (bottom > el.scrollTop + el.clientHeight) el.scrollTop = bottom - el.clientHeight + 8;
  }
}

// ---------- main ----------
function selectTask(task, trial) {
  state.task = task;
  state.trial = trial;
  const hash = `#${task.suite}/${task.task_id}/${trial}`;
  history.replaceState(null, "", hash);
  $("tabVideos").setAttribute("href", hash);
  renderTasks();
  renderTask();
}

function renderTask() {
  const t = state.task;
  $("suiteLabel").textContent = DATA.suites.find((s) => s.id === t.suite).label;
  $("taskId").textContent = t.task_id;
  $("prompt").textContent = t.prompt;
  document.title = `${t.prompt} · LIBERO-Droid Rollouts`;

  const trials = $("trials");
  trials.innerHTML = "";
  const nTrials = Math.max(...MODELS.map((m) => (t.runs[m.id] || []).length));
  for (let i = 0; i < nTrials; i++) {
    const b = document.createElement("button");
    b.className = "trial" + (i === state.trial ? " on" : "");
    b.innerHTML = `<span class="lbl">Trial ${i + 1}</span>${dotsHTML(t, i)}`;
    b.onclick = () => selectTask(t, i);
    trials.appendChild(b);
  }

  const wasPlaying = clock.playing;
  for (const tl of clock.tiles) tl.video?.removeAttribute("src");
  clock.tiles = [];
  clock.t = 0;
  const grid = $("grid");
  grid.innerHTML = "";
  for (const m of MODELS) {
    if (state.hidden.has(m.id)) continue;
    const r = (t.runs[m.id] || []).find((x) => x.trial === state.trial);
    const tile = document.createElement("article");
    tile.className = "tile";
    tile.style.setProperty("--c", m.color);
    if (!r) {
      tile.innerHTML = `<div class="bar"><span class="name">${m.label}</span></div><div class="vid"><div class="na">No episode</div></div>`;
      grid.appendChild(tile);
      continue;
    }
    const ms = Object.entries(r.milestones).map(([k, v]) => `<span class="${v >= 1 ? "hit" : ""}">${k.replace(/_\d+\b/g, "").replace(/_/g, " ")}</span>`).join("");
    tile.innerHTML = `<div class="bar">
        <span class="name">${m.label}</span>
        <span class="num">TP ${pct(r.tp)} · ${r.steps} steps</span>
        <span class="badge ${r.success ? "ok" : "bad"}">${r.success ? "SUCCESS" : "FAIL"}</span>
      </div>
      <div class="vid">${r.video
        ? `<video muted playsinline preload="auto" src="${r.video}"></video><span class="done">ended</span>`
        : `<div class="na">Video unavailable (file was truncated during the run)</div>`}</div>
      <div class="ms">${ms}</div>`;
    grid.appendChild(tile);
    const video = tile.querySelector("video");
    const tl = {
      video, wrap: tile.querySelector(".vid"),
      duration: () => (video && isFinite(video.duration) && video.duration > 0 ? video.duration : r.steps / FPS),
    };
    if (video) {
      video.addEventListener("loadedmetadata", () => { syncVideos(true); renderClock(); });
      video.addEventListener("click", () => setPlaying(!clock.playing));
    }
    clock.tiles.push(tl);
  }
  setPlaying(wasPlaying);
}

// ---------- input ----------
function bindControls() {
  $("play").onclick = () => setPlaying(!clock.playing);
  $("restart").onclick = () => seek(0);
  $("scrub").oninput = (e) => seek((e.target.value / 1000) * maxDuration());
  $("rate").value = String(store.get("rate", 2));
  clock.rate = Number($("rate").value);
  $("rate").onchange = (e) => { clock.rate = Number(e.target.value); store.set("rate", clock.rate); syncVideos(true); };
  $("loop").onchange = (e) => { clock.loop = e.target.checked; };
  $("search").oninput = (e) => { state.query = e.target.value; renderTasks(); };
  $("anySuccess").onchange = (e) => { state.anySuccess = e.target.checked; renderTasks(); };

  document.addEventListener("keydown", (e) => {
    if (state.view !== "videos" || e.target.matches("input[type=search], select") || e.metaKey || e.ctrlKey || e.altKey) return;
    const list = visibleTasks();
    const idx = list.indexOf(state.task);
    const nTrials = Math.max(...MODELS.map((m) => (state.task.runs[m.id] || []).length));
    switch (e.key) {
      case " ": e.preventDefault(); setPlaying(!clock.playing); break;
      case "ArrowRight": e.preventDefault(); setPlaying(false); seek(clock.t + 1 / FPS * (e.shiftKey ? 10 : 1)); break;
      case "ArrowLeft": e.preventDefault(); setPlaying(false); seek(clock.t - 1 / FPS * (e.shiftKey ? 10 : 1)); break;
      case "0": seek(0); break;
      case "]": selectTask(state.task, (state.trial + 1) % nTrials); break;
      case "[": selectTask(state.task, (state.trial - 1 + nTrials) % nTrials); break;
      case "j": if (list.length) selectTask(list[(idx + 1) % list.length], state.trial); break;
      case "k": if (list.length) selectTask(list[(idx - 1 + list.length) % list.length], state.trial); break;
    }
  });
}

// ---------- stats view ----------
function agg(runs) {
  const n = runs.length;
  return n ? { n, s: runs.filter((r) => r.success).length, sr: runs.filter((r) => r.success).length / n, tp: runs.reduce((a, r) => a + r.tp, 0) / n } : null;
}

function statCells(rowRuns) {
  const vis = MODELS.filter((m) => !state.hidden.has(m.id));
  const vals = vis.map((m) => agg(rowRuns(m.id)));
  const best = Math.max(...vals.map((v) => (v ? v[state.metric] : -1)));
  return vis.map((m, i) => {
    const v = vals[i];
    if (!v) return `<td class="v">–</td>`;
    const x = v[state.metric];
    const extra = state.metric === "sr" ? `<small>${v.s}/${v.n}</small>` : "";
    const bg = x > 0 ? `background:color-mix(in srgb, ${m.color} ${Math.round(8 + x * 52)}%, transparent)` : "";
    return `<td class="v${x === best && x > 0 ? " best" : ""}" style="${bg}">${pct(x)}${extra}</td>`;
  }).join("");
}

function headRow(first) {
  return `<thead><tr><th>${first}</th>${MODELS.filter((m) => !state.hidden.has(m.id))
    .map((m) => `<th><span class="sw" style="background:${m.color}"></span>${m.label}</th>`).join("")}</tr></thead>`;
}

function renderStats() {
  for (const b of $("metric").children) b.classList.toggle("on", b.dataset.m === state.metric);
  const runsWhere = (pred) => (mid) => DATA.tasks.filter(pred).flatMap((t) => t.runs[mid] || []);
  const cols = MODELS.filter((m) => !state.hidden.has(m.id)).length + 1;

  $("suiteTable").innerHTML = headRow("Suite") + "<tbody>" +
    `<tr class="overall"><td>Overall</td>${statCells(runsWhere(() => true))}</tr>` +
    DATA.suites.map((s) => `<tr><td>${s.label}</td>${statCells(runsWhere((t) => t.suite === s.id))}</tr>`).join("") +
    "</tbody>";

  $("taskTable").innerHTML = headRow("Task") + "<tbody>" + DATA.suites.map((s) =>
    `<tr class="grp"><td colspan="${cols}">${s.label}</td></tr>` +
    DATA.tasks.filter((t) => t.suite === s.id).map((t) =>
      `<tr class="row" data-suite="${t.suite}" data-task="${t.task_id}"><td><small>${t.task_id}</small>${t.prompt}</td>${statCells((mid) => t.runs[mid] || [])}</tr>`
    ).join("")).join("") + "</tbody>";
}

function setView(view) {
  state.view = view;
  $("videosView").hidden = view !== "videos";
  $("statsView").hidden = view !== "stats";
  $("tabVideos").classList.toggle("on", view === "videos");
  $("tabStats").classList.toggle("on", view === "stats");
  if (view === "stats") { setPlaying(false); renderStats(); }
}

function route() {
  if (location.hash === "#stats") return setView("stats");
  const [t, trial] = fromHash();
  if (state.view !== "videos" || t !== state.task || trial !== state.trial) {
    setView("videos");
    selectTask(t, trial);
  }
}

function fromHash() {
  const [suite, tid, trial] = location.hash.slice(1).split("/");
  const t = DATA.tasks.find((x) => x.suite === suite && String(x.task_id) === tid);
  return t ? [t, Math.max(0, Number(trial) || 0)] : [DATA.tasks[0], 0];
}

fetch("data.json")
  .then((r) => r.json())
  .then((d) => {
    DATA = d;
    MODELS = d.models;
    bindControls();
    renderModels();
    renderSuites();
    $("metric").onclick = (e) => {
      if (!e.target.dataset.m) return;
      state.metric = e.target.dataset.m; store.set("metric", state.metric); renderStats();
    };
    $("taskTable").onclick = (e) => {
      const row = e.target.closest("tr.row");
      if (row) location.hash = `${row.dataset.suite}/${row.dataset.task}/0`;
    };
    route();
    window.addEventListener("hashchange", route);
    requestAnimationFrame((now) => { clock.last = now; tick(now); });
  })
  .catch((err) => {
    document.querySelector(".main").innerHTML = `<p>Could not load data.json (${err}). Serve this folder over HTTP, e.g. <code>python3 -m http.server</code>.</p>`;
  });
