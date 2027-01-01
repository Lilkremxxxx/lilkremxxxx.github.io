// Latent field: a WebGL point cloud behind the glass that morphs between shapes as the visitor moves through the site.
// startScene() resolves to a controller, or null when WebGL is unavailable (the CSS backdrop stays visible).

const THREE_URL = 'https://cdn.jsdelivr.net/npm/three@0.170.0/build/three.module.min.js';

export function mulberry32(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function gaussian(rand) {
  const u = Math.max(rand(), 1e-6);
  return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * rand());
}

// Strange attractors are integrated once and sampled in trajectory order, so point i follows point i-1 along
// the curve: the shader's travelling pulses (aOrder) then run along the real flow lines.
function attractor(out, count, rand, { derive, dt, start, warmup = 2000, stride = 2, map, jitter = 0.012 }) {
  let [x, y, z] = start;
  const advance = () => {
    const [dx, dy, dz] = derive(x, y, z);
    x += dx * dt;
    y += dy * dt;
    z += dz * dt;
  };
  for (let i = 0; i < warmup; i += 1) advance();
  for (let i = 0; i < count; i += 1) {
    for (let k = 0; k < stride; k += 1) advance();
    const [px, py, pz] = map(x, y, z);
    out[i * 3] = px + gaussian(rand) * jitter;
    out[i * 3 + 1] = py + gaussian(rand) * jitter;
    out[i * 3 + 2] = pz + gaussian(rand) * jitter;
  }
}

// Product shapes are drawn as lines: points are spread evenly along a set of polylines, in drawing order.
function along(lines) {
  const segments = [];
  let total = 0;
  lines.forEach((line) => {
    for (let i = 1; i < line.length; i += 1) {
      const length = Math.hypot(line[i][0] - line[i - 1][0], line[i][1] - line[i - 1][1], line[i][2] - line[i - 1][2]);
      if (!length) continue;
      segments.push({ a: line[i - 1], b: line[i], start: total, length });
      total += length;
    }
  });
  let index = 0;
  // t must grow from call to call, so one forward walk covers all points.
  return (t) => {
    const at = t * total;
    while (index < segments.length - 1 && at > segments[index].start + segments[index].length) index += 1;
    const { a, b, start, length } = segments[index];
    const k = Math.min(Math.max((at - start) / length, 0), 1);
    return [a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k, a[2] + (b[2] - a[2]) * k];
  };
}

// The lime points draw `accent` (what the product adds), the blue ones draw `base`.
function draw(out, count, rand, lime, { base, accent, jitter = 0.01 }) {
  const accents = lime.reduce((sum, value) => sum + value, 0);
  const at = [along(base), along(accent)];
  const size = [count - accents, accents];
  const seen = [0, 0];
  for (let i = 0; i < count; i += 1) {
    const k = lime[i] ? 1 : 0;
    const point = at[k](seen[k] / Math.max(size[k], 1));
    seen[k] += 1;
    for (let axis = 0; axis < 3; axis += 1) out[i * 3 + axis] = point[axis] + gaussian(rand) * jitter;
  }
}

const curve = (steps, point) => Array.from({ length: steps + 1 }, (_, i) => point(i / steps));

