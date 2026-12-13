// ---------- Settings ----------
// Which booth they picked: photos per strip, and how many different strips.
// prints 1 = two copies of one strip; prints 2 = two different strips.
let layout = { frames: 4, prints: 1 };
let SHOTS = 4;            // photos to take in total (frames x prints)
const COUNTDOWN = 3;      // 3-2-1 before each photo
const PHOTO_W = 600;      // size of each photo on the strip
const PHOTO_H = 450;
const PRINT_MS = 5200;    // how long the strip takes to print (matches the CSS)

// ---------- Customise options ----------
// Strip colours and designs live in strips.js. Filters are here:
// Photo filters live in filters.js.

let currentStyle = { design: "plain", colour: "white", filter: "original", caption: "Booth No. 7" };

// ---------- Elements ----------
const $ = (id) => document.getElementById(id);
$("caption").value = currentStyle.caption; // the box always starts with the same words the strips print
const screens = { start: $("start-screen"), pick: $("pick-screen"), ld: $("ld-screen"), booth: $("booth-screen"), custom: $("custom-screen") };
const video = $("video");
const countdownEl = $("countdown");
const shootBtn = $("shoot-btn");
const nextBtn = $("next-btn");
const retakeAllBtn = $("retake-all");
let shotEls = [];   // the "your shots" slots, built for the picked booth
let lightEls = [];  // the little lights under the camera

let stream = null;
let photos = Array(SHOTS).fill(null); // canvases
let busy = false;                     // taking photos
let printing = false;
let printed = false;
let session = 0;                     // bumps when you leave, cancels old countdowns

// Long-distance booth (longdistance.js): "host" takes photos 1-4, "guest" takes 5-8,
// "done" = both halves are in. "solo" is a normal booth.
let mode = "solo";
const mine = (i) => mode === "solo" || (mode === "host" ? i < 4 : mode === "guest" ? i >= 4 : false);
const myIndexes = () => photos.map((_, i) => i).filter(mine);

const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const restart = (el, cls) => { el.classList.remove(cls); void el.offsetWidth; el.classList.add(cls); };

function show(name) {
  Object.values(screens).forEach((s) => s.classList.remove("active"));
  screens[name].classList.add("active");
}

// ---------- Picking a booth ----------
function setLayout(frames, prints) {
  layout = { frames, prints };
  SHOTS = frames * prints;
  // strip shape for the customise page (3-photo strips are shorter)
  document.documentElement.style.setProperty("--strip-ratio", STRIP.W / stripHeight(frames));

  // one slot per photo in "your shots"; two different strips get a column each
  const list = $("shots");
  list.innerHTML = "";
  list.classList.toggle("two-strips", prints === 2);
  list.style.setProperty("--rows", frames);
  list.style.setProperty("--n", SHOTS);
  for (let i = 0; i < SHOTS; i++) {
    const li = document.createElement("li");
    li.className = "shot";
    li.innerHTML = `<span class="shot-num">${i + 1}</span><img alt="" /><button class="retake-one" aria-label="Retake photo ${i + 1}">↺ retake</button>`;
    list.appendChild(li);
  }
  shotEls = [...list.children];
  $("shot-lights").innerHTML = "<span></span>".repeat(SHOTS);
  lightEls = [...$("shot-lights").children];
}

// Which photos go on which strip
function stripSets(list = photos) {
  if (layout.prints === 1) return [list, list];
  return [list.slice(0, layout.frames), list.slice(layout.frames)];
}

// ---------- Sound (tiny synth, no files) ----------
let audio = null;
function ac() {
  if (!audio) audio = new (window.AudioContext || window.webkitAudioContext)();
  if (audio.state === "suspended") audio.resume();
  return audio;
}
function beep(freq = 880, dur = 0.12, vol = 0.08) {
  const a = ac(), o = a.createOscillator(), g = a.createGain();
  o.type = "triangle";
  o.frequency.value = freq;
  g.gain.setValueAtTime(vol, a.currentTime);
  g.gain.exponentialRampToValueAtTime(0.0001, a.currentTime + dur);
  o.connect(g).connect(a.destination);
  o.start();
  o.stop(a.currentTime + dur);
}
// Your shutter sound, loaded once and played instantly on every photo
let shutterBuf = null;
fetch("sounds/shutter.mp3")
  .then((r) => r.arrayBuffer())
  .then((data) => ac().decodeAudioData(data))
  .then((buf) => { shutterBuf = buf; })
  .catch((err) => console.warn("Couldn't load shutter sound", err));

