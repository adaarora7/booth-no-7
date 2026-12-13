// ---------- Photo filters ----------
// Each filter is a proper colour grade, built the way photo LUTs are:
//   1. a colour recipe (white balance, tone curves, split toning, saturation)
//      that is baked once into a 33×33×33 colour table (a 3D LUT),
//   2. then optional "camera" effects: glow, red halation, vignette, film grain
//      or noisy digicam sensor grain, and a digicam date stamp.
// The looks are modelled on well-known film and camera styles (soft portrait
// colour film, golden hour, cool Fuji-style greens, classic black & white,
// early-2000s CCD digicams, tungsten cinema film, faded 70s prints).

const LUT_N = 33;

// Smooth curve through points [[x, y], ...] (monotone cubic, so it never wiggles)
function curve(pts) {
  const n = pts.length, xs = pts.map((p) => p[0]), ys = pts.map((p) => p[1]);
  const d = [], m = [];
  for (let i = 0; i < n - 1; i++) d.push((ys[i + 1] - ys[i]) / (xs[i + 1] - xs[i]));
  m[0] = d[0]; m[n - 1] = d[n - 2];
  for (let i = 1; i < n - 1; i++) m[i] = d[i - 1] * d[i] <= 0 ? 0 : (d[i - 1] + d[i]) / 2;
  for (let i = 0; i < n - 1; i++) {
    if (d[i] === 0) { m[i] = m[i + 1] = 0; continue; }
    const a = m[i] / d[i], b = m[i + 1] / d[i], s = a * a + b * b;
    if (s > 9) { const t = 3 / Math.sqrt(s); m[i] = t * a * d[i]; m[i + 1] = t * b * d[i]; }
  }
  return (x) => {
    if (x <= xs[0]) return ys[0];
    if (x >= xs[n - 1]) return ys[n - 1];
    let i = 0; while (x > xs[i + 1]) i++;
    const h = xs[i + 1] - xs[i], t = (x - xs[i]) / h, t2 = t * t, t3 = t2 * t;
    return (2 * t3 - 3 * t2 + 1) * ys[i] + (t3 - 2 * t2 + t) * h * m[i] + (-2 * t3 + 3 * t2) * ys[i + 1] + (t3 - t2) * h * m[i + 1];
  };
}

const luma = (r, g, b) => 0.2126 * r + 0.7152 * g + 0.0722 * b;
const sat = (c, s) => { const y = luma(...c); return c.map((v) => y + (v - y) * s); };
const mix = (a, b, t) => a + (b - a) * t;
const smooth = (e0, e1, x) => { const t = Math.min(1, Math.max(0, (x - e0) / (e1 - e0))); return t * t * (3 - 2 * t); };
// tint the shadows one colour and the highlights another
function splitTone([r, g, b], sh, hi) {
  const y = luma(r, g, b), ws = 1 - smooth(0, 0.55, y), wh = smooth(0.45, 1, y);
  return [r + sh[0] * ws + hi[0] * wh, g + sh[1] * ws + hi[1] * wh, b + sh[2] * ws + hi[2] * wh];
}
// soften greens and blues a little while keeping skin tones (reds/oranges) rich
function calmGreens([r, g, b], amt) {
  const y = luma(r, g, b), green = Math.max(0, g - Math.max(r, b)) * 4, blue = Math.max(0, b - Math.max(r, g)) * 3;
  const k = Math.min(1, (green + blue) * amt);
  return [mix(r, y, k), mix(g, y, k), mix(b, y, k)];
}

