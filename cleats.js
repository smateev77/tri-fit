/* Cleats page: a photo of each sole -> six points by hand -> where the axle sits, and what to change. Nothing is uploaded. */
(() => {
'use strict';
const $ = id => document.getElementById(id), C = self.Cleats, FEET = ['L', 'R'], SIDE = { L: 'left', R: 'right' }, MAX = 1000;
const store = { get(k, d) { try { return JSON.parse(localStorage.getItem('trifit.' + k)) ?? d; } catch { return d; } }, set(k, v) { try { localStorage.setItem('trifit.' + k, JSON.stringify(v)); return true; } catch { return false; } } };
const el = (t, p = {}, ...c) => { const e = Object.assign(document.createElement(t), p); e.append(...c); return e; };
const PAGES = ['start', 'history', 'film', 'points', 'ask', 'result'], show = (...ids) => { for (const i of PAGES) $(i).hidden = !ids.includes(i); scrollTo(0, 0); };
let saved = C.readCleats(store.get('cleats', [])), S = null, foot = 'L', sel = -1, drag = null, unsaved = false;
const fresh = () => ({ shoes: {}, ims: {}, ask: { float: { L: '', R: '' } }, eu: +$('eu').value || 43, type: $('type').value, note: '' });

/* ---------- photos ---------- */
/* a photo, or a drawing of a sole, as a canvas of at most MAX pixels: points are kept in its pixels */
function fit(src, w, h) { const k = Math.min(1, MAX / Math.max(w, h)), c = el('canvas', { width: Math.round(w * k), height: Math.round(h * k) }); c.getContext('2d').drawImage(src, 0, 0, c.width, c.height); return c; }
async function openFile(f, which) {
  if (!f) return; let b; const say = S && !$('points').hidden ? $('markErr') : $('fileErr'); say.textContent = '';
  try { b = await createImageBitmap(f, { imageOrientation: 'from-image' }); } catch { say.textContent = 'This browser can’t open that photo. Save it as JPEG and try again.'; return; }
  S ||= fresh(); S.ims[which] = fit(b, b.width, b.height); b.close?.(); S.shoes[which] = {}; S.example = false; unsaved = true; mark(which);
}
for (const [id, w] of [['fileL', () => 'L'], ['fileR', () => 'R'], ['other', () => foot], ['nextF', () => foot === 'L' ? 'R' : 'L']]) $(id).onchange = e => { const f = e.target.files[0]; e.target.value = ''; if (['fileL', 'fileR'].includes(id)) S = null; openFile(f, w()); };
addEventListener('dragover', e => e.preventDefault()); addEventListener('drop', e => { e.preventDefault(); openFile(e.dataTransfer.files[0], $('points').hidden ? 'L' : foot); });

/* ---------- a drawn sole, for the example and the picture at the top ---------- */
function drawn(f, o) {
  const p = C.sole(f, o), c = el('canvas', { width: 420, height: 900 }), x = c.getContext('2d'), X = (a, m) => [p.heel[0] + p.g * m * p.k, p.heel[1] - a * p.k], L = (o.eu || 43) * 20 / 3;
  const path = (pts) => { x.beginPath(); pts.forEach((q, i) => { const a = X(...q), b = X(...pts[(i + 1) % pts.length]), m = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2]; if (!i) x.moveTo(...m); else x.quadraticCurveTo(...a, ...m); }); x.quadraticCurveTo(...X(...pts[0]), ...(() => { const a = X(...pts[0]), b = X(...pts[1]); return [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2]; })()); x.closePath(); };
  x.fillStyle = '#d9dee1'; x.fillRect(0, 0, 420, 900); path([[L, 18], [L, -14], [L * .88, -40], [L * .66, -50], [L * .42, -34], [L * .2, -38], [0, -26], [0, 26], [L * .2, 38], [L * .45, 24], [L * .66, 46], [L * .88, 44]]); x.fillStyle = '#20282e'; x.fill();
  path([[L * .93, 14], [L * .93, -12], [L * .84, -30], [L * .66, -38], [L * .5, -28], [L * .5, 18], [L * .66, 34], [L * .84, 32]]); x.fillStyle = '#39444c'; x.fill();
  for (const [a, m] of [[203, 42], [181, -46]]) { const q = X(a, m); x.fillStyle = '#f4f1e6'; x.fillRect(q[0] - 15, q[1] - 11, 30, 22); }
  x.save(); x.translate(...p.c); x.rotate(p.r * p.g); const k = p.k; x.fillStyle = '#e9c330'; x.beginPath(); x.roundRect(-31 * k, -12 * k, 62 * k, 40 * k, 9 * k); x.fill(); x.beginPath(); x.roundRect(-20 * k, -36 * k, 40 * k, 34 * k, 10 * k); x.fill();
  x.fillStyle = '#2b3238'; for (const [a, b] of [[0, -20], [-15, 12], [15, 12]]) { x.beginPath(); x.roundRect((a - 4.5) * k, (b - 8) * k, 9 * k, 16 * k, 4 * k); x.fill(); } x.fillStyle = '#111a20'; for (const s of [-1, 1]) x.fillRect(s * 31 * k - (s > 0 ? 7 * k : 0), -.7 * k, 7 * k, 1.4 * k); x.restore();
  return { im: c, p: Object.fromEntries(C.POINTS.map(n => [n, p[n]])) };
}
$('example').onclick = () => { S = fresh(); S.example = true; S.eu = 43; S.type = 'road'; for (const [f, o] of [['L', { fore: 15, turn: 2, side: 1 }], ['R', { fore: 4, turn: 3, side: -1 }]]) { const d = drawn(f, o); S.ims[f] = d.im; S.shoes[f] = d.p; } S.ask = { ball: true, calf: false, knee: false, float: { L: 'both', R: 'in' } }; unsaved = false; results(); };

/* ---------- six points ---------- */
const NAMES = { tip: 'Tip of the shoe', heel: 'Back of the heel', big: 'Big toe joint', little: 'Little toe joint', axleIn: 'Axle, big toe side', axleOut: 'Axle, little toe side' };
const AXLE = { road: s => `Tap the small line or notch on the side edge of the cleat, on the ${s} toe side. It shows where the axle is.`, two: s => `Tap the middle of the cleat bolt on the ${s} toe side.`, play: s => `Tap the edge of the cleat on the ${s} toe side, level with its middle.` };
const PROMPT = { tip: () => 'Tap the very tip of the shoe.', heel: () => 'Tap the very back of the heel.', big: () => 'Tap your mark for the big toe joint, on the inner edge.', little: () => 'Tap your mark for the little toe joint, on the outer edge.', axleIn: () => AXLE[$('type').value]('big'), axleOut: () => AXLE[$('type').value]('little') };
const cv = $('sole'), P = () => S.shoes[foot], next = () => C.POINTS.findIndex(n => !P()[n]), full = f => C.POINTS.every(n => S.shoes[f]?.[n]);
const size = () => { const n = +$('eu').value; return n >= 20 && n <= 55 ? n : 43; }, round = () => $('type').value !== 'road', gauge = f => C.measure(S.shoes[f], f, { eu: S.eu, round: S.type !== 'road' });
function mark(f) { foot = f; sel = next(); $('eu').value = S.eu; $('type').value = S.type; show('points'); draw(); }
function draw() {
  const im = S.ims[foot], dpr = Math.min(2, devicePixelRatio || 1), w = Math.min(cv.parentElement.clientWidth, innerHeight * .74 * im.width / im.height), k = w * dpr / im.width; cv.style.width = w + 'px'; cv.width = Math.round(w * dpr); cv.height = Math.round(im.height * k); cv.k = k / dpr;
  const x = cv.getContext('2d'), p = P(), n = next(), line = (a, b, col) => { if (!p[a] || !p[b]) return; for (const [lw, c] of [[5, 'rgba(0,0,0,.5)'], [2.5, col]]) { x.beginPath(); x.moveTo(p[a][0] * k, p[a][1] * k); x.lineTo(p[b][0] * k, p[b][1] * k); x.lineWidth = lw * dpr; x.strokeStyle = c; x.stroke(); } };
  x.drawImage(im, 0, 0, cv.width, cv.height); line('heel', 'tip', '#fff'); line('big', 'little', '#ffd94a'); line('axleIn', 'axleOut', '#28c8ff');
  C.POINTS.forEach((m, i) => { if (p[m]) dot(x, p[m][0] * k, p[m][1] * k, i === sel ? 9 * dpr : 7 * dpr, TINT[i >> 1], i + 1, dpr, i === 2 || i === 3); });
  const done = n < 0, bad = done ? C.faults(p, foot, C.measure(p, foot, { eu: size(), round: round() })) : []; $('markT').textContent = `${foot === 'L' ? 'Left' : 'Right'} sole`; $('prompt').replaceChildren(el('b', { textContent: done ? 'All six points are in.' : `${n + 1} of 6. ${PROMPT[C.POINTS[n]]()}` }), done ? ' Drag a point if it is not exactly right.' : '');
  $('dots').replaceChildren(...C.POINTS.map((m, i) => el('li', { className: p[m] ? 'in' : i === n ? 'now' : '', textContent: NAMES[m] }))); $('faults').replaceChildren(...bad.map(t => el('li', { textContent: t })));
  const rest = FEET.find(f => f !== foot), have = full(rest); $('undo').disabled = !Object.keys(p).length; $('nextL').hidden = !done || have || bad.length > 0; $('nextL').textContent = `Now the ${SIDE[rest]} sole`; $('toAsk').hidden = !done || bad.length > 0; $('toAsk').textContent = have ? 'Go to the questions' : `Go on without the ${SIDE[rest]} sole`; $('toAsk').classList.toggle('main', have);
}
const TINT = ['#ffffff', '#ffd94a', '#28c8ff'];
function dot(x, a, b, r, col, n, dpr, under) { x.beginPath(); x.arc(a, b, r, 0, 7); x.lineWidth = 4 * dpr; x.strokeStyle = 'rgba(0,0,0,.6)'; x.stroke(); x.lineWidth = 2 * dpr; x.strokeStyle = col; x.stroke(); x.fillStyle = col; x.beginPath(); x.arc(a, b, 1.6 * dpr, 0, 7); x.fill(); if (n) { x.font = `700 ${13 * dpr}px system-ui,sans-serif`; x.textAlign = 'left'; x.textBaseline = 'middle'; x.lineWidth = 3 * dpr; x.strokeStyle = 'rgba(0,0,0,.7)'; const at = under ? [a - 4 * dpr, b + r + 9 * dpr] : [a + r + 4 * dpr, b]; x.strokeText(n, ...at); x.fillText(n, ...at); } }
function lens(p) { const l = $('loupe'), x = l.getContext('2d'), im = S.ims[foot], s = 46; l.hidden = false; l.classList.toggle('r', p[0] < im.width / 2 && p[1] < im.height / 2); x.fillStyle = '#000'; x.fillRect(0, 0, 300, 300); x.drawImage(im, p[0] - s, p[1] - s, 2 * s, 2 * s, 0, 0, 300, 300); x.lineWidth = 2; for (const [c, o] of [['#000', 1.5], ['#fff', 0]]) { x.strokeStyle = c; x.beginPath(); x.moveTo(150 + o, 90); x.lineTo(150 + o, 210); x.moveTo(90, 150 + o); x.lineTo(210, 150 + o); x.stroke(); } }
const at = e => { const r = cv.getBoundingClientRect(); return [(e.clientX - r.left) / cv.k, (e.clientY - r.top) / cv.k]; }, clamp = q => [Math.max(0, Math.min(S.ims[foot].width, q[0])), Math.max(0, Math.min(S.ims[foot].height, q[1]))];
cv.onpointerdown = e => {
  e.preventDefault(); cv.focus({ preventScroll: true }); const q = at(e), near = C.POINTS.map((n, i) => [P()[n] ? Math.hypot(P()[n][0] - q[0], P()[n][1] - q[1]) * cv.k : 1e9, i]).sort((a, b) => a[0] - b[0])[0], n = next();
  /* while points are missing a tap always places the next one: the axle mark can be right beside the tape on the joint */
  if (n < 0 && near[0] < 30) { sel = near[1]; const a = P()[C.POINTS[sel]]; drag = [a[0] - q[0], a[1] - q[1]]; } else if (n >= 0) { sel = n; P()[C.POINTS[n]] = clamp(q); drag = [0, 0]; } else return;
  cv.setPointerCapture(e.pointerId); draw(); lens(P()[C.POINTS[sel]]);
};
cv.onpointermove = e => { if (!drag) return; const q = at(e); P()[C.POINTS[sel]] = clamp([q[0] + drag[0], q[1] + drag[1]]); draw(); lens(P()[C.POINTS[sel]]); };
cv.onpointerup = cv.onpointercancel = () => { drag = null; $('loupe').hidden = true; };
cv.onkeydown = e => { const d = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[e.key], a = P()[C.POINTS[sel]]; if (!d || !a) return; e.preventDefault(); P()[C.POINTS[sel]] = clamp([a[0] + d[0], a[1] + d[1]]); draw(); };
$('undo').onclick = () => { const n = next(), i = n < 0 ? 5 : n - 1; delete P()[C.POINTS[i]]; sel = -1; draw(); };
$('type').onchange = $('eu').oninput = () => { S.type = $('type').value; S.eu = size(); store.set('cleatPrefs', { type: S.type, eu: S.eu }); draw(); }; $('kit').onsubmit = e => e.preventDefault();
addEventListener('resize', () => { if (S && !$('points').hidden) draw(); });

/* ---------- questions ---------- */
for (const f of FEET) $('float' + f).append(...[['', 'I haven’t tried yet'], ['both', 'Yes, both ways'], ['in', 'No, it stops when I turn it in'], ['out', 'No, it stops when I turn it out']].map(([v, t]) => new Option(t, v)));
$('toAsk').onclick = () => { for (const k of ['ball', 'calf', 'knee']) $(k).checked = !!S.ask[k]; for (const f of FEET) { $('float' + f).value = S.ask.float[f] || ''; $('float' + f).parentElement.hidden = !full(f); } $('note').value = S.note; show('ask'); };
$('back').onclick = () => mark(foot);
$('askF').onsubmit = e => { e.preventDefault(); S.ask = { ball: $('ball').checked, calf: $('calf').checked, knee: $('knee').checked, float: { L: $('floatL').value, R: $('floatR').value } }; S.note = $('note').value.trim(); results(); };

/* ---------- results ---------- */
/* the sole upright, toes up, with the strip between the two joints and the axle line */
function picture(c, f, m) {
  const im = S.ims[f], p = S.shoes[f], W = 420, H = 900, x = c.getContext('2d'), L = Math.hypot(p.tip[0] - p.heel[0], p.tip[1] - p.heel[1]), k = 780 / L, a = Math.atan2(p.tip[0] - p.heel[0], p.heel[1] - p.tip[1]); c.width = W; c.height = H; x.fillStyle = '#20282e'; x.fillRect(0, 0, W, H);
  const go = q => { const d = [q[0] - p.heel[0], q[1] - p.heel[1]]; return [W / 2 + (d[0] * Math.cos(a) + d[1] * Math.sin(a)) * k, 840 + (d[1] * Math.cos(a) - d[0] * Math.sin(a)) * k]; };
  if (im) { x.save(); x.translate(W / 2, 840); x.rotate(-a); x.scale(k, k); x.translate(-p.heel[0], -p.heel[1]); x.drawImage(im, 0, 0); x.restore(); }
  const up = mm => 840 - mm * 780 / m.length, st = C.read(m), top = up(m.mid + m.front), low = up(m.mid + m.back), y = up(m.axle), col = { inside: '#1b7a3d', borderline: '#f5a21b', outside: '#d3202f' }[st]; x.fillStyle = 'rgba(60,200,105,.38)'; x.fillRect(0, top, W, low - top); x.strokeStyle = '#7ce79b'; x.lineWidth = 3; x.strokeRect(-5, top, W + 10, low - top);
  for (const n of ['big', 'little']) dot(x, ...go(p[n]), 12, '#ffd94a', '', 2); const i = go(p.axleIn), o = go(p.axleOut), s = (o[1] - i[1]) / (o[0] - i[0] || 1), Y = m.turn === null ? () => y : X => y + s * (X - (go(p.big)[0] + go(p.little)[0]) / 2); for (const [w, t] of [[12, '#fff'], [7, col]]) { x.beginPath(); x.moveTo(0, Y(0)); x.lineTo(W, Y(W)); x.lineWidth = w; x.strokeStyle = t; x.stroke(); }
  const t = `${foot2(f)}: ${short(m)}`; x.font = '700 34px system-ui,sans-serif'; const w = x.measureText(t).width + 36; x.fillStyle = col; x.beginPath(); x.roundRect((W - w) / 2, 836, w, 54, 12); x.fill(); x.strokeStyle = '#fff'; x.lineWidth = 3; x.stroke(); x.fillStyle = st === 'borderline' ? '#111a20' : '#fff'; x.textAlign = 'center'; x.textBaseline = 'middle'; x.fillText(t, W / 2, 864);
}
const foot2 = f => f === 'L' ? 'Left' : 'Right', short = m => { const v = Math.round(m.fore); return v ? `${Math.abs(v)} mm ${v > 0 ? 'ahead' : 'behind'}` : 'middle'; };
const WORD = { inside: 'In range', borderline: 'Borderline', outside: 'Outside' };
/* what the last side view and the last front view say that matters for cleats */
function videos() {
  const s = store.get('history', [])[0], r = store.get('front', []).find?.(q => q?.m?.motion?.trackL != null || q?.m?.motion?.trackR != null), v = { knee: null, track: null, say: [] }, day = d => new Date(d).toLocaleDateString(), link = (t, h) => el('a', { href: h, textContent: t });
  const k = s?.metrics?.knee_extension; if (Number.isFinite(k)) { const t = s.targets?.knee_extension || (s.bike === 'tt' ? { lo: 32, hi: 38 } : { lo: 30, hi: 40 }); v.knee = k > t.hi + 2 ? 'bent' : k < t.lo - 2 ? 'straight' : 'ok'; const toes = s.foot ? ` Foot at the bottom of the stroke: ${Math.abs(Math.round(s.foot[2]))}° toes ${s.foot[2] >= 0 ? 'down' : 'up'}. This should stay about the same after you move a cleat; if the toes point further down, the saddle is probably too high.` : '';
    v.say.push([`Side view, ${day(s.id)}.`, ` Knee, bottom of stroke: ${Math.round(k)}°, ${v.knee === 'ok' ? 'in or close to its range' : `more ${v.knee} than its range of ${Math.round(t.lo)} to ${Math.round(t.hi)}°`}. That decides what to do with the saddle after a cleat moves.${toes}`]); }
  else v.say.push(['Side view: none saved yet.', ' Film one before you move a cleat. Moving it changes how far your leg reaches, and only a side view shows that. ', link('Go to Side view', './')]);
  if (r) { const m = r.m.motion; v.track = { L: m.trackL, R: m.trackR }; v.say.push([`Front view, ${day(r.date || r.id)}.`, ` While pushing: ${FEET.filter(f => v.track[f] != null).map(f => `${SIDE[f]} knee ${C.beside(v.track[f])}`).join(', ')}. A rough reading, and studies don’t agree that it matters, so nothing here is based on it alone.`]); }
  else v.say.push(['Front view: no knee reading yet.', ' A 15-second front video shows whether each knee travels inside or outside the ankle. It is a hint at most. ', link('Go to Front view', 'front.html')]);
  return v;
}
const SCIENCE = [['Power and oxygen', 'Cleats 15 mm forward or back of the ball changed nothing measurable in racers, and neither did a cleat under the arch.', ['small23', 'oxygen07', 'arch09', 'review24']], ['Foot pain', 'Cleats moved back from too far forward: pain fell by 5 points out of 10 in 21 cyclists. There was no comparison group.', ['pain24']],
  ['Achilles tendon', 'Cleats 20 mm back: less stretch in the tendon, same effort, in 10 people new to cycling.', ['achilles26']], ['Running after the bike', 'Undecided. With the cleats back, 7 triathletes ran faster in one study, but 13 ran the same 5 km in another. Don’t move a cleat for this alone.', ['run21', 'run13']],
  ['Turn and free movement', 'No best angle is known. Free turning lowered the twisting load on the knee. Racers’ cleats sat close to straight, toes 1 to 3° out on average.', ['float93', 'float97', 'angle14']], ['Side to side', 'Narrow pedals were a little more efficient. Knee load rose only with very wide pedals. A cleat moves far less than that.', ['width14', 'width24']],
  ['Knee pain', 'Older studies found more inward knee movement in riders with pain. A 2023 study did not. No cleat position is proven to help.', ['knee18', 'knee03', 'knee23']], ['Wedges and insoles', 'They change how the leg moves, but two reviews found too little evidence to say who needs them. This page never suggests one.', ['wedge14', 'wedge16']]];
const source = k => !k.length ? '' : el('p', { className: 'small' }, 'Sources: ', ...k.flatMap((s, i) => [i ? ', ' : '', el('a', { href: C.SRC[s][1], textContent: C.SRC[s][0], target: '_blank', rel: 'noopener' })]));
function results() {
  const feet = FEET.filter(full), m = Object.fromEntries(feet.map(f => [f, gauge(f)])), st = C.overall(m), v = videos(), tips = C.advise(m, S.ask, v), then = S.example ? null : saved.filter(q => q.id !== S.id && q.id < (S.id || Infinity))[0], was = then && Object.fromEntries(FEET.filter(f => then.shoes[f]).map(f => [f, C.measure(then.shoes[f], f, { eu: then.eu, round: then.type !== 'road' })]));
  $('sumChip').className = 'chip ' + st; $('sumChip').textContent = WORD[st]; const off = feet.filter(f => C.read(m[f]) !== 'inside'); $('sumSay').textContent = (S.example ? 'Example. ' : S.id ? new Date(S.id).toLocaleDateString() + (S.note ? `, ${S.note}. ` : '. ') : '') + (!off.length ? `The pedal axle sits under the ball of ${feet.length > 1 ? 'both feet' : `the ${SIDE[feet[0]]} foot`}.` : off.map(f => `The ${SIDE[f]} axle is ${m[f].fore > 0 ? 'ahead of the big' : 'behind the little'} toe joint.`).join(' '));
  $('both').replaceChildren(...feet.map(f => { const c = el('canvas'); c.setAttribute('role', 'img'); c.setAttribute('aria-label', `${foot2(f)} sole: the axle is ${C.where(m[f])} of the ball`); picture(c, f, m[f]); return c; }));
  const tile = (n, val, c = 'none') => el('li', { className: c }, el('b', { textContent: val }), n, ...(c === 'none' ? [] : [el('span', { className: 'say', textContent: ', ' + WORD[c] })])); $('tiles').className = feet.length < 2 ? 'one' : ''; $('tiles').replaceChildren(...feet.flatMap(f => [tile(foot2(f) + ' axle', short(m[f]), C.read(m[f])), tile(foot2(f) + ', turned', m[f].turn === null ? '–' : Math.abs(m[f].turn) < .5 ? '0°' : `${Math.abs(m[f].turn).toFixed(0)}° ${m[f].turn > 0 ? 'out' : 'in'}`), tile(foot2(f) + ', sideways', Math.abs(m[f].side) < 1 ? 'middle' : `${Math.abs(Math.round(m[f].side))} mm ${m[f].side > 0 ? 'in' : 'out'}`)]));
  $('readSay').textContent = `The green strip runs from the little toe joint to the big toe joint. Its middle is the usual starting point. Joints found through a shoe are good to about ±${C.ERR.fore} mm.`;
  const moves = tips.some(t => t.move || /^Turn/.test(t.act)); $('how').textContent = S.ask.knee ? 'Nothing should change on your shoes until the knee is clear.' : moves ? 'Change one thing at a time. Draw around the cleat with a pen first, so that you can go back. Ride easily for a few days before the next change.' : 'Nothing needs to move. A cleat that feels good is best left alone.';
  const row = t => el('li', { className: t.first ? 'first' : '' }, el('h3', { textContent: t.head }), el('p', {}, el('b', { textContent: t.act })), el('p', { textContent: t.why }), source(t.src)), stay = tips.filter(t => /^Leave/.test(t.act) && t.key !== 'saddle'); $('todo').replaceChildren(...tips.filter(t => !stay.includes(t)).map(row)); $('stay').replaceChildren(...stay.map(row)); $('leave').hidden = !stay.length; $('leave').open = stay.length === tips.length; $('leaveT').textContent = `Leave as it is (${stay.length})`;
  $('links').replaceChildren(...v.say.map(([b, ...t]) => el('li', {}, el('b', { textContent: b }), ...t))); $('science').replaceChildren(...SCIENCE.map(([h, t, s]) => el('li', {}, el('b', { textContent: h + '. ' }), t, source(s))));
  const cell = (f, g) => { const d = el('td', {}, el('b', { textContent: m[f] ? g(m[f]) : '–' })); if (m[f] && was?.[f]) d.append(el('small', { textContent: 'before: ' + g(was[f]) })); return d; };
  $('table').tBodies[0].replaceChildren(...[['Axle, forward or back', C.where, `Measured along the shoe from the middle between your two joints. In range up to the joints themselves.`], ['Distance to the big toe joint', q => `${Math.abs(Math.round(q.fore - q.front))} mm ${q.fore > q.front ? 'ahead' : 'behind'}`, 'Many guides put the axle right under this joint, or up to 1 cm behind it.'], ['Turn of the cleat', C.turned, S.type === 'road' ? 'Which way the toes point when the cleat sits straight. Good to about ±2°. Racers were about 1° in to 7° out. Not a target.' : 'Can’t be read for this kind of cleat: the two points are too close together or the cleat is round.'], ['Side to side', C.across, 'Where the middle of the cleat sits across the foot.']].map(([n, g, t]) => el('tr', {}, el('td', { textContent: n }), cell('L', g), cell('R', g), el('td', { textContent: t, className: 'none' }))));
  $('thenSay').textContent = then ? `“Before” is your check of ${new Date(then.id).toLocaleDateString()}. Differences under about 5 mm or 3° can come from marking the joints again.` : ''; if (S.type === 'play') $('thenSay').textContent += ' For this pedal the axle is taken as the middle of the cleat.';
  $('save').hidden = !!S.example || !!S.kept; $('edit').hidden = feet.some(f => !S.ims[f]); $('saved').textContent = S.example ? 'These soles are drawn. Use your own photos to get your own result.' : ''; show('result');
}
$('edit').onclick = () => { S.kept = false; mark(full('L') ? 'L' : 'R'); };
$('save').onclick = async () => {
  const id = S.id ||= Date.now(), c = { id, eu: S.eu, type: S.type, note: S.note, shoes: Object.fromEntries(FEET.filter(full).map(f => [f, S.shoes[f]])), ask: S.ask }; saved = [c, ...saved.filter(q => q.id !== id)].sort((a, b) => b.id - a.id).slice(0, 30);
  if (!store.set('cleats', saved)) { $('saved').textContent = 'This browser would not save it.'; return; } unsaved = false; S.kept = true; $('save').hidden = true; Shared.keep(); const pic = { id: 'c' + id }; for (const f of FEET) if (full(f) && S.ims[f]) pic[f] = S.ims[f].toDataURL('image/jpeg', .8);
  const ok = await Shots.put(pic); for (const k of await Shots.ids()) if (typeof k === 'string' && !saved.some(q => 'c' + q.id === k)) await Shots.drop(k); $('saved').textContent = ok ? 'Saved on this device. After a change, take new photos and compare.' : 'Saved on this device, but without the photos.';
};
async function open(c) {
  const q = await Shots.get('c' + c.id), ims = {}; for (const f of FEET) if (q?.[f] && c.shoes[f]) try { const i = new Image(); i.src = q[f]; await i.decode(); ims[f] = fit(i, i.naturalWidth, i.naturalHeight); } catch { /* shown without the photo */ }
  S = { ...structuredClone(c), ims, kept: true }; unsaved = false; results();
}
function home() { unsaved = false; S = null; hist(); show('start', 'film', ...(saved.length ? ['history'] : [])); }
$('again').onclick = () => { if (unsaved && !S.example && !$('again').dataset.sure) { $('again').dataset.sure = 1; $('again').textContent = 'Not saved. Leave it?'; return; } delete $('again').dataset.sure; $('again').textContent = 'New check'; home(); };
addEventListener('beforeunload', e => { if (unsaved && S && FEET.some(full)) e.preventDefault(); });
function hist() {
  $('hist').replaceChildren(...saved.map(c => { const m = Object.fromEntries(FEET.filter(f => c.shoes[f]).map(f => [f, C.measure(c.shoes[f], f, { eu: c.eu, round: c.type !== 'road' })])), st = C.overall(m);
    return el('li', {}, el('span', {}, el('b', { className: 'chip ' + st, textContent: WORD[st] }), el('button', { type: 'button', className: 'link', textContent: `${new Date(c.id).toLocaleDateString()}${c.note ? ' ' + c.note : ''}: ${Object.entries(m).map(([f, q]) => `${SIDE[f]} ${short(q)}`).join(', ')}`, onclick: () => open(c) })), el('button', { type: 'button', textContent: 'Delete', onclick: e => { if (!e.target.dataset.sure) { e.target.dataset.sure = 1; e.target.textContent = 'Really delete?'; return; } saved = saved.filter(q => q !== c); store.set('cleats', saved); Shots.drop('c' + c.id); home(); } })); }));
}
const pf = store.get('cleatPrefs', {}); if (['road', 'two', 'play'].includes(pf.type)) $('type').value = pf.type; if (pf.eu >= 20 && pf.eu <= 55) $('eu').value = pf.eu; else if (saved[0]) $('eu').value = saved[0].eu;
{ const x = $('heroC').getContext('2d'), c = el('canvas'); S = { shoes: {}, ims: {}, type: 'road', eu: 43 }; FEET.forEach((f, i) => { const d = drawn(f, { fore: i ? 3 : -2, turn: 3 }); S.ims[f] = d.im; S.shoes[f] = d.p; picture(c, f, gauge(f)); x.drawImage(c, i * 420, 0); }); S = null; }
Me.chip(); home();
self.__cleats = { get S() { return S; } };
})();
