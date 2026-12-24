// radio.mideel.io page: polls the Worker for what's on, runs search and requests,
// and switches between Normal, Lounge and Visualizer modes.
{
  const $ = id => document.getElementById(id);
  const body = document.body;
  const store = { get: k => { try { return localStorage.getItem(k); } catch { return null; } }, set: (k, v) => { try { localStorage.setItem(k, v); } catch {} } };
  const fmt = ms => { const s = Math.max(0, Math.round(ms / 1000)); return Math.floor(s / 60) + ":" + String(s % 60).padStart(2, "0"); };
  const clockTime = at => new Date(at).toLocaleTimeString([], { hour: "numeric", minute: "2-digit" });
  let S = null, gotAt = 0, viz = null, vizTimer = 0, idle = 0;

  function el(tag, cls, text) { const e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; }
  function thumb(src) { if (!src) return el("span", "ph"); const i = el("img"); i.src = src; i.alt = ""; i.loading = "lazy"; return i; }
  function toast(msg) { const t = $("toast"); t.textContent = msg; t.classList.add("show"); clearTimeout(toast.h); toast.h = setTimeout(() => t.classList.remove("show"), 3500); }

  // ---------- modes ----------
  const MODES = ["normal", "lounge", "visualizer"];
  function setMode(m, push) {
    if (!MODES.includes(m)) m = "normal";
    body.dataset.mode = m;
    $("normal").hidden = m !== "normal"; $("lounge").hidden = m !== "lounge"; $("viz").hidden = m !== "visualizer";
    $("openReq").hidden = m !== "normal";
    document.querySelectorAll("#modes button").forEach(b => b.setAttribute("aria-pressed", b.dataset.m === m));
    store.set("radio_mode", m);
    if (push) history.replaceState(null, "", m === "normal" ? location.pathname : "#" + m);
    if (m === "visualizer") startViz(); else stopViz();
    if (m === "lounge") drawQR();
    keepAwake(m !== "normal");
  }
  // Lounge and Visualizer are meant to sit on a screen, so ask it to stay on.
  let lock = null;
  async function keepAwake(on) {
    try { if (on && !lock && navigator.wakeLock) { lock = await navigator.wakeLock.request("screen"); lock.addEventListener("release", () => { lock = null; }); } else if (!on && lock) { await lock.release(); lock = null; } } catch {}
  }
  document.addEventListener("visibilitychange", () => { if (!document.hidden && body.dataset.mode !== "normal") keepAwake(true); });
  $("modes").addEventListener("click", e => { const m = e.target.dataset && e.target.dataset.m; if (m) setMode(m, true); });
  addEventListener("hashchange", () => setMode(location.hash.slice(1) || "normal"));

  // ---------- visualizer ----------
  const reduce = matchMedia("(prefers-reduced-motion: reduce)");
  function startViz() {
    if (!viz) { viz = MideelViz($("vc"), { res: 420 }); viz.set(Number(store.get("radio_viz")) || 0); }
    viz.resize();
    reduce.matches ? viz.still() : viz.play();
    $("vname").textContent = viz.presets[viz.preset];
    clearInterval(vizTimer);
    vizTimer = setInterval(() => { idle++; if (idle > 4 && viz.running) $("vbar").classList.add("hide"); if (idle % 25 === 0 && viz.running) stepViz(1); }, 1000);
  }
  function stopViz() { if (viz) viz.pause(); clearInterval(vizTimer); }
  function stepViz(d) { viz.set(viz.preset + d); $("vname").textContent = viz.presets[viz.preset]; store.set("radio_viz", viz.preset); }
  $("vnext").onclick = () => stepViz(1); $("vprev").onclick = () => stepViz(-1); $("vc").onclick = () => stepViz(1);
  $("vreq").onclick = () => { setMode("normal", true); openSheet(); };
  $("viz").addEventListener("pointermove", () => { idle = 0; $("vbar").classList.remove("hide"); });
  addEventListener("resize", () => { if (viz && body.dataset.mode === "visualizer") { viz.resize(); if (!viz.running) viz.still(); } });
  reduce.addEventListener("change", () => { if (body.dataset.mode === "visualizer") startViz(); });
  addEventListener("keydown", e => { if (body.dataset.mode !== "visualizer" || e.target.tagName === "INPUT") return; if (e.key === "ArrowRight") stepViz(1); if (e.key === "ArrowLeft") stepViz(-1); });

  function drawQR() {
    if (drawQR.done || typeof qrcode !== "function") return;
    const q = qrcode(0, "M"); q.addData("https://radio.mideel.io"); q.make();
    $("qr").innerHTML = q.createSvgTag({ cellSize: 4, margin: 0, scalable: true }); drawQR.done = true;
  }

  // ---------- state ----------
  async function poll() {
    try {
      const r = await fetch("/api/state", { cache: "no-store" });
      S = await r.json(); gotAt = Date.now(); render();
    } catch { $("status").textContent = "Can't reach the station"; }
  }
  function render() {
    if (!S) return;
    const jam = $("jam");
    if (S.jamUrl) { jam.href = S.jamUrl; jam.hidden = false; } else jam.hidden = true;
    const n = $("notice");
    if (!S.setUp) { n.hidden = false; n.textContent = "The station isn't connected to Spotify yet. Once the host account signs in, this page comes alive."; }
    else if (!S.onAir) { n.hidden = false; n.textContent = "The station is off air right now. Requests open again when it's playing."; }
    else n.hidden = true;
    $("status").textContent = S.setUp && S.onAir ? "● On air" : "○ Off air";
    $("left").textContent = S.setUp ? `${S.left} of ${S.perHour} requests left this hour` : "";
    $("eta").textContent = S.myEtaMs != null ? `Your song plays in about ${Math.max(1, Math.round(S.myEtaMs / 60000))} min` : "";

    const t = S.now;
    const by = t && t.by ? (t.mine ? "Requested by you" : "Requested by " + t.by) : t ? "From the archive" : "";
    $("title").textContent = t ? t.title : "Nothing playing"; $("artist").textContent = t ? t.artist : ""; $("by").textContent = by;
    $("ltitle").textContent = t ? t.title : "Nothing playing"; $("lartist").textContent = t ? t.artist : ""; $("lby").textContent = by;
    $("vtitle").textContent = t ? t.title : "Nothing playing"; $("vartist").textContent = t ? t.artist + (by ? " · " + by.toLowerCase() : "") : "";
    for (const id of ["art", "lart"]) { const img = $(id); if (t && t.art) { if (img.src !== t.art) img.src = t.art; img.classList.add("on"); } else { img.removeAttribute("src"); img.classList.remove("on"); } }
    document.title = t ? `${t.title} · Radio` : "Radio - mideel.io";

    const q = $("queue"); q.replaceChildren();
    (S.queue || []).slice(0, 6).forEach(s => {
      const li = el("li", "row" + (s.mine ? " mine" : ""));
      const tx = el("span", "t"); tx.append(el("b", "", s.title), el("span", "who", s.mine ? "You" : s.by ? s.by : s.artist));
      li.append(thumb(s.art), tx); q.append(li);
    });
    if (!q.children.length) q.append(el("li", "empty", S.setUp ? "The queue is empty, so the archive plays next." : "—"));
    const rc = $("recent"); rc.replaceChildren();
    (S.recent || []).slice(0, 3).forEach(s => { const li = el("li", "row"); const tx = el("span", "t"); tx.append(el("b", "", s.title), el("span", "", s.artist)); li.append(el("span", "when", clockTime(s.at)), tx); rc.append(li); });
    const ln = $("lnext"); ln.replaceChildren(el("b", "", "Up next"));
    (S.queue || []).slice(0, 3).forEach(s => ln.append(el("span", "", s.title + (s.by ? " · " + s.by : ""))));
    tick();
  }
  function tick() {
    if (!S || !S.now) return;
    const pos = Math.min(S.now.ms, S.progressMs + (S.onAir ? Date.now() - gotAt : 0)), pct = S.now.ms ? pos / S.now.ms * 100 : 0;
    $("fill").style.width = pct + "%"; $("lfill").style.width = pct + "%";
    $("clock").textContent = fmt(pos) + " / " + fmt(S.now.ms); $("lpos").textContent = fmt(pos); $("ldur").textContent = fmt(S.now.ms);
    if (S.onAir && pos >= S.now.ms && Date.now() - gotAt > 1500) poll();
  }
  setInterval(tick, 1000);
  setInterval(() => { if (!document.hidden) poll(); }, 6000);
  document.addEventListener("visibilitychange", () => { if (!document.hidden) poll(); });
  addEventListener("radio:demo", poll); // demo controls (demo.js) ask for a refresh

  // ---------- search + requests ----------
  const nameIn = $("name"); nameIn.value = store.get("radio_name") || "";
  nameIn.addEventListener("input", () => store.set("radio_name", nameIn.value.trim()));
  let searchSeq = 0;
  async function search() {
    const term = $("q").value.trim(), seq = ++searchSeq, ul = $("results");
    if (!term) { ul.replaceChildren(el("li", "empty", "Search for a song or artist, then tap Add.")); return; }
    try {
      const r = await (await fetch("/api/search?q=" + encodeURIComponent(term))).json();
      if (seq !== searchSeq) return;
      ul.replaceChildren();
      if (r.error) ul.append(el("li", "empty", r.error));
      (r.results || []).forEach(s => {
        const li = el("li", "row"), tx = el("span", "t");
        tx.append(el("b", "", s.title), el("span", "", s.artist + " · " + fmt(s.ms)));
        li.append(thumb(s.art), tx);
        if (s.status === "ok") { const b = el("button", "btn add", "Add"); b.type = "button"; b.onclick = () => request(s, b, li); li.append(b); }
        else li.append(el("span", "st", s.status === "queued" ? "In queue" : "Played lately"));
        ul.append(li);
      });
      if (!ul.children.length) ul.append(el("li", "empty", "No songs found."));
    } catch { ul.replaceChildren(el("li", "empty", "Search didn't work. Try again.")); }
  }
  let deb = 0; $("q").addEventListener("input", () => { clearTimeout(deb); deb = setTimeout(search, 300); });
  async function request(s, btn, li) {
    btn.disabled = true; btn.textContent = "…";
    try {
      const r = await (await fetch("/api/request", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ uri: s.uri, name: nameIn.value.trim() }) })).json();
      if (r.ok) { btn.replaceWith(el("span", "st", "Added")); toast(`Added ${s.title}. ${r.left} request${r.left === 1 ? "" : "s"} left this hour.`); poll(); }
      else { btn.disabled = false; btn.textContent = "Add"; toast(r.reason || r.error || "That didn't work."); }
    } catch { btn.disabled = false; btn.textContent = "Add"; toast("Couldn't reach the station."); }
  }

  // phone: the request panel is a sheet
  function openSheet() { body.classList.add("sheet"); setTimeout(() => $("q").focus(), 50); }
  $("openReq").onclick = openSheet;
  $("closeReq").onclick = () => body.classList.remove("sheet");
  addEventListener("keydown", e => { if (e.key === "Escape") body.classList.remove("sheet"); if (e.key === "/" && e.target.tagName !== "INPUT" && body.dataset.mode === "normal") { e.preventDefault(); openSheet(); } });

  setMode(location.hash.slice(1) || store.get("radio_mode") || "normal", true);
  poll();
}
