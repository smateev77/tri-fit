/* Tri Fit: side-on bike-fit maths. No DOM, no network: runs the same in the page and in the tests.
   Image coordinates: x right, y down, pixels. A track is {t:[s], P:[frame][26][x,y], C:[frame][26]}. */
(function (root) {
'use strict';
const KP = ['Nose','LEye','REye','LEar','REar','LShoulder','RShoulder','LElbow','RElbow','LWrist','RWrist','LHip','RHip',
  'LKnee','RKnee','LAnkle','RAnkle','Head','Neck','Hip','LBigToe','RBigToe','LSmallToe','RSmallToe','LHeel','RHeel'];
const JOINTS = ['Shoulder','Elbow','Wrist','Hip','Knee','Ankle','Heel','BigToe'];
const CORE = ['Shoulder','Elbow','Wrist','Hip','Knee','Ankle'], MOVABLE = [...CORE, 'Heel', 'BigToe'];
const SEG = { torso:['Shoulder','Hip'], thigh:['Hip','Knee'], shank:['Knee','Ankle'], upperArm:['Shoulder','Elbow'], forearm:['Elbow','Wrist'] };
/* allow = +- degrees on the absolute value. 2 x the root-sum-square of (a) the desktop agent vs a commercial app on
   6 clips and (b) this small model vs the desktop agent on 3 clips, all of ONE rider. Provisional: see README.
   raw = the wider band used until the rider has checked the points: 2 x rms error against hand-placed joints, 6 clips, 2 riders.
   real = smallest change between two clips of the same setup worth believing (same-day repeat clips differed up to this). */
const METRICS = {
  knee_extension: { label:'Knee, bottom of stroke', allow:5, raw:8, real:3, segs:['thigh','shank'], where:'bottom' },
  knee_flexion:   { label:'Knee, top of stroke', allow:4, real:3, segs:['thigh','shank'], where:'top' },
  hip_open:       { label:'Hip, bottom of stroke', allow:6, raw:10, real:5, segs:['torso','thigh'], where:'bottom' },
  hip_closed:     { label:'Hip, top of stroke', allow:8, real:5, segs:['torso','thigh'], where:'top' },
  back_angle:     { label:'Back', allow:6, real:3, segs:['torso'], where:'stroke' },
  shoulder_angle: { label:'Shoulder', allow:5, real:5, segs:['torso','upperArm'], where:'stroke' },
  arm_angle:      { label:'Elbow', allow:5, real:5, segs:['upperArm','forearm'], where:'stroke' },
};
const NAMES = Object.keys(METRICS);

const median = a => { const s = a.filter(Number.isFinite).sort((x, y) => x - y), n = s.length; return n ? (n % 2 ? s[n >> 1] : (s[n / 2 - 1] + s[n / 2]) / 2) : NaN; };
const mean = a => { const s = a.filter(Number.isFinite); return s.length ? s.reduce((x, y) => x + y, 0) / s.length : NaN; };
const sd = a => { const m = mean(a), s = a.filter(Number.isFinite); return s.length > 1 ? Math.sqrt(s.reduce((q, v) => q + (v - m) ** 2, 0) / (s.length - 1)) : 0; };
const dist = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]);
const cv = a => sd(a) / mean(a);
const deg = r => r * 180 / Math.PI;
const angle = (a, b, c) => {
  const x1 = a[0] - b[0], y1 = a[1] - b[1], x2 = c[0] - b[0], y2 = c[1] - b[1];
  const d = Math.hypot(x1, y1) * Math.hypot(x2, y2);
  return d ? deg(Math.acos(Math.max(-1, Math.min(1, (x1 * x2 + y1 * y2) / d)))) : NaN;
};
const quantile = (a, q) => { const s = [...a].sort((x, y) => x - y), p = (s.length - 1) * q, i = Math.floor(p); return s[i] + (s[Math.min(i + 1, s.length - 1)] - s[i]) * (p - i); };

/* Savitzky-Golay, 5 points, quadratic. A plain average of this width flattened the knee peaks by 2-4 degrees at 90 rpm. */
function smooth(xs) {
  const n = xs.length;
  return xs.map((v, i) => i < 2 || i > n - 3 ? v : (-3 * xs[i - 2] + 12 * xs[i - 1] + 17 * v + 12 * xs[i + 1] - 3 * xs[i + 2]) / 35);
}
/* one side as {Shoulder:[[x,y]..], ...}, smoothed */
function side(track, s) {
  const out = {};
  for (const j of JOINTS) {
    const i = KP.indexOf(s + j);
    const x = smooth(track.P.map(p => p[i][0])), y = smooth(track.P.map(p => p[i][1]));
    out[j] = x.map((v, k) => [v, y[k]]);
  }
  return out;
}
const lengths = (kp, a, b) => kp[a].map((p, i) => dist(p, kp[b][i]));
const segCV = kp => Object.fromEntries(Object.entries(SEG).map(([n, [a, b]]) => [n, cv(lengths(kp, a, b))]));

/* The leg nearest the camera keeps the most constant length. The model's own left/right labels are NOT reliable side-on. */
function pickSide(track) {
  const s = Object.fromEntries(['L', 'R'].map(k => { const c = segCV(side(track, k)); return [k, c.thigh + c.shank]; }));
  const pick = s.L < s.R ? 'L' : 'R';
  return { side: pick, L: s.L, R: s.R, clear: Math.abs(s.L - s.R) > 0.02 };
}
/* +1 when the rider faces right. The knee always points forward of the hip-ankle line. */
const facing = kp => Math.sign(median(kp.Knee.map((k, i) => k[0] - (kp.Hip[i][0] + kp.Ankle[i][0]) / 2))) || 1;

/* crank phase per frame, degrees: 0 top, 90 forward, 180 bottom, 270 back */
function phases(kp, face, j = 'Ankle') {
  const xs = kp[j].map(p => p[0]), ys = kp[j].map(p => p[1]);
  const cx = (quantile(xs.filter(Number.isFinite), .02) + quantile(xs.filter(Number.isFinite), .98)) / 2;
  const cy = (quantile(ys.filter(Number.isFinite), .02) + quantile(ys.filter(Number.isFinite), .98)) / 2;
  return kp[j].map(p => (deg(Math.atan2((p[0] - cx) * face, -(p[1] - cy))) + 360) % 360);
}
function peaks(v, t, minGap = 0.4, prominence = 20) {
  const out = [];
  for (let i = 1; i < v.length - 1; i++) {
    if (!(v[i] >= v[i - 1] && v[i] > v[i + 1])) continue;
    let l = v[i], r = v[i];
    for (let j = i - 1; j >= 0 && v[j] <= v[i]; j--) l = Math.min(l, v[j]);
    for (let j = i + 1; j < v.length && v[j] <= v[i]; j++) r = Math.min(r, v[j]);
    if (v[i] - Math.max(l, r) >= prominence) out.push(i);
  }
  const keep = [];
  for (const i of out.sort((a, b) => v[b] - v[a])) if (keep.every(k => Math.abs(t[k] - t[i]) >= minGap)) keep.push(i);
  return keep.sort((a, b) => a - b);
}
/* value of series w at the true (between-frames) extreme of v near i */
function atPeak(v, w, i) {
  const a = v[i - 1], b = v[i], c = v[i + 1], den = a - 2 * b + c;
  const d = den ? Math.max(-.5, Math.min(.5, .5 * (a - c) / den)) : 0;
  return w[i] + d * (w[i + 1] - w[i - 1]) / 2 + d * d * (w[i + 1] - 2 * w[i] + w[i - 1]) / 2;
}
function robust(a) {
  const v = a.filter(Number.isFinite); if (v.length < 3) return v;
  const m = median(v), k = 3 * Math.max(median(v.map(x => Math.abs(x - m))) * 1.4826, .1);
  return v.filter(x => Math.abs(x - m) <= k);
}

/* Hand corrections. marks = {frames:[{phase, d:{Joint:[dx,dy]}} x4]}: how far each point was moved in each reviewed frame,
   0 where the person left it alone. In between, the shift is interpolated around the crank circle, so a point that is only
   wrong at the top of the stroke is only corrected near the top. */
