/*
 * Spiral of Primes
 *
 * Every spiral is drawn by the same "turtle" rule on a lattice:
 *   1. Start at the origin and walk straight for L steps (the core).
 *   2. From then on, at every step take the sharpest left turn (or right
 *      turn, for clockwise) whose target cell is still empty; if none is
 *      empty, go straight.
 *
 * The lattice and the allowed turns decide the shape:
 *   square   : 4 directions, turns of 90°        -> square spiral (Ulam)
 *   hex      : 6 directions, turns of 120° / 60° -> hexagonal spiral
 *   triangle : 6 directions, turns of 120° only  -> triangular spiral
 * (Hex and triangle share the same triangular point lattice; only the
 *  turning rule differs.)
 */
(() => {
  "use strict";

  const S3 = Math.sqrt(3) / 2;

  // Direction vectors, counterclockwise on screen (screen y points down).
  const SQUARE_DIRS = [[1, 0], [0, -1], [-1, 0], [0, 1]];
  // Axial coordinates (q, r) on a triangular point lattice.
  const SIX_DIRS = [[1, 0], [1, -1], [0, -1], [-1, 0], [-1, 1], [0, 1]];
  const SIX_NAMES = ["Right (0°)", "Up-right (60°)", "Up-left (120°)", "Left (180°)", "Down-left (240°)", "Down-right (300°)"];

  const LATTICES = {
    square: {
      dirs: SQUARE_DIRS,
      turns: [1, 0],
      dirNames: ["Right", "Up", "Left", "Down"],
      radius: 0.55,
      cell: "square",
      toWorld: (x, y, out) => { out[0] = x; out[1] = y; },
      fromWorld: (wx, wy) => [Math.round(wx), Math.round(wy)],
    },
    hex: {
      dirs: SIX_DIRS,
      turns: [2, 1, 0],
      dirNames: SIX_NAMES,
      radius: 0.62,
      cell: "hex",
      toWorld: axialToWorld,
      fromWorld: worldToAxial,
    },
    tri: {
      dirs: SIX_DIRS,
      turns: [2, 0],
      dirNames: SIX_NAMES,
      radius: 1.3,
      cell: "hex",
      toWorld: axialToWorld,
      fromWorld: worldToAxial,
    },
  };

  function axialToWorld(q, r, out) { out[0] = q + r / 2; out[1] = r * S3; }

  function worldToAxial(wx, wy) {
    const r = wy / S3;
    const q = wx - r / 2;
    // cube rounding
    const x = q, z = r, y = -x - z;
    let rx = Math.round(x), ry = Math.round(y), rz = Math.round(z);
    const dx = Math.abs(rx - x), dy = Math.abs(ry - y), dz = Math.abs(rz - z);
    if (dx > dy && dx > dz) rx = -ry - rz;
    else if (dy <= dz) rz = -rx - ry;
    return [rx, rz];
  }

  // ---------- Colors ----------
  const COLORS = {
    bg: "#0b0d12",
    composite: "#262c3a",
    prime: "#e8edf5",
    a: "#ffb347",
    b: "#5ab0ff",
    origin: "#3ddc97",
  };
  // category ids
  const C_COMPOSITE = 0, C_PRIME = 1, C_A = 2, C_B = 3, C_ORIGIN = 4, C_GAP = 5;
  // Gap to the previous prime, hot (close) to cool (far). Category = C_GAP + bucket.
  const GAP_BUCKETS = [
    { max: 2, label: "1–2", color: "#ff3b5c" },
    { max: 4, label: "4", color: "#ff8a3d" },
    { max: 6, label: "6", color: "#ffd23f" },
    { max: 10, label: "8–10", color: "#8be04e" },
    { max: 18, label: "12–18", color: "#2ec4b6" },
    { max: 30, label: "20–30", color: "#4d8dff" },
    { max: Infinity, label: "32+", color: "#a06bff" },
  ];
  const gapBucket = (g) => { let b = 0; while (g > GAP_BUCKETS[b].max) b++; return b; };
  const CAT_COLORS = [COLORS.composite, COLORS.prime, COLORS.a, COLORS.b, COLORS.origin,
    ...GAP_BUCKETS.map((b) => b.color)];
  const CAT_U32 = CAT_COLORS.map(hexToU32);
  const BG_U32 = hexToU32(COLORS.bg);

  function hexToU32(hex) {
    const v = parseInt(hex.slice(1), 16);
    const r = (v >> 16) & 255, g = (v >> 8) & 255, b = v & 255;
    return ((255 << 24) | (b << 16) | (g << 8) | r) >>> 0; // little-endian RGBA
  }

  // ---------- DOM ----------
  const $ = (id) => document.getElementById(id);
  const canvas = $("canvas");
  const ctx = canvas.getContext("2d");
  const ui = {
    core: $("core"), spaced: $("spaced"), startDir: $("startDir"), count: $("count"), start: $("start"),
    colorMode: $("colorMode"), dot: $("dot"), dotOut: $("dotOut"), composites: $("composites"),
    status: $("status"), hover: $("hover"), legend: $("legend"), ulam: $("ulam"),
    shape: $("shape"), shapeNote: $("shapeNote"), width: $("width"), widthField: $("widthField"),
    shapeControls: $("shapeControls"), spiralControls: $("spiralControls"),
    circleControls: $("circleControls"), circle: $("circle"), circleNote: $("circleNote"),
    walkControls: $("walkControls"), walkRule: $("walkRule"), walkNote: $("walkNote"),
    customFields: $("customFields"), angle: $("angle"), radius: $("radius"), gridField: $("gridField"),
  };

  // ---------- State ----------
  const state = {
    grid: "square", core: 1, spaced: false, dir: 0, turn: "ccw", count: 250000, start: 1,
    color: "plain", dot: 0.9, composites: false,
    layout: "spiral", shape: "tri", width: 30, order: "rows",
    circle: "sacks", angle: 137.5, radius: "sqrt", walkRule: "left",
  };

  let data = null;          // result of the current walk
  let sieve = null;         // { limit, composite: Uint8Array }
  const cam = { x: 0, y: 0, scale: 1 };
  let dpr = window.devicePixelRatio || 1;

  // ---------- Primes ----------
  function getSieve(limit) {
    if (sieve && sieve.limit >= limit) return sieve;
    const composite = new Uint8Array(limit + 1);
    composite[0] = 1;
    composite[1] = 1;
    for (let i = 2; i * i <= limit; i++) {
      if (!composite[i]) {
        for (let j = i * i; j <= limit; j += i) composite[j] = 1;
      }
    }
    sieve = { limit, composite };
    return sieve;
  }

  // ---------- The spiral walk ----------
  function walk(lat, N, L, startDir, clockwise) {
    let R = Math.ceil(Math.sqrt(N) * lat.radius) + L + 8;
    for (;;) {
      const res = tryWalk(lat, N, L, startDir, clockwise, R);
      if (res) return res;
      R *= 2; // spiral outgrew the scratch grid: retry with a larger one
    }
  }

  function tryWalk(lat, N, L, startDir, clockwise, R) {
    const W = 2 * R + 1;
    const occ = new Uint8Array(W * W);
    const xs = new Int32Array(N);
    const ys = new Int32Array(N);
    const K = lat.dirs.length;
    const dx = lat.dirs.map((v) => v[0]);
    const dy = lat.dirs.map((v) => v[1]);
    const sign = clockwise ? -1 : 1;
    const turns = lat.turns.map((t) => sign * t);
    const lim = R - 2;

    let x = 0, y = 0, d = startDir % K;
    occ[R * W + R] = 1;

    for (let i = 1; i < N; i++) {
      if (i > L) {
        for (let k = 0; k < turns.length; k++) {
          const c = (((d + turns[k]) % K) + K) % K;
          if (!occ[(y + dy[c] + R) * W + (x + dx[c] + R)]) { d = c; break; }
        }
      }
      x += dx[d];
      y += dy[d];
      if (x > lim || x < -lim || y > lim || y < -lim) return null;
      occ[(y + R) * W + (x + R)] = 1;
      xs[i] = x;
      ys[i] = y;
    }
    return { xs, ys };
  }

  // ---------- Filling a shape ----------
  // Number i (0-based) goes to a cell worked out directly from i, row by row.
  // Square grid: x right, y down. Hex/triangle grids: axial (q, r), r = row.
  const SHAPE_NOTES = {
    tri: {
      square: "Row k holds 2k − 1 numbers, so every row ends on a perfect square.",
      six: "Row k holds k numbers, so the edges are the triangular numbers 1, 3, 6, 10, …",
    },
    corner: {
      square: "Each new L-shaped layer wraps the square before it. Layer k ends on k².",
      six: "Each new layer wraps the rhombus before it. Layer k ends on k².",
    },
    rect: {
      square: "Numbers wrap every W. Primes can only land in columns that share no factor with W.",
      six: "Numbers wrap every W, each row shifted half a cell. Try W = 6, 30, or a prime.",
    },
  };

  function shapePositions(N, shape, square, width, snake) {
    const xs = new Int32Array(N), ys = new Int32Array(N);
    for (let i = 0; i < N; i++) {
      let x, y;
      if (shape === "tri") {
        if (square) {
          // row k holds indices k² .. (k+1)² − 1, centered on x = 0
          let k = Math.floor(Math.sqrt(i));
          while (k * k > i) k--;
          while ((k + 1) * (k + 1) <= i) k++;
          const j = i - k * k;
          x = snake && k % 2 ? k - j : j - k;
          y = k;
        } else {
          // row r holds r + 1 indices starting at r(r+1)/2
          let r = Math.floor((Math.sqrt(8 * i + 1) - 1) / 2);
          while ((r * (r + 1)) / 2 > i) r--;
          while (((r + 1) * (r + 2)) / 2 <= i) r++;
          const j = i - (r * (r + 1)) / 2;
          x = snake && r % 2 ? -j : j - r;
          y = r;
        }
      } else if (shape === "corner") {
        // layer k holds 2k + 1 indices: down the right edge, then left along the bottom
        let k = Math.floor(Math.sqrt(i));
        while (k * k > i) k--;
        while ((k + 1) * (k + 1) <= i) k++;
        let j = i - k * k;
        if (snake && k % 2) j = 2 * k - j;
        if (j <= k) { x = k; y = j; } else { x = 2 * k - j; y = k; }
      } else {
        y = Math.floor(i / width);
        x = i - y * width;
        if (snake && y % 2) x = width - 1 - x;
        if (!square) x -= Math.floor(y / 2); // keep the rectangle upright on axial coords
      }
      xs[i] = x;
      ys[i] = y;
    }
    return { xs, ys };
  }

  // ---------- Prime walk ----------
  // Walk straight, one cell per number; whenever the number just visited is
  // prime, turn. The path crosses itself, so cells can be visited many times.
  const WALK_NOTES = {
    left: "Walk one cell per number and turn left at every prime: 90° on the square grid, 60° on the hexagon, 120° on the triangle. Turn on “Show non-primes” to see the path.",
    mod4: "Turn left at primes that leave remainder 1 when divided by 4, right at those that leave 3. Turn on “Show non-primes” to see the path.",
  };

  function primeWalk(lat, N, start, rule, turnStep) {
    const comp = sieve.composite;
    const xs = new Int32Array(N), ys = new Int32Array(N);
    const K = lat.dirs.length;
    let x = 0, y = 0, d = 0;
    for (let i = 1; i < N; i++) {
      const n = start + i - 1; // the number we are leaving
      if (n >= 2 && !comp[n]) {
        const right = rule === "mod4" && n % 4 === 3;
        d = (d + (right ? K - turnStep : turnStep)) % K;
      }
      x += lat.dirs[d][0];
      y += lat.dirs[d][1];
      xs[i] = x;
      ys[i] = y;
    }
    return { xs, ys };
  }

  // ---------- Circular spirals ----------
  // Positions come from the number n itself (not its place in the list), so
  // the picture of a given n never changes with the start number.
  const GOLDEN_DEG = 180 * (3 - Math.sqrt(5)); // ≈ 137.5078°
  const CIRCLE_LAT = { cell: "circle" };
  const CIRCLE_NOTES = {
    sacks: "Robert Sacks' spiral: n sits √n from the center and makes one full turn between perfect squares, so every square lands on the ray pointing right.",
    polar: "n is plotted n units from the center at an angle of n radians. Zoom out and the arms turn into rays: 44 radians is almost exactly 7 turns, and 710 almost exactly 113.",
    sunflower: "Each number turns the golden angle (≈ 137.5°) past the last, like seeds in a sunflower. The numbers spread out evenly, so any pattern belongs to the primes.",
    custom: "Pick the turn between consecutive numbers. Try 137.5, 90, 120, 51.43 (a seventh of a turn), or 57.2958 (one radian).",
  };

  function circlePositions(N, start, preset, angleDeg, radius) {
    const wx = new Float64Array(N), wy = new Float64Array(N);
    const TAU = 2 * Math.PI;
    const deg = preset === "sunflower" ? GOLDEN_DEG : angleDeg;
    const linear = preset === "polar" || (preset === "custom" && radius === "linear");
    for (let i = 0; i < N; i++) {
      const n = start + i;
      let r, th;
      if (preset === "sacks") {
        r = Math.sqrt(n);
        th = TAU * (r - Math.floor(r));
      } else if (preset === "polar") {
        r = n;
        th = n % TAU;
      } else {
        r = linear ? n : Math.sqrt(n);
        th = ((n * deg) % 360) * (Math.PI / 180);
      }
      wx[i] = r * Math.cos(th);
      wy[i] = -r * Math.sin(th); // screen y points down; keep angles counterclockwise
    }
    return { wx, wy, linear };
  }

  // Bucket grid over free-floating points, for hover and number labels.
  function buildPointHash(wx, wy, N, b) {
    const w = Math.max(b.maxX - b.minX, 1), h = Math.max(b.maxY - b.minY, 1);
    const B = Math.max(Math.sqrt((w * h) / N) * 1.5, 1e-6);
    const gw = Math.floor(w / B) + 1, gh = Math.floor(h / B) + 1;
    const cellOf = (i) => Math.floor((wy[i] - b.minY) / B) * gw + Math.floor((wx[i] - b.minX) / B);
    const starts = new Int32Array(gw * gh + 1);
    for (let i = 0; i < N; i++) starts[cellOf(i) + 1]++;
    for (let c = 0; c < gw * gh; c++) starts[c + 1] += starts[c];
    const fill = starts.slice(0, gw * gh);
    const items = new Int32Array(N);
    for (let i = 0; i < N; i++) items[fill[cellOf(i)]++] = i;

    // Call fn(i) for every point in buckets overlapping the box; stop if fn returns true.
    function each(x0, y0, x1, y1, fn) {
      const cx0 = Math.max(0, Math.floor((x0 - b.minX) / B)), cx1 = Math.min(gw - 1, Math.floor((x1 - b.minX) / B));
      const cy0 = Math.max(0, Math.floor((y0 - b.minY) / B)), cy1 = Math.min(gh - 1, Math.floor((y1 - b.minY) / B));
      for (let cy = cy0; cy <= cy1; cy++) {
        for (let cx = cx0; cx <= cx1; cx++) {
          const c = cy * gw + cx;
          for (let k = starts[c]; k < starts[c + 1]; k++) if (fn(items[k])) return;
        }
      }
    }

    function nearest(x, y, maxD) {
      let best = -1, bestD = maxD * maxD;
      each(x - maxD, y - maxD, x + maxD, y + maxD, (i) => {
        const d = (wx[i] - x) ** 2 + (wy[i] - y) ** 2;
        if (d <= bestD) { bestD = d; best = i; }
      });
      return best;
    }

    return { each, nearest };
  }

  // ---------- Build everything for the current settings ----------
  function generate() {
    const t0 = performance.now();
    const lat = LATTICES[state.grid];
    const N = state.count;
    const start = state.start;
    // Auto-fit the first time and whenever the overall geometry changes;
    // otherwise keep zoom & pan so settings can be compared in place.
    const geomKey = state.layout === "shape" ? `shape:${state.shape}`
      : state.layout === "circle" ? `circle:${state.circle}:${state.circle === "custom" ? state.radius : ""}`
      : state.layout === "walk" ? `walk:${state.walkRule}`
      : "spiral";
    const firstBuild = !data || data.geomKey !== geomKey;

    getSieve(start + N + 2);
    if (state.layout === "circle") { generateCircle(t0, firstBuild, geomKey); return; }
    const cw = state.turn === "cw";
    const isShape = state.layout === "shape";
    const isWalk = state.layout === "walk";
    const S = !isShape && !isWalk && state.spaced && state.core > 1 ? state.core : 1; // arm spacing
    let xs, ys, coarse = null;
    if (isWalk) {
      ({ xs, ys } = primeWalk(lat, N, start, state.walkRule, state.grid === "tri" ? 2 : 1));
    } else if (isShape) {
      ({ xs, ys } = shapePositions(N, state.shape, state.grid === "square", state.width, state.order === "snake"));
    } else if (S === 1) {
      ({ xs, ys } = walk(lat, N, state.core, state.dir, cw));
    } else {
      // Walk the classic spiral on a coarse grid, then stretch every coarse
      // step into S fine steps. Number i sits s steps along coarse step k,
      // where i = k*S + s (1 <= s <= S).
      const M = Math.ceil((N - 1) / S) + 2;
      coarse = walk(lat, M, 1, state.dir, cw);
      xs = new Int32Array(N);
      ys = new Int32Array(N);
      for (let i = 1; i < N; i++) {
        const k = Math.floor((i - 1) / S), s = i - k * S;
        const ax = coarse.xs[k], ay = coarse.ys[k];
        xs[i] = S * ax + s * (coarse.xs[k + 1] - ax);
        ys[i] = S * ay + s * (coarse.ys[k + 1] - ay);
      }
    }
    const t1 = performance.now();

    // world coordinates + bounding boxes
    const wx = new Float32Array(N), wy = new Float32Array(N);
    const tmp = [0, 0];
    let minX = 0, maxX = 0, minY = 0, maxY = 0;
    let wMinX = Infinity, wMaxX = -Infinity, wMinY = Infinity, wMaxY = -Infinity;
    for (let i = 0; i < N; i++) {
      const x = xs[i], y = ys[i];
      if (x < minX) minX = x; else if (x > maxX) maxX = x;
      if (y < minY) minY = y; else if (y > maxY) maxY = y;
      lat.toWorld(x, y, tmp);
      wx[i] = tmp[0]; wy[i] = tmp[1];
      if (tmp[0] < wMinX) wMinX = tmp[0];
      if (tmp[0] > wMaxX) wMaxX = tmp[0];
      if (tmp[1] < wMinY) wMinY = tmp[1];
      if (tmp[1] > wMaxY) wMaxY = tmp[1];
    }

    const lw = maxX - minX + 1, lh = maxY - minY + 1;
    const indexOf = S === 1
      ? buildDenseIndex(xs, ys, N, isWalk)
      : buildSpacedIndex(lat, coarse, S, N);

    data = {
      lat, N, start, wx, wy, indexOf, minX, minY, lw, lh, geomKey,
      bounds: { minX: wMinX, maxX: wMaxX, minY: wMinY, maxY: wMaxY },
      walkMs: t1 - t0,
      cat: new Uint8Array(N),
      primes: null,
      primeCount: 0,
    };
    finishBuild(firstBuild);
  }

  function generateCircle(t0, firstBuild, geomKey) {
    const N = state.count, start = state.start;
    const { wx, wy, linear } = circlePositions(N, start, state.circle, state.angle, state.radius);
    let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;
    for (let i = 0; i < N; i++) {
      if (wx[i] < minX) minX = wx[i];
      if (wx[i] > maxX) maxX = wx[i];
      if (wy[i] < minY) minY = wy[i];
      if (wy[i] > maxY) maxY = wy[i];
    }
    const bounds = { minX, maxX, minY, maxY };
    data = {
      lat: CIRCLE_LAT, N, start, wx, wy, geomKey, bounds,
      points: buildPointHash(wx, wy, N, bounds),
      // linear spirals thin out fast: keep sparse far dots visible, but don't
      // let big counts wash out into a solid disc
      minPx: linear && N <= 50000 ? 2 : 1,
      walkMs: performance.now() - t0,
      cat: new Uint8Array(N),
      primes: null,
      primeCount: 0,
    };
    finishBuild(firstBuild);
  }

  function finishBuild(firstBuild) {
    classify();
    if (firstBuild) fitView();
    render();
    writeHash();
    updateStatus();
    updateBadge();
  }

  // Point it out when the settings produce Ulam's original spiral:
  // square grid, core length 1, counting from 1. Other start directions
  // and clockwise turning give the same spiral rotated or mirrored.
  function updateBadge() {
    if (state.layout === "circle" && state.circle === "sacks") {
      ui.ulam.hidden = false;
      ui.ulam.innerHTML =
        `<strong>The Sacks spiral</strong> ` +
        `<span>· devised by Robert Sacks in 1994</span> ` +
        `<a href="https://en.wikipedia.org/wiki/Ulam_spiral#Variants" target="_blank" rel="noopener">Learn more ↗</a>`;
      return;
    }
    const isUlam = state.layout === "spiral" && state.grid === "square" && state.core === 1 && state.start === 1;
    ui.ulam.hidden = !isUlam;
    if (!isUlam) return;
    const parts = [];
    if (state.turn === "cw") parts.push("mirrored");
    if (state.dir !== 0) parts.push(`rotated ${state.dir * 90}°`);
    const variant = parts.length ? `, ${parts.join(" and ")}` : "";
    ui.ulam.innerHTML =
      `<strong>The Ulam spiral${variant}</strong> ` +
      `<span>· first drawn by Stanisław Ulam in 1963</span> ` +
      `<a href="https://en.wikipedia.org/wiki/Ulam_spiral" target="_blank" rel="noopener">Learn more ↗</a>`;
  }

  // ---------- Lattice cell -> index lookups (hover + labels) ----------
  // Returns a function (x, y) -> 0-based index, or -1 for an empty cell.
  function buildDenseIndex(xs, ys, N, countVisits = false) {
    let minX = 0, maxX = 0, minY = 0, maxY = 0;
    for (let i = 0; i < N; i++) {
      if (xs[i] < minX) minX = xs[i]; else if (xs[i] > maxX) maxX = xs[i];
      if (ys[i] < minY) minY = ys[i]; else if (ys[i] > maxY) maxY = ys[i];
    }
    const w = maxX - minX + 1, h = maxY - minY + 1;
    const grid = new Int32Array(w * h);
    const visits = countVisits ? new Int32Array(w * h) : null;
    for (let i = 0; i < N; i++) {
      const c = (ys[i] - minY) * w + (xs[i] - minX);
      if (visits) {
        visits[c]++;
        // keep a prime in the cell if any visit was prime, so labels and hover favor it
        const prev = grid[c] - 1;
        if (prev >= 0 && isPrimeIndex(prev) && !isPrimeIndex(i)) continue;
      }
      grid[c] = i + 1;
    }
    const lookup = (x, y) => {
      const lx = x - minX, ly = y - minY;
      if (lx < 0 || ly < 0 || lx >= w || ly >= h) return -1;
      return grid[ly * w + lx] - 1;
    };
    if (visits) {
      lookup.visits = (x, y) => {
        const lx = x - minX, ly = y - minY;
        return lx < 0 || ly < 0 || lx >= w || ly >= h ? 0 : visits[ly * w + lx];
      };
    }
    return lookup;
  }

  function isPrimeIndex(i) {
    const n = state.start + i;
    return n >= 2 && !sieve.composite[n];
  }

  // Spaced spirals are mostly empty, so instead of a huge fine grid we look
  // up the coarse spiral and work out which coarse step a fine cell is on.
  function buildSpacedIndex(lat, coarse, S, N) {
    const cIndex = buildDenseIndex(coarse.xs, coarse.ys, coarse.xs.length);
    const mod = (a) => ((a % S) + S) % S;
    return (x, y) => {
      if (mod(x) === 0 && mod(y) === 0) {
        const k = cIndex(x / S, y / S);
        return k >= 0 && k * S < N ? k * S : -1;
      }
      for (const [dx, dy] of lat.dirs) {
        const s = dx !== 0 ? mod(x * dx) : mod(y * dy);
        if (s === 0) continue;
        const ax = (x - s * dx) / S, ay = (y - s * dy) / S;
        if (!Number.isInteger(ax) || !Number.isInteger(ay)) continue;
        const k = cIndex(ax, ay);
        if (k < 0 || cIndex(ax + dx, ay + dy) !== k + 1) continue;
        const i = k * S + s;
        return i < N ? i : -1;
      }
      return -1;
    };
  }

  // Assign each number a color category for the current color mode.
  function classify() {
    if (!data) return;
    const { N, start, cat } = data;
    const comp = sieve.composite;
    const isP = (n) => n >= 2 && !comp[n];
    const mode = state.color;
    let count = 0;
    let prev = previousPrime(start); // largest prime below the first number (0 if none)
    const gapCounts = new Array(GAP_BUCKETS.length).fill(0);
    for (let i = 0; i < N; i++) {
      const n = start + i;
      let c = C_COMPOSITE;
      if (isP(n)) {
        count++;
        c = C_PRIME;
        if (mode === "gap") {
          if (prev) {
            const b = gapBucket(n - prev);
            gapCounts[b]++;
            c = C_GAP + b;
          }
          prev = n;
        } else if (mode === "twin") {
          if (isP(n - 2) || isP(n + 2)) c = C_A;
        } else if (mode === "mod4") {
          if (n % 4 === 1) c = C_A; else if (n % 4 === 3) c = C_B;
        } else if (mode === "mod6") {
          if (n % 6 === 1) c = C_A; else if (n % 6 === 5) c = C_B;
        }
      }
      cat[i] = c;
    }
    cat[0] = C_ORIGIN;
    const primes = new Int32Array(count + 1);
    let k = 0;
    primes[k++] = 0; // origin is always drawn
    for (let i = 1; i < N; i++) if (cat[i] !== C_COMPOSITE) primes[k++] = i;
    data.primes = primes.subarray(0, k);
    data.primeCount = count;
    data.gapCounts = gapCounts;
    updateLegend();
  }

  // Largest prime strictly below n, or 0 if there is none.
  function previousPrime(n) {
    const comp = sieve.composite;
    for (let m = n - 1; m >= 2; m--) if (!comp[m]) return m;
    return 0;
  }

  // ---------- Camera ----------
  function fitView() {
    if (!data) return;
    const b = data.bounds;
    const bw = b.maxX - b.minX + 2, bh = b.maxY - b.minY + 2;
    cam.x = (b.minX + b.maxX) / 2;
    cam.y = (b.minY + b.maxY) / 2;
    cam.scale = Math.min(canvas.width / bw, canvas.height / bh) * 0.96;
  }

  function resizeCanvas() {
    dpr = window.devicePixelRatio || 1;
    const rect = canvas.getBoundingClientRect();
    const w = Math.max(1, Math.round(rect.width * dpr));
    const h = Math.max(1, Math.round(rect.height * dpr));
    if (w === canvas.width && h === canvas.height) return false;
    const hadSize = canvas.width > 1;
    const oldW = canvas.width, oldH = canvas.height;
    canvas.width = w;
    canvas.height = h;
    if (hadSize && data) cam.scale *= Math.min(w / oldW, h / oldH);
    return true;
  }

  // ---------- Rendering ----------
  let renderQueued = false;
  function requestRender() {
    if (renderQueued) return;
    renderQueued = true;
    requestAnimationFrame(() => { renderQueued = false; render(); });
  }

  function render() {
    const W = canvas.width, H = canvas.height;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.fillStyle = COLORS.bg;
    ctx.fillRect(0, 0, W, H);
    if (!data) return;

    const s = cam.scale;
    const cell = s * state.dot;
    if (cell < 3) renderPixels(W, H, s, cell);
    else renderShapes(W, H, s, cell);
    if (s >= 26) renderLabels(W, H, s);
  }

  function renderPixels(W, H, s, cell) {
    const img = ctx.createImageData(W, H);
    const buf = new Uint32Array(img.data.buffer);
    buf.fill(BG_U32);
    const { wx, wy, cat, primes, N } = data;
    const size = Math.max(data.minPx || 1, Math.round(cell));
    const half = size >> 1;
    const ox = W / 2 - cam.x * s, oy = H / 2 - cam.y * s;

    const plot = (i) => {
      const px = Math.round(wx[i] * s + ox) - half;
      const py = Math.round(wy[i] * s + oy) - half;
      if (px + size <= 0 || py + size <= 0 || px >= W || py >= H) return;
      const col = CAT_U32[cat[i]];
      const x0 = Math.max(0, px), x1 = Math.min(W, px + size);
      const y0 = Math.max(0, py), y1 = Math.min(H, py + size);
      for (let y = y0; y < y1; y++) {
        const row = y * W;
        for (let x = x0; x < x1; x++) buf[row + x] = col;
      }
    };

    if (state.composites) {
      for (let i = 0; i < N; i++) if (cat[i] === C_COMPOSITE) plot(i);
    }
    for (let k = 0; k < primes.length; k++) plot(primes[k]);
    ctx.putImageData(img, 0, 0);
  }

  function renderShapes(W, H, s, cell) {
    const { wx, wy, cat, primes, N, lat } = data;
    const ox = W / 2 - cam.x * s, oy = H / 2 - cam.y * s;
    const paths = CAT_COLORS.map(() => new Path2D());
    const hex = lat.cell === "hex";
    const round = lat.cell === "circle";
    const r = hex ? cell / (2 * S3) : cell / 2; // hex circumradius touches neighbors at dot = 1
    const m = r + 2;
    // pointy-top hexagon offsets
    const hx = [], hy = [];
    for (let k = 0; k < 6; k++) {
      const a = Math.PI / 6 + (k * Math.PI) / 3;
      hx.push(Math.cos(a) * r);
      hy.push(Math.sin(a) * r);
    }

    const add = (i) => {
      const px = wx[i] * s + ox, py = wy[i] * s + oy;
      if (px < -m || py < -m || px > W + m || py > H + m) return;
      const p = paths[cat[i]];
      if (round) {
        p.moveTo(px + r, py);
        p.arc(px, py, r, 0, 2 * Math.PI);
      } else if (hex) {
        p.moveTo(px + hx[0], py + hy[0]);
        for (let k = 1; k < 6; k++) p.lineTo(px + hx[k], py + hy[k]);
        p.closePath();
      } else {
        p.rect(px - r, py - r, cell, cell);
      }
    };

    if (state.composites) {
      for (let i = 0; i < N; i++) if (cat[i] === C_COMPOSITE) add(i);
    }
    for (let k = 0; k < primes.length; k++) add(primes[k]);

    for (let c = 0; c < paths.length; c++) {
      ctx.fillStyle = CAT_COLORS[c];
      ctx.fill(paths[c]);
    }
  }

  function labelStyle(i) {
    const c = data.cat[i];
    const filled = c !== C_COMPOSITE || state.composites;
    return c === C_COMPOSITE ? (filled ? "#8b93a7" : "#4a5263") : "#11141b";
  }

  function renderPointLabels(W, H, s) {
    const { wx, wy, points, start } = data;
    const x0 = (0 - W / 2) / s + cam.x, x1 = (W - W / 2) / s + cam.x;
    const y0 = (0 - H / 2) / s + cam.y, y1 = (H - H / 2) / s + cam.y;
    const fontPx = Math.min(16 * dpr, s * 0.3);
    ctx.font = `600 ${fontPx}px system-ui, sans-serif`;
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    const ox = W / 2 - cam.x * s, oy = H / 2 - cam.y * s;
    let drawn = 0;
    points.each(x0 - 1, y0 - 1, x1 + 1, y1 + 1, (i) => {
      const px = wx[i] * s + ox, py = wy[i] * s + oy;
      if (px < -s || py < -s || px > W + s || py > H + s) return false;
      ctx.fillStyle = labelStyle(i);
      ctx.fillText(String(start + i), px, py);
      return ++drawn > 20000;
    });
  }

  function renderLabels(W, H, s) {
    if (data.points) { renderPointLabels(W, H, s); return; }
    const { lat, indexOf, minX, minY, lw, lh, cat, start } = data;
    // visible lattice range: probe the four screen corners
    const corners = [[0, 0], [W, 0], [0, H], [W, H]].map(([x, y]) =>
      lat.fromWorld((x - W / 2) / s + cam.x, (y - H / 2) / s + cam.y));
    let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity;
    for (const [x, y] of corners) {
      x0 = Math.min(x0, x); x1 = Math.max(x1, x);
      y0 = Math.min(y0, y); y1 = Math.max(y1, y);
    }
    // hex lattices are skewed: widen the q range by the r span
    if (lat.cell === "hex") { const span = y1 - y0; x0 -= span; x1 += span; }
    x0 = Math.max(x0 - 1, minX); x1 = Math.min(x1 + 1, minX + lw - 1);
    y0 = Math.max(y0 - 1, minY); y1 = Math.min(y1 + 1, minY + lh - 1);
    if ((x1 - x0 + 1) * (y1 - y0 + 1) > 60000) return;

    const fontPx = Math.min(16 * dpr, s * 0.3);
    ctx.font = `600 ${fontPx}px system-ui, sans-serif`;
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    const ox = W / 2 - cam.x * s, oy = H / 2 - cam.y * s;
    const tmp = [0, 0];
    for (let y = y0; y <= y1; y++) {
      for (let x = x0; x <= x1; x++) {
        const i = indexOf(x, y);
        if (i < 0) continue;
        lat.toWorld(x, y, tmp);
        const px = tmp[0] * s + ox, py = tmp[1] * s + oy;
        if (px < -s || py < -s || px > W + s || py > H + s) continue;
        const c = cat[i];
        const filled = c !== C_COMPOSITE || state.composites;
        ctx.fillStyle = c === C_COMPOSITE ? (filled ? "#8b93a7" : "#4a5263") : "#11141b";
        ctx.fillText(String(start + i), px, py);
      }
    }
  }

  // ---------- Hover ----------
  function indexAt(clientX, clientY) {
    if (!data) return -1;
    const rect = canvas.getBoundingClientRect();
    const sx = (clientX - rect.left) * dpr, sy = (clientY - rect.top) * dpr;
    const wx = (sx - canvas.width / 2) / cam.scale + cam.x;
    const wy = (sy - canvas.height / 2) / cam.scale + cam.y;
    if (data.points) {
      const reach = Math.max(cam.scale * state.dot * 0.6, 8 * dpr) / cam.scale;
      return data.points.nearest(wx, wy, reach);
    }
    const [x, y] = data.lat.fromWorld(wx, wy);
    return data.indexOf(x, y);
  }

  function showHover(e) {
    const i = indexAt(e.clientX, e.clientY);
    if (i < 0) { ui.hover.hidden = true; return; }
    const n = data.start + i;
    const prime = n >= 2 && !sieve.composite[n];
    let extra = "";
    if (prime) {
      const c = data.cat[i];
      if (state.color === "twin" && c === C_A) extra = " · twin";
      if (state.color === "gap") {
        const p = previousPrime(n);
        extra = p ? ` · gap ${n - p} (after ${p.toLocaleString()})` : " · first prime";
      }
      if (state.color === "mod4") extra = ` · ≡ ${n % 4} mod 4`;
      if (state.color === "mod6") extra = ` · ≡ ${n % 6} mod 6`;
    }
    if (data.indexOf && data.indexOf.visits) {
      const rect0 = canvas.getBoundingClientRect();
      const wx = ((e.clientX - rect0.left) * dpr - canvas.width / 2) / cam.scale + cam.x;
      const wy = ((e.clientY - rect0.top) * dpr - canvas.height / 2) / cam.scale + cam.y;
      const [cx, cy] = data.lat.fromWorld(wx, wy);
      const v = data.indexOf.visits(cx, cy);
      if (v > 1) extra += ` · cell visited ${v.toLocaleString()} times`;
    }
    ui.hover.innerHTML = `n = <b>${n.toLocaleString()}</b> · ${prime ? "prime" : "not prime"}${extra}`;
    const rect = canvas.getBoundingClientRect();
    ui.hover.style.left = `${e.clientX - rect.left}px`;
    ui.hover.style.top = `${e.clientY - rect.top}px`;
    ui.hover.hidden = false;
  }

  // ---------- Pan / zoom ----------
  const pointers = new Map();
  let pinch = null;

  function zoomAt(sx, sy, factor) {
    const W = canvas.width, H = canvas.height;
    const wx = (sx - W / 2) / cam.scale + cam.x;
    const wy = (sy - H / 2) / cam.scale + cam.y;
    cam.scale = Math.min(200 * dpr, Math.max(1e-7, cam.scale * factor));
    cam.x = wx - (sx - W / 2) / cam.scale;
    cam.y = wy - (sy - H / 2) / cam.scale;
    requestRender();
  }

  canvas.addEventListener("wheel", (e) => {
    e.preventDefault();
    const rect = canvas.getBoundingClientRect();
    const delta = e.deltaMode === 1 ? e.deltaY * 16 : e.deltaY;
    zoomAt((e.clientX - rect.left) * dpr, (e.clientY - rect.top) * dpr, Math.exp(-delta * 0.0015));
  }, { passive: false });

  canvas.addEventListener("pointerdown", (e) => {
    canvas.setPointerCapture(e.pointerId);
    pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
    canvas.classList.add("dragging");
    if (pointers.size === 2) {
      const [a, b] = [...pointers.values()];
      pinch = { dist: Math.hypot(a.x - b.x, a.y - b.y) };
    }
  });

  canvas.addEventListener("pointermove", (e) => {
    const p = pointers.get(e.pointerId);
    if (!p) { showHover(e); return; }
    ui.hover.hidden = true;
    if (pointers.size === 1) {
      cam.x -= ((e.clientX - p.x) * dpr) / cam.scale;
      cam.y -= ((e.clientY - p.y) * dpr) / cam.scale;
      p.x = e.clientX; p.y = e.clientY;
      requestRender();
    } else if (pointers.size === 2 && pinch) {
      p.x = e.clientX; p.y = e.clientY;
      const [a, b] = [...pointers.values()];
      const dist = Math.hypot(a.x - b.x, a.y - b.y);
      const rect = canvas.getBoundingClientRect();
      const mx = ((a.x + b.x) / 2 - rect.left) * dpr, my = ((a.y + b.y) / 2 - rect.top) * dpr;
      if (pinch.dist > 0) zoomAt(mx, my, dist / pinch.dist);
      pinch.dist = dist;
    }
  });

  const endPointer = (e) => {
    pointers.delete(e.pointerId);
    if (pointers.size < 2) pinch = null;
    if (pointers.size === 0) canvas.classList.remove("dragging");
  };
  canvas.addEventListener("pointerup", endPointer);
  canvas.addEventListener("pointercancel", endPointer);
  canvas.addEventListener("pointerleave", () => { ui.hover.hidden = true; });

  // ---------- UI wiring ----------
  function populateDirections() {
    const names = LATTICES[state.grid].dirNames;
    if (state.dir >= names.length) state.dir = 0;
    ui.startDir.innerHTML = names.map((n, i) => `<option value="${i}">${n}</option>`).join("");
    ui.startDir.value = String(state.dir);
  }

  // Show only the controls that matter for the current layout.
  function updateLayoutControls() {
    const isShape = state.layout === "shape", isCircle = state.layout === "circle";
    const isWalk = state.layout === "walk";
    ui.shapeControls.hidden = !isShape;
    ui.circleControls.hidden = !isCircle;
    ui.walkControls.hidden = !isWalk;
    ui.walkNote.textContent = WALK_NOTES[state.walkRule];
    ui.spiralControls.hidden = isShape || isCircle || isWalk;
    ui.gridField.hidden = isCircle;
    ui.customFields.hidden = state.circle !== "custom";
    ui.circleNote.textContent = CIRCLE_NOTES[state.circle];
    ui.widthField.hidden = state.shape !== "rect";
    ui.shapeNote.textContent = SHAPE_NOTES[state.shape][state.grid === "square" ? "square" : "six"];
  }

  function syncUI() {
    document.querySelector(`input[name="grid"][value="${state.grid}"]`).checked = true;
    document.querySelector(`input[name="layout"][value="${state.layout}"]`).checked = true;
    document.querySelector(`input[name="order"][value="${state.order}"]`).checked = true;
    ui.shape.value = state.shape;
    ui.circle.value = state.circle;
    ui.walkRule.value = state.walkRule;
    ui.angle.value = state.angle;
    ui.radius.value = state.radius;
    ui.width.value = state.width;
    updateLayoutControls();
    document.querySelector(`input[name="turn"][value="${state.turn}"]`).checked = true;
    populateDirections();
    ui.core.value = state.core;
    ui.spaced.checked = state.spaced;
    if (![...ui.count.options].some((o) => o.value === String(state.count))) {
      ui.count.add(new Option(state.count.toLocaleString(), String(state.count)));
    }
    ui.count.value = String(state.count);
    ui.start.value = state.start;
    ui.colorMode.value = state.color;
    ui.dot.value = state.dot;
    ui.dotOut.textContent = `${Math.round(state.dot * 100)}%`;
    ui.composites.checked = state.composites;
  }

  function updateLegend() {
    const items = [[COLORS.origin, `start (${state.start})`]];
    if (state.color === "plain") items.push([COLORS.prime, "prime"]);
    if (state.color === "twin") items.push([COLORS.a, "twin prime"], [COLORS.prime, "other prime"]);
    if (state.color === "mod4") items.push([COLORS.a, "≡ 1 mod 4"], [COLORS.b, "≡ 3 mod 4"], [COLORS.prime, "2"]);
    if (state.color === "mod6") items.push([COLORS.a, "≡ 1 mod 6"], [COLORS.b, "≡ 5 mod 6"], [COLORS.prime, "2, 3"]);
    if (state.color === "gap" && data && data.gapCounts) {
      GAP_BUCKETS.forEach((b, k) =>
        items.push([b.color, `gap ${b.label} <small>(${data.gapCounts[k].toLocaleString()})</small>`]));
    }
    if (state.composites) items.push([COLORS.composite, "not prime"]);
    ui.legend.innerHTML = items.map(([c, t]) => `<span><i style="background:${c}"></i>${t}</span>`).join("");
  }

  function updateStatus(extra = "") {
    if (!data) return;
    const pct = ((data.primeCount / data.N) * 100).toFixed(2);
    ui.status.innerHTML =
      `${data.N.toLocaleString()} numbers (${data.start.toLocaleString()}–${(data.start + data.N - 1).toLocaleString()})<br>` +
      `${data.primeCount.toLocaleString()} primes (${pct}%) · built in ${Math.round(data.walkMs)} ms${extra}`;
  }

  const clampInt = (v, lo, hi, dflt) => {
    const n = Math.floor(Number(v));
    return Number.isFinite(n) ? Math.min(hi, Math.max(lo, n)) : dflt;
  };

  let genTimer = 0;
  function scheduleGenerate(delay = 0) {
    clearTimeout(genTimer);
    if (state.count >= 1000000) ui.status.textContent = "Computing…";
    // let the browser paint the status first
    genTimer = setTimeout(() => {
      try { generate(); } catch (err) {
        console.error(err);
        ui.status.textContent = `Error: ${err.message}`;
      }
    }, Math.max(delay, 16));
  }

  function readInputs() {
    state.grid = document.querySelector('input[name="grid"]:checked').value;
    state.turn = document.querySelector('input[name="turn"]:checked').value;
    state.dir = clampInt(ui.startDir.value, 0, 5, 0);
    state.core = clampInt(ui.core.value, 1, 5000, 1);
    state.spaced = ui.spaced.checked;
    state.count = clampInt(ui.count.value, 1, 4000000, 250000);
    state.start = clampInt(ui.start.value, 1, 40000000, 1);
    state.color = ui.colorMode.value;
    state.dot = Math.min(1, Math.max(0.2, Number(ui.dot.value) || 0.9));
    state.composites = ui.composites.checked;
    state.layout = document.querySelector('input[name="layout"]:checked').value;
    state.order = document.querySelector('input[name="order"]:checked').value;
    state.shape = ui.shape.value;
    state.width = clampInt(ui.width.value, 1, 5000, 30);
    state.circle = ui.circle.value;
    state.walkRule = ui.walkRule.value;
    state.radius = ui.radius.value;
    const a = Number(ui.angle.value);
    state.angle = Number.isFinite(a) ? Math.min(360, Math.max(0, a)) : 137.5;
  }

  document.querySelectorAll('input[name="grid"]').forEach((el) =>
    el.addEventListener("change", () => {
      readInputs();
      populateDirections();
      updateLayoutControls();
      scheduleGenerate();
    }));
  document.querySelectorAll('input[name="layout"], input[name="order"]').forEach((el) =>
    el.addEventListener("change", () => { readInputs(); updateLayoutControls(); scheduleGenerate(); }));
  [ui.circle, ui.radius, ui.walkRule].forEach((el) =>
    el.addEventListener("change", () => { readInputs(); updateLayoutControls(); scheduleGenerate(); }));
  ui.angle.addEventListener("input", () => {
    if (ui.angle.value === "") return;
    readInputs();
    scheduleGenerate(120);
  });
  ui.shape.addEventListener("change", () => { readInputs(); updateLayoutControls(); scheduleGenerate(); });
  document.querySelectorAll('input[name="turn"]').forEach((el) =>
    el.addEventListener("change", () => { readInputs(); scheduleGenerate(); }));

  [ui.startDir, ui.count, ui.spaced].forEach((el) =>
    el.addEventListener("change", () => { readInputs(); scheduleGenerate(); }));

  [ui.core, ui.start, ui.width].forEach((el) => {
    el.addEventListener("input", () => {
      if (el.value === "") return;
      readInputs();
      scheduleGenerate(350);
    });
    el.addEventListener("change", () => {
      readInputs();
      el.value = el === ui.core ? state.core : el === ui.width ? state.width : state.start;
      scheduleGenerate();
    });
  });

  ui.colorMode.addEventListener("change", () => {
    readInputs(); classify(); render(); writeHash(); updateStatus();
  });
  ui.composites.addEventListener("change", () => {
    readInputs(); updateLegend(); render(); writeHash();
  });
  ui.dot.addEventListener("input", () => {
    readInputs();
    ui.dotOut.textContent = `${Math.round(state.dot * 100)}%`;
    requestRender();
    writeHash();
  });

  $("fit").addEventListener("click", () => { fitView(); render(); });

  $("png").addEventListener("click", () => {
    canvas.toBlob((blob) => {
      if (!blob) return;
      const a = document.createElement("a");
      a.href = URL.createObjectURL(blob);
      const what = state.layout === "walk" ? `walk-${state.walkRule}`
        : state.layout === "circle"
        ? `${state.circle}${state.circle === "custom" ? `-${state.angle}deg-${state.radius}` : ""}`
        : state.layout === "shape"
        ? `${state.shape}${state.shape === "rect" ? `-W${state.width}` : ""}-${state.order}`
        : `L${state.core}`;
      const prefix = state.layout === "circle" ? "prime-circle" : `prime-spiral-${state.grid}`;
      a.download = `${prefix}-${what}-${state.count}.png`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(a.href), 1000);
    });
  });

  $("link").addEventListener("click", async () => {
    writeHash();
    try {
      await navigator.clipboard.writeText(location.href);
      updateStatus(" · link copied");
    } catch {
      window.prompt("Copy this link:", location.href);
    }
  });

  function setPanel(hidden) {
    document.body.classList.toggle("panel-hidden", hidden);
    $("showPanel").hidden = !hidden;
  }
  $("togglePanel").addEventListener("click", () => setPanel(true));
  $("showPanel").addEventListener("click", () => setPanel(false));

  // ---------- URL hash ----------
  function writeHash() {
    const p = new URLSearchParams(state.layout === "shape"
      ? { layout: "shape", shape: state.shape, order: state.order, ...(state.shape === "rect" ? { w: state.width } : {}) }
      : state.layout === "circle"
        ? { layout: "circle", circle: state.circle, ...(state.circle === "custom" ? { angle: state.angle, rad: state.radius } : {}) }
        : state.layout === "walk" ? { layout: "walk", rule: state.walkRule }
        : {});
    const rest = {
      grid: state.grid, L: state.core, sp: state.spaced ? 1 : 0, dir: state.dir, turn: state.turn,
      n: state.count, start: state.start, color: state.color,
      dot: state.dot, comp: state.composites ? 1 : 0,
    };
    for (const [k, v] of Object.entries(rest)) p.set(k, v);
    history.replaceState(null, "", `#${p}`);
  }

  function readHash() {
    const p = new URLSearchParams(location.hash.slice(1));
    if (LATTICES[p.get("grid")]) state.grid = p.get("grid");
    if (p.has("L")) state.core = clampInt(p.get("L"), 1, 5000, 1);
    if (p.has("sp")) state.spaced = p.get("sp") === "1";
    if (p.has("dir")) state.dir = clampInt(p.get("dir"), 0, 5, 0);
    if (p.get("turn") === "cw" || p.get("turn") === "ccw") state.turn = p.get("turn");
    if (p.has("n")) state.count = clampInt(p.get("n"), 1, 4000000, 250000);
    if (p.has("start")) state.start = clampInt(p.get("start"), 1, 40000000, 1);
    if (["plain", "twin", "mod4", "mod6", "gap"].includes(p.get("color"))) state.color = p.get("color");
    if (p.has("dot")) state.dot = Math.min(1, Math.max(0.2, Number(p.get("dot")) || 0.9));
    if (p.has("comp")) state.composites = p.get("comp") === "1";
    state.layout = ["shape", "circle", "walk"].includes(p.get("layout")) ? p.get("layout") : "spiral";
    if (WALK_NOTES[p.get("rule")]) state.walkRule = p.get("rule");
    if (CIRCLE_NOTES[p.get("circle")]) state.circle = p.get("circle");
    if (p.has("angle")) { const a = Number(p.get("angle")); if (Number.isFinite(a)) state.angle = Math.min(360, Math.max(0, a)); }
    if (p.get("rad") === "linear" || p.get("rad") === "sqrt") state.radius = p.get("rad");
    if (SHAPE_NOTES[p.get("shape")]) state.shape = p.get("shape");
    if (p.get("order") === "snake" || p.get("order") === "rows") state.order = p.get("order");
    if (p.has("w")) state.width = clampInt(p.get("w"), 1, 5000, 30);
  }

  // ---------- Startup ----------
  new ResizeObserver(() => {
    if (resizeCanvas()) render();
  }).observe(canvas);

  if (window.matchMedia("(max-width: 700px)").matches) setPanel(true);
  readHash();
  syncUI();
  resizeCanvas();
  scheduleGenerate();
})();
