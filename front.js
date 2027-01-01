/* Front view page: video or photo -> joints (RTMPose-m) -> outline (RTMDet in the page, or Sapiens2 on this Mac) -> area, drag estimate, advice. Nothing is uploaded. */
(() => {
'use strict';
const $ = id => document.getElementById(id), F = self.Front, N = F.N, PICS = 8, HZ = 10, SECS = 12;
const FILES = { pose: ['vendor/rtmpose-m-halpe26-fp16.onnx', 27863647], seg: ['vendor/rtmdet-ins-tiny-640.onnx', 24032356] };
const KP = { Nose: 0, LShoulder: 5, RShoulder: 6, LElbow: 7, RElbow: 8, LWrist: 9, RWrist: 10, LHip: 11, RHip: 12, LKnee: 13, RKnee: 14, LAnkle: 15, RAnkle: 16, Head: 17 };
const DRAG = ['LShoulder', 'RShoulder', 'LElbow', 'RElbow', 'LWrist', 'RWrist', 'Nose'];
const show = (...ids) => (['start', 'film', 'setup', 'busy', 'review', 'result', 'next', 'history'].forEach(i => { $(i).hidden = !ids.includes(i); }), $('steps').hidden = !['review', 'result', 'next'].includes(ids[0]));
const store = { get(k, d) { try { return JSON.parse(localStorage.getItem('trifit.' + k)) ?? d; } catch { return d; } }, set(k, v) { try { localStorage.setItem('trifit.' + k, JSON.stringify(v)); return true; } catch { return false; } } };
const el = (t, p = {}, ...c) => { const e = Object.assign(document.createElement(t), p); e.append(...c); return e; };
const net = {}; let mac = false, S = null, src = null, stop = false, tab = 0, mode = 'move', saved = store.get('front', []); if (!Array.isArray(saved)) saved = [];

/* ---------- open ---------- */
const v = el('video', { muted: true, playsInline: true, preload: 'auto' }); let url = null;
function openFile(f) {
  if (!f) return; $('fileErr').textContent = ''; if (url) URL.revokeObjectURL(url); url = URL.createObjectURL(f); src = { name: f.name.replace(/\.\w+$/, ''), img: null };
  const ready = (w, h) => { src.w = w; src.h = h; src.ref = [[w * .5, h * .62], [w * .5, h * .92]]; src.hand = 0; $('fromL').hidden = !!src.img; if (!src.img) { $('from').max = Math.max(0, v.duration - 1).toFixed(1); $('from').value = v.duration > 15 ? 2 : 0; } show('setup'); scrollTo(0, 0); return first(); };
  if (f.type.startsWith('image') || /\.(jpe?g|png|heic|webp)$/i.test(f.name)) return createImageBitmap(f, { imageOrientation: 'from-image' }).then(b => { src.img = b; return ready(b.width, b.height); }).catch(() => bad('photo'));
  v.onloadeddata = async () => { v.onloadeddata = null; if (!Number.isFinite(v.duration)) { v.currentTime = 1e7; for (let i = 0; i < 40 && !Number.isFinite(v.duration); i++) await new Promise(r => setTimeout(r, 100)); } if (!v.videoWidth || !Number.isFinite(v.duration)) return bad('video'); ready(v.videoWidth, v.videoHeight); }; v.onerror = () => bad('video'); v.src = url; v.load();
}
function bad(k) { home(); $('fileErr').textContent = `This browser can’t open that ${k}. ` + (k === 'video' ? 'iPhone clips are often HEVC: use Safari or Chrome on a recent phone or Mac, or export it as H.264.' : 'Save it as JPEG and try again.'); }
$('file').onchange = e => { openFile(e.target.files[0]); e.target.value = ''; };
addEventListener('dragover', e => e.preventDefault()); addEventListener('drop', e => { e.preventDefault(); openFile(e.dataTransfer.files[0]); });
const visible = () => document.hidden ? new Promise(r => { const f = () => { if (!document.hidden) { document.removeEventListener('visibilitychange', f); r(); } }; document.addEventListener('visibilitychange', f); }) : null;
async function seek(t) {
  await visible(); let mt = null; const seen = v.requestVideoFrameCallback ? new Promise(r => v.requestVideoFrameCallback((_, m) => { mt = m.mediaTime; r(); })) : null;
  await new Promise(r => { v.addEventListener('seeked', r, { once: true }); v.currentTime = t; }); if (seen) await Promise.race([seen, new Promise(r => setTimeout(r, 250))]); return mt ?? v.currentTime;
}

/* ---------- tyre marks ---------- */
const ref = $('ref'); let still = null, grab = false;
async function first() { if (!src.img) await seek(+$('from').value + .001); still = el('canvas', { width: src.w, height: src.h }); still.getContext('2d').drawImage(src.img || v, 0, 0); $('fromO').textContent = $('from').value + ' s'; drawRef(); }
let busySeek = false; $('from').oninput = async () => { if (busySeek) return; busySeek = true; let a; do { a = $('from').value; await first(); } while (a !== $('from').value); busySeek = false; };
function drawRef() {
  if (!still || $('setup').hidden) return; const dpr = Math.min(2, devicePixelRatio || 1), W = ref.parentElement.clientWidth, w = Math.min(W, innerHeight * .75 * src.w / src.h), k = w * dpr / src.w; ref.style.width = w + 'px'; ref.width = Math.round(w * dpr); ref.height = Math.round(src.h * k); src.k = k / dpr;
  const x = ref.getContext('2d'), [a, b] = src.ref.map(p => p.map(c => c * k)); x.drawImage(still, 0, 0, ref.width, ref.height);
  for (const [lw, c] of [[5, '#000'], [2.5, '#28ffb0']]) { x.lineWidth = lw * dpr; x.strokeStyle = c; x.beginPath(); x.moveTo(...a); x.lineTo(...b); x.stroke(); for (const p of [a, b]) { x.beginPath(); x.arc(...p, 13 * dpr, 0, 7); x.moveTo(p[0] - 26 * dpr, p[1]); x.lineTo(p[0] + 26 * dpr, p[1]); x.stroke(); } }
}
const rp = e => { const r = ref.getBoundingClientRect(); return [(e.clientX - r.left) / src.k, (e.clientY - r.top) / src.k]; };
ref.onpointerdown = e => { e.preventDefault(); ref.focus({ preventScroll: true }); const p = rp(e), d = src.ref.map(q => Math.hypot(q[0] - p[0], q[1] - p[1])); src.hand = d[0] < d[1] ? 0 : 1; grab = true; ref.setPointerCapture(e.pointerId); src.ref[src.hand] = p; src.set = true; drawRef(); };
ref.onpointermove = e => { if (grab) { src.ref[src.hand] = rp(e); drawRef(); } }; ref.onpointerup = ref.onpointercancel = () => { grab = false; };
ref.onkeydown = e => { if (e.key === '1' || e.key === '2') src.hand = +e.key - 1; const d = { ArrowUp: [0, -1], ArrowDown: [0, 1], ArrowLeft: [-1, 0], ArrowRight: [1, 0] }[e.key]; if (!d) return; e.preventDefault(); const s = (e.shiftKey ? 10 : 1) / src.k; src.ref[src.hand] = src.ref[src.hand].map((c, i) => c + d[i] * s); src.set = true; drawRef(); };

/* ---------- models ---------- */
function progress(t, part, text) { $('busyT').textContent = t; $('barI').style.width = Math.round(part * 100) + '%'; $('busyP').textContent = text; }
/* The Mac helper has a much stronger outline model. It is looked for only when the page is served from this computer. */
async function helper() { mac = /^(127\.0\.0\.1|localhost)$/.test(location.hostname) && await fetch('sapiens').then(r => r.json()).then(j => !!j.outline).catch(() => false); }
async function load() {
  await helper(); const want = Object.keys(FILES).filter(k => !net[k] && !(mac && k === 'seg')), all = want.reduce((s, k) => s + FILES[k][1], Shared.RUNTIME[1]); let n = 0; if (!want.length) return;
  const tell = q => progress('Loading the models', q / all * .9, `${(q / 1e6).toFixed(0)} of ${(all / 1e6).toFixed(0)} MB. Only needed the first time.`); ort.env.wasm.wasmBinary ||= await Shared.grab(...Shared.RUNTIME, tell); n = Shared.RUNTIME[1];
  ort.env.wasm.wasmPaths = new URL('vendor/', document.baseURI).href; ort.env.wasm.proxy = true; ort.env.wasm.numThreads = Shared.threads();
  for (const k of want) {
    const was = n, b = await Shared.grab(...FILES[k], q => tell(was + q)); n = was + FILES[k][1];
    net[k] = await ort.InferenceSession.create(b, { executionProviders: ['wasm'], graphOptimizationLevel: 'all' });
  }
}
const canvas = (w, h) => { const c = el('canvas', { width: w, height: h }); return c.getContext('2d', { willReadFrequently: true }); };
const cx = canvas(192, 256);
function tensor(x, w, h, m, s) { const d = x.getImageData(0, 0, w, h).data, n = w * h, o = new Float32Array(3 * n); for (let i = 0; i < n; i++) for (let c = 0; c < 3; c++) o[c * n + i] = (d[4 * i + c] - m[c]) / s[c]; return new ort.Tensor('float32', o, [1, 3, h, w]); }
async function pose(pic, b) {
  const k = 256 / b.h; cx.setTransform(1, 0, 0, 1, 0, 0); cx.fillStyle = '#000'; cx.fillRect(0, 0, 192, 256); cx.setTransform(k, 0, 0, k, 96 - k * b.cx, 128 - k * b.cy); cx.drawImage(pic, 0, 0);
  const o = await net.pose.run({ input: tensor(cx, 192, 256, [123.675, 116.28, 103.53], [58.395, 57.12, 57.375]) }), X = o.simcc_x, Y = o.simcc_y, P = [], C = [];
  const top = (a, off, w) => { let m = -1e9, j = 0; for (let i = 0; i < w; i++) if (a[off + i] > m) { m = a[off + i]; j = i; } return [j / 2, m]; };
  for (let q = 0; q < X.dims[1]; q++) { const [x, a] = top(X.data, q * X.dims[2], X.dims[2]), [y, c] = top(Y.data, q * Y.dims[2], Y.dims[2]); P.push([(x - 96) / k + b.cx, (y - 128) / k + b.cy]); C.push(Math.min(a, c)); }
  return { P, C };
}
const whole = (w, h) => ({ cx: w / 2, cy: h / 2, h: Math.max(h, w * 4 / 3) });
function around(r) { let q = r.P.filter((_, i) => r.C[i] > .3); if (q.length < 6) q = r.P; const x = q.map(p => p[0]), y = q.map(p => p[1]), a = Math.min(...x), b = Math.max(...x), c = Math.min(...y), d = Math.max(...y); return { cx: (a + b) / 2, cy: (c + d) / 2, h: Math.max((d - c) * 1.25, (b - a) * 1.25 * 4 / 3, 40) }; }
/* a square crop of the rider, 1024 x 1024, and the rider's outline in it */
async function look(pic, r, box) {
  const x = canvas(1024, 1024), s = box.h * 1.12, k = 1024 / s, c = N / s, cell = p => [(p[0] - box.cx) * c + N / 2, (p[1] - box.cy) * c + N / 2]; x.fillStyle = '#727272'; x.fillRect(0, 0, 1024, 1024); x.imageSmoothingQuality = 'high'; x.setTransform(k, 0, 0, k, 512 - k * box.cx, 512 - k * box.cy); x.drawImage(pic, 0, 0); x.setTransform(1, 0, 0, 1, 0, 0);
  const f = { pic: x.canvas, J: Object.fromEntries(Object.entries(KP).map(([n, i]) => [n, cell(r.P[i])])), strokes: [], on: true }, raw = await (mac ? strong(f) : light(f)), a = cell([0, 0]), b = cell([src.w, src.h]);
  for (let y = 0; y < N; y++) for (let q = 0; q < N; q++) if (q < a[0] || y < a[1] || q >= b[0] || y >= b[1]) raw[y * N + q] = 0;      // nothing outside the picture
  f.base = F.clean(raw); return paint(f);
}
async function light(f) {
  const x = canvas(640, 640); x.imageSmoothingQuality = 'high'; x.drawImage(f.pic, 0, 0, 640, 640); const d = x.getImageData(0, 0, 640, 640).data, n = 409600, t = new Float32Array(3 * n); for (let i = 0; i < n; i++) { t[i] = (d[4 * i + 2] - 103.53) / 57.375; t[n + i] = (d[4 * i + 1] - 116.28) / 57.12; t[2 * n + i] = (d[4 * i] - 123.675) / 58.395; }
  const o = await net.seg.run({ input: new ort.Tensor('float32', t, [1, 3, 640, 640]) }), m = o.masks.data, ok = []; for (let i = 0; i < o.dets.dims[1]; i++) if (Number(o.labels.data[i]) === 0 && o.dets.data[5 * i + 4] > .25) ok.push(i);
  const j = F.owner(ok.length, (q, u, w) => m[ok[q] * n + Math.min(639, Math.max(0, w * 640 | 0)) * 640 + Math.min(639, Math.max(0, u * 640 | 0))] > .5, f.J); if (j < 0) throw new Error('rider');
  return F.grow(m.subarray(ok[j] * n, (ok[j] + 1) * n), 640, .5);
}
async function strong(f) {
  const b = await new Promise(r => f.pic.toBlob(r, 'image/jpeg', .95)), r = await fetch('outline', { method: 'POST', headers: { 'Content-Type': 'image/jpeg' }, body: b }), j = await r.json(); if (!r.ok || !j.runs) throw new Error('helper'); return F.unrun(j.runs);
}
function paint(f) { f.mask = f.base.slice(); f.strokes.forEach(s => F.paint(f.mask, s)); f.over = null; return f; }

/* ---------- analyse ---------- */
$('opts').onsubmit = async e => {
  e.preventDefault(); stop = false; $('setupErr').textContent = ''; const px = Math.hypot(src.ref[0][0] - src.ref[1][0], src.ref[0][1] - src.ref[1][1]);
  if (!src.set || px < 40) { $('setupErr').textContent = 'Drag the rings onto the top and bottom of the front tyre first.'; return; }
  const o = { dist: +$('dist').value, tyre: +$('tyre').value, kg: +$('kg').value, helmet: $('helmet').value, note: $('note').value.trim() }; store.set('frontPrefs', { ...store.get('frontPrefs', {}), dist: o.dist, tyre: o.tyre, kg: o.kg, helmet: o.helmet });
  show('busy'); scrollTo(0, 0);
  try { if (await analyse(o, px)) { show('review'); modes(); update(); fillAgainst(); unsaved = true; delete $('again').dataset.sure; $('again').textContent = 'New video'; go('review'); } else show('setup'), drawRef(); }
  catch (err) { console.error(err); show('setup'); drawRef(); $('setupErr').textContent = err.message === 'download' || /fetch/i.test(err.message) ? 'The models did not download. Check your connection and try again.' : err.message === 'helper' ? 'The outline helper on this Mac stopped. Close other programs and try again.' : err.message === 'rider' ? 'No rider was found. Use a picture where the whole rider is visible from the front.' : 'Something went wrong while reading the picture. Try a shorter clip or another browser.'; }
};
$('cancel').onclick = () => { stop = true; };
async function analyse(o, px) {
  await load(); if (stop) return false; let b = whole(src.w, src.h), r; const T = { t: [], P: [], B: [] }, from = +$('from').value; if (!src.img) await seek(from + .001);
  for (let i = 0; i < 4; i++) { r = await pose(src.img || v, b); b = around(r); }
  if (F.mean(r.C.slice(5, 11)) < .3) throw new Error('rider');
  if (!src.img) { const n = Math.floor(Math.min(SECS, v.duration - from - .1) * HZ);
    for (let i = 0; i < n; i++) { if (stop) return false; const t = await seek(from + .001 + i / HZ); if (t === T.t.at(-1)) continue; r = await pose(v, b); b = around(r); T.t.push(t); T.B.push(b); T.P.push(Object.fromEntries(Object.entries(KP).map(([k, j]) => [k, r.P[j]]))); progress('Following your movement', i / n * .4, `Picture ${i + 1} of ${n}. Keep this page in front.`); } }
  const box = T.B.length ? { cx: F.med(T.B.map(q => q.cx)), cy: F.med(T.B.map(q => q.cy)), h: F.med(T.B.map(q => q.h)) } : b, at = T.t.length > 20 ? F.spread(T, PICS).map(i => T.t[i]) : [null], s = box.h * 1.12, c = N / s;
  S = { ...o, mac, name: src.name, date: Date.now(), pics: [], T, video: !src.img, moves: {}, edits: [], wheel: src.ref.map(p => [(p[0] - box.cx) * c + N / 2, (p[1] - box.cy) * c + N / 2]) };
  S.px = F.mmpp(F.tyre(o.tyre), px, o.dist, 'hub'); S.mm = S.px / c; const t0 = performance.now();
  for (const t of at) { if (stop) { S = null; return false; } const i = S.pics.length; progress('Tracing your outline', .4 + i / at.length * .6, `Picture ${i + 1} of ${at.length}` + (i ? `, about ${Math.round((performance.now() - t0) / 1000 / i * (at.length - i))} s left` : ''));
    if (t !== null) { await seek(t); r = await pose(v, box); r = await pose(v, around(r)); } S.pics.push(await look(src.img || v, r, box)); }
  S.motion = F.motion(T, S.px, o.dist); tab = 0; $('known').value = ''; $('lowR').value = 0; return true;
}
const J = f => Object.fromEntries(Object.entries(f.J).map(([k, p]) => { const d = S.moves[k] || [0, 0]; return [k, [p[0] + d[0], p[1] + d[1]]]; }));
function update() {
  const on = S.pics.filter(f => f.on); S.reads = on.map(f => F.read(f.mask, J(f), S.wheel[0][1])); S.m = { ...F.summary(S.reads, S.mm, S.dist), motion: S.motion }; S.head = F.med(S.reads.map(r => r.line)); draw(); results();
}

/* ---------- review ---------- */
const MODES = { move: ['Move a point', 'Drag a yellow point if it is not on the shoulder, elbow, wrist or nose. The same shift is used in every picture.'], add: ['Paint a missed part', 'Paint over a part of you that has no colour.'], cut: ['Rub out a wrong part', 'Rub over colour that is not you, such as the bike or the wall.'] };
const btn = (t, on, f) => { const b = el('button', { type: 'button', textContent: t, onclick: f }); b.setAttribute('aria-pressed', on); return b; };
function modes() { $('modes').replaceChildren(...Object.keys(MODES).map(k => btn(MODES[k][0], k === mode, () => { mode = k; $('all').checked = k === 'cut'; modes(); }))); $('modeSay').textContent = MODES[mode][1]; $('brush').hidden = mode === 'move'; }
function tint(f) { if (f.over) return f.over; const x = canvas(N, N), d = x.createImageData(N, N); for (let i = 0; i < N * N; i++) if (f.mask[i]) { const y = i / N | 0, edge = !f.mask[i - 1] || !f.mask[i + 1] || !f.mask[i - N] || !f.mask[i + N]; d.data.set(edge ? [255, 255, 255, 255] : [40, 160, 255, 110], 4 * i); } x.putImageData(d, 0, 0); return f.over = x.canvas; }
const mk = $('mark'); let hold = null;
function draw() {
  const f = S.pics[tab], dpr = Math.min(2, devicePixelRatio || 1), w = Math.min(mk.parentElement.clientWidth, innerHeight * .8, 900); mk.style.width = w + 'px'; mk.width = mk.height = Math.round(w * dpr); const k = mk.width / N, x = mk.getContext('2d'); S.k = w / N;
  x.drawImage(f.pic, 0, 0, mk.width, mk.height); x.drawImage(tint(f), 0, 0, mk.width, mk.height); const j = J(f), r = F.read(f.mask, j);
  x.lineWidth = 2 * dpr; x.strokeStyle = '#ffd94a'; x.setLineDash([8 * dpr, 6 * dpr]); for (const y of [r.top, r.line]) { x.beginPath(); x.moveTo((j.Nose[0] - r.shoulders) * k, y * k); x.lineTo((j.Nose[0] + r.shoulders) * k, y * k); x.stroke(); } x.setLineDash([]);
  x.beginPath(); x.moveTo(j.LElbow[0] * k, j.LElbow[1] * k); x.lineTo(j.RElbow[0] * k, j.RElbow[1] * k); x.stroke();
  for (const n of DRAG) { x.beginPath(); x.arc(j[n][0] * k, j[n][1] * k, 7 * dpr, 0, 7); x.fillStyle = S.moves[n] ? '#28c8ff' : '#ffd94a'; x.fill(); x.strokeStyle = '#111a20'; x.stroke(); }
  $('tabs').replaceChildren(...S.pics.map((p, i) => btn(`${i + 1}${p.on ? '' : ' (out)'}`, i === tab, () => { tab = i; draw(); }))); $('tabs').hidden = S.pics.length < 2; $('undo').disabled = !S.edits.length; $('drop').hidden = S.pics.length < 2; $('drop').textContent = f.on ? 'Leave this picture out' : 'Use this picture again'; $('drop').disabled = f.on && S.pics.filter(p => p.on).length < 2;
  const n = S.edits.length; $('revSay').textContent = n ? `${n} correction${n > 1 ? 's' : ''} made.` : S.pics.length > 1 ? 'Look through all the pictures once.' : 'One photo: the numbers rest on this single moment.';
}
const mp = e => { const r = mk.getBoundingClientRect(); return [(e.clientX - r.left) / S.k, (e.clientY - r.top) / S.k]; };
const stroke = p => { const q = [...p, 7, mode === 'add' ? 1 : 0]; for (const f of hold.on) { f.strokes.push(q); F.paint(f.mask, q); f.over = null; } hold.last = p; };
mk.onpointerdown = e => { e.preventDefault(); const p = mp(e); if (mode !== 'move') { const on = $('all').checked ? S.pics : [S.pics[tab]]; hold = { on, was: on.map(f => f.strokes.length) }; stroke(p); mk.setPointerCapture(e.pointerId); return draw(); }
  const j = J(S.pics[tab]), n = DRAG.map(k => [k, Math.hypot(j[k][0] - p[0], j[k][1] - p[1])]).sort((a, b) => a[1] - b[1])[0]; if (n[1] * S.k > 30) return; S.edits.push({ moves: { ...S.moves } }); hold = { point: n[0] }; mk.setPointerCapture(e.pointerId); };
mk.onpointermove = e => { if (!hold) return; const p = mp(e); if (hold.on) { const a = hold.last, d = Math.hypot(p[0] - a[0], p[1] - a[1]); if (d < 2) return; for (let t = 3; t < d; t += 3) stroke([a[0] + (p[0] - a[0]) * t / d, a[1] + (p[1] - a[1]) * t / d]); stroke(p); return draw(); } const a = S.pics[tab].J[hold.point]; S.moves = { ...S.moves, [hold.point]: [p[0] - a[0], p[1] - a[1]] }; draw(); };
mk.onpointerup = mk.onpointercancel = () => { if (!hold) return; if (hold.on) S.edits.push(hold); hold = null; update(); };
$('undo').onclick = () => { const e = S.edits.pop(); if (!e) return; if (e.moves) S.moves = e.moves; else e.on.forEach((f, i) => { f.strokes.length = e.was[i]; paint(f); }); update(); };
$('drop').onclick = () => { S.pics[tab].on = !S.pics[tab].on; update(); };

/* ---------- results ---------- */
const beside = x => Math.abs(x) < 2.5 ? 'in line' : `${(Math.abs(x) / 10).toFixed(1)} cm ${x > 0 ? 'inside' : 'outside'}`, cm = x => (x / 10).toFixed(1) + ' cm', m2 = x => x.toFixed(3) + ' m²', race = () => ({ W: +$('watts').value || 180, kg: S.kg + (+$('gear').value || 11), km: +$('km').value });
const known = () => { if (S.known) store.set('frontCd', { cda: S.known, area: S.m.area }); return store.get('frontCd', null); };       // entered in this session: follows later outline corrections
const mins = x => { const s = Math.abs(x) * 60; return s < 90 ? `${Math.round(s / 5) * 5} s` : `${Math.abs(x).toFixed(1)} min`; };
function results() {
  const m = S.m, d = S.d = F.drag(m.area, known()), then = saved.find(s => String(s.id) === $('against').value), R = race();
  $('head1').textContent = `Estimated drag area: ${d.mid.toFixed(2)} m²`;
  $('head2').textContent = (d.own ? `Based on your own measured value, so ${d.lo.toFixed(2)} to ${d.hi.toFixed(2)}. ` : `The true value is probably between ${d.lo.toFixed(2)} and ${d.hi.toFixed(2)}. `) + `Your body and helmet show ${m2(m.area)} to the wind. ` + (d.own ? '' : 'The range is wide because two riders with the same outline can differ that much. Changes between your own clips are far more reliable.');
  const rows = [['Frontal area', m2, 'area', `About ${F.expected(S.kg).toFixed(2)} is typical for your weight on aerobars.`], ['Above the front tyre', m2, 'upper', 'The part your cockpit changes. Used when you compare.'], ['Helmet above shoulders', cm, 'up', 'Lower usually means less drag.'], ['Head, share of outline', x => Math.round(x * 100) + '%', 'headShare', 'The part you can hide by tucking in.'],
    ['Between the elbows', cm, 'elbows', 'Scanned time-trial riders average 21 cm.'], ['Elbows to shoulders', x => x.toFixed(2), 'ratio', 'The same riders average 0.57.'], ['Widest at the shoulders', cm, 'width', 'Shrugging forward makes it smaller.'], ['Hands above elbows', x => x < 0 ? cm(-x) + ' below' : cm(x), 'hands', 'Kona pros tilt the forearms by about 18°.'], ['Shoulder tilt', x => Math.abs(x).toFixed(1) + '°', 'tilt', 'Over 3° can mean uneven pads or a tight side.']];
  if (m.motion) rows.push(['Head movement', cm, 'bob', 'Small is steady.'], ['Left knee, side to side', cm, 'kneeL', ''], ['Right knee, side to side', cm, 'kneeR', Math.abs(m.motion.kneeL - m.motion.kneeR) > 15 ? 'The two knees travel differently.' : 'Both knees travel alike.'], ...['L', 'R'].map(f => [`${f === 'L' ? 'Left' : 'Right'} knee while pushing`, beside, 'track' + f, f === 'L' ? 'Compared with the ankle. A rough reading, used on the Cleats page.' : '']));
  const get = (o, k) => o[k] ?? o.motion?.[k]; $('thWas').hidden = !then;
  $('table').tBodies[0].replaceChildren(...rows.map(([n, f, k, t]) => { const a = get(m, k), w = then && get(then.m, k); return el('tr', {}, el('td', { textContent: n }), el('td', {}, el('b', { textContent: a == null ? '–' : f(a) })), ...(then ? [el('td', { textContent: w == null ? '–' : f(w) })] : []), el('td', { textContent: t, className: 'none' })); }));
  if (then) { const c = F.compare(then.m, m), a = F.drag(then.m.area, known()).mid, b = F.drag(then.m.area * (1 + c.pct / 100), known()).mid, dt = F.minutes(R.km, R.W, b, R.kg) - F.minutes(R.km, R.W, a, R.kg); $('cmpSay').textContent = c.real ? `Your outline above the front tyre changed by ${Math.abs(c.pct).toFixed(1)}% of your whole area: ${c.pct < 0 ? 'smaller' : 'bigger'}. If drag follows, that is about ${mins(dt)} ${dt < 0 ? 'faster' : 'slower'} over ${R.km} km.` : `The outline changed by ${Math.abs(c.pct).toFixed(1)}%. That is within what filming twice can give, so treat the two as equal.`; if (then.dist && Math.abs(then.dist - S.dist) > .3) $('cmpSay').textContent += ' The phone stood at a different distance, which makes this less certain.'; if (then.mac !== S.mac) $('cmpSay').textContent += ' The two were traced by different models, so trace one of them again before you trust the change.'; } else $('cmpSay').textContent = '';
  const e = m.area / F.expected(S.kg) - 1, w = S.wheel, slant = Math.abs(w[0][0] - w[1][0]) / Math.abs(w[1][1] - w[0][1]), ck = [[S.dist >= 4.5, `Phone ${S.dist} m away.`, `Phone only ${S.dist} m away: near parts look too big. Use 5 m or more.`], [Math.abs(e) < .3, 'The area fits your weight.', `The area is ${Math.round(Math.abs(e) * 100)}% ${e > 0 ? 'above' : 'below'} what your weight suggests. Check the tyre marks, the distance and the outline.`], [slant < .06, 'Front wheel upright.', 'The front wheel leans or is turned. Film with the bike vertical.'],
    [Math.abs(m.off) < 40, 'Head in the middle.', `Your head sits ${cm(Math.abs(m.off))} off centre, or the phone was not straight ahead.`], [S.pics.length > 3, `${S.reads.length} pictures used` + (m.areaSd ? `, area steady to ±${(m.areaSd / m.area * 100).toFixed(1)}%.` : '.'), 'A single picture. A 15-second video averages over the pedal stroke.'], [S.mac, 'Traced by the strong model on this Mac.', 'Traced by the light model. It can miss a leg hidden behind the wheel, about 4% of the area.']];
  $('checks').replaceChildren(...ck.map(([ok, a, b]) => el('li', { className: ok ? '' : b.startsWith('Traced') ? 'info' : 'no', textContent: ok ? a : b })));
  $('tips').replaceChildren(...F.tips(m, { helmet: S.helmet }).map(t => el('li', {}, el('h3', { textContent: t.title }), el('p', { textContent: t.now, className: 'small' }), el('p', {}, el('b', { textContent: t.act })), el('p', { textContent: t.why }), ...(t.gain ? [el('p', { textContent: gain(t.gain, d, R) })] : []), el('p', { className: 'small', textContent: t.care || '' }), el('p', { className: 'small' }, 'Sources: ', ...t.src.flatMap((s, i) => [i ? ', ' : '', el('a', { href: F.SRC[s][1], textContent: F.SRC[s][0], target: '_blank', rel: 'noopener' })])))));
  drawRace();
}
function gain([a, b], d, R) { const f = p => F.minutes(R.km, R.W, d.mid, R.kg) - F.minutes(R.km, R.W, d.mid * (1 - p / 100), R.kg); return `Seen in studies: ${a ? `${a} to ${b}%` : `up to ${b}%`} less drag. For you that would be ${a ? `${mins(f(a))} to ` : 'at most '}${mins(f(b))} over ${R.km} km.`; }
function drawRace() {
  const R = race(), d = S.d, t = F.minutes(R.km, R.W, d.mid, R.kg), low = +$('lowR').value, cells = low / (S.mm * (S.dist + F.DEPTH.head) / (S.dist + F.DEPTH.body)); $('lowO').textContent = low / 10 + ' cm';
  const on = S.pics.filter(f => f.on), share = low ? F.mean(on.map((f, i) => F.lower(f.mask, S.reads[i].line, cells) / S.reads[i].area)) : 1, d2 = F.drag(S.m.area * share, known()).mid, t2 = F.minutes(R.km, R.W, d2, R.kg), h = x => { const n = Math.round(x); return `${Math.floor(n / 60)} h ${String(n % 60).padStart(2, '0')}`; };
  $('raceSay').textContent = `${R.W} W moves you at about ${(F.speed(R.W, d.mid, R.kg) * 3.6).toFixed(1)} km/h, ${h(t)} for ${R.km} km. ` + (low ? `With the head ${low / 10} cm lower the outline shrinks by ${((1 - share) * 100).toFixed(1)}%, worth about ${mins(t - t2)} if drag follows the outline.` : '1% less drag is worth about ' + mins(t - F.minutes(R.km, R.W, d.mid * .99, R.kg)) + '.');
  store.set('frontPrefs', { ...store.get('frontPrefs', {}), watts: $('watts').value, gear: $('gear').value, km: $('km').value });
}
$('race').onsubmit = e => e.preventDefault(); $('lowR').oninput = drawRace; for (const i of ['watts', 'gear', 'km']) $(i).onchange = () => S && results(); $('known').onchange = () => { S.known = +$('known').value || 0; if (!S.known) localStorage.removeItem('trifit.frontCd'); results(); }; $('against').onchange = results;
function fillAgainst() { const k = $('against').value; $('against').replaceChildren(new Option('Nothing', ''), ...saved.map(s => new Option(`${new Date(s.date).toLocaleDateString()} ${s.note || s.name}`, s.id))); $('against').value = saved.some(s => String(s.id) === k) ? k : ''; }
$('save').onclick = () => { const s = { id: S.id ||= Date.now(), date: S.date, name: S.name, note: S.note, dist: S.dist, mac: S.mac, tyre: S.tyre, helmet: S.helmet, kg: S.kg, m: S.m, cda: S.d.mid }; saved = [s, ...saved.filter(q => q.id !== s.id)].slice(0, 60); unsaved = !store.set('front', saved); $('saved').textContent = !unsaved ? 'Saved on this device. Change one thing, film again and compare.' : 'This browser would not save it. Download the data instead.'; hist(); fillAgainst(); };
function hist() { $('hist').replaceChildren(...saved.map(s => el('li', {}, el('span', { textContent: `${new Date(s.date).toLocaleDateString()} ${s.note || s.name}: ${m2(s.m.area)} outline, drag area about ${s.cda.toFixed(2)} m²` }), el('button', { type: 'button', textContent: 'Delete', onclick: () => { saved = saved.filter(q => q !== s); store.set('front', saved); hist(); $('history').hidden = !saved.length; } })))); }
const give = Shared.give;
$('json').onclick = () => give(new Blob([JSON.stringify({ date: new Date(S.date).toISOString(), note: S.note, setup: { distance_m: S.dist, tyre: S.tyre, kg: S.kg, helmet: S.helmet }, measures: S.m, drag: S.d }, null, 1)], { type: 'application/json' }), 'trifit_front.json'); $('pic').onclick = () => mk.toBlob(b => give(b, 'trifit_front.png'));
$('again').onclick = () => { if (unsaved && !$('again').dataset.sure) { $('again').dataset.sure = 1; $('again').textContent = 'Not saved. Leave it?'; return; } home(); }; addEventListener('resize', () => { drawRef(); if (S?.m && !$('review').hidden) draw(); });
const go = s => { show(s); for (const b of $('steps').children) b.dataset.step === s ? b.setAttribute('aria-current', 'step') : b.removeAttribute('aria-current'); if (s === 'review') draw(); scrollTo(0, 0); };
for (const b of $('steps').children) b.onclick = () => go(b.dataset.step); $('ok').onclick = () => go('result'); $('toNext').onclick = () => go('next');
let unsaved = false; addEventListener('beforeunload', e => { if (unsaved) e.preventDefault(); });     // a finished analysis is not lost by a stray tap
function home() { unsaved = false; S = null; show('start', 'film', ...(saved.length ? ['history'] : [])); scrollTo(0, 0); }

const pf = store.get('frontPrefs', {}); for (const k of ['dist', 'tyre', 'kg', 'helmet', 'watts', 'gear', 'km']) if (pf[k]) $(k).value = pf[k]; const own = store.get('frontCd', null); if (own) $('known').placeholder = 'using your saved value';
{ const p = Me.read(), l = p.look && Me.look(p); Me.chip(p); if (l) { $('heroF').style.setProperty('--blue', l.kit); $('heroF').querySelector('.h').style.fill = l.lid; } }     // the drawn rider wears the user's colours
hist(); home(); if ('serviceWorker' in navigator && isSecureContext) navigator.serviceWorker.register('sw.js').catch(() => {});
self.__front = { get S() { return S; }, F, net, load, pose, around, whole, look };                 // for the automated checks
})();
