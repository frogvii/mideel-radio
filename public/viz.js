/* Mideel Radio visualizer engine, v2. Original presets in the style of the
   Windows Media Player visualizations of the early 2000s (Ambience, Battery,
   Bars and Waves). Like those, most presets are feedback effects: every frame
   the last frame is redrawn slightly zoomed, turned or shifted and a bit darker,
   then a fresh waveform or shape is drawn on top, so trails swirl and smear.
   Audio is simulated (the music plays inside Spotify, so the page can't hear
   it): a ~118 BPM pulse drives a fake waveform and spectrum. */
function MideelViz(canvas, opts) {
  opts = opts || {};
  var ctx = canvas.getContext('2d');
  var work = document.createElement('canvas'), w = work.getContext('2d', { willReadFrequently: true });
  var tmp = document.createElement('canvas'), tc = tmp.getContext('2d');
  var W = 0, H = 0, S = 1, M = 1, t = 0, last = 0, raf = 0, running = false, idx = opts.preset || 0;
  var N = 128, wave = new Float32Array(N), bands = new Float32Array(32), target = new Float32Array(32), peaks = new Float32Array(32);
  var kick = 0, beat = 0, lastBeat = -1, level = 0, rings = [], dots = [];

  function size() {
    var cw = canvas.clientWidth || 640, ch = canvas.clientHeight || 360;
    canvas.width = cw; canvas.height = ch;
    var long = Math.max(320, opts.res || 420);
    if (cw >= ch) { W = long; H = Math.max(60, Math.round(long * ch / cw)); }
    else { H = long; W = Math.max(60, Math.round(long * cw / ch)); }
    work.width = tmp.width = W; work.height = tmp.height = H;
    S = Math.max(W, H) / 420; M = Math.min(W, H);
    clear();
  }
  function clear() { w.setTransform(1, 0, 0, 1, 0, 0); w.globalAlpha = 1; w.globalCompositeOperation = 'source-over'; w.fillStyle = '#000'; w.fillRect(0, 0, W, H); }

  // ---------- fake audio ----------
  function audio(dt) {
    var bt = t * 118 / 60, ph = bt % 1;
    beat = Math.floor(bt); kick = Math.exp(-ph * 6);
    var swell = 0.55 + 0.45 * Math.sin(t * 0.21) * Math.sin(t * 0.07 + 1);
    level += ((0.35 + 0.65 * kick) * (0.6 + 0.4 * swell) - level) * Math.min(1, dt * 20);
    var f1 = 1.5 + Math.sin(t * 0.3), f2 = 5 + 2 * Math.sin(t * 0.17), f3 = 13;
    for (var i = 0; i < N; i++) {
      var x = i / (N - 1);
      wave[i] = level * (0.55 * Math.sin(6.283 * x * f1 + t * 3.1) + 0.3 * Math.sin(6.283 * x * f2 - t * 5.3) + 0.15 * Math.sin(6.283 * x * f3 + t * 9)) + (Math.random() - 0.5) * 0.25 * kick;
    }
    for (var j = 0; j < 32; j++) {
      if (Math.random() < dt * 7) target[j] = Math.random() * (1 - j / 44) * (0.5 + 0.5 * swell);
      var k = j < 7 ? kick * (1 - j / 8) : 0;
      bands[j] += (Math.min(1, target[j] * 0.85 + k) - bands[j]) * Math.min(1, dt * 16);
      peaks[j] = Math.max(bands[j], peaks[j] - dt * 0.45);
    }
  }
  function newBeat() { if (beat !== lastBeat) { lastBeat = beat; return true; } return false; }

  // ---------- drawing helpers ----------
  // Redraw the last frame with a transform, darker by `fade`.
  function feedback(zoom, rot, dx, dy, fade, sx) {
    tc.globalCompositeOperation = 'copy'; tc.drawImage(work, 0, 0);
    clear();
    w.globalAlpha = fade;
    w.translate(W / 2, H / 2); w.rotate(rot || 0); w.scale(zoom * (sx || 1), zoom); w.translate(-W / 2 + (dx || 0), -H / 2 + (dy || 0));
    w.drawImage(tmp, 0, 0);
    w.setTransform(1, 0, 0, 1, 0, 0); w.globalAlpha = 1;
    floor();
  }
  // Fading by a fraction stalls at dim grays in 8-bit color (7 x 0.93 rounds back to 7),
  // so also take a small fixed amount off every pixel to let trails reach true black.
  function floor() {
    var im = w.getImageData(0, 0, W, H), d = im.data;
    for (var i = 0; i < d.length; i += 4) { d[i] -= 2; d[i + 1] -= 2; d[i + 2] -= 2; }
    w.putImageData(im, 0, 0);
  }
  function hsl(h, s, l, a) { return 'hsla(' + (h % 360) + ',' + s + '%,' + l + '%,' + (a == null ? 1 : a) + ')'; }
  // Glow line: wide faint stroke under a thin bright one, added on (like the old additive blits).
  function glow(path, color, width, core) {
    w.globalCompositeOperation = 'lighter'; w.lineJoin = w.lineCap = 'round';
    w.strokeStyle = color; w.globalAlpha = 0.25; w.lineWidth = width * 3 * S; path(); w.stroke();
    w.globalAlpha = 1; w.lineWidth = width * S; path(); w.stroke();
    if (core) { w.strokeStyle = core; w.lineWidth = Math.max(1, width * 0.4 * S); path(); w.stroke(); }
    w.globalCompositeOperation = 'source-over';
  }
  function hline(y, amp, x0, x1) { return function () { w.beginPath(); for (var i = 0; i < N; i++) { var x = x0 + (x1 - x0) * i / (N - 1), v = y + wave[i] * amp; i ? w.lineTo(x, v) : w.moveTo(x, v); } }; }
  function loop(cx, cy, r, amp, spin) { return function () { w.beginPath(); for (var i = 0; i <= N; i++) { var a = i / N * 6.283 + (spin || 0), rr = r + wave[i % N] * amp; i ? w.lineTo(cx + Math.cos(a) * rr, cy + Math.sin(a) * rr) : w.moveTo(cx + Math.cos(a) * rr, cy + Math.sin(a) * rr); } w.closePath(); }; }
  function tint(r, g, b) { w.globalCompositeOperation = 'multiply'; w.fillStyle = 'rgb(' + r + ',' + g + ',' + b + ')'; w.fillRect(0, 0, W, H); w.globalCompositeOperation = 'source-over'; }
  function blob(x, y, r, color) { var g = w.createRadialGradient(x, y, 0, x, y, r); g.addColorStop(0, color); g.addColorStop(1, 'rgba(0,0,0,0)'); w.globalCompositeOperation = 'lighter'; w.fillStyle = g; w.fillRect(x - r, y - r, r * 2, r * 2); w.globalCompositeOperation = 'source-over'; }

  var presets = [
    // Red swirl that winds into the middle (Ambience-style).
    { name: 'Swirl', draw: function () {
      feedback(1.035 + 0.02 * kick, 0.045 + 0.02 * Math.sin(t * 0.4), 0, 0, 0.94);
      tint(255, 235, 225);
      var h = 8 + 14 * Math.sin(t * 0.25);
      glow(loop(W / 2, H / 2, M * 0.16, M * 0.11, t * 0.8), hsl(h, 100, 52), 2.2, hsl(h + 30, 100, 80));
      glow(loop(W / 2, H / 2, M * 0.045, M * 0.04, -t * 1.3), hsl(h + 10, 100, 50, 0.8), 1.4);
      if (kick > 0.85) glow(loop(W / 2, H / 2, M * 0.33, M * 0.05, -t), hsl(h + 20, 100, 45, 0.8), 1.4);
    } },
    { name: 'Swirl Blue', draw: function () {
      feedback(1.03 + 0.02 * kick, -0.05 - 0.02 * Math.sin(t * 0.35), 0, 0, 0.94);
      tint(220, 238, 255);
      var h = 205 + 25 * Math.sin(t * 0.2);
      glow(loop(W / 2, H / 2, M * 0.17, M * 0.12, -t * 0.7), hsl(h, 100, 55), 2.2, hsl(h - 20, 100, 85));
      glow(loop(W / 2, H / 2, M * 0.045, M * 0.04, t * 1.3), hsl(h + 15, 100, 55, 0.8), 1.4);
    } },
    // Rippling blue water with a wave across it.
    { name: 'Water', draw: function () {
      tc.globalCompositeOperation = 'copy'; tc.drawImage(work, 0, 0); clear();
      var strips = 30, sh = H / strips; w.globalAlpha = 0.93;
      for (var s = 0; s < strips; s++) { var y = s * sh, off = Math.sin(s * 0.55 + t * 2.4) * 2.2 * S; w.drawImage(tmp, 0, y, W, sh + 1, off - W * 0.006, (y - H / 2) * 1.012 + H / 2, W * 1.012, sh * 1.012 + 1); }
      w.globalAlpha = 1; tint(205, 225, 255);
      glow(hline(H * 0.5, H * 0.28, 0, W), hsl(195 + 20 * Math.sin(t * 0.3), 100, 60), 1.8, '#dff6ff');
    } },
    // Waves that fall away down the screen in shifting colors.
    { name: 'Falloff', draw: function () {
      feedback(1, 0, 0, 2.2 * S, 0.955, 1.012);
      glow(hline(H * 0.16, H * 0.12, 0, W), hsl(t * 25, 95, 58), 1.6, hsl(t * 25, 100, 85));
    } },
    // Colors spun together with turning loops.
    { name: 'Blender', draw: function () {
      feedback(1.02 + 0.025 * kick, 0.06 * Math.sin(t * 0.45), 0, 0, 0.93);
      for (var k = 0; k < 3; k++) {
        var a = t * 0.9 + k * 2.094, cx = W / 2 + Math.cos(a) * M * 0.22, cy = H / 2 + Math.sin(a * 1.3) * M * 0.18;
        glow(loop(cx, cy, M * 0.07, M * 0.06, t * (k + 1)), hsl(t * 30 + k * 120, 100, 55), 1.5);
      }
    } },
    // Flying through stars.
    { name: 'Warp', draw: function () {
      feedback(1.065 + 0.03 * kick, 0.004, 0, 0, 0.9);
      w.globalCompositeOperation = 'lighter';
      var n = 4 + (kick * 22 | 0);
      for (var i = 0; i < n; i++) { var a = Math.random() * 6.283, r = Math.random() * M * 0.12; w.fillStyle = hsl(200 + Math.random() * 60, 100, 70 + Math.random() * 30); w.fillRect(W / 2 + Math.cos(a) * r, H / 2 + Math.sin(a) * r, 1.6 * S, 1.6 * S); }
      w.globalCompositeOperation = 'source-over';
      glow(loop(W / 2, H / 2, M * 0.05, M * 0.04, t), hsl(220, 100, 70, 0.7), 1);
    } },
    // Slow smoke and soft lights.
    { name: 'Anon', draw: function () {
      feedback(1.012, -0.006, 0, -0.6 * S, 0.965);
      for (var k = 0; k < 3; k++) {
        var a = t * (0.3 + k * 0.13) + k * 2, x = W / 2 + Math.cos(a) * W * 0.28, y = H / 2 + Math.sin(a * 1.4) * H * 0.25;
        blob(x, y, M * (0.08 + 0.05 * bands[k * 4]), hsl(260 + k * 50 + 30 * Math.sin(t * 0.1), 80, 50, 0.22));
      }
      glow(hline(H * 0.5, H * 0.1, W * 0.1, W * 0.9), hsl(280, 60, 70, 0.35), 0.8);
    } },
    // Classic spectrum bars with falling peak caps.
    { name: 'Bars', draw: function () {
      clear();
      var n = 24, gap = W * 0.008, bw = (W * 0.92 - gap * (n - 1)) / n, x0 = W * 0.04, base = H * 0.9, top = H * 0.08;
      var g = w.createLinearGradient(0, base, 0, top); g.addColorStop(0, '#0a3'); g.addColorStop(0.55, '#ee0'); g.addColorStop(1, '#f20');
      for (var i = 0; i < n; i++) {
        var v = bands[Math.floor(i * 32 / n)], p = peaks[Math.floor(i * 32 / n)], x = x0 + i * (bw + gap), hgt = v * (base - top);
        w.fillStyle = g; w.fillRect(x, base - hgt, bw, hgt);
        w.fillStyle = 'rgba(0,0,0,.45)'; for (var y = base - 3 * S; y > base - hgt; y -= 5 * S) w.fillRect(x, y, bw, 1.2 * S);
        w.fillStyle = '#fff'; w.fillRect(x, base - p * (base - top) - 3 * S, bw, 2.5 * S);
        w.fillStyle = 'rgba(30,200,60,.12)'; w.fillRect(x, base + 2 * S, bw, hgt * 0.15);
      }
    } },
    // A green-blue wave breathing mist upward.
    { name: 'Ocean Mist', draw: function () {
      feedback(1.006, 0, 0, -1.6 * S, 0.94, 1.004);
      tint(200, 255, 240);
      glow(hline(H * 0.6, H * 0.18, 0, W), hsl(165 + 25 * Math.sin(t * 0.2), 100, 55), 2, '#e8fff8');
    } },
    // A wave throwing flames.
    { name: 'Fire Storm', draw: function () {
      feedback(1.012, 0, 0, -2.4 * S, 0.93, 1.01);
      tint(255, 215, 150);
      glow(hline(H * 0.72, H * 0.14, 0, W), hsl(45, 100, 60), 2.4, '#fff6c0');
    } },
    // Oscilloscope.
    { name: 'Scope', draw: function () {
      feedback(1, 0, 0, 0, 0.55);
      w.strokeStyle = 'rgba(40,120,60,.35)'; w.lineWidth = 1; w.beginPath();
      for (var gx = 1; gx < 8; gx++) { w.moveTo(W * gx / 8, 0); w.lineTo(W * gx / 8, H); } for (var gy = 1; gy < 6; gy++) { w.moveTo(0, H * gy / 6); w.lineTo(W, H * gy / 6); } w.stroke();
      glow(hline(H * 0.5, H * 0.34, 0, W), '#3f6', 1.6, '#dfffe6');
    } },
    // Mirrored four ways (Battery-style kaleidoscope).
    { name: 'Kaleido', draw: function () {
      feedback(1.025 + 0.02 * kick, 0.012, 0, 0, 0.93);
      var h = t * 40;
      for (var q = 0; q < 4; q++) {
        w.setTransform(q & 1 ? -1 : 1, 0, 0, q & 2 ? -1 : 1, q & 1 ? W : 0, q & 2 ? H : 0);
        glow(function () { w.beginPath(); for (var i = 0; i < N; i++) { var a = i / (N - 1) * 1.57, r = M * (0.12 + 0.2 * i / N) + wave[i] * M * 0.08; i ? w.lineTo(W / 2 + Math.cos(a) * r, H / 2 + Math.sin(a) * r) : w.moveTo(W / 2 + Math.cos(a) * r, H / 2 + Math.sin(a) * r); } }, hsl(h, 100, 55), 1.4);
      }
      w.setTransform(1, 0, 0, 1, 0, 0);
    } },
    // Rings fall into the center on every beat.
    { name: 'Event Horizon', draw: function () {
      feedback(0.965, 0.035, 0, 0, 0.94);
      if (newBeat()) rings.push({ r: M * 0.55, h: 260 + Math.random() * 60 });
      rings = rings.filter(function (o) { o.r *= 0.985; return o.r > 4; });
      rings.forEach(function (o) { glow(loop(W / 2, H / 2, o.r, M * 0.03, t), hsl(o.h, 100, 65, 0.6), 1); });
      glow(loop(W / 2, H / 2, M * 0.38, M * 0.08, -t * 0.5), hsl(290 + 30 * Math.sin(t * 0.3), 100, 62), 1.8, '#fbe8ff');
      blob(W / 2, H / 2, M * 0.06, 'rgba(0,0,0,1)');
    } },
    // Soft color fields that throb with the music (Musical Colors-style).
    { name: 'Musical Colors', draw: function () {
      feedback(1.01, 0.003, 0, 0, 0.94);
      for (var k = 0; k < 5; k++) {
        var x = W * (0.12 + 0.19 * k) + Math.sin(t * 0.5 + k) * W * 0.08, y = H / 2 + Math.cos(t * 0.4 + k * 1.7) * H * 0.28;
        blob(x, y, M * (0.18 + 0.4 * bands[k * 5]), hsl(t * 12 + k * 72, 100, 50, 0.18));
      }
    } },
    // Spectrum spokes around a ring, trailing outward.
    { name: 'Spectrum Ring', draw: function () {
      feedback(1.025, 0.01, 0, 0, 0.9);
      w.globalCompositeOperation = 'lighter'; w.lineCap = 'round'; w.lineWidth = 2.2 * S;
      for (var i = 0; i < 64; i++) {
        var v = bands[i % 32], a = i / 64 * 6.283 + t * 0.2, r0 = M * 0.14, r1 = r0 + v * M * 0.24;
        w.strokeStyle = hsl(180 + i * 3 + t * 20, 100, 60);
        w.beginPath(); w.moveTo(W / 2 + Math.cos(a) * r0, H / 2 + Math.sin(a) * r0); w.lineTo(W / 2 + Math.cos(a) * r1, H / 2 + Math.sin(a) * r1); w.stroke();
      }
      w.globalCompositeOperation = 'source-over';
    } }
  ];

  function render() { ctx.imageSmoothingEnabled = true; ctx.imageSmoothingQuality = 'high'; ctx.drawImage(work, 0, 0, canvas.width, canvas.height); }
  function step(dt) { t += dt; audio(dt); presets[idx].draw(); }
  function frame(now) {
    var dt = Math.min(0.05, (now - (last || now)) / 1000); last = now;
    step(dt); render();
    if (running) raf = requestAnimationFrame(frame);
  }
  function warm() { for (var k = 0; k < 90; k++) step(1 / 60); render(); }
  size();
  return {
    presets: presets.map(function (p) { return p.name; }),
    get preset() { return idx; },
    set: function (i) { idx = (i + presets.length) % presets.length; rings = []; dots = []; clear(); if (!running) warm(); },
    play: function () { if (!running) { running = true; last = 0; raf = requestAnimationFrame(frame); } },
    pause: function () { running = false; cancelAnimationFrame(raf); },
    get running() { return running; },
    resize: function () { size(); },
    still: warm
  };
}
