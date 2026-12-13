// =====================================================================
// Face stickers on the camera. Pick any number of stickers below the
// shots; every face the camera sees gets them, sized to that face and
// following it as it moves. They are also saved into each photo.
// Face tracking runs on this device (MediaPipe Face Landmarker); the
// camera picture never leaves the browser.
// =====================================================================

const MP_VERSION = "0.10.14";
const MP_BASE = `https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@${MP_VERSION}`;
const MP_MODEL = "https://storage.googleapis.com/mediapipe-models/face_landmarker/face_landmarker/float16/1/face_landmarker.task";
const MAX_FACES = 6;

// Each sticker says where it goes on a face. f is the face (see faceFrame):
// return the point to pin it to, its width, and which spot of the picture
// (ax, ay, as fractions of its size) sits on that point. A sticker made of
// separate pieces (like the dog's ears and nose) returns a list, each with its picture.
// Listed back to front: later stickers are drawn on top.
const STICKERS = [
  { key: "wig", name: "wig", place: (f) => ({ at: f.go(f.top, 0, 0.14), w: 1.45 * f.s, ax: 0.5, ay: 0.72 }) },
  { key: "cream", name: "whipped cream", place: (f) => ({ at: f.go(f.top, 0, -0.16), w: 1.15 * f.s, ax: 0.5, ay: 0.96 }) },
  { key: "cap", name: "cap", place: (f) => ({ at: f.go(f.top, 0, 0.2), w: 1.5 * f.s, ax: 0.42, ay: 0.74 }) },
  { key: "mario", name: "cap & moustache", place: (f) => [
      { img: "mario-cap", at: f.go(f.top, 0, 0.18), w: 1.3 * f.s, ax: 0.5, ay: 0.9 },
      { img: "mario-moustache", at: f.moustache, w: 0.6 * f.s, ax: 0.5, ay: 0.4 },
    ] },
  { key: "dog", name: "puppy", place: (f) => [
      { img: "dog-ears", at: f.go(f.top, 0, -0.04), w: 1.35 * f.s, ax: 0.5, ay: 0.85 },
      { img: "dog-nose", at: f.nose, w: 0.42 * f.s, ax: 0.5, ay: 0.45 },
    ] },
  { key: "blush", name: "blush", place: (f) => ({ at: f.cheeks, w: (f.cheekGap / 300) * 507 * 1.05, ax: 0.5, ay: 69 / 140 }) },
  // the yellow nose dot (347, 44 of 691 x 192) sits on your nose; the whiskers land on your cheeks
  { key: "whiskers", name: "whiskers", place: (f) => ({ at: f.nose, w: 1.3 * f.s, ax: 347 / 691, ay: 44 / 192 }) },
  // tears are 139px apart in the picture (222 wide): match the gap between your eyes
  { key: "crying", name: "crying", place: (f) => ({ at: f.go(f.irisMid, 0, 0.08), w: (f.irisGap / 139) * 222, ax: 110.5 / 222, ay: 0.06 }) },
  // lashes are 252px apart in the picture (420 wide)
  { key: "lashes", name: "lashes", place: (f) => ({ at: f.go(f.irisMid, 0, -0.05), w: (f.irisGap / 252) * 420 * 1.08, ax: 0.5, ay: 0.62 }) },
  { key: "pixel-glasses", name: "pixel shades", place: (f) => ({ at: f.eyes, w: 1.12 * f.s, ax: 0.5, ay: 0.36 }) },
  { key: "star-glasses", name: "star glasses", place: (f) => ({ at: f.eyes, w: 1.12 * f.s, ax: 0.5, ay: 0.55 }) },
  { key: "moustache", name: "moustache", place: (f) => ({ at: f.moustache, w: 0.56 * f.s, ax: 0.5, ay: 0.4 }) },
  { key: "cig", name: "cigarette", place: (f) => ({ at: f.mouthLeft, w: 0.5 * f.s, ax: 536 / 542, ay: 14 / 319 }) },
  // the chain's two top ends sit either side of your neck, just under the chin
  { key: "necklace", name: "gold chain", place: (f) => ({ at: f.go(f.chin, 0, 0.12), w: 1.0 * f.s, ax: 0.5, ay: 0.0 }) },
  { key: "angry", name: "angry", place: (f) => ({ at: f.go(f.top, 0.55, 0.02), w: 0.4 * f.s, ax: 0.5, ay: 0.5 }) },
  { key: "bubble", name: "speech bubble", place: (f) => ({ at: f.go(f.sideRight, 0.06, -0.18), w: 0.8 * f.s, ax: 0.08, ay: 0.95 }) },
];
// order in the picker
const STICKER_ORDER = ["moustache", "star-glasses", "pixel-glasses", "lashes", "blush", "crying", "whiskers", "dog",
  "cap", "mario", "wig", "cream", "necklace", "cig", "angry", "bubble"];

