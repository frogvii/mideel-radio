// radio.mideel.io: a page in front of a 24/7 Spotify Jam.
//
// The station is a spare Spotify Premium account (the "host") that plays nonstop
// and hosts a Jam. Listeners hear it in their own Spotify by joining the Jam;
// Spotify handles the music licensing. This Worker signs in as the host so the
// page can show what's playing and let anyone add songs to the host's queue.
//
//   GET  /api/state              now playing, up next, just played, my requests left
//   GET  /api/search?q=          Spotify song search (10 results)
//   POST /api/request {uri,name} add a song to the queue, within the limits
//   GET  /api/admin/login?key=   one-time: sign the host account in to Spotify
//   GET  /api/admin/callback     Spotify sends the host back here

import { DurableObject } from "cloudflare:workers";
import { checkRequest, requestsLeft, track, etaFor, TRACK_URI } from "./rules.js";

const API = "https://api.spotify.com/v1";
const SCOPES = "user-read-playback-state user-read-currently-playing user-modify-playback-state user-read-recently-played";
const LISTENER = /(?:^|;\s*)(?:mideel_player|radio_listener)=([a-f0-9]{32})/;

const json = (body, status = 200, headers = {}) =>
  new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json", "Cache-Control": "no-store", ...headers } });
const hex = n => [...crypto.getRandomValues(new Uint8Array(n))].map(b => b.toString(16).padStart(2, "0")).join("");
const page = (title, msg, status = 200) => new Response(
  `<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>${title}</title>` +
  `<body style="background:#000;color:#e8e8e8;font:17px Tahoma,sans-serif;padding:40px"><h1 style="font-weight:normal">${title}</h1><p>${msg}</p><p><a style="color:#66c8ff" href="/">Back to the radio</a></p>`,
  { status, headers: { "Content-Type": "text/html; charset=utf-8" } });

function redirectUri(url) { return url.origin + "/api/admin/callback"; }

export default {
  async fetch(req, env) {
    const url = new URL(req.url);
    if (!url.pathname.startsWith("/api/")) return env.ASSETS.fetch(req);
    const station = env.STATION.get(env.STATION.idFromName("main"));

    // Who's asking: the Mideel player cookie if they have one, else a radio-only cookie.
    let listener = ((req.headers.get("Cookie") || "").match(LISTENER) || [])[1];
    let setCookie = null;
    if (!listener) {
      listener = hex(16);
      setCookie = `radio_listener=${listener}; Path=/; Max-Age=31536000; HttpOnly; SameSite=Lax${url.protocol === "https:" ? "; Secure" : ""}`;
    }
    const withCookie = r => { if (setCookie) r.headers.append("Set-Cookie", setCookie); return r; };

    try {
      switch (url.pathname) {
        case "/api/state":
          return withCookie(json(await station.state(listener)));
        case "/api/search": {
          const q = (url.searchParams.get("q") || "").trim().slice(0, 100);
          if (!q) return json({ results: [] });
          return withCookie(json(await station.search(q)));
        }
        case "/api/request": {
          if (req.method !== "POST") return json({ error: "Use POST" }, 405);
          let b = {};
          try { b = await req.json(); } catch {}
          const name = String(b.name || "").replace(/[\u0000-\u001f<>]/g, "").trim().slice(0, 20);
          const r = await station.request(listener, String(b.uri || ""), name);
          return withCookie(json(r, r.ok ? 200 : 400));
        }
        case "/api/admin/login": {
          if (!env.ADMIN_KEY || url.searchParams.get("key") !== env.ADMIN_KEY) return page("Not allowed", "That admin key isn't right.", 403);
          if (!env.SPOTIFY_CLIENT_ID) return page("Not set up", "Add SPOTIFY_CLIENT_ID to wrangler.jsonc first.", 500);
          const state = await station.newLoginState();
          const q = new URLSearchParams({ response_type: "code", client_id: env.SPOTIFY_CLIENT_ID, scope: SCOPES, redirect_uri: redirectUri(url), state, show_dialog: "true" });
          return Response.redirect((env.SPOTIFY_ACCOUNTS || "https://accounts.spotify.com") + "/authorize?" + q, 302);
        }
        case "/api/admin/callback": {
          const ok = await station.finishLogin(url.searchParams.get("state"), url.searchParams.get("code"), redirectUri(url));
          return ok ? page("Station connected", "The host account is signed in. Start the archive playlist on that account, turn on shuffle and repeat, and start the Jam.")
                    : page("Didn't connect", "Spotify didn't confirm the sign-in. Try the admin link again.", 400);
        }
      }
      return json({ error: "Not found" }, 404);
    } catch (e) {
      console.error(e);
      return json({ error: "The station had a hiccup. Try again in a moment." }, 500);
    }
  }
};