// ---- the looks ----
const FILTER_LOOKS = {
  original: null,

  // soft portrait colour film: low contrast, warm believable skin, pastel highlights
  film: {
    grade(c) {
      c = [c[0] * 1.05, c[1] * 1.0, c[2] * 0.92];
      const k = curve([[0, 0.07], [0.22, 0.25], [0.5, 0.53], [0.78, 0.78], [1, 0.94]]);
      c = c.map(k);
      c = calmGreens(c, 0.35);
      c = splitTone(c, [-0.015, 0.015, 0.025], [0.035, 0.012, -0.025]);
      return sat(c, 0.86);
    },
    grain: 0.035, vignette: 0.12,
  },

  // golden hour: honey highlights, warm glow, soft shadows
  warm: {
    grade(c) {
      c = [c[0] * 1.07, c[1] * 1.015, c[2] * 0.84];
      const k = curve([[0, 0.04], [0.25, 0.27], [0.55, 0.6], [0.8, 0.84], [1, 0.97]]);
      c = c.map(k);
      c = splitTone(c, [0.02, 0.0, -0.01], [0.04, 0.02, -0.04]);
      return sat(c, 1.04);
    },
    glow: { threshold: 0.7, amount: 0.22, tint: [1, 0.82, 0.55] }, grain: 0.02, vignette: 0.18,
  },

  // cool and crisp: Fuji-style teal-green shadows, clean blue-white highlights
  cool: {
    grade(c) {
      c = [c[0] * 0.88, c[1] * 0.99, c[2] * 1.12];
      const k = curve([[0, 0.03], [0.25, 0.21], [0.5, 0.5], [0.75, 0.8], [1, 0.985]]);
      c = c.map(k);
      c = splitTone(c, [-0.03, 0.025, 0.05], [-0.015, 0.01, 0.035]);
      return sat(c, 0.9);
    },
    grain: 0.025, vignette: 0.12,
  },

  // classic black & white film: orange-filter mix (smooth skin), rich S-curve, fine grain
  "b&w": {
    grade([r, g, b]) {
      const y = 0.5 * r + 0.42 * g + 0.08 * b;
      const k = curve([[0, 0.025], [0.18, 0.12], [0.5, 0.5], [0.82, 0.88], [1, 0.985]]);
      const v = k(y);
      return [v + 0.004, v, v - 0.004]; // a hair warm, like a fibre print
    },
    grain: 0.06, vignette: 0.22,
  },

  // early-2000s CCD digicam: flash-bright, punchy colour, slight green-cyan cast,
  // soft low-res detail, noisy coloured sensor grain and an orange date stamp
  digicam: {
    grade(c) {
      c = [c[0] * 1.0, c[1] * 1.03, c[2] * 1.06];
      const k = curve([[0, 0.035], [0.2, 0.2], [0.5, 0.56], [0.75, 0.86], [0.9, 0.97], [1, 1]]);
      c = c.map(k);
      c = splitTone(c, [-0.01, 0.025, 0.03], [0.01, 0.01, 0.0]);
      return sat(c, 1.2);
    },
    soften: 0.55, glow: { threshold: 0.8, amount: 0.3, tint: [1, 1, 1] },
    noise: 0.075, vignette: 0.15, dateStamp: true,
  },

  // tungsten cinema film at night: cool blue cast, teal shadows, red halation around lights
  cinema: {
    grade(c) {
      c = [c[0] * 0.86, c[1] * 0.97, c[2] * 1.16];
      const k = curve([[0, 0.045], [0.25, 0.23], [0.5, 0.5], [0.8, 0.83], [1, 0.97]]);
      c = c.map(k);
      c = splitTone(c, [-0.025, 0.015, 0.04], [0.03, 0.01, -0.015]);
      return sat(c, 0.9);
    },
    halation: { threshold: 0.8, amount: 3.2, tint: [1, 0.16, 0.04], steps: 3 }, grain: 0.05, vignette: 0.2,
  },

  // faded 70s print: milky blacks, creamy yellow highlights, muted colour
  "70s": {
    grade(c) {
      const kr = curve([[0, 0.1], [0.5, 0.55], [1, 0.95]]);
      const kg = curve([[0, 0.08], [0.5, 0.52], [1, 0.92]]);
      const kb = curve([[0, 0.14], [0.5, 0.45], [1, 0.8]]);
      c = [kr(c[0]), kg(c[1]), kb(c[2])];
      c = splitTone(c, [0.02, -0.01, 0.01], [0.02, 0.015, -0.02]);
      return sat(c, 0.78);
    },
    grain: 0.055, vignette: 0.32,
  },

  // dreamy: soft pink-lilac pastel with a gentle glow
  dreamy: {
    grade(c) {
      const k = curve([[0, 0.07], [0.3, 0.36], [0.6, 0.66], [1, 0.98]]);
      c = c.map(k);
      c = splitTone(c, [0.02, -0.005, 0.035], [0.03, 0.0, 0.02]);
      return sat(c, 0.9);
    },
    glow: { threshold: 0.5, amount: 0.35, tint: [1, 0.9, 0.95] }, vignette: 0.08,
  },

  // instant film: creamy faded blacks, minty-cyan shadows, warm milky highlights
  polaroid: {
    grade(c) {
      const kr = curve([[0, 0.09], [0.3, 0.32], [0.65, 0.7], [1, 0.95]]);
      const kg = curve([[0, 0.11], [0.3, 0.34], [0.65, 0.69], [1, 0.94]]);
      const kb = curve([[0, 0.13], [0.3, 0.34], [0.65, 0.65], [1, 0.86]]);
      c = [kr(c[0]), kg(c[1]), kb(c[2])];
      c = splitTone(c, [-0.02, 0.025, 0.02], [0.03, 0.015, -0.01]);
      return sat(c, 0.85);
    },
    glow: { threshold: 0.75, amount: 0.15, tint: [1, 0.95, 0.85] }, grain: 0.03, vignette: 0.28,
  },

  // cross-processed toy camera: loud colour, yellow-green highlights, deep blue shadows, dark corners
  lomo: {
    grade(c) {
      const kr = curve([[0, 0.0], [0.25, 0.18], [0.5, 0.52], [0.75, 0.84], [1, 1]]);
      const kg = curve([[0, 0.02], [0.25, 0.2], [0.5, 0.53], [0.75, 0.85], [1, 1]]);
      const kb = curve([[0, 0.1], [0.25, 0.27], [0.5, 0.47], [0.75, 0.69], [1, 0.87]]);
      c = [kr(c[0]), kg(c[1]), kb(c[2])];
      c = splitTone(c, [-0.02, 0.0, 0.06], [0.02, 0.03, -0.03]);
      return sat(c, 1.35);
    },
    grain: 0.04, vignette: 0.55,
  },

  // old-time sepia print: warm brown tones, soft contrast, aged paper highlights
  sepia: {
    grade([r, g, b]) {
      const y = curve([[0, 0.06], [0.25, 0.22], [0.5, 0.5], [0.8, 0.83], [1, 0.95]])(0.4 * r + 0.48 * g + 0.12 * b);
      const sh = 1 - y;
      return [y + 0.06 * y * sh * 4 * 0.9, y + 0.02 * y * sh * 4 * 0.5 - 0.005, y - 0.07 * y * sh * 4 - 0.02 * y];
    },
    grain: 0.05, vignette: 0.35,
  },
};

