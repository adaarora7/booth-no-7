// =====================================================================
// Strip designs. Every design uses exactly the same size and the same
// photo spots, so they all line up. Add a new design to DESIGNS and it
// shows up on the "make it yours" page automatically.
// =====================================================================

// 660 wide, wide borders so each design's pattern shows, photos are 4:3.
// A strip holds 3 or 4 photos: 4 photos = 660 x 2046, 3 photos = 660 x 1590.
const STRIP = {
  W: 660, SIDE: 50, TOP: 56, GAP: 36, PW: 560, PH: 420, FOOT: 202,
  frames: 4,
  get H() { return stripHeight(this.frames); },
};
function stripHeight(frames) { return STRIP.TOP + frames * (STRIP.PH + STRIP.GAP) - STRIP.GAP + STRIP.FOOT; }
let FOOT_Y = STRIP.H - 176; // footer art sits between here and the bottom
function setFrames(n) { STRIP.frames = n; FOOT_Y = STRIP.H - 176; }

// Decorations are placed for a 4-photo strip. On a 3-photo strip, anything
// below the 3rd photo moves up by one photo, and keep() drops the few that
// sit beside the missing 4th photo (they'd pile up on the others).
const PHOTO3_END = 1388, PHOTO4_END = 1844;
const Y = (y) => (y < PHOTO3_END ? y : y - (4 - STRIP.frames) * (STRIP.PH + STRIP.GAP));
const keep = (y) => STRIP.frames === 4 || y < PHOTO3_END || y >= PHOTO4_END;
const photoBox = (i) => ({ x: STRIP.SIDE, y: STRIP.TOP + i * (STRIP.PH + STRIP.GAP), w: STRIP.PW, h: STRIP.PH });

// bg = strip colour, ink = lines/doodles/text on it, accent = caption fill
const STRIP_COLOURS = {
  white:  { name: "white",       bg: "#ffffff", ink: "#1c1917", accent: "#d64545" },
  black:  { name: "black",       bg: "#161616", ink: "#f4ead3", accent: "#f8cfdc" },
  matcha: { name: "matcha",      bg: "#a3b585", ink: "#2c3622", accent: "#fffaf0" },
  pink:   { name: "pastel pink", bg: "#f8d3df", ink: "#3d2a2e", accent: "#d64545" },
  cream:  { name: "cream",       bg: "#f4ead3", ink: "#3b2a20", accent: "#d64545" },
  red:    { name: "deep red",    bg: "#7a1a24", ink: "#f4ead3", accent: "#f4ead3" },
  navy:   { name: "navy",        bg: "#2f3b52", ink: "#f4ead3", accent: "#e8b923" },
};

