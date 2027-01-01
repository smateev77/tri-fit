/* Tri Fit: the four still pictures of a saved session. Kept in this browser's own database, because they are too big for localStorage. */
(function (root) {
'use strict';
let box = null;
const open = () => box ||= new Promise((ok, no) => { const q = indexedDB.open('trifit', 1); q.onupgradeneeded = () => q.result.createObjectStore('shots', { keyPath: 'id' }); q.onsuccess = () => ok(q.result); q.onerror = q.onblocked = () => no(q.error); }).catch(e => { box = null; throw e; });
const ask = async (mode, f) => { const db = await open(); return new Promise((ok, no) => { const t = db.transaction('shots', mode), r = f(t.objectStore('shots')); t.oncomplete = () => ok(r?.result); t.onerror = t.onabort = () => no(t.error); }); };
/* every call may fail (private window, full disk): the session is then simply without pictures */
const get = id => ask('readonly', s => s.get(id)).catch(() => null), put = shot => ask('readwrite', s => s.put(shot)).then(() => true, () => false);
const ids = () => ask('readonly', s => s.getAllKeys()).then(a => a || [], () => []), drop = id => ask('readwrite', s => s.delete(id)).catch(() => { }), clear = () => ask('readwrite', s => s.clear()).catch(() => { });
/* only pictures of sessions that still exist; soles have an id in letters and are looked after by the Cleats page */
const tidy = async keep => { for (const id of await ids()) if (typeof id === 'number' && !keep.includes(id)) await drop(id); };
const load = src => new Promise((ok, no) => { const i = new Image(); i.onload = () => ok(i); i.onerror = no; i.src = src; });
const TINT = { inside: ['#1b7a3d', '#fff'], borderline: ['#f5a21b', '#111a20'], outside: ['#d3202f', '#fff'], none: ['#111a20', '#fff'] };
const LINES = [['Shoulder', 'Hip', 'Knee', 'Ankle'], ['Ankle', 'Heel', 'BigToe'], ['Shoulder', 'Elbow', 'Wrist']];
/* one picture with the joints and the angles read in it. says = [[joint, text, state, side]], side: 1 in front of the joint, -1 behind it */
async function paint(c, shot, f, says) {
  const im = await load(shot.pics[f]), P = shot.pts[f], k = im.width / 640; c.width = im.width; c.height = im.height; const x = c.getContext('2d'), face = P.BigToe[0] >= P.Heel[0] ? 1 : -1; x.drawImage(im, 0, 0); x.lineJoin = x.lineCap = 'round';
  for (const [w, col] of [[8, 'rgba(0,0,0,.55)'], [4, '#ffd94a']]) for (const ch of LINES) { x.beginPath(); ch.forEach((j, i) => x[i ? 'lineTo' : 'moveTo'](...P[j])); x.lineWidth = w * k; x.strokeStyle = col; x.stroke(); }
  for (const j in P) { x.beginPath(); x.arc(...P[j], 6 * k, 0, 7); x.fillStyle = '#ff3b47'; x.fill(); x.lineWidth = 2 * k; x.strokeStyle = '#fff'; x.stroke(); }
  x.font = `700 ${Math.round(24 * k)}px system-ui,sans-serif`; x.textBaseline = 'middle'; x.textAlign = 'center';
  for (const [j, text, state, side] of says) { const p = j === 'Back' ? [(P.Shoulder[0] + P.Hip[0]) / 2, (P.Shoulder[1] + P.Hip[1]) / 2 - 34 * k] : [P[j][0], P[j][1]], w = x.measureText(text).width + 18 * k, h = 34 * k;
    const X = Math.max(w / 2 + 3, Math.min(c.width - w / 2 - 3, p[0] + face * side * (w / 2 + 14 * k))), Y = Math.max(h / 2 + 3, Math.min(c.height - h / 2 - 3, p[1])); x.beginPath(); x.roundRect(X - w / 2, Y - h / 2, w, h, 9 * k); x.fillStyle = TINT[state][0]; x.fill(); x.lineWidth = 2 * k; x.strokeStyle = '#fff'; x.stroke(); x.fillStyle = TINT[state][1]; x.fillText(text, X, Y + k); }
}
root.Shots = { get, put, ids, drop, clear, tidy, paint };
})(self);