// Bake a look's colour recipe into a 3D colour table (done once per look)
const lutCache = {};
function lutFor(key) {
  if (lutCache[key]) return lutCache[key];
  const grade = FILTER_LOOKS[key].grade, N = LUT_N, t = new Float32Array(N * N * N * 3);
  let o = 0;
  for (let bi = 0; bi < N; bi++) for (let gi = 0; gi < N; gi++) for (let ri = 0; ri < N; ri++) {
    const out = grade([ri / (N - 1), gi / (N - 1), bi / (N - 1)]);
    for (let k = 0; k < 3; k++) t[o++] = Math.min(1, Math.max(0, out[k])) * 255;
  }
  return (lutCache[key] = t);
}

// Look up every pixel in the colour table (trilinear, like photo editors do)
function applyLut(d, t) {
  const N = LUT_N, S = (N - 1) / 255, N2 = N * N;
  for (let i = 0; i < d.length; i += 4) {
    const fr = d[i] * S, fg = d[i + 1] * S, fb = d[i + 2] * S;
    const r0 = Math.min(N - 2, fr | 0), g0 = Math.min(N - 2, fg | 0), b0 = Math.min(N - 2, fb | 0);
    const dr = fr - r0, dg = fg - g0, db = fb - b0;
    const c000 = (b0 * N2 + g0 * N + r0) * 3, c100 = c000 + 3, c010 = c000 + N * 3, c110 = c010 + 3;
    const c001 = c000 + N2 * 3, c101 = c001 + 3, c011 = c001 + N * 3, c111 = c011 + 3;
    for (let k = 0; k < 3; k++) {
      const x00 = t[c000 + k] + (t[c100 + k] - t[c000 + k]) * dr, x10 = t[c010 + k] + (t[c110 + k] - t[c010 + k]) * dr;
      const x01 = t[c001 + k] + (t[c101 + k] - t[c001 + k]) * dr, x11 = t[c011 + k] + (t[c111 + k] - t[c011 + k]) * dr;
      const y0 = x00 + (x10 - x00) * dg, y1 = x01 + (x11 - x01) * dg;
      d[i + k] = y0 + (y1 - y0) * db;
    }
  }
}