function clickSound() {
  if (!shutterBuf) return;
  const a = ac(), src = a.createBufferSource();
  src.buffer = shutterBuf;
  src.connect(a.destination);
  src.start();
}
// Your printing sound, played during each push of the stop-and-go paper feed
let printBuf = null;
fetch("sounds/printing.mp3")
  .then((r) => r.arrayBuffer())
  .then((data) => ac().decodeAudioData(data))
  .then((buf) => { printBuf = buf; })
  .catch((err) => console.warn("Couldn't load printing sound", err));

// When the paper moves, as fractions of the print time (matches @keyframes printOut)
const FEED_BURSTS = [[0, .14], [.2, .36], [.42, .6], [.66, 1]];

function printerSound(ms) {
  if (!printBuf) return;
  const a = ac(), t0 = a.currentTime, secs = ms / 1000;
  FEED_BURSTS.forEach(([s, e]) => {
    const start = t0 + s * secs, end = t0 + e * secs;
    const src = a.createBufferSource(), g = a.createGain();
    src.buffer = printBuf;
    src.loop = true;              // the last push is longer than the clip
    g.gain.setValueAtTime(1, start);
    g.gain.setValueAtTime(1, end - 0.04);
    g.gain.linearRampToValueAtTime(0, end); // soft stop, no pop
    src.connect(g).connect(a.destination);
    src.start(start);
    src.stop(end);
  });
}

// ---------- Camera ----------
async function startCamera() {
  $("camera-error").hidden = true;
  try {
    stream = await navigator.mediaDevices.getUserMedia({
      video: { facingMode: "user", width: { ideal: 1280 }, height: { ideal: 960 } },
      audio: false,
    });
    video.srcObject = stream;
  } catch (err) {
    console.error(err);
    $("camera-error").hidden = false;
  }
  updateUI();
}

function stopCamera() {
  if (stream) stream.getTracks().forEach((t) => t.stop());
  stream = null;
}

// ---------- UI state ----------
function updateUI() {
  const my = myIndexes();
  const filled = my.filter((i) => photos[i]).length;
  const anyEmpty = filled < my.length;

  shootBtn.disabled = busy || !stream || !anyEmpty;
  shootBtn.textContent = anyEmpty ? "click!" : "done!";
  nextBtn.disabled = busy || anyEmpty;
  nextBtn.textContent = mode === "host" ? "send to friend 💌" : "next →";
  retakeAllBtn.disabled = busy || filled === 0;
  $("shots-title").textContent = mode === "solo" ? "your shots" : "your half ♡";

  shotEls.forEach((el, i) => {
    el.classList.toggle("filled", !!photos[i]);
    el.classList.toggle("friend", !mine(i)); // your friend's half: no retakes
    el.querySelector(".shot-num").textContent = mine(i) ? my.indexOf(i) + 1 : "♡";
    el.querySelector(".retake-one").disabled = busy || !mine(i);
  });
  lightEls.forEach((l, i) => {
    l.classList.toggle("on", !!photos[i]);
    l.hidden = !mine(i); // only your poses get a light
  });
}

function setThumb(i) {
  const el = shotEls[i];
  const img = el.querySelector("img");
  if (photos[i]) {
    img.src = photos[i].toDataURL("image/jpeg", 0.85);
    img.alt = `Photo ${i + 1}`;
    restart(el, "fresh");
  } else {
    img.removeAttribute("src");
    img.alt = "";
    el.classList.remove("fresh");
  }
}

