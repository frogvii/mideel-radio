/* Mideel Radio visualizer engine. Original presets in the style of late-90s/2000s
   media-player visualizations. Audio is simulated (the music plays inside Spotify,
   so the page can't hear it): a ~118 BPM pulse drives everything. */
function MideelViz(canvas, opts) {
  opts = opts || {};
  var ctx = canvas.getContext('2d');
  var buf = document.createElement('canvas'), b = buf.getContext('2d');
  var tmp = document.createElement('canvas'), tc = tmp.getContext('2d');
  var W = 0, H = 0, img = null, t = 0, last = 0, raf = 0, running = false;
  var bands = new Float32Array(32), target = new Float32Array(32), peaks = new Float32Array(32), wave = new Float32Array(128);
  var kick = 0, stars = [], fire = null, idx = opts.preset || 0;

  function size() {
    var cw = canvas.clientWidth || 640, ch = canvas.clientHeight || 360;
    canvas.width = cw; canvas.height = ch;
    var long = opts.res || 200;
    if (cw >= ch) { W = long; H = Math.max(40, Math.round(long * ch / cw)); }
    else { H = long; W = Math.max(40, Math.round(long * cw / ch)); }
    buf.width = tmp.width = W; buf.height = tmp.height = H;
    img = b.createImageData(W, H); fire = new Uint8Array(W * H);
    b.fillStyle = '#000'; b.fillRect(0, 0, W, H);
  }
  function audio(dt) {
    var ph = (t * 118 / 60) % 1; kick = Math.exp(-ph * 7);
    for (var i = 0; i < 32; i++) {
      if (Math.random() < dt * 6) target[i] = Math.random() * (1 - i / 48);
      var k = i < 6 ? kick * (1 - i / 6) : 0;
      bands[i] += (Math.min(1, target[i] * 0.8 + k) - bands[i]) * Math.min(1, dt * 14);
      peaks[i] = Math.max(bands[i], peaks[i] - dt * 0.5);
    }
    for (var j = 0; j < 128; j++) wave[j] = (Math.sin(j * 0.21 + t * 9) * 0.5 + Math.sin(j * 0.07 - t * 4) * 0.3 + (Math.random() - 0.5) * 0.25) * (0.4 + kick * 0.8);
  }
  function hsl(h, s, l) { // -> [r,g,b]
    h = ((h % 360) + 360) % 360 / 60; var c = (1 - Math.abs(2 * l - 1)) * s, x = c * (1 - Math.abs(h % 2 - 1)), m = l - c / 2, r, g, bl;
    if (h < 1) { r = c; g = x; bl = 0; } else if (h < 2) { r = x; g = c; bl = 0; } else if (h < 3) { r = 0; g = c; bl = x; } else if (h < 4) { r = 0; g = x; bl = c; } else if (h < 5) { r = x; g = 0; bl = c; } else { r = c; g = 0; bl = x; }
    return [(r + m) * 255 | 0, (g + m) * 255 | 0, (bl + m) * 255 | 0];
  }
  function put(i, c) { var d = img.data; d[i] = c[0]; d[i + 1] = c[1]; d[i + 2] = c[2]; d[i + 3] = 255; }

  function vortex(hue, sat) { // posterized twisting arms, 4 shades + black
    var pal = [[0, 0, 0], hsl(hue, sat, .13), hsl(hue, sat, .24), hsl(hue, sat, .4), hsl(hue, sat, .56)];
    var cx = W / 2 + Math.sin(t * .3) * W * .04, cy = H / 2 + Math.cos(t * .37) * H * .04, s = Math.min(W, H);
    for (var y = 0, i = 0; y < H; y++) for (var x = 0; x < W; x++, i += 4) {
      var dx = x - cx, dy = y - cy, r = Math.sqrt(dx * dx + dy * dy) / s + .001, a = Math.atan2(dy, dx);
      a += .9 * Math.sin(r * 5 - t * .8) + .25 * Math.sin(dx * .09 + t * 1.3) * r * 3;
      var v = Math.sin(a * 6 + Math.log(r) * 2.2 - t * 1.4) + Math.sin(a * 13 - Math.log(r) * 1.4 + t * 2.1) * .35 + kick * .35 + (r < .04 ? 1 : 0);
      put(i, pal[v > 1.12 ? 4 : v > .82 ? 3 : v > .45 ? 2 : v > .05 ? 1 : 0]);
    }
    b.putImageData(img, 0, 0);
  }
  function feedback(zoom, rot, fade) { // copy last frame back in, slightly zoomed and turned
    tc.clearRect(0, 0, W, H); tc.drawImage(buf, 0, 0);
    b.fillStyle = '#000'; b.fillRect(0, 0, W, H);
    b.save(); b.globalAlpha = fade; b.translate(W / 2, H / 2); b.rotate(rot); b.scale(zoom, zoom); b.translate(-W / 2, -H / 2); b.drawImage(tmp, 0, 0); b.restore();
  }
  var rings = [], blobs = null, lastBeat = -1;

  var presets = [
    { name: 'Vortex', draw: function () { vortex(358 + (t * 4 % 360), 1); } },
    { name: 'Vortex Ice', draw: function () { vortex(200 + Math.sin(t * .1) * 20, .9); } },
    { name: 'Vortex Toxic', draw: function () { vortex(95 + Math.sin(t * .1) * 25, 1); } },
    { name: 'Plasma', draw: function () {
      for (var y = 0, i = 0; y < H; y++) for (var x = 0; x < W; x++, i += 4) {
        var dx = x - W / 2, dy = y - H / 2;
        var v = Math.sin(x * .06 + t) + Math.sin(y * .07 - t * 1.3) + Math.sin((x + y) * .04 + t * .7) + Math.sin(Math.sqrt(dx * dx + dy * dy) * .09 - t * 2 - kick);
        var q = Math.floor((v + 4) * 2) / 16; // posterize to 16 steps
        put(i, hsl(q * 360 + t * 30, .9, .25 + q * .35));
      }
      b.putImageData(img, 0, 0);
    } },
    { name: 'Spectrum', draw: function () {
      b.fillStyle = 'rgba(0,0,0,.55)'; b.fillRect(0, 0, W, H);
      var n = 24, gap = Math.max(1, W / n * .2), bw = W / n - gap, base = H * .72;
      for (var i = 0; i < n; i++) {
        var h = bands[i] * base * .95, x = i * (bw + gap) + gap / 2;
        for (var y = 0; y < h; y += 3) { var f = y / base; b.fillStyle = f > .75 ? '#ff3030' : f > .5 ? '#ffd020' : '#20e060'; b.fillRect(x, base - y - 2, bw, 2); }
        b.fillStyle = '#fff'; b.fillRect(x, base - peaks[i] * base * .95 - 3, bw, 1.5);
        b.fillStyle = 'rgba(32,224,96,.18)'; b.fillRect(x, base + 2, bw, h * .35);
      }
    } },
    { name: 'Scope', draw: function () { // waveform with zooming feedback trails
      tc.clearRect(0, 0, W, H); tc.drawImage(buf, 0, 0);
      b.fillStyle = '#000'; b.fillRect(0, 0, W, H);
      b.save(); b.globalAlpha = .9; b.translate(W / 2, H / 2); b.rotate(.01); b.scale(1.04, 1.04); b.translate(-W / 2, -H / 2); b.drawImage(tmp, 0, 0); b.restore();
      b.fillStyle = 'rgba(0,0,20,.08)'; b.fillRect(0, 0, W, H);
      var c = hsl(190 + Math.sin(t * .3) * 80, 1, .6); b.strokeStyle = 'rgb(' + c + ')'; b.lineWidth = 1.5; b.beginPath();
      for (var j = 0; j < 128; j++) { var x = j / 127 * W, y = H / 2 + wave[j] * H * .35; j ? b.lineTo(x, y) : b.moveTo(x, y); }
      b.stroke();
    } },
    { name: 'Warp', draw: function () {
      if (!stars.length) for (var k = 0; k < 220; k++) stars.push({ x: Math.random() * 2 - 1, y: Math.random() * 2 - 1, z: Math.random() });
      b.fillStyle = 'rgba(0,0,0,.22)'; b.fillRect(0, 0, W, H);
      var sp = .006 + kick * .03;
      stars.forEach(function (s) {
        var pz = s.z; s.z -= sp; if (s.z < .02) { s.x = Math.random() * 2 - 1; s.y = Math.random() * 2 - 1; s.z = 1; pz = 1; }
        var x = W / 2 + s.x / s.z * W * .3, y = H / 2 + s.y / s.z * H * .3, px = W / 2 + s.x / pz * W * .3, py = H / 2 + s.y / pz * H * .3;
        var c = hsl(200 + s.x * 80 + t * 20, .9, .6 + (1 - s.z) * .35); b.strokeStyle = 'rgb(' + c + ')'; b.lineWidth = 1 + (1 - s.z) * 2;
        b.beginPath(); b.moveTo(px, py); b.lineTo(x, y); b.stroke();
      });
    } },
    { name: 'Tunnel', draw: function () { // checkered tunnel flying forward
      var cx = W / 2 + Math.sin(t * .7) * W * .15, cy = H / 2 + Math.cos(t * .5) * H * .15, hue = 280 + Math.sin(t * .2) * 60;
      var pa = hsl(hue, .9, .5), pb = hsl(hue + 40, .9, .2);
      for (var y = 0, i = 0; y < H; y++) for (var x = 0; x < W; x++, i += 4) {
        var dx = x - cx, dy = y - cy, d = Math.sqrt(dx * dx + dy * dy) + .5;
        var u = (Math.atan2(dy, dx) / Math.PI * 8 + t * .6), v = 40 / d * 10 + t * (3 + kick * 4);
        var c = ((Math.floor(u) + Math.floor(v)) & 1) ? pa : pb, sh = Math.min(1, d / (Math.min(W, H) * .5));
        sh = Math.round(sh * 4) / 4;
        img.data[i] = c[0] * sh; img.data[i + 1] = c[1] * sh; img.data[i + 2] = c[2] * sh; img.data[i + 3] = 255;
      }
      b.putImageData(img, 0, 0);
    } },
    { name: 'Kaleido', draw: function () { // 8-way mirrored plasma
      var cx = W / 2, cy = H / 2, seg = Math.PI / 4;
      for (var y = 0, i = 0; y < H; y++) for (var x = 0; x < W; x++, i += 4) {
        var dx = x - cx, dy = y - cy, r = Math.sqrt(dx * dx + dy * dy), a = Math.atan2(dy, dx) + t * .2;
        a = Math.abs(((a % (2 * seg)) + 2 * seg) % (2 * seg) - seg);
        var px = Math.cos(a) * r, py = Math.sin(a) * r;
        var v = Math.sin(px * .08 + t) + Math.sin(py * .11 - t * 1.4) + Math.sin((px + py) * .05 + t * .6) + kick * .6;
        var q = Math.floor((v + 3.6) * 1.6) / 11;
        put(i, hsl(q * 300 + t * 25, .95, Math.max(.05, q * .6)));
      }
      b.putImageData(img, 0, 0);
    } },
    { name: 'Ribbons', draw: function () { // twisting ribbons with smeared trails
      feedback(1.015, -.004, .93);
      for (var k = 0; k < 3; k++) {
        var c = hsl(t * 40 + k * 120, 1, .6); b.strokeStyle = 'rgb(' + c + ')'; b.lineWidth = 2 + kick * 2; b.beginPath();
        for (var j = 0; j <= 60; j++) {
          var x = j / 60 * W, y = H / 2 + Math.sin(j * .18 + t * (1.5 + k * .4) + k * 2) * H * (.18 + .1 * Math.sin(t * .5 + k)) + Math.sin(j * .05 - t) * H * .1;
          j ? b.lineTo(x, y) : b.moveTo(x, y);
        }
        b.stroke();
      }
    } },
    { name: 'Pulse', draw: function () { // a ring fires out on every beat
      feedback(1.01, .003, .9);
      var beat = Math.floor(t * 118 / 60); if (beat !== lastBeat) { lastBeat = beat; rings.push({ r: 2, h: t * 50 }); }
      rings.forEach(function (g) { g.r += 1.3 + g.r * .025; var c = hsl(g.h, 1, .6); b.strokeStyle = 'rgb(' + c + ')'; b.lineWidth = 2.5; b.beginPath(); b.arc(W / 2, H / 2, g.r, 0, 7); b.stroke(); });
      rings = rings.filter(function (g) { return g.r < Math.max(W, H); });
      var c2 = hsl(t * 50, 1, .5 + kick * .3); b.fillStyle = 'rgb(' + c2 + ')'; b.beginPath(); b.arc(W / 2, H / 2, 4 + kick * 8, 0, 7); b.fill();
    } },
    { name: 'Lava', draw: function () { // posterized metaballs
      if (!blobs) { blobs = []; for (var k = 0; k < 6; k++) blobs.push({ p: Math.random() * 6, q: Math.random() * 6, s: .3 + Math.random() * .5 }); }
      var pts = blobs.map(function (o) { return [W / 2 + Math.sin(t * o.s + o.p) * W * .38, H / 2 + Math.cos(t * o.s * 1.3 + o.q) * H * .38]; });
      var hue = 20 + Math.sin(t * .1) * 20, pal = [hsl(hue + 300, .6, .06), hsl(hue, 1, .25), hsl(hue + 10, 1, .45), hsl(hue + 30, 1, .62), hsl(hue + 45, 1, .82)];
      var rad = Math.min(W, H) * (.17 + kick * .03);
      for (var y = 0, i = 0; y < H; y++) for (var x = 0; x < W; x++, i += 4) {
        var f = 0;
        for (var k2 = 0; k2 < 6; k2++) { var dx = x - pts[k2][0], dy = y - pts[k2][1]; f += rad * rad / (dx * dx + dy * dy + 1); }
        put(i, pal[f > 2.6 ? 4 : f > 1.6 ? 3 : f > 1 ? 2 : f > .6 ? 1 : 0]);
      }
      b.putImageData(img, 0, 0);
    } },
    { name: 'Inferno', draw: function () { // classic cellular fire
      for (var x = 0; x < W; x++) fire[(H - 1) * W + x] = Math.min(255, 200 + bands[x * 32 / W | 0] * 80 + Math.random() * 30);
      for (var y = H - 2; y >= 0; y--) for (var x2 = 0; x2 < W; x2++) {
        var sx = Math.min(W - 1, Math.max(0, x2 + (Math.random() * 3 | 0) - 1)); // pull from a random cell below
        fire[y * W + x2] = Math.max(0, fire[(y + 1) * W + sx] - (Math.random() * 7.5 * 112 / H | 0));
      }
      for (var i = 0, p = 0; i < W * H; i++, p += 4) {
        var v = fire[i], q = (v >> 4) << 4; // posterized
        img.data[p] = Math.min(255, q * 1.6); img.data[p + 1] = Math.max(0, Math.min(255, (q - 90) * 1.6)); img.data[p + 2] = Math.max(0, (q - 200) * 4); img.data[p + 3] = 255;
      }
      b.putImageData(img, 0, 0);
    } }
  ];

  function frame(now) {
    var dt = Math.min(.05, (now - (last || now)) / 1000); last = now; t += dt;
    audio(dt); presets[idx].draw();
    ctx.imageSmoothingEnabled = false; ctx.drawImage(buf, 0, 0, canvas.width, canvas.height);
    if (running) raf = requestAnimationFrame(frame);
  }
  size();
  var api = {
    presets: presets.map(function (p) { return p.name; }),
    get preset() { return idx; },
    set: function (i) { idx = (i + presets.length) % presets.length; stars = []; rings = []; blobs = null; b.fillStyle = '#000'; b.fillRect(0, 0, W, H); if (fire) fire.fill(0); if (!running) { audio(.016); for (var k = 0; k < 40; k++) { t += .02; audio(.02); presets[idx].draw(); } ctx.drawImage(buf, 0, 0, canvas.width, canvas.height); } },
    play: function () { if (!running) { running = true; last = 0; raf = requestAnimationFrame(frame); } },
    pause: function () { running = false; cancelAnimationFrame(raf); },
    get running() { return running; },
    resize: function () { size(); },
    still: function () { for (var k = 0; k < 40; k++) { t += .02; audio(.02); presets[idx].draw(); } ctx.imageSmoothingEnabled = false; ctx.drawImage(buf, 0, 0, canvas.width, canvas.height); }
  };
  return api;
}
