// =====================================================================
// Sharing the finished strip:
//   • "gif ↓"  makes a looping GIF of every shot (with the chosen filter)
//   • "scan to phone" saves the strip + GIF online (Supabase, "shares"
//     bucket, see supabase-setup.sql) and shows QR codes to scan.
// =====================================================================

// ---------- GIF maker (no libraries needed) ----------
const GIF_W = 480, GIF_H = 360, GIF_DELAY = 60; // delay in 1/100 s per shot

// Find the 256 colours that best describe all frames (median cut)
function gifPalette(frames) {
  const px = [];
  for (const d of frames) for (let i = 0; i < d.length; i += 4 * 7) px.push((d[i] << 16) | (d[i + 1] << 8) | d[i + 2]);
  let boxes = [px];
  const range = (b) => {
    let lo = [255, 255, 255], hi = [0, 0, 0];
    for (const v of b) { const c = [v >> 16, (v >> 8) & 255, v & 255]; for (let k = 0; k < 3; k++) { if (c[k] < lo[k]) lo[k] = c[k]; if (c[k] > hi[k]) hi[k] = c[k]; } }
    return hi.map((h, k) => h - lo[k]);
  };
  while (boxes.length < 256) {
    let best = -1, bestR = 0, bestK = 0;
    boxes.forEach((b, i) => { if (b.length < 2) return; const r = range(b), k = r.indexOf(Math.max(...r)); const score = r[k] * Math.sqrt(b.length); if (score > bestR) { bestR = score; best = i; bestK = k; } });
    if (best < 0) break;
    const sh = 16 - bestK * 8, b = boxes[best].sort((x, y) => ((x >> sh) & 255) - ((y >> sh) & 255));
    boxes.splice(best, 1, b.slice(0, b.length >> 1), b.slice(b.length >> 1));
  }
  const pal = boxes.map((b) => { let r = 0, g = 0, bl = 0; for (const v of b) { r += v >> 16; g += (v >> 8) & 255; bl += v & 255; } const n = b.length || 1; return [Math.round(r / n), Math.round(g / n), Math.round(bl / n)]; });
  while (pal.length < 256) pal.push([0, 0, 0]);
  return pal;
}

// Turn a frame's pixels into palette numbers, with light dithering so skies and skin stay smooth
function gifIndices(d, pal) {
  const cache = new Int16Array(32768).fill(-1), out = new Uint8Array(GIF_W * GIF_H);
  const bayer = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5];
  for (let p = 0, i = 0; p < out.length; p++, i += 4) {
    const t = (bayer[((p / GIF_W) & 3) * 4 + ((p % GIF_W) & 3)] / 16 - 0.47) * 10;
    const r = Math.min(255, Math.max(0, d[i] + t)), g = Math.min(255, Math.max(0, d[i + 1] + t)), b = Math.min(255, Math.max(0, d[i + 2] + t));
    const key = ((r >> 3) << 10) | ((g >> 3) << 5) | (b >> 3);
    let idx = cache[key];
    if (idx < 0) {
      let bd = 1e9;
      for (let j = 0; j < 256; j++) { const c = pal[j], dr = r - c[0], dg = g - c[1], db = b - c[2], dd = dr * dr * 2 + dg * dg * 4 + db * db * 3; if (dd < bd) { bd = dd; idx = j; } }
      cache[key] = idx;
    }
    out[p] = idx;
  }
  return out;
}

// GIF picture compression (LZW), written out in 255-byte blocks
function gifLzw(ix, bytes) {
  const MIN = 8, CLEAR = 256, EOI = 257, table = new Int16Array(1 << 20).fill(-1);
  let next = EOI + 1, size = MIN + 1, cur = 0, shift = 0;
  const data = [];
  const emit = (c) => { cur |= c << shift; shift += size; while (shift >= 8) { data.push(cur & 255); cur >>>= 8; shift -= 8; } };
  emit(CLEAR);
  let prefix = ix[0];
  for (let i = 1; i < ix.length; i++) {
    const k = ix[i], key = (prefix << 8) | k, code = table[key];
    if (code >= 0) { prefix = code; continue; }
    emit(prefix);
    if (next === 4096) { emit(CLEAR); table.fill(-1); next = EOI + 1; size = MIN + 1; }
    else { if (next >= 1 << size) size++; table[key] = next++; }
    prefix = k;
  }
  emit(prefix); emit(EOI);
  if (shift > 0) data.push(cur & 255);
  bytes.push(MIN);
  for (let i = 0; i < data.length; i += 255) { const n = Math.min(255, data.length - i); bytes.push(n); for (let j = 0; j < n; j++) bytes.push(data[i + j]); }
  bytes.push(0);
}

// One GIF frame: just the photo, scaled down
function gifFrame(photo) {
  const c = document.createElement("canvas"); c.width = GIF_W; c.height = GIF_H;
  const x = c.getContext("2d");
  x.imageSmoothingQuality = "high";
  x.drawImage(photo, 0, 0, GIF_W, GIF_H);
  return x.getImageData(0, 0, GIF_W, GIF_H).data;
}

