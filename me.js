/* Tri Fit, shared by both pages: the rider's avatar, made of their own colours or a photo they chose. It stays on the device. */
(function (root) {
'use strict';
const NS = 'http://www.w3.org/2000/svg', PLAIN = { skin: '#d8a07a', kit: '#d3202f', lid: '#ffffff', bike: '#0069a8', shape: 'road' };
const SKIN = { '#f3cdb0': 'Light', '#d8a07a': 'Medium', '#b87a50': 'Tan', '#8a5433': 'Brown', '#55321f': 'Dark' };
const PAINT = { '#d3202f': 'Red', '#ee7a1a': 'Orange', '#f5c518': 'Yellow', '#1f8a4c': 'Green', '#0069a8': 'Blue', '#6b4fa3': 'Purple', '#e0558f': 'Pink', '#ffffff': 'White', '#8a979f': 'Grey', '#1c262d': 'Black' };
const CHOICES = { skin: ['Skin', SKIN], kit: ['Kit', PAINT], lid: ['Helmet', PAINT], bike: ['Bike', PAINT] };
const look = p => ({ ...PLAIN, ...(p?.look || {}) });
const shade = (hex, k) => '#' + [1, 3, 5].map(i => Math.round(parseInt(hex.slice(i, i + 2), 16) * k).toString(16).padStart(2, '0')).join('');
const first = p => (p?.name || '').trim().split(/\s+/)[0] || '';
const read = () => { try { return JSON.parse(localStorage.getItem('trifit.profile')) || {}; } catch { return {}; } };
/* head and shoulders from the side, on the aerobars */
function face(l) {
  const s = document.createElementNS(NS, 'svg'), add = (d, fill, line) => { const e = document.createElementNS(NS, 'path'); e.setAttribute('d', d); e.setAttribute('fill', line ? 'none' : fill); if (line) { e.setAttribute('stroke', fill); e.setAttribute('stroke-width', line); e.setAttribute('stroke-linecap', 'round'); } s.append(e); };
  s.setAttribute('viewBox', '0 0 96 96'); s.setAttribute('aria-hidden', 'true');
  add('M-2 98V74C8 62 26 56 42 60l22 16 6 22z', l.kit); add('M34 48h24l3 25c-8 8-20 3-25-9z', shade(l.skin, .85));
  add('M36 34h33c2 5 2 8 1 11l6 9c1 2 0 3-5 3v5c0 2-1 3-2 3 1 6-3 9-8 8-10-1-17-7-20-15z', l.skin); add('M43 44c2 12 8 22 17 27', '#1c262d', 2);
  if (l.shape === 'tt') { add('M80 37C80 20 66 11 50 13 32 16 15 32 5 52c14 3 28 1 38-5 10-7 22-10 37-10z', l.lid); add('M12 47c10-11 24-20 40-24', shade(l.lid, .8), 2.5); add('M55 37h25c1 9-4 15-12 15-8-1-13-6-13-15z', '#1c262d'); add('M60 41h12', '#8fc7e6', 2.5); }
  else { add('M54 39h21c1 8-3 11-9 11-7 0-11-4-12-11z', '#1c262d'); add('M59 42h8', '#8fc7e6', 2.5); add('M28 45C24 24 40 12 56 13c14 1 23 11 23 25-14-3-28-2-37 7-5 4-13 5-14 0z', l.lid); for (const d of ['M36 34c4-8 11-12 19-13', 'M44 38c6-5 13-7 22-7']) add(d, shade(l.lid, .74), 3.5); }
  return s;
}
/* the round picture: the photo if there is one, else the drawing */
function avatar(p) {
  const b = document.createElement('span'); b.className = 'face'; if (!p?.photo) { b.append(face(look(p))); return b; }
  const i = new Image(); i.alt = ''; i.src = p.photo; b.append(i); return b;
}
/* a photo file becomes a small square, cut a little above the middle where faces usually are */
async function shrink(file) {
  const u = URL.createObjectURL(file); try { const i = new Image(); i.src = u; await i.decode(); const w = i.naturalWidth, h = i.naturalHeight, q = Math.min(w, h), c = document.createElement('canvas'); c.width = c.height = 256;
    const x = c.getContext('2d'); x.fillStyle = '#fff'; x.fillRect(0, 0, 256, 256); x.drawImage(i, (w - q) / 2, (h - q) * .3, q, q, 0, 0, 256, 256); return c.toDataURL('image/jpeg', .85); } finally { URL.revokeObjectURL(u); }
}
/* the rider in the header of both pages */
function chip(p = read()) {
  const a = document.getElementById('me'); a.hidden = !p.name; if (!p.name) return; const n = document.createElement('b'); n.textContent = first(p); a.replaceChildren(avatar(p), n); a.setAttribute('aria-label', `${p.name}, your profile`);
}
root.Me = { PLAIN, CHOICES, look, shade, first, read, avatar, shrink, chip };
})(self);
