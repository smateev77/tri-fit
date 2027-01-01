/* Tri Fit, cleats: six points on a photo of the sole -> where the pedal axle sits under the foot, and what to change. No DOM, no network.
   Why a photo: fitted to two side-on clips of the same shoes, the axle came out 24 mm apart, so a video can't place it. Photos of the sole are
   how the cleat angle was measured in 37 racing cyclists (repeatability .96, Ramos-Ortega 2014). */
(function (root) {
'use strict';
const POINTS = ['tip', 'heel', 'big', 'little', 'axleIn', 'axleOut'];
const PARIS = 20 / 3;                                   // one EU size is 2/3 cm of shoe length; 3% wrong here moves a 15 mm offset by half a millimetre
/* Errors: the joints are felt through the shoe, which is good to about 5 mm. Two taps 60 mm apart, each good to 1 mm, give the turn to about 2 degrees. */
const ERR = { fore: 5, turn: 2, side: 5 }, STEP = 5;
/* Turn of the cleat measured the same way in healthy racing cyclists: 1.4 degrees (37 men) and 3 +- 2 (11 riders). Not a target. */
const SEEN = [-1, 7];
const sub = (a, b) => [a[0] - b[0], a[1] - b[1]], dot = (a, b) => a[0] * b[0] + a[1] * b[1], len = a => Math.hypot(...a);

/* p = {tip,heel,big,little,axleIn,axleOut} in picture pixels, y down; foot 'L' or 'R'. All results in mm and degrees:
   fore = axle ahead of the middle between the two ball joints, + towards the toes; front/back = the same for the two joints themselves;
   turn = how far the toes point out when the cleat sits straight in the pedal; side = cleat nearer the big toe (+) than the middle of the ball. */
function measure(p, foot, { eu = 43, round = false } = {}) {
  const v = sub(p.tip, p.heel), L = len(v), mm = eu * PARIS / L, ax = [v[0] / L, v[1] / L], n = [-ax[1], ax[0]], s = Math.sign(dot(sub(p.big, p.little), n)) || 1, me = [n[0] * s, n[1] * s];
  const at = q => { const d = sub(q, p.heel); return [dot(d, ax) * mm, dot(d, me) * mm]; }, B = at(p.big), T = at(p.little), I = at(p.axleIn), O = at(p.axleOut), mid = [(B[0] + T[0]) / 2, (B[1] + T[1]) / 2];
  const w = [I[0] - O[0], I[1] - O[1]], k = w[1] ? w[0] / w[1] : 0, c = [(I[0] + O[0]) / 2, (I[1] + O[1]) / 2], axle = round ? c[0] : c[0] + k * (mid[1] - c[1]);
  /* sole up and toes up, the big toe of a right shoe is on the right-hand side of the picture */
  const right = s > 0;
  return { fore: axle - mid[0], front: B[0] - mid[0], back: T[0] - mid[0], turn: round ? null : Math.atan2(-w[0], w[1]) * 180 / Math.PI, side: c[1] - mid[1], length: L * mm, axle, mid: mid[0], other: right !== (foot === 'R') };
}
/* things that can't be right, in words */
function faults(p, foot, m) {
  const o = []; if (m.other) o.push('This looks like the other shoe, or the big toe and little toe marks are swapped.');
  if (m.front < 0) o.push('The big toe joint should be further forward than the little toe joint. Check those two points.');
  const w = Math.abs(m.front - m.back); if (w > 55) o.push('The two joints are too far apart along the shoe. Check those two points.');
  if (m.mid < m.length * .5 || m.mid > m.length * .85) o.push('The ball of the foot is not where it should be. Check the tip, the heel and the two joints.');
  if (m.turn !== null && Math.abs(m.turn) > 20) o.push('The cleat seems turned by more than 20°. Check the two axle marks.');
  return o;
}
/* between the two joints = in range; past them by less than the error = borderline */
const read = m => m.fore <= m.front && m.fore >= m.back ? 'inside' : m.fore <= m.front + ERR.fore && m.fore >= m.back - ERR.fore ? 'borderline' : 'outside';
const RANK = ['outside', 'borderline', 'inside'];
const overall = s => { const r = Object.values(s).map(read); return RANK.find(x => r.includes(x)) || 'none'; };
const where = m => { const v = Math.round(m.fore); return Math.abs(v) < 1 ? 'on the middle' : `${Math.abs(v)} mm ${v > 0 ? 'ahead of' : 'behind'} the middle`; };
const turned = m => m.turn === null ? 'not read' : Math.abs(m.turn) < .5 ? 'straight' : `${Math.abs(m.turn).toFixed(0)}° toes ${m.turn > 0 ? 'out' : 'in'}`;
const across = m => { const v = Math.round(m.side); return Math.abs(v) < 1 ? 'in the middle' : `${Math.abs(v)} mm towards the ${v > 0 ? 'big' : 'little'} toe`; };

const SRC = {
  achilles26: ['Cleat position and tendon strain, 2026', 'https://doi.org/10.1249/MSS.0000000000004005'], pain24: ['Cleats and foot pain, 21 cyclists, 2024', 'https://doi.org/10.23736/S0022-4707.24.15232-2'],
  review24: ['Review of bike position studies, 2024', 'https://doi.org/10.1080/02640414.2024.2394752'], small23: ['15 mm forward and back, 12 racers, 2023', 'https://doi.org/10.1080/14763141.2022.2034927'],
  run13: ['Cleats back, then a 5 km run, 13 triathletes, 2013', 'https://doi.org/10.1080/02640414.2012.760748'], run21: ['Cleats back in triathlon, 7 riders, 2021', 'https://doi.org/10.3390/s21175899'],
  arch09: ['Cleat under the arch, 10 racers, 2009', 'https://doi.org/10.1123/ijspp.4.4.517'], oxygen07: ['Foot position and oxygen use, 11 racers, 2007', 'https://doi.org/10.1016/j.jbiomech.2006.05.026'],
  angle14: ['Cleat angle in 37 racers, 2014', 'https://doi.org/10.1097/JSM.0000000000000027'], float93: ['Pedals that let the foot turn, 11 riders, 1993', 'https://doi.org/10.1016/0021-9290(93)90356-J'], float97: ['Two kinds of pedal movement, 10 riders, 1997', 'https://doi.org/10.1016/S0021-9290(96)00152-2'],
  width14: ['Pedal width and efficiency, 24 cyclists, 2014', 'https://doi.org/10.1111/j.1600-0838.2012.01479.x'], width24: ['Pedal width and knee load, 15 adults, 2024', 'https://doi.org/10.3390/bioengineering11090879'],
  knee18: ['Review of knee pain in cyclists, 2018', 'https://doi.org/10.2147/OAJSM.S136653'], knee03: ['Leg movement and knee pain, 24 cyclists, 2003', 'https://doi.org/10.1080/0264041031000102015'], knee23: ['Movement and knee pain, 50 mountain bikers, 2023', 'https://doi.org/10.1123/jsr.2021-0233'],
  wedge14: ['Review of wedges and insoles, 2014', 'https://doi.org/10.1186/1757-1146-7-31'], wedge16: ['Review of changes between foot and pedal, 2016', 'https://www.ncbi.nlm.nih.gov/pmc/articles/PMC4970853/'] };
/* x = mm the knee is inside the ankle while the leg pushes, from the front view; steps of 5 mm, because it is a rough reading */
const beside = x => { const v = Math.round(x / 5) * 5; return v ? `${Math.abs(v)} mm ${v > 0 ? 'inside' : 'outside'} the ankle` : 'in line with the ankle'; };
const NAME = { L: 'left', R: 'right' };
const mean = a => a.reduce((s, v) => s + v, 0) / a.length, half = n => Math.max(1, Math.round(n / 2));
/* The saddle after the cleats move n mm back (+) or forward (-): further back shortens the reach of the leg, so the knee gets straighter.
   Half the movement is what the 2021 triathlon study used (5 mm lower for cleats about 1 cm back). */
function saddle(n, knee) {
  const mm = half(Math.abs(n)), s = ' Then film from the side and compare “Knee, bottom of stroke”.';
  if (n > 0) return (knee === 'bent' ? 'Leave the saddle where it is: your knee is more bent than its range at the bottom of the stroke, and this straightens it a little.' : `Lower the saddle by about ${mm} mm, because this straightens the knee.`) + s;
  return (knee === 'straight' ? 'Leave the saddle where it is: your knee is straighter than its range at the bottom of the stroke, and this bends it a little.' : `Raise the saddle by about ${mm} mm, because this bends the knee more.`) + s;
}
/* s = {L: measure(), R: measure()}, one may be missing. a = {ball, calf, knee: true/false, float: {L, R: 'both'|'in'|'out'|''}, round}
   v = {knee: 'bent'|'straight'|'ok'|null from the side view, track: {L, R} mm the knee is inside the foot, from the front view}
   -> [{key, foot, now, act, why, src, move}] in the order to do them; move = mm back, for one step */
function advise(s, a = {}, v = {}) {
  const out = [], feet = ['L', 'R'].filter(f => s[f]), add = (key, foot, head, act, why, src, move = 0) => out.push({ key, foot, head, act, why, src, move });
  if (a.knee) add('knee', '', 'Your knee comes first', 'Don’t use the cleats to treat a sore knee. Have a physiotherapist or a fitter look at it before you change anything, and don’t film or test while it hurts.',
    'No study shows that a cleat position cures knee pain. The one setting with laboratory support is free turning both ways, which lowered the twisting load on the knee. Wedges change how the leg moves, but two reviews found too little evidence to recommend them.', ['float93', 'float97', 'knee18', 'wedge14', 'wedge16']);
  if (feet.length === 2) { const q = s.L.fore - s.R.fore, w = s.L.turn === null || s.R.turn === null ? 0 : s.L.turn - s.R.turn, big = Math.abs(q) > ERR.fore * Math.SQRT2, tw = Math.abs(w) > ERR.turn * Math.SQRT2;
    if (big || tw) add('pair', '', 'Left and right differ', `${[big && `${Math.abs(Math.round(q))} mm forward or back`, tw && `${Math.abs(Math.round(w))}° in turn`].filter(Boolean).join(' and ')}. If nobody set it that way for a reason, a cleat may have slipped. Check the bolts before anything else.`, 'Feet and legs are rarely exactly equal, so a difference can be right. An unplanned one is worth finding. This is common sense, not a study result.', []); }
  for (const f of feet) {
    const m = s[f], r = read(m), F = NAME[f], H = `${F[0].toUpperCase() + F.slice(1)} cleat, forward or back`, sore = a.ball || a.calf, goal = a.calf ? m.back : a.ball ? m.back / 2 : 0, room = m.fore - goal;
    const n = Math.min(STEP, Math.round(room)), care = ' If the slot ends before that, go as far as it lets you.', tail = a.knee ? ' Wait until your knee has been looked at.' : '';
    const why = 'Under the middle of the ball is the usual place to start. In four studies, moving the cleat up to 15 mm, or even to the arch, made no useful difference to power or oxygen use, so this is about comfort and injury.', base = ['small23', 'review24', 'arch09', 'oxygen07'];
    if (sore && room > 2) add('fore', f, H, `Move it ${n} mm back, towards the heel.${care}${tail}`, a.calf ? 'With the cleat 20 mm further back, the Achilles tendon stretched less in a 2026 study of 10 riders, at the same effort.' + (a.ball ? ' In 21 cyclists with foot pain, moving the cleats back cut it by 5 points out of 10, but nobody was compared without the change.' : '')
      : 'In 21 cyclists with foot pain from pedalling, moving the cleats back under the ball cut it by 5 points out of 10. Nobody was compared without the change, so treat it as worth trying, not as proof.', a.calf ? ['achilles26', ...(a.ball ? ['pain24'] : [])] : ['pain24'], n);
    else if (sore) add('fore', f, H, `Leave it: it is already far enough back. Look at the ${a.calf ? 'saddle height, which may be too high, and at how fast your training went up' : 'shoe instead: its width, how tight you close it and the insole'}. If it goes on, see a professional.`, why, base);
    else if (r === 'inside') add('fore', f, H, 'Leave it. It sits between your two ball joints.', why, base);
    else if (r === 'borderline') add('fore', f, H, `Leave it for now. It is just past the joint, by less than the measuring error of ±${ERR.fore} mm. Mark the joints again and take a second photo.`, why, base);
    else if (m.fore > 0) add('fore', f, H, `Move it ${n} mm back, towards the heel, and ride it for a week. Repeat until it is under the middle.${care}${tail}`, 'It sits ahead of your big toe joint. Foot pain from pedalling has been linked with cleats this far forward, and moving them back costs no power.', ['pain24', 'achilles26', 'small23'], n);
    else { const b = Math.min(STEP, Math.round(-m.fore)); add('fore', f, H, `If you chose this, leave it. If not, move it ${b} mm forward, towards the toes.${care} Check on the bike that your toes clear the front wheel when you turn.${tail}`, 'It sits behind your little toe joint. That is further back than usual, but studies found no loss of power or oxygen from it.', ['oxygen07', 'arch09', 'achilles26'], -b); }
  }
  const go = out.filter(x => x.move); if (go.length) { const n = mean(go.map(x => x.move)), both = go.length === 2 && go[0].move * go[1].move > 0;
    add('saddle', '', 'Saddle height afterwards', both || feet.length === 1 ? saddle(n, v.knee) : 'Leave the saddle where it is, because the two cleats don’t move the same way. Film from the side and compare “Knee, bottom of stroke”.', 'Moving the cleat changes how far the leg reaches. In a 2021 triathlon study the saddle went 5 mm lower for cleats about 10 mm further back.', ['run21']); }
  for (const f of feet) {
    const m = s[f], q = a.float?.[f], F = NAME[f], H = `${F[0].toUpperCase() + F.slice(1)} cleat, turn`, seen = m.turn !== null && (m.turn < SEEN[0] - ERR.turn || m.turn > SEEN[1] + ERR.turn) ? ` It is outside what was measured in healthy racers (about ${-SEEN[0]}° in to ${SEEN[1]}° out), so check that the cleat hasn’t slipped.` : '', why = 'There is no proven best angle. Pedals that let the foot turn lowered the twisting load on the knee, so what counts is free movement both ways around the angle your foot likes.', src = ['float93', 'float97', 'angle14'];
    if (q === 'in') add('turn', f, H, `Turn the nose of the cleat about 2° towards the big toe. That lets your heel move further in.${a.knee ? ' Wait until your knee has been looked at.' : ''}`, why, src);
    else if (q === 'out') add('turn', f, H, `Turn the nose of the cleat about 2° towards the little toe. That lets your heel move further out.${a.knee ? ' Wait until your knee has been looked at.' : ''}`, why, src);
    else if (q === 'both') add('turn', f, H, `Leave it. Your heel can move both ways.${seen}`, why, src);
    else add('turn', f, H, `Test it: clip in, pedal level in front, and move your heel in and out. It should go a little both ways before you feel a stop. If it doesn’t, change your answer under Questions.${seen}`, why, src);
  }
  const t = v.track, d = t && t.L != null && t.R != null ? t.L - t.R : null, say = t && ['L', 'R'].filter(f => t[f] != null).map(f => `${NAME[f]} knee ${beside(t[f])}`).join(', ');
  add('side', '', 'Side to side', `Leave both where they are, unless a shoe rubs the crank or a knee feels pushed out of line. Then move that cleat 2 mm at a time.${say ? ` From your front view: ${say}.${d !== null && Math.abs(d) >= 20 ? ' The two sides differ. Film the front view again to see if it repeats before you act on it.' : ''}` : ''}`,
    'Pedals close together were 1.5 to 2% more efficient than wide ones, but that was 3 to 9 cm of difference, and a cleat moves a few millimetres. Knees that lean inwards were seen more in riders with knee pain in older studies, and not in a 2023 study of 50 riders.', ['width14', 'width24', 'knee18', 'knee03', 'knee23']);
  const first = out.find(x => x.move || (x.key === 'turn' && /^Turn/.test(x.act))); if (first && !a.knee) first.first = true;
  return out;
}
/* saved checks that come from a file */
function readCleats(j) {
  const ok = Number.isFinite, pt = q => Array.isArray(q) && q.length === 2 && q.every(ok), txt = (v, n) => typeof v === 'string' ? v.slice(0, n) : '';
  return (Array.isArray(j) ? j : []).slice(0, 30).filter(c => c && ok(c.id) && c.shoes && ['L', 'R'].some(f => c.shoes[f])).map(c => {
    const shoes = {}; for (const f of ['L', 'R']) if (c.shoes[f] && POINTS.every(k => pt(c.shoes[f][k]))) shoes[f] = Object.fromEntries(POINTS.map(k => [k, c.shoes[f][k]]));
    const a = c.ask || {}, fl = q => ['both', 'in', 'out'].includes(q) ? q : ''; return { id: c.id, eu: ok(c.eu) && c.eu >= 20 && c.eu <= 55 ? c.eu : 43, type: txt(c.type, 12), note: txt(c.note, 80), shoes, ask: { ball: !!a.ball, calf: !!a.calf, knee: !!a.knee, float: { L: fl(a.float?.L), R: fl(a.float?.R) } } }; }).filter(c => Object.keys(c.shoes).length);
}
/* A drawn sole with known values, for the example and the tests: 420 x 900, toes up. Returns the six points. */
function sole(foot, { fore = 0, turn = 0, side = 0, eu = 43 } = {}) {
  const k = 760 / (eu * PARIS), g = foot === 'R' ? 1 : -1, X = x => 210 + g * x * k, Y = a => 830 - a * k, big = [203, 36], little = [181, -38], mid = [192, -1], r = turn * Math.PI / 180, c = [mid[0] + fore + Math.sin(r) * side * -1, mid[1] + side], w = 31, e = s => [c[0] - s * w * Math.sin(r), c[1] + s * w * Math.cos(r)], at = q => [X(q[1]), Y(q[0])];
  return { tip: [210, Y(eu * PARIS)], heel: [210, Y(0)], big: at(big), little: at(little), axleIn: at(e(1)), axleOut: at(e(-1)), k, g, r, c: at(c) };
}
root.Cleats = { POINTS, ERR, STEP, SEEN, SRC, NAME, beside, measure, faults, read, overall, where, turned, across, saddle, advise, readCleats, sole };
})(typeof self !== 'undefined' ? self : globalThis);
