import test from "node:test";
import assert from "node:assert/strict";
import { checkRequest, requestsLeft, etaFor, track } from "../src/rules.js";

const U = "spotify:track:" + "a".repeat(22), V = "spotify:track:" + "b".repeat(22);
const now = 10 * 3600e3;
const base = { log: [], listener: "L", uri: U, now, perHour: 3, repeatHours: 2 };

test("accepts a fresh request and counts down", () => {
  assert.deepEqual(checkRequest(base), { ok: true, left: 2 });
});
test("rejects bad uris", () => {
  assert.equal(checkRequest({ ...base, uri: "spotify:album:x" }).ok, false);
});
test("hourly limit per listener", () => {
  const log = [1, 2, 3].map(i => ({ at: now - i * 60e3, listener: "L", uri: V }));
  assert.equal(checkRequest({ ...base, log }).ok, false);
  assert.equal(checkRequest({ ...base, log, listener: "M" }).ok, true);
  const old = [1, 2, 3].map(i => ({ at: now - 3601e3 - i, listener: "L", uri: V }));
  assert.equal(requestsLeft(old, "L", now, 3), 3);
});
test("no repeats while queued or within the window", () => {
  assert.equal(checkRequest({ ...base, busyUris: [U] }).ok, false);
  assert.equal(checkRequest({ ...base, log: [{ at: now - 3600e3, listener: "X", uri: U }] }).ok, false);
  assert.equal(checkRequest({ ...base, recent: [{ at: now - 3 * 3600e3, uri: U }] }).ok, true);
});
test("eta sums the songs ahead", () => {
  const q = [{ uri: V, ms: 1000 }, { uri: U, ms: 2000 }, { uri: V, ms: 500 }];
  assert.equal(etaFor([U], 300, q), 1300);
  assert.equal(etaFor(["none"], 300, q), null);
});
test("track trims spotify objects", () => {
  const t = track({ uri: U, name: "S", artists: [{ name: "A" }, { name: "B" }], album: { name: "Al", images: [{ url: "big", width: 640 }, { url: "small", width: 300 }] }, duration_ms: 5 });
  assert.equal(t.artist, "A, B"); assert.equal(t.art, "small"); assert.equal(track(null), null);
});