function shiftAt(marks, joint, phase) {
  const f = [...marks.frames].sort((a, b) => a.phase - b.phase), n = f.length;
  if (!n) return [0, 0];
  let hi = f.findIndex(q => q.phase > phase); if (hi < 0) hi = 0;
  const lo = (hi + n - 1) % n, span = ((f[hi].phase - f[lo].phase) + 360) % 360 || 360;
  const u = (((phase - f[lo].phase) + 360) % 360) / span, a = f[lo].d[joint] || [0, 0], b = f[hi].d[joint] || [0, 0];
  return [a[0] + (b[0] - a[0]) * u, a[1] + (b[1] - a[1]) * u];
}
function applyMarks(kp, ph, marks) {
  const out = { ...kp };
  for (const j of MOVABLE) if (marks.frames.some(f => f.d[j])) out[j] = kp[j].map((p, i) => { const s = shiftAt(marks, j, ph[i]); return [p[0] + s[0], p[1] + s[1]]; });
  return out;
}

/* Did the rider hold one position? Each stroke's back, shoulder and elbow are compared with the position held for most of the
   clip. Two or more strokes in a row past HOLD are another position (hands lifted, sitting up); strokes next to them already
   count at half of HOLD, because the move itself takes a stroke. off = one flag per stroke. split = no position was held long
   enough to be called the main one, so nothing can be left out. */
const HOLD = { back_angle: 4, shoulder_angle: 7, arm_angle: 10 };
function posture(raw, long, t) {
  const K = Object.keys(HOLD), n = long.length - 1, v = k => K.map(m => raw[m][k]), out = { off: Array(n).fill(false), runs: [], split: false };
  const far = (a, b, f = 1) => K.some((m, q) => Math.abs(a[q] - b[q]) > HOLD[m] * f), all = [...Array(n).keys()], groups = all.map(i => all.filter(j => !far(v(i), v(j))));
  const main = groups.reduce((a, b) => b.length > a.length ? b : a, []), mid = K.map(m => median(main.map(k => raw[m][k])));
  let off = all.map(k => far(v(k), mid)); off = off.map((o, k) => o && (off[k - 1] || off[k + 1] || false));
  if (!off.some(Boolean)) return out;
  off = off.map((o, k) => o || !!((off[k - 1] || off[k + 1]) && far(v(k), mid, .5)));
  for (let k = 0; k < n; k++) if (off[k]) { let e = k; while (off[e + 1]) e++; const d = K.map((m, q) => median(raw[m].slice(k, e + 1)) - mid[q]); out.runs.push({ from: t[long[k]], to: t[long[e + 1]], strokes: e - k + 1, change: Object.fromEntries(K.map((m, q) => [m, d[q]])) }); k = e; }
  out.split = off.filter(o => !o).length < Math.max(5, n * .6); out.off = off; return out;
}
/* the stroke a picture belongs to is used unless the rider was in another position */
const used = (r, i) => { if (!r.off) return true; const k = r.long.findIndex((a, q) => i >= a && i < r.long[q + 1]); return k < 0 ? !r.off[i < r.long[0] ? 0 : r.off.length - 1] : !r.off[k]; };

function measure(kp, t, face, roll, strokesFrom) {
  const N = t.length, idx = [...Array(N).keys()];
  const knee = idx.map(i => 180 - angle(kp.Hip[i], kp.Knee[i], kp.Ankle[i]));
  const hip = idx.map(i => angle(kp.Shoulder[i], kp.Hip[i], kp.Knee[i]));
  const back = idx.map(i => deg(Math.atan2(kp.Hip[i][1] - kp.Shoulder[i][1], (kp.Shoulder[i][0] - kp.Hip[i][0]) * face)) - roll);
  const sh = idx.map(i => angle(kp.Hip[i], kp.Shoulder[i], kp.Elbow[i]));
  const arm = idx.map(i => angle(kp.Shoulder[i], kp.Elbow[i], kp.Wrist[i]));
  const neg = knee.map(v => -v);
  const long = strokesFrom?.long || peaks(neg, t), short = strokesFrom?.short || peaks(knee, t);
  const off = strokesFrom?.off, R = { long, off }, per = a => long.slice(0, -1).map((s, k) => off?.[k] ? NaN : mean(a.slice(s, long[k + 1])));
  const lo = long.filter((_, k) => !off?.[k - 1] && !off?.[k]), sh2 = short.filter(i => used(R, i));       // the leg is longest on the border of two strokes: both must count
  const raw = {
    knee_extension: lo.map(i => atPeak(neg, knee, i)), knee_flexion: sh2.map(i => atPeak(knee, knee, i)),
    hip_open: lo.map(i => atPeak(neg, hip, i)), hip_closed: sh2.map(i => atPeak(knee, hip, i)),
    back_angle: per(back), shoulder_angle: per(sh), arm_angle: per(arm),
  };
  return { raw, long, short };
}
function analyse(track, opt = {}) {
  const pick = pickSide(track), s = opt.side || pick.side, auto = side(track, s), face = facing(auto), ph = phases(auto, face);
  const roll = opt.roll || 0;
  let base = measure(auto, track.t, face, roll);
  if (base.long.length < 3 || base.short.length < 3) throw new Error('strokes');
  const hold = posture(base.raw, base.long, track.t), off = hold.runs.length && !hold.split && !opt.whole ? hold.off : null;
  if (off) base = measure(auto, track.t, face, roll, { ...base, off });
  base.off = off;
  const marked = !!opt.marks && opt.marks.frames.some(f => Object.keys(f.d).length);
  const kp = marked ? applyMarks(auto, ph, opt.marks) : auto;
  const m = marked ? measure(kp, track.t, face, roll, base) : base;
  const swing = segCV(auto), metrics = {};
  for (const n of NAMES) {
    const v = robust(m.raw[n]), av = robust(base.raw[n]), M = METRICS[n], value = mean(v), stat = 1.96 * sd(v) / Math.sqrt(v.length || 1);
    metrics[n] = { value, auto: mean(av), strokes: v.length, sd: sd(v), band: Math.hypot(marked || opt.reviewed ? M.allow : M.raw || M.allow, stat, opt.spread?.[n] || 0), unsteady: M.segs.some(q => swing[q] > .05) };
  }
  const span = track.t[base.long.at(-1)] - track.t[base.long[0]];
  return { side: s, pick, face, roll, phase: ph, kp, auto, metrics, swing, marked, hold, off, strokes: off ? off.filter(o => !o).length : base.long.length, long: base.long, short: base.short, reviewed: marked || !!opt.reviewed,
    cadence: 60 * (base.long.length - 1) / span, rate: 1 / median(track.t.slice(1).map((v, i) => v - track.t[i])), confidence: conf(track, s) };
}
const conf = (track, s) => mean(track.C.map(c => mean(CORE.map(j => c[KP.indexOf(s + j)]))));

/* Foot: heel to toe against level, + = toes lower than the heel, at the four crank positions (mean over strokes, within 15 deg).
   Seat: needs the bottom bracket marked by hand. angle = the line from bottom bracket to hip above level, 90 = hip straight above;
   dist = its length in px; slide = forward move of the hip, px, last third of the strokes against the first. */
const FOOT_REAL = 5, SEAT_REAL = 2;
function foot(r) {
  const a = r.kp.Heel.map((h, i) => { const t = r.kp.BigToe[i]; return deg(Math.atan2(t[1] - h[1], (t[0] - h[0]) * r.face)) + r.roll; });
  return [0, 90, 180, 270].map(w => mean(robust(a.filter((_, i) => Math.abs(((r.phase[i] - w + 540) % 360) - 180) <= 15 && used(r, i)))));
}
function seat(r, bb) {
  if (!bb) return null; const per = f => r.long.slice(0, -1).map((s, k) => r.off?.[k] ? NaN : mean(r.kp.Hip.slice(s, r.long[k + 1]).map(f))).filter(Number.isFinite);
  const ang = per(h => deg(Math.atan2(bb[1] - h[1], (bb[0] - h[0]) * r.face)) + r.roll), x = per(h => (h[0] - bb[0]) * r.face), n = Math.max(1, Math.floor(x.length / 3));
  return { angle: mean(robust(ang)), dist: mean(per(h => dist(h, bb))), slide: mean(x.slice(-n)) - mean(x.slice(0, n)) };
}
/* A rider's own corrections, kept as a share of the thigh length so they fit another clip, camera distance or facing side. */
const thigh = r => median(r.auto.Hip.map((h, i) => dist(h, r.auto.Knee[i])));
const keepMarks = (r, marks) => ({ frames: marks.frames.map(f => ({ phase: f.phase, d: Object.fromEntries(Object.entries(f.d).map(([j, d]) => [j, [d[0] * r.face / thigh(r), d[1] / thigh(r)]])) })) });
const useMarks = (r, own, phase) => { const L = thigh(r), d = {}; for (const j of MOVABLE) if (own.frames.some(f => f.d[j])) { const s = shiftAt(own, j, phase); d[j] = [s[0] * L * r.face, s[1] * L]; } return d; };

