/* Tri Fit, shared by both pages: big downloads, saving files, and putting the app on a phone or computer. */
(function (root) {
'use strict';
const BIG = 'big-v1', wait = ms => new Promise(r => setTimeout(r, ms));      // same name as BIG in sw.js
/* A big file: from the offline copy if there is one, else from the network, tried three times. Read by the page itself, never through
   the service worker: Safari stops a worker in the middle of a long download. each(bytes so far) shows progress. */
async function grab(url, size, each = () => { }) {
  const box = await (self.caches ? caches.open(BIG) : Promise.reject()).catch(() => null), old = await box?.match(url).catch(() => null);
  if (old) { const b = new Uint8Array(await old.arrayBuffer()); if (b.length === size) { each(size); return b; } await box.delete(url).catch(() => { }); }
  for (let go = 1; ; go++) try {
    const r = await fetch(url); if (!r.ok) throw new Error('status'); const rd = r.body.getReader(), b = new Uint8Array(size); let n = 0;
    for (;;) { const { done, value } = await rd.read(); if (done) break; if (n + value.length > size) throw new Error('size'); b.set(value, n); n += value.length; each(n); }
    if (n !== size) throw new Error('size'); await box?.put(url, new Response(b)).catch(() => { }); return b;
  } catch { if (go === 3) throw new Error('download'); await wait(800 * go); }
}
const RUNTIME = ['vendor/ort-wasm-simd-threaded.wasm', 14848852];
const me = navigator, ios = /iPhone|iPad|iPod/.test(me.userAgent) || (me.platform === 'MacIntel' && me.maxTouchPoints > 1), phone = ios || /Android/.test(me.userAgent);
/* CPU threads for the models. Safari (seen in 26.2, the engine of every iPhone browser) hangs for good as soon as there is more than one. */
const webkit = ios || (/AppleWebKit/.test(me.userAgent) && !/Chrome|Chromium|Edg|Android/.test(me.userAgent));
const threads = () => !self.crossOriginIsolated || webkit ? 1 : Math.max(1, Math.min(4, (me.hardwareConcurrency || 2) - 1));
const inApp = () => !!me.standalone || matchMedia('(display-mode: standalone)').matches || /TriFitMac/.test(me.userAgent);
/* Phones: the share sheet (Files, WhatsApp, Mail). Elsewhere, or if it is refused: a normal download. */
async function give(blob, name) {
  const f = new File([blob], name, { type: blob.type });
  if (phone && me.canShare?.({ files: [f] })) try { return await me.share({ files: [f] }); } catch (e) { if (e.name === 'AbortError') return; }
  const a = document.createElement('a'), u = URL.createObjectURL(blob); a.href = u; a.download = name; a.click(); setTimeout(() => URL.revokeObjectURL(u), 9000);
}
/* ask the browser not to clear the saved fits when space runs low */
const keep = () => { me.storage?.persist?.().catch(() => { }); };
/* "Put it on your phone": iPhones have no button for it, so the steps are shown; elsewhere the browser offers it and one button is enough */
function offer(box) {
  if (!box || inApp()) return; const by = s => box.querySelector(s);
  if (ios) { by('.ios').hidden = false; box.hidden = false; }
  let ask = null; addEventListener('beforeinstallprompt', e => { e.preventDefault(); ask = e; by('.any').hidden = false; box.hidden = false; });
  by('.any').onclick = async () => { if (!ask) return; const a = ask; ask = null; a.prompt(); if ((await a.userChoice).outcome === 'accepted') box.hidden = true; else by('.any').hidden = true; };
  addEventListener('appinstalled', () => { box.hidden = true; });
}
root.Shared = { threads, grab, give, keep, offer, RUNTIME, ios, phone, inApp };
})(self);