// every picture a sticker uses (pieces included)
const stickerImgs = {};
["wig", "cream", "cap", "mario-cap", "mario-moustache", "dog-ears", "dog-nose", "blush", "whiskers", "crying", "lashes",
 "pixel-glasses", "star-glasses", "moustache", "cig", "necklace", "angry", "bubble"]
  .forEach((k) => { const i = new Image(); i.src = `art/sticker-${k}.png`; stickerImgs[k] = i; });

const chosen = new Set();
let landmarker = null, trackerLoading = null, trackedFaces = [], lastVideoTime = -1;
const overlay = document.getElementById("sticker-layer");
const octx = overlay.getContext("2d");
const OVERLAY_SCALE = 2; // draw the live stickers sharper than the photo size

function stickerStatus(text) { document.getElementById("sticker-status").textContent = text; }

async function loadTracker() {
  trackerLoading ||= (async () => {
    stickerStatus("loading face finder…");
    const vision = await import(`${MP_BASE}/vision_bundle.mjs`);
    const files = await vision.FilesetResolver.forVisionTasks(`${MP_BASE}/wasm`);
    const make = (delegate) => vision.FaceLandmarker.createFromOptions(files, {
      baseOptions: { modelAssetPath: MP_MODEL, delegate }, runningMode: "VIDEO", numFaces: MAX_FACES,
      // a bit easier than the default, so faces further back still get stickers
      minFaceDetectionConfidence: 0.4, minFacePresenceConfidence: 0.4, minTrackingConfidence: 0.4,
    });
    landmarker = await make("GPU").catch(() => make("CPU"));
    stickerStatus("");
  })().catch((err) => {
    console.error(err);
    trackerLoading = null;
    stickerStatus("stickers need the internet to load. try again!");
  });
  return trackerLoading;
}

// Where the video is cropped to a 4:3 photo (same maths as grabFrame in app.js)
function videoCrop() {
  const vw = video.videoWidth, vh = video.videoHeight, target = PHOTO_W / PHOTO_H;
  let sw = vw, sh = vh, sx = 0, sy = 0;
  if (vw / vh > target) { sw = vh * target; sx = (vw - sw) / 2; } else { sh = vw / target; sy = (vh - sh) / 2; }
  return { vw, vh, sx, sy, sw, sh };
}

// Finds faces in the current video frame, as points in photo space (mirrored, like the preview)
function detectFaces() {
  if (!landmarker || video.readyState < 2 || !video.videoWidth) return trackedFaces;
  const res = landmarker.detectForVideo(video, performance.now());
  const c = videoCrop();
  const fresh = (res.faceLandmarks || []).map((lm) => lm.map((p) => ({
    x: PHOTO_W - ((p.x * c.vw - c.sx) / c.sw) * PHOTO_W,
    y: ((p.y * c.vh - c.sy) / c.sh) * PHOTO_H,
  })));
  // smooth out jitter: blend each face with the nearest face from the last frame
  trackedFaces = fresh.map((pts) => {
    const prev = trackedFaces.find((o) => Math.hypot(o[1].x - pts[1].x, o[1].y - pts[1].y) < 60);
    return prev ? pts.map((p, i) => ({ x: prev[i].x * 0.35 + p.x * 0.65, y: prev[i].y * 0.35 + p.y * 0.65 })) : pts;
  });
  return trackedFaces;
}