/* four frames of one stroke, nearest to 0/90/180/270. nth steps through the strokes, starting mid-clip */
function keyframes(r, nth = 0) {
  const ks = r.long.slice(0, -1).map((_, k) => k).filter(k => !r.off?.[k]), n = ks.length, k = ks[((Math.floor(n / 2) + nth) % n + n) % n], a = r.long[k], b = r.long[k + 1];
  return [0, 90, 180, 270].map(want => {
    let best = a, d = 999;
    for (let i = a; i <= b; i++) { const q = Math.abs(((r.phase[i] - want + 540) % 360) - 180); if (q < d) { d = q; best = i; } }
    return { i: best, want, phase: r.phase[best] };
  });
}
/* Guided knee check. The rider taps hip, knee and ankle in three pictures with the leg longest, spread over the clip, without
   seeing the automatic points. The average move is used, so one careless tap counts for a third. */
function kneePictures(r) { const l = r.long.filter((_, k) => k && k < r.long.length - 1 && !r.off?.[k - 1] && !r.off?.[k]), n = l.length; return n < 3 ? l : [.2, .5, .8].map(q => l[Math.round(q * (n - 1))]); }
/* Published lab tests put video joint finders 20-50 mm off at the hip and knee, and trained examiners 15-24 mm off when they feel for
   the hip bone. Neither is the truth, so a tap on a bare picture moves the point half way, and half the gap goes into the +-.
   Taps on stickers that were felt for on the body count in full, as in a studio fit. Half is a judgement, not a measured optimum. */
const TRUST = .5;
function kneeMarks(r, taps, trust = 1) {         // taps = [{i, Hip, Knee, Ankle}]
  const J = ['Hip', 'Knee', 'Ankle'], bend = p => 180 - angle(p.Hip, p.Knee, p.Ankle), at = i => Object.fromEntries(J.map(j => [j, r.auto[j][i]]));
  const d = Object.fromEntries(J.map(j => [j, [0, 1].map(q => trust * mean(taps.map(t => t[j][q] - r.auto[j][t.i][q])))])), move = taps.map(t => bend(t) - bend(at(t.i)));
  return { phase: mean(taps.map(t => r.phase[t.i])), d, move, gap: mean(move), range: Math.max(...move) - Math.min(...move), spread: Math.hypot(1.96 * sd(move) / Math.sqrt(move.length), (1 - trust) * mean(move)) };
}
/* four words, on purpose: a video cannot give a hard pass/fail */
function verdict(value, band, lo, hi) {
  if (!Number.isFinite(lo) || !Number.isFinite(hi)) return 'none';
  if (value + band < lo || value - band > hi) return 'outside';
  if (value < lo || value > hi) return 'borderline';
  return value - band >= lo && value + band <= hi ? 'inside' : 'probably inside';
}
function checks(r, track, size, tt) {
  const c = [], add = (ok, text) => c.push({ ok, text });
  add(r.strokes >= 8, `${r.strokes} pedal strokes at ${Math.round(r.cadence)} rpm` + (r.strokes >= 8 ? '' : '. Analyse at least 8 strokes, about 8 seconds'));
  const perStroke = r.rate * 60 / r.cadence;
  add(perStroke >= 14, `${Math.round(perStroke)} pictures per stroke` + (perStroke >= 14 ? '' : '. Too few to catch the ends of the stroke; film at 60 pictures a second'));
  const H = r.hold, s1 = x => x.toFixed(1), where = H.runs.map(q => `${s1(q.from)} to ${s1(q.to)} s`).join(' and ');
  add(!H.runs.length || !!r.off, !H.runs.length ? 'You held one position through the clip' : H.split ? `Your position kept changing (${where}). Pick a part of the clip where you hold still, or film again`
    : r.off ? `Your position changed at ${where}. Those ${r.off.filter(Boolean).length} strokes are left out` : `Your position changed at ${where}, and those strokes are counted in the angles`);
  add(r.pick.clear || r.confidence > .6, r.pick.clear ? 'The leg nearest the camera was clearly identified' : 'Both legs were tracked about equally well. Check that the points sit on the near leg');
  const bad = Object.entries(r.swing).filter(e => e[1] > .05).map(e => ({ upperArm: 'upper arm' }[e[0]] || e[0]));
  add(!bad.length, bad.length ? `The ${bad.join(' and ')} changes length during the stroke. The camera is not square to the bike, or a point is drifting` : 'Limb lengths stay steady through the stroke');
  add(r.confidence > .45, r.confidence > .45 ? 'Joints were easy to see' : 'Joints were hard to see. Use more light, tighter clothing or a plainer background');
  if (tt) { const x = impossible(r); add(!x.length, x.length ? `These angles can't be right for a rider on aerobars: ${x.map(n => METRICS[n].label.toLowerCase()).join(', ')}. The points are probably on the wrong place` : 'The angles are possible for a rider on aerobars'); }
  if (size) {
    const near = CORE.some(j => r.auto[j].some(p => p[0] < size.w * .02 || p[0] > size.w * .98 || p[1] < size.h * .01 || p[1] > size.h * .99));
    add(!near, near ? 'Part of the rider touches the edge of the picture' : 'The whole rider is in the picture');
  }
  return c;
}
/* The whole session in one word: its worst reading. m = angles, band = their errors, T = targets; angles without a target don't count. */
function overall(m, band, T) {
  const read = Object.fromEntries(NAMES.map(n => [n, verdict(m[n], band[n], T[n]?.lo, T[n]?.hi).split(' ').pop()])), of = s => NAMES.filter(n => read[n] === s), all = NAMES.length - of('none').length;
  return { read, state: ['outside', 'borderline', 'inside'].find(s => of(s).length) || 'none', good: of('inside').length, all, outside: of('outside'), borderline: of('borderline') };
}
/* What one angle means and what to do about it, in the same words and steps as advice() and coach(). o = {bike, checked, delta, real, rpm: [now, before]} */
const ABOUT = {
  knee_extension: ['How bent the knee still is at the bottom of the stroke. 0° would be a straight leg. Saddle height sets it.', 'The leg opens enough without over-reaching, so leave the saddle height alone.', ['stays more bent than the range', 'raise the saddle 3 to 5 mm'], ['gets straighter than the range', 'lower the saddle 3 to 5 mm']],
  knee_flexion: ['How far the knee folds at the top of the stroke. A higher number is a tighter fold. Crank length and saddle height set it.', 'The knee is not forced at the top of the stroke, so the crank length suits you here.', ['folds more than the range', 'set the saddle height first, then look at a shorter crank'], ['folds less than the range', null]],
  hip_closed: ['The angle between your body and your thigh at the top of the stroke. A lower number is tighter. Pad height and crank length set it.', 'The hip has enough room at the top of the stroke.', ['has more room than the range', null], ['closes a lot at the top of the stroke', 'look at a crank 2.5 mm shorter or slightly higher pads']],
  hip_open: ['The angle between your body and your thigh at the bottom of the stroke. It follows the saddle and your back.', 'The hip opens normally at the bottom of the stroke.', ['opens more than the range', 'set the saddle height and the back angle first, because this one follows them'], ['opens less than the range', 'set the saddle height and the back angle first, because this one follows them']],
  back_angle: ['How far your back is from flat. 0° would be level with the ground. Lower is usually more aero, if you can hold it.', 'Your back is as flat as the range asks, so leave the FRONT alone.', ['is more upright than the range', 'lower the FRONT 5 mm'], ['is flatter than the range', 'raise the FRONT 5 mm, unless you hold this position easily']],
  shoulder_angle: ['The angle between your body and your upper arm. A higher number is a longer reach. Pad reach sets it.', 'Your upper arms carry you well, so leave the pad reach alone.', ['reaches further forward than the range', 'move the pads 5 mm back'], ['is tucked further back than the range', 'move the pads 5 mm forward']],
  arm_angle: ['The bend of the elbow. 180° would be a straight arm. The tilt and length of the extensions set it.', 'The elbow is bent comfortably, so leave the extensions alone.', ['is more open than the range', 'tilt the extensions up a little or bring the grips closer'], ['is more closed than the range', 'tilt the extensions down a little or move the grips further away']] };