async function makeGif() {
  await loadFonts();
  const shots = photos.map((p, i) => p && filtered(p, i)).filter(Boolean);
  const frames = shots.map(gifFrame);
  const pal = gifPalette(frames);
  const b = [];
  const u16 = (v) => b.push(v & 255, v >> 8);
  for (const ch of "GIF89a") b.push(ch.charCodeAt(0));
  u16(GIF_W); u16(GIF_H); b.push(0xf7, 0, 0);
  for (const c of pal) b.push(c[0], c[1], c[2]);
  b.push(0x21, 0xff, 11); for (const ch of "NETSCAPE2.0") b.push(ch.charCodeAt(0)); b.push(3, 1, 0, 0, 0); // loop forever
  for (const f of frames) {
    await new Promise((r) => setTimeout(r)); // keep the page responsive
    b.push(0x21, 0xf9, 4, 0); u16(GIF_DELAY); b.push(0, 0);
    b.push(0x2c); u16(0); u16(0); u16(GIF_W); u16(GIF_H); b.push(0);
    gifLzw(gifIndices(f, pal), b);
  }
  b.push(0x3b);
  return new Blob([new Uint8Array(b)], { type: "image/gif" });
}

// ---------- "gif ↓" button ----------
async function busyButton(btn, text, job) {
  if (btn.disabled) return;
  const old = btn.textContent;
  btn.disabled = true; btn.textContent = text;
  try { return await job(); } finally { btn.disabled = false; btn.textContent = old; }
}

$("gif-btn").addEventListener("click", () => busyButton($("gif-btn"), "making gif…", async () => {
  const url = URL.createObjectURL(await makeGif());
  const a = document.createElement("a");
  a.href = url; a.download = "booth-no-7.gif";
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 30000);
}));

// ---------- "scan to phone": save online + QR codes ----------
const SHARE_BUCKET = "shares";
let lastShare = null; // { key, strip, gif } so the same strip isn't uploaded twice

async function shareUpload(path, blob) {
  const r = await fetch(`${SUPABASE_URL}/storage/v1/object/${SHARE_BUCKET}/${path}`, {
    method: "POST",
    headers: { apikey: SUPABASE_ANON_KEY, Authorization: `Bearer ${SUPABASE_ANON_KEY}`, "Content-Type": blob.type, "x-upsert": "false" },
    body: blob,
  });
  if (!r.ok) throw new Error(`upload ${path} failed (${r.status}) ${await r.text().catch(() => "")}`);
  return `${SUPABASE_URL}/storage/v1/object/public/${SHARE_BUCKET}/${path}`;
}

// the strip pair on white, as a JPEG (much smaller than the PNG, quick on phones)
async function stripJpeg() {
  const img = new Image(); img.src = $("download-btn").href; await img.decode();
  const c = document.createElement("canvas"); c.width = img.width + 80; c.height = img.height + 80;
  const x = c.getContext("2d"); x.fillStyle = "#fff"; x.fillRect(0, 0, c.width, c.height); x.drawImage(img, 40, 40);
  return new Promise((res) => c.toBlob(res, "image/jpeg", 0.9));
}

let qrLib = null;
function loadQr() {
  return (qrLib ||= new Promise((res, rej) => {
    const s = document.createElement("script");
    s.src = "https://cdn.jsdelivr.net/npm/qrcode-generator@1.4.4/qrcode.min.js";
    s.onload = () => res(window.qrcode); s.onerror = () => { qrLib = null; rej(new Error("qr library didn't load")); };
    document.head.appendChild(s);
  }));
}

function drawQr(canvas, text) {
  const qr = window.qrcode(0, "M"); qr.addData(text); qr.make();
  const n = qr.getModuleCount(), quiet = 3, cell = Math.floor(200 / (n + quiet * 2)), size = cell * (n + quiet * 2);
  canvas.width = canvas.height = size;
  const x = canvas.getContext("2d");
  x.fillStyle = "#fff"; x.fillRect(0, 0, size, size); x.fillStyle = "#2b2220";
  for (let r = 0; r < n; r++) for (let c = 0; c < n; c++) if (qr.isDark(r, c)) x.fillRect((c + quiet) * cell, (r + quiet) * cell, cell, cell);
}

function shareState(name, msg) {
  document.querySelectorAll("#share-dialog [data-state]").forEach((el) => (el.hidden = el.dataset.state !== name));
  if (msg) $("share-error").textContent = msg;
}

async function openShare() {
  const dlg = $("share-dialog");
  dlg.showModal();
  if (!LD_READY) return shareState("error", "online saving isn't set up yet (see SETUP.md).");
  shareState("busy");
  try {
    const key = $("download-btn").href;
    if (!lastShare || lastShare.key !== key) {
      const id = crypto.randomUUID();
      const [stripBlob, gifBlob] = await Promise.all([stripJpeg(), makeGif(), loadQr()]);
      const strip = await shareUpload(`${id}/strip.jpg`, stripBlob);
      const gif = await shareUpload(`${id}/booth.gif`, gifBlob);
      lastShare = { key, strip, gif };
    }
    await loadQr();
    drawQr($("qr-strip"), lastShare.strip);
    drawQr($("qr-gif"), lastShare.gif);
    shareState("ready");
  } catch (e) {
    console.error(e);
    shareState("error", navigator.onLine ? "couldn't save your strip online. try again!" : "you're offline. connect to the internet and try again!");
  }
}

$("share-btn").addEventListener("click", openShare);
$("share-retry").addEventListener("click", openShare);
$("share-close").addEventListener("click", () => $("share-dialog").close());
$("share-dialog").addEventListener("click", (e) => { if (e.target === e.currentTarget) e.currentTarget.close(); }); // tap outside to close