// ---------- Taking photos ----------
function grabFrame() {
  // Crop the video to 4:3 and mirror it, like the preview.
  const vw = video.videoWidth, vh = video.videoHeight;
  const target = PHOTO_W / PHOTO_H;
  let sw = vw, sh = vh, sx = 0, sy = 0;
  if (vw / vh > target) { sw = vh * target; sx = (vw - sw) / 2; }
  else { sh = vw / target; sy = (vh - sh) / 2; }

  const c = document.createElement("canvas");
  c.width = PHOTO_W; c.height = PHOTO_H;
  const ctx = c.getContext("2d");
  ctx.translate(PHOTO_W, 0);
  ctx.scale(-1, 1);
  ctx.drawImage(video, sx, sy, sw, sh, 0, 0, PHOTO_W, PHOTO_H);
  if (typeof stickersOnPhoto === "function") stickersOnPhoto(ctx); // face stickers go in the photo too
  return c;
}

async function countdown(my) {
  countdownEl.classList.remove("small-word");
  for (let i = COUNTDOWN; i > 0; i--) {
    if (my !== session) break;
    countdownEl.textContent = i;
    restart(countdownEl, "pop");
    beep(i === 1 ? 990 : 660);
    await wait(1000);
  }
  countdownEl.textContent = "";
}

async function snap() {
  const lids = $("shutter");
  lids.classList.add("snap");
  clickSound();
  await wait(110);
  restart($("flash"), "go");
  lids.classList.remove("snap");
}

async function takeShot(i, my) {
  shotEls[i].classList.add("now");
  lightEls[i].classList.add("now");
  const mineList = myIndexes();
  $("pose-tag").textContent = `pose ${mineList.indexOf(i) + 1} of ${mineList.length}`;

  await countdown(my);
  if (my !== session || !stream) return; // left the booth mid-countdown
  const frame = grabFrame();
  await snap();

  photos[i] = frame;
  shotEls[i].classList.remove("now");
  lightEls[i].classList.remove("now");
  setThumb(i);
  updateUI();

  countdownEl.classList.add("small-word");
  countdownEl.textContent = ["cute!", "love it!", "iconic!", "yes!"][i % 4];
  restart(countdownEl, "pop");
}

function endShooting() {
  $("pose-tag").textContent = "";
  countdownEl.textContent = "";
  $("screen-frame-el").classList.remove("chasing");
  document.querySelector(".rec-light").classList.remove("live");
  shotEls.forEach((el) => el.classList.remove("now"));
  lightEls.forEach((l) => l.classList.remove("now"));
}

async function runShots(indices) {
  if (busy || !stream || indices.length === 0) return;
  const my = session;
  busy = true;
  updateUI();
  $("screen-frame-el").classList.add("chasing");
  document.querySelector(".rec-light").classList.add("live");
  for (const i of indices) {
    await takeShot(i, my);
    if (my !== session) return; // you left; the next visit starts fresh
    await wait(900);
  }
  endShooting();
  busy = false;
  updateUI();
  if (myIndexes().every((i) => photos[i])) nextBtn.focus({ preventScroll: true });
}

function emptySlots() {
  return myIndexes().filter((i) => !photos[i]);
}

// ---------- Building the strip ----------
function filtered(photo, i) {
  return filteredPhoto(photo, currentStyle.filter, i + 1);
}

let fontsReady = null;
function loadFonts() {
  fontsReady ||= Promise.all([
    document.fonts.load("56px Chewy"),
    document.fonts.load("700 28px Caveat"),
    document.fonts.load("64px 'Great Vibes'"),
    document.fonts.load("700 24px 'Space Mono'"), // digicam date stamp
    ART_READY, // picture pieces for the vintage frame and denim designs
  ]).catch(() => {});
  return fontsReady;
}

// Draws one strip with the current options
function drawStrip(set) {
  const c = document.createElement("canvas");
  c.width = STRIP.W;
  c.height = stripHeight(set.length);
  renderStrip(c.getContext("2d"), {
    design: currentStyle.design,
    colour: currentStyle.colour,
    caption: currentStyle.caption,
    photos: set,
  });
  return c;
}

