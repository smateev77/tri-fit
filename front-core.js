/* Tri Fit, front view: outline -> frontal area -> drag area, and what to try next. No DOM, no network.
   A mask is a Uint8Array of N x N cells over a square crop of the picture; joints are in the same cells, y down. */
(function (root) {
'use strict';
const N = 512;
/* Distance from the front hub back to each part of the rider, metres, for a rider on aerobars. A thing nearer the camera looks bigger. */
const DEPTH = { hub: 0, pads: .47, head: .5, shoulder: .62, body: .6, knee: .8, ankle: .55 };
/* Frontal area of a bicycle without rider: 0.117 to 0.124 m2 in every position (Heil 2002). */
const BIKE = .12;
/* Drag coefficient of rider plus bike. .62 = one rider in a tunnel in the time-trial position (Defraeye 2010, 0.211 / 0.34).
   .76 = 19 riders measured on the road, their body area plus BIKE (Peterman 2015, 0.349 / 0.458); riders spread about 12% around that. */
const CD = { mid: .67, lo: .58, hi: .80 };
const tyre = w => 622 + 2 * w;                                                    // mm, outside diameter of a 700C tyre
const mean = a => a.reduce((s, v) => s + v, 0) / a.length;
const sd = a => { const m = mean(a); return Math.sqrt(mean(a.map(v => (v - m) ** 2))); };
const med = a => { const b = [...a].sort((x, y) => x - y), n = b.length; return n % 2 ? b[(n - 1) / 2] : (b[n / 2 - 1] + b[n / 2]) / 2; };
const q = (a, p) => { const b = [...a].sort((x, y) => x - y), i = p * (b.length - 1), j = Math.floor(i); return b[j] + (b[Math.min(j + 1, b.length - 1)] - b[j]) * (i - j); };
/* mm for one picture pixel at a part of the rider, from a thing of known length `len` that measures `px`, `dist` metres from the camera to the front hub */
const mmpp = (len, px, dist, at = 'body', part = 'body') => len / px * (dist + DEPTH[part]) / (dist + DEPTH[at]);

/* outline model output (size s x s, inside = above `cut`) -> N x N mask, smooth edge */
function grow(l, s, cut = 0) {
  const o = new Uint8Array(N * N), k = s / N;
  for (let y = 0; y < N; y++) { const v = Math.max(0, Math.min(s - 1, (y + .5) * k - .5)), y0 = Math.floor(v), y1 = Math.min(s - 1, y0 + 1), b = v - y0;
    for (let x = 0; x < N; x++) { const u = Math.max(0, Math.min(s - 1, (x + .5) * k - .5)), x0 = Math.floor(u), x1 = Math.min(s - 1, x0 + 1), a = u - x0;
      if ((l[y0 * s + x0] * (1 - a) + l[y0 * s + x1] * a) * (1 - b) + (l[y1 * s + x0] * (1 - a) + l[y1 * s + x1] * a) * b > cut) o[y * N + x] = 1; } }
  return o;
}
/* several people in the picture: which mask holds the rider's joints? get(k, x, y) reads mask k at a place given as a share of the crop */
const BODY = ['LShoulder', 'RShoulder', 'LElbow', 'RElbow', 'LHip', 'RHip', 'LKnee', 'RKnee', 'Nose'];
function owner(n, get, J) { let best = -1, top = 0; for (let k = 0; k < n; k++) { const c = BODY.reduce((t, b) => t + (J[b] && get(k, J[b][0] / N, J[b][1] / N) ? 1 : 0), 0); if (c > top) { top = c; best = k; } } return best; }
/* mask as text: run lengths, row by row, starting with empty */
function unrun(r) { const o = new Uint8Array(N * N); let i = 0, v = 0; for (const n of r) { if (v) o.fill(1, i, i + n); i += n; v ^= 1; } return o; }
/* one brush stroke; v = 1 adds, 0 removes */
function paint(m, [x, y, r, v]) { for (let j = Math.max(0, Math.floor(y - r)); j < Math.min(N, y + r); j++) for (let i = Math.max(0, Math.floor(x - r)); i < Math.min(N, x + r); i++) if ((i + .5 - x) ** 2 + (j + .5 - y) ** 2 <= r * r) m[j * N + i] = v; }
/* drop loose specks, fill pinholes; pieces far to the side of the biggest one are somebody else */
function clean(m, speck = .004) {
  const lab = new Int32Array(N * N), st = new Int32Array(N * N), size = [0], val = [0]; let n = 0;
  for (let i = 0; i < N * N; i++) if (!lab[i]) { n++; const v = m[i]; let p = 0, c = 0; st[p++] = i; lab[i] = n;
    while (p) { const j = st[--p]; c++; const x = j % N; for (const k of [x ? j - 1 : -1, x < N - 1 ? j + 1 : -1, j - N, j + N]) if (k >= 0 && k < N * N && !lab[k] && m[k] === v) { lab[k] = n; st[p++] = k; } }
    size[n] = c; val[n] = v; }
  let all = 0, big = 0; for (let i = 1; i <= n; i++) if (val[i]) { all += size[i]; if (!big || size[i] > size[big]) big = i; }
  const x0 = new Float64Array(n + 1).fill(N), x1 = new Float64Array(n + 1); for (let i = 0; i < N * N; i++) { const l = lab[i], x = i % N; if (x < x0[l]) x0[l] = x; if (x > x1[l]) x1[l] = x; }
  for (let i = 1; i <= n; i++) if (val[i] && (x0[i] < x0[big] - 12 || x1[i] > x1[big] + 12)) size[i] = -1;
  const o = new Uint8Array(N * N); for (let i = 0; i < N * N; i++) { const l = lab[i], small = size[l] < speck * all; o[i] = val[l] ? (small ? 0 : 1) : (small ? 1 : 0); }
  return o;
}
const count = m => { let c = 0; for (let i = 0; i < m.length; i++) c += m[i]; return c; };
const topAt = (m, x, w = 6) => { let a = []; for (let c = Math.max(0, Math.round(x) - w); c <= Math.min(N - 1, Math.round(x) + w); c++) for (let y = 0; y < N; y++) if (m[y * N + c]) { a.push(y); break; } return a.length ? med(a) : null; };
/* bar = height of the top of the front tyre: below it one leg is half hidden by the wheel, so changes are judged above it.
   one picture: J = {Head,Nose,LShoulder,RShoulder,LElbow,RElbow,LWrist,RWrist} in cells. Everything comes back in cells. */
function read(m, J, bar = N) {
  const sx = [J.LShoulder[0], J.RShoulder[0]], span = Math.abs(sx[0] - sx[1]), hx = J.Nose[0], tops = sx.map(x => topAt(m, x)).filter(v => v !== null);
  const line = tops.length ? mean(tops) : mean([J.LShoulder[1], J.RShoulder[1]]), top = Math.min(...[-.12, 0, .12].map(f => topAt(m, hx + f * span) ?? 1e9)), el = mean([J.LElbow[1], J.RElbow[1]]);
  let head = 0, upper = 0, width = 0;
  for (let y = 0; y < N; y++) { let a = -1, b = -1, c = 0; for (let x = 0; x < N; x++) if (m[y * N + x]) { if (a < 0) a = x; b = x; c++; } if (y < line) head += c; if (y < bar) upper += c; if (y >= line && y < el && a >= 0) width = Math.max(width, b - a + 1); }
  return { area: count(m), head, upper, width, line, top, up: line - top, shoulders: span, elbows: Math.abs(J.LElbow[0] - J.RElbow[0]), hands: el - mean([J.LWrist[1], J.RWrist[1]]), face: mean([J.LWrist[1], J.RWrist[1]]) - J.Nose[1],
    tilt: Math.atan2(J.LShoulder[1] - J.RShoulder[1], Math.abs(span) || 1) * 180 / Math.PI, off: hx - mean(sx) };
}
/* what the outline would be with the head d cells lower: the part above the shoulders slides down behind what is already there */
function lower(m, line, d) {
  const L = Math.round(line); d = Math.round(d); let c = 0;
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) if ((y >= L && m[y * N + x]) || (y - d >= 0 && y - d < L && m[(y - d) * N + x])) c++;
  return c;
}
/* all pictures: reads = [read()], mm = mm per cell at the body, z = dist to the hub in metres */
function summary(reads, mm, z) {
  const at = p => mm * (z + DEPTH[p]) / (z + DEPTH.body), g = k => med(reads.map(r => r[k])), A = reads.map(r => r.area * mm * mm / 1e6), area = mean(A);
  return { n: reads.length, area, areaSd: reads.length > 1 ? sd(A) : null, headShare: g('head') / g('area'), upper: mean(reads.map(r => r.upper * mm * mm / 1e6)), up: g('up') * at('head'), shoulders: g('shoulders') * at('shoulder'), width: g('width') * at('shoulder'),
    elbows: g('elbows') * at('pads'), hands: g('hands') * at('pads'), face: g('face') * at('pads'), ratio: g('elbows') * at('pads') / (g('shoulders') * at('shoulder')), tilt: g('tilt'), off: g('off') * at('head') };
}
/* How far the knee is inside (+) or outside (-) the ankle while that leg pushes down, mm; null when the clip is too short. The middle between
   the two ankles stands for the middle of the bike. Rough: two automatic points and two assumed distances from the camera. */
function inward(T, px, z, leg) {
  const at = p => px * (z + DEPTH[p]) / (z + DEPTH.body), c = (med(T.P.map(p => p.LAnkle[0])) + med(T.P.map(p => p.RAnkle[0]))) / 2, k = T.P.map(p => p[leg + 'Knee']), a = T.P.map(p => p[leg + 'Ankle']), y = k.map(p => p[1]), lo = q(y, .2), hi = q(y, .8), v = [];
  for (let i = 1; i < k.length - 1; i++) if (y[i + 1] > y[i - 1] && y[i] > lo && y[i] < hi) v.push(Math.abs(a[i][0] - c) * at('ankle') - (k[i][0] - c) * Math.sign(a[i][0] - c) * at('knee'));
  return v.length < 8 ? null : med(v);
}
/* movement through the clip. T = {t, P:[frame][name][x,y]} in picture pixels, px = mm per picture pixel at the body */
function motion(T, px, z) {
  if (T.t.length < 20) return null; const at = p => px * (z + DEPTH[p]) / (z + DEPTH.body), col = (n, d) => T.P.map(p => p[n][d]);
  const calm = a => a.map((v, i) => v - med(a.slice(Math.max(0, i - 15), i + 16)));                 // leave slow drift out of the bobbing
  const kn = n => { const x = col(n, 0); return (q(x, .95) - q(x, .05)) * at('knee'); };
  const hx = col('Nose', 0), hy = col('Nose', 1);
  return { bob: Math.hypot(sd(calm(hx)), sd(calm(hy))) * at('head'), drift: (q(hy, .95) - q(hy, .05)) * at('head'), kneeL: kn('LKnee'), kneeR: kn('RKnee'), knees: Math.abs(med(col('LKnee', 0)) - med(col('RKnee', 0))) * at('knee'), trackL: inward(T, px, z, 'L'), trackR: inward(T, px, z, 'R') };
}
/* Pictures spread evenly over the pedal stroke: half with the left knee going up, half going down, at even steps of height. */
function spread(T, n) {
  const s = T.P.map(p => p.LKnee[1] - p.RKnee[1]), up = [], dn = []; for (let i = 1; i < s.length - 1; i++) (s[i + 1] < s[i - 1] ? up : dn).push(i);
  const take = (a, k) => { a.sort((i, j) => s[i] - s[j]); return Array.from({ length: Math.min(k, a.length) }, (_, i) => a[Math.floor((i + .5) / k * a.length)]); };
  const h = n >> 1, u = Math.max(Math.min(up.length, n - h), n - dn.length); return [...new Set([...take(up, u), ...take(dn, n - u)])].filter(i => i !== undefined).sort((a, b) => a - b);
}
/* drag area from body area. known = { cda, area } from a day when both were measured gives the rider's own coefficient */
function drag(area, known) {
  const A = area + BIKE; if (known && known.cda > 0 && known.area > 0) { const c = known.cda / (known.area + BIKE); return { cd: c, mid: c * A, lo: c * A * .95, hi: c * A * 1.05, own: true }; }
  return { cd: CD.mid, mid: CD.mid * A, lo: CD.lo * A, hi: CD.hi * A, own: false };
}
/* body and helmet area expected for this weight on aerobars: Heil 2001, trunk 15 deg, seat tube 76; r2 .73, standard error .017 m2 */
const expected = (kg, trunk = 15, seat = 76) => .00433 * seat ** .172 * trunk ** .0965 * kg ** .762;
/* flat road, no wind */
function speed(W, cda, kg, o = {}) { const { rho = 1.2, crr = .004, eff = .975 } = o; let a = 0, b = 40; for (let i = 0; i < 60; i++) { const v = (a + b) / 2; (.5 * rho * cda * v ** 3 + crr * kg * 9.81 * v > W * eff) ? b = v : a = v; } return (a + b) / 2; }
const minutes = (km, W, cda, kg, o) => km * 1000 / speed(W, cda, kg, o) / 60;

/* What to try, best first. gain = change in drag seen in the source, percent; it is not a promise for this rider. */
const SRC = {
  arms25: ['Arm position, time trial, 2025', 'https://doi.org/10.1007/s12283-025-00495-7'], head18: ['Helmets and head position, 2018', 'https://doi.org/10.1016/j.jbiomech.2017.10.042'], a2: ['One rider’s tunnel session, 2021', 'https://fitwerx.com/relentless-pursuit-of-performance-deans-latest-a2-wind-tunnel-trip/'],
  gcm: ['Average scanned time-trial rider, 2024', 'https://doi.org/10.1016/j.jweia.2024.105829'], arms14: ['Arm spacing in a team pursuit, 2014', 'https://doi.org/10.1115/1.4025792'], pro12: ['Nine professionals in a tunnel, 2012', 'https://doi.org/10.1123/jab.28.3.317'],
  tail24: ['Long and short tails, 2024', 'https://doi.org/10.37934/arfmts.125.1.127138'], road20: ['Standard and aero road helmet, 2020', 'https://doi.org/10.3934/biophy.2020005'], fint: ['Best trunk angle by speed, 2014', 'https://doi.org/10.1016/j.jbiomech.2014.02.029'], stack24: ['Handlebar height, nine riders, 2024', 'https://doi.org/10.1007/s12283-023-00446-0'],
  kona: ['Fifteen pro men in Kona, 2026', 'https://oriolgili.com/kona-2026-pro-aero-positions/'], reps: ['Repeating a position, 2024', 'https://doi.org/10.21203/rs.3.rs-5490335/v1'] };
function tips(m, o = {}) {
  const cm = v => (v / 10).toFixed(v < 100 ? 1 : 0), out = [], add = (key, rank, title, now, act, why, gain, src, care) => out.push({ key, rank, title, now, act, why, gain, src, care });
  const high = m.up > 200, low = m.up < 110;
  add('head', high ? 0 : low ? 6 : 1, 'Head height', `Helmet top ${cm(m.up)} cm above the shoulders; ${Math.round(m.headShare * 100)}% of your outline.`,
    low ? 'Already low. Keep it, and check you can still see the road ahead.' : 'Drop the head between the shoulders by 2 cm, as if pulling your neck in. Look up with your eyes, not your chin.',
    'Moving only the head changed total drag by up to 6.4% in a computer study. A rider in a tunnel gained about 1% from tucking it.', low ? null : [1, 6.4], ['head18', 'a2'], 'If you can’t hold it for 20 minutes without neck pain, it is too low for a long race.');
  const lowHands = m.hands < 60;
  add('hands', lowHands ? 2 : 3, 'Hand height', `Hands ${m.hands >= 0 ? cm(m.hands) + ' cm above' : cm(-m.hands) + ' cm below'} the elbows, ${m.face >= 0 ? cm(m.face) + ' cm below' : cm(-m.face) + ' cm above'} the nose.`,
    m.face < 40 ? 'Your hands already reach your face. Go no higher.' : `Tilt the extensions so the hands rise ${lowHands ? '3 cm' : '2 cm'}, towards the gap under your chin.`,
    'Higher hands together with narrower elbows gave the lowest drag in the 2025 arm study: 11.2% less, for one modelled rider at 50 km/h with no side wind. One rider in a tunnel gained about 1% from the hands alone, so that is the figure used here.', m.face < 40 ? null : [0, 1], ['arms25', 'a2', 'kona'], 'The hands must never hide the road. Raising them also bends the elbows more, so check that angle in the side view.');
  const w = m.ratio;
  add('elbows', w > .85 ? 1.5 : w < .5 ? 5 : 4, 'Elbow width', `${cm(m.elbows)} cm between the elbows, ${w.toFixed(2)} of your shoulder width.`,
    w > .85 ? 'Bring both pads in by 1 cm each.' : w < .5 ? 'Already narrow. If your head can’t drop, test 1 cm wider on each side.' : 'Test 1 cm in on each side, then 1 cm out. Keep whichever lets your head sit lower.',
    'An average of scanned time-trial riders has 21 cm between the elbows and 37 cm shoulders, a ratio of 0.57. In one rider’s tunnel test 2 cm wider cost 3% and 4 cm narrower saved 2%. We found no controlled study showing a wide stance is faster; it helps only if it lets the head drop or lets you stay down longer.', w < .5 ? null : [0, 2], ['gcm', 'a2', 'arms14', 'pro12'], 'Narrower takes some breathing room and control. Ride it for an hour before you decide.');
  const h = o.helmet || 'tt';
  add('helmet', h === 'road' ? 1.2 : 4.5, 'Helmet', { road: 'Road helmet.', aeroroad: 'Aero road helmet.', short: 'Time-trial helmet, short tail.', long: 'Time-trial helmet, long tail.', tt: 'Time-trial helmet.' }[h],
    h === 'road' ? 'An aero helmet is the one purchase worth making here.' : h === 'long' ? 'The tail should lie on or just above your back. If it points at the sky, use a shorter tail.' : 'Film from the side as well and close any gap between helmet and back.',
    h === 'road' ? 'An aero road helmet cut drag by 9% against a standard one for one modelled rider on the drops.' : 'Between time-trial helmets the shape alone changed drag by less than 1.5%; how you hold the head matters more. On a bare head model long tails did best tilted 15° and short tails at 25°.', h === 'road' ? [2, 9] : [0, 1.5], h === 'road' ? ['road20'] : ['head18', 'tail24'], 'The best helmet differs from rider to rider. A front view can’t rank them for you.');
  if (m.motion && m.motion.bob > 12) add('still', 1.8, 'Keep the head still', `Your head moves about ${cm(m.motion.bob)} cm around its place.`, 'Ease the reach or raise the pads 1 cm until the head stops nodding.', 'Repeating the same position changed drag by up to 0.020 m² for a trained rider, more than the gap between helmets.', null, ['reps']);
  add('trunk', 7, 'Going lower at the front', 'The front view can’t show your back angle. Use the side view.', 'Leave the pad height alone until the head, hands and elbows are settled. Then test 1 cm at a time.', 'Below about 46 km/h, power lost by folding further can outweigh the drag saved, and riders respond differently to each centimetre. The four fastest pro bike splits in Kona 2026 were ridden at 20 to 23° of back angle, not the flattest.', null, ['fint', 'stack24', 'kona']);
  return out.sort((a, b) => a.rank - b.rank);
}
/* Two sessions filmed the same way. Head, hands, elbows and helmet only change the part above the front tyre, and that part is read far more
   steadily than the leg behind the wheel. REAL = smallest change worth believing, as a share of the whole area; see README, front view. */
const REAL = .02;
function compare(a, b) { const d = (b.upper - a.upper) / a.area; return { pct: d * 100, real: Math.abs(d) > REAL }; }
root.Front = { N, DEPTH, BIKE, CD, SRC, REAL, tyre, mean, sd, med, mmpp, grow, owner, unrun, paint, clean, count, read, lower, summary, motion, spread, drag, expected, speed, minutes, tips, compare };
})(typeof self !== 'undefined' ? self : globalThis);