// Soft blur by shrinking and growing in halves (works on every browser, iPad too)
function softBlur(src, w, h, steps) {
  let c = src, cw = w, ch = h;
  const sizes = [];
  for (let s = 0; s < steps; s++) {
    sizes.push([cw, ch]);
    const n = document.createElement("canvas"); n.width = Math.max(1, cw >> 1); n.height = Math.max(1, ch >> 1);
    const x = n.getContext("2d"); x.imageSmoothingQuality = "high"; x.drawImage(c, 0, 0, n.width, n.height);
    c = n; cw = n.width; ch = n.height;
  }
  while (sizes.length) {
    const [nw, nh] = sizes.pop();
    const n = document.createElement("canvas"); n.width = nw; n.height = nh;
    const x = n.getContext("2d"); x.imageSmoothingQuality = "high"; x.drawImage(c, 0, 0, nw, nh);
    c = n;
  }
  return c.getContext("2d").getImageData(0, 0, w, h).data;
}

// Bright parts only, blurred: used for glow (bloom) and red halation
function brightBlur(d, w, h, threshold, steps) {
  const m = document.createElement("canvas"); m.width = w; m.height = h;
  const mx = m.getContext("2d"), img = mx.createImageData(w, h), o = img.data;
  for (let i = 0; i < d.length; i += 4) {
    const y = luma(d[i], d[i + 1], d[i + 2]) / 255, k = smooth(threshold, 1, y);
    o[i] = d[i] * k; o[i + 1] = d[i + 1] * k; o[i + 2] = d[i + 2] * k; o[i + 3] = 255;
  }
  mx.putImageData(img, 0, 0);
  return softBlur(m, w, h, steps);
}

