/* Page logic: video -> joints (RTMPose-m in WebAssembly) -> review by hand -> angles. Nothing is uploaded. */
(() => {
'use strict';
const $ = id => document.getElementById(id), F = self.Fit;
const MODEL = 'vendor/rtmpose-m-halpe26-fp16.onnx', MODEL_BYTES = 27863647, IW = 192, IH = 256, STEP = 1 / 30, MAXSIDE = 1280;
const SLOWN = 60;                 // pictures for the slow check, spread over the crank circle and the clip
const TAB = ['Top of stroke', 'Pedal forward', 'Bottom of stroke', 'Pedal back'];
const NICE = { Shoulder: 'Shoulder', Elbow: 'Elbow', Wrist: 'Wrist', Hip: 'Hip', Knee: 'Knee', Ankle: 'Ankle', Heel: 'Heel', BigToe: 'Toe' };
const KNEE = { hard: [30, 40], easy: [33, 43] };
/* Aerobar ranges: read off 45 results of a commercial service for one rider, whose advice they reproduce 224 times out of 225.
   Tri Fit reads the hip about 3.5 deg wider at its tightest, 2.4 narrower when open, the back 1 and the elbow 2 higher on the same
   clips, so those ranges are shifted. The knee is not: hand-placed points agree better with the unshifted range. */
const TT_KNEE = [32, 38], TT_RANGES = { knee_flexion: [104, 116], hip_closed: [49, 59], hip_open: [77, 97], back_angle: [16, 26], shoulder_angle: [83, 93], arm_angle: [82, 112] };
const EXTRA = { road: { back_angle: [30, 45] }, comfort: { back_angle: [50, 60] }, tt: TT_RANGES, other: {} };
/* The rider's own profile and earlier fits. The files are private and only looked for on this computer, never on a public site. */
if (/^(127\.0\.0\.1|localhost)$/.test(location.hostname)) fetch('my-profile.json').then(r => r.ok ? r.json() : null).then(async j => { if (!j) return; const p = F.readProfile(j), shots = F.readShots(j);
  if (!localStorage.getItem('trifit.profile') && !localStorage.getItem('trifit.history')) { if (S || history.length || rec || cam) return; for (const q of [...shots, ...F.readSoles(j)]) await Shots.put(q); Object.entries(p).forEach(([k, v]) => v && store.set(k, v)); location.reload(); return; }
  const have = await Shots.ids(), miss = shots.filter(q => !have.includes(q.id) && history.some(h => h.id === q.id)); for (const q of miss) await Shots.put(q); let more = 0; for (const q of p.history) { const h = q.report && history.find(h => h.id === q.id && !h.report); if (h) { h.report = q.report; more++; } } if (more) store.set('history', history); if (miss.length && !$('start').hidden) pose(); }).catch(() => {});
let mine = []; if (/^(127\.0\.0\.1|localhost)$/.test(location.hostname)) fetch('my-fits.json').then(r => r.ok ? r.json() : []).then(j => { if (store.get('profile', null)?.name) return; mine = j; if (S) fillAgainst(); drawMine(); }).catch(() => {});
let S = null;             // current session: {track,size,frames,example,marks,...}
let session = null, stop = false, box0 = null, url = null, sel = 'Hip', tab = 0, history = [], adj = {}, sim = null, slow = 0;
const show = (...ids) => (['start', 'film', 'stick', 'record', 'setup', 'busy', 'review', 'result', 'adjust', 'history', 'past'].forEach(i => { $(i).hidden = !ids.includes(i); }), $('steps').hidden = !STEPS.includes(ids[0]), $('mineBox').hidden = ids[0] !== 'start' || !mine.length);
const STEPS = ['review', 'result', 'adjust'], go = s => { if (!S?.r) return; show(s); for (const b of $('steps').children) b.dataset.step === s ? b.setAttribute('aria-current', 'step') : b.removeAttribute('aria-current'); refresh(); scrollTo(0, 0); };
for (const b of $('steps').children) b.onclick = () => go(b.dataset.step);
const store = { get(k, d) { try { return JSON.parse(localStorage.getItem('trifit.' + k)) ?? d; } catch { return d; } }, set(k, v) { try { localStorage.setItem('trifit.' + k, JSON.stringify(v)); return true; } catch { return false; } } };
const targets = () => aims(S.bike, S.effort, shift);
const aims = (bike, effort, shift) => { const t = { knee_extension: bike === 'tt' && effort === 'hard' ? TT_KNEE : KNEE[effort], ...EXTRA[bike] }, own = store.get('targets.' + bike, {}); const o = {};
  for (const n of F.NAMES) { const v = own[n] || t[n], s = shift(n); o[n] = v ? { lo: v[0] + s, hi: v[1] + s } : null; } return o; };
/* The aerobar ranges were read off automatic points. Stickers sit on slightly different places, so for every angle but the knee with the
   leg longest (whose range comes from studies with stickers) the range moves by the gap between the two sets of points on this clip. */
const shift = n => { const V = S.vals; return V && S.src !== 'auto' && n !== 'knee_extension' ? Math.round(V[S.src][n] - V.auto[n]) : 0; };

/* ---------- video ---------- */
const v = $('video');
function openFile(file) {
  if (!file) return; $('fileErr').textContent = '';
  if (url) URL.revokeObjectURL(url); url = URL.createObjectURL(file); box0 = null;
  v.onloadeddata = async () => { v.onloadeddata = null; if (!v.videoWidth) return bad(); if (!Number.isFinite(v.duration)) { v.currentTime = 1e7; await new Promise(r => { const f = () => { if (Number.isFinite(v.duration)) { v.removeEventListener('durationchange', f); r(); } }; v.addEventListener('durationchange', f); f(); setTimeout(r, 4000); }); if (!Number.isFinite(v.duration)) return bad(); } const d = v.duration; $('from').max = Math.max(0, d - 3); $('from').value = d > 16 ? 4 : 0; v.currentTime = +$('from').value; show('setup'); drawPick(); scrollTo(0, 0); };
  v.onerror = bad; v.src = url; v.load(); S = { name: file.name.replace(/\.\w+$/, '') };
  $('keepClip').hidden = !file.fresh; if (file.fresh) { $('keepClip').href = url; $('keepClip').download = file.name; }
}
function bad() { show('start', 'film', ...(history.length ? ['history'] : [])); $('fileErr').textContent = 'This browser can\'t play that video. iPhone and GoPro clips are often HEVC: open the page in Safari or Chrome on a recent phone or Mac, or export the clip as H.264 (on iPhone: Settings, Camera, Formats, Most Compatible).'; }
$('file').onchange = e => { openFile(e.target.files[0]); e.target.value = ''; };
addEventListener('dragover', e => e.preventDefault());
addEventListener('drop', e => { e.preventDefault(); openFile([...e.dataTransfer.files].find(f => f.type.startsWith('video') || /\.(mov|mp4|m4v|webm)$/i.test(f.name))); });
$('useNow').onclick = () => { $('from').value = Math.round(v.currentTime * 10) / 10; };

/* optional rider box, drawn over the video */
const pick = $('pick'); let pd = null;
const vmap = () => { const r = pick.getBoundingClientRect(), k = Math.min(r.width / v.videoWidth, r.height / v.videoHeight); return { r, k, ox: (r.width - v.videoWidth * k) / 2, oy: (r.height - v.videoHeight * k) / 2 }; };
function drawPick() { const m = vmap(); pick.width = m.r.width; pick.height = m.r.height; if (!box0) return; const x = pick.getContext('2d'); x.strokeStyle = '#ff5a63'; x.lineWidth = 3; x.strokeRect(box0.x * m.k + m.ox, box0.y * m.k + m.oy, box0.w * m.k, box0.h * m.k); }
$('boxBtn').onclick = () => { v.pause(); pick.classList.add('on'); $('boxBtn').textContent = 'Drag a box around the rider on the picture'; };
const pv = e => { const m = vmap(); return [(e.clientX - m.r.left - m.ox) / m.k, (e.clientY - m.r.top - m.oy) / m.k]; };
pick.onpointerdown = e => { pd = pv(e); pick.setPointerCapture(e.pointerId); };
pick.onpointermove = e => { if (!pd) return; const q = pv(e); box0 = { x: Math.min(pd[0], q[0]), y: Math.min(pd[1], q[1]), w: Math.abs(q[0] - pd[0]), h: Math.abs(q[1] - pd[1]) }; drawPick(); };
pick.onpointerup = () => { pd = null; pick.classList.remove('on'); if (box0 && box0.w < 40) box0 = null; drawPick(); $('boxBtn').textContent = box0 ? 'Box set. Draw it again' : 'Someone else in view? Draw a box around the rider'; };
addEventListener('resize', () => { if (!$('setup').hidden) drawPick(); if (!$('review').hidden) drawMark(); if (!$('result').hidden) { drawTrace(); drawGhost(); } });

/* ---------- pose model ---------- */
function progress(title, part, text) { $('busyT').textContent = title; $('barI').style.width = Math.round(part * 100) + '%'; $('busyP').textContent = text; }
async function loadModel() {
  if (session) return session;
  progress('Loading the joint finder', 0, 'Only needed the first time.');
  const all = MODEL_BYTES + Shared.RUNTIME[1], tell = n => progress('Loading the joint finder', n / all * .9, `${(n / 1e6).toFixed(1)} of ${(all / 1e6).toFixed(1)} MB`);
  const buf = await Shared.grab(MODEL, MODEL_BYTES, tell); ort.env.wasm.wasmBinary ||= await Shared.grab(...Shared.RUNTIME, n => tell(MODEL_BYTES + n));
  ort.env.wasm.wasmPaths = new URL('vendor/', document.baseURI).href; ort.env.wasm.proxy = true;
  ort.env.wasm.numThreads = Shared.threads();
  progress('Starting the joint finder', .95, 'This can take a few seconds on a phone.');
  return session = await ort.InferenceSession.create(buf, { executionProviders: ['wasm'], graphOptimizationLevel: 'all' });
}
const crop = document.createElement('canvas'); crop.width = IW; crop.height = IH; const cx = crop.getContext('2d', { willReadFrequently: true });
const fullBox = (w, h) => ({ cx: w / 2, cy: h / 2, h: Math.max(h, w * 4 / 3) });
function boxAround(p, c) {
  let q = p.filter((_, i) => c[i] > .3); if (q.length < 6) q = p;
  const xs = q.map(a => a[0]), ys = q.map(a => a[1]), x0 = Math.min(...xs), x1 = Math.max(...xs), y0 = Math.min(...ys), y1 = Math.max(...ys);
  return { cx: (x0 + x1) / 2, cy: (y0 + y1) / 2, h: Math.max((y1 - y0) * 1.25, (x1 - x0) * 1.25 * 4 / 3, 40) };
}
function infer(src, b) {                       // draws the crop now, resolves later: the video may move on meanwhile
  const k = IH / b.h; cx.setTransform(1, 0, 0, 1, 0, 0); cx.fillStyle = '#000'; cx.fillRect(0, 0, IW, IH);
  cx.setTransform(k, 0, 0, k, IW / 2 - k * b.cx, IH / 2 - k * b.cy); cx.drawImage(src, 0, 0);
  const d = cx.getImageData(0, 0, IW, IH).data, n = IW * IH, x = new Float32Array(3 * n);
  for (let i = 0; i < n; i++) { x[i] = (d[4 * i] - 123.675) / 58.395; x[n + i] = (d[4 * i + 1] - 116.28) / 57.12; x[2 * n + i] = (d[4 * i + 2] - 103.53) / 57.375; }
  return session.run({ input: new ort.Tensor('float32', x, [1, 3, IH, IW]) }).then(o => {
    const P = [], C = [], sx = o.simcc_x, sy = o.simcc_y, wx = sx.dims[2], wy = sy.dims[2];
    const top = (a, off, w) => { let m = -1e9, j = 0; for (let i = 0; i < w; i++) if (a[off + i] > m) { m = a[off + i]; j = i; } return [j / 2, m]; };
    for (let q = 0; q < sx.dims[1]; q++) { const [X, a] = top(sx.data, q * wx, wx), [Y, c] = top(sy.data, q * wy, wy); P.push([(X - IW / 2) / k + b.cx, (Y - IH / 2) / k + b.cy]); C.push(Math.min(a, c)); }
    return { P, C };
  });
}
const visible = () => document.hidden ? new Promise(r => { const f = () => { if (!document.hidden) { document.removeEventListener('visibilitychange', f); r(); } }; document.addEventListener('visibilitychange', f); }) : null;
/* Seek and return the time stamp of the picture really shown. Phones record at a varying rate, so the time asked for is
   never trusted: every joint is stored with the stamp and the picture it was read from. */
async function seek(t) {
  await visible(); let mt = null;
  const seen = v.requestVideoFrameCallback ? new Promise(r => v.requestVideoFrameCallback((_, m) => { mt = m.mediaTime; r(); })) : null;
  await new Promise(r => { v.addEventListener('seeked', r, { once: true }); v.currentTime = t; });
  if (seen) await Promise.race([seen, new Promise(r => setTimeout(r, 250))]);
  return seen ? mt : v.currentTime;
}
async function trackVideo(from, len) {
  await loadModel(); v.pause();
  const w = v.videoWidth, h = v.videoHeight, k = Math.min(1, ($('stickOn').checked ? 1920 : MAXSIDE) / Math.max(w, h)), fc = document.createElement('canvas'); fc.width = Math.round(w * k); fc.height = Math.round(h * k);
  const fx = fc.getContext('2d'), lv = $('live'), lx = lv.getContext('2d'); lv.width = 480; lv.height = Math.round(480 * h / w);
  const start = box0 ? { cx: box0.x + box0.w / 2, cy: box0.y + box0.h / 2, h: Math.max(box0.h, box0.w * 4 / 3) } : fullBox(w, h);
  const end = Math.min(v.duration - .05, from + len), total = Math.floor((end - from) / STEP), t = [], P = [], C = [], jobs = [];
  let mt = await seek(from + .001), b = start, last = -1, lost = 0; const t0 = performance.now();
  for (let i = 0; i < 3; i++) { const r = await infer(v, b); b = boxAround(r.P, r.C); }     // home in on the rider
  for (let i = 0; i <= total; i++) {
    if (stop) return null;
    if (mt === null || mt <= last) { mt = await seek(from + .001 + (i + 1) * STEP); continue; }
    last = mt; fx.drawImage(v, 0, 0, fc.width, fc.height); jobs.push(new Promise(r => fc.toBlob(r, 'image/jpeg', .82)));
    const run = infer(v, b), at = mt, next = i < total ? seek(from + .001 + (i + 1) * STEP) : null;
    if (i % 5 === 0) lx.drawImage(fc, 0, 0, lv.width, lv.height);
    const r = await run; t.push(at); P.push(r.P.map(p => [p[0] * k, p[1] * k])); C.push(r.C);
    if (i % 5 === 0) { lx.fillStyle = '#ff3b47'; r.P.forEach((p, q) => { if (q > 4 && r.C[q] > .4) { lx.beginPath(); lx.arc(p[0] / w * lv.width, p[1] / h * lv.height, 4, 0, 7); lx.fill(); } }); }
    lost = F.mean(r.C) < .3 ? lost + 1 : 0; b = lost > 3 ? start : boxAround(r.P, r.C);
    const spent = (performance.now() - t0) / 1000, left = Math.round(spent / (i + 1) * (total - i));
    progress('Finding your joints', (i + 1) / (total + 1), `Picture ${i + 1} of ${total + 1}` + (i > 15 ? `, about ${left} s left` : '') + '. Keep this page in front.');
    if (next) mt = await next;
  }
  return { track: { t, P, C }, size: { w: fc.width, h: fc.height }, frames: await Promise.all(jobs), took: (performance.now() - t0) / 1000 };
}
$('opts').onsubmit = async e => {
  e.preventDefault(); stop = false; const from = Math.max(0, Math.min(+$('from').value || 0, v.duration - 2)), len = +$('len').value;
  store.set('prefs', { bike: $('bike').value, effort: $('effort').value, crank: $('crank').value, len: $('len').value });
  show('busy'); scrollTo(0, 0);
  try { const r = await trackVideo(from, len); if (!r) return show('setup'); begin({ ...r, name: S.name, note: $('note').value.trim(), bike: $('bike').value, effort: $('effort').value, crank: +$('crank').value }); if ($('stickOn').checked) startStickers(); }
  catch (err) { console.error(err); show('setup'); alertLine(err.message === 'download' || /fetch/i.test(err.message) ? 'The joint finder did not download. Check your connection and try again.' : 'Something went wrong while reading the video. Try a shorter piece, or another browser.'); }
};
function alertLine(t) { let p = $('setupErr'); if (!p) { p = document.createElement('p'); p.id = 'setupErr'; p.className = 'outside'; p.setAttribute('role', 'alert'); $('opts').append(p); } p.textContent = t; }
$('cancel').onclick = () => { stop = true; };

/* ---------- a session ---------- */
const cache = new Map();
function begin(s) {
  S = { ...s, nth: 0, side: null, level: null, bb: null, pd: null, bbOn: false, whole: false, guide: null, guided: null, edits: [], reviewed: false, src: 'auto', tracks: { auto: s.track }, vals: null, stick: null, slow: null, date: Date.now() }; cache.clear(); tab = 0; sel = 'Hip';
  if ($('setupErr')) $('setupErr').textContent = '';
  try { pickFrames(); } catch (err) { show('setup'); return alertLine('Fewer than three clear pedal strokes in this piece. Pick a part where you pedal steadily, or draw a box around the rider.'); }
  adj = {}; $('keep').checked = true; buildSliders(); fillAgainst(); $('against').value = !S.example && [...history, ...mine].filter(h => h.id < S.date && (!h.bike || h.bike === S.bike)).sort((a, b) => b.id - a.id)[0]?.id || '';     // the last fit on this kind of bike
  $('save').hidden = !!S.example; $('again').textContent = S.example ? 'Use my own video' : 'New video'; $('again').className = S.example ? 'main' : ''; delete $('again').dataset.sure; $('saved').textContent = ''; unsaved = !S.example; go(S.example ? 'result' : 'review');
}
const level = () => S.level ? Math.atan2(S.level[0][1] - S.level[1][1], S.level[1][0] - S.level[0][0]) * 180 / Math.PI : 0;
function compute(withMarks = true) {
  const o = { side: S.side, reviewed: S.reviewed, whole: S.whole, spread: withMarks && S.guided ? { knee_extension: S.guided.spread } : null }; let r = F.analyse(S.track, o); const roll = level() * r.face;
  return F.analyse(S.track, { ...o, roll, marks: withMarks && S.marks ? S.marks : null });
}
function pickFrames() { S.r = compute(false); S.key = F.keyframes(S.r, S.nth); S.marks = { frames: S.key.map(k => ({ phase: k.phase, d: {} })) }; S.edits = []; S.guide = S.guided = null; S.seen = []; }
const moved = () => S.marks.frames.reduce((n, f) => n + Object.keys(f.d).length, 0);
function refresh() {
  S.r = compute(); readAll(); drawSources(); drawHold(); $('guide').hidden = !S.guide; $('tools').hidden = !!S.guide; drawTabs(); drawMark(); drawResult();
  $('undo').hidden = $('undo').disabled = !S.edits.length; $('clear').hidden = $('clear').disabled = !moved(); $('same').hidden = $('same').disabled = !S.marks.frames[tab].d[sel];
  const own = !S.example && S.src === 'auto' && store.get('own.m', null); $('own').hidden = !own || moved() > 0; if (own) $('own').textContent = `Start from my corrections of ${new Date(own.date).toLocaleDateString()}`; $('bb').setAttribute('aria-pressed', !!S.bbOn);
  $('picN').textContent = `Picture ${tab + 1} of 4: ${TAB[tab].toLowerCase()}`; $('ok').textContent = S.reviewed ? 'See my results' : unseen() < 0 ? 'Looks right, see my results' : 'Looks right, next picture'; $('level').setAttribute('aria-pressed', !!S.levelOn);
  $('gDone').textContent = guideSay(); $('gStart').textContent = S.guided ? 'Do the knee check again' : 'Check the knee in nine taps'; $('revState').textContent = (moved() ? `${moved()} point${moved() > 1 ? 's' : ''} moved by hand; the angles use them.` : S.reviewed ? 'Points confirmed by you.' : '') + (S.level ? ` Picture levelled by ${level().toFixed(1)}°.` : '') + (S.bb ? ` Crank axle marked${S.pd?.set ? ', and the pedal sets the millimetres' : ''}.` : '');
}
function drawHold() {
  const q = S.r.hold, n = q.runs.length, big = { back_angle: ['back', 'higher', 'lower'], shoulder_angle: ['shoulder angle', 'wider', 'tighter'], arm_angle: ['elbow', 'straighter', 'more bent'] }; $('hold').hidden = !n; if (!n) return;
  const what = r => { const [k, d] = Object.entries(r.change).sort((a, b) => Math.abs(b[1]) / F.HOLD[b[0]] - Math.abs(a[1]) / F.HOLD[a[0]])[0], w = big[k]; return `from ${r.from.toFixed(1)} to ${r.to.toFixed(1)} s (${w[0]} ${Math.abs(Math.round(d))}° ${d > 0 ? w[1] : w[2]})`; };
  $('holdSay').textContent = q.split ? 'Your position kept changing in this piece, so there is no single position to measure. Choose a part where you hold still, or film again.'
    : `Your position changed ${q.runs.map(what).join(' and ')}. ` + (S.whole ? 'Those strokes are counted, so your angles mix two positions.' : `The angles leave those strokes out and use the other ${S.r.strokes}.`);
  $('whole').hidden = q.split; $('whole').textContent = S.whole ? 'Leave those strokes out' : 'Count those strokes too'; $('part').hidden = !!S.example;
}
function drawTabs() {
  $('tabs').replaceChildren(...TAB.map((n, i) => btn(n + (Object.keys(S.marks.frames[i].d).length ? ' •' : ''), i === tab, () => { if (!S.seen.includes(tab)) S.seen.push(tab); tab = i; refresh(); }))); [...$('tabs').children].forEach((b, i) => b.classList.toggle('seen', S.reviewed || S.seen.includes(i)));
  $('joints').replaceChildren(...F.MOVABLE.map(j => btn(NICE[j] + (S.marks.frames[tab].d[j] ? ' •' : ''), j === sel, () => { sel = j; refresh(); $('mark').focus({ preventScroll: true }); })));
}
function btn(text, on, f) { const b = document.createElement('button'); b.type = 'button'; b.textContent = text; b.setAttribute('aria-pressed', on); b.onclick = f; return b; }

/* pictures */
async function image(i) {
  if (cache.has(i)) return cache.get(i);
  let im; if (S.example) { im = document.createElement('canvas'); im.width = S.size.w; im.height = S.size.h; drawBike(im.getContext('2d'), S.track.P[i], S.scene); }
  else im = await createImageBitmap(S.frames[i]);
  cache.set(i, im); return im;
}
function view(kf) {                              // crop to the rider, same box for all four pictures
  const pts = S.key.flatMap(k => F.JOINTS.map(j => S.r.auto[j][k.i])), xs = pts.map(p => p[0]), ys = pts.map(p => p[1]), m = .16 * (Math.max(...ys) - Math.min(...ys));
  const x0 = Math.max(0, Math.min(...xs) - m), y0 = Math.max(0, Math.min(...ys) - m), x1 = Math.min(S.size.w, Math.max(...xs) + m), y1 = Math.min(S.size.h, Math.max(...ys) + m);
  return { x: x0, y: y0, w: x1 - x0, h: y1 - y0 };
}
const point = (j, f = tab) => { const p = S.r.auto[j][S.key[f].i], d = S.marks.frames[f].d[j] || [0, 0]; return [p[0] + d[0], p[1] + d[1]]; };
function skeleton(x, f, k, tr, big) {
  const q = j => { const p = F.MOVABLE.includes(j) ? point(j, f) : S.r.auto[j][S.key[f].i]; return tr(p); };
  for (const [w, c] of [[7 * k, 'rgba(0,0,0,.55)'], [3 * k, '#ffd94a']]) for (const ch of [['Shoulder', 'Hip', 'Knee', 'Ankle'], ['Ankle', 'Heel', 'BigToe'], ['Shoulder', 'Elbow', 'Wrist']]) { x.beginPath(); ch.forEach((j, i) => x[i ? 'lineTo' : 'moveTo'](...q(j))); x.lineWidth = w; x.strokeStyle = c; x.lineJoin = 'round'; x.stroke(); }
  for (const j of F.MOVABLE) { const p = q(j), on = big && j === sel, hand = S.marks.frames[f].d[j];
    if (hand) { const a = tr(S.r.auto[j][S.key[f].i]); x.beginPath(); x.arc(...a, 4 * k, 0, 7); x.lineWidth = 2 * k; x.strokeStyle = '#ff3b47'; x.stroke(); }
    x.beginPath(); x.arc(...p, (on ? 9 : 6) * k, 0, 7); x.fillStyle = hand ? '#28c8ff' : '#ff3b47'; x.fill(); x.lineWidth = (on ? 3 : 1.5) * k; x.strokeStyle = '#fff'; x.stroke(); }
}
let V = null;
async function drawMark() {
  if (S.guide) return drawGuide();
  const c = $('mark'), f = tab, im = await image(S.key[f].i); if (f !== tab || S.guide) return;
  const dpr = Math.min(2, devicePixelRatio || 1), bw = c.parentElement.clientWidth, b = view(), maxH = innerHeight * .8, cw = Math.min(bw, maxH * b.w / b.h), k = cw * dpr / b.w;
  c.style.width = cw + 'px'; c.width = Math.round(cw * dpr); c.height = Math.round(b.h * k); V = { b, k, dpr, im };
  const x = c.getContext('2d'), tr = p => [(p[0] - b.x) * k, (p[1] - b.y) * k];
  x.drawImage(im, b.x, b.y, b.w, b.h, 0, 0, c.width, c.height); skeleton(x, f, dpr, tr, true);
  for (const [m, R] of [[S.bb, 11 * dpr], [S.pd && S.pd.tab === f ? S.pd.at : null, 7 * dpr]]) if (m) { const [a, d] = tr(m); x.beginPath(); x.arc(a, d, R, 0, 7); x.moveTo(a - 1.6 * R, d); x.lineTo(a + 1.6 * R, d); x.moveTo(a, d - 1.6 * R); x.lineTo(a, d + 1.6 * R); x.lineWidth = (S.bbOn ? 3 : 2) * dpr; x.strokeStyle = '#28ffb0'; x.stroke(); }
  if (S.levelOn) { const [p, q] = S.level.map(tr); x.beginPath(); x.moveTo(...p); x.lineTo(...q); x.lineWidth = 3 * dpr; x.strokeStyle = '#28ffb0'; x.stroke(); for (const a of [p, q]) { x.beginPath(); x.arc(...a, 10 * dpr, 0, 7); x.lineWidth = 3 * dpr; x.stroke(); } }
}
const mk = $('mark'); let drag = null;
const at = e => { const r = mk.getBoundingClientRect(); return [(e.clientX - r.left) * V.dpr / V.k + V.b.x, (e.clientY - r.top) * V.dpr / V.k + V.b.y]; };
const snap = () => { S.edits.push(JSON.stringify({ m: S.marks, l: S.level, b: S.bb, p: S.pd, k: S.key, g: S.guided })); if (S.edits.length > 100) S.edits.shift(); };
mk.onpointerdown = e => {
  const p = at(e), near = a => Math.hypot(a[0] - p[0], a[1] - p[1]) * V.k / V.dpr; e.preventDefault(); mk.focus({ preventScroll: true });
  if (S.guide) { const c = S.guide.taps[S.guide.n], off = c && near(c) < 30 ? [c[0] - p[0], c[1] - p[1]] : [0, 0]; drag = { guide: 1, off }; mk.setPointerCapture(e.pointerId); return tapAt([p[0] + off[0], p[1] + off[1]], true); }
  if (S.bbOn) { const q = S.pd.tab === tab && near(S.pd.at) < near(S.bb) ? S.pd.at : S.bb; if (near(q) < 40) { snap(); drag = { bb: q === S.bb ? 1 : 2, off: [q[0] - p[0], q[1] - p[1]] }; } }
  else if (S.levelOn) { const i = near(S.level[0]) < near(S.level[1]) ? 0 : 1; if (near(S.level[i]) < 40) { snap(); drag = { lv: i, off: [S.level[i][0] - p[0], S.level[i][1] - p[1]] }; } }
  else { const j = F.MOVABLE.map(n => [near(point(n)), n]).sort((a, b) => a[0] - b[0])[0]; if (j[0] < 34) { sel = j[1]; const a = point(sel); snap(); drag = { off: [a[0] - p[0], a[1] - p[1]], from: a }; } }
  if (drag) { mk.setPointerCapture(e.pointerId); drawTabs(); lens(p); }
};
function place(j, p) { const a = S.r.auto[j][S.key[tab].i], d = [p[0] - a[0], p[1] - a[1]]; if (Math.hypot(...d) < 1) delete S.marks.frames[tab].d[j]; else S.marks.frames[tab].d[j] = d; }
mk.onpointermove = e => { if (!drag) return; const p = at(e), q = [p[0] + drag.off[0], p[1] + drag.off[1]]; drag.did = true; if (drag.guide) return tapAt(q, true); if (drag.bb === 1) S.bb = q; else if (drag.bb) S.pd = { tab, at: q, set: true }; else if ('lv' in drag) S.level[drag.lv] = q; else place(sel, q); drawMark(); lens(q); };
mk.onpointerup = mk.onpointercancel = () => { if (!drag) return; if (drag.guide) { drag = null; $('loupe').hidden = true; return; } if (!drag.did) S.edits.pop(); drag = null; $('loupe').hidden = true; refresh(); };
mk.onkeydown = e => { if (S.guide && e.key === 'Enter' && S.guide.taps[S.guide.n]) { e.preventDefault(); return $('gNext').click(); } const d = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[e.key]; if (!d) return; e.preventDefault(); const s = e.shiftKey ? 6 : 1.5; if (S.guide) { const b = V.b, c = S.guide.taps[S.guide.n] || [b.x + b.w / 2, b.y + b.h / 2]; return tapAt([c[0] + d[0] * s, c[1] + d[1] * s]); } snap(); if (S.bbOn) { S.bb = [S.bb[0] + d[0] * s, S.bb[1] + d[1] * s]; return refresh(); } const p = point(sel); place(sel, [p[0] + d[0] * s, p[1] + d[1] * s]); refresh(); };
function lens(p) { const l = $('loupe'), x = l.getContext('2d'), s = Math.max(20, V.b.h * .07); l.hidden = false; l.classList.toggle('r', p[0] < V.b.x + V.b.w / 2 && p[1] < V.b.y + V.b.h / 2);
  x.fillStyle = '#000'; x.fillRect(0, 0, 180, 180); x.drawImage(V.im, p[0] - s, p[1] - s, 2 * s, 2 * s, 0, 0, 180, 180); x.strokeStyle = '#ff3b47'; x.lineWidth = 2; x.beginPath(); x.moveTo(90, 60); x.lineTo(90, 120); x.moveTo(60, 90); x.lineTo(120, 90); x.stroke(); }
const unseen = () => [1, 2, 3].map(k => (tab + k) % 4).find(k => !S.seen.includes(k)) ?? -1;
$('ok').onclick = () => { if (!S.seen.includes(tab)) S.seen.push(tab); const n = unseen(); if (!S.reviewed && n >= 0) { tab = n; return refresh(); } S.reviewed = true; S.bbOn = S.levelOn = false; if (moved() && !S.example && S.src === 'auto') store.set('own.m', { date: Date.now(), ...F.keepMarks(S.r, S.marks) }); go('result'); };
$('undo').onclick = () => { const o = JSON.parse(S.edits.pop()); S.marks = o.m; S.level = o.l; S.bb = o.b; S.pd = o.p; S.key = o.k; S.guided = o.g; if (!S.level) S.levelOn = false; if (!S.bb) S.bbOn = false; refresh(); };
$('same').onclick = () => { const d = S.marks.frames[tab].d[sel]; if (!d) return; snap(); S.marks.frames.forEach(f => { f.d[sel] = [...d]; }); refresh(); };
$('own').onclick = () => { const own = store.get('own.m', null); if (!own) return; snap(); S.marks.frames.forEach(f => { f.d = F.useMarks(S.r, own, f.phase); }); S.guided = null; S.reviewed = false; refresh(); $('revState').textContent = 'Your earlier corrections are filled in. Check each picture and move what is still off.'; };
$('bb').onclick = () => { S.bbOn = !S.bbOn; S.levelOn = false; if (S.bbOn && !S.bb) { snap(); const x = S.r.auto.BigToe.map(p => p[0]), y = S.r.auto.BigToe.map(p => p[1]); S.bb = [(Math.min(...x) + Math.max(...x)) / 2, (Math.min(...y) + Math.max(...y)) / 2]; }
  if (S.bbOn && !S.pd?.set) { const h = point('Heel'), t = point('BigToe'); S.pd = { tab, at: [h[0] + .7 * (t[0] - h[0]), h[1] + .7 * (t[1] - h[1]) + .15 * Math.hypot(t[0] - h[0], t[1] - h[1])], set: false }; } refresh();
  if (S.bbOn) $('revState').textContent = 'Drag the large green cross onto the centre of the crank axle and the small one onto the pedal axle. Both start at a rough guess. Then press the button again.'; };
$('clear').onclick = () => { snap(); S.marks.frames.forEach(f => { f.d = {}; }); S.guided = null; S.reviewed = false; refresh(); };
$('other').onclick = () => { if (moved() && !$('other').dataset.sure) { $('other').dataset.sure = 1; $('revState').textContent = 'That clears your corrections. Press again to go on.'; return; } delete $('other').dataset.sure; S.nth++; S.reviewed = false; pickFrames(); refresh(); };
$('swap').onclick = () => { S.side = S.r.side === 'L' ? 'R' : 'L'; S.reviewed = false; try { pickFrames(); } catch { S.side = null; pickFrames(); } refresh(); };
$('level').onclick = () => { S.levelOn = !S.levelOn; S.bbOn = false; if (S.levelOn && !S.level) { const b = view(); S.level = [[b.x + b.w * .2, b.y + b.h * .9], [b.x + b.w * .8, b.y + b.h * .9]]; } refresh();
  if (S.levelOn) $('revState').textContent = 'Drag the two ends of the green line onto something you know is level, such as the floor edge or both wheel hubs. Then press the button again.'; };

/* ---------- guided knee check: hip, knee, ankle in three pictures with the leg longest ---------- */
const GJ = ['Hip', 'Knee', 'Ankle'], GT = { Hip: 'Tap the bony bump at the side of your hip. It is the spot that moves least while you pedal.', Knee: 'Tap the bony bump on the outside of your knee, just above the joint crease. Not the kneecap.', Ankle: 'Tap the bony bump on the outside of your ankle.' };
$('gStart').onclick = () => { S.bbOn = S.levelOn = false; const pics = F.kneePictures(S.r); if (!pics.length) return void ($('gDone').textContent = 'Too few steady strokes for this check. Move the points by hand below.'); S.guide = { pics, n: 0, taps: [], steps: pics.flatMap(i => GJ.map(j => ({ i, j }))) }; refresh(); mk.focus({ preventScroll: true }); mk.scrollIntoView({ block: 'nearest' }); };
$('gStop').onclick = () => { S.guide = null; $('loupe').hidden = true; refresh(); };
$('gBack').onclick = () => { if (!S.guide.n) return $('gStop').click(); S.guide.n--; drawGuide(); };
$('gSkip').onclick = () => { const g = S.guide; g.taps[g.n] = null; g.found[g.n] = null; g.n + 1 < g.steps.length ? (g.n++, drawGuide()) : findStickers(); };
$('gNext').onclick = () => { const g = S.guide; if (!g?.taps[g.n] || (g.stick && !g.found[g.n])) return; if (g.n + 1 < g.steps.length) { g.n++; mk.focus({ preventScroll: true }); return drawGuide(); } if (g.stick) return findStickers();
  const taps = g.pics.map((i, q) => ({ i, ...Object.fromEntries(GJ.map((j, k) => [j, g.taps[q * 3 + k]])) })), stuck = $('stuck').checked, K = F.kneeMarks(S.r, taps, stuck ? 1 : F.TRUST);
  snap(); S.guide = null; S.key[2] = { i: g.pics[g.pics.length >> 1], want: 180, phase: K.phase }; const f = S.marks.frames[2]; f.phase = K.phase; Object.assign(f.d, K.d); S.guided = { range: K.range, spread: K.spread, gap: K.gap, stuck, taps }; tab = 2; sel = 'Knee'; refresh(); };
function tapAt(p, look) { const g = S.guide; g.taps[g.n] = p; if (g.stick) g.found[g.n] = learn(p); drawGuide(); if (look) lens(p); }
async function drawGuide() {
  const g = S.guide, n = g.n, q = Math.floor(n / 3), { i, j } = g.steps[n], im = await image(i); if (S.guide !== g || g.n !== n) return;
  const c = $('mark'), A = S.r.auto, a = A[j][i], T = F.median(A.Hip.map((h, k) => Math.hypot(h[0] - A.Knee[k][0], h[1] - A.Knee[k][1]))), s = [[.16, -.1], [-.14, .12], [.05, .17]][q % 3];   // off centre and different each time: the middle of the picture is no hint
  const w = Math.min(S.size.w, T * 1.7), h = Math.min(S.size.h, T * 1.35), b = { x: Math.max(0, Math.min(S.size.w - w, a[0] - w / 2 + s[0] * T)), y: Math.max(0, Math.min(S.size.h - h, a[1] - h / 2 + s[1] * T)), w, h };
  const dpr = Math.min(2, devicePixelRatio || 1), cw = Math.min(c.parentElement.clientWidth, innerHeight * .7 * w / h), k = cw * dpr / w; c.style.width = cw + 'px'; c.width = Math.round(cw * dpr); c.height = Math.round(h * k); V = { b, k, dpr, im };
  const x = c.getContext('2d'); x.drawImage(im, b.x, b.y, w, h, 0, 0, c.width, c.height); const f = g.stick && g.found[n], p = f ? [f.x, f.y] : g.taps[n];
  if (p) { const X = (p[0] - b.x) * k, Y = (p[1] - b.y) * k, R = 13 * dpr; for (const [l, col] of [[5, '#000'], [2.5, '#28c8ff']]) { x.lineWidth = l * dpr; x.strokeStyle = col; x.beginPath(); x.arc(X, Y, R, 0, 7); for (const [u, v] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { x.moveTo(X + u * R * .35, Y + v * R * .35); x.lineTo(X + u * R * 1.7, Y + v * R * 1.7); } x.stroke(); } }
  const last = n === g.steps.length - 1; $('gSkip').hidden = !g.stick; $('gHint').hidden = $('stuckL').hidden = !!g.stick; $('gNext').textContent = last ? 'Finish' : 'Next';
  if (g.stick) { $('gStep').textContent = `Sticker ${n + 1} of ${g.steps.length}: ${NICE[j].toLowerCase()}`; $('gNext').disabled = !f; $('gText').textContent = f ? 'Got it. The cross is on the centre of the sticker. If it is on something else, tap again.' : p ? 'No sticker that stands out here. Tap its centre again, or skip this one.' : `Tap the sticker on your ${SPOT[j]}.${n > 2 ? ' No sticker there? Skip it.' : ''}`; $('gBack').disabled = !n; return; }
  $('gStep').textContent = `Picture ${q + 1} of ${g.pics.length}: ${NICE[j].toLowerCase()}`; $('gText').textContent = GT[j]; $('gNext').disabled = !p; $('gBack').disabled = !n;
}
function guideSay() { const g = S.guided; if (!g) return ''; const now = S.r.metrics.knee_extension;
  return `Knee at the bottom of the stroke: ${Math.round(now.auto)}° automatic, ${Math.round(now.auto + g.gap)}° from your taps alone, ${Math.round(now.value)}° used. ` + (g.stuck ? 'Your taps count in full because you had stickers on. ' : `The app uses the middle, because neither is certain. `) + (!g.stuck && Math.abs(g.gap) > 6 ? `You and the joint finder are ${Math.round(Math.abs(g.gap))}° apart, so the ± is wider. Stickers on the bony points would settle it. ` : '') + (g.range > 6 ? `Your three pictures disagree by ${Math.round(g.range)}°, so the ± is wider. Do the check again before you trust it.` : `Your three pictures agree within ${Math.max(1, Math.ceil(g.range))}°.`); }

/* ---------- where the points come from: automatic, Sapiens2 on this Mac, stickers ---------- */
const SRC = { auto: 'Automatic', sapiens: 'Slow check', stickers: 'Stickers' }, SPOT = { Hip: 'hip', Knee: 'knee', Ankle: 'ankle', Shoulder: 'shoulder', Elbow: 'elbow', Wrist: 'wrist' };
let slowReady = false; if (/^(127\.0\.0\.1|localhost)$/.test(location.hostname)) fetch('sapiens').then(r => r.ok ? r.json() : {}).then(j => { slowReady = !!j.ready; if (S?.r) refresh(); }).catch(() => {});
function readAll() { S.vals = {}; for (const [k, t] of Object.entries(S.tracks)) try { const r = F.analyse(t, { side: S.r.side, whole: S.whole, roll: S.r.roll }); S.vals[k] = Object.fromEntries(F.NAMES.map(n => [n, r.metrics[n].value])); } catch { S.vals[k] = null; } if (!S.vals.auto || !S.vals[S.src]) S.vals = null; }
function drawSources() {
  const ks = Object.keys(S.tracks).filter(k => S.vals?.[k]), many = ks.length > 1; $('slow').hidden = !slowReady || !!S.example || !!S.tracks.sapiens; $('findStick').hidden = !!S.example; $('findStick').textContent = S.tracks.stickers ? 'Find the stickers again' : 'I have stickers on: find them';
  $('srcBox').hidden = !many; if (!many) return; $('acc').open = true;
  $('srcPick').replaceChildren(...ks.map(k => btn(SRC[k], k === S.src, () => useSource(k))));
  $('srcT').tHead.rows[0].replaceChildren(el('th', 'Before hand corrections'), ...ks.map(k => el('th', SRC[k]))); $('srcT').tBodies[0].replaceChildren(...F.NAMES.map(n => { const tr = el('tr'); tr.append(el('td', F.METRICS[n].label), ...ks.map(k => { const d = S.vals[k][n] - S.vals.auto[n], c = el('td', Math.round(S.vals[k][n]) + '°', k === S.src ? 'inside' : ''); if (k !== 'auto' && Math.abs(d) >= .5) c.append(el('small', signed(d) + '°')); return c; })); return tr; }));
  const k = 'knee_extension', V = S.vals, say = []; if (S.stick) say.push(S.stick); if (S.slow) say.push(S.slow);
  if (V.stickers && V.sapiens) { const a = Math.abs(V.auto[k] - V.stickers[k]), b = Math.abs(V.sapiens[k] - V.stickers[k]); say.push(`Against your stickers, the knee at the bottom of the stroke is ${a.toFixed(1)}° off for the automatic points and ${b.toFixed(1)}° off for the slow check.`); }
  else if (V.sapiens) { const d = Math.abs(V.sapiens[k] - V.auto[k]); say.push(d <= 3 ? `The two finders agree on the knee within ${Math.max(1, Math.ceil(d))}°. They could still both be wrong in the same way; only stickers can show that.` : `The two finders are ${d.toFixed(0)}° apart on the knee, so be careful with saddle advice from this clip. Look at the pictures with each, or film with stickers.`); }
  $('srcSay').textContent = say.join(' ');
}
function useSource(k) { if (!S.tracks[k] || k === S.src) return; const side = S.r.side; S.src = k; S.track = S.tracks[k]; S.side = side; S.reviewed = false; const t = tab; pickFrames(); tab = t; fillAgainst(); refresh(); }
function back() { go('review'); }
const span = r => F.median(r.auto.Hip.map((h, k) => Math.hypot(h[0] - r.auto.Knee[k][0], h[1] - r.auto.Knee[k][1])));

const pc = document.createElement('canvas'), px = pc.getContext('2d', { willReadFrequently: true });
function windowAt(x, y, R) { const x0 = Math.max(0, Math.round(x - R)), y0 = Math.max(0, Math.round(y - R)), w = Math.min(pc.width, Math.round(x + R)) - x0, h = Math.min(pc.height, Math.round(y + R)) - y0; return w < 8 || h < 8 ? null : { ...{ data: px.getImageData(x0, y0, w, h).data, w, h }, x0, y0 }; }
function learn(p) { const max = span(S.r) * .1, im = V.im; pc.width = im.width; pc.height = im.height; px.drawImage(im, 0, 0); const w = windowAt(p[0], p[1], max * 3); if (!w) return null; const s = F.learnSticker(w, p[0] - w.x0, p[1] - w.y0, max); return s && { ...s, x: s.x + w.x0, y: s.y + w.y0 }; }
function startStickers() {
  if (S.src !== 'auto') useSource('auto'); S.bbOn = S.levelOn = false; const pics = F.kneePictures(S.r), i = pics[pics.length >> 1]; if (i == null) { S.stick = null; return; }
  S.guide = { stick: true, pics: [i], n: 0, taps: [], found: [], steps: Object.keys(SPOT).map(j => ({ i, j })) }; refresh(); mk.focus({ preventScroll: true }); mk.scrollIntoView({ block: 'nearest' });
}
$('findStick').onclick = startStickers;
async function findStickers() {
  const g = S.guide, list = g.steps.map((s, k) => ({ ...s, m: g.found[k] })).filter(s => s.m), my = S; S.guide = null; if (!list.length) { S.stick = null; return refresh(); }
  stop = false; show('busy'); scrollTo(0, 0); const r = S.r, R = span(r) * .2, N = S.frames.length, found = Object.fromEntries(list.map(s => [s.j, Array(N).fill(null)])), lv = $('live'), lx = lv.getContext('2d');
  for (const s of list) { const a = r.auto[s.j][s.i]; s.off = [s.m.x - a[0], s.m.y - a[1]]; } pc.width = S.size.w; pc.height = S.size.h; lv.width = 480; lv.height = Math.round(480 * S.size.h / S.size.w);
  for (let i = 0; i < N; i++) {
    if (stop) return back(); const im = await createImageBitmap(S.frames[i]); if (S !== my) return; px.drawImage(im, 0, 0); if (i % 5 === 0) lx.drawImage(im, 0, 0, lv.width, lv.height); im.close();
    for (const s of list) { const a = r.auto[s.j][i], w = windowAt(a[0] + s.off[0], a[1] + s.off[1], R); if (!w) continue; const q = F.findSticker(w, a[0] + s.off[0] - w.x0, a[1] + s.off[1] - w.y0, s.m); if (!q) continue;
      const p = found[s.j][i] = [q[0] + w.x0, q[1] + w.y0]; s.off = s.off.map((o, k) => o + .3 * (p[k] - a[k] - o)); if (i % 5 === 0) { lx.fillStyle = '#28c8ff'; lx.beginPath(); lx.arc(p[0] / S.size.w * lv.width, p[1] / S.size.h * lv.height, 4, 0, 7); lx.fill(); } }
    if (i % 5 === 0) progress('Finding your stickers', (i + 1) / N, `Picture ${i + 1} of ${N}`);
  }
  const o = F.improve(S.tracks.auto, r, found, true), names = ok => Object.entries(o.joints).filter(e => e[1].ok === ok).map(([j, q]) => `${SPOT[j]}${ok ? ` in ${Math.round(q.rate * 100)}%` : ''}`), ok = names(true), no = names(false);
  S.stick = (ok.length ? `Stickers found: ${ok.join(', ')} of the pictures.` : 'The stickers were not found steadily, so the automatic points stay.') + (no.length ? ` Not steady enough to use: ${no.join(', ')}. ${ok.length ? 'Those joints stay automatic. ' : ''}Try a brighter colour and more light.` : '');
  if (!ok.length) { delete S.tracks.stickers; back(); $('revState').textContent = S.stick; return; }
  S.tracks.stickers = o.track; useSource('stickers'); back();
}
$('slow').onclick = async () => {
  const my = S, mark = S.marks, r = F.analyse(S.tracks.auto, { side: S.r.side, whole: S.whole }), ids = F.sample(r, SLOWN), pts = [], t0 = Date.now(); let tick = t0; stop = false; show('busy'); scrollTo(0, 0); progress('Slow accuracy check', 0, 'Starting Sapiens2 on this Mac.');
  const lv = $('live'), lx = lv.getContext('2d'); lv.width = 480; lv.height = Math.round(480 * S.size.h / S.size.w);
  try {
    for (const [n, i] of ids.entries()) {
      if (stop) return back(); const P = S.tracks.auto.P[i], xs = P.map(p => p[0]), ys = P.map(p => p[1]), x0 = Math.min(...xs), x1 = Math.max(...xs), y0 = Math.min(...ys), y1 = Math.max(...ys), mx = .1 * (x1 - x0), my2 = .1 * (y1 - y0);
      const q = await fetch('sapiens?box=' + [x0 - mx, y0 - my2, x1 + mx, y1 + my2].map(a => a.toFixed(1)).join(), { method: 'POST', headers: { 'Content-Type': 'image/jpeg' }, body: S.frames[i] }), j = await q.json(); if (S !== my) return; if (!q.ok) throw new Error(j.error); pts.push(j.P);
      if (!n) tick = Date.now(); const im = await createImageBitmap(S.frames[i]); lx.drawImage(im, 0, 0, lv.width, lv.height); im.close(); lx.fillStyle = '#28c8ff'; for (const p of j.P.slice(5)) if (p) { lx.beginPath(); lx.arc(p[0] / S.size.w * lv.width, p[1] / S.size.h * lv.height, 4, 0, 7); lx.fill(); }
      const left = n > 2 ? Math.ceil((Date.now() - tick) / n * (ids.length - n - 1) / 60000) : 0; progress('Slow accuracy check', (n + 1) / ids.length, `Picture ${n + 1} of ${ids.length}` + (left ? `, about ${left} min left` : '') + '. You can use other windows meanwhile.');
    }
    const s = F.sameSide(r, ids, pts), found = Object.fromEntries(F.JOINTS.map(j => { const a = Array(r.phase.length).fill(null), k = F.KP.indexOf(s + j); ids.forEach((i, q) => { a[i] = pts[q][k]; }); return [j, a]; })), o = F.improve(S.tracks.auto, r, found, false);
    if (!['Hip', 'Knee', 'Ankle'].every(j => o.joints[j].ok)) { S.slow = null; back(); $('revState').textContent = 'The slow check could not follow the leg in this clip, so there is nothing to compare.'; return; }
    S.tracks.sapiens = o.track; S.slow = `Slow check: ${ids.length} pictures read again by Sapiens2 in ${Math.max(1, Math.round((Date.now() - t0) / 60000))} min.`; back(); $('srcBox').scrollIntoView({ block: 'center' });
  } catch (err) { console.error(err); back(); $('revState').textContent = 'The slow check stopped. Close other programs to free memory, then try again.'; }
};
$('whole').onclick = () => { S.whole = !S.whole; if (!moved()) { pickFrames(); } refresh(); };
$('part').onclick = () => show('setup');

/* ---------- results ---------- */
function el(tag, text, cls) { const e = document.createElement(tag); if (text != null) e.textContent = text; if (cls) e.className = cls; return e; }
/* the target as a band, the rider as a dot with its error, on a scale 20 degrees wider than the target */
const WORD = { none: 'No agreed target', inside: 'In range', borderline: 'Borderline', outside: 'Outside' }, chip = (vd, c = el('span')) => { const k = vd.split(' ').pop(); c.textContent = WORD[k]; c.className = 'chip ' + k; return c; };
function scale(v, band, t) {
  const w = el('div', null, 'scale'); if (!t || !Number.isFinite(t.lo)) { w.append(el('small', 'no agreed target')); return w; } const a = t.lo - 20, b = t.hi + 20, at = x => Math.max(0, Math.min(100, (x - a) / (b - a) * 100)), put = (c, l, r) => { const i = el('i', null, c); i.style.left = at(l) + '%'; if (r != null) i.style.width = at(r) - at(l) + '%'; return i; };
  const bar = el('div', null, 'bar2'); bar.append(put('band', t.lo, t.hi), put('err', v - band, v + band), put('you ' + F.verdict(v, band, t.lo, t.hi).split(' ').pop(), v)); const s = el('small', `${t.lo} to ${t.hi}°`); s.style.left = (at(t.lo) + at(t.hi)) / 2 + '%'; w.append(bar, s); return w;
}
function drawResult() {
  const T = targets(), r = S.r, chk = F.checks(r, S.track, S.size, S.bike === 'tt'), ad = F.advice(r, T.knee_extension, chk), old = [...history, ...mine].find(h => h.id === +$('against').value);
  $('advice').replaceChildren(...(S.example ? [el('p', 'Example with a drawn rider, not a real person.', 'small')] : []), el('h2', ad.head), el('p', ad.text)); if (!r.reviewed && !S.example) { const b = btn('Check the points first', false, () => go('review')); b.removeAttribute('aria-pressed'); $('advice').append(b); }
  $('checks').replaceChildren(...chk.map(c => el('li', c.text, c.ok ? '' : 'no'))); const bad = chk.filter(c => !c.ok).length; $('chkSum').textContent = bad ? `Can you trust this clip? ${bad} of ${chk.length} checks failed` : `Can you trust this clip? All ${chk.length} checks passed`; $('chkSum').className = bad ? 'outside' : ''; if (bad) $('chkBox').open = true;
  const goals = []; $('table').tBodies[0].replaceChildren(...F.NAMES.map(n => {
    const m = r.metrics[n], M = F.METRICS[n], tr = el('tr'), a = el('td', M.label), y = el('td'), g = el('td'), w = el('td'), tg = el('td'), t = T[n];
    y.append(el('b', Math.round(m.value) + '°'), ' ±' + Math.round(m.band)); if (r.marked && Math.abs(m.value - m.auto) >= .5) y.append(el('small', `${Math.round(m.auto)}° before your corrections`));
    if (old) { const mix = (old.source || 'auto') !== S.src && S.vals, d = mix ? S.vals.auto[n] - (old.automatic?.[n] ?? old.metrics[n]) : m.value - old.metrics[n], ex = old.plan?.change?.[n]; y.append(el('small', Math.abs(d) < M.real ? `${d >= 0 ? '+' : '−'}${Math.abs(d).toFixed(0)}°: no real change` : `${d > 0 ? '+' : '−'}${Math.abs(d).toFixed(0)}° since then`)); if (ex != null) y.append(el('small', `expected ${signed(ex)}°`)); }
    ['lo', 'hi'].forEach((q, i) => { const f = el('input'); f.type = 'text'; f.inputMode = 'numeric'; f.id = `t-${n}-${q}`; f.value = t?.[q] ?? ''; f.setAttribute('aria-label', `${M.label}, ${i ? 'highest' : 'lowest'} target`); f.onchange = () => setTarget(n); tg.append(f); if (!i) tg.append(' to '); }); { const q = el('tr'); q.append(el('td', M.label), tg); goals.push(q); } g.append(scale(m.value, m.band, t));
    w.append(chip(F.verdict(m.value, m.band, t?.lo, t?.hi))); if (m.unsteady) w.append(el('small', 'unsteady points'));
    a.append(el('small', F.meaning(n))); tr.append(a, y, g, w); return tr; })); $('targets').tBodies[0].replaceChildren(...goals);
  $('src').textContent = 'The knee target comes from published dynamic studies. ' + ({ road: 'The back target is a fitters\' rule of thumb.', comfort: 'The back target is a fitters\' rule of thumb.', tt: 'The aerobar ranges are the ones a commercial fitting service uses, shifted to how this page measures.', other: '' }[S.bike]) + ' For the others there is no agreed number, so watch how they change.' + (S.src !== 'auto' && S.bike === 'tt' ? ` All targets except the first are shifted to match the ${S.src === 'stickers' ? 'stickers' : 'slow check'}, because they were set on automatic points.` : '') + (old && (old.source || 'auto') !== S.src ? ' The other session used different points, so the changes compare the automatic points of both.' : '');
  drawCoach(T, chk); drawExtra(old); drawTrace(); drawAdjust();
}
/* aerobars only: what to move, in which order */
function drawCoach(T, chk) {
  const box = $('coach'); box.hidden = S.bike !== 'tt'; if (box.hidden) return; const ready = S.r.reviewed && chk.every(c => c.ok), list = F.coach(S.r, T, ready), first = list.find(c => c.state === 'change'), go = c => words(c.key, c.mm), cap = s => s[0].toUpperCase() + s.slice(1);
  const say = c => ({ ok: `Leave it: ${c.why}.`, none: 'No target set.', wait: `Wait: ${c.why}.`, close: `Maybe ${go(c)}: ${c.why}, but by less than the measuring error. Film again before you move anything.`,
    hint: `Leave it, unless you slide forward or carry too much weight on your arms. Then try ${go(c)}. ${cap(c.why)}, which is common on aerobars, and this sign is a weak one.`,
    check: `Looks like ${go(c)}: ${c.why}. ${S.r.reviewed ? 'A clip check failed, so fix that first.' : 'Check the points first.'}`,
    change: `${c === first ? `${cap(go(c))}, then film again` : `Later, maybe ${go(c)}`}: ${c.why}.${Math.abs(c.mm) >= 10 ? ' Do it in two steps of 5 mm, a few rides apart.' : ''}` })[c.state];
  $('coachList').replaceChildren(...list.map(c => { const li = el('li', null, c === first ? 'first' : ''), t = el('p', say(c)), h = el('h3', name(c.key)); li.append(h, t); if (c.mm) { const b = btn('Try it on screen', false, () => { setAdj(c.key === 'crank' ? { crank: Math.max(150, S.crank + c.mm) } : { [c.key]: c.mm }); go('adjust'); }); b.removeAttribute('aria-pressed'); li.append(b); } return li; }));
}
/* foot and seat: no agreed target exists for either, so they are shown and compared, never judged */
function extra() { const f = F.foot(S.r), s = F.seat(S.r, S.bb), mm = opts().mm; return { foot: f, seat: s && !S.bbOn ? { angle: s.angle, dist: s.dist * mm, slide: s.slide * mm } : null }; }
function drawExtra(old) {
  const e = extra(), rows = [], ch = (d, real, u) => Math.abs(d) < real ? `${signed(d) || 0}${u}: no real change` : `${signed(d)}${u} since then`, tip = a => `${Math.abs(Math.round(a))}° toes ${a >= 0 ? 'down' : 'up'}`;
  const df = old?.foot ? e.foot[2] - old.foot[2] : null, ds = old?.seat && e.seat ? e.seat.angle - old.seat.angle : null, dk = old ? S.r.metrics.knee_extension.value - old.metrics.knee_extension : 0;
  rows.push(['Foot, bottom of stroke', tip(e.foot[2]), df]); rows.push(['Foot, top of stroke', tip(e.foot[0]), old?.foot ? e.foot[0] - old.foot[0] : null]);
  rows.push(['Knee ahead of ankle, furthest forward', `${Math.round(F.kneeAhead(S.r))}°`, old?.ahead != null ? F.kneeAhead(S.r) - old.ahead : null]);
  $('extra').tBodies[0].replaceChildren(...rows.map(([a, b, d]) => { const tr = el('tr'), y = el('td'); y.append(el('b', b)); if (d != null) y.append(el('small', ch(d, F.FOOT_REAL, '°'))); tr.append(el('td', a), y); return tr; }),
    ...(e.seat ? [['Seat angle, axle to hip', `${e.seat.angle.toFixed(1)}°`, ds], ['Axle to hip', `about ${Math.round(e.seat.dist / 5) * 5} mm`, null], ['Slide on the saddle in this clip', Math.abs(e.seat.slide) < 5 ? 'none seen' : `${Math.abs(Math.round(e.seat.slide))} mm ${e.seat.slide > 0 ? 'forward' : 'back'}`, null]].map(([a, b, d]) => { const tr = el('tr'), y = el('td'); y.append(el('b', b)); if (d != null) y.append(el('small', ch(d, F.SEAT_REAL, '°'))); tr.append(el('td', a), y); return tr; }) : []));
  const say = []; if (!e.seat) say.push('To see your seat angle and whether you slide on the saddle, mark the crank axle: Check points, More tools.'); else if (!S.level) say.push('Level the picture too: a tilted camera shifts the seat angle by the same number of degrees.');
  if (df != null && Math.abs(df) >= F.FOOT_REAL && Math.abs(dk) >= F.METRICS.knee_extension.real) say.push(`Your toes point ${df > 0 ? 'further down' : 'less down'} than last time. That changes the knee angle by itself, so film again at the same cadence before you touch the saddle.`);
  if (ds != null && Math.abs(ds) >= F.SEAT_REAL) say.push(`You sit further ${ds > 0 ? 'forward' : 'back'} over the pedals than last time. If the saddle did not move, you did.`);
  $('extraSay').textContent = say.join(' ');
}
function setTarget(n) { const lo = parseFloat($(`t-${n}-lo`).value), hi = parseFloat($(`t-${n}-hi`).value), k = 'targets.' + S.bike, own = store.get(k, {});
  if (Number.isFinite(lo) && Number.isFinite(hi) && lo < hi) own[n] = [lo - shift(n), hi - shift(n)]; else if (Number.isFinite(lo) || Number.isFinite(hi)) return; else delete own[n]; store.set(k, own); drawResult(); }
function drawTrace() {
  const c = $('trace'), dpr = devicePixelRatio || 1, w = c.clientWidth, h = c.clientHeight; if (!w) return; c.width = w * dpr; c.height = h * dpr; const x = c.getContext('2d'), cs = getComputedStyle(c); x.scale(dpr, dpr);
  const r = S.r, knee = r.phase.map((_, i) => 180 - F.angle(r.kp.Hip[i], r.kp.Knee[i], r.kp.Ankle[i])), X = p => 34 + p / 360 * (w - 44), Y = a => 8 + (130 - a) / 120 * (h - 34), ink = cs.color;
  x.font = '13px ' + cs.fontFamily; x.fillStyle = ink; x.strokeStyle = ink; x.textAlign = 'right'; for (const a of [30, 70, 110]) { x.globalAlpha = .25; x.lineWidth = 1; x.beginPath(); x.moveTo(34, Y(a)); x.lineTo(w - 10, Y(a)); x.stroke(); x.globalAlpha = 1; x.fillText(a + '°', 30, Y(a) + 4); }
  ['top', 'forward', 'bottom', 'back'].forEach((n, i) => { x.textAlign = i ? 'center' : 'left'; x.fillText(n, X(i * 90), h - 6); });
  x.strokeStyle = getComputedStyle($('ok')).backgroundColor; x.globalAlpha = .45; x.lineWidth = 1.5; x.beginPath(); r.phase.forEach((p, i) => { if (!F.used(r, i)) return; if (!i || p < r.phase[i - 1] || !F.used(r, i - 1)) x.moveTo(X(p), Y(knee[i])); else x.lineTo(X(p), Y(knee[i])); }); x.stroke();
}
function record() { return { id: S.date, date: new Date(S.date).toISOString(), name: S.name, note: S.note || '', bike: S.bike, effort: S.effort, cadence: Math.round(S.r.cadence), strokes: S.r.strokes, checked: S.r.reviewed, moved: moved(), source: S.src, sources: S.vals && Object.fromEntries(Object.entries(S.vals).filter(e => e[1]).map(([k, o]) => [k, Object.fromEntries(F.NAMES.map(n => [n, +o[n].toFixed(1)]))])), kneeCheck: S.guided && { range: +S.guided.range.toFixed(1) }, positionChanges: S.r.hold.runs.map(q => [+q.from.toFixed(1), +q.to.toFixed(1)]), leftOut: !!S.r.off,
  metrics: Object.fromEntries(F.NAMES.map(n => [n, +S.r.metrics[n].value.toFixed(1)])), crank: S.crank, ahead: +F.kneeAhead(S.r).toFixed(1), ...(e => ({ foot: e.foot.map(a => +a.toFixed(1)), seat: e.seat && { angle: +e.seat.angle.toFixed(1), dist: Math.round(e.seat.dist), slide: Math.round(e.seat.slide) } }))(extra()), plan: Object.values(adj).some(Boolean) && sim ? { adjustments: fullAdj(), change: Object.fromEntries(F.NAMES.map(n => [n, +sim.metrics[n].change.toFixed(1)])) } : null, automatic: Object.fromEntries(F.NAMES.map(n => [n, +(S.vals?.auto || S.r.metrics)[n]?.toFixed?.(1) || +S.r.metrics[n].auto.toFixed(1)])) }; }
$('save').onclick = () => { if (S.example) return void ($('saved').textContent = 'The example is not saved. Try it with your own video.'); const q = { ...record(), ...keepsake() }; saving = keepPics(q.id); history = [q, ...history.filter(h => h.id !== q.id)].slice(0, 60); unsaved = !store.set('history', history); $('saved').textContent = !unsaved ? 'Saved on this device.' : 'This browser would not store it. Use Download data instead.'; fillAgainst(); };
/* what the full details of a saved session need later: errors, targets, advice and clip checks as they stood */
let saving = Promise.resolve();
function keepsake() { const T = targets(), round = v => +v.toFixed(1), ad = $('advice'), li = (id, f) => [...$(id).children].map(f);
  return { bands: Object.fromEntries(F.NAMES.map(n => [n, round(S.r.metrics[n].band)])), targets: Object.fromEntries(F.NAMES.map(n => [n, T[n] && Number.isFinite(T[n].lo) && Number.isFinite(T[n].hi) ? { lo: T[n].lo, hi: T[n].hi } : null])),
    report: { head: ad.querySelector('h2').textContent, text: ad.querySelector('p').textContent, moves: S.bike === 'tt' ? li('coachList', c => [c.children[0].textContent, c.children[1].textContent]) : [], checks: li('checks', c => ({ ok: !c.classList.contains('no'), text: c.textContent })) } }; }
/* the four pictures, cut to the rider, with the places of the joints */
async function keepPics(id) { const my = S, b = view(), k = Math.min(1, 640 / b.w), pics = [], pts = [], places = [0, 1, 2, 3].map(f => Object.fromEntries(F.JOINTS.map(j => { const p = F.MOVABLE.includes(j) ? point(j, f) : S.r.auto[j][S.key[f].i]; return [j, [+((p[0] - b.x) * k).toFixed(1), +((p[1] - b.y) * k).toFixed(1)]]; }))), at4 = S.key.map(q => q.i);
  try { for (let f = 0; f < 4; f++) { const im = cache.get(at4[f]) || await createImageBitmap(my.frames[at4[f]]), c = el('canvas'); c.width = Math.round(b.w * k); c.height = Math.round(b.h * k); c.getContext('2d').drawImage(im, b.x, b.y, b.w, b.h, 0, 0, c.width, c.height); pics.push(c.toDataURL('image/jpeg', .74)); pts.push(places[f]); }
    await Shots.put({ id, pics, pts }); await Shots.tidy(history.map(h => h.id)); } catch { /* the session is saved without pictures */ } }
function fillAgainst() { const s = $('against'), keep = s.value, b = [...history, ...mine].filter(h => h.id !== S.date); s.replaceChildren(new Option(b.length ? 'Nothing' : 'No saved sessions yet', ''), ...b.map(h => new Option(label(h), h.id))); s.value = b.some(h => h.id === +keep) ? keep : ''; }
const label = h => `${new Date(h.id).toLocaleDateString()}, ${h.note || h.name}${h.source === 'stickers' ? ' (stickers)' : ''}`;
$('against').onchange = drawResult;
let allHist = false; $('allHist').onclick = () => { allHist = true; drawHistory(); };
$('toAdj').onclick = () => go('adjust'); $('traceBox').ontoggle = () => S?.r && drawTrace();
function drawHistory() { const n = history.length; $('allHist').hidden = n < 7 || allHist; $('allHist').textContent = `Show all ${n} sessions`; $('savePro').hidden = !n; $('hist').replaceChildren(...(allHist || n < 7 ? history : history.slice(0, 5)).map(h => { const l = el('li'), d = el('button', 'Delete', 'quiet'); d.onclick = () => { if (!d.dataset.sure) { d.dataset.sure = 1; d.textContent = 'Really delete?'; return; } history = history.filter(q => q.id !== h.id); store.set('history', history); Shots.drop(h.id); home(); }; const t = el('span'), o = el('button', label(h), 'link'); o.type = 'button'; o.onclick = () => details(h); t.append(chip(judge(h).state), o); l.append(t, el('span', `Knee ${Math.round(h.metrics.knee_extension)}°, back ${Math.round(h.metrics.back_angle)}°${h.cadence ? `, ${h.cadence} rpm` : ''}`), d, ...[h.setup, h.advice && 'Advice then: ' + h.advice].filter(Boolean).map(t => el('small', t))); return l; })); }
function drawMine() { $('mineBox').hidden = !mine.length || $('start').hidden; $('mine').tBodies[0].replaceChildren(...mine.map(h => { const tr = el('tr'), m = h.metrics; tr.append(el('td', new Date(h.id).toLocaleDateString()), ...['knee_extension', 'hip_closed', 'back_angle', 'shoulder_angle'].map(n => el('td', Math.round(m[n]) + '°')), el('td', h.advice)); return tr; })); }
const save = Shared.give;
const fname = () => (S.name || 'fit').replace(/[^\w-]+/g, '_') + '_' + new Date(S.date).toLocaleDateString('sv');
$('json').onclick = () => save(new Blob([JSON.stringify({ app: 'tri-fit', version: 1, ...record(), roll: +level().toFixed(2), size: S.size, side: S.r.side, corrections: S.marks, joints: F.KP, track: { t: S.track.t.map(a => +a.toFixed(4)), P: S.track.P.map(f => f.map(p => p.map(a => +a.toFixed(1)))) } })], { type: 'application/json' }), fname() + '.json');
$('pic').onclick = async () => { const b = view(), W = 800, k = W / b.w, H = Math.round(b.h * k), c = el('canvas'); c.width = 2 * W; c.height = 2 * (H + 44) + 60; const x = c.getContext('2d'); x.fillStyle = '#fff'; x.fillRect(0, 0, c.width, c.height);
  for (let f = 0; f < 4; f++) { const ox = f % 2 * W, oy = (f >> 1) * (H + 44) + 44, im = await image(S.key[f].i); x.drawImage(im, b.x, b.y, b.w, b.h, ox, oy, W, H); x.save(); x.beginPath(); x.rect(ox, oy, W, H); x.clip(); skeleton(x, f, 1.3, p => [(p[0] - b.x) * k + ox, (p[1] - b.y) * k + oy]); x.restore(); x.fillStyle = '#111a20'; x.font = '600 24px system-ui,sans-serif'; x.fillText(TAB[f], ox + 12, oy - 13); }
  const m = S.r.metrics; x.font = '24px system-ui,sans-serif'; x.fillText(`Knee ${Math.round(m.knee_extension.value)}° to ${Math.round(m.knee_flexion.value)}°   Hip ${Math.round(m.hip_closed.value)}° to ${Math.round(m.hip_open.value)}°   Back ${Math.round(m.back_angle.value)}°   Shoulder ${Math.round(m.shoulder_angle.value)}°   Elbow ${Math.round(m.arm_angle.value)}°   ${Math.round(S.r.cadence)} rpm`, 12, c.height - 20); c.toBlob(q => save(q, fname() + '.png'), 'image/png'); };
$('print').onclick = () => print(); $('again').onclick = () => { if (unsaved && !$('again').dataset.sure) { $('again').dataset.sure = 1; $('again').textContent = 'Not saved. Leave it?'; return; } home(); };
/* ---------- a rider's file ---------- */
function drawWho() { const p = store.get('profile', null) || {}; $('proForm').hidden = true; $('who').hidden = !p.name; $('newPro').hidden = !!p.name; $('whoName').textContent = p.name || ''; $('whoPic').replaceChildren(Me.avatar(p)); $('facts').replaceChildren(...(p.facts || []).flatMap(([a, b]) => [el('dt', a), el('dd', b)])); Me.chip(p); greet(p); }
/* The start page of someone with a history: their name, their last fit and their own position, drawn from the saved angles in their colours. */
const PLAINTEXT = [$('hello').textContent, $('lead').textContent, $('hero').getAttribute('aria-label')], day = h => { const d = new Date(h.id); return d.toLocaleDateString('en-GB', { day: 'numeric', month: 'long', ...(d.getFullYear() !== new Date().getFullYear() && { year: 'numeric' }) }); };
function ago(id) { const at = d => { const q = new Date(d); return Date.UTC(q.getFullYear(), q.getMonth(), q.getDate()); }, n = Math.round((at(Date.now()) - at(id)) / 864e5); return n < 1 ? 'today' : n < 2 ? 'yesterday' : n < 60 ? `${n} days ago` : `${Math.round(n / 30.4)} months ago`; }
let nth = 0, rider = null;
function greet(p) { Shots.ids().then(a => { $('withPics').hidden = !a.length; }); const n = history.length, h = history[0], name = Me.first(p); nth = 0;
  $('hello').textContent = n ? `Welcome back${name ? ', ' + name : ''}` : name ? `Hello ${name}, let’s check your position` : PLAINTEXT[0];
  $('lead').textContent = n ? `Your last session was ${ago(h.id)}${h.note ? `: ${h.note}` : ''}. ${n > 1 ? `You have ${n} sessions here, and a new clip is compared with the last one.` : 'A new clip is compared with it.'}` : PLAINTEXT[1];
  $('next').textContent = p.next || (h?.advice ? 'Advice from last time: ' + h.advice : ''); pose(p); }
/* a saved session judged by its own targets, or by today's when it is older than those */
function judge(h) { const pf = store.get('prefs', {}), bike = EXTRA[h.bike] ? h.bike : EXTRA[pf.bike] ? pf.bike : 'tt', effort = KNEE[h.effort] ? h.effort : 'hard', T = h.targets || aims(bike, effort, n => (h.source || 'auto') !== 'auto' && n !== 'knee_extension' && h.automatic ? Math.round(h.metrics[n] - h.automatic[n]) || 0 : 0), band = F.bandOf(h); return { ...F.overall(h.metrics, band, T), T, band }; }
const tally = o => !o.all ? 'No targets set for this bike' : o.good === o.all ? `All ${o.all} angles in range` : `${o.good} of ${o.all} angles in range`;
/* the angles that can be read in each of the four pictures */
const SEE = [[['Knee', 'knee_flexion', 1], ['Hip', 'hip_closed', -1]], [], [['Knee', 'knee_extension', 1], ['Hip', 'hip_open', -1]], []], UPPER = [['Back', 'back_angle', 0], ['Shoulder', 'shoulder_angle', 1], ['Elbow', 'arm_angle', 1]];
const marks = (h, o, f) => [...SEE[f], ...(f === 2 ? UPPER : [])].map(([j, n, side]) => [j, Math.round(h.metrics[n]) + '°', o.read[n], side]);
async function pose(p = store.get('profile', null)) { const h = history[nth], n = history.length; for (const i of ['then', 'sum', 'tiles', 'more']) $(i).hidden = !h; $('start').classList.toggle('has', !!h); $('older').disabled = nth >= n - 1; $('newer').disabled = nth < 1; $('older').hidden = $('newer').hidden = n < 2;
  const s = h ? F.synth({ ...F.figure(h.metrics), noise: 0, seconds: 1, rpm: 60, rate: 30 }) : demo; rider = { P: s.track.P, sc: { ...s.bike, look: Me.look(p) } };
  $('hero').setAttribute('aria-label', h ? `Drawing of you in your position on ${day(h)}` : PLAINTEXT[2]); heroDraw(rider.P[hf % 30], rider.sc);
  if (!h) { $('shot').hidden = $('drawn').hidden = true; $('hero').hidden = false; return; }
  const o = judge(h); chip(o.state, $('sumChip')); $('sumT').textContent = tally(o); $('thenT').textContent = `${day(h)}${h.note ? `: ${h.note}` : ''}`;
  $('tiles').replaceChildren(...F.NAMES.map(k => { const l = el('li', null, o.read[k]); l.append(el('b', Math.round(h.metrics[k]) + '°'), el('span', F.METRICS[k].label)); l.title = WORD[o.read[k]]; l.append(el('span', ', ' + WORD[o.read[k]], 'say')); return l; }));
  await saving; const q = await Shots.get(h.id); if (history[nth] !== h) return; let ok = !!q; if (q) try { await Shots.paint($('shot'), q, 2, marks(h, o, 2)); $('shot').setAttribute('aria-label', `You on ${day(h)}, with the joints and angles marked`); } catch { ok = false; }
  if (history[nth] !== h) return; $('shot').hidden = !ok; $('hero').hidden = ok; $('drawn').hidden = ok; }
$('more').onclick = () => details(history[nth]);
/* everything kept about one session */
let from = 0;
async function details(h) { from = scrollY; const o = judge(h), before = history.filter(q => q.id < h.id && (!q.bike || !h.bike || q.bike === h.bike)).sort((a, b) => b.id - a.id)[0]; show('past'); scrollTo(0, 0);
  $('pastT').textContent = `${day(h)}${h.note ? `: ${h.note}` : ''}`; $('pastS').textContent = h.setup || ''; chip(o.state, $('pastChip')); $('pastN').textContent = tally(o);
  $('pastTable').tBodies[0].replaceChildren(...F.NAMES.map(n => { const tr = el('tr'), y = el('td'), g = el('td'), w = el('td'), t = o.T[n], M = F.METRICS[n], d = before && h.metrics[n] - before.metrics[n]; y.append(el('b', Math.round(h.metrics[n]) + '°'), ' ±' + Math.round(o.band[n])); if (before && Math.abs(d) >= M.real) y.append(el('small', `${signed(d)}° since the one before`)); g.append(scale(h.metrics[n], o.band[n], t)); w.append(chip(o.read[n])); const [what, now] = F.explain(n, h.metrics[n], o.band[n], t, { bike: h.bike, checked: h.checked, delta: d, rpm: before && [h.cadence, before.cadence] }), x = el('td'); x.append(el('p', now), el('small', what)); tr.append(el('td', M.label), y, g, w, x); return tr; }));
  $('pastSince').textContent = (before ? `The session before was on ${day(before)}${before.note ? `: ${before.note}` : ''}. Only changes bigger than the normal difference between two clips are shown. ` : '') + (h.targets ? '' : 'This session was saved without its own targets, so it is judged by the ones you use now.');
  const a = h.report && JSON.parse(JSON.stringify(h.report).replace(/when the leg is longest|with the leg longest/g, 'at the bottom of the stroke')); $('pastSay').hidden = !a && !h.advice; $('pastHead').textContent = [h.advice, a?.head && a.head + '.', a?.text].filter(Boolean).join(' ').replace(/([.!?])\./g, '$1'); $('pastMoves').replaceChildren(...(a?.moves || []).map(([x, y]) => { const l = el('li'); l.append(el('b', x), el('span', y)); return l; }));
  const facts = [['Crank length', h.crank && h.crank + ' mm'], ['Cadence', h.cadence && h.cadence + ' rpm'], ['Pedal strokes measured', h.strokes], ['Foot, bottom of stroke', h.foot && `${Math.abs(Math.round(h.foot[2]))}° toes ${h.foot[2] >= 0 ? 'down' : 'up'}`], ['Knee ahead of ankle', h.ahead != null && Math.round(h.ahead) + '°'], ['Joints checked by hand', h.checked != null && (h.checked ? 'yes' : 'no')]].filter(q => q[1]); $('pastBike').hidden = !facts.length; $('pastFacts').replaceChildren(...facts.flatMap(([x, y]) => [el('dt', x), el('dd', String(y))]));
  $('pastChk').hidden = !a?.checks.length; $('pastChecks').replaceChildren(...(a?.checks || []).map(c => el('li', c.text, c.ok ? '' : 'no')));
  $('pics').replaceChildren(); $('noPics').hidden = true; const q = await Shots.get(h.id); if ($('past').hidden) return; $('noPics').hidden = !!q; if (!q) return;
  const all = [2, 0, 1, 3].map(f => { const g = el('figure'), c = el('canvas'); g.append(c, el('figcaption', TAB[f])); return [g, c, f]; }); $('pics').replaceChildren(...all.map(x => x[0])); $('pics').scrollLeft = 0; all.forEach(([, c, f]) => Shots.paint(c, q, f, marks(h, o, f)).catch(() => {})); }
$('pastBack').onclick = () => { const y = from, k = nth; home(); if (k) { nth = k; pose(); } scrollTo(0, y); };
$('older').onclick = () => { nth = Math.min(history.length - 1, nth + 1); pose(); }; $('newer').onclick = () => { nth = Math.max(0, nth - 1); pose(); };
$('me').onclick = e => { e.preventDefault(); if (!$('past').hidden) { home(); $('history').scrollIntoView(); } else if ($('start').hidden) location.reload(); else $('history').scrollIntoView({ behavior: 'smooth' }); };
/* choosing the avatar's colours or a photo */
let draft = {};
function drawLook() { $('lookFace').replaceChildren(Me.avatar(draft)); const x = $('lookPic').getContext('2d'); x.clearRect(0, 0, 1280, 980); drawBike(x, demo.track.P[11], { ...demo.bike, clear: true, look: draft.look }); $('noPhoto').hidden = !draft.photo; }
function lookForm(p) { draft = { look: Me.look(p), photo: p.photo }; $('photoSay').textContent = $('photoSay').dataset.say ||= $('photoSay').textContent; $('lidShape').value = draft.look.shape;
  $('paints').replaceChildren(...Object.entries(Me.CHOICES).map(([k, [name, set]]) => { const d = el('div', null, 'paint'); d.setAttribute('role', 'radiogroup'); d.setAttribute('aria-label', name); d.append(el('b', name), ...Object.entries(set).map(([c, say]) => { const i = el('input'); i.type = 'radio'; i.className = 'dab'; i.name = 'look-' + k; i.value = c; i.title = say; i.setAttribute('aria-label', say); i.style.backgroundColor = c; i.checked = draft.look[k] === c; i.onchange = () => { draft.look[k] = c; drawLook(); }; return i; })); return d; })); drawLook(); }
$('lidShape').onchange = () => { draft.look.shape = $('lidShape').value; drawLook(); }; $('noPhoto').onclick = () => { draft.photo = undefined; drawLook(); $('lidShape').focus(); };
$('photo').onchange = async e => { const f = e.target.files[0]; e.target.value = ''; if (!f) return; try { draft.photo = await Me.shrink(f); $('photoSay').textContent = $('photoSay').dataset.say; } catch { $('photoSay').textContent = 'This browser can’t open that picture. Try a JPEG or PNG.'; } drawLook(); };
const factRow = (a = '', b = '') => { const d = el('div', null, 'fact'), q = [[a, 'What, for example Saddle height', 160], [b, 'Value, for example 74.5 cm', 160]].map(([v, h, n]) => { const i = el('input'); i.value = v; i.placeholder = h; i.maxLength = n; i.setAttribute('aria-label', h); return i; }); d.append(...q); return d; };
function editPro() { const p = store.get('profile', null) || {}; $('history').hidden = false; $('who').hidden = true; $('proForm').hidden = false; $('proName').value = p.name || ''; $('proNext').value = p.next || ''; $('proRows').replaceChildren(...(p.name ? p.facts || [] : [['Bike', ''], ['Saddle height', ''], ['Elbow pads', ''], ['Cranks', '']]).map(f => factRow(...f))); lookForm(p); $('proName').focus(); }
$('editPro').onclick = $('newPro').onclick = editPro; $('addRow').onclick = () => { const d = factRow(); $('proRows').append(d); d.firstChild.focus(); }; $('proCancel').onclick = home;
$('proForm').onsubmit = e => { e.preventDefault(); const name = $('proName').value.trim(); if (!name) return; const facts = [...$('proRows').children].map(d => [...d.children].map(i => i.value.trim())).filter(f => f[0] && f[1]); if (!store.set('profile', { name, facts, next: $('proNext').value.trim(), look: draft.look, photo: draft.photo })) return void ($('proSay').textContent = 'This browser would not store it.'); mine = []; drawMine(); home(); };
$('savePro').onclick = async () => { const p = store.get('profile', null) || {}, shots = []; if ($('picsIn').checked) for (const h of history.slice(0, 10)) { const q = await Shots.get(h.id); if (q) shots.push(q); } const cleats = store.get('cleats', []), soles = []; if ($('picsIn').checked) for (const c of cleats.slice(0, 10)) { const q = await Shots.get('c' + c.id); if (q) soles.push(q); } save(new Blob([JSON.stringify({ app: 'tri-fit-profile', version: 1, ...p, prefs: store.get('prefs', {}), frontPrefs: store.get('frontPrefs', {}), frontCd: store.get('frontCd', null), history, front: store.get('front', []), cleats, shots, soles }, null, 1)], { type: 'application/json' }), `tri-fit-profile${p.name ? '-' + p.name.replace(/[^\p{L}\p{N}]+/gu, '-') : ''}.json`); };
$('openPro').onclick = () => $('proFile').click();
$('proFile').onchange = async e => {
  const f = e.target.files[0], say = $('proSay'); e.target.value = ''; if (!f) return; let p, shots, soles; try { const j = JSON.parse(await f.text()); p = F.readProfile(j); shots = F.readShots(j); soles = F.readSoles(j); } catch { say.textContent = 'That is not a Tri Fit profile file.'; return; }
  const use = async () => { const old = Object.keys(localStorage).filter(k => k.startsWith('trifit.')).map(k => [k, localStorage.getItem(k)]); old.forEach(([k]) => localStorage.removeItem(k));
    if (!Object.entries(p).filter(q => q[1]).every(([k, v]) => store.set(k, v))) { old.forEach(([k, v]) => localStorage.setItem(k, v)); say.textContent = 'This browser would not store it. Nothing was changed.'; return; }
    await Shots.clear(); for (const q of [...shots, ...soles]) await Shots.put(q); location.reload(); };
  const n = history.length + store.get('front', []).length + store.get('cleats', []).length; if (!n) return use();
  /* the same rider's file: add what is missing here, keep everything else */
  const own = store.get('profile', null) || {}, add = async () => { const m = F.mergeProfile({ history, front: store.get('front', []), cleats: store.get('cleats', []) }, p), was = history; if (!store.set('history', m.history) || !store.set('front', m.front) || !store.set('cleats', m.cleats)) { store.set('history', was); say.textContent = 'This browser would not store it. Nothing was changed.'; return; }
    history = m.history; for (const k of ['prefs', 'frontPrefs', 'frontCd']) if (p[k] && !store.get(k, null)) store.set(k, p[k]); if (!own.name && p.profile.name) store.set('profile', p.profile);
    const have = await Shots.ids(); let pics = 0; for (const q of shots) if (!have.includes(q.id) && history.some(h => h.id === q.id) && await Shots.put(q)) pics++; for (const q of soles) if (!have.includes(q.id) && m.cleats.some(c => 'c' + c.id === q.id)) await Shots.put(q); home();
    const what = [m.added && `${m.added} session${m.added > 1 ? 's' : ''}`, pics && `the pictures of ${pics} session${pics > 1 ? 's' : ''}`].filter(Boolean).join(' and ');
    say.textContent = (what ? `Added ${what}. Everything you had here is still here.` : 'You already have everything in this file.') + (shots.length ? '' : ' This file has no pictures in it. Save the profile again on the device that has them, and open that newer file here.');
    if (own.name && ['facts', 'next'].some(k => JSON.stringify(own[k] || '') !== JSON.stringify(p.profile[k] || ''))) { const b = el('button', 'Use the details from the file'); b.onclick = () => { store.set('profile', { ...own, facts: p.profile.facts, next: p.profile.next }); say.textContent = 'Done.'; drawWho(); }; say.append(' Your bike details or next step differ from the file. ', b); }
    if (!pics) say.scrollIntoView({ block: 'center' }); };
  if (p.history.some(q => history.some(h => h.id === q.id)) || (own.name && own.name === p.profile.name)) return add();
  const b = el('button', 'Replace them'), c = el('button', 'Add to them'); b.onclick = use; c.onclick = add; say.replaceChildren(`This device already holds ${n} saved session${n > 1 ? 's' : ''}. ${own.name ? 'This file is from another rider. ' : ''}Opening this profile replaces them, so save yours to a file first. `, b, ...(own.name ? [] : [' ', c])); say.scrollIntoView({ block: 'center' });
};
let fresh = false, unsaved = false; addEventListener('beforeunload', e => { if (unsaved) e.preventDefault(); });     // a finished analysis is not lost by a stray tap
function home() { unsaved = false; stop = true; closeCam(); $('stickOn').checked = false; if (url) { URL.revokeObjectURL(url); url = null; v.removeAttribute('src'); v.load(); } drawHistory(); drawWho(); show('start', 'film', ...(history.length || store.get('profile', null)?.name || store.get('front', []).length || store.get('cleats', []).length ? ['history'] : [])); scrollTo(0, 0); if (fresh) saving.then(() => location.reload()); }

/* ---------- try a change ---------- */
const cranks = () => Array.from({ length: 13 }, (_, i) => 150 + 2.5 * i);
const signed = (x, d = 0) => { const t = Math.abs(x).toFixed(d); return (+t === 0 ? '' : x > 0 ? '+' : '−') + t; };
const REACH = { saddleY: [-30, 30, 1], saddleX: [-40, 40, 1], saddleTilt: [-10, 10, 1], padX: [-50, 50, 1], padY: [-50, 50, 1], padTilt: [-15, 15, 1] };
const road = () => S.bike !== 'tt', name = k => road() ? ({ padX: 'Handlebar forward or back', padY: 'Handlebar height' }[k] || F.STEPS[k].label) : F.STEPS[k].label;
function opts() { const wb = +$('wb').value, L = S.level, crankPx = S.bb && S.pd?.set ? Math.hypot(S.pd.at[0] - S.bb[0], S.pd.at[1] - S.bb[1]) : 0, mm = L && wb >= 800 ? wb / Math.hypot(L[0][0] - L[1][0], L[0][1] - L[1][1]) : crankPx > 15 ? S.crank / crankPx : F.scaleFromCrank(S.r, S.crank); return { mm, crank: S.crank, sit: road() ? 40 : 130, hands: road() }; }
function fullAdj() { const a = { ...adj }; if (a.crank && a.crank !== S.crank && $('keep').checked) { const c = F.crankAdj(S.r, S.track, opts(), a.crank); a.saddleY = (a.saddleY || 0) + c.saddleY; a.padY = (a.padY || 0) + c.padY; } if (a.crank === S.crank) delete a.crank; return a; }
function words(k, v) { const t = F.STEPS[k], u = t.unit === 'mm' ? ' mm' : '°'; return v ? `${Math.abs(v)}${u} ${v > 0 ? t.plus : t.minus}` : 'as now'; }
function buildSliders() {
  $('sliders').replaceChildren(...Object.entries(REACH).filter(([k]) => !(road() && k === 'padTilt')).map(([k, [lo, hi, st]]) => {
    const w = el('div', null, 'sl'), l = el('label', name(k)), o = el('output', 'as now'), i = el('input'); l.htmlFor = i.id = 'a-' + k; i.type = 'range'; i.min = lo; i.max = hi; i.step = st; i.value = 0; o.id = 'o-' + k;
    i.oninput = () => { adj[k] = +i.value; o.textContent = words(k, adj[k]); drawSim(); }; w.append(l, o, i); return w; }),
  (() => { const w = el('div', null, 'sl'), l = el('label', 'Crank length'), o = el('output', ''), s = el('select'); l.htmlFor = s.id = 'a-crank'; o.id = 'o-crank'; s.append(...cranks().map(c => new Option(`${c} mm${c === S.crank ? ' (now)' : ''}`, c))); s.value = S.crank; s.onchange = () => { adj.crank = +s.value; drawSim(); }; w.append(l, o, s); return w; })());
}
function setAdj(a) { adj = { ...a }; for (const k in REACH) if ($('a-' + k)) { $('a-' + k).value = adj[k] || 0; $('o-' + k).textContent = words(k, adj[k] || 0); } $('a-crank').value = adj.crank || S.crank; drawSim(); }
$('zero').onclick = () => setAdj({}); $('keep').onchange = () => drawSim(); $('wb').onchange = () => refresh();
function drawAdjust() {
  $('adjHow').textContent = road() ? 'Move the saddle, handlebar or crank and see where your joints would go.' : 'Move the saddle, elbow pads or crank and see where your joints would go.';
  drawSim(); clearTimeout(slow); slow = setTimeout(drawPlan, 60);
}
function drawSim() {
  const a = fullAdj(); sim = F.simulate(S.r, S.track, a, opts());
  const extra = (a.saddleY || 0) - (adj.saddleY || 0); $('o-crank').textContent = a.crank ? (Math.abs(extra) >= .5 ? `saddle and ${road() ? 'bars' : 'pads'} ${Math.abs(Math.round(extra))} mm ${extra > 0 ? 'up' : 'down'}` : '') : 'as now';
  $('pred').tBodies[0].replaceChildren(...F.NAMES.map(n => { const m = sim.metrics[n], tr = el('tr'); tr.append(el('td', F.METRICS[n].label), el('td', Math.round(S.r.metrics[n].value) + '°'), el('td', Math.round(m.value) + '°'), el('td', Math.abs(m.change) < .5 ? 'same' : signed(m.change) + '°', Math.abs(m.change) >= F.METRICS[n].real ? 'inside' : '')); return tr; }));
  $('over').textContent = sim.over ? 'Out of reach: an arm or leg would have to be longer than yours.' : '';
  drawGhost();
}
async function drawGhost() {
  $('gtabs').replaceChildren(...TAB.map((n, i) => btn(n, i === tab, () => { tab = i; refresh(); })));
  const c = $('ghost'), f = tab, my = sim, i = S.key[f].i, im = await image(i); if (f !== tab || my !== sim) return;
  const b = view(), dpr = Math.min(2, devicePixelRatio || 1), cw = Math.min(c.parentElement.clientWidth, innerHeight * (innerWidth <= 860 ? .38 : .7) * b.w / b.h), k = cw * dpr / b.w; c.style.width = cw + 'px'; c.width = Math.round(cw * dpr); c.height = Math.round(b.h * k);
  const x = c.getContext('2d'), tr = p => [(p[0] - b.x) * k, (p[1] - b.y) * k]; x.drawImage(im, b.x, b.y, b.w, b.h, 0, 0, c.width, c.height); x.fillStyle = 'rgba(0,0,0,.28)'; x.fillRect(0, 0, c.width, c.height); x.lineCap = x.lineJoin = 'round';
  for (const [kp, col, w] of [[S.r.kp, '#ffd94a', 3], [my.kp, '#28c8ff', 5]]) { if (kp === my.kp && !Object.keys(fullAdj()).some(q => fullAdj()[q])) continue; x.strokeStyle = col; x.lineWidth = w * dpr; for (const ch of [['Shoulder', 'Hip', 'Knee', 'Ankle'], ['Shoulder', 'Elbow', 'Wrist']]) { x.beginPath(); ch.forEach((j, q) => x[q ? 'lineTo' : 'moveTo'](...tr(kp[j][i]))); x.stroke(); } for (const j of F.MOVABLE) { x.beginPath(); x.arc(...tr(kp[j][i]), 5 * dpr, 0, 7); x.fillStyle = col; x.fill(); } }
}
function drawPlan() {
  const o = opts(), T = targets(), chk = F.checks(S.r, S.track, S.size, S.bike === 'tt'), said = S.bike === 'tt' ? F.coach(S.r, T, S.r.reviewed && chk.every(c => c.ok)) : [], short = { knee_extension: 'knee, bottom of stroke', knee_flexion: 'knee, top of stroke', hip_closed: 'hip, top of stroke', hip_open: 'hip, bottom of stroke', back_angle: 'back', shoulder_angle: 'shoulder', arm_angle: 'elbow' };
  $('plan').tBodies[0].replaceChildren(...F.plan(S.r, S.track, T, chk, o).map(p => { if (said.some(c => c.key === p.key)) { p.say = 'See the advice in Results.'; p.need = null; delete p.first; } const st = F.STEPS[p.key], tr = el('tr'), b = el('button', 'Try it'), go = p.first || st.step; b.setAttribute('aria-label', `Try ${name(p.key)}`);
    b.onclick = () => { setAdj(p.key === 'crank' ? { crank: Math.max(150, Math.min(180, S.crank + go)) } : { [p.key]: go }); $('ghost').scrollIntoView({ block: 'center' }); };
    const t3 = el('td'); t3.append(b); tr.append(el('td', name(p.key)), el('td', `${words(p.key, st.step)}: ` + p.effect.map(e => `${short[e.n]} ${Math.abs(e.d) < .5 ? 'same' : signed(e.d) + '°'}`).join(', ')), el('td', p.say, p.need !== null ? 'inside' : ''), t3); return tr; }));
  const rows = F.crankTable(S.r, S.track, o), cur = rows.find(q => q.crank === S.crank), alt = rows.find(q => q.crank === S.crank - 5) || rows[0];
  $('crankSay').textContent = `Going from ${S.crank} to ${alt.crank} mm would open your hip at the top of the stroke by about ${Math.abs(alt.hip.value - cur.hip.value).toFixed(1)}° and bend your knee ${Math.abs(alt.knee.value - cur.knee.value).toFixed(1)}° less at the top of the stroke, with the saddle and ${road() ? 'handlebar' : 'elbow pads'} both ${Math.abs(Math.round(alt.saddle))} mm ${alt.saddle >= 0 ? 'higher' : 'lower'}. Move only the saddle and your torso tips down, which takes back most of the hip room. That is geometry; the real gain is often smaller. It is a reason to change if your hips pinch, your stomach feels squeezed or your knees hit your chest on the aerobars. If none of that bothers you, keep your cranks.`;
  $('cranks').tBodies[0].replaceChildren(...rows.map(q => { const tr = el('tr', null, q.crank === S.crank ? 'cur' : ''); tr.append(el('td', `${q.crank} mm`), el('td', q.crank === S.crank ? 'now' : signed(q.saddle) + ' mm'), el('td', q.hip.value.toFixed(1) + '°'), el('td', q.knee.value.toFixed(0) + '°'), el('td', q.crank === S.crank ? 'now' : signed(q.force) + '%')); return tr; }));
}

/* ---------- drawn rider: front page and example ---------- */
function drawBike(x, P, sc) {
  const L = { ...Me.PLAIN, ...sc.look }, [bx, by] = sc.bb, u = sc.px, f = sc.face, W = x.canvas.width, H = x.canvas.height, p = n => P[F.KP.indexOf(n)], X = a => bx + f * a * u, Y = a => by - a * u;
  if (!sc.clear) { x.fillStyle = '#d9edf7'; x.fillRect(0, 0, W, H); } x.fillStyle = '#e6c79a'; x.fillRect(0, Y(-.29), W, H); x.fillStyle = '#d3202f'; x.fillRect(0, Y(-.29) + 26, W, 8);
  x.lineCap = x.lineJoin = 'round'; const line = (c, w, ...q) => { x.strokeStyle = c; x.lineWidth = w; x.beginPath(); q.forEach((a, i) => x[i ? 'lineTo' : 'moveTo'](...a)); x.stroke(); }, far = '#6e8794';
  const limb = (a, b, w, c) => line(c, w, p(a), p(b));
  for (const cxx of [-.41, .6]) { x.beginPath(); x.arc(X(cxx), Y(.055), .335 * u, 0, 7); x.lineWidth = 15; x.strokeStyle = '#1c262d'; x.stroke(); x.lineWidth = 2; x.strokeStyle = '#8fa0aa'; for (let i = 0; i < 8; i++) { const a = i * Math.PI / 8; x.beginPath(); x.moveTo(X(cxx) + Math.cos(a) * .32 * u, Y(.055) + Math.sin(a) * .32 * u); x.lineTo(X(cxx) - Math.cos(a) * .32 * u, Y(.055) - Math.sin(a) * .32 * u); x.stroke(); } }
  const A = p('RAnkle'), B = p('LAnkle'), ped = q => [q[0] + f * .06 * u, q[1] + .1 * u];
  limb('LHip', 'LKnee', 62, far); limb('LKnee', 'LAnkle', 42, far); line(far, 30, p('LHeel'), p('LBigToe')); line('#40505a', 14, [bx, by], ped(B));
  const st = [X(sc.seat[0]), Y(sc.seat[1] - .1)], hd = [X(.44), Y(.56)];
  line(L.bike, 24, [bx, by], [X(.42), Y(.46)], [X(-.14), Y(.5)], [bx, by], [X(-.41), Y(.055)], [X(-.14), Y(.5)]); line(L.bike, 17, hd, [X(.6), Y(.055)]); line('#1c262d', 13, [X(-.13), Y(.45)], st); line('#1c262d', 20, [st[0] - f * 46, st[1] - 4], [st[0] + f * 62, st[1]]); line('#1c262d', 13, hd, [p('RElbow')[0] - f * 10, p('RElbow')[1] + 26], [p('RWrist')[0] + f * 45, p('RWrist')[1] + 20]);
  x.beginPath(); x.arc(bx, by, .1 * u, 0, 7); x.lineWidth = 9; x.strokeStyle = '#40505a'; x.stroke(); line('#40505a', 16, [bx, by], ped(A));
  const S0 = p('RShoulder'), H0 = p('RHip'); line(L.kit, 104, [S0[0] - f * 14, S0[1] + 16], [H0[0] + f * 8, H0[1] - 4]);
  const h = p('Head'); limb('RShoulder', 'Head', 44, L.skin); x.fillStyle = L.skin; x.beginPath(); x.arc(h[0] + f * 6, h[1] + 8, 42, 0, 7); x.fill(); x.fillStyle = L.lid; x.beginPath();
  if (L.shape === 'tt') { const c = (...q) => x.bezierCurveTo(...q.map((v, i) => i % 2 ? h[1] + v : h[0] + f * v)); x.moveTo(h[0] + f * 54, h[1] + 4); c(54, -40, 10, -64, -34, -48); c(-76, -34, -116, 2, -136, 34); c(-92, 34, -44, 28, -20, 14); c(6, 2, 30, 2, 54, 4); x.fill(); line('#1c262d', 20, [h[0] + f * 20, h[1] + 10], [h[0] + f * 44, h[1] + 10]); }
  else { x.ellipse(h[0] - f * 12, h[1] - 14, 66, 36, f * -.25, 0, 7); x.fill(); }
  limb('RHip', 'RKnee', 76, '#1c262d'); limb('RKnee', 'RAnkle', 46, L.skin); line('#fff', 32, p('RHeel'), p('RBigToe')); limb('RShoulder', 'RElbow', 44, Me.shade(L.kit, .84)); limb('RElbow', 'RWrist', 32, L.skin);
}
function heroDraw(P, sc, r, i) { const c = $('hero'), x = c.getContext('2d'); x.clearRect(0, 0, c.width, c.height); drawBike(x, P, { ...sc, clear: true }); const q = n => P[F.KP.indexOf('R' + n)];
  x.lineWidth = 6; x.strokeStyle = '#ffd94a'; for (const ch of [['Shoulder', 'Hip', 'Knee', 'Ankle'], ['Shoulder', 'Elbow', 'Wrist']]) { x.beginPath(); ch.forEach((j, k) => x[k ? 'lineTo' : 'moveTo'](...q(j))); x.stroke(); }
  for (const j of F.MOVABLE) { x.beginPath(); x.arc(...q(j), 13, 0, 7); x.fillStyle = '#ff3b47'; x.fill(); x.lineWidth = 4; x.strokeStyle = '#fff'; x.stroke(); }
  const k = q('Knee'), a = Math.round(180 - F.angle(q('Hip'), k, q('Ankle'))) + '°'; x.font = '700 46px system-ui,sans-serif'; const w = x.measureText(a).width; x.fillStyle = '#111a20'; x.beginPath(); x.roundRect(k[0] + 30, k[1] - 38, w + 28, 62, 12); x.fill(); x.fillStyle = '#fff'; x.fillText(a, k[0] + 44, k[1] + 9); }
const demo = F.synth({ noise: 0, seconds: 4, rpm: 60, rate: 30 }); let hf = 0;
(function tick() { if (rider && !$('start').hidden && !$('hero').hidden && !document.hidden) { heroDraw(rider.P[hf % 30], rider.sc); hf++; } if (!matchMedia('(prefers-reduced-motion:reduce)').matches) setTimeout(() => requestAnimationFrame(tick), 60); })();
$('example').onclick = () => { const e = F.synth({ noise: 1.2 }); begin({ track: e.track, size: e.size, frames: null, example: true, scene: e.bike, name: 'Example', note: '', bike: 'tt', effort: 'hard', crank: 170 }); };

/* ---------- stickers: how to place them ---------- */
$('stickBtn').onclick = () => { show('stick'); drawMap(); scrollTo(0, 0); };
$('stickHome').onclick = () => home();
$('stickFile').onclick = () => { $('file').click(); $('stickOn').checked = true; };
$('stickRec').onclick = () => { filmHere(); $('stickOn').checked = true; };
function drawMap() { const c = $('stickMap'), x = c.getContext('2d'), P = demo.track.P[11], q = n => P[F.KP.indexOf('R' + n)]; x.clearRect(0, 0, c.width, c.height); drawBike(x, P, { ...demo.bike, clear: true });
  Object.keys(SPOT).forEach((j, i) => { const [a, b] = q(j), main = i < 3; x.beginPath(); x.arc(a, b, main ? 27 : 21, 0, 7); x.fillStyle = main ? '#7cf53b' : '#fff'; x.fill(); x.lineWidth = 5; x.strokeStyle = '#111a20'; x.stroke(); x.fillStyle = '#111a20'; x.font = `700 ${main ? 34 : 27}px system-ui,sans-serif`; x.textAlign = 'center'; x.fillText(i + 1, a, b + (main ? 12 : 10)); x.textAlign = 'left'; }); }

/* ---------- record a clip here ---------- */
let cam = null, rec = null, recT = 0; const phone = matchMedia('(pointer:coarse)').matches;
function closeCam() { clearTimeout(recT); recT = 0; if (rec) { rec.onstop = null; if (rec.state !== 'inactive') rec.stop(); rec = null; } cam?.getTracks().forEach(t => t.stop()); cam = null; $('cam').srcObject = null; }
$('recBtn').onclick = filmHere; $('shoot').onchange = e => { openFile(e.target.files[0]); e.target.value = ''; };
$('recHome').onclick = () => { const on = $('stickOn').checked; home(); if (on) $('stickBtn').click(); };
function filmHere() { if (phone) return $('shoot').click(); show('record'); scrollTo(0, 0); openCam(); }      // a phone's own camera app films at 60 and focuses better
async function openCam(id) {
  closeCam(); $('recGo').disabled = true; $('recSay').textContent = 'Allow the camera when the browser asks.';
  try {
    if (!navigator.mediaDevices || !self.MediaRecorder) throw new Error('none');
    const c = await navigator.mediaDevices.getUserMedia({ audio: false, video: { ...(id ? { deviceId: { exact: id } } : {}), width: { ideal: 1920 }, height: { ideal: 1080 }, frameRate: { ideal: 60 } } }); if ($('record').hidden) return c.getTracks().forEach(t => t.stop()); cam = c; $('cam').srcObject = c;
    const s = c.getVideoTracks()[0].getSettings(), all = (await navigator.mediaDevices.enumerateDevices()).filter(d => d.kind === 'videoinput'); $('camPick').replaceChildren(...all.map((d, i) => new Option(d.label || `Camera ${i + 1}`, d.deviceId))); $('camPick').value = s.deviceId;
    $('recSay').textContent = `${s.width} × ${s.height}, ${Math.round(s.frameRate || 0)} pictures a second.` + (s.frameRate < 50 ? ' 60 is better: moving feet blur less. A phone clip is the better choice if you can.' : ''); $('recGo').disabled = false;
  } catch (err) { $('recSay').textContent = err.name === 'NotAllowedError' ? 'The camera is blocked. Allow it in the browser\'s site settings, then come back here.' : 'No camera could be opened here. Film with your phone and choose the video instead.'; }
}
$('camPick').onchange = () => openCam($('camPick').value);
let au = null; function beep(f, s) { try { au ||= new AudioContext(); const o = au.createOscillator(), g = au.createGain(); o.frequency.value = f; g.gain.value = .25; o.connect(g).connect(au.destination); o.start(); o.stop(au.currentTime + s); } catch { } }
$('recGo').onclick = () => {
  if (rec) return rec.stop(); if (recT) { clearTimeout(recT); recT = 0; $('count').textContent = ''; $('recGo').textContent = 'Start'; return; }
  let n = +$('wait').value; $('recGo').textContent = 'Stop'; const down = () => { if (n > 0) { $('count').textContent = n; if (n <= 3) beep(660, .15); n--; recT = setTimeout(down, 1000); } else film(); }; down();
};
function film() {
  const type = ['video/mp4;codecs=avc1.640028', 'video/mp4', 'video/webm;codecs=vp9', 'video/webm'].find(t => MediaRecorder.isTypeSupported(t)), parts = []; rec = new MediaRecorder(cam, { mimeType: type, videoBitsPerSecond: 16e6 }); beep(990, .5);
  rec.ondataavailable = e => { if (e.data.size) parts.push(e.data); };
  rec.onstop = () => { clearTimeout(recT); recT = 0; beep(520, .6); $('count').textContent = ''; $('recGo').textContent = 'Start'; const f = new File(parts, `trifit_${new Date().toLocaleDateString('sv')}.${/mp4/.test(type) ? 'mp4' : 'webm'}`, { type: type.split(';')[0] }); f.fresh = true; rec = null; const on = $('stickOn').checked; closeCam(); openFile(f); $('stickOn').checked = on; };
  let left = +$('recLen').value; rec.start(1000); const tickR = () => { $('count').textContent = `● ${left}`; if (left-- <= 0) return rec?.stop(); recT = setTimeout(tickR, 1000); }; tickR();
}

/* ---------- boot ---------- */
history = store.get('history', []); if (!Array.isArray(history)) history = [];
const pf = store.get('prefs', {}); $('crank').replaceChildren(...cranks().map(c => new Option(c + ' mm', c))); $('crank').value = 170;
for (const k of ['bike', 'effort', 'len', 'crank']) if (pf[k]) $(k).value = pf[k];
home(); if (location.hash === '#history' && !$('history').hidden) $('history').scrollIntoView(); Shared.offer($('getApp')); if (history.length) Shared.keep();
if ('serviceWorker' in navigator && isSecureContext) navigator.serviceWorker.register('sw.js').catch(() => {});
/* An app left open for days moves to the new version by itself, but never in the middle of something. Compares the version line of sw.js; Safari's own update check can hang. */
{ let first = null; const look = () => fetch('sw.js', { cache: 'no-store' }).then(r => r.ok ? r.text() : '').then(t => { const v = /V = '(\w+)'/.exec(t)?.[1]; if (!v) return; first ??= v; if (v === first) return; fresh = true;
    if (!$('start').hidden && $('proForm').hidden && !$('proSay').textContent) saving.then(() => location.reload()); }).catch(() => {});
  look(); addEventListener('visibilitychange', () => { if (!document.hidden) look(); }); }
self.__app = { get S() { return S; }, get V() { return V; }, F };     // for the automated checks
})();