// Both strips: two copies of one strip, or two different strips
async function buildStrips() {
  await loadFonts();
  const sets = stripSets(photos.map(filtered));
  const first = drawStrip(sets[0]);
  return [first, layout.prints === 1 ? first : drawStrip(sets[1])];
}

// The two strips side by side on a see-through background, like a real booth print
function pairImage([a, b], gap = 40) {
  if (a === b) return a.toDataURL("image/png"); // 3 or 4 poses: both prints are the same, so save just one strip
  const c = document.createElement("canvas");
  c.width = a.width + b.width + gap;
  c.height = Math.max(a.height, b.height);
  const ctx = c.getContext("2d");
  ctx.drawImage(a, 0, 0);
  ctx.drawImage(b, a.width + gap, 0);
  return c.toDataURL("image/png");
}

function setStripImages(urls) {
  document.querySelectorAll(".strip-img").forEach((img, i) => {
    if (urls[i]) img.src = urls[i];
    else img.removeAttribute("src");
  });
}

// ---------- Customise page ----------
// The strips are already printed; changing an option redraws them in place
let previewToken = 0;
async function renderPreview() {
  if (printing || !printed || photos.some((p) => !p)) return;
  const my = ++previewToken;
  const out = $("strip-out");
  out.classList.add("updating");
  const strips = await buildStrips();
  if (my !== previewToken || printing) return; // a newer change came in
  setStripImages(strips.map((c) => c.toDataURL("image/png")));
  $("download-btn").href = pairImage(strips);
  out.classList.remove("updating");
}

// Tiny strips in the design picker, made from your own photos
async function renderDesignThumbs() {
  await loadFonts();
  const scale = 0.16;
  document.querySelectorAll(".design-btn").forEach((btn) => {
    const key = btn.dataset.key;
    const c = document.createElement("canvas");
    const set = stripSets()[0];
    c.width = Math.round(STRIP.W * scale);
    c.height = Math.round(stripHeight(set.length) * scale);
    renderStrip(c.getContext("2d"), {
      design: key, colour: DESIGNS[key].colour, caption: currentStyle.caption, photos: set, scale,
    });
    btn.querySelector("img").src = c.toDataURL("image/jpeg", 0.85);
  });
}

function buildOptions() {
  const ds = $("designs");
  Object.entries(DESIGNS).forEach(([key, d]) => {
    const b = document.createElement("button");
    b.className = "design-btn";
    b.setAttribute("role", "radio");
    b.setAttribute("aria-label", d.name);
    b.title = d.name;
    b.dataset.key = key;
    b.appendChild(document.createElement("img")).alt = "";
    ds.appendChild(b);
  });
  const sw = $("swatches");
  Object.entries(STRIP_COLOURS).forEach(([key, c]) => {
    const b = document.createElement("button");
    b.className = "swatch";
    b.style.background = c.bg;
    b.setAttribute("role", "radio");
    b.setAttribute("aria-label", c.name);
    b.title = c.name;
    b.dataset.key = key;
    sw.appendChild(b);
  });
  const fl = $("filters");
  Object.keys(FILTER_LOOKS).forEach((key) => {
    const b = document.createElement("button");
    b.className = "chip";
    b.textContent = key;
    b.setAttribute("role", "radio");
    b.dataset.key = key;
    fl.appendChild(b);
  });
  syncOptions();
}

function syncOptions() {
  document.querySelectorAll(".design-btn").forEach((b) => b.setAttribute("aria-checked", b.dataset.key === currentStyle.design));
  document.querySelectorAll(".swatch").forEach((b) => b.setAttribute("aria-checked", b.dataset.key === currentStyle.colour));
  document.querySelectorAll(".chip").forEach((b) => b.setAttribute("aria-checked", b.dataset.key === currentStyle.filter));
  $("design-name").textContent = DESIGNS[currentStyle.design].name;
  $("colour-name").textContent = STRIP_COLOURS[currentStyle.colour].name;
  const lock = printing;
  document.querySelectorAll(".design-btn, .swatch, .chip").forEach((b) => (b.disabled = lock));
  $("caption").disabled = lock;
  $("print-status").hidden = !printing;
  $("print-actions").hidden = !printed;
}