// Repeatable random numbers, so the grain doesn't change every time the strip redraws
function rng(seed) {
  return () => { seed |= 0; seed = (seed + 0x6d2b79f5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}

function applyLook(photo, key, seed = 7) {
  const look = FILTER_LOOKS[key];
  if (!look) return photo;
  const w = photo.width, h = photo.height;
  const c = document.createElement("canvas"); c.width = w; c.height = h;
  const ctx = c.getContext("2d");
  ctx.imageSmoothingQuality = "high";
  if (look.soften) { // low-resolution sensor: shrink and grow back
    const s = document.createElement("canvas"); s.width = Math.round(w * look.soften); s.height = Math.round(h * look.soften);
    const sx = s.getContext("2d"); sx.imageSmoothingQuality = "high"; sx.drawImage(photo, 0, 0, s.width, s.height);
    ctx.drawImage(s, 0, 0, w, h);
  } else ctx.drawImage(photo, 0, 0);
  const img = ctx.getImageData(0, 0, w, h), d = img.data;
  applyLut(d, lutFor(key));

  const glow = look.glow && brightBlur(d, w, h, look.glow.threshold, 4);
  const hal = look.halation && brightBlur(d, w, h, look.halation.threshold, look.halation.steps || 3);
  const rand = rng(seed * 9973 + key.length);
  const cx = w / 2, cy = h / 2, rr = 1 / (cx * cx + cy * cy);
  for (let i = 0, p = 0; i < d.length; i += 4, p++) {
    let r = d[i], g = d[i + 1], b = d[i + 2];
    if (glow) { // screen blend a soft tinted glow
      const a = look.glow.amount, t = look.glow.tint;
      r = 255 - (255 - r) * (1 - (glow[i] * t[0] * a) / 255);
      g = 255 - (255 - g) * (1 - (glow[i + 1] * t[1] * a) / 255);
      b = 255 - (255 - b) * (1 - (glow[i + 2] * t[2] * a) / 255);
    }
    if (hal) { // red glow bleeding around bright light
      const y = luma(hal[i], hal[i + 1], hal[i + 2]) * look.halation.amount, t = look.halation.tint;
      r += y * t[0]; g += y * t[1]; b += y * t[2];
    }
    if (look.vignette) {
      const x = (p % w) - cx, yy = ((p / w) | 0) - cy, v = 1 - look.vignette * smooth(0.25, 1, (x * x + yy * yy) * rr);
      r *= v; g *= v; b *= v;
    }
    if (look.grain) { // film grain: strongest in the midtones, same on all colours
      const y = luma(r, g, b) / 255, n = (rand() + rand() - 1) * 255 * look.grain * (0.35 + 1.3 * y * (1 - y) * 2);
      r += n; g += n; b += n;
    }
    if (look.noise) { // digicam sensor noise: speckly and a little coloured, worst in the shadows
      const y = luma(r, g, b) / 255, a = 255 * look.noise * (1.15 - 0.75 * y), n = (rand() + rand() - 1) * a;
      r += n + (rand() - 0.5) * a * 0.9; g += n + (rand() - 0.5) * a * 0.6; b += n + (rand() - 0.5) * a * 1.1;
    }
    d[i] = r; d[i + 1] = g; d[i + 2] = b; // the canvas keeps values between 0 and 255
  }
  ctx.putImageData(img, 0, 0);

  if (look.dateStamp) { // the orange date in the corner, like old digital cameras
    const now = new Date(), p2 = (n) => String(n).padStart(2, "0");
    const txt = `${p2(now.getDate())} ${p2(now.getMonth() + 1)} '${String(now.getFullYear()).slice(2)}`;
    ctx.save();
    ctx.font = `700 ${Math.round(h * 0.052)}px 'Space Mono', monospace`;
    ctx.textAlign = "right"; ctx.textBaseline = "alphabetic";
    ctx.shadowColor = "rgba(255, 110, 20, 0.9)"; ctx.shadowBlur = h * 0.012;
    ctx.fillStyle = "#ffa23a";
    ctx.fillText(txt, w - w * 0.045, h - h * 0.05);
    ctx.restore();
  }
  return c;
}

// Filtered copies are kept so the strip redraws quickly when only the design changes
const filterCache = new WeakMap();
function filteredPhoto(photo, key, seed) {
  if (!photo || !FILTER_LOOKS[key]) return photo;
  let m = filterCache.get(photo);
  if (!m) filterCache.set(photo, (m = {}));
  return (m[key] ||= applyLook(photo, key, seed));
}