export class Station extends DurableObject {
  constructor(ctx, env) {
    super(ctx, env);
    this.sql = ctx.storage.sql;
    this.sql.exec(`CREATE TABLE IF NOT EXISTS kv (k TEXT PRIMARY KEY, v TEXT);
      CREATE TABLE IF NOT EXISTS requests (id INTEGER PRIMARY KEY, at INTEGER, listener TEXT, name TEXT, uri TEXT, title TEXT, artist TEXT);
      CREATE INDEX IF NOT EXISTS requests_at ON requests(at);`);
    this.access = null; // { token, exp }
    this.cache = null;  // { at, data }
  }
  get(k) { const r = this.sql.exec("SELECT v FROM kv WHERE k = ?", k).toArray()[0]; return r ? r.v : null; }
  put(k, v) { this.sql.exec("INSERT INTO kv (k, v) VALUES (?, ?) ON CONFLICT(k) DO UPDATE SET v = excluded.v", k, v); }
  num(k, d) { const n = parseInt(this.env[k], 10); return Number.isFinite(n) && n > 0 ? n : d; }

  // ---------- host sign-in ----------
  async newLoginState() { const s = hex(16); this.put("login_state", s + ":" + Date.now()); return s; }
  async finishLogin(state, code, redirect) {
    const saved = (this.get("login_state") || "").split(":");
    if (!state || !code || saved[0] !== state || Date.now() - Number(saved[1]) > 10 * 60e3) return false;
    this.put("login_state", "");
    const tok = await this.tokenCall({ grant_type: "authorization_code", code, redirect_uri: redirect });
    if (!tok || !tok.refresh_token) return false;
    this.put("refresh", tok.refresh_token);
    this.access = { token: tok.access_token, exp: Date.now() + (tok.expires_in - 60) * 1000 };
    return true;
  }
  async tokenCall(params) {
    const r = await fetch((this.env.SPOTIFY_ACCOUNTS || "https://accounts.spotify.com") + "/api/token", {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded", Authorization: "Basic " + btoa(this.env.SPOTIFY_CLIENT_ID + ":" + this.env.SPOTIFY_CLIENT_SECRET) },
      body: new URLSearchParams(params)
    });
    if (!r.ok) { console.error("token", r.status, await r.text()); return null; }
    return r.json();
  }
  async token() {
    if (this.access && this.access.exp > Date.now()) return this.access.token;
    const refresh = this.get("refresh");
    if (!refresh) return null;
    const tok = await this.tokenCall({ grant_type: "refresh_token", refresh_token: refresh });
    if (!tok) return null;
    if (tok.refresh_token) this.put("refresh", tok.refresh_token);
    this.access = { token: tok.access_token, exp: Date.now() + (tok.expires_in - 60) * 1000 };
    return this.access.token;
  }
  async spotify(path, opts = {}, retry = true) {
    const t = await this.token();
    if (!t) return { status: 0, data: null };
    const r = await fetch((this.env.SPOTIFY_API || API) + path, { ...opts, headers: { Authorization: "Bearer " + t, ...(opts.headers || {}) } });
    if (r.status === 401 && retry) { this.access = null; return this.spotify(path, opts, false); }
    let data = null;
    if (r.status !== 204) { try { data = await r.json(); } catch {} }
    return { status: r.status, data };
  }