// Each builder fills `out` (Float32Array, xyz per point) deterministically; index order = path order.
export const SHAPES = {
  // Hero: the Lorenz "butterfly" — the iconic picture of a chaotic system.
  lorenz(out, count, rand) {
    const sigma = 10;
    const rho = 28;
    const beta = 8 / 3;
    attractor(out, count, rand, {
      derive: (x, y, z) => [sigma * (y - x), x * (rho - z) - y, x * y - beta * z],
      // ~26 time units: enough loops to draw both wings, few enough that each trail stays crisp.
      dt: 0.003,
      start: [0.1, 0, 0],
      stride: Math.max(1, Math.round(26 / (count * 0.003))),
      map: (x, y, z) => [x / 12.5, (z - 24) / 12.5, y / 12.5],
      jitter: 0.008
    });
  },
  // About: the Aizawa attractor — a sphere threaded by a tube, soft and intricate.
  aizawa(out, count, rand) {
    const [a, b, c, d, e, f] = [0.95, 0.7, 0.6, 3.5, 0.25, 0.1];
    attractor(out, count, rand, {
      derive: (x, y, z) => [
        (z - b) * x - d * y,
        d * x + (z - b) * y,
        c + a * z - (z ** 3) / 3 - (x * x + y * y) * (1 + e * z) + f * z * x ** 3
      ],
      dt: 0.008,
      start: [0.1, 0, 0],
      stride: Math.max(2, Math.round(20000 / count)),
      map: (x, y, z) => [x * 1.45, (z - 0.55) * 1.45, y * 1.45]
    });
  },
  // Skills: Thomas' cyclically symmetric attractor — dense, braided connections.
  thomas(out, count, rand) {
    const k = 0.19;
    attractor(out, count, rand, {
      derive: (x, y, z) => [Math.sin(y) - k * x, Math.sin(z) - k * y, Math.sin(x) - k * z],
      dt: 0.05,
      start: [1.1, 1.1, -0.01],
      stride: Math.max(1, Math.round(380 / (count * 0.05))),
      map: (x, y, z) => [x * 0.42, y * 0.42, z * 0.42],
      jitter: 0.015
    });
  },
  // Work: a real feed-forward net — neurons as bright knots, signals travelling along every connection.
  network(out, count, rand) {
    const layerX = [-2.6, -1.3, 0, 1.3, 2.6];
    const sizes = [4, 6, 7, 6, 3];
    const nodes = layerX.map((x, layer) => Array.from({ length: sizes[layer] }, (_, n) => {
      const y = (n - (sizes[layer] - 1) / 2) * 0.55;
      return [x, y, Math.sin(n * 1.7 + layer) * 0.35];
    }));
    const edges = [];
    for (let layer = 0; layer < nodes.length - 1; layer += 1) {
      nodes[layer].forEach((from) => nodes[layer + 1].forEach((to) => edges.push([from, to])));
    }
    const allNodes = nodes.flat();
    const nodePoints = Math.floor(count * 0.3);
    let i = 0;
    for (; i < nodePoints; i += 1) {
      const node = allNodes[i % allNodes.length];
      out[i * 3] = node[0] + gaussian(rand) * 0.06;
      out[i * 3 + 1] = node[1] + gaussian(rand) * 0.06;
      out[i * 3 + 2] = node[2] + gaussian(rand) * 0.06;
    }
    const perEdge = Math.max(2, Math.floor((count - nodePoints) / edges.length));
    for (let e = 0; e < edges.length && i < count; e += 1) {
      const [from, to] = edges[e];
      for (let j = 0; j < perEdge && i < count; j += 1, i += 1) {
        const t = j / perEdge;
        out[i * 3] = from[0] + (to[0] - from[0]) * t + gaussian(rand) * 0.008;
        out[i * 3 + 1] = from[1] + (to[1] - from[1]) * t + gaussian(rand) * 0.008;
        out[i * 3 + 2] = from[2] + (to[2] - from[2]) * t + gaussian(rand) * 0.008;
      }
    }
    for (; i < count; i += 1) {
      const node = allNodes[i % allNodes.length];
      out[i * 3] = node[0] + gaussian(rand) * 0.1;
      out[i * 3 + 1] = node[1] + gaussian(rand) * 0.1;
      out[i * 3 + 2] = node[2] + gaussian(rand) * 0.1;
    }
  },
  // Education: a horizontal DNA double helix with base-pair rungs.
  helix(out, count, rand) {
    const strandPoints = Math.floor(count * 0.36);
    const rungs = 34;
    const length = 6.4;
    let i = 0;
    for (let strand = 0; strand < 2; strand += 1) {
      for (let j = 0; j < strandPoints; j += 1, i += 1) {
        const x = -length / 2 + (j / strandPoints) * length;
        const angle = x * 1.55 + strand * Math.PI;
        out[i * 3] = x + gaussian(rand) * 0.01;
        out[i * 3 + 1] = Math.sin(angle) * 1.0 + gaussian(rand) * 0.035;
        out[i * 3 + 2] = Math.cos(angle) * 1.0 + gaussian(rand) * 0.035;
      }
    }
    const perRung = Math.max(2, Math.floor((count - i) / rungs));
    for (let r = 0; r < rungs && i < count; r += 1) {
      const x = -length / 2 + ((r + 0.5) / rungs) * length;
      const angle = x * 1.55;
      for (let j = 0; j < perRung && i < count; j += 1, i += 1) {
        const t = j / perRung * 2 - 1;
        out[i * 3] = x + gaussian(rand) * 0.012;
        out[i * 3 + 1] = Math.sin(angle) * t + gaussian(rand) * 0.012;
        out[i * 3 + 2] = Math.cos(angle) * t + gaussian(rand) * 0.012;
      }
    }
    for (; i < count; i += 1) {
      out[i * 3] = (rand() - 0.5) * length;
      out[i * 3 + 1] = gaussian(rand) * 0.04;
      out[i * 3 + 2] = gaussian(rand) * 0.04;
    }
  },
  // Writing: a four-armed galaxy with a bright bulge, tilted toward the viewer.
  galaxy(out, count, rand) {
    const tilt = 0.55;
    const bulge = Math.floor(count * 0.18);
    for (let i = 0; i < count; i += 1) {
      let x;
      let y;
      let z;
      if (i < bulge) {
        x = gaussian(rand) * 0.32;
        y = gaussian(rand) * 0.18;
        z = gaussian(rand) * 0.32;
      } else {
        const arm = i % 4;
        const t = ((i - bulge) / (count - bulge));
        const r = 0.3 + Math.pow(t, 0.8) * 2.9;
        const angle = (arm * Math.PI) / 2 + Math.log(r + 0.4) * 2.6 + gaussian(rand) * (0.08 + 0.04 * r);
        x = Math.cos(angle) * r + gaussian(rand) * 0.05;
        z = Math.sin(angle) * r + gaussian(rand) * 0.05;
        y = gaussian(rand) * 0.06 * (1.4 - r / 3.2);
      }
      out[i * 3] = x;
      out[i * 3 + 1] = y * Math.cos(tilt) - z * Math.sin(tilt);
      out[i * 3 + 2] = y * Math.sin(tilt) + z * Math.cos(tilt);
    }
  },
  // Contact: a calm interference surface, rows ordered left to right.
  waves(out, count, rand) {
    const cols = Math.ceil(Math.sqrt(count * 1.6));
    const rows = Math.ceil(count / cols);
    for (let i = 0; i < count; i += 1) {
      const row = i % rows;
      const col = Math.floor(i / rows);
      const x = -4.6 + (col / cols) * 9.2;
      const z = -2.6 + (row / rows) * 5.2;
      const h = 0.38 * Math.sin(1.25 * x + 0.6 * z) * Math.cos(0.7 * z - 0.3 * x) + gaussian(rand) * 0.01;
      const tilt = 0.55;
      out[i * 3] = x + gaussian(rand) * 0.01;
      out[i * 3 + 1] = -0.35 + h * Math.cos(tilt) + z * Math.sin(tilt);
      out[i * 3 + 2] = -h * Math.sin(tilt) + z * Math.cos(tilt);
    }
  },
  // FinSTAR: candlesticks, then a fan of forecast paths.
  market(out, count, rand, lime) {
    const base = [];
    let price = -0.75;
    for (let i = 0; i < 17; i += 1) {
      const x = -2.7 + i * 0.235;
      const open = price;
      price += 0.085 + Math.sin(i * 1.15) * 0.3 + (rand() - 0.5) * 0.22;
      const [low, high] = [Math.min(open, price), Math.max(open, price) + 0.05];
      const w = 0.075;
      const ring = (y) => [[x - w, y, -w], [x + w, y, -w], [x + w, y, w], [x - w, y, w], [x - w, y, -w]];
      base.push([[x, low - 0.1 - rand() * 0.22, 0], [x, high + 0.1 + rand() * 0.22, 0]]);
      for (let y = low; y <= high; y += 0.045) base.push(ring(y));
    }
    const start = [-2.7 + 16 * 0.235, price, 0];
    const accent = [-1, -0.5, 0, 0.5, 1].map((spread) => curve(24, (t) => [
      start[0] + t * 1.5,
      start[1] + t * 0.25 + spread * t * t * 1.05 + Math.sin(t * 9 + spread * 4) * 0.05 * t,
      spread * t * 0.5
    ]));
    draw(out, count, rand, lime, { base, accent, jitter: 0.009 });
  },
  // Invera: a studio microphone, because the interview is spoken; the lit arcs are the voice it hears.
  mic(out, count, rand, lime) {
    const turn = Math.PI * 2;
    const [radius, half, middle] = [0.62, 0.42, 0.72];
    const head = (t) => {
      const s = t * 2 - 1;
      return [Math.cos(s * Math.PI / 2) * radius, middle + Math.sin(s * Math.PI / 2) * radius + Math.sign(s) * half * Math.min(1, Math.abs(s) * 3)];
    };
    const loop = (r, y) => curve(48, (t) => [Math.cos(t * turn) * r, y, Math.sin(t * turn) * r]);
    const base = [];
    for (let k = 1; k < 26; k += 1) base.push(loop(...head(k / 26)));
    for (let k = 0; k < 28; k += 1) {
      base.push(curve(40, (t) => {
        const [r, y] = head(t);
        const a = (k / 28) * turn + t * 1.1;
        return [Math.cos(a) * r, y, Math.sin(a) * r];
      }));
    }
    [0.98, 1.01].forEach((r) => base.push(curve(60, (t) => [Math.cos(Math.PI + t * Math.PI) * r, 0.55 + Math.sin(Math.PI + t * Math.PI) * r * 1.05, 0])));
    [-0.03, 0.03].forEach((o) => base.push([[o, -0.48, 0], [o, -1.3, 0]], [[0, -0.48, o], [0, -1.3, o]]));
    [0.2, 0.4, 0.58, 0.62].forEach((r) => base.push(loop(r, -1.32)));
    const accent = [0.68, 0.72, 0.76].map((y) => loop(radius * 1.03, y));
    [-1, 1].forEach((side) => [[1.45, 0.55], [1.8, 0.7], [2.15, 0.8]].forEach(([r, wide]) => {
      accent.push(curve(50, (t) => {
        const a = (t * 2 - 1) * wide;
        return [side * Math.cos(a) * r, middle + Math.sin(a) * r, 0];
      }));
    }));
    draw(out, count, rand, lime, { base, accent, jitter: 0.006 });
  },
  // Verba: stacked speech waveforms, one line per moment; the lit line is the one being transcribed.
  voice(out, count, rand, lime) {
    const rows = 15;
    const line = (row, lift = 0) => {
      const [p1, p2, p3] = [rand() * 6, rand() * 6, rand() * 6];
      return curve(150, (t) => {
        const x = (t - 0.5) * 5;
        const speech = Math.exp(-((x - Math.sin(row * 0.7) * 0.45) ** 2) * 0.75);
        const h = Math.abs(Math.sin(x * 4.2 + p1) * 0.55 + Math.sin(x * 7.3 + p2) * 0.35 + Math.sin(x * 11 + p3) * 0.1);
        return [x, -1.5 + (row / rows) * 2.7 + speech * h * 0.85 + lift, 1.1 - (row / rows) * 2.2];
      });
    };
    const base = Array.from({ length: rows }, (_, row) => line(row));
    draw(out, count, rand, lime, { base: base.filter((_, row) => row !== 5), accent: [base[5]], jitter: 0.006 });
  },
  // Deck: a tablet full of buttons; one is pressed and the press spreads.
  deck(out, count, rand, lime) {
    const lean = ([x, y, z]) => [x * 0.94 - y * 0.12, y * 0.97 + x * 0.12, z + x * 0.34 - y * 0.3];
    const box = (x, y, w, h, r, z = 0) => {
      const path = [[x + w / 2, y + h / 2 - r, 0], [x - w / 2 + r, y + h / 2, 1], [x - w / 2, y - h / 2 + r, 2], [x + w / 2 - r, y - h / 2, 3]]
        .flatMap(([, , q]) => curve(8, (t) => {
          const a = (q + t) * Math.PI / 2;
          return [x + (q === 0 || q === 3 ? 1 : -1) * (w / 2 - r) + Math.cos(a) * r, y + (q < 2 ? 1 : -1) * (h / 2 - r) + Math.sin(a) * r, z];
        }));
      return [...path, path[0]];
    };
    const base = [];
    [[0, 0], [0.04, 0], [0, -0.22], [0.04, -0.22]].forEach(([grow, z]) => base.push(box(0, 0, 4.9 + grow, 3.5 + grow, 0.34, z)));
    const accent = [];
    const key = (col, row, w = 1, h = 1) => [(col + w / 2) * 1.08 - 2.16, 1.44 - (row + h / 2) * 0.96, w * 1.08 - 0.14, h * 0.96 - 0.14];
    [[2, 0], [3, 0], [2, 1, 2, 1], [0, 2, 2, 1], [2, 2], [3, 2]].forEach((cell) => {
      const [x, y, w, h] = key(...cell);
      [0, 0.035].forEach((inset) => base.push(box(x, y, w - inset, h - inset, 0.15, 0.03)));
    });
    // The big key is a microphone.
    const [mx, my, mw, mh] = key(0, 0, 2, 2);
    [0, 0.03, 0.06, 0.09].forEach((inset) => accent.push(box(mx, my, mw - inset, mh - inset, 0.22, 0.22)));
    [0, 0.05].forEach((inset) => accent.push(box(mx, my + 0.22, 0.4 - inset, 0.78 - inset, 0.17, 0.26)));
    [0.4, 0.44].forEach((r) => accent.push(curve(30, (t) => [mx - Math.cos(t * Math.PI) * r, my + 0.1 - Math.sin(t * Math.PI) * r, 0.26])));
    accent.push([[mx, my - 0.32, 0.26], [mx, my - 0.6, 0.26]], [[mx - 0.2, my - 0.6, 0.26], [mx + 0.2, my - 0.6, 0.26]]);
    [1.4, 1.75].forEach((r, step) => base.push(curve(90, (t) => [mx + Math.cos(t * Math.PI * 2) * r, my + Math.sin(t * Math.PI * 2) * r, 0.5 + step * 0.35])));
    draw(out, count, rand, lime, { base: base.map((path) => path.map(lean)), accent: accent.map((path) => path.map(lean)), jitter: 0.006 });
  },
  // Bang-Humanizer: lines of text that start as identical dashes and end as handwriting.
  rewrite(out, count, rand, lime) {
    const base = [];
    const accent = [];
    for (let row = 0; row < 9; row += 1) {
      const y = 1.5 - row * 0.375;
      const turn = -0.35 + Math.sin(row * 1.9) * 0.35;
      const end = row === 8 ? 1.1 : 2.55 - rand() * 0.35;
      for (let x = -2.6; x < turn - 0.15; x += 0.3) {
        base.push([[x, y - 0.04, 0], [x + 0.2, y - 0.04, 0]], [[x, y + 0.04, 0], [x + 0.2, y + 0.04, 0]]);
      }
      const phase = rand() * 6;
      const script = curve(260, (t) => {
        const x = turn + (end - turn) * t;
        const a = x * 21 + phase;
        const grow = Math.min(t * 5, 1) * (0.72 + 0.42 * Math.sin(x * 4.3 + phase) + 0.2 * Math.sin(x * 9.7));
        return [x + Math.cos(a) * 0.062 * grow, y + Math.sin(a) * 0.115 * grow, Math.sin(x * 1.6 + row) * 0.12 * t];
      });
      (row % 3 === 1 ? accent : base).push(script);
    }
    draw(out, count, rand, lime, { base, accent, jitter: 0.006 });
  },
  // Bang-Reviewer-Report: a stack of pages with a tick in front.
  review(out, count, rand, lime) {
    const base = [];
    for (let page = 0; page < 4; page += 1) {
      const [dx, dy, z] = [page * 0.26 - 0.5, page * 0.17 - 0.25, 0.5 - page * 0.5];
      const at = (x, y) => [x + dx, y + dy, z];
      base.push([at(-1.15, -1.55), at(1.15, -1.55), at(1.15, 1.55), at(-1.15, 1.55), at(-1.15, -1.55)]);
      if (page) continue;
      base.push([at(-0.9, 1.22), at(0.35, 1.22)], [at(-0.9, 1.15), at(0.35, 1.15)]);
      for (let row = 0; row < 11; row += 1) {
        const y = 0.85 - row * 0.2;
        const end = row % 4 === 3 ? 0.1 + rand() * 0.4 : 0.9;
        base.push([at(-0.9, y), at(end, y)], [at(-0.9, y - 0.025), at(end, y - 0.025)]);
      }
    }
    const tick = (o) => [[-0.35 + o, -0.75 + o, 1], [0.1 + o, -1.2 + o, 1], [1.05 + o, 0.1 + o, 1]];
    draw(out, count, rand, lime, { base, accent: [0, 0.03, 0.06, 0.09].map(tick), jitter: 0.008 });
  },
  // Bang-process: a rocket climbing through gates; the flame and the gate it is passing are lit.
  process(out, count, rand, lime) {
    const lean = -0.5;
    const tilt = ([x, y, z]) => [x * Math.cos(lean) - y * Math.sin(lean), x * Math.sin(lean) + y * Math.cos(lean), z];
    const hull = (t) => [0.5 * Math.sin(Math.PI * (0.2 + 0.8 * t)) ** 0.8, -0.75 + t * 2.2]; // t = 0 at the engine, 1 at the tip
    const loop = (r, y) => curve(70, (t) => [Math.cos(t * Math.PI * 2) * r, y, Math.sin(t * Math.PI * 2) * r]);
    const base = [];
    for (let k = 0; k < 14; k += 1) {
      const a = (k / 14) * Math.PI * 2;
      base.push(curve(40, (t) => { const [r, y] = hull(t); return [Math.cos(a) * r, y, Math.sin(a) * r]; }));
    }
    [0, 0.07, 0.62, 0.66].forEach((t) => base.push(loop(...hull(t))));
    for (let k = 0; k < 4; k += 1) {
      const a = (k / 4) * Math.PI * 2;
      [1, 0.86, 0.72].forEach((s) => base.push([[0.44, 0.05], [0.44 + 0.5 * s, -0.55], [0.44 + 0.5 * s, -1.05 * s], [0.36, -0.68]].map(([r, y]) => [Math.cos(a) * r, y, Math.sin(a) * r])));
    }
    [-1.45, 1.75].forEach((y) => [1.02, 1.06].forEach((r) => base.push(loop(r, y))));
    const accent = [1.2, 1.24, 1.28].map((r) => loop(r, 0.2));
    for (let k = 0; k < 9; k += 1) {
      const a = (k / 9) * Math.PI * 2;
      const long = 0.7 + rand() * 0.55;
      accent.push(curve(24, (t) => [Math.cos(a) * 0.27 * (1 - t) ** 0.7, -0.85 - t * long, Math.sin(a) * 0.27 * (1 - t) ** 0.7]));
    }
    draw(out, count, rand, lime, { base: base.map((path) => path.map(tilt)), accent: accent.map((path) => path.map(tilt)), jitter: 0.007 });
  },
  haze(out, count, rand) {
    for (let i = 0; i < count; i += 1) {
      const r = 2.5 + Math.pow(rand(), 0.5) * 2.5;
      const theta = rand() * Math.PI * 2;
      const phi = Math.acos(2 * rand() - 1);
      out[i * 3] = r * Math.sin(phi) * Math.cos(theta);
      out[i * 3 + 1] = r * Math.cos(phi) * 0.7;
      out[i * 3 + 2] = r * Math.sin(phi) * Math.sin(theta) - 1;
    }
  },
  // Boot state: everything collapsed into a dense core before the manifold unfolds.
  core(out, count, rand) {
    for (let i = 0; i < count; i += 1) {
      out[i * 3] = gaussian(rand) * 0.08;
      out[i * 3 + 1] = gaussian(rand) * 0.08;
      out[i * 3 + 2] = gaussian(rand) * 0.08;
    }
  }
};