const PART = { knee_extension: 'leg', knee_flexion: 'knee', hip_closed: 'hip', hip_open: 'hip', back_angle: 'back', shoulder_angle: 'upper arm', arm_angle: 'elbow' };
/* only what the angle is, without what sets it */
const meaning = n => ABOUT[n][0].replace(/ [^.]*(sets? it|and your back)\.$/, '');
function explain(n, value, band, t, o = {}) {
  const [what, fine, high, low] = ABOUT[n], vd = verdict(value, band, t?.lo, t?.hi).split(' ').pop(), [is, fix] = value > t?.hi ? high : low, tt = !o.bike || o.bike === 'tt', by = vd === 'none' ? 0 : Math.max(1, Math.round(value > t.hi ? value - t.hi : t.lo - value));
  let say = vd === 'none' ? 'There is no agreed target for this one on your kind of bike. Watch how it changes between sessions.' : vd === 'inside' ? fine
    : `Your ${PART[n]} ${is}, by ${by}°. ` + (!fix ? 'That needs no change.' : vd === 'borderline' ? `That is less than the measuring error of ±${Math.round(band)}°, so change nothing yet. If the next clip shows the same, ${fix}.`
      : !o.checked ? `Check the joints in the pictures first. If they are right, ${fix}.` : `That is more than the measuring error. One change at a time: ${fix}, then film again.`);
  if (n === 'knee_extension' && Math.abs(o.delta) >= METRICS[n].real && Math.abs(o.rpm?.[0] - o.rpm?.[1]) >= 5) say += ` You pedalled at ${o.rpm[0]} rpm, against ${o.rpm[1]} the time before. Film at the same cadence to compare the two.`;
  return [what, say.replace('FRONT', tt ? 'pads' : 'handlebar')];
}
/* the error of a saved angle; sessions from before the errors were saved get the usual one */
const bandOf = h => Object.fromEntries(NAMES.map(n => [n, h.bands?.[n] ?? (h.checked ? METRICS[n].allow : METRICS[n].raw || METRICS[n].allow)]));
/* One change at a time, only for saddle height, and only when the error band leaves no doubt. */
function advice(r, target, chk) {
  const k = r.metrics.knee_extension, v = verdict(k.value, k.band, target?.lo, target?.hi);
  if (chk.some(c => !c.ok)) return { act: false, head: 'Fix the video before you touch the bike', text: 'At least one check of the clip failed, so these angles are not a safe basis for a change. Film again or correct the points first.' };
  if (v === 'outside' && !r.reviewed) return { act: false, head: 'Check the joints before you move the saddle', text: 'The knee angle looks outside your target. Go to Check points and look through the four pictures for a point that is clearly wrong.' };
  if (v === 'outside') { const up = k.value > target.hi;
    return { act: true, head: `${up ? 'Raise' : 'Lower'} the saddle 3 to 5 mm, then film again`, text: `Your knee is ${up ? 'more bent' : 'straighter'} than your target at the bottom of the stroke, by more than the measuring error. Change nothing else, ride it easy, and repeat the clip from the same camera spot.` }; }
  if (v === 'borderline') return { act: false, head: 'Too close to call, so leave the saddle alone', text: 'The knee angle is just past your target, but by less than the measuring error. Repeat the clip on another day; if it lands on the same side again, try 3 mm.' };
  if (v === 'none') return { act: false, head: 'No knee target set', text: 'Enter a target for the knee to get a saddle-height suggestion.' };
  return { act: false, head: 'No saddle-height change needed', text: 'The knee angle sits in your target. If something hurts, that matters more than any angle here.' };
}


/* Knee ahead of the ankle: lean of the line from ankle to knee at the moment in each stroke when the knee is furthest forward. */
function kneeAhead(r) { return median(r.long.slice(0, -1).map((a, k) => { if (r.off?.[k]) return NaN; let b = a; for (let i = a; i < r.long[k + 1]; i++) if (r.kp.Knee[i][0] * r.face > r.kp.Knee[b][0] * r.face) b = i;
  return deg(Math.atan2((r.kp.Knee[b][0] - r.kp.Ankle[b][0]) * r.face, r.kp.Ankle[b][1] - r.kp.Knee[b][1])) - r.roll; })); }
/* Aerobar position in the order it should be set: saddle height, saddle fore-aft, pad height, pad reach, crank. A later step waits
   while an earlier one is clearly off, because the saddle changes every angle above it. state: ok, close (just past the range but
   inside the measuring error), hint (weak evidence, saddle fore-aft only), change, wait, none. mm: + = up / forward / longer. */
const AHEAD = { ok: 44.5 };                    // where a commercial service starts to say "saddle back", on 14 clips of one rider. It said so on 3 of the 5 clips past this, and not on the one
                                                // furthest past, so this is only ever a hint: it never says "change" and never holds up the pads. Riding far forward is normal on aerobars
function coach(r, T, ready) {
  const out = [], M = r.metrics, st = n => { const t = T[n]; if (!t) return ['none', 0]; const v = verdict(M[n].value, M[n].band, t.lo, t.hi); return [v === 'outside' ? 'change' : v === 'borderline' ? 'close' : 'ok', M[n].value > t.hi ? 1 : M[n].value < t.lo ? -1 : 0]; };
  const far = n => { const t = T[n], v = M[n].value; return Math.max(v - t.hi, t.lo - v) > 10 ? 10 : 5; }, add = (key, state, mm, why) => out.push({ key, state: state === 'change' && !ready ? 'check' : state, mm, why });
  const [hs, hd] = st('knee_extension'); add('saddleY', hs, hd * (hd ? far('knee_extension') : 0), hd > 0 ? 'your knee stays too bent at the bottom of the stroke' : hd < 0 ? 'your leg gets too straight' : 'the knee angle at the bottom of the stroke is in range');
  const a = kneeAhead(r), over = a - AHEAD.ok, off = hs === 'change'; if (off) add('saddleX', 'wait', 0, 'saddle height changes this, so set that first');
  else add('saddleX', over > 0 ? 'hint' : 'ok', over > 0 ? -5 : 0, over > 0 ? 'your knee goes far ahead of your ankle' : 'the knee stays well placed over the ankle');
  const wait = off, w = 'set the saddle first, it moves your whole upper body';
  const [bs, bd] = st('back_angle'), [ss, sd2] = st('shoulder_angle'), [cs, cd] = st('hip_closed');
  if (wait) { add('padY', 'wait', 0, w); add('padX', 'wait', 0, w); } else {
    add('padY', bs, -bd * (bd ? far('back_angle') : 0), bd > 0 ? 'your back is more upright than the range' : bd < 0 ? 'your back is flatter than the range' : 'the back angle is in range');
    add('padX', ss, -sd2 * (sd2 ? far('shoulder_angle') : 0), sd2 > 0 ? 'your arms reach too far forward' : sd2 < 0 ? 'your elbows are tucked too far back under you' : 'the shoulder angle is in range'); }
  add('crank', cd < 0 ? cs : cs === 'none' ? 'none' : 'ok', cd < 0 ? -2.5 : 0, cd < 0 ? 'the hip closes a lot at the top of the stroke' : 'the hip has enough room at the top of the stroke');
  return out;
}
/* Angles no rider on aerobars can have. A video tool can report full confidence on a clip where it followed the wrong thing. */
const REAL_TT = { knee_extension: [15, 65], knee_flexion: [90, 140], hip_closed: [25, 75], hip_open: [70, 125], back_angle: [0, 45], shoulder_angle: [50, 125], arm_angle: [60, 150] };
const impossible = r => NAMES.filter(n => !(r.metrics[n].value >= REAL_TT[n][0] && r.metrics[n].value <= REAL_TT[n][1]));