function setOption(key, value) {
  if (printing || currentStyle[key] === value) return;
  currentStyle[key] = value;
  // picking a design also picks the colour it looks best in (you can still change it)
  if (key === "design") currentStyle.colour = DESIGNS[value].colour;
  syncOptions();
  renderPreview();
}

function goCustomise() {
  if (busy || printing || photos.some((p) => !p)) return; // never interrupt a print
  session++;      // nothing from the booth carries on in the background
  stopCamera();
  resetPrinter();
  setStripImages([]); // no old strips in the tray while the new ones print
  show("custom");
  screens.custom.scrollTop = 0;
  // a finished long-distance booth can't go back in (both halves are saved)
  $("custom-back").textContent = mode === "solo" ? "← back to booth" : "← new booth";
  renderDesignThumbs();
  printStrip();   // prints straight away; you customise the printed strips after
}

// ---------- Printing ----------
function resetPrinter() {
  printed = false;
  $("strip-out").classList.remove("printing", "printed", "updating");
  $("print-light").className = "print-light";
  syncOptions();
}

async function printStrip() {
  if (printing || printed || photos.some((p) => !p)) return; // need every photo first
  if (!screens.custom.classList.contains("active")) return;
  printing = true;
  previewToken++; // ignore any preview still being drawn
  syncOptions();

  try {
    const strips = await buildStrips();
    setStripImages(strips.map((c) => c.toDataURL("image/png")));
    $("download-btn").href = pairImage(strips);
    $("print-light").className = "print-light printing";

    const out = $("strip-out");
    out.classList.remove("printed", "updating");
    // play the sound the moment the paper starts moving
    if (matchMedia("(prefers-reduced-motion: reduce)").matches) printerSound(PRINT_MS);
    else out.addEventListener("animationstart", () => printerSound(PRINT_MS), { once: true });
    restart(out, "printing");
    await wait(PRINT_MS);

    out.classList.remove("printing");
    out.classList.add("printed");
    $("print-light").className = "print-light done";
    beep(1320, 0.18);
    printed = true;
  } catch (err) {
    console.error("Printing failed", err);
    resetPrinter();
  } finally {
    printing = false;
    syncOptions();
  }
}

// ---------- Resetting ----------
function clearAll() {
  // in a long-distance booth, your friend's half stays
  photos = Array.from({ length: SHOTS }, (_, i) => (mode !== "solo" && !mine(i) ? photos[i] || null : null));
  photos.forEach((_, i) => setThumb(i));
  resetPrinter();
  updateUI();
}

// ---------- Wiring ----------
$("start-btn").addEventListener("click", async () => {
  const booth = $("booth-front");
  if (booth.classList.contains("entering")) return;
  ac(); // unlock audio on this tap
  booth.classList.add("entering");
  await wait(600);
  show("pick");
  booth.classList.remove("entering");
});

// picking a booth takes you inside it
$("layouts").addEventListener("click", (e) => {
  const card = e.target.closest(".layout-card");
  if (!card) return;
  if (card.dataset.mode === "ld") return startHost(); // longdistance.js
  mode = "solo";
  setLayout(+card.dataset.frames, +card.dataset.prints);
  clearAll();
  show("booth");
  startCamera();
});
$("pick-back").addEventListener("click", () => show("start"));

shootBtn.addEventListener("click", () => runShots(emptySlots()));
$("retry-camera").addEventListener("click", startCamera);

$("shots").addEventListener("click", (e) => {
  const btn = e.target.closest(".retake-one");
  if (!btn || busy) return;
  const i = shotEls.indexOf(btn.closest(".shot"));
  photos[i] = null;
  setThumb(i);
  updateUI();
  runShots([i]);
});

retakeAllBtn.addEventListener("click", () => {
  if (busy) return;
  clearAll();
  runShots(emptySlots());
});

nextBtn.addEventListener("click", () => {
  if (mode === "host") sendHostHalf();        // longdistance.js
  else if (mode === "guest") sendGuestHalf();
  else goCustomise();
});