const VERTEX = /* glsl */ `
  attribute vec3 aFrom;
  attribute vec3 aTo;
  attribute float aSeed;
  attribute float aLime;
  attribute float aOrder;
  uniform float uTime;
  uniform float uMix;
  uniform float uSize;
  uniform float uScale;
  uniform float uPixelRatio;
  uniform float uWaveFront;
  uniform float uWaveAmp;
  uniform vec2 uMouse;
  uniform float uMouseAmp;
  uniform float uAspect;
  uniform vec3 uRipple;
  uniform float uGlow;
  varying float vLime;
  varying float vSeed;
  varying float vDepth;
  varying float vGlow;

  float easeInOut(float t) {
    return t < 0.5 ? 4.0 * t * t * t : 1.0 - pow(-2.0 * t + 2.0, 3.0) / 2.0;
  }

  void main() {
    // Per-point stagger: points leave in waves, then travel on an outward arc.
    float local = easeInOut(clamp(uMix * 1.35 - aSeed * 0.35, 0.0, 1.0));
    vec3 p = mix(aFrom, aTo, local) * uScale;
    p += normalize(p + 0.0001) * sin(local * 3.14159) * 0.45;
    float t = uTime * 0.25 + aSeed * 6.2831;
    p += vec3(sin(t + p.y * 1.7), cos(t * 0.9 + p.x * 1.3), sin(t * 1.1 + p.z * 1.5)) * 0.018;

    // Breathing twist: the core turns further than the rim, then eases back (never winds up).
    float twist = 0.22 * sin(uTime * 0.35) / (0.8 + length(p.xz));
    float cs = cos(twist);
    float sn = sin(twist);
    p.xz = mat2(cs, -sn, sn, cs) * p.xz;

    // Data pulses travelling along the path order (attractor flow lines, network edges, DNA strands).
    float pulse = smoothstep(0.968, 1.0, fract(aOrder * 9.0 - uTime * 0.07));

    // Forward pass: a signal front sweeping along x lights and lifts the points it crosses.
    float wave = uWaveAmp * exp(-pow((p.x - uWaveFront) * 2.2, 2.0));
    p += normalize(p + 0.0001) * wave * 0.14;

    vec4 mv = modelViewMatrix * vec4(p, 1.0);
    vec4 clip = projectionMatrix * mv;
    vec2 ndc = clip.xy / clip.w;

    // Pointer lens + click ripple, measured in screen space so they feel attached to the cursor.
    vec2 dv = (ndc - uMouse) * vec2(uAspect, 1.0);
    float mouseF = uMouseAmp * smoothstep(0.45, 0.0, length(dv));
    vec2 dir = normalize(dv + 0.0001);
    float ripple = 0.0;
    if (uRipple.z >= 0.0) {
      vec2 rv = (ndc - uRipple.xy) * vec2(uAspect, 1.0);
      ripple = exp(-pow((length(rv) - uRipple.z * 1.7) * 8.0, 2.0)) * max(0.0, 1.0 - uRipple.z / 1.4);
      if (ripple > mouseF) dir = normalize(rv + 0.0001);
    }
    mv.xy += dir * (mouseF * 0.6 + ripple * 0.4) * (-mv.z) * 0.12;
    gl_Position = projectionMatrix * mv;

    float glow = clamp(wave + mouseF * 0.9 + ripple + pulse * 0.8, 0.0, 1.6) * uGlow;
    float size = uSize * (aLime > 0.5 ? 1.8 : 1.0) * (0.6 + aSeed * 0.8) * (1.0 + glow * 0.9);
    gl_PointSize = size * uPixelRatio * (6.0 / -mv.z);
    vLime = aLime;
    vSeed = aSeed;
    vDepth = -mv.z;
    vGlow = glow;
  }
`;