/* ---------- what if: move the saddle, the pads or the crank ----------
   Rigid limbs, feet stay on the pedals, elbows on the pads, hips on the same spot of the saddle. mm in, new angles out.
   adj = {saddleX (+forward), saddleY (+up), saddleTilt (+nose up, deg), padX (+forward), padY (+up), padTilt (+hands up, deg), crank (mm, new)} */
const quantW = (r) => { const x = r.auto.BigToe.map(p => p[0]).filter(Number.isFinite); return (quantile(x, .98) - quantile(x, .02)) / 2; };
const scaleFromCrank = (r, crank) => crank / quantW(r);          // mm per pixel, from the toe's fore-aft travel: within about 6% on 11 clips of one rider, sliding and ankling move it. The page prefers a marked pedal axle or the wheelbase
function twoLink(root, end, l1, l2, guess) {
  const vx = end[0] - root[0], vy = end[1] - root[1], d = Math.hypot(vx, vy) || 1e-6, ux = vx / d, uy = vy / d;
  const a = (l1 * l1 - l2 * l2 + d * d) / (2 * d), h = Math.sqrt(Math.max(0, l1 * l1 - a * a)), bx = root[0] + a * ux, by = root[1] + a * uy;
  const p = [bx - h * uy, by + h * ux], q = [bx + h * uy, by - h * ux];
  return dist(p, guess) <= dist(q, guess) ? p : q;
}
function simulate(r, track, adj, o) {            // o = {mm: mm per pixel, crank: mm now, sit: mm the rider sits ahead of the seat post clamp}
  const a = { saddleX: 0, saddleY: 0, saddleTilt: 0, padX: 0, padY: 0, padTilt: 0, crank: o.crank, ...adj }, k = 1 / o.mm, R = r.roll * Math.PI / 180, f = r.face;
  const fwd = [f * Math.cos(R), -Math.sin(R)], up = [-f * Math.sin(R), -Math.cos(R)], mv = (p, x, y) => [p[0] + (fwd[0] * x + up[0] * y) * k, p[1] + (fwd[1] * x + up[1] * y) * k];
  const lift = a.saddleY + o.sit * Math.sin(a.saddleTilt * Math.PI / 180), dc = a.crank - o.crank, w = -f * a.padTilt * Math.PI / 180, K = r.kp, kp = { ...K }; let over = 0; const crankPhase = phases(r.auto, f, 'BigToe');
  for (const j of JOINTS) kp[j] = [];
  for (let i = 0; i < track.t.length; i++) {
    const H = K.Hip[i], N = K.Knee[i], S = K.Shoulder[i], E = K.Elbow[i], W = K.Wrist[i], th = crankPhase[i] * Math.PI / 180;
    const h = mv(H, a.saddleX, lift), foot = p => mv(p, dc * Math.sin(th), dc * Math.cos(th)), A = foot(K.Ankle[i]), e = mv(E, a.padX, a.padY);
    const hold = o.hands ? W : E, e2 = o.hands ? mv(W, a.padX, a.padY) : e;                 // on a road bar the hands are fixed, on aerobars the elbows
    const l1 = dist(H, N), l2 = dist(N, K.Ankle[i]), t = dist(H, S), u = dist(S, hold); if (dist(h, A) > (l1 + l2) * .999 || dist(h, e2) > (t + u) * .999) over++;
    kp.Hip.push(h); kp.Knee.push(twoLink(h, A, l1, l2, N)); kp.Ankle.push(A); kp.Heel.push(foot(K.Heel[i])); kp.BigToe.push(foot(K.BigToe[i])); const s = twoLink(h, e2, t, u, S); kp.Shoulder.push(s);
    if (o.hands) { const g = Math.atan2(e2[1] - s[1], e2[0] - s[0]) - Math.atan2(W[1] - S[1], W[0] - S[0]), q = [E[0] - S[0], E[1] - S[1]]; kp.Elbow.push([s[0] + q[0] * Math.cos(g) - q[1] * Math.sin(g), s[1] + q[0] * Math.sin(g) + q[1] * Math.cos(g)]); kp.Wrist.push(e2); continue; }
    kp.Elbow.push(e);
    const q = [W[0] - E[0], W[1] - E[1]]; kp.Wrist.push([e[0] + q[0] * Math.cos(w) - q[1] * Math.sin(w), e[1] + q[0] * Math.sin(w) + q[1] * Math.cos(w)]);
  }
  const m = measure(kp, track.t, f, r.roll, r), out = {};
  for (const n of NAMES) { const v = mean(robust(m.raw[n])); out[n] = { value: v, change: v - r.metrics[n].value }; }
  return { metrics: out, kp, over: over / track.t.length > .02 };
}
/* saddle height that keeps the longest-leg knee angle where it is now (or at `want`), given other changes */
function saddleFor(r, track, adj, o, want = r.metrics.knee_extension.value) {
  let lo = -60, hi = 60; for (let i = 0; i < 14; i++) { const m = (lo + hi) / 2; if (simulate(r, track, { ...adj, saddleY: m }, o).metrics.knee_extension.value > want) lo = m; else hi = m; }
  return (lo + hi) / 2;
}

const STEPS = {
  saddleY: { label: 'Saddle height', step: 5, unit: 'mm', plus: 'up', minus: 'down', first: 5, watch: ['knee_extension', 'hip_closed'] },
  saddleX: { label: 'Saddle forward or back', step: 10, unit: 'mm', plus: 'forward', minus: 'back', first: 10, watch: ['hip_closed', 'shoulder_angle'] },
  saddleTilt: { label: 'Saddle tilt', step: 3, unit: '°', plus: 'nose up', minus: 'nose down', first: 2, watch: ['knee_extension'] },
  padX: { label: 'Elbow pads forward or back', step: 10, unit: 'mm', plus: 'forward', minus: 'back', first: 10, watch: ['shoulder_angle', 'arm_angle'] },
  padY: { label: 'Elbow pad height', step: 10, unit: 'mm', plus: 'up', minus: 'down', first: 10, watch: ['back_angle', 'hip_closed'] },
  padTilt: { label: 'Extension tilt', step: 5, unit: '°', plus: 'hands up', minus: 'hands down', first: 5, watch: ['arm_angle'] },
  crank: { label: 'Crank length', step: -5, unit: 'mm', plus: 'longer', minus: 'shorter', first: 5, watch: ['hip_closed', 'knee_flexion'] },
};
/* how much of one adjustment brings one angle to `want`; null when it can't within reach */
function solve(r, track, o, key, metric, want, reach) {
  const at = v => simulate(r, track, key === 'crank' ? crankAdj(r, track, o, o.crank + v) : { [key]: v }, o).metrics[metric].value - want;
  let a = -reach, b = reach, fa = at(a), fb = at(b); if (fa * fb > 0) return null;
  for (let i = 0; i < 12; i++) { const m = (a + b) / 2, f = at(m); if (f * fa > 0) { a = m; fa = f; } else b = m; }
  return (a + b) / 2;
}
/* A new crank moves the saddle to keep the leg extension, and the pads by the same amount. Without the pads the torso tips
   down and more than half of the hip room is lost again. */