  // ---------- what's on ----------
  log(since) { return this.sql.exec("SELECT at, listener, name, uri FROM requests WHERE at > ?", since).toArray(); }
  async snapshot() {
    if (this.cache && Date.now() - this.cache.at < 4000) return this.cache.data;
    if (!this.get("refresh")) return { setUp: false };
    const [cur, q, rec] = await Promise.all([
      this.spotify("/me/player/currently-playing"),
      this.spotify("/me/player/queue"),
      this.spotify("/me/player/recently-played?limit=10")
    ]);
    const now = cur.data && cur.data.item ? track(cur.data.item) : null;
    const data = {
      setUp: true,
      onAir: !!(cur.data && cur.data.is_playing && now),
      now, progressMs: (cur.data && cur.data.progress_ms) || 0,
      queue: ((q.data && q.data.queue) || []).map(track).filter(Boolean).slice(0, 12),
      recent: ((rec.data && rec.data.items) || []).map(i => ({ ...track(i.track), at: Date.parse(i.played_at) })).filter(x => x.uri)
    };
    this.cache = { at: Date.now(), data };
    return data;
  }
  async state(listener) {
    const snap = await this.snapshot();
    const perHour = this.num("REQUESTS_PER_HOUR", 3), now = Date.now();
    const base = { jamUrl: this.env.JAM_URL || "", perHour };
    if (!snap.setUp) return { ...base, setUp: false };
    const log = this.log(now - 6 * 3600e3);
    const who = uri => { const r = log.filter(x => x.uri === uri).pop(); return r ? { by: r.name || "a listener", mine: r.listener === listener } : { by: "", mine: false }; };
    const remaining = snap.now ? Math.max(0, snap.now.ms - snap.progressMs) : 0;
    const mineUris = log.filter(x => x.listener === listener).map(x => x.uri);
    return {
      ...base, setUp: true, onAir: snap.onAir, serverTime: now,
      now: snap.now ? { ...snap.now, ...who(snap.now.uri) } : null,
      progressMs: snap.progressMs,
      queue: snap.queue.slice(0, 8).map(t => ({ ...t, ...who(t.uri) })),
      recent: snap.recent.slice(0, 5),
      left: requestsLeft(log, listener, now, perHour),
      myEtaMs: etaFor(mineUris, remaining, snap.queue)
    };
  }

  // ---------- requests ----------
  async search(q) {
    const r = await this.spotify("/search?type=track&limit=10&q=" + encodeURIComponent(q));
    if (r.status === 0) return { results: [], error: "The station isn't connected to Spotify yet." };
    const snap = await this.snapshot(), since = Date.now() - this.num("REPEAT_HOURS", 2) * 3600e3;
    const busy = new Set([snap.now && snap.now.uri, ...(snap.queue || []).map(t => t.uri)]);
    const played = new Set([...this.log(since).map(x => x.uri), ...(snap.recent || []).filter(x => x.at > since).map(x => x.uri)]);
    const results = ((r.data && r.data.tracks && r.data.tracks.items) || []).map(track).filter(Boolean)
      .map(t => ({ ...t, status: busy.has(t.uri) ? "queued" : played.has(t.uri) ? "played" : "ok" }));
    return { results };
  }
  async request(listener, uri, name) {
    if (!TRACK_URI.test(uri)) return { ok: false, reason: "That isn't a Spotify song." };
    const snap = await this.snapshot();
    if (!snap.setUp) return { ok: false, reason: "The station isn't connected to Spotify yet." };
    const now = Date.now(), perHour = this.num("REQUESTS_PER_HOUR", 3), repeatHours = this.num("REPEAT_HOURS", 2);
    const check = checkRequest({
      log: this.log(now - Math.max(1, repeatHours) * 3600e3), recent: snap.recent, listener, uri, now, perHour, repeatHours,
      busyUris: [snap.now && snap.now.uri, ...snap.queue.map(t => t.uri)].filter(Boolean)
    });
    if (!check.ok) return check;
    const r = await this.spotify("/me/player/queue?uri=" + encodeURIComponent(uri), { method: "POST" });
    if (r.status === 404) return { ok: false, reason: "The station is off air right now, so the queue is closed. Try again soon." };
    if (r.status >= 300 || r.status === 0) return { ok: false, reason: "Spotify didn't take that request. Try again in a moment." };
    const info = await this.spotify("/tracks/" + uri.split(":")[2]);
    const t = track(info.data) || { title: "", artist: "" };
    this.sql.exec("INSERT INTO requests (at, listener, name, uri, title, artist) VALUES (?, ?, ?, ?, ?, ?)", now, listener, name, uri, t.title, t.artist);
    this.sql.exec("DELETE FROM requests WHERE at < ?", now - 7 * 24 * 3600e3);
    this.cache = null;
    return { ok: true, left: check.left };
  }
}