// Useful points on one face, plus its size and tilt
function faceFrame(pts) {
  const P = (i) => pts[i];
  const mid = (a, b, t = 0.5) => ({ x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t });
  let eyeL = P(33), eyeR = P(263);
  if (eyeL.x > eyeR.x) [eyeL, eyeR] = [eyeR, eyeL];
  const rot = Math.atan2(eyeR.y - eyeL.y, eyeR.x - eyeL.x);
  const right = { x: Math.cos(rot), y: Math.sin(rot) }, down = { x: -Math.sin(rot), y: Math.cos(rot) };
  const across = (p) => p.x * right.x + p.y * right.y; // how far right a point is, along the face
  const pick = (a, b, rightmost) => ((across(a) > across(b)) === rightmost ? a : b);
  const s = Math.hypot(P(454).x - P(234).x, P(454).y - P(234).y); // face width
  const h = Math.hypot(P(152).x - P(10).x, P(152).y - P(10).y);   // forehead to chin
  const cheekA = P(50), cheekB = P(280);
  const irisA = P(468), irisB = P(473); // centres of your eyes
  return {
    s, h, rot,
    eyes: mid(eyeL, eyeR),
    top: P(10),
    nose: P(1),
    chin: P(152),
    irisMid: mid(irisA, irisB),
    irisGap: Math.hypot(irisB.x - irisA.x, irisB.y - irisA.y),
    centre: mid(P(10), P(152)),
    moustache: mid(P(2), P(0), 0.55),
    mouthLeft: pick(P(61), P(291), false),
    sideRight: pick(P(234), P(454), true),
    cheeks: mid(cheekA, cheekB),
    cheekGap: Math.hypot(cheekB.x - cheekA.x, cheekB.y - cheekA.y),
    // move from a point by (r, d) face-widths to the right and down, following the tilt
    go: (p, r, d) => ({ x: p.x + (right.x * r + down.x * d) * s, y: p.y + (right.y * r + down.y * d) * s }),
  };
}

// Draws the chosen stickers on every face. ctx is in photo space (PHOTO_W x PHOTO_H).
function drawStickers(ctx, faces) {
  if (!chosen.size) return;
  faces.forEach((pts) => {
    const f = faceFrame(pts);
    STICKERS.forEach((st) => {
      if (!chosen.has(st.key)) return;
      [].concat(st.place(f)).forEach(({ img: key = st.key, at, w, ax, ay }) => {
        const img = stickerImgs[key];
        if (!img.complete || !img.naturalWidth) return;
        const h = (w * img.naturalHeight) / img.naturalWidth;
        ctx.save();
        ctx.translate(at.x, at.y);
        ctx.rotate(f.rot);
        ctx.drawImage(img, -ax * w, -ay * h, w, h);
        ctx.restore();
      });
    });
  });
}

// Adds the stickers to a freshly taken photo
function stickersOnPhoto(ctx) {
  if (!chosen.size || !landmarker) return;
  ctx.save();
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  drawStickers(ctx, detectFaces());
  ctx.restore();
}

// Live preview loop: only runs while stickers are on and the booth is showing
function liveLoop() {
  octx.setTransform(1, 0, 0, 1, 0, 0);
  octx.clearRect(0, 0, overlay.width, overlay.height);
  if (chosen.size && landmarker && screens.booth.classList.contains("active")) {
    if (video.currentTime !== lastVideoTime) { lastVideoTime = video.currentTime; detectFaces(); }
    octx.setTransform(OVERLAY_SCALE, 0, 0, OVERLAY_SCALE, 0, 0);
    drawStickers(octx, trackedFaces);
  }
  requestAnimationFrame(liveLoop);
}

// ---------- the picker ----------
(function buildStickerPicker() {
  overlay.width = PHOTO_W * OVERLAY_SCALE;
  overlay.height = PHOTO_H * OVERLAY_SCALE;
  const grid = document.getElementById("sticker-grid");
  STICKER_ORDER.forEach((key) => {
    const st = STICKERS.find((s) => s.key === key);
    const b = document.createElement("button");
    b.className = "sticker-btn";
    b.setAttribute("aria-pressed", "false");
    b.setAttribute("aria-label", st.name);
    b.title = st.name;
    const img = document.createElement("img");
    img.src = `art/sticker-${key}.png`;
    img.alt = "";
    b.appendChild(img);
    b.addEventListener("click", () => {
      const on = !chosen.has(key);
      on ? chosen.add(key) : chosen.delete(key);
      b.setAttribute("aria-pressed", String(on));
      document.getElementById("sticker-clear").hidden = !chosen.size;
      if (on) loadTracker();
    });
    grid.appendChild(b);
  });
  document.getElementById("sticker-clear").addEventListener("click", () => {
    chosen.clear();
    grid.querySelectorAll(".sticker-btn").forEach((b) => b.setAttribute("aria-pressed", "false"));
    document.getElementById("sticker-clear").hidden = true;
  });
  requestAnimationFrame(liveLoop);
})();