const FRAGMENT = /* glsl */ `
  uniform float uTime;
  uniform float uIntensity;
  uniform float uGlow;
  uniform vec3 uBlue;
  uniform vec3 uLime;
  varying float vLime;
  varying float vSeed;
  varying float vDepth;
  varying float vGlow;

  void main() {
    float d = length(gl_PointCoord - 0.5);
    // Bright core + soft halo reads as bokeh once the glass blurs it.
    float disc = smoothstep(0.5, 0.0, d) * 0.55 + smoothstep(0.2, 0.0, d) * 0.65;
    float twinkle = vLime > 0.5 ? 1.0 - 0.45 * uGlow * (0.5 - 0.5 * sin(uTime * 2.2 + vSeed * 40.0)) : 1.0;
    float depthFade = clamp(1.3 - (vDepth - 4.0) * 0.1, 0.3, 1.0);
    vec3 color = mix(uBlue, uLime, clamp(vLime + vGlow * 0.85, 0.0, 1.0));
    color = mix(color, vec3(1.0), vGlow * 0.25);
    float alpha = disc * uIntensity * twinkle * depthFade * (vLime > 0.5 ? 1.0 : 0.8) * (1.0 + vGlow * 0.8);
    gl_FragColor = vec4(color * alpha, alpha);
  }
`;