const crankAdj = (r, track, o, crank) => { const s = saddleFor(r, track, { crank }, o); return { crank, saddleY: s, padY: s }; };
function crankTable(r, track, o) {
  const out = []; for (let c = Math.min(150, o.crank); c <= Math.max(175, o.crank); c += 2.5) { const a = crankAdj(r, track, o, c), m = simulate(r, track, a, o).metrics;
    out.push({ crank: c, saddle: a.saddleY, hip: m.hip_closed, knee: m.knee_flexion, force: 100 * (o.crank / c - 1) }); }
  return out;
}
/* One line per adjustment: what one step does to this rider, and whether the clip gives a reason to make it. */
function plan(r, track, targets, chk, o) {
  const ready = r.reviewed && chk.every(c => c.ok), out = [], aim = { saddleY: 'knee_extension', saddleX: 'hip_closed', padX: 'shoulder_angle', padY: 'back_angle', crank: 'hip_closed' };
  for (const [key, st] of Object.entries(STEPS)) {
    if (o.hands && key === 'padTilt') continue;
    const m = simulate(r, track, key === 'crank' ? crankAdj(r, track, o, o.crank + st.step) : { [key]: st.step }, o).metrics, row = { key, effect: st.watch.map(n => ({ n, d: m[n].change })), need: null, say: '' };
    const n = aim[key], t = n && targets[n], v = n && r.metrics[n], vd = t ? verdict(v.value, v.band, t.lo, t.hi) : 'none';
    if (key === 'saddleTilt') row.say = 'A video can\'t judge this. Start level or slightly nose down; tilt only for pressure or sliding, then recheck saddle height.';
    else if (key === 'padTilt') { const A = r.metrics.arm_angle, T = targets.arm_angle, out = T && verdict(A.value, A.band, T.lo, T.hi) === 'outside';
      row.say = 'Set by comfort at the wrists and neck. No agreed angle.' + (!out ? '' : A.value < T.lo ? ' Your elbow is bent more than the range. Higher hands are often faster, so lower them only if your arms feel cramped.' : ' Your elbow is straighter than the range. Raising the hands a little bends it.'); }
    else if (vd === 'none') row.say = key === 'crank' ? 'Worth a look if your hips feel pinched at the top of the stroke. See the crank lengths compared.' : `Leave it, or set a target for "${METRICS[n].label.toLowerCase()}" in Results, Change the targets.`;
    else if (vd !== 'outside') row.say = vd === 'borderline' ? 'Too close to call. Leave it.' : 'Leave it. The angle is in your target.';
    else if (!ready) row.say = 'Looks outside your target. Confirm the points and pass the clip checks first.';
    else { const low = v.value < t.lo, x = solve(r, track, o, key, n, low ? t.lo : t.hi, key === 'crank' ? 20 : 60);
      if (x === null) row.say = 'This alone can\'t bring the angle into your target.';
      else { row.need = x; const s = Math.sign(x), full = Math.abs(x), now = Math.min(full, st.first), u = st.unit === 'mm' ? ' mm' : '°';
        row.first = key === 'crank' ? Math.round(s * full / 2.5) * 2.5 : s * Math.max(1, Math.round(now)); if (key === 'crank' && !row.first) row.first = s * 2.5;
        row.say = key === 'crank' ? `${Math.abs(row.first)} mm ${s > 0 ? st.plus : st.minus} would reach your target.` : `Go ${Math.abs(row.first)}${u} ${s > 0 ? st.plus : st.minus}` + (full > st.first + 1 ? `, film again, then decide on more. The full gap is about ${Math.round(full)}${u}.` : ', then film again.'); } }
    out.push(row);
  }
  return out;
}

/* ---------- better points from another source: stickers, or the slow joint finder on a Mac ----------
   Both give a position for some joints in some pictures. The gap to the automatic point swings with the pedals, so it is fitted
   over the crank circle (constant + first two harmonics), reweighted so that a few wrong finds don't count. */
function harmonic(ph, v) {
  const row = p => { const a = p * Math.PI / 180; return [1, Math.cos(a), Math.sin(a), Math.cos(2 * a), Math.sin(2 * a)]; }, X = ph.map(row), W = v.map(() => 1); let b = [median(v), 0, 0, 0, 0];
  if (v.length < 12) return () => b[0];
  for (let it = 0; it < 8; it++) {
    const res = v.map((y, i) => Math.abs(y - X[i].reduce((s, x, k) => s + x * b[k], 0))), s = Math.max(.5, 1.4826 * median(res)); res.forEach((e, i) => { const u = e / (4 * s); W[i] = u < 1 ? (1 - u * u) ** 2 : 0; });
    const A = Array.from({ length: 5 }, (_, r) => [...Array.from({ length: 5 }, (_, c) => X.reduce((q, x, i) => q + W[i] * x[r] * x[c], r === c && r ? .3 : 0)), X.reduce((q, x, i) => q + W[i] * x[r] * v[i], 0)]);
    for (let c = 0; c < 5; c++) { let p = c; for (let r = c + 1; r < 5; r++) if (Math.abs(A[r][c]) > Math.abs(A[p][c])) p = r; [A[c], A[p]] = [A[p], A[c]]; for (let r = 0; r < 5; r++) if (r !== c) { const f = A[r][c] / A[c][c]; for (let k = c; k < 6; k++) A[r][k] -= f * A[c][k]; } }
    b = A.map((r, i) => r[5] / r[i]);
  }
  return p => row(p).reduce((s, x, k) => s + x * b[k], 0);
}
/* found = {Joint: [[x,y] or null per picture]}. direct: use the find itself where there is one (stickers); otherwise only the fitted
   gap (a sample of pictures). Returns a new track and, per joint, the share of pictures found and whether it was good enough. */
function improve(track, r, found, direct) {
  const P = track.P.map(f => f.map(p => [...p])), joints = {}, N = P.length;
  for (const [j, f] of Object.entries(found)) {
    const k = KP.indexOf(r.side + j), at = []; f.forEach((p, i) => { if (p) at.push(i); }); const quarter = [0, 1, 2, 3].map(q => at.filter(i => Math.floor(r.phase[i] / 90) === q).length);
    const enough = direct ? at.length >= N * .5 && Math.min(...quarter) >= Math.max(3, N * .05) : Math.min(...quarter) >= 3; joints[j] = { rate: at.length / N, ok: enough, gap: 0 }; if (!enough) continue;
    const fit = [0, 1].map(q => harmonic(at.map(i => r.phase[i]), at.map(i => f[i][q] - r.auto[j][i][q]))), off = i => fit.map(g => g(r.phase[i]));
    const left = at.map(i => { const o = off(i); return Math.hypot(f[i][0] - r.auto[j][i][0] - o[0], f[i][1] - r.auto[j][i][1] - o[1]); }), lim = Math.max(4, 5 * median(left)), good = new Set(at.filter((_, q) => left[q] <= lim)); joints[j].rate = direct ? good.size / N : good.size / at.length;
    if (joints[j].rate < .5) { joints[j].ok = false; continue; }
    for (let i = 0; i < N; i++) { const o = off(i); P[i][k] = direct && good.has(i) ? [...f[i]] : [r.auto[j][i][0] + o[0], r.auto[j][i][1] + o[1]]; }
    joints[j].gap = median([...good].map(i => dist(f[i], r.auto[j][i])));
  }
  return { track: { t: track.t, P, C: track.C }, joints };
}
/* Which of the slow finder's two sides is the near leg? The two finders can disagree about left and right. */
function sameSide(r, idx, pts) { const far = s => median(idx.flatMap((i, q) => ['Knee', 'Ankle'].map(j => { const p = pts[q][KP.indexOf(s + j)]; return p ? dist(p, r.auto[j][i]) : NaN; }))); return far('L') < far('R') ? 'L' : 'R'; }
/* n pictures spread evenly over the crank circle and over the clip */
function sample(r, n) {
  const slots = 12, per = Math.ceil(n / slots), out = new Set(), usable = r.phase.map((_, i) => i).filter(i => i >= r.long[0] && i <= r.long.at(-1) && used(r, i));
  for (let s = 0; s < slots; s++) { const c = usable.filter(i => Math.floor(r.phase[i] / (360 / slots)) % slots === s); for (let q = 0; q < Math.min(per, c.length); q++) out.add(c[Math.floor((q + .5) * c.length / Math.min(per, c.length))]); }
  return [...out].sort((a, b) => a - b);
}

/* Sticker finding. im = {data (RGBA), w, h}. The same sticker may be half as bright in another picture, because the light on it changes
   as the leg moves, so a colour is compared with the sticker's own colour at the best brightness from 0.5 to 1.2. */