// ---------- little drawing helpers ----------
function rng(seed) { // repeatable "random" so a design looks the same every time
  return () => { seed |= 0; seed = (seed + 0x6d2b79f5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}
function at(ctx, x, y, rot, fn) { ctx.save(); ctx.translate(x, y); ctx.rotate(rot || 0); fn(); ctx.restore(); }
function rrect(ctx, x, y, w, h, r) {
  ctx.beginPath(); ctx.moveTo(x + r, y); ctx.arcTo(x + w, y, x + w, y + h, r); ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r); ctx.arcTo(x, y, x + w, y, r); ctx.closePath();
}
function sparklePath(ctx, r) {
  ctx.beginPath(); ctx.moveTo(0, -r); ctx.quadraticCurveTo(0, 0, r, 0); ctx.quadraticCurveTo(0, 0, 0, r);
  ctx.quadraticCurveTo(0, 0, -r, 0); ctx.quadraticCurveTo(0, 0, 0, -r); ctx.closePath();
}
function starPath(ctx, R, rand) {
  ctx.beginPath();
  for (let i = 0; i < 10; i++) {
    const r = (i % 2 ? R * 0.42 : R) * (rand ? 0.88 + rand() * 0.24 : 1);
    const a = -Math.PI / 2 + (i * Math.PI) / 5;
    ctx.lineTo(Math.cos(a) * r, Math.sin(a) * r);
  }
  ctx.closePath();
}
function heartPath(ctx, s) {
  ctx.beginPath(); ctx.moveTo(0, s * 0.35);
  ctx.bezierCurveTo(-s * 0.1, s * 0.25, -s * 0.55, 0, -s * 0.5, -s * 0.28);
  ctx.bezierCurveTo(-s * 0.45, -s * 0.55, -s * 0.08, -s * 0.55, 0, -s * 0.25);
  ctx.bezierCurveTo(s * 0.08, -s * 0.55, s * 0.45, -s * 0.55, s * 0.5, -s * 0.28);
  ctx.bezierCurveTo(s * 0.55, 0, s * 0.1, s * 0.25, 0, s * 0.35); ctx.closePath();
}
function text(ctx, str, x, y, font, fill, opts = {}) {
  ctx.font = font; ctx.textAlign = opts.align || "center"; ctx.textBaseline = "alphabetic";
  if (opts.stroke) { ctx.lineJoin = "round"; ctx.lineWidth = opts.strokeW || 8; ctx.strokeStyle = opts.stroke; ctx.strokeText(str, x, y, opts.max); }
  ctx.fillStyle = fill; ctx.fillText(str, x, y, opts.max);
}
function silverSparkle(ctx, x, y, r) {
  at(ctx, x, y, 0, () => {
    const g = ctx.createLinearGradient(-r, -r, r, r);
    g.addColorStop(0, "#ffffff"); g.addColorStop(0.5, "#c9ced6"); g.addColorStop(1, "#8d939c");
    sparklePath(ctx, r); ctx.fillStyle = g; ctx.fill(); ctx.lineWidth = 1.5; ctx.strokeStyle = "#6f747c"; ctx.stroke();
  });
}

// ---------- picture pieces (the vintage frame and the denim cut-outs) ----------
const ART = {};
const ART_READY = Promise.all(Object.entries({
  ornate: "art/ornate-frame.png", cat: "art/denim-cat.png", star: "art/denim-star.png", flower: "art/denim-flower.png",
  strap: "art/denim-strap.png", patch: "art/denim-patch.png", side: "art/denim-side.png", bar: "art/denim-bar.png",
}).map(([k, src]) => new Promise((done) => { const i = new Image(); i.onload = () => { ART[k] = i; done(); }; i.onerror = done; i.src = src; })));

function sketchRect(ctx, x, y, w, h, seed, ink, lw) { // wobbly hand-drawn box, drawn twice like a pen
  const r = rng(seed), j = () => (r() - 0.5) * 3;
  ctx.strokeStyle = ink; ctx.lineWidth = lw; ctx.lineCap = "round"; ctx.lineJoin = "round";
  for (let pass = 0; pass < 2; pass++) {
    ctx.beginPath(); ctx.moveTo(x + j(), y + j());
    ctx.quadraticCurveTo(x + w / 2 + j(), y + j(), x + w + j(), y + j());
    ctx.quadraticCurveTo(x + w + j(), y + h / 2 + j(), x + w + j(), y + h + j());
    ctx.quadraticCurveTo(x + w / 2 + j(), y + h + j(), x + j(), y + h + j());
    ctx.quadraticCurveTo(x + j(), y + h / 2 + j(), x + j(), y + j());
    ctx.stroke(); lw *= 0.6; ctx.lineWidth = lw;
  }
}

function denimFrame(ctx, b) { // 20px denim border around a photo, made from your denim picture
  const T = 20, { side, bar, patch } = ART;
  if (!side || !bar) return;
  const sh = side.height * (T / side.width), bw = bar.width * (T / bar.height);
  const column = (x, flip) => { ctx.save(); ctx.beginPath(); ctx.rect(x, b.y - T, T, b.h + 2 * T); ctx.clip();
    for (let y = b.y - T; y < b.y + b.h + T; y += sh - 1) {
      if (flip) { ctx.save(); ctx.translate(x + T, y); ctx.scale(-1, 1); ctx.drawImage(side, 0, 0, T, sh); ctx.restore(); } else ctx.drawImage(side, x, y, T, sh);
    } ctx.restore(); };
  const row = (y) => { ctx.save(); ctx.beginPath(); ctx.rect(b.x, y, b.w, T); ctx.clip();
    for (let x = b.x; x < b.x + b.w; x += bw - 1) ctx.drawImage(bar, x, y, bw, T); ctx.restore(); };
  row(b.y - T); row(b.y + b.h); column(b.x - T, true); column(b.x + b.w, false);
  // frayed patch on the top-left corner of every other frame
  if (patch && Math.round((b.y - STRIP.TOP) / (STRIP.PH + STRIP.GAP)) % 2 === 0) ctx.drawImage(patch, b.x - T, b.y - T, patch.width * 0.75, patch.height * 0.75);
}

function drawCover(ctx, img, box) { // fill the box with the photo, trimming the edges if the shapes differ
  const iw = img.width, ih = img.height, s = Math.max(box.w / iw, box.h / ih), sw = box.w / s, sh = box.h / s;
  ctx.drawImage(img, (iw - sw) / 2, (ih - sh) / 2, sw, sh, box.x, box.y, box.w, box.h);
}

// ---------- footers ----------
function classicFooter(ctx, col, caption, date, sparkles = true) {
  const mid = STRIP.W / 2;
  text(ctx, caption, mid, FOOT_Y + 74, "56px Chewy, cursive", col.accent, { stroke: "#1c1917", max: STRIP.W - 180 });
  text(ctx, `✦ ${date} ✦`, mid, FOOT_Y + 116, "700 28px Caveat, cursive", col.ink);
  if (!sparkles) return;
  [[70, 60, 18, "#e8b923"], [STRIP.W - 70, 92, 14, "#f7b9c4"], [STRIP.W - 112, 42, 9, "#e8b923"]].forEach(([x, y, r, c]) =>
    at(ctx, x, FOOT_Y + y, 0, () => { sparklePath(ctx, r); ctx.fillStyle = c; ctx.fill(); ctx.lineWidth = 2; ctx.strokeStyle = "#1c1917"; ctx.stroke(); }));
}
function scriptFooter(ctx, col, caption, date) {
  caption = caption.replace(/ /g, "  "); // the script font's spaces are very narrow
  text(ctx, caption, STRIP.W / 2, FOOT_Y + 84, "64px 'Great Vibes', cursive", col.ink, { max: STRIP.W - 120 });
  text(ctx, date, STRIP.W / 2, FOOT_Y + 124, "600 24px Caveat, cursive", col.ink);
}

// ---------- the designs ----------
const DESIGNS = {
  plain: {
    name: "plain", colour: "white",
    frame(ctx, b, col) { ctx.lineWidth = 3; ctx.strokeStyle = col.ink; ctx.strokeRect(b.x, b.y, b.w, b.h); },
    footer: classicFooter,
  },

  polka: {
    name: "polka bow", colour: "black",
    bg(ctx, col) {
      ctx.fillStyle = col.ink; ctx.globalAlpha = 0.85;
      for (let y = 13, row = 0; y < STRIP.H; y += 26, row++)
        for (let x = row % 2 ? 13 : 26; x < STRIP.W; x += 26) { ctx.beginPath(); ctx.arc(x, y, 3.4, 0, 7); ctx.fill(); }
      ctx.globalAlpha = 1;
    },
    footer(ctx, col, caption, date) {
      // ribbon bow
      at(ctx, STRIP.W / 2, FOOT_Y + 26, 0, () => { ctx.scale(0.85, 0.85);
        ctx.lineCap = "round"; ctx.lineJoin = "round"; ctx.lineWidth = 9; ctx.strokeStyle = "#f2a6c2";
        ctx.beginPath(); ctx.moveTo(0, 0); ctx.bezierCurveTo(-62, -52, -80, 18, 0, 0); ctx.stroke();
        ctx.beginPath(); ctx.moveTo(0, 0); ctx.bezierCurveTo(62, -52, 80, 18, 0, 0); ctx.stroke();
        ctx.beginPath(); ctx.moveTo(-3, 4); ctx.quadraticCurveTo(-22, 30, -26, 52); ctx.stroke();
        ctx.beginPath(); ctx.moveTo(3, 4); ctx.quadraticCurveTo(22, 30, 26, 52); ctx.stroke();
        ctx.beginPath(); ctx.arc(0, 1, 8, 0, 7); ctx.fillStyle = "#f2a6c2"; ctx.fill();
      });
      text(ctx, caption, STRIP.W / 2, FOOT_Y + 116, "700 34px Caveat, cursive", col.ink, { max: STRIP.W - 160 });
      text(ctx, date, STRIP.W / 2, FOOT_Y + 136, "600 18px Caveat, cursive", col.ink);
    },
  },

  stars: {
    name: "stars", colour: "cream",
    footer: (ctx, col, caption, date) => classicFooter(ctx, col, caption, date, false),
    over(ctx, col) {
      const r = rng(7);
      [[40, 42, 48, 0.3], [330, 26, 40, -0.2], [622, 58, 46, 0.5], [26, 330, 42, 0.1], [634, 430, 42, -0.4],
       [44, 700, 50, 0.6], [618, 820, 46, 0.2], [30, 1130, 42, -0.3], [628, 1240, 48, 0.4], [40, 1500, 46, 0.1],
       [632, 1660, 42, -0.5], [330, 1888, 36, 0.2], [72, 1960, 42, 0.4], [596, 1990, 44, -0.2]].filter(([, y]) => keep(y)).forEach(([x, y, R, rot]) =>
        at(ctx, x, Y(y), rot, () => { starPath(ctx, R, r); ctx.fillStyle = col.ink; ctx.fill(); }));
    },
  },

  lily: {
    name: "lily sparkle", colour: "black", radius: 20,
    footer: scriptFooter,
    over(ctx) {
      const lily = (x, y, s, rot) => at(ctx, x, Y(y), rot, () => {
        for (let k = 0; k < 6; k++) {
          ctx.save(); ctx.rotate((k * Math.PI) / 3);
          const g = ctx.createLinearGradient(0, 0, s, 0); g.addColorStop(0, "#e58fb0"); g.addColorStop(1, "#fde6ee");
          ctx.beginPath(); ctx.moveTo(0, 0);
          ctx.bezierCurveTo(s * 0.25, -s * 0.17, s * 0.72, -s * 0.2, s, 0); ctx.bezierCurveTo(s * 0.72, s * 0.2, s * 0.25, s * 0.17, 0, 0);
          ctx.fillStyle = g; ctx.fill(); ctx.lineWidth = 1.5; ctx.strokeStyle = "#c86f93"; ctx.stroke();
          ctx.beginPath(); ctx.moveTo(s * 0.12, 0); ctx.lineTo(s * 0.78, 0); ctx.strokeStyle = "rgba(190,90,130,.45)"; ctx.stroke();
          ctx.fillStyle = "#b85d82"; [0.25, 0.33, 0.4].forEach((p, i) => { ctx.beginPath(); ctx.arc(s * p, (i - 1) * 4, 1.8, 0, 7); ctx.fill(); });
          ctx.restore();
        }
        for (let k = 0; k < 5; k++) {
          const a = k * 1.25 + 0.3, l = s * 0.55;
          ctx.beginPath(); ctx.moveTo(0, 0); ctx.lineTo(Math.cos(a) * l, Math.sin(a) * l); ctx.lineWidth = 1.5; ctx.strokeStyle = "#e9c9a6"; ctx.stroke();
          ctx.beginPath(); ctx.ellipse(Math.cos(a) * l, Math.sin(a) * l, 5, 2.5, a, 0, 7); ctx.fillStyle = "#8a4b3a"; ctx.fill();
        }
      });
      lily(20, 18, 130, 0.4); lily(644, 42, 160, 1.1); lily(24, 940, 120, 2.2); lily(640, 2010, 135, 0.8);
      silverSparkle(ctx, 616, 1250, 34); silverSparkle(ctx, 586, 1300, 17); silverSparkle(ctx, 628, 1344, 24);
      silverSparkle(ctx, 50, 520, 20); silverSparkle(ctx, 76, Y(1920), 22);
    },
  },

  zebra: {
    name: "zebra", colour: "white",
    bg(ctx, col) {
      ctx.save(); ctx.translate(STRIP.W / 2, STRIP.H / 2); ctx.rotate(-0.55); ctx.fillStyle = col.ink;
      for (let y = -STRIP.H; y < STRIP.H; y += 40) {
        const p1 = y * 0.37, p2 = y * 0.61;
        ctx.beginPath();
        for (let x = -STRIP.W * 2; x <= STRIP.W * 2; x += 16) ctx.lineTo(x, y + Math.sin(x / 85 + p1) * 10);
        for (let x = STRIP.W * 2; x >= -STRIP.W * 2; x -= 16) ctx.lineTo(x, y + 15 + Math.sin(x / 70 + p2) * 7 + Math.sin(x / 31) * 3);
        ctx.closePath(); ctx.fill();
      }
      ctx.restore();
    },
    frame(ctx, b, col) {
      ctx.lineWidth = 12; ctx.strokeStyle = col.ink; ctx.strokeRect(b.x - 2, b.y - 2, b.w + 4, b.h + 4);
      ctx.lineWidth = 4; ctx.strokeStyle = col.bg; ctx.strokeRect(b.x - 9, b.y - 9, b.w + 18, b.h + 18);
    },
    footer(ctx, col, caption, date) {
      at(ctx, STRIP.W / 2, FOOT_Y + 78, -0.025, () => {
        ctx.fillStyle = col.bg; ctx.strokeStyle = col.ink; ctx.lineWidth = 5;
        ctx.fillRect(-190, -48, 380, 96); ctx.strokeRect(-190, -48, 380, 96);
        text(ctx, caption, 0, 8, "46px Chewy, cursive", col.ink, { max: 340 });
        text(ctx, date, 0, 36, "600 21px Caveat, cursive", col.ink);
      });
    },
    over(ctx, col) {
      const ink = col.ink, paper = col.bg;
      const heart = (x, y, s, rot) => keep(y) && at(ctx, x, Y(y), rot, () => {
        heartPath(ctx, s); ctx.fillStyle = paper; ctx.fill(); ctx.lineWidth = 6; ctx.strokeStyle = ink; ctx.stroke();
        heartPath(ctx, s * 0.7); ctx.lineWidth = 2.5; ctx.stroke();
      });
      const star = (x, y, R, rot) => keep(y) && at(ctx, x, Y(y), rot, () => {
        starPath(ctx, R); ctx.fillStyle = "#d9d9d9"; ctx.fill(); ctx.lineWidth = 4; ctx.strokeStyle = ink; ctx.stroke();
        ctx.fillStyle = "#ffffff"; const r = rng(R | 0); for (let i = 0; i < 14; i++) { ctx.beginPath(); ctx.arc((r() - 0.5) * R, (r() - 0.5) * R, 1.6, 0, 7); ctx.fill(); }
      });
      const lips = (x, y, s, rot) => keep(y) && at(ctx, x, Y(y), rot, () => {
        ctx.fillStyle = ink; ctx.beginPath();
        ctx.moveTo(-s, 0); ctx.bezierCurveTo(-s * 0.6, -s * 0.55, -s * 0.2, -s * 0.5, 0, -s * 0.22);
        ctx.bezierCurveTo(s * 0.2, -s * 0.5, s * 0.6, -s * 0.55, s, 0); ctx.bezierCurveTo(s * 0.5, s * 0.6, -s * 0.5, s * 0.6, -s, 0); ctx.fill();
        ctx.strokeStyle = paper; ctx.lineWidth = 3; ctx.beginPath(); ctx.moveTo(-s * 0.85, 0); ctx.quadraticCurveTo(0, s * 0.12, s * 0.85, 0); ctx.stroke();
      });
      const tape = (x, y, rot) => keep(y) && at(ctx, x, Y(y), rot, () => { ctx.fillStyle = "rgba(28,25,23,.78)"; ctx.fillRect(-62, -17, 124, 34); });
      const splat = (x, y, seed) => { if (!keep(y)) return; y = Y(y); const r = rng(seed); ctx.fillStyle = ink; for (let i = 0; i < 9; i++) { ctx.beginPath(); ctx.arc(x + (r() - 0.5) * 70, y + (r() - 0.5) * 70, 1 + r() * 4, 0, 7); ctx.fill(); } };
      heart(596, 52, 74, 0.25); heart(58, 494, 78, -0.3); heart(600, 1402, 70, 0.2); heart(560, 1470, 42, 0.1);
      star(56, 60, 54, -0.2); star(612, 690, 42, 0.3); star(60, 1290, 52, 0.15); star(598, 1872, 60, -0.1);
      lips(592, 1010, 78, -0.15); lips(100, 1904, 74, 0.2);
      tape(80, 950, -0.5); tape(592, 556, 0.6); tape(76, 1448, 0.4);
      splat(560, 120, 3); splat(90, 1340, 9); splat(600, 1500, 5);
    },
  },

  vintage: {
    name: "vintage frame", colour: "white",
    // the ornate frame is drawn around each photo, so the photo sits a little smaller inside it
    photo: (b) => ({ x: b.x + 80, y: b.y + 78, w: 403, h: 270 }),
    frame(ctx, b) { if (ART.ornate) ctx.drawImage(ART.ornate, b.x - 18, b.y - 18, 596, 456); },
    footer: scriptFooter,
  },

  post: {
    name: "just posted", colour: "white",
    // each photo is a hand-drawn post card with a like, comment and send icon under it
    photo: (b) => ({ x: b.x + 6, y: b.y + 8, w: 548, h: 356 }),
    bg(ctx) {
      for (let i = 0; i < STRIP.frames; i++) {
        const b = photoBox(i);
        ctx.fillStyle = "#ffffff"; ctx.fillRect(b.x - 16, b.y - 10, b.w + 32, 448);
        sketchRect(ctx, b.x - 16, b.y - 10, b.w + 32, 448, 40 + i, "#1c1917", 3);
      }
    },
    frame(ctx, b) {
      const p = this.photo(b), ink = "#1c1917";
      sketchRect(ctx, p.x, p.y, p.w, p.h, 90 + b.y, ink, 2.5);
      const y = b.y + 402;
      at(ctx, b.x + 28, y, -0.08, () => { heartPath(ctx, 46); ctx.fillStyle = "#e0323c"; ctx.fill(); ctx.lineWidth = 1.5; ctx.strokeStyle = "#b01e2a"; ctx.stroke(); });
      at(ctx, b.x + 80, y, 0, () => {
        ctx.lineWidth = 2.6; ctx.strokeStyle = ink; ctx.lineJoin = "round"; ctx.lineCap = "round";
        ctx.beginPath(); ctx.ellipse(0, -2, 17, 13, 0, 0.75, Math.PI * 2 + 0.45); ctx.lineTo(-13, 15); ctx.closePath(); ctx.stroke();
      });
      at(ctx, b.x + 130, y, -0.35, () => {
        ctx.lineWidth = 2.6; ctx.strokeStyle = ink; ctx.lineJoin = "round";
        ctx.beginPath(); ctx.moveTo(-17, 4); ctx.lineTo(18, -15); ctx.lineTo(4, 17); ctx.lineTo(1, 2); ctx.closePath(); ctx.stroke();
        ctx.beginPath(); ctx.moveTo(1, 2); ctx.lineTo(18, -15); ctx.stroke();
      });
    },
    footer(ctx, col, caption, date) {
      text(ctx, caption, STRIP.W / 2, FOOT_Y + 82, "700 60px Caveat, cursive", col.ink, { max: STRIP.W - 120 });
      text(ctx, `♥ 777 likes · ${date}`, STRIP.W / 2, FOOT_Y + 122, "600 26px Caveat, cursive", col.ink);
    },
  },

  denim: {
    name: "denim patch", colour: "white",
    frame(ctx, b) { denimFrame(ctx, b); },
    footer(ctx, col, caption, date) {
      // leather jeans tag
      at(ctx, STRIP.W / 2, FOOT_Y + 78, -0.02, () => {
        const g = ctx.createLinearGradient(0, -50, 0, 50); g.addColorStop(0, "#c99764"); g.addColorStop(1, "#9c6537");
        rrect(ctx, -180, -50, 360, 100, 12); ctx.fillStyle = g; ctx.fill(); ctx.lineWidth = 3; ctx.strokeStyle = "#6e4320"; ctx.stroke();
        ctx.setLineDash([9, 7]); rrect(ctx, -168, -38, 336, 76, 8); ctx.lineWidth = 2.5; ctx.strokeStyle = "#f1d6ab"; ctx.stroke(); ctx.setLineDash([]);
        text(ctx, caption, 0, 8, "44px Chewy, cursive", "#4a2810", { max: 300 });
        text(ctx, date, 0, 32, "700 20px Caveat, cursive", "#4a2810");
      });
    },
    over(ctx) {
      const put = (img, cx, cy, s, rot = 0) => img && at(ctx, cx, cy, rot, () => ctx.drawImage(img, -img.width * s / 2, -img.height * s / 2, img.width * s, img.height * s));
      // denim straps where two frames meet
      for (let i = 0; i < STRIP.frames - 1; i++) put(ART.strap, 392, photoBox(i).y + 438, 0.9);
      [[ART.cat, 100, 380, 1, 0], [ART.star, 540, 950, 0.8, 0.1], [ART.flower, 112, 1406, 0.85, -0.1]]
        .filter(([, , y]) => keep(y)).forEach(([img, x, y, s, r]) => put(img, x, Y(y), s, r));
    },
  },
};

// Tiny "booth no. 7" stamp along the very bottom of every strip
function watermark(ctx, col) {
  ctx.save();
  ctx.globalAlpha = 0.75;
  // thin outline in the strip colour so it stays readable on busy patterns
  text(ctx, "booth no. 7", STRIP.W / 2, STRIP.H - 12, "700 30px Caveat, cursive", col.ink, { stroke: col.bg, strokeW: 7 });
  ctx.restore();
}

// The caption is drawn in different places by different designs
let currentCaption = "Booth No. 7";

// Draws one strip onto ctx at the given scale. photos = 3 or 4 canvases/images.
function renderStrip(ctx, { design, colour, photos, caption, scale = 1 }) {
  const d = DESIGNS[design], col = STRIP_COLOURS[colour];
  setFrames(photos.length);
  const now = new Date(), pad = (n) => String(n).padStart(2, "0");
  const date = `${pad(now.getDate())}/${pad(now.getMonth() + 1)}/${now.getFullYear()}`; // dd/mm/yyyy
  currentCaption = (caption || "").trim() || "Booth No. 7";

  ctx.save();
  ctx.scale(scale, scale);
  ctx.fillStyle = col.bg;
  ctx.fillRect(0, 0, STRIP.W, STRIP.H);
  d.bg?.(ctx, col);

  photos.forEach((p, i) => {
    const b = photoBox(i), pb = d.photo ? d.photo(b) : b;
    ctx.save();
    if (d.radius) { rrect(ctx, pb.x, pb.y, pb.w, pb.h, d.radius); ctx.clip(); }
    drawCover(ctx, p, pb);
    ctx.restore();
    d.frame?.(ctx, b, col);
  });

  (d.footer || classicFooter)(ctx, col, currentCaption, date);
  d.over?.(ctx, col);
  watermark(ctx, col);
  ctx.restore();
}
