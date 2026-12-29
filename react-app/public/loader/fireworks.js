/* Precis page-loading animation -- "New Year fireworks", behaviour.
 *
 * Pairs with fireworks.css. A small crew strikes matches, lights the fuses,
 * runs for it, and the rockets go up. The fourth scene in public/loader/, with
 * the same contract as the others, so the app does not know which it has:
 *
 *   PrecisLoader.mount(target?, options?)  -> handle
 *   PrecisLoader.destroy(target?, options?)
 *
 * Everything on screen is worked out from the time since the show began, never
 * carried over from the previous frame. Two reasons: the boot splash and the
 * app's own loader are separate mounts, one fading into the other, and have to
 * be showing the same picture; and any instant can be drawn on its own, which
 * is what reduced motion gets (and `options.at`, for looking at one moment).
 */
(function (global) {
  'use strict';

  var TAU = Math.PI * 2;

  /* ---- the running order, in seconds ----------------------------------
   * App.jsx holds the loader for about five seconds, so the story is told by
   * then: the first shell bursts at 2.9 and the year is spelled out by 4.4.
   * A slower load just gets more fireworks. */
  var STRIKE = 0.55;      // match catches
  var REACH = 0.8;        // starts leaning in to the fuse
  var LIT = 1.2;          // fuse catches
  var RUN = 1.36;
  var RUN_FOR = 0.95;
  var LAUNCH = 2.2;
  var RISE = 0.7;
  var YEAR_LAUNCH = 3.1;
  var YEAR_AT = 3.85;
  var YEAR_LIFE = 3.4;
  var YEAR_EVERY = 8;
  var FILL_FROM = 3.6;    // from here the sky is kept busy until the page is ready
  var FILL_EVERY = 0.62;
  var STILL_AT = 4.6;     // the one frame shown under reduced motion

  var FADE_MS = 420;
  var FINALE_MS = 1450;
  /* StrictMode mounts, tears down and remounts in development; a loader that
     was up for a few frames goes without an exit, as in the other scenes. */
  var MIN_VISIBLE_MS = 500;

  var CREW = [
    { coat: '#e5533d', hat: '#ffd166', scarf: '#ffd166', skin: '#f2c29b', late: 0 },
    { coat: '#2f9e8f', hat: '#f4f1e8', scarf: '#e5533d', skin: '#8d5a3b', late: 0.14 },
    { coat: '#f0a63a', hat: '#d8435b', scarf: '#f4f1e8', skin: '#c98d62', late: 0.07 },
    { coat: '#5b8def', hat: '#ef6a3a', scarf: '#ffd166', skin: '#f5d0b0', late: 0.2 }
  ];

  var PALETTES = [
    ['#ffcf5c', '#ff8a3d'],
    ['#ff5f6d', '#ffd9a0'],
    ['#5fe0c5', '#d9fff2'],
    ['#6db5ff', '#ffffff'],
    ['#ff86c8', '#ffe08a'],
    ['#a6ec6a', '#fff3b0']
  ];

  var STYLES = ['peony', 'willow', 'ring', 'crackle'];

  var KICKERS = [
    [0, 'Striking a match'],
    [REACH, 'Lighting the fuse'],
    [RUN, 'Run!'],
    [LAUNCH + RISE, 'Kaboom!'],
    [YEAR_AT + 0.7, 'Assembling today’s edition']
  ];

  /* The year is set in dots rather than sampled from a font: reading pixels
     back off a canvas is blurred or blocked by some privacy settings. */
  var DIGITS = [
    '01110100011000110001100011000101110', '00100011000010000100001000010001110',
    '01110100010000100010001000100011111', '01110100010000100110000011000101110',
    '00010001100101010010111110001000010', '11111100001111000001000011000101110',
    '01110100001000011110100011000101110', '11111000010001000100010000100001000',
    '01110100011000101110100011000101110', '01110100011000101111000010000101110'
  ];

  /* ---- small maths ---------------------------------------------------- */

  function clamp(v, lo, hi) { return v < lo ? lo : v > hi ? hi : v; }
  function span(t, from, to) { return clamp((t - from) / (to - from), 0, 1); }
  function smooth(p) { return p * p * (3 - 2 * p); }
  function mix(a, b, p) { return a + (b - a) * p; }

  function sequence(seed) {
    var state = (seed * 7919 + 17) % 2147483648;
    function next() {
      state = (state * 1103515245 + 12345) % 2147483648;
      return state / 2147483648;
    }
    next(); next();
    return next;
  }

  /* A repeatable stand-in for noise: the same n always gives the same value. */
  function hash(n) {
    var v = Math.sin(n * 127.1 + 11.7) * 43758.5453;
    return v - Math.floor(v);
  }

  function prefersReducedMotion() {
    return (
      typeof global.matchMedia === 'function' &&
      global.matchMedia('(prefers-reduced-motion: reduce)').matches
    );
  }

  function el(tag, className) {
    var node = document.createElement(tag);
    if (className) node.className = className;
    return node;
  }

  function newYear() {
    var now = new Date();
    // In December the year being celebrated is the next one.
    return now.getFullYear() + (now.getMonth() === 11 ? 1 : 0);
  }

  /* ---- layout --------------------------------------------------------- */

  function layoutFor(w, h) {
    var wide = w >= 620;
    var ground = Math.max(h * 0.5, Math.min(h * 0.76, h - 165));
    var size = Math.min(h * 0.155, w * (wide ? 0.1 : 0.21), 150);
    var pads = wide ? [0.3, 0.42, 0.58, 0.7] : [0.41, 0.59];
    var cast = wide ? [0, 1, 2, 3] : [0, 3];
    var radius = Math.min(w * 0.36, ground * 0.5);
    var bursts = wide
      ? [[0.2, 0.36], [0.4, 0.2], [0.62, 0.3], [0.82, 0.24]]
      : [[0.3, 0.3], [0.7, 0.42]];

    var crew = pads.map(function (pad, i) {
      var member = CREW[cast[i]];
      var side = pad < 0.5 ? -1 : 1; // which side of the rocket, and which way out
      var padX = pad * w;
      var from = padX + side * size * 0.62;
      var to = clamp(from + side * size * 2.5, size * 0.42, w - size * 0.42);
      return {
        look: member, side: side, padX: padX, from: from, to: to,
        shell: {
          launch: LAUNCH + member.late, at: LAUNCH + member.late + RISE,
          x0: padX, y0: ground - size * 0.3,
          x: bursts[i][0] * w, y: bursts[i][1] * ground,
          radius: radius, style: STYLES[i % STYLES.length],
          colors: PALETTES[i], seed: i + 1, hero: true
        }
      };
    });

    return { w: w, h: h, ground: ground, size: size, radius: radius, crew: crew, wide: wide };
  }

  function groundAt(L, x) {
    // A low rise in the middle, so the crew run very slightly downhill.
    var p = x / L.w - 0.5;
    return L.ground + p * p * L.size * 0.5;
  }

  /* ---- shells --------------------------------------------------------- */

  function fillShell(L, n) {
    var next = sequence(n + 40);
    var at = FILL_FROM + n * FILL_EVERY + RISE + next() * 0.2;
    // Off to the sides while the year is up, so nothing bursts across it.
    var since = (at - YEAR_AT) % YEAR_EVERY;
    var yearUp = (since > -1.4 && since < YEAR_LIFE - 0.4) || since > YEAR_EVERY - 1.4;
    var room = yearUp ? 0.12 : 0.36;
    var x = 0.06 + next() * room;
    x = (n % 2 ? 1 - x : x) * L.w;
    // A phone has no sides to speak of; there they go underneath instead.
    var high = yearUp && !L.wide ? 0.64 : 0.14;
    return {
      launch: at - RISE, at: at,
      x0: x + (next() - 0.5) * L.w * 0.12, y0: L.ground,
      x: x, y: (high + next() * (high > 0.5 ? 0.12 : 0.42)) * L.ground,
      radius: L.radius * (0.45 + next() * 0.4),
      style: STYLES[Math.floor(next() * STYLES.length)],
      colors: PALETTES[Math.floor(next() * PALETTES.length)],
      seed: n + 40
    };
  }

  var LIFE = { peony: 1.8, willow: 2.8, ring: 1.7, crackle: 2.1 };

  /* Directions spread over a sphere and seen flat, which is what gives a real
     burst its dense rim. Built once per shell and kept on it. */
  function sparksOf(shell) {
    if (shell.sparks) return shell.sparks;
    var next = sequence(shell.seed);
    var count = shell.style === 'willow' ? 76 : shell.hero ? 130 : 90;
    var sparks = [];
    for (var i = 0; i < count; i++) {
      var angle = next() * TAU;
      var reach = Math.sqrt(1 - Math.pow(next() * 2 - 1, 2));
      var color = i % 4 === 0 ? 1 : 0;
      if (shell.style === 'ring') {
        color = i % 3 === 0 ? 1 : 0;
        angle = i / count * TAU * 3;
        reach = color ? 0.42 * reach : 1;
      }
      reach *= 0.9 + next() * 0.14;
      sparks.push({
        x: Math.cos(angle) * reach,
        y: Math.sin(angle) * reach * (shell.style === 'ring' && !color ? 0.5 : 1),
        color: color, salt: next()
      });
    }
    shell.sparks = sparks;
    return sparks;
  }

  function drawRise(c, L, shell, t) {
    var until = Math.min(t, shell.at);
    c.lineCap = 'round';
    for (var k = 0; k < 60; k++) {
      var then = t - k * 0.007;
      if (then > until || then < shell.launch) continue;
      var p = riseAt(shell, then);
      var age = t - then;
      var fade = 1 - k / 60;
      c.globalAlpha = fade * 0.6;
      c.fillStyle = k < 10 ? '#fff4cf' : '#ffab45';
      c.beginPath();
      c.arc(
        p.x + (hash(Math.floor(then * 240)) - 0.5) * age * L.size * 0.5,
        p.y + age * L.size * 0.5,
        L.size * (shell.hero ? 0.034 : 0.02) * (0.4 + fade), 0, TAU
      );
      c.fill();
    }
    c.globalAlpha = 1;
  }

  function riseAt(shell, t) {
    var u = span(t, shell.launch, shell.at);
    var p = u < 0.25 ? u * u * 2.6 : mix(0.1625, 1, 1 - Math.pow(1 - (u - 0.25) / 0.75, 1.7));
    return {
      x: mix(shell.x0, shell.x, p) + Math.sin(u * 13) * 3 * (1 - u),
      y: mix(shell.y0, shell.y, p), u: u
    };
  }

  function drawBurst(c, shell, t) {
    var age = t - shell.at;
    var life = LIFE[shell.style];
    if (age < 0 || age > life) return;

    var sparks = sparksOf(shell);
    var willow = shell.style === 'willow';
    var R = shell.radius;
    var drag = willow ? 2 : 3;
    var fall = R * (willow ? 0.16 : 0.09);
    var steps = willow ? 5 : 3;
    var tail = willow ? 0.5 : 0.2 * (1 - 0.75 * age / life); // else late sparks look like rain
    var fade = Math.pow(1 - age / life, 1.25);
    var width = Math.max(1.1, R * 0.0085);

    function reach(a) { return R * (1 - Math.exp(-drag * a)); }

    c.lineCap = 'round';
    c.lineJoin = 'round';
    // One path per colour, not per spark: a few strokes a frame however many
    // shells are up.
    for (var color = 0; color < 2; color++) {
      c.beginPath();
      for (var i = 0; i < sparks.length; i++) {
        var s = sparks[i];
        if (s.color !== color) continue;
        for (var k = 0; k <= steps; k++) {
          var a = Math.max(0, age - tail * (1 - k / steps));
          var r = reach(a);
          var x = shell.x + s.x * r;
          var y = shell.y + s.y * r + fall * a * a;
          if (k) c.lineTo(x, y); else c.moveTo(x, y);
        }
      }
      c.strokeStyle = willow ? (color ? '#fff0c2' : '#ffbe55') : shell.colors[color];
      c.globalAlpha = fade * 0.24;
      c.lineWidth = width * 3.4;
      c.stroke();
      c.globalAlpha = fade * 0.95;
      c.lineWidth = width;
      c.stroke();
    }

    // Bright heads, flickering out one by one.
    c.fillStyle = '#fffdf2';
    var out = reach(age);
    for (var j = 0; j < sparks.length; j++) {
      var h = sparks[j];
      var beat = hash(Math.floor(t * 18) + j * 3.7);
      if (age > life * 0.4 && beat < age / life) continue;
      var hx = shell.x + h.x * out;
      var hy = shell.y + h.y * out + fall * age * age;
      c.globalAlpha = fade;
      c.beginPath();
      c.arc(hx, hy, width * 0.95, 0, TAU);
      c.fill();
      if (shell.style === 'crackle' && age > 0.55 && beat > 0.72) {
        var arm = width * (3 + h.salt * 4);
        c.globalAlpha = Math.min(1, fade * 1.6);
        c.fillRect(hx - arm, hy - width * 0.3, arm * 2, width * 0.6);
        c.fillRect(hx - width * 0.3, hy - arm, width * 0.6, arm * 2);
      }
    }

    glow(c, shell.x, shell.y, R * (0.3 + age * 2.2), '#fff6dd', 0.9 * Math.pow(1 - span(age, 0, 0.4), 2));
    c.globalAlpha = 1;
  }

  function glow(c, x, y, r, color, alpha) {
    if (alpha <= 0.004 || r <= 0) return;
    var g = c.createRadialGradient(x, y, 0, x, y, r);
    g.addColorStop(0, color);
    g.addColorStop(0.35, color + '55');
    g.addColorStop(1, color + '00');
    c.globalAlpha = alpha;
    c.fillStyle = g;
    c.fillRect(x - r, y - r, r * 2, r * 2);
    c.globalAlpha = 1;
  }

  /* ---- the year, in sparks -------------------------------------------- */

  function yearDots(L) {
    if (L.year) return L.year;
    var text = String(newYear());
    var cols = text.length * 6 - 1;
    var cell = Math.min(L.w * (L.wide ? 0.56 : 0.84) / cols, L.ground * 0.36 / 7);
    var dots = [];

    text.split('').forEach(function (ch, d) {
      var map = DIGITS[Number(ch)];
      function on(cx, cy) { return cx >= 0 && cx < 5 && cy >= 0 && cy < 7 && map[cy * 5 + cx] === '1'; }
      function put(cx, cy) {
        dots.push({ x: (d * 6 + cx - (cols - 1) / 2) * cell, y: (cy - 3) * cell });
      }
      for (var y = 0; y < 7; y++) {
        for (var x = 0; x < 5; x++) {
          if (!on(x, y)) continue;
          put(x, y);
          // Half-steps between neighbours turn a dot matrix into strokes.
          if (on(x + 1, y)) put(x + 0.5, y);
          if (on(x, y + 1)) put(x, y + 0.5);
          if (on(x + 1, y + 1) && !on(x + 1, y) && !on(x, y + 1)) put(x + 0.5, y + 0.5);
          if (on(x - 1, y + 1) && !on(x - 1, y) && !on(x, y + 1)) put(x - 0.5, y + 0.5);
        }
      }
    });
    L.year = { dots: dots, cell: cell };
    return L.year;
  }

  function drawYear(c, L, t) {
    var turn = Math.max(0, Math.floor((t - YEAR_LAUNCH) / YEAR_EVERY)) * YEAR_EVERY;
    var cx = L.w / 2;
    var cy = L.ground * 0.38;
    var shell = {
      launch: YEAR_LAUNCH + turn, at: YEAR_AT + turn,
      x0: cx, y0: L.ground, x: cx, y: cy, hero: true
    };
    if (t >= shell.launch && t < shell.at + 0.3) drawRise(c, L, shell, t);

    var age = t - shell.at;
    if (age < 0 || age > YEAR_LIFE) return;

    var year = yearDots(L);
    var out = 1 - Math.pow(1 - span(age, 0, 0.6), 3);
    var going = span(age, YEAR_LIFE - 1.2, YEAR_LIFE);
    var fade = 1 - going;
    var r = year.cell * 0.17;

    glow(c, cx, cy, L.radius * (0.5 + age), '#fff6dd', 0.8 * Math.pow(1 - span(age, 0, 0.45), 2));

    year.dots.forEach(function (dot, i) {
      var drop = going * going * L.size * (0.4 + hash(i) * 0.9);
      var x = cx + dot.x * out;
      var y = cy + dot.y * out + drop;
      var beat = 0.72 + 0.28 * Math.sin(t * 11 + i * 2.3);

      if (out < 1 || drop > 1) {
        // Streaking outwards at first, dripping at the end.
        c.globalAlpha = fade * 0.6;
        c.strokeStyle = '#ffb54a';
        c.lineWidth = r;
        c.beginPath();
        c.moveTo(cx + dot.x * out * 0.82, cy + dot.y * out * 0.82 + drop * 0.5);
        if (drop > 1) c.moveTo(x, y - drop * 0.45);
        c.lineTo(x, y);
        c.stroke();
      }
      c.globalAlpha = fade * 0.28 * beat;
      c.fillStyle = '#ff9d2e';
      c.beginPath(); c.arc(x, y, r * 3, 0, TAU); c.fill();
      c.globalAlpha = fade * beat;
      c.fillStyle = '#fff1bf';
      c.beginPath(); c.arc(x, y, r * 1.15, 0, TAU); c.fill();
    });
    c.globalAlpha = 1;
  }

  /* ---- the backdrop --------------------------------------------------- */

  /* Sky, town and snow never move, so they are painted once per size. */
  function paintBackdrop(L, ratio) {
    var canvas = document.createElement('canvas');
    canvas.width = Math.ceil(L.w * ratio);
    canvas.height = Math.ceil(L.h * ratio);
    var c = canvas.getContext('2d');
    c.scale(ratio, ratio);

    var sky = c.createLinearGradient(0, 0, 0, L.ground);
    sky.addColorStop(0, '#060a1a');
    sky.addColorStop(0.62, '#121d47');
    sky.addColorStop(1, '#453459');
    c.fillStyle = sky;
    c.fillRect(0, 0, L.w, L.h);

    var next = sequence(2027);
    c.fillStyle = '#dfe7ff';
    for (var i = 0; i < 110; i++) {
      c.globalAlpha = 0.15 + next() * 0.5;
      c.beginPath();
      c.arc(next() * L.w, Math.pow(next(), 1.4) * L.ground * 0.9, 0.5 + next() * 0.9, 0, TAU);
      c.fill();
    }
    c.globalAlpha = 1;

    // Two rows of rooftops; only the nearer one has its lights on.
    [['#26264f', 1.15], ['#161b3b', 0.75]].forEach(function (row, depth) {
      var x = -10;
      while (x < L.w) {
        var bw = L.size * (0.35 + next() * 0.5);
        var bh = L.size * row[1] * (0.45 + next() * 0.75);
        var top = L.ground - bh;
        c.fillStyle = row[0];
        c.fillRect(x, top, bw + 1, bh + L.size * 0.3);
        if (next() > 0.55) { // a pitched roof
          c.beginPath();
          c.moveTo(x, top); c.lineTo(x + bw / 2, top - bw * 0.35); c.lineTo(x + bw + 1, top);
          c.fill();
        }
        if (depth) {
          var win = L.size * 0.045;
          for (var wy = top + win * 1.6; wy < L.ground - win * 2; wy += win * 2.6) {
            for (var wx = x + win * 1.4; wx < x + bw - win * 1.6; wx += win * 2.4) {
              if (next() > 0.36) continue;
              c.fillStyle = next() > 0.3 ? '#f2bd62' : '#b98a5a';
              c.fillRect(wx, wy, win, win * 1.25);
            }
          }
        }
        x += bw + (next() > 0.8 ? L.size * 0.2 : 0);
      }
    });

    var snow = c.createLinearGradient(0, L.ground, 0, L.h);
    snow.addColorStop(0, '#46548a');
    snow.addColorStop(0.16, '#27325f');
    snow.addColorStop(1, '#0b1127');
    c.fillStyle = snow;
    c.beginPath();
    c.moveTo(0, L.h);
    for (var gx = 0; gx <= L.w + 20; gx += 20) c.lineTo(gx, groundAt(L, gx));
    c.lineTo(L.w + 20, L.h);
    c.fill();
    return canvas;
  }

  /* ---- the crew ------------------------------------------------------- *
   * Drawn in units of one man's height, feet at 0,0, facing +x; the caller
   * scales and mirrors. */

  /* Two-bone limb from a to b; `bend` picks which way the joint goes. */
  function limb(c, ax, ay, bx, by, bone, bend) {
    var dx = bx - ax;
    var dy = by - ay;
    var d = Math.max(0.001, Math.sqrt(dx * dx + dy * dy));
    var most = bone * 1.995;
    if (d > most) { bx = ax + dx / d * most; by = ay + dy / d * most; dx = bx - ax; dy = by - ay; d = most; }
    var off = Math.sqrt(Math.max(0, bone * bone - d * d / 4)) * bend;
    c.beginPath();
    c.moveTo(ax, ay);
    c.quadraticCurveTo(ax + dx / 2 - dy / d * off * 1.6, ay + dy / 2 + dx / d * off * 1.6, bx, by);
    c.stroke();
    return { x: bx, y: by };
  }

  function poseAt(member, t) {
    var late = member.look.late * 0.6; // near-together, never in step
    var s = t - late;
    var pose = {
      x: member.from, face: -member.side, lift: 0, crouch: 0, lean: 0,
      near: [0.17, -0.44], far: [0.2, -0.47], feet: [[-0.09, 0], [0.09, 0]],
      match: 0, box: true, hat: 0, mouth: 'flat', scarf: 0.1
    };
    var boom = member.shell.at;

    if (s < RUN) {
      var strike = smooth(span(s, STRIKE - 0.2, STRIKE));
      var reach = smooth(span(s, REACH, LIT - 0.1));
      var start = span(s, LIT, RUN); // the little hop when it catches
      // Drawn back along the box, then flicked up and out.
      var back = Math.sin(span(s, 0.05, STRIKE - 0.15) * Math.PI) * 0.07;
      pose.near = [mix(0.17 - back + strike * 0.12, 0.41, reach), mix(-0.44 - strike * 0.2, -0.2, reach)];
      pose.far = [mix(0.2, 0.06, reach), mix(-0.47, -0.36, reach)];
      pose.lean = 0.5 * reach * (1 - start);
      pose.crouch = 0.1 * reach * (1 - start);
      pose.feet = [[-0.09 - reach * 0.08, 0], [0.09 + reach * 0.06, 0]];
      pose.match = s > STRIKE ? 1 : 0.001;
      pose.flare = 1 - span(s, STRIKE, STRIKE + 0.25);
      pose.mouth = start > 0 ? 'oh' : 'flat';
      if (start > 0) {
        pose.lift = Math.sin(start * Math.PI) * 0.12;
        pose.near = [0.3, -0.72];
        pose.far = [-0.2, -0.74];
        pose.match = 0;
        pose.box = false;
      }
      return pose;
    }

    pose.box = false;
    if (s < RUN + RUN_FOR) {
      var p = span(s, RUN, RUN + RUN_FOR);
      var stride = (s - RUN) * TAU * 3.1;
      pose.running = true;
      pose.face = member.side;
      pose.x = mix(member.from, member.to, p < 0.15 ? p * p * 3 : mix(0.0675, 1, Math.pow((p - 0.15) / 0.85, 0.92)));
      pose.lean = 0.3;
      pose.lift = Math.abs(Math.sin(stride)) * 0.06;
      pose.feet = [0, Math.PI].map(function (o) {
        return [Math.cos(stride + o) * 0.24 - 0.03, -Math.max(0, Math.sin(stride + o)) * 0.2];
      });
      // Arms up and flailing: this is not a dignified exit.
      pose.near = [0.2 + Math.cos(stride) * 0.12, -0.92 + Math.sin(stride) * 0.09];
      pose.far = [0.02 - Math.cos(stride) * 0.12, -0.94 - Math.sin(stride) * 0.09];
      pose.mouth = 'oh';
      pose.scarf = 1;
      return pose;
    }

    pose.x = member.to;
    if (t < boom + 0.12) {
      // Turned back to look, down low, fingers in ears.
      var down = smooth(span(s, RUN + RUN_FOR, RUN + RUN_FOR + 0.14));
      pose.crouch = 0.13 * down;
      pose.lean = 0.12;
      pose.ears = true;
      pose.feet = [[-0.13, 0], [0.12, 0]];
      pose.mouth = 'grit';
      return pose;
    }

    var beat = (t - boom - 0.12) * (1.55 + member.look.late) + member.look.late * 3;
    var hop = beat - Math.floor(beat);
    var up = Math.sin(clamp(hop / 0.72, 0, 1) * Math.PI);
    var wave = Math.sin(t * 9 + member.look.late * 20) * 0.06;
    pose.lift = up * 0.2;
    pose.crouch = hop > 0.8 ? 0.05 : 0;
    pose.feet = [[-0.1 - up * 0.05, -up * 0.04], [0.1 + up * 0.05, -up * 0.02]];
    pose.near = [0.25 + wave, -0.93];
    pose.far = [-0.23 + wave, -0.95];
    pose.hat = Math.floor(beat) % 3 === 1 ? up * 0.24 : 0;
    pose.look = -0.22;
    pose.mouth = 'cheer';
    pose.scarf = 0.1 + up * 0.5;
    return pose;
  }

  function drawMan(c, sparks, L, member, t) {
    var look = member.look;
    var pose = poseAt(member, t);
    var size = L.size;
    var floor = groundAt(L, pose.x) + size * 0.1;

    c.fillStyle = '#070b1c';
    c.globalAlpha = 0.45 - pose.lift;
    c.beginPath();
    c.ellipse(pose.x, floor, size * (0.24 - pose.lift * 0.3), size * 0.04, 0, 0, TAU);
    c.fill();
    c.globalAlpha = 1;

    if (pose.running) {
      for (var k = 1; k < 7; k++) { // kicked-up snow
        var when = t - k * 0.07;
        var past = poseAt(member, when);
        if (!past.running) continue;
        c.globalAlpha = 0.5 * (1 - k / 7);
        c.fillStyle = '#c4d0f2';
        c.beginPath();
        c.arc(past.x - member.side * size * 0.16, floor - k * size * 0.022, size * (0.02 + k * 0.011), 0, TAU);
        c.fill();
      }
      c.globalAlpha = 1;
    }

    c.save();
    c.translate(pose.x, floor - pose.lift * size);
    c.scale(pose.face * size, size);
    c.lineCap = 'round';
    c.lineJoin = 'round';

    var hipY = -0.3 + pose.crouch;
    var sin = Math.sin(pose.lean);
    var cos = Math.cos(pose.lean);
    function body(x, y) { // a point on the leaning upper body
      return { x: x * cos - y * sin, y: hipY + x * sin + y * cos };
    }
    var neck = body(0, -0.31);
    var shoulder = body(0.01, -0.25);
    var head = body(0.02, -0.44);

    // far arm and leg, a shade darker, then the near ones over the coat
    var near = pose.ears ? [head.x + 0.05, head.y + 0.03] : pose.near;
    var far = pose.ears ? [head.x + 0.13, head.y + 0.02] : pose.far;
    c.strokeStyle = shade(look.coat, 0.66);
    c.lineWidth = 0.085;
    var farHand = limb(c, shoulder.x, shoulder.y, far[0], far[1], 0.17, -1);
    c.fillStyle = shade(look.skin, 0.85);
    dot(c, farHand.x, farHand.y, 0.043);

    [[0, '#1c2140'], [1, '#2a3158']].forEach(function (leg) {
      var foot = pose.feet[leg[0]];
      c.strokeStyle = leg[1];
      c.lineWidth = 0.1;
      var end = limb(c, leg[0] ? 0.04 : -0.04, hipY, foot[0], foot[1] - 0.045, 0.16, -1);
      c.strokeStyle = '#0d1126';
      c.lineWidth = 0.085;
      c.beginPath();
      c.moveTo(end.x - 0.01, end.y + 0.01);
      c.lineTo(end.x + 0.065, end.y + 0.01);
      c.stroke();
    });

    // coat
    var a = body(0, -0.2);
    var b = body(0, -0.06);
    c.strokeStyle = look.coat;
    c.lineWidth = 0.235;
    c.beginPath(); c.moveTo(a.x, a.y); c.lineTo(b.x, b.y); c.stroke();
    c.strokeStyle = shade(look.coat, 0.72);
    c.lineWidth = 0.014;
    var za = body(0.055, -0.26);
    var zb = body(0.055, 0.03);
    c.beginPath(); c.moveTo(za.x, za.y); c.lineTo(zb.x, zb.y); c.stroke();

    // head
    c.fillStyle = look.skin;
    dot(c, head.x, head.y, 0.135);

    // scarf, with a tail that streams when running
    c.strokeStyle = look.scarf;
    c.lineWidth = 0.065;
    c.beginPath(); c.moveTo(neck.x - 0.08, neck.y); c.lineTo(neck.x + 0.09, neck.y + 0.015); c.stroke();
    c.lineWidth = 0.05;
    var flap = Math.sin(t * 24) * 0.03 * pose.scarf;
    c.beginPath();
    c.moveTo(neck.x - 0.08, neck.y);
    c.quadraticCurveTo(
      neck.x - 0.12 - pose.scarf * 0.08, neck.y + 0.06 - pose.scarf * 0.07 + flap,
      neck.x - 0.1 - pose.scarf * 0.2, neck.y + 0.16 - pose.scarf * 0.16 - flap
    );
    c.stroke();

    c.save();
    c.translate(head.x, head.y);
    c.rotate(pose.lean * 0.5 + (pose.look || 0));
    face(c, pose.mouth);
    // hat: a beanie with a bobble, thrown in the air when things go well
    c.translate(-0.005, -0.035 - pose.hat * 1.6);
    c.rotate(-0.12 + pose.hat * 5);
    c.fillStyle = look.hat;
    c.beginPath(); c.arc(0, 0, 0.142, Math.PI, TAU); c.fill();
    dot(c, 0, -0.155, 0.045);
    c.strokeStyle = shade(look.hat, 0.8);
    c.lineWidth = 0.05;
    c.beginPath(); c.moveTo(-0.125, 0); c.lineTo(0.125, 0); c.stroke();
    c.restore();

    if (pose.box) {
      c.fillStyle = '#d8435b';
      c.fillRect(far[0] - 0.04, far[1] - 0.045, 0.1, 0.055);
      c.fillStyle = '#f4e6c8';
      c.fillRect(far[0] - 0.04, far[1] - 0.045, 0.1, 0.016);
    }

    c.strokeStyle = shade(look.coat, 0.86);
    c.lineWidth = 0.09;
    var hand = limb(c, shoulder.x, shoulder.y, near[0], near[1], 0.17, pose.running || pose.mouth === 'cheer' ? 1 : -1);
    c.fillStyle = look.skin;
    dot(c, hand.x, hand.y, 0.047);

    if (pose.match) {
      c.strokeStyle = '#e8cf9f';
      c.lineWidth = 0.018;
      c.beginPath(); c.moveTo(hand.x, hand.y); c.lineTo(hand.x + 0.1, hand.y - 0.05); c.stroke();
      c.fillStyle = '#b4362f';
      dot(c, hand.x + 0.1, hand.y - 0.05, 0.017);
    }
    c.restore();

    if (pose.match === 1) {
      flame(sparks, L,
        pose.x + pose.face * (hand.x + 0.1) * size,
        floor + (hand.y - 0.05) * size,
        t + look.late * 9, pose.flare);
    }
  }

  function dot(c, x, y, r) { c.beginPath(); c.arc(x, y, r, 0, TAU); c.fill(); }

  function face(c, mouth) {
    c.fillStyle = '#1a1420';
    c.strokeStyle = '#1a1420';
    c.lineWidth = 0.018;
    if (mouth === 'grit') { // eyes screwed shut
      c.beginPath();
      c.moveTo(0.02, 0); c.lineTo(0.055, 0.012); c.moveTo(0.085, 0.012); c.lineTo(0.12, 0);
      c.moveTo(0.045, 0.065); c.lineTo(0.1, 0.065);
      c.stroke();
      return;
    }
    var wide = mouth === 'oh' ? 0.022 : 0.016;
    dot(c, 0.035, 0.005, wide);
    dot(c, 0.1, 0.005, wide);
    if (mouth === 'flat') {
      c.beginPath(); c.arc(0.068, 0.045, 0.026, 0.3, Math.PI - 0.3); c.stroke();
    } else if (mouth === 'oh') {
      dot(c, 0.07, 0.07, 0.024);
    } else {
      c.beginPath(); c.arc(0.066, 0.045, 0.042, 0, Math.PI); c.fill();
    }
  }

  var shades = {};
  function shade(hex, by) {
    var key = hex + by;
    if (!shades[key]) {
      var n = parseInt(hex.slice(1), 16);
      shades[key] = 'rgb(' + [n >> 16, (n >> 8) & 255, n & 255].map(function (v) {
        return Math.round(v * by);
      }).join(',') + ')';
    }
    return shades[key];
  }

  function flame(c, L, x, y, t, flare) {
    var s = L.size * (0.085 + (flare || 0) * 0.09);
    var sway = Math.sin(t * 17) * s * 0.18;
    glow(c, x, y - s * 0.5, L.size * (0.75 + (flare || 0) * 0.7), '#ffab45', 0.5 + 0.06 * Math.sin(t * 23));
    [['#ff8a2b', 1], ['#ffe9a6', 0.55]].forEach(function (layer) {
      var k = s * layer[1];
      c.fillStyle = layer[0];
      c.beginPath();
      c.moveTo(x + sway, y - k * 1.9);
      c.quadraticCurveTo(x + k * 0.95, y - k * 0.3, x, y + k * 0.25);
      c.quadraticCurveTo(x - k * 0.95, y - k * 0.3, x + sway, y - k * 1.9);
      c.fill();
    });
    fizz(c, L, x, y - s * 0.5, t, flare ? 0.8 * flare : 0);
  }

  /* A spray of short-lived sparks around a point: a struck match, a fuse. */
  function fizz(c, L, x, y, t, amount) {
    if (amount <= 0.02) return;
    c.strokeStyle = '#ffe7a3';
    c.lineWidth = Math.max(1, L.size * 0.013);
    c.globalAlpha = 0.9;
    c.beginPath();
    for (var i = 0; i < 11; i++) {
      var clock = t * 6 + hash(i) * 5;
      var age = clock - Math.floor(clock);
      var n = i * 31 + Math.floor(clock);
      var angle = hash(n) * TAU;
      var r = L.size * 0.3 * amount * (0.35 + hash(n + 0.5));
      c.moveTo(x + Math.cos(angle) * r * age * 0.6, y + Math.sin(angle) * r * age * 0.6);
      c.lineTo(x + Math.cos(angle) * r * age, y + Math.sin(angle) * r * age + r * age * age * 0.4);
    }
    c.stroke();
    c.globalAlpha = 1;
  }

  /* ---- rockets -------------------------------------------------------- */

  function drawRocket(c, sparks, L, member, t) {
    var shell = member.shell;
    var size = L.size;
    var floor = groundAt(L, member.padX) + size * 0.06;
    var flying = t >= shell.launch;

    // the bottle it stands in stays behind
    c.fillStyle = '#2c6b5c';
    c.beginPath();
    c.roundRect
      ? c.roundRect(member.padX - size * 0.07, floor - size * 0.2, size * 0.14, size * 0.22, size * 0.03)
      : c.rect(member.padX - size * 0.07, floor - size * 0.2, size * 0.14, size * 0.22);
    c.fill();
    c.fillRect(member.padX - size * 0.032, floor - size * 0.28, size * 0.064, size * 0.1);

    if (flying) {
      for (var i = 0; i < 12; i++) { // launch smoke
        var age = t - shell.launch - i * 0.02;
        if (age < 0 || age > 1.5) continue;
        c.globalAlpha = 0.26 * (1 - age / 1.5);
        c.fillStyle = '#c9cfe6';
        dot(c, member.padX + (hash(i + 3) - 0.5) * size * (0.5 + age * 1.5),
          floor - size * (0.08 + hash(i + 9) * 0.3 + age * 0.2), size * (0.07 + age * 0.2));
      }
      c.globalAlpha = 1;
      if (t >= shell.at) return;
    }

    var p = flying ? riseAt(shell, t) : { x: member.padX, y: shell.y0, u: 0 };
    // In flight it points along its path, and shrinks as it gets further off.
    var ahead = flying ? riseAt(shell, Math.min(shell.at, t + 0.03)) : null;
    var tilt = ahead && ahead.y < p.y ? Math.atan2(ahead.x - p.x, p.y - ahead.y) : 0;
    var shake = !flying ? Math.sin(t * 90) * 0.012 * span(t, shell.launch - 0.3, shell.launch) : 0;
    var k = size * mix(1, 0.5, p.u);

    c.save();
    c.translate(p.x + shake * size, flying ? p.y : floor - size * 0.24);
    c.rotate(tilt);
    c.scale(k, k);
    c.fillStyle = '#c9a26b';
    c.fillRect(-0.012, -0.1, 0.024, 0.28);
    c.fillStyle = shell.colors[0];
    c.fillRect(-0.075, -0.42, 0.15, 0.34);
    c.fillStyle = '#fff6e0';
    c.fillRect(-0.075, -0.33, 0.15, 0.05);
    c.fillRect(-0.075, -0.2, 0.15, 0.05);
    c.fillStyle = '#d8435b';
    c.beginPath(); c.moveTo(-0.11, -0.415); c.lineTo(0, -0.61); c.lineTo(0.11, -0.415); c.fill();
    c.beginPath(); c.moveTo(-0.075, -0.2); c.lineTo(-0.14, -0.05); c.lineTo(-0.075, -0.08); c.fill();
    c.beginPath(); c.moveTo(0.075, -0.2); c.lineTo(0.14, -0.05); c.lineTo(0.075, -0.08); c.fill();
    c.restore();

    if (flying) {
      glow(sparks, p.x, p.y, size * 0.9 * (1 - p.u * 0.5), '#ffab45', 0.8);
      return;
    }

    // Fuse: droops from the rocket's tail to where the match will reach it.
    var x0 = member.padX + member.side * size * 0.03;
    var y0 = floor - size * 0.31;
    var x2 = member.padX + member.side * size * 0.19;
    var y2 = floor - size * 0.2;
    var x1 = member.padX + member.side * size * 0.2;
    var y1 = floor - size * 0.4;
    var lit = LIT + member.look.late * 0.6;
    var left = 1 - span(t, lit, shell.launch);
    c.strokeStyle = '#e9dcc0';
    c.lineWidth = Math.max(1.5, size * 0.02);
    c.beginPath();
    c.moveTo(x0, y0);
    var fx = x0;
    var fy = y0;
    for (var q = 1; q <= 12; q++) {
      var v = q / 12 * left;
      fx = (1 - v) * (1 - v) * x0 + 2 * (1 - v) * v * x1 + v * v * x2;
      fy = (1 - v) * (1 - v) * y0 + 2 * (1 - v) * v * y1 + v * v * y2;
      c.lineTo(fx, fy);
    }
    c.stroke();
    if (t >= lit) {
      glow(sparks, fx, fy, size * 0.5, '#ffb13d', 0.75);
      fizz(sparks, L, fx, fy, t + member.look.late * 7, 1);
    }
  }

  /* ---- one frame ------------------------------------------------------ */

  function shellsAt(show, t) {
    var L = show.layout;
    var list = L.crew.map(function (m) { return m.shell; });
    // After the finale starts nothing new goes up except the finale itself.
    var until = show.finale ? Math.min(t, show.finale.from) : t;
    var newest = Math.floor((until - FILL_FROM) / FILL_EVERY);
    for (var n = Math.max(0, newest - 7); n <= newest; n++) {
      if (!show.fill[n]) show.fill[n] = fillShell(L, n);
      list.push(show.fill[n]);
    }
    delete show.fill[newest - 8];
    return show.finale ? list.concat(show.finale.shells) : list;
  }

  function draw(show, t) {
    var L = show.layout;
    var c = show.world;
    var s = show.sparks;
    var ratio = show.ratio;

    // A thump as each of the crew's rockets goes off, and nothing after that.
    var thump = 0;
    L.crew.forEach(function (m) {
      var age = t - m.shell.at;
      if (age > 0 && age < 0.4) thump = Math.max(thump, Math.pow(1 - age / 0.4, 2));
    });
    if (show.still) thump = 0;
    var jx = Math.sin(t * 71) * thump * 4;
    var jy = Math.cos(t * 83) * thump * 5;

    c.setTransform(ratio, 0, 0, ratio, 0, 0);
    c.globalCompositeOperation = 'source-over';
    c.drawImage(show.backdrop, 0, 0, L.w, L.h);
    c.setTransform(ratio, 0, 0, ratio, jx * ratio, jy * ratio);
    s.setTransform(ratio, 0, 0, ratio, 0, 0);
    s.globalCompositeOperation = 'source-over';
    s.clearRect(0, 0, L.w, L.h);
    s.setTransform(ratio, 0, 0, ratio, jx * ratio, jy * ratio);
    s.globalCompositeOperation = 'lighter';

    var shells = shellsAt(show, t);

    // The sky and the snow take the colour of whatever is burning above them.
    // Kept faint and slow to fade: it should never read as the page flashing.
    c.globalCompositeOperation = 'lighter';
    shells.forEach(function (shell) {
      var age = t - shell.at;
      if (age < 0 || age > 1.6) return;
      var lit = span(age, 0, 0.12) * Math.pow(1 - age / 1.6, 1.5);
      glow(c, shell.x, shell.y, shell.radius * 2, shell.colors[0], lit * 0.26);
      c.save();
      c.translate(shell.x, L.ground + L.size * 0.25);
      c.scale(1, 0.2);
      glow(c, 0, 0, shell.radius * 1.7, shell.colors[0], lit * 0.4);
      c.restore();
    });
    c.globalCompositeOperation = 'source-over';

    L.crew.forEach(function (m) { drawRocket(c, s, L, m, t); });
    L.crew.forEach(function (m) { drawMan(c, s, L, m, t); });

    shells.forEach(function (shell) {
      if (t >= shell.launch && t < shell.at + 0.35) drawRise(s, L, shell, t);
      drawBurst(s, shell, t);
    });
    drawYear(s, L, t);
  }

  /* ---- mounting ------------------------------------------------------- */

  var instances = [];
  /* When the show began. Shared by overlapping mounts, so the app's loader
     picks the story up where the boot splash has got to. */
  var epoch = null;

  function now() { return global.performance.now() / 1000; }

  function instanceFor(host) {
    for (var i = 0; i < instances.length; i++) {
      if (instances[i].root === host) return instances[i];
    }
    return null;
  }

  function resolve(target) {
    if (!target) return null;
    return typeof target === 'string' ? document.querySelector(target) : target;
  }

  function createShow(host, kicker, at) {
    var world = host.querySelector('.ny__world');
    var sparks = host.querySelector('.ny__sparks');
    var show = {
      world: world.getContext && world.getContext('2d'),
      sparks: sparks.getContext && sparks.getContext('2d'),
      epoch: epoch, fill: {}, finale: null, still: at != null, frame: 0
    };
    // No canvas (jsdom, some locked-down browsers): the sky gradient and the
    // copy still make a loading page.
    if (!show.world || !show.sparks) return { stop: function () {}, finish: function () {} };

    function fit() {
      var w = Math.max(1, global.innerWidth);
      var h = Math.max(1, global.innerHeight);
      show.ratio = Math.min(2, global.devicePixelRatio || 1);
      [world, sparks].forEach(function (canvas) {
        canvas.width = Math.round(w * show.ratio);
        canvas.height = Math.round(h * show.ratio);
      });
      show.layout = layoutFor(w, h);
      show.backdrop = paintBackdrop(show.layout, show.ratio);
      show.fill = {};
      if (show.still) draw(show, at);
    }

    function say(t) {
      var line = KICKERS[0][1];
      KICKERS.forEach(function (k) { if (t >= k[0]) line = k[1]; });
      if (kicker.textContent !== line) kicker.textContent = line;
    }

    function tick() {
      var t = now() - show.epoch;
      draw(show, t);
      say(t);
      show.frame = global.requestAnimationFrame(tick);
    }

    global.addEventListener('resize', fit);
    fit();
    if (show.still) say(at);
    else tick();

    return {
      stop: function () {
        global.cancelAnimationFrame(show.frame);
        global.removeEventListener('resize', fit);
      },
      /* The last volley: one shell over each place named, in viewport pixels. */
      finish: function (places) {
        var from = now() - show.epoch;
        show.finale = {
          from: from,
          shells: places.map(function (place, i) {
            return {
              launch: Infinity, at: from + 0.04 + i * 0.13,
              x: place.x, y: place.y, x0: place.x, y0: place.y,
              radius: show.layout.radius * (i ? 0.75 : 1.1), hero: true,
              style: i % 2 ? 'crackle' : 'peony',
              colors: PALETTES[(i * 2) % PALETTES.length], seed: 900 + i
            };
          })
        };
      }
    };
  }

  function mount(target, options) {
    var opts = options || {};
    var host = resolve(target) || document.querySelector('#precis-loader, [data-precis-loader]');
    if (!host) return null;

    var existing = instanceFor(host);
    if (existing) return existing;

    if (!instances.length) epoch = now();

    host.className = 'ny';
    host.setAttribute('role', 'status');
    host.setAttribute('aria-live', 'polite');
    host.setAttribute('aria-busy', 'true');
    host.setAttribute('aria-label', opts.label || 'Loading today’s brief');
    host.textContent = '';

    host.appendChild(el('div', 'ny__night'));
    host.appendChild(el('canvas', 'ny__world')).setAttribute('aria-hidden', 'true');
    host.appendChild(el('canvas', 'ny__sparks')).setAttribute('aria-hidden', 'true');

    var brand = el('div', 'ny__brand');
    brand.setAttribute('aria-hidden', 'true');
    brand.innerHTML = 'Precis<b>.</b>';
    host.appendChild(brand);

    var copy = el('div', 'ny__copy');
    var kicker = el('p', 'ny__kicker');
    // It narrates the picture and changes every second: not worth announcing.
    kicker.setAttribute('aria-hidden', 'true');
    var headline = el('h1', 'ny__headline');
    headline.innerHTML = opts.headline || 'Happy New Year <span>' + newYear() + '</span>';
    var fuse = el('div', 'ny__fuse');
    fuse.setAttribute('aria-hidden', 'true');
    fuse.appendChild(el('i'));
    copy.appendChild(kicker);
    copy.appendChild(headline);
    copy.appendChild(fuse);
    host.appendChild(copy);

    var at = opts.at != null ? opts.at : prefersReducedMotion() ? STILL_AT : null;
    var handle = {
      root: host,
      mountedAt: Date.now(),
      show: createShow(host, kicker, at),
      destroy: function (destroyOptions) { return teardown(handle, destroyOptions); }
    };
    instances.push(handle);
    return handle;
  }

  function releaseNode(node) {
    node.className = '';
    ['role', 'aria-live', 'aria-busy', 'aria-label'].forEach(function (name) {
      node.removeAttribute(name);
    });
    node.textContent = '';
  }

  /* The caller's node is about to be unmounted by its framework, and the exit
     has to outlive it, so the scene moves to a body-level element of our own. */
  function handOff(root) {
    var carrier = el('div', 'ny');
    carrier.setAttribute('aria-hidden', 'true');
    while (root.firstChild) carrier.appendChild(root.firstChild);
    document.body.appendChild(carrier);
    releaseNode(root);
    return carrier;
  }

  /* Where the finale goes off: over the sections the page names, so the
     fireworks open onto the edition; else across the sky. */
  function finalePlaces(bind) {
    var w = global.innerWidth;
    var h = global.innerHeight;
    var places = [];
    var sections = null;
    try {
      sections = typeof bind === 'function' ? bind() : null;
    } catch (error) {
      sections = null;
    }
    if (sections) {
      [sections.lead, sections.rising, (sections.rows || [])[0]].forEach(function (node) {
        if (!node) return;
        var box = node.getBoundingClientRect();
        if (!box.width || box.bottom < 0 || box.top > h) return;
        places.push({
          x: box.left + box.width / 2,
          y: clamp(box.top + box.height / 2, h * 0.12, h * 0.85)
        });
      });
    }
    return places.length ? places : [
      { x: w * 0.5, y: h * 0.36 }, { x: w * 0.22, y: h * 0.3 }, { x: w * 0.78, y: h * 0.3 }
    ];
  }

  /* Same options as the other scenes: `explode` plays the finale, `bind` names
     the page's sections, `handoff` moves the scene off a framework's node
     first, `immediate` skips the exit. */
  function teardown(handle, options) {
    var index = instances.indexOf(handle);
    if (index === -1) return;
    instances.splice(index, 1);

    var opts = options || {};
    var root = handle.root;
    var reduced = prefersReducedMotion();
    var finale = Boolean(opts.explode) && !reduced && Date.now() - handle.mountedAt >= MIN_VISIBLE_MS;
    var animate = !opts.immediate && !reduced && (opts.explode ? finale : true);

    root.setAttribute('aria-busy', 'false');

    if (!animate) {
      handle.show.stop();
      if (opts.handoff) releaseNode(root);
      else root.remove();
      return;
    }

    if (opts.handoff) root = handOff(root);

    // Timeouts, not frames: a background tab gets no frames, and the loader
    // would be stranded over the page.
    if (finale) {
      global.setTimeout(function () {
        // Measured a task later, once the page underneath has been laid out.
        handle.show.finish(finalePlaces(opts.bind));
        root.classList.add('is-finale');
      }, 0);
    } else {
      root.classList.add('is-leaving');
    }
    global.setTimeout(function () {
      handle.show.stop();
      root.remove();
    }, finale ? FINALE_MS : FADE_MS);
  }

  function destroy(target, options) {
    var isTarget = typeof target === 'string' || (target && target.nodeType);
    if (isTarget) {
      var handle = instanceFor(resolve(target));
      if (handle) teardown(handle, options);
      return;
    }
    instances.slice().forEach(function (each) { teardown(each, target); });
  }

  global.PrecisLoader = { mount: mount, destroy: destroy };

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', function () { mount(); });
  } else {
    mount();
  }
})(window);