const tone = (d, k) => { const r = d[k], g = d[k + 1], b = d[k + 2]; return [(r + g + b) / 5, (r - g) * .8, ((r + g) / 2 - b) * .8]; };
const apart = (a, b) => { const s = Math.max(.5, Math.min(1.2, (a[0] * b[0] + a[1] * b[1] + a[2] * b[2]) / (b[0] ** 2 + b[1] ** 2 + b[2] ** 2 || 1))); return Math.hypot(a[0] - s * b[0], a[1] - s * b[1], a[2] - s * b[2]) + 12 * Math.abs(1 - s); };
function blobs(im, col, limit) {                 // connected patches closer than `limit` to the colour: {x, y, area, long (length over width), edge}
  const { data, w, h } = im, m = new Float32Array(w * h), out = [], stack = []; for (let i = 0; i < m.length; i++) m[i] = Math.max(0, 1 - apart(tone(data, 4 * i), col) / limit);
  for (let s = 0; s < m.length; s++) { if (!(m[s] > 0)) continue; let W = 0, X = 0, Y = 0, XX = 0, YY = 0, XY = 0, n = 0, edge = false; stack.push(s);
    m[s] = -m[s]; while (stack.length) { const i = stack.pop(), v = -m[i], x = i % w, y = (i - x) / w; m[i] = 0; const u = Math.min(1, 2 * v); W += u; X += u * x; Y += u * y; XX += u * x * x; YY += u * y * y; XY += u * x * y; n++;
      if (!x || !y || x === w - 1 || y === h - 1) edge = true; if (x && m[i - 1] > 0) { m[i - 1] = -m[i - 1]; stack.push(i - 1); } if (x < w - 1 && m[i + 1] > 0) { m[i + 1] = -m[i + 1]; stack.push(i + 1); } if (y && m[i - w] > 0) { m[i - w] = -m[i - w]; stack.push(i - w); } if (y < h - 1 && m[i + w] > 0) { m[i + w] = -m[i + w]; stack.push(i + w); } }
    const x = X / W, y = Y / W, a = XX / W - x * x, c = YY / W - y * y, b = XY / W - x * y, e = Math.sqrt((a - c) ** 2 / 4 + b * b); out.push({ x, y, area: n, long: Math.sqrt(((a + c) / 2 + e + .1) / Math.max(.1, (a + c) / 2 - e + .1)), edge }); }
  return out;
}
/* Learn one sticker from a tap at (x, y): its colour, its size, its true centre. `max` = widest a sticker may be, px. */
function learnSticker(im, x, y, max) {
  const { data, w, h } = im, pix = (a, b) => tone(data, 4 * (Math.max(0, Math.min(h - 1, Math.round(b))) * w + Math.max(0, Math.min(w - 1, Math.round(a))))), mid = q => [0, 1, 2].map(k => median(q.map(c => c[k])));
  let best = null;
  for (const [a, b] of [[0, 0], [3, 0], [-3, 0], [0, 3], [0, -3], [6, 0], [-6, 0], [0, 6], [0, -6]]) {       // a tap a little off still counts
    const near = []; for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) near.push(pix(x + a + i, y + b + j)); const col = mid(near);
    const ring = []; for (let q = 0; q < 24; q++) ring.push(apart(pix(x + a + max * .8 * Math.cos(q * Math.PI / 12), y + b + max * .8 * Math.sin(q * Math.PI / 12)), col)); const sep = quantile(ring, .2); if (sep < 22) continue;
    const c = blobs(im, col, sep * .6).filter(o => !o.edge && o.area >= 10 && o.area <= max * max && o.long < 2.2 && Math.hypot(o.x - x, o.y - y) < max * .7).sort((p, q) => q.area - p.area)[0]; if (!c) continue;
    if (!best || sep * Math.sqrt(c.area) > best.score) best = { col, sep, area: c.area, x: c.x, y: c.y, score: sep * Math.sqrt(c.area) };
  }
  return best;
}
/* the same sticker in another picture, near (x, y) */
function findSticker(im, x, y, s) {
  const R = Math.min(im.w, im.h) / 2, c = blobs(im, s.col, s.sep * .6).filter(o => !o.edge && o.area > s.area * .3 && o.area < s.area * 2.6 && o.long < 3)
    .map(o => ({ ...o, cost: Math.hypot(o.x - x, o.y - y) / R + .5 * Math.abs(Math.log(o.area / s.area)) })).sort((a, b) => a.cost - b.cost)[0];
  return c ? [c.x, c.y] : null;
}

/* A rider with known angles: the built-in example and the test of the maths. face -1 mirrors it. */
function synth({ rate = 30, rpm = 88, seconds = 10, face = 1, noise = .8, w = 1280, h = 980, seed = 7, back = 24, shoulder = 86, arm = 100, seat = [-.17, .74], crank = .17, legs = 1, px = 560 } = {}) {
  let q = seed; const rnd = () => { q = (q * 16807) % 2147483647; return q / 2147483647; }, g = () => (rnd() + rnd() + rnd() + rnd() - 2) * 1.7 * noise;
  const T = .43 * legs, L = .425 * legs, C = crank, bb = [w * .48, h * .72], t = [], P = [], CF = [], truth = { back_angle: back, shoulder_angle: shoulder, arm_angle: arm };
  const ray = (o, a, l) => [o[0] + l * Math.cos(a * Math.PI / 180), o[1] + l * Math.sin(a * Math.PI / 180)];
  const leg = th => { const an = [C * Math.sin(th) - .03, C * Math.cos(th) + .09], dx = an[0] - seat[0], dy = an[1] - seat[1], d = Math.hypot(dx, dy);
    const a = Math.acos((T * T + d * d - L * L) / (2 * T * d)), b = Math.atan2(dy, dx) + a; return { an, d, k: [seat[0] + T * Math.cos(b), seat[1] + T * Math.sin(b)] }; };
  const kneeBend = d => 180 - deg(Math.acos((T * T + L * L - d * d) / (2 * T * L)));
  let mn = 9, mx = 0; for (let a = 0; a < 6.283; a += .002) { const d = leg(a).d; mn = Math.min(mn, d); mx = Math.max(mx, d); }
  truth.knee_extension = kneeBend(mx); truth.knee_flexion = kneeBend(mn);
  const S = ray(seat, back, .54), E = ray(S, back + 180 + shoulder, .29), W = ray(E, back + shoulder - arm, .27);
  const img = p => [bb[0] + face * p[0] * px + g(), bb[1] - p[1] * px + g()];
  for (let i = 0; i < rate * seconds; i++) {
    const th = 2 * Math.PI * rpm / 60 * i / rate; t.push(i / rate);
    const p = KP.map(() => [0, 0]), set = (n, v) => { p[KP.indexOf(n)] = img(v); };
    for (const [s, off] of [['R', 0], ['L', Math.PI]]) { const l = leg(th + off), wob = s === 'L' ? 1 + .06 * Math.sin(2 * th) : 1;
      set(s + 'Hip', seat); set(s + 'Knee', [seat[0] + (l.k[0] - seat[0]) * wob, seat[1] + (l.k[1] - seat[1]) * wob]); set(s + 'Ankle', l.an);
      set(s + 'Heel', [l.an[0] - .07, l.an[1] - .03]); set(s + 'BigToe', [l.an[0] + .13, l.an[1] - .09]); set(s + 'SmallToe', [l.an[0] + .12, l.an[1] - .09]);
      set(s + 'Shoulder', S); set(s + 'Elbow', E); set(s + 'Wrist', W); }
    const head = ray(S, back + 22, .22); for (const n of ['Nose','LEye','REye','LEar','REar','Head']) set(n, head); set('Neck', S); set('Hip', seat);
    P.push(p); CF.push(KP.map(() => .8));
  }
  return { track: { t, P, C: CF }, truth, size: { w, h }, bike: { bb, px, crank: C, face, seat } };
}
/* The drawn rider in the position of a saved session: seat place, leg length and crank are searched until knee and hip bend as they were measured.
   Returns the settings for synth. */