$("designs").addEventListener("click", (e) => {
  const b = e.target.closest(".design-btn");
  if (b) setOption("design", b.dataset.key);
});
$("swatches").addEventListener("click", (e) => {
  const b = e.target.closest(".swatch");
  if (b) setOption("colour", b.dataset.key);
});
$("filters").addEventListener("click", (e) => {
  const b = e.target.closest(".chip");
  if (b) setOption("filter", b.dataset.key);
});
let captionTimer;
$("caption").addEventListener("input", (e) => {
  clearTimeout(captionTimer);
  captionTimer = setTimeout(() => setOption("caption", e.target.value), 200);
});

// back to the booth keeps your photos, so you can retake any of them
$("custom-back").addEventListener("click", () => {
  if (printing) return; // let the strip finish printing
  if (mode !== "solo") { leaveLongDistance(); clearAll(); show("pick"); return; }
  show("booth");
  updateUI();
  startCamera();
});

// start a brand-new strip: pick a booth again
$("again-btn").addEventListener("click", () => {
  if (printing) return;
  leaveLongDistance();
  clearAll();
  show("pick");
});

$("back-btn").addEventListener("click", () => {
  session++;            // cancels any countdown in progress
  stopCamera();
  endShooting();
  busy = false;
  if (mode === "guest") return showInvite(); // back to your friend's invite
  leaveLongDistance();
  show("pick");
});

document.addEventListener("keydown", (e) => {
  if (!screens.booth.classList.contains("active")) return;
  if (e.code === "Space" && e.target.tagName !== "BUTTON") {
    e.preventDefault();
    if (!shootBtn.disabled) runShots(emptySlots());
  }
});

// ---------- Whimsy ----------
// Floating doodles drifting up behind everything
document.querySelectorAll(".floaties").forEach((box) => {
  const bits = ["✦", "♡", "✧", "☁︎", "★", "♡", "✿"];
  const colors = ["#d64545", "#e8b923", "#f7b9c4", "#1f2a44", "#8fb6d8"];
  for (let i = 0; i < 18; i++) {
    const s = document.createElement("span");
    s.textContent = bits[i % bits.length];
    s.style.left = Math.random() * 100 + "%";
    s.style.fontSize = 14 + Math.random() * 22 + "px";
    s.style.color = colors[i % colors.length];
    s.style.animationDuration = 14 + Math.random() * 14 + "s";
    s.style.animationDelay = -Math.random() * 28 + "s";
    box.appendChild(s);
  }
});

// "Boiling" hand-drawn lines: nudge the wobble noise a few times a second
(function boilLines() {
  const noise = document.getElementById("wobble-noise");
  if (!noise || matchMedia("(prefers-reduced-motion: reduce)").matches) return;
  let seed = 1;
  setInterval(() => {
    if (!screens.start.classList.contains("active")) return;
    if ($("booth-front").classList.contains("entering")) return; // don't redraw mid-zoom
    seed = (seed % 3) + 1;
    noise.setAttribute("seed", seed);
  }, 220);
})();

// ---------- Booth previews on the pick page ----------
// Plain white strips with blank photo spots, so each card shows the layout
function blankPhoto() {
  const c = document.createElement("canvas");
  c.width = PHOTO_W; c.height = PHOTO_H;
  const x = c.getContext("2d");
  x.fillStyle = "#ffffff"; x.fillRect(0, 0, PHOTO_W, PHOTO_H);
  return c;
}

async function renderLayoutPreviews() {
  await loadFonts();
  const scale = 0.22;
  document.querySelectorAll(".layout-card").forEach((card) => {
    const frames = +card.dataset.frames;
    const set = Array.from({ length: frames }, blankPhoto);
    const c = document.createElement("canvas");
    c.width = Math.round(STRIP.W * scale);
    c.height = Math.round(stripHeight(frames) * scale);
    renderStrip(c.getContext("2d"), { design: "plain", colour: "white", caption: "Booth No. 7", photos: set, scale });
    const url = c.toDataURL("image/jpeg", 0.9);
    card.querySelectorAll("img").forEach((img) => (img.src = url));
  });
}

setLayout(4, 1);
buildOptions();
renderLayoutPreviews();
