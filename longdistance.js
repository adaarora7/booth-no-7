// =====================================================================
// Long-distance booth: you take photos 1-4, send a link, your friend opens
// it and takes photos 5-8. Photos are saved in Supabase Storage (config.js).
//
// Files for one booth, in the "booths" bucket:
//   <booth id>/a1.jpg … a4.jpg   your half   (strip 1)
//   <booth id>/b1.jpg … b4.jpg   friend's half (strip 2)
// The booth is finished once b4.jpg exists (b1-b4 are saved in order).
// =====================================================================

const LD_READY = Boolean(SUPABASE_URL && SUPABASE_ANON_KEY);
let boothId = null;
let ldRetry = null; // what "try again" does on the error screen

// ---------- Saving and loading photos ----------
const ldFileUrl = (path) => `${SUPABASE_URL}/storage/v1/object/${SUPABASE_BUCKET}/${path}`;
const ldPublicUrl = (path) => `${SUPABASE_URL}/storage/v1/object/public/${SUPABASE_BUCKET}/${path}`;

async function ldUpload(path, canvas) {
  const blob = await new Promise((res) => canvas.toBlob(res, "image/jpeg", 0.9));
  const r = await fetch(ldFileUrl(path), {
    method: "POST",
    headers: {
      apikey: SUPABASE_ANON_KEY,
      Authorization: `Bearer ${SUPABASE_ANON_KEY}`,
      "Content-Type": "image/jpeg",
      "x-upsert": "false",
    },
    body: blob,
  });
  if (r.ok) return;
  const msg = await r.text().catch(() => "");
  if (r.status === 409 || /duplicate|already exists/i.test(msg)) return; // saved on an earlier try
  throw new Error(`Saving ${path} failed (${r.status}) ${msg}`);
}

// Returns a 600x450 canvas, or null if that photo isn't saved (yet)
async function ldDownload(path) {
  const r = await fetch(ldPublicUrl(path), { cache: "no-store" });
  if (!r.ok) return null;
  const bmp = await createImageBitmap(await r.blob());
  const c = document.createElement("canvas");
  c.width = PHOTO_W; c.height = PHOTO_H;
  c.getContext("2d").drawImage(bmp, 0, 0, PHOTO_W, PHOTO_H);
  return c;
}

const half = (letter) => [1, 2, 3, 4].map((n) => `${boothId}/${letter}${n}.jpg`);
const loadHalf = (letter) => Promise.all(half(letter).map(ldDownload));
async function saveHalf(letter, canvases) {
  const paths = half(letter);
  for (let k = 0; k < 4; k++) await ldUpload(paths[k], canvases[k]); // in order, so b4 = finished
}

// ---------- The long-distance page ----------
function ldState(name, text) {
  document.querySelectorAll("#ld-screen .ld-state").forEach((el) => (el.hidden = el.dataset.state !== name));
  if (name === "busy") $("ld-busy-title").textContent = text;
  if (name === "error") $("ld-error-msg").textContent = text;
  show("ld");
}
function ldError(text, retry) {
  ldRetry = retry;
  $("ld-retry").hidden = !retry;
  ldState("error", text);
}

const boothLink = () => `${location.origin}${location.pathname}?booth=${boothId}`;
const hostKey = () => `booth7-host-${boothId}`; // remembers which booths you started

function enterBooth() {
  updateUI();
  photos.forEach((_, i) => setThumb(i));
  show("booth");
  startCamera();
}

function leaveLongDistance() {
  mode = "solo";
  boothId = null;
  if (location.search) history.replaceState(null, "", location.pathname);
}

// ---------- You: start a long-distance booth ----------
function startHost() {
  if (!LD_READY) {
    return ldError("the long-distance booth isn't set up yet. follow SETUP.md to connect the photo storage, then try again.", null);
  }
  mode = "host";
  boothId = crypto.randomUUID();
  setLayout(4, 2);
  photos = Array(8).fill(null);
  enterBooth();
}

async function sendHostHalf() {
  if (busy || myIndexes().some((i) => !photos[i])) return;
  session++;
  stopCamera();
  ldState("busy", "sending your half… 💌");
  try {
    await saveHalf("a", photos.slice(0, 4));
    localStorage.setItem(hostKey(), "1");
    history.replaceState(null, "", `?booth=${boothId}`); // reloading brings you back here
    showShare();
  } catch (err) {
    console.error(err);
    ldError("your photos couldn't be sent. check your internet and try again.", sendHostHalf);
  }
}