function figure(m) {
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v)), back = clamp(m.back_angle, 0, 75), S = [.54 * Math.cos(back * Math.PI / 180), .54 * Math.sin(back * Math.PI / 180)], want = [m.knee_extension, m.knee_flexion, m.hip_closed, m.hip_open], lim = [[-.34, 0], [.58, .9], [.82, 1.2], [.13, .21]];
  const miss = ([sx, sy, k, c]) => { const T = .43 * k, L = .425 * k, kn = [], hp = []; for (let a = 0; a < 6.28; a += .1) { const dx = c * Math.sin(a) - .03 - sx, dy = c * Math.cos(a) + .09 - sy, d = Math.hypot(dx, dy); if (d >= T + L) return 1e9;
      const b = Math.atan2(dy, dx) + Math.acos((T * T + d * d - L * L) / (2 * T * d)); kn.push(180 - deg(Math.acos((T * T + L * L - d * d) / (2 * T * L)))); hp.push(deg(Math.acos((S[0] * Math.cos(b) + S[1] * Math.sin(b)) / .54))); }
    const got = [Math.min(...kn), Math.max(...kn), Math.min(...hp), Math.max(...hp)]; return got.reduce((s, g, i) => s + (g - want[i]) ** 2, 0); };
  let at = [-.17, .74, 1, .17], low = miss(at); for (let step = .05; step > .0004; step /= 2) for (let go = true, n = 0; go && n < 60; n++) { go = false;
    for (const d of [[1, 0, 0, 0], [0, 1, 0, 0], [0, 0, 1, 0], [0, 0, 0, .3], [0, 1, 1, 0], [1, 1, 0, 0], [1, -1, 0, 0], [1, 0, 1, 0], [1, 0, -1, 0], [0, 1, 2, 0], [0, 0, 1, .2], [0, 0, 1, -.2], [0, 1, 0, .3], [0, 1, 0, -.3], [1, 0, 0, .3], [1, 0, 0, -.3]]) for (const g of [step, -step]) { const q = at.map((v, i) => clamp(v + d[i] * g, ...lim[i])), e = miss(q); if (e < low - 1e-9) { at = q; low = e; go = true; } } }
  const top = at[1] + S[1] + .22 * Math.sin((back + 22) * Math.PI / 180); return { back, shoulder: clamp(m.shoulder_angle, 40, 130), arm: clamp(m.arm_angle, 50, 175), seat: [at[0], at[1]], legs: at[2], crank: at[3], px: Math.min(560, 626 / top) };
}
const colours = l => { const o = {}; for (const k of ['skin', 'kit', 'lid', 'bike']) if (/^#[0-9a-f]{6}$/i.test(l?.[k])) o[k] = l[k]; if (['road', 'tt'].includes(l?.shape)) o.shape = l.shape; return o; };
const jpeg = (v, n) => typeof v === 'string' && v.length < n && /^data:image\/jpeg;base64,[A-Za-z0-9+/]+=*$/.test(v);
const pairs = v => (Array.isArray(v) ? v : []).slice(0, 12).filter(Array.isArray).map(q => q.slice(0, 2).map(t => String(t).slice(0, 600)));
const report = v => v && typeof v === 'object' ? { head: String(v.head || '').slice(0, 200), text: String(v.text || '').slice(0, 800), moves: pairs(v.moves), checks: (Array.isArray(v.checks) ? v.checks : []).slice(0, 20).filter(c => c && c.text).map(c => ({ ok: !!c.ok, text: String(c.text).slice(0, 400) })) } : undefined;
/* the pictures in a rider's file: four to a session, each with the places of the joints */
const readShots = j => (Array.isArray(j?.shots) ? j.shots : []).slice(0, 10).filter(s => s && Number.isFinite(s.id) && [s.pics, s.pts].every(a => Array.isArray(a) && a.length === 4) && s.pics.every(p => jpeg(p, 6e5)) && s.pts.every(p => p && JOINTS.every(n => Array.isArray(p[n]) && p[n].length === 2 && p[n].every(Number.isFinite))))
  .map(s => ({ id: s.id, pics: s.pics, pts: s.pts.map(p => Object.fromEntries(JOINTS.map(n => [n, p[n]]))) }));
/* pictures of soles: one or two to a cleat check */
const readSoles = j => (Array.isArray(j?.soles) ? j.soles : []).slice(0, 10).filter(s => s && /^c\d+$/.test(s.id)).map(s => ({ id: s.id, ...(jpeg(s.L, 6e5) && { L: s.L }), ...(jpeg(s.R, 6e5) && { R: s.R }) })).filter(s => s.L || s.R);
const picture = v => jpeg(v, 9e4) ? v : undefined;
/* A rider's file: saved sessions and settings that move between devices. Anything unexpected is dropped; a wrong file throws. */
const PREFS = { prefs: ['bike', 'effort', 'crank', 'len'], frontPrefs: ['dist', 'tyre', 'kg', 'helmet', 'watts', 'gear', 'km'] };
function readProfile(j) {
  if (!j || j.app !== 'tri-fit-profile') throw new Error('profile');
  const str = (v, n) => typeof v === 'string' ? v.slice(0, n) : '', list = v => Array.isArray(v) ? v.slice(0, 60) : [], ok = Number.isFinite, uniq = a => a.filter((h, i) => a.findIndex(q => q.id === h.id) === i);
  const rows = list(j.history).filter(h => h && ok(h.id) && h.metrics && NAMES.every(n => ok(h.metrics[n]))).map(h => ({ ...h, name: str(h.name, 80), note: str(h.note, 200), setup: str(h.setup, 300), advice: str(h.advice, 300), foot: Array.isArray(h.foot) && h.foot.length === 4 && h.foot.every(ok) ? h.foot : undefined, seat: h.seat && ok(h.seat.angle) ? h.seat : null,
    bands: h.bands && NAMES.every(n => ok(h.bands[n])) ? h.bands : undefined, targets: h.targets && NAMES.every(n => h.targets[n] === null || (ok(h.targets[n]?.lo) && ok(h.targets[n]?.hi))) ? h.targets : undefined, report: report(h.report) }));
  const front = list(j.front).filter(s => s && ok(s.id) && ok(s.cda) && s.m && ok(s.m.area)), keep = k => Object.fromEntries(Object.entries(j[k] || {}).filter(([q, v]) => PREFS[k].includes(q) && ['string', 'number'].includes(typeof v)));
  return { profile: { name: str(j.name, 60), facts: list(j.facts).filter(f => Array.isArray(f) && f.length === 2).map(f => f.map(v => str(String(v), 160))), next: str(j.next, 600), look: colours(j.look), photo: picture(j.photo) }, history: uniq(rows).sort((a, b) => b.id - a.id), front: uniq(front), cleats: root.Cleats ? uniq(root.Cleats.readCleats(j.cleats)) : [], prefs: keep('prefs'), frontPrefs: keep('frontPrefs'), frontCd: ok(j.frontCd?.cda) && ok(j.frontCd?.area) ? j.frontCd : null };
}
/* The same rider's file opened where sessions already exist: nothing here is lost or overwritten, only missing things are added. */
function mergeProfile(here, file) {
  let added = 0; const history = here.history.map(h => { const q = file.history.find(q => q.id === h.id); return q ? { ...q, ...Object.fromEntries(Object.entries(h).filter(e => e[1] != null && e[1] !== '')) } : h; });
  for (const q of file.history) if (!history.some(h => h.id === q.id)) { history.push(q); added++; }
  const front = [...here.front, ...file.front.filter(q => !here.front.some(s => s.id === q.id))]; added += front.length - here.front.length;
  const cleats = [...(here.cleats || []), ...(file.cleats || []).filter(q => !(here.cleats || []).some(s => s.id === q.id))]; added += cleats.length - (here.cleats || []).length;
  return { cleats: cleats.sort((a, b) => b.id - a.id).slice(0, 30), history: history.sort((a, b) => b.id - a.id).slice(0, 60), front: front.sort((a, b) => b.id - a.id).slice(0, 60), added };
}
root.Fit = { figure, overall, explain, meaning, mergeProfile, bandOf, readShots, readSoles, readProfile, harmonic, improve, sameSide, sample, learnSticker, findSticker, coach, kneeAhead, impossible, AHEAD, posture, HOLD, used, kneePictures, kneeMarks, TRUST, foot, seat, keepMarks, useMarks, FOOT_REAL, SEAT_REAL, KP, JOINTS, MOVABLE, SEG, METRICS, NAMES, analyse, keyframes, verdict, checks, advice, synth, shiftAt, applyMarks, simulate, saddleFor, crankAdj, crankTable, plan, solve, STEPS, scaleFromCrank, twoLink, angle, pickSide, median, mean };
if (typeof module !== 'undefined') module.exports = root.Fit;
})(typeof self !== 'undefined' ? self : globalThis);
