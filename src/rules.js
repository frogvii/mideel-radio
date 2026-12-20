// Request rules, kept apart from the Worker so they can be tested with plain Node.

export const TRACK_URI = /^spotify:track:[A-Za-z0-9]{22}$/;

// log: [{ at, listener, uri }] newest or oldest first, any order.
// recentUris: tracks Spotify says played lately, with when ({ uri, at }).
// busyUris: what's playing now and what's already queued.
export function checkRequest({ log, recent = [], busyUris = [], listener, uri, now, perHour, repeatHours }) {
  if (!TRACK_URI.test(uri || "")) return { ok: false, reason: "That isn't a Spotify song." };
  const left = requestsLeft(log, listener, now, perHour);
  if (left <= 0) return { ok: false, reason: `You've used your ${perHour} requests this hour. Try again a bit later.`, left: 0 };
  if (busyUris.includes(uri)) return { ok: false, reason: "That song is already playing or in the queue.", left };
  const since = now - repeatHours * 3600e3;
  if (log.some(r => r.uri === uri && r.at > since) || recent.some(r => r.uri === uri && r.at > since))
    return { ok: false, reason: `That song played in the last ${repeatHours} hours. Pick something else for now.`, left };
  return { ok: true, left: left - 1 };
}

export function requestsLeft(log, listener, now, perHour) {
  const used = log.filter(r => r.listener === listener && r.at > now - 3600e3).length;
  return Math.max(0, perHour - used);
}

// Trim a Spotify track object to what the page needs.
export function track(t) {
  if (!t || !t.uri) return null;
  const imgs = (t.album && t.album.images) || [];
  return {
    uri: t.uri,
    title: t.name || "Unknown song",
    artist: (t.artists || []).map(a => a.name).join(", ") || "Unknown artist",
    album: (t.album && t.album.name) || "",
    art: (imgs.find(i => i.width && i.width <= 320) || imgs[0] || {}).url || "",
    ms: t.duration_ms || 0,
    url: (t.external_urls && t.external_urls.spotify) || ""
  };
}

// About how long until the last of `mine` (uris) plays, given what's left of the
// current song and the queue in order. Returns ms, or null if none of them are queued.
export function etaFor(mineUris, remainingMs, queue) {
  let t = remainingMs, found = null;
  for (const q of queue) {
    if (mineUris.includes(q.uri)) found = t;
    t += q.ms;
  }
  return found;
}