function showShare() {
  mode = "host";
  $("ld-link").value = boothLink();
  $("ld-share").hidden = !navigator.share;
  $("ld-wait-msg").textContent = "";
  ldState("share");
}

// Has your friend finished? Then load their half and print.
async function checkFriend() {
  const btn = $("ld-check");
  btn.disabled = true;
  $("ld-wait-msg").textContent = "checking…";
  try {
    if (await ldDownload(`${boothId}/b4.jpg`)) return await finishBooth();
    $("ld-wait-msg").textContent = "not yet! they're still posing ♡";
  } catch (err) {
    console.error(err);
    showShare();
    $("ld-wait-msg").textContent = "couldn't check right now, try again in a sec.";
  } finally {
    btn.disabled = false;
  }
}

// Both halves are saved: load all 8 and go print
async function finishBooth() {
  ldState("busy", "printing your strips together… 💌");
  const [a, b] = await Promise.all([loadHalf("a"), loadHalf("b")]);
  if ([...a, ...b].some((p) => !p)) throw new Error("Some photos are missing");
  mode = "done";
  setLayout(4, 2);
  photos = [...a, ...b];
  photos.forEach((_, i) => setThumb(i));
  goCustomise();
}

// ---------- Your friend: open the link ----------
let friendHalf = null;

async function openBoothLink(id) {
  boothId = id;
  ldState("busy", "opening your booth… 💌");
  try {
    if (await ldDownload(`${id}/b4.jpg`)) return await finishBooth(); // both halves done
    if (localStorage.getItem(hostKey())) return showShare();          // your own booth, still waiting
    friendHalf = await loadHalf("a");
    if (friendHalf.some((p) => !p)) {
      return ldError("this booth link doesn't work. ask your friend to send it again.", null);
    }
    showInvite();
  } catch (err) {
    console.error(err);
    ldError("the booth couldn't be opened. check your internet and try again.", () => openBoothLink(id));
  }
}

function showInvite() {
  mode = "guest";
  const box = $("ld-friend-pics");
  box.innerHTML = "";
  friendHalf.forEach((c, k) => {
    const img = document.createElement("img");
    img.src = c.toDataURL("image/jpeg", 0.8);
    img.alt = `Your friend's photo ${k + 1}`;
    box.appendChild(img);
  });
  ldState("invite");
}

function joinBooth() {
  mode = "guest";
  setLayout(4, 2);
  photos = [...friendHalf, null, null, null, null];
  enterBooth();
}

async function sendGuestHalf() {
  if (busy || myIndexes().some((i) => !photos[i])) return;
  session++;
  stopCamera();
  ldState("busy", "sending your half… 💌");
  try {
    await saveHalf("b", photos.slice(4));
    mode = "done";
    goCustomise();
  } catch (err) {
    console.error(err);
    ldError("your photos couldn't be sent. check your internet and try again.", sendGuestHalf);
  }
}

// ---------- Wiring ----------
$("ld-copy").addEventListener("click", async () => {
  const input = $("ld-link");
  try { await navigator.clipboard.writeText(input.value); }
  catch { input.select(); document.execCommand("copy"); }
  $("ld-copy").textContent = "copied ♡";
  setTimeout(() => ($("ld-copy").textContent = "copy"), 1600);
});
$("ld-share").addEventListener("click", () => {
  navigator.share({ title: "Booth No. 7", text: "take the other half of our photo strip 💌", url: boothLink() }).catch(() => {});
});
$("ld-check").addEventListener("click", checkFriend);
$("ld-join").addEventListener("click", () => { ac(); joinBooth(); });
$("ld-retry").addEventListener("click", () => ldRetry?.());
$("ld-back").addEventListener("click", () => {
  leaveLongDistance();
  show("start");
});

// Opened a booth link? Go straight to it.
{
  const id = new URLSearchParams(location.search).get("booth");
  if (id && LD_READY && /^[0-9a-f-]{36}$/.test(id)) openBoothLink(id);
  else if (id) ldError(LD_READY ? "this booth link doesn't work. ask your friend to send it again." : "the long-distance booth isn't set up yet.", null);
}