const easeInOutSine = (t) => -(Math.cos(Math.PI * t) - 1) / 2;

// Asked before three.js is downloaded: without WebGL 2 it could only fail.
function hasWebGL() {
  const gl = document.createElement('canvas').getContext('webgl2');
  gl?.getExtension('WEBGL_lose_context')?.loseContext();
  return Boolean(gl);
}

export async function startScene(canvas, { reducedMotion = false } = {}) {
  if (!hasWebGL()) return null;
  let THREE;
  try {
    THREE = await import(THREE_URL);
  } catch (_error) {
    return null;
  }

  const isNarrow = window.matchMedia('(max-width: 760px)').matches;
  const finePointer = window.matchMedia('(pointer: fine)').matches;
  // Touch devices (phones and tablets) get the light tier regardless of width: the glass above the canvas
  // re-blurs every frame while scrolling, so GPU headroom matters more than point count there.
  const touch = window.matchMedia('(pointer: coarse)').matches;
  const lowPower = (navigator.hardwareConcurrency || 4) <= 2 || navigator.connection?.saveData === true;
  const count = lowPower ? 2400 : isNarrow ? 2800 : touch ? 3600 : 8000;

  let renderer;
  try {
    renderer = new THREE.WebGLRenderer({ canvas, antialias: false, alpha: true, powerPreference: 'low-power' });
  } catch (_error) {
    return null;
  }
  const maxDpr = lowPower ? 1 : touch ? 1.25 : 1.75;
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, maxDpr));
  renderer.setClearColor(0x000000, 0);

  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(45, 1, 0.1, 50);
  camera.position.set(0, 0, 7.5);

  const rand = mulberry32(20260617);
  const from = new Float32Array(count * 3);
  const to = new Float32Array(count * 3);
  const seeds = new Float32Array(count);
  const lime = new Float32Array(count);
  const order = new Float32Array(count);
  for (let i = 0; i < count; i += 1) {
    seeds[i] = rand();
    lime[i] = rand() < 0.12 ? 1 : 0;
    order[i] = i / count;
  }
  const shapeCache = new Map();
  const shapeBuffer = (name) => {
    if (!shapeCache.has(name)) {
      const buffer = new Float32Array(count * 3);
      SHAPES[name](buffer, count, mulberry32(name.length * 9973 + name.charCodeAt(0) * 31 + 17), lime);
      shapeCache.set(name, buffer);
    }
    return shapeCache.get(name);
  };

  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.BufferAttribute(new Float32Array(count * 3), 3));
  geometry.setAttribute('aFrom', new THREE.BufferAttribute(from, 3));
  geometry.setAttribute('aTo', new THREE.BufferAttribute(to, 3));
  geometry.setAttribute('aSeed', new THREE.BufferAttribute(seeds, 1));
  geometry.setAttribute('aLime', new THREE.BufferAttribute(lime, 1));
  geometry.setAttribute('aOrder', new THREE.BufferAttribute(order, 1));
  geometry.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 12);

  const uniforms = {
    uTime: { value: 0 },
    uMix: { value: 1 },
    uSize: { value: isNarrow ? 5.6 : 5.2 },
    uScale: { value: isNarrow ? 1.0 : 1.25 },
    uPixelRatio: { value: renderer.getPixelRatio() },
    uIntensity: { value: 0 },
    uGlow: { value: 1 },
    uWaveFront: { value: -99 },
    uWaveAmp: { value: 0 },
    uMouse: { value: new THREE.Vector2(9, 9) },
    uMouseAmp: { value: 0 },
    uAspect: { value: 1 },
    uRipple: { value: new THREE.Vector3(0, 0, -1) },
    uBlue: { value: new THREE.Color('#3992ff') },
    uLime: { value: new THREE.Color('#bdff00') }
  };

  const material = new THREE.ShaderMaterial({
    vertexShader: VERTEX,
    fragmentShader: FRAGMENT,
    uniforms,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending
  });

  const group = new THREE.Group();
  group.add(new THREE.Points(geometry, material));
  scene.add(group);

  const state = {
    mode: 'tween',
    pair: ['core', 'lorenz'],
    shape: 'lorenz',
    tweenStart: 0,
    tweenDuration: 1700,
    tweening: false,
    mixTarget: 1,
    intensityTarget: 1,
    focusX: 0,
    focusXTarget: 0,
    focusY: 0,
    focusYTarget: 0,
    scaleTarget: isNarrow ? 1.0 : 1.25,
    pointer: { x: 0, y: 0, lastMove: -1e9 },
    tilt: { x: 0, y: 0 },
    // Mouse drag on empty space turns the shape; it eases back after release.
    drag: { on: false, x: 0, y: 0, targetX: 0, targetY: 0 },
    waveStart: -1e9,
    nextWave: 0,
    rippleStart: -1e9,
    dollyStart: -1e9,
    baseZ: 7.5,
    running: false,
    width: 0,
    height: 0,
    frame: 0,
    scrollUntil: 0,
    slowFrames: 0,
    sampledFrames: 0,
    lastTime: performance.now(),
    // Home: the tunnel draws instead of the field, with the same renderer, clock and pointer easing.
    host: null,
    nextHost: null,
    fade: 1,
    // Calm mode (reading routes): slower clock, weaker glow, no waves or pointer effects.
    calm: false,
    clock: 0,
    speed: 1,
    speedTarget: 1,
    glowTarget: 1,
    spin: 0
  };

  function setPair(a, b) {
    if (state.pair[0] === a && state.pair[1] === b) return;
    state.pair = [a, b];
    from.set(shapeBuffer(a));
    to.set(shapeBuffer(b));
    geometry.attributes.aFrom.needsUpdate = true;
    geometry.attributes.aTo.needsUpdate = true;
  }

  function currentPositions() {
    const mix = uniforms.uMix.value;
    const out = new Float32Array(count * 3);
    for (let i = 0; i < count; i += 1) {
      let local = Math.min(Math.max(mix * 1.35 - seeds[i] * 0.35, 0), 1);
      local = local < 0.5 ? 4 * local ** 3 : 1 - (-2 * local + 2) ** 3 / 2;
      for (let k = 0; k < 3; k += 1) {
        const j = i * 3 + k;
        out[j] = from[j] + (to[j] - from[j]) * local;
      }
    }
    return out;
  }

  function fireWave(now = performance.now()) {
    if (reducedMotion || state.calm) return;
    state.waveStart = now;
    state.nextWave = now + 5200 + Math.random() * 2000;
  }

  function resize(force = false) {
    const width = canvas.clientWidth || window.innerWidth;
    const height = canvas.clientHeight || window.innerHeight;
    // Mobile browsers fire resize while the URL bar slides; the canvas (100lvh) keeps its size, so skip the
    // costly buffer reallocation unless something actually changed.
    if (!force && width === state.width && height === state.height) return;
    state.width = width;
    state.height = height;
    renderer.setSize(width, height, false);
    camera.aspect = width / height;
    uniforms.uAspect.value = width / height;
    state.baseZ = width < 760 ? 8.3 : 7.5;
    camera.updateProjectionMatrix();
    if (reducedMotion) renderFrame(performance.now());
  }

  function renderFrame(now) {
    const dt = Math.min(now - state.lastTime, 64) / 1000;
    state.lastTime = now;
    const settle = 1 - Math.exp(-dt * 1.5);
    state.speed += (state.speedTarget - state.speed) * settle;
    uniforms.uGlow.value += (state.glowTarget - uniforms.uGlow.value) * settle;
    state.clock += dt * state.speed;
    uniforms.uTime.value = reducedMotion ? 0 : state.clock;

    if (state.tweening) {
      const progress = Math.min((now - state.tweenStart) / state.tweenDuration, 1);
      uniforms.uMix.value = progress;
      if (progress >= 1) {
        state.tweening = false;
        state.mode = 'scrub-ready';
      }
    } else if (state.mode === 'scrub') {
      const follow = reducedMotion ? 1 : 1 - Math.exp(-dt * 7);
      uniforms.uMix.value += (state.mixTarget - uniforms.uMix.value) * follow;
    }

    const ease = reducedMotion ? 1 : 1 - Math.exp(-dt * 2.2);
    uniforms.uIntensity.value += (state.intensityTarget - uniforms.uIntensity.value) * ease;
    state.focusX += (state.focusXTarget - state.focusX) * ease;
    state.focusY += (state.focusYTarget - state.focusY) * ease;
    uniforms.uScale.value += (state.scaleTarget - uniforms.uScale.value) * ease;
    group.position.x = state.focusX;
    group.position.y = state.focusY;

    if (!reducedMotion) {
      // Signal wave: 1.8s sweep from left to right across the shape.
      if (now > state.nextWave && !state.calm) fireWave(now);
      const waveP = (now - state.waveStart) / 1800;
      uniforms.uWaveAmp.value = waveP >= 0 && waveP <= 1 ? Math.sin(Math.PI * waveP) : 0;
      uniforms.uWaveFront.value = -4.5 + 9 * easeInOutSine(Math.min(Math.max(waveP, 0), 1));

      const idle = now - state.pointer.lastMove;
      const mouseTarget = finePointer && idle < 1400 && !state.calm ? 1 : 0;
      uniforms.uMouseAmp.value += (mouseTarget - uniforms.uMouseAmp.value) * (1 - Math.exp(-dt * (mouseTarget ? 6 : 1.6)));

      const rippleAge = (now - state.rippleStart) / 1000;
      uniforms.uRipple.value.z = rippleAge < 1.4 ? rippleAge : -1;

      // Route change: the camera dives into the field and settles back (1.1s).
      const dolly = (now - state.dollyStart) / 1100;
      camera.position.z = state.baseZ - (dolly >= 0 && dolly <= 1 ? Math.sin(Math.PI * dolly) * 1.6 : 0);

      state.spin = Math.sin(state.clock * 0.12) * 0.32;
      state.tilt.x += (state.pointer.y * 0.16 - state.tilt.x) * (1 - Math.exp(-dt * 3));
      state.tilt.y += (state.pointer.x * 0.22 - state.tilt.y) * (1 - Math.exp(-dt * 3));
      const dragEase = 1 - Math.exp(-dt * (state.drag.on ? 12 : 2.4));
      state.drag.x += (state.drag.targetX - state.drag.x) * dragEase;
      state.drag.y += (state.drag.targetY - state.drag.y) * dragEase;
    } else {
      camera.position.z = state.baseZ;
    }
    // The tunnel and the field never swap in plain sight: one dims, then the other comes up.
    const leaving = state.host !== state.nextHost;
    if (leaving || state.fade < 1) {
      state.fade = Math.min(Math.max(state.fade + dt / (leaving ? -0.32 : 1), 0), 1);
      if (leaving && state.fade === 0) state.host = state.nextHost;
      canvas.style.opacity = state.fade === 1 ? '' : state.fade.toFixed(3);
    }
    if (state.host) {
      state.host.frame(state.clock, state);
      return;
    }
    group.rotation.set(state.tilt.x + state.drag.x + 0.08, state.spin + state.tilt.y + state.drag.y, 0);
    renderer.render(scene, camera);
  }

  // Adaptive quality: if frames keep running long, step the pixel ratio down (never back up in a visit).
  function trackFrame(frameMs) {
    state.sampledFrames += 1;
    if (frameMs > 24) state.slowFrames += 1;
    if (state.sampledFrames < 90) return;
    const ratio = renderer.getPixelRatio();
    if (state.slowFrames > 45 && ratio > 0.85) {
      const next = Math.max(0.75, ratio - 0.25);
      renderer.setPixelRatio(next);
      uniforms.uPixelRatio.value = next;
      resize(true);
    }
    state.sampledFrames = 0;
    state.slowFrames = 0;
  }

  function loop(now) {
    if (!state.running) return;
    requestAnimationFrame(loop);
    state.frame += 1;
    // While a touch device is mid-scroll, draw every other frame to leave the GPU to the compositor.
    if (touch && !state.host && now < state.scrollUntil && state.frame % 2) return;
    const frameMs = now - state.lastTime;
    renderFrame(now);
    if (frameMs < 250 && (state.host || now >= state.scrollUntil)) trackFrame(frameMs);
  }

  function start() {
    if (state.running || reducedMotion || document.hidden) return;
    state.running = true;
    state.lastTime = performance.now();
    requestAnimationFrame(loop);
  }

  function stop() {
    state.running = false;
  }

  function tweenTo(name, duration = 1700) {
    if (!SHAPES[name]) return;
    state.shape = name;
    if (reducedMotion) {
      setPair(name, name);
      uniforms.uMix.value = 1;
      state.mode = 'scrub-ready';
      renderFrame(performance.now());
      return;
    }
    from.set(currentPositions());
    to.set(shapeBuffer(name));
    state.pair = ['__live__', name];
    geometry.attributes.aFrom.needsUpdate = true;
    geometry.attributes.aTo.needsUpdate = true;
    uniforms.uMix.value = 0;
    state.mode = 'tween';
    state.tweenStart = performance.now();
    state.tweenDuration = duration;
    state.tweening = true;
    fireWave();
  }

  const onPointer = (event) => {
    if (state.drag.on) {
      state.drag.targetY += (event.movementX || 0) * 0.006;
      state.drag.targetX = Math.min(Math.max(state.drag.targetX + (event.movementY || 0) * 0.004, -0.9), 0.9);
    }
    state.pointer.x = (event.clientX / window.innerWidth) * 2 - 1;
    state.pointer.y = (event.clientY / window.innerHeight) * 2 - 1;
    state.pointer.lastMove = performance.now();
    uniforms.uMouse.value.set(state.pointer.x, -state.pointer.y);
  };
  const onDown = (event) => {
    if (reducedMotion || state.calm || event.target.closest?.('a, button, input, textarea, select, label')) return;
    state.drag.on = finePointer && event.button === 0 && !event.target.closest?.('.lens, h1, h2, h3, p');
    if (state.drag.on) event.preventDefault();
    uniforms.uRipple.value.x = (event.clientX / window.innerWidth) * 2 - 1;
    uniforms.uRipple.value.y = -((event.clientY / window.innerHeight) * 2 - 1);
    state.rippleStart = performance.now();
  };
  const onUp = () => {
    state.drag.on = false;
    // Whole turns are dropped so the way back is never more than half a turn.
    const turns = Math.round(state.drag.targetY / (Math.PI * 2)) * Math.PI * 2;
    state.drag.y -= turns;
    state.drag.targetX = 0;
    state.drag.targetY = 0;
  };
  const onVisibility = () => (document.hidden ? stop() : start());
  window.addEventListener('pointermove', onPointer, { passive: true });
  window.addEventListener('pointerdown', onDown);
  window.addEventListener('pointerup', onUp);
  window.addEventListener('pointercancel', onUp);
  document.addEventListener('visibilitychange', onVisibility);
  const onResize = () => resize();
  const onScroll = () => {
    state.scrollUntil = performance.now() + 180;
  };
  window.addEventListener('resize', onResize);
  window.addEventListener('scroll', onScroll, { passive: true });

  resize();
  // Boot: the field unfolds from a dense core into the Lorenz attractor.
  setPair('core', 'lorenz');
  if (reducedMotion) {
    setPair('lorenz', 'lorenz');
    uniforms.uIntensity.value = 1;
    state.mode = 'scrub-ready';
    renderFrame(performance.now());
  } else {
    uniforms.uMix.value = 0;
    state.tweenStart = performance.now() + 150;
    state.tweenDuration = 2400;
    state.tweening = true;
    state.nextWave = performance.now() + 2600;
    start();
  }

  return {
    THREE,
    renderer,
    setHost(host) {
      state.nextHost = host;
      // One tunnel for another, or a canvas not shown yet: nothing to blend.
      if (!host === !state.host || getComputedStyle(canvas).opacity === '0') state.host = host;
      else canvas.style.transition = 'none';
    },
    warm: (name) => void shapeBuffer(name),
    // Time-based morph (route changes).
    setShape(name, { duration } = {}) {
      if (name === state.shape && state.mode !== 'scrub') return;
      // Behind the tunnel nobody sees the morph, so the field comes up already formed.
      tweenTo(name, state.host ? 1 : duration);
    },
    // Scroll-linked morph between two section shapes; t in [0, 1].
    scrub(a, b, t) {
      if (state.tweening || !SHAPES[a] || !SHAPES[b]) return;
      const target = reducedMotion ? (t < 0.5 ? 0 : 1) : t;
      const pairChanged = state.pair[0] !== a || state.pair[1] !== b;
      if (state.mode !== 'scrub' || pairChanged) {
        setPair(a, b);
        uniforms.uMix.value = target;
      }
      state.mode = 'scrub';
      state.mixTarget = target;
      state.shape = target < 0.5 ? a : b;
      if (reducedMotion) renderFrame(performance.now());
    },
    // x/y in world units (x is ignored on narrow screens), scale relative to the default size.
    setFocus({ x = 0, y = 0, intensity = 1, scale = 1 } = {}) {
      const narrow = canvas.clientWidth < 760;
      state.focusXTarget = narrow ? 0 : x;
      state.focusYTarget = narrow ? y * 0.6 : y;
      state.scaleTarget = (narrow ? 1.0 : 1.25) * scale;
      state.intensityTarget = intensity;
      if (reducedMotion) {
        state.focusX = state.focusXTarget;
        state.focusY = state.focusYTarget;
        uniforms.uScale.value = state.scaleTarget;
        renderFrame(performance.now());
      }
    },
    setCalm(on) {
      state.calm = Boolean(on);
      state.speedTarget = on ? 0.3 : 1;
      state.glowTarget = on ? 0.3 : 1;
      if (on) state.rippleStart = -1e9;
    },
    wave() {
      fireWave();
    },
    dive() {
      if (!reducedMotion) state.dollyStart = performance.now();
    },
    destroy() {
      stop();
      window.removeEventListener('pointermove', onPointer);
      window.removeEventListener('pointerdown', onDown);
      window.removeEventListener('pointerup', onUp);
      window.removeEventListener('pointercancel', onUp);
      document.removeEventListener('visibilitychange', onVisibility);
      window.removeEventListener('resize', onResize);
      window.removeEventListener('scroll', onScroll);
      geometry.dispose();
      material.dispose();
      renderer.dispose();
    }
  };
}
