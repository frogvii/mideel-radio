// Demo station: a fake Spotify behind a fake /api, all in the browser, so the page
// can be tried with no Spotify app or host account. It turns on with ?demo in the
// URL (or window.RADIO_DEMO = true) and changes nothing otherwise.
// The songs, artists and covers are made up. Songs are 1-2.5 minutes so things move.
{
  const on = window.RADIO_DEMO === true || /[?&]demo\b/.test(location.search);
  if (on) {
    const PER_HOUR = 3, REPEAT_MS = 2 * 3600e3;
    const RAW = [
      ["Neon Laundromat", "The Velvet Static", "Spin Cycle"], ["Paper Satellites", "Juniper & the Hum", "Low Orbit"],
      ["Gravel Road Gospel", "Marlow Pike", "Dust and Hymns"], ["Coffee at 3 AM", "Sleepwalk Social", "Night Shift"],
      ["Tangerine Sky", "Lola Vance", "Citrus Season"], ["Backseat Cassette", "The Rewinders", "Side B"],
      ["Midnight on Delmar", "Ozark Radio Club", "Loop Songs"], ["Glass Elevator", "Kites Over Cairo", "Upward"],
      ["Thunder in July", "The Cardinal Line", "Hot Summer"], ["Velvet Hours", "Nina Sol", "Soft Focus"],
      ["Static Hearts", "Pixel Parade", "8-Bit Romance"], ["River Town", "Old Chain Bridge", "Mississippi Blue"],
      ["Satellite Dish Love", "Junkyard Choir", "Antenna"], ["Polaroid Summer", "The Fadeouts", "Overexposed"],
      ["Northbound Train", "Hollis Grey", "Rail Songs"], ["Lemonade Stand", "Bubblegum Riot", "Sugar Rush"],
      ["Blue Note Diner", "Calvin Booker Trio", "After Hours"], ["Echo Valley", "Wren & Willow", "Canyon"],
      ["Bassline Bakery", "DJ Crumb", "Fresh Loaves"], ["Rooftop Fireworks", "Summer Arcade", "Fourth of July"],
      ["Last Call Waltz", "The Barstool Saints", "Closing Time"], ["Cloud Atlas Shrug", "Moth Lantern", "Weather"],
      ["Highway Halo", "Ruby Dunes", "Mile Markers"], ["Synth Garden", "Fern Machine", "Photosynthesis"],
      ["Porch Light", "Abby Calder", "Home Again"], ["Disco Inferno Jr.", "Mirrorball Kids", "Glitter"],
      ["Slow Motion Rain", "Tidewater", "Drift"], ["Skateboard Saint", "The Grind Rails", "Kickflip"],
      ["Analog Kiss", "Tape Hiss", "Warm Noise"], ["Cosmic Cowgirl", "Starla Reyes", "Western Space"],
      ["Basement Show", "Loud Neighbors", "All Ages"], ["Honey Moon Drive", "The Sweet Tooths", "Nectar"],
      ["Arch Shadow", "Gateway Kids", "614 Feet"], ["Lighthouse Static", "Harbor Lights", "Coastline"],
      ["Golden Hour Jam", "Sunday Funk Union", "Brunch"], ["Ghost of Cherokee St.", "Southside Phantoms", "Haunts"],
      ["Bubble Wrap Pop", "Snap Crackle", "Packing Material"], ["Velcro Moon", "Astro Kid", "Zero G"],
      ["Wildflower Freeway", "Prairie Ghosts", "Open Road"], ["Pinball Wizardry", "Tilt!", "Extra Ball"],
      ["Frozen Custard", "Ted Drewes Fan Club", "Concrete"], ["Late Bloomer", "Mae Lin", "Spring"],
      ["Radio Silence", "The Off Air", "Dead Air"], ["Kaleidoscope Eyes", "Prism Theory", "Refraction"]
    ];
    // Made-up covers: two colors, one shape, drawn as SVG.
    const cover = (i, title) => {
      const h = (i * 47) % 360, h2 = (h + 40 + (i * 13) % 90) % 360, k = i % 4;
      const shape = [
        `<circle cx="100" cy="100" r="58" fill="hsl(${h2} 90% 65%)" opacity=".9"/>`,
        `<path d="M0 150 L70 70 L120 120 L160 80 L200 130 V200 H0Z" fill="hsl(${h2} 70% 30%)"/><circle cx="150" cy="50" r="18" fill="#fff8"/>`,
        `<g fill="none" stroke="hsl(${h2} 95% 70%)" stroke-width="6">${[20, 40, 60, 80].map(r => `<circle cx="100" cy="100" r="${r}"/>`).join("")}</g>`,
        `<rect x="40" y="40" width="120" height="120" transform="rotate(20 100 100)" fill="hsl(${h2} 85% 60%)" opacity=".85"/>`
      ][k];
      const ini = title.split(" ").map(w => w[0]).join("").slice(0, 2).replace(/[^A-Za-z0-9]/g, "");
      const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 200 200"><defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="hsl(${h} 70% 45%)"/><stop offset="1" stop-color="hsl(${h} 70% 15%)"/></linearGradient></defs><rect width="200" height="200" fill="url(#g)"/>${shape}<text x="14" y="186" font-family="Georgia,serif" font-size="28" fill="#fff" opacity=".9">${ini}</text></svg>`;
      return "data:image/svg+xml," + encodeURIComponent(svg);
    };
    const CAT = RAW.map(([title, artist, album], i) => {
      const id = ("demo" + i).padEnd(22, "x");
      return { uri: "spotify:track:" + id, title, artist, album, art: cover(i, title), ms: (65 + (i * 37) % 90) * 1000, url: "" };
    });
    const FRIENDS = ["Jess", "Marco", "Dee", "Priya", "Tom", "Ana"];
    const me = "you";

    // Station state
    let onAir = true, now = null, startedAt = 0, pausedAt = 0;
    const queue = [], recent = [], log = []; // log: {at, listener, uri}
    const pick = arr => arr[Math.floor(Math.random() * arr.length)];
    const playedLately = uri => recent.some(r => r.uri === uri && r.at > Date.now() - REPEAT_MS);
    const busy = uri => (now && now.uri === uri) || queue.some(q => q.uri === uri);
    const left = who => Math.max(0, PER_HOUR - log.filter(r => r.listener === who && r.at > Date.now() - 3600e3).length);
    function nextSong() {
      if (now) recent.unshift({ ...now, at: Date.now() });
      recent.length = Math.min(recent.length, 20);
      if (queue.length) now = queue.shift();
      else { const pool = CAT.filter(t => !busy(t.uri) && !playedLately(t.uri)); now = { ...pick(pool.length ? pool : CAT), by: "", who: "" }; }
      startedAt = Date.now();
    }
    function pos() { return now ? (onAir ? Date.now() : pausedAt) - startedAt : 0; }
    function advance() { while (onAir && now && pos() >= now.ms) { const over = pos() - now.ms; nextSong(); startedAt -= over; } }
    // Start mid-song with some history and a couple of friends' requests queued.
    for (let i = 0; i < 4; i++) nextSong();
    recent.forEach((r, i) => { r.at = Date.now() - (i + 1) * 150e3; });
    startedAt = Date.now() - 40e3;
    const add = (t, who, name) => { queue.push({ ...t, by: name, who }); log.push({ at: Date.now(), listener: who, uri: t.uri }); };
    add(CAT[10], "f1", "Jess"); add(CAT[32], "f2", "Marco");

    function friendRequest() {
      const pool = CAT.filter(t => !busy(t.uri) && !playedLately(t.uri));
      if (!pool.length) return null;
      const name = pick(FRIENDS), t = pick(pool); add(t, "f-" + name, name); return { name, t };
    }
    setInterval(() => { if (onAir && queue.length < 5 && Math.random() < 0.5) friendRequest(); }, 30e3);

    const strip = q => ({ uri: q.uri, title: q.title, artist: q.artist, album: q.album, art: q.art, ms: q.ms, url: "", by: q.by || "", mine: q.who === me });
    function state() {
      advance();
      let t = now ? now.ms - pos() : 0, eta = null;
      for (const q of queue) { if (q.who === me) eta = t; t += q.ms; }
      return {
        setUp: true, onAir, jamUrl: "https://open.spotify.com/", perHour: PER_HOUR, left: left(me), myEtaMs: eta,
        now: now ? strip(now) : null, progressMs: pos(), queue: queue.map(strip),
        recent: recent.slice(0, 10).map(r => ({ uri: r.uri, title: r.title, artist: r.artist, art: r.art, at: r.at }))
      };
    }
    function search(q) {
      const s = q.toLowerCase();
      const hits = CAT.filter(t => (t.title + " " + t.artist + " " + t.album).toLowerCase().includes(s)).slice(0, 10);
      return { results: hits.map(t => ({ ...t, status: busy(t.uri) ? "queued" : playedLately(t.uri) ? "played" : "ok" })) };
    }
    function request(b) {
      advance();
      if (!onAir) return { ok: false, reason: "The station is off air right now." };
      const t = CAT.find(x => x.uri === b.uri);
      if (!t) return { ok: false, reason: "That isn't a Spotify song." };
      const l = left(me);
      if (l <= 0) return { ok: false, reason: `You've used your ${PER_HOUR} requests this hour. Try again a bit later.`, left: 0 };
      if (busy(t.uri)) return { ok: false, reason: "That song is already playing or in the queue.", left: l };
      if (playedLately(t.uri)) return { ok: false, reason: "That song played in the last 2 hours. Pick something else for now.", left: l };
      add(t, me, (b.name || "").slice(0, 20) || "a listener");
      return { ok: true, left: l - 1 };
    }

    const realFetch = window.fetch.bind(window);
    const reply = (data, status = 200) => Promise.resolve(new Response(JSON.stringify(data), { status, headers: { "Content-Type": "application/json" } }));
    window.fetch = (input, init = {}) => {
      const u = new URL(typeof input === "string" ? input : input.url, location.href);
      if (!u.pathname.endsWith("/api/state") && !u.pathname.endsWith("/api/search") && !u.pathname.endsWith("/api/request")) return realFetch(input, init);
      if (u.pathname.endsWith("/api/state")) return reply(state());
      if (u.pathname.endsWith("/api/search")) return reply(search(u.searchParams.get("q") || ""));
      let b = {}; try { b = JSON.parse(init.body || "{}"); } catch {}
      const r = request(b); return reply(r, r.ok ? 200 : 400);
    };

    // Demo controls
    const COLORS = {
      "Mideel blue": ["rgb(0,88,176)", "rgb(0,0,80)", "rgb(0,0,128)", "rgb(0,0,32)", "#e8e8e8", "#66c8ff"],
      "Crimson": ["rgb(170,20,40)", "rgb(70,0,10)", "rgb(120,0,20)", "rgb(30,0,5)", "#f0e8e8", "#ffb070"],
      "Forest": ["rgb(20,120,70)", "rgb(0,50,30)", "rgb(10,80,50)", "rgb(0,25,15)", "#e8f0e8", "#a8f070"],
      "Grape": ["rgb(110,40,170)", "rgb(40,0,80)", "rgb(70,10,120)", "rgb(20,0,40)", "#ece6f4", "#f0a0ff"],
      "Slate": ["rgb(90,100,115)", "rgb(30,34,40)", "rgb(60,66,76)", "rgb(15,17,20)", "#eceef0", "#9fd4ff"]
    };
    const go = () => setTimeout(() => window.dispatchEvent(new Event("radio:demo")), 0);
    function setColors(name) {
      const c = COLORS[name]; if (!c) return;
      ["--tl", "--tr", "--bl", "--br", "--text", "--label"].forEach((k, i) => document.documentElement.style.setProperty(k, c[i]));
      try { localStorage.setItem("radio_demo_colors", name); } catch {}
    }
    function mount() {
      const d = document.createElement("details");
      d.className = "win demo"; d.open = innerWidth > 900;
      d.innerHTML = `<summary><b>Demo station</b> <span class="sub">fake songs, nothing real</span></summary>
        <div class="demo-row">
          <button type="button" class="btn" data-a="skip">Skip song</button>
          <button type="button" class="btn" data-a="friend">A friend requests</button>
          <button type="button" class="btn" data-a="air">Go off air</button>
          <button type="button" class="btn" data-a="reset">Reset my requests</button>
          <label class="demo-col">Window colors <select id="demoColors">${Object.keys(COLORS).map(k => `<option>${k}</option>`).join("")}</select></label>
        </div>
        <p class="sub demo-msg" id="demoMsg" aria-live="polite">On the real site these colors come from Config, and songs play in the Spotify Jam.</p>`;
      document.body.prepend(d);
      const msg = t => { document.getElementById("demoMsg").textContent = t; };
      d.addEventListener("click", e => {
        const a = e.target.dataset && e.target.dataset.a; if (!a) return;
        if (a === "skip") { advance(); if (onAir) { nextSong(); msg("Skipped to " + now.title + "."); } else msg("The station is off air."); }
        if (a === "friend") { const r = friendRequest(); msg(r ? `${r.name} requested ${r.t.title}.` : "Every song is queued or played lately."); }
        if (a === "air") {
          if (onAir) { pausedAt = Date.now(); onAir = false; e.target.textContent = "Go on air"; msg("Off air. Requests are closed."); }
          else { startedAt += Date.now() - pausedAt; onAir = true; e.target.textContent = "Go off air"; msg("Back on air."); }
        }
        if (a === "reset") { for (let i = log.length - 1; i >= 0; i--) if (log[i].listener === me) log.splice(i, 1); msg("Your 3 requests are back."); }
        go();
      });
      const sel = document.getElementById("demoColors");
      let saved = null; try { saved = localStorage.getItem("radio_demo_colors"); } catch {}
      if (saved && COLORS[saved]) { sel.value = saved; setColors(saved); }
      sel.addEventListener("change", () => setColors(sel.value));
      // Fold the panel away when switching to Lounge or Visualizer so it doesn't cover them.
      new MutationObserver(() => { if (document.body.dataset.mode !== "normal") d.open = false; }).observe(document.body, { attributes: true, attributeFilter: ["data-mode"] });
    }
    document.readyState === "loading" ? document.addEventListener("DOMContentLoaded", mount) : mount();
  }
}
