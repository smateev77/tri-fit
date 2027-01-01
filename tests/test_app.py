"""Maths and page checks in a real Chrome.   python tests/test_app.py   (needs: pip install playwright)"""
import functools, http.server, threading, pathlib, sys
from playwright.sync_api import sync_playwright
ROOT = pathlib.Path(__file__).resolve().parent.parent
class H(http.server.SimpleHTTPRequestHandler):
    extensions_map = {**http.server.SimpleHTTPRequestHandler.extensions_map, '.mjs': 'text/javascript', '.wasm': 'application/wasm', '.webmanifest': 'application/manifest+json'}
    def log_message(self, *a): pass
    def do_GET(self):                            # nobody's own profile here
        if not self.path.startswith('/my-profile.json'): return super().do_GET()
        self.send_response(200); self.send_header('Content-Type', 'application/json'); self.send_header('Content-Length', '4'); self.end_headers(); self.wfile.write(b'null')
def serve():
    s = http.server.ThreadingHTTPServer(('127.0.0.1', 0), functools.partial(H, directory=str(ROOT)))
    threading.Thread(target=s.serve_forever, daemon=True).start(); return f'http://127.0.0.1:{s.server_port}/'
MATHS = r"""() => { const F=Fit, out=[]; const ok=(n,c,x='')=>out.push([n,!!c,String(x)]);
 for (const face of [1,-1]) for (const rpm of [60,88,105]) for (const rate of [24,30]) { const s=F.synth({face,rpm,rate,noise:0,seconds:12}), r=F.analyse(s.track);
   const worst=Math.max(...F.NAMES.filter(n=>n in s.truth).map(n=>Math.abs(r.metrics[n].value-s.truth[n])));
   ok(`angles face ${face} ${rpm}rpm ${rate}fps`, (worst<1 || (worst<1.5 && !F.checks(r,s.track)[1].ok)) && r.side==='R' && r.face===face && Math.abs(r.cadence-rpm)<1.5, worst.toFixed(2)+' '+r.side+' '+r.cadence.toFixed(1)); }
 const s=F.synth({noise:1}), r0=F.analyse(s.track), key=F.keyframes(r0);
 ok('keyframes near 0/90/180/270', key.every(k=>Math.abs(((k.phase-k.want+540)%360)-180)<12), key.map(k=>k.phase.toFixed(0)));
 const bad=JSON.parse(JSON.stringify(s.track)), ki=F.KP.indexOf('RKnee'); bad.P.forEach(p=>{p[ki][0]-=14;p[ki][1]+=9});
 const b=F.analyse(bad), kb=F.keyframes(b), m={frames:kb.map(k=>({phase:k.phase,d:{Knee:[14,-9]}}))}, f=F.analyse(bad,{marks:m});
 ok('constant knee error is visible', Math.abs(b.metrics.knee_extension.value-r0.metrics.knee_extension.value)>2, (b.metrics.knee_extension.value-r0.metrics.knee_extension.value).toFixed(1));
 ok('marking it in four frames repairs it', F.NAMES.every(n=>Math.abs(f.metrics[n].value-r0.metrics[n].value)<.2)&&f.marked);
 const one={frames:kb.map((k,i)=>({phase:k.phase,d:i===0?{Hip:[20,0]}:{}}))}, o=F.analyse(s.track,{marks:one});
 ok('a top-only mark leaves the bottom alone', Math.abs(o.metrics.hip_closed.value-r0.metrics.hip_closed.value)>1.5 && Math.abs(o.metrics.knee_extension.value-r0.metrics.knee_extension.value)<.8, (o.metrics.hip_closed.value-r0.metrics.hip_closed.value).toFixed(1)+' / '+(o.metrics.knee_extension.value-r0.metrics.knee_extension.value).toFixed(2));
 ok('shift interpolates across 0/360', Math.abs(F.shiftAt({frames:[{phase:350,d:{Hip:[10,0]}},{phase:90,d:{}},{phase:180,d:{}},{phase:270,d:{}}]},'Hip',40)[0]-5)<1e-9);
 ok('level', Math.abs(F.analyse(s.track,{roll:3}).metrics.back_angle.value-(r0.metrics.back_angle.value-3))<1e-9);
 ok('verdicts', F.verdict(35,3,30,40)==='inside'&&F.verdict(35,6,30,40)==='probably inside'&&F.verdict(42,5,30,40)==='borderline'&&F.verdict(50,5,30,40)==='outside'&&F.verdict(50,5)==='none');
 const hi={...r0,reviewed:true,metrics:{...r0.metrics,knee_extension:{value:52,band:5}}}, lo={...hi,metrics:{knee_extension:{value:18,band:5}}}, T={lo:30,hi:40};
 ok('bent knee -> raise, straight knee -> lower', /^Raise/.test(F.advice(hi,T,[]).head)&&/^Lower/.test(F.advice(lo,T,[]).head));
 ok('no change before points are checked', !F.advice({...hi,reviewed:false},T,[]).act); ok('no change on a failed check', !F.advice(hi,T,[{ok:false}]).act);
 const O={mm:1000/560,crank:170,sit:130}, base=F.synth({noise:0}), rb=F.analyse(base.track), sw=(a,b)=>Math.max(...['knee_extension','knee_flexion'].map(n=>Math.abs(a.metrics[n].change-(b.metrics[n].value-rb.metrics[n].value))));
 ok('saddle +10 up matches a rebuilt rider', sw(F.simulate(rb,base.track,{saddleY:10},O),F.analyse(F.synth({noise:0,seat:[-.17,.75]}).track))<.4);
 ok('saddle 20 back matches', sw(F.simulate(rb,base.track,{saddleX:-20},O),F.analyse(F.synth({noise:0,seat:[-.19,.74]}).track))<.4);
 const sc=F.simulate(rb,base.track,{crank:160},O); ok('10 mm shorter crank matches', sw(sc,F.analyse(F.synth({noise:0,crank:.16}).track))<.6, sw(sc,F.analyse(F.synth({noise:0,crank:.16}).track)).toFixed(2));
 const mir=F.synth({noise:0,face:-1}), rm=F.analyse(mir.track); ok('same prediction facing left', F.NAMES.every(n=>Math.abs(F.simulate(rm,mir.track,{saddleX:10,padY:20,padTilt:5},O).metrics[n].change-F.simulate(rb,base.track,{saddleX:10,padY:20,padTilt:5},O).metrics[n].change)<.05));
 ok('scale from the crank', Math.abs(F.scaleFromCrank(rb,170)/O.mm-1)<.03, (F.scaleFromCrank(rb,170)/O.mm).toFixed(3));
 const none=F.simulate(rb,base.track,{},O); ok('no change changes nothing', F.NAMES.every(n=>Math.abs(none.metrics[n].change)<1e-6));
 const ca=F.crankAdj(rb,base.track,O,160), cs=F.simulate(rb,base.track,ca,O); ok('shorter crank: saddle goes up about as much, hip opens', ca.saddleY>7&&ca.saddleY<12&&cs.metrics.hip_closed.change>1&&Math.abs(cs.metrics.knee_extension.change)<.1, ca.saddleY.toFixed(1)+' '+cs.metrics.hip_closed.change.toFixed(1));
 const up=F.simulate(rb,base.track,{padY:20},O), fw=F.simulate(rb,base.track,{padX:20},O); ok('pads up lifts the back, pads forward opens the shoulder', up.metrics.back_angle.change>1&&fw.metrics.shoulder_angle.change>2, up.metrics.back_angle.change.toFixed(1)+' '+fw.metrics.shoulder_angle.change.toFixed(1));
 const Tn={knee_extension:{lo:45,hi:50}}, rr={...rb,reviewed:true}, pl=F.plan(rr,base.track,Tn,[],O).find(p=>p.key==='saddleY'); ok('plan lowers the saddle for a too-straight knee, in a small step', pl.first===-5&&pl.need<-5&&Math.abs(F.simulate(rr,base.track,{saddleY:pl.need},O).metrics.knee_extension.value-45)<.2, pl.need&&pl.need.toFixed(1));
 ok('plan waits for confirmed points', F.plan({...rb,reviewed:false},base.track,Tn,[],O).every(p=>p.need===null));
 // foot, seat and carried-over corrections
 const ft=F.foot(rb), wantFoot=Math.atan2(.06,.20)*180/Math.PI; ok('foot angle, both ways round', ft.every(a=>Math.abs(a-wantFoot)<.5)&&F.foot(rm).every((a,i)=>Math.abs(a-ft[i])<.5), ft[2].toFixed(1)+' want '+wantFoot.toFixed(1));
 const BB=base.bike.bb, st=F.seat(rb,BB), wantSeat=Math.atan2(.74,.17)*180/Math.PI; ok('seat angle and hip distance', Math.abs(st.angle-wantSeat)<.1&&Math.abs(st.dist/560-Math.hypot(.17,.74))<.002&&Math.abs(F.seat(rm,mir.bike.bb).angle-wantSeat)<.1, st.angle.toFixed(2)+' want '+wantSeat.toFixed(2));
 const rl=F.analyse(base.track,{roll:3}); ok('levelling: seat and foot follow the camera', Math.abs(F.seat(rl,BB).angle-st.angle-3)<1e-6&&Math.abs(F.foot(rl)[2]-ft[2]-3)<1e-6);
 const sl=F.synth({noise:0}), ix=['RHip','LHip'].map(n=>F.KP.indexOf(n)), N0=sl.track.P.length; sl.track.P.forEach((p,i)=>ix.forEach(q=>{p[q][0]+=11.2*i/N0})); const sd=F.seat(F.analyse(sl.track),BB).slide/.56; ok('a 20 mm forward drift shows as a slide', sd>9&&sd<18&&Math.abs(st.slide)<.5, sd.toFixed(1));
 const kept=F.keepMarks(b,m), small=F.synth({noise:0,face:-1}); small.track.P=small.track.P.map(p=>p.map(q=>[q[0]/2,q[1]/2])); const rs=F.analyse(small.track), back=F.useMarks(rs,kept,180).Knee; ok('own corrections carry to a mirrored clip at half the size', Math.abs(back[0]+7)<.5&&Math.abs(back[1]+4.5)<.4, back.map(q=>q.toFixed(1)));
 const heel=F.analyse(base.track,{marks:{frames:F.keyframes(rb).map(k=>({phase:k.phase,d:{BigToe:[0,20]}}))}}); ok('moving the toe changes the foot, not the knee', F.foot(heel)[2]>ft[2]+4&&Math.abs(heel.metrics.knee_extension.value-rb.metrics.knee_extension.value)<1e-9);
 ok('wider band until the points are checked', rb.metrics.knee_extension.band>=8&&F.analyse(base.track,{reviewed:true}).metrics.knee_extension.band<6);
 // one position or two
 ok('steady clip: no position change', !r0.off&&!r0.hold.runs.length&&F.checks(r0,s.track).some(c=>c.ok&&/one position/.test(c.text)));
 const lift=(a,b,dx,dy,face=1)=>{const z=F.synth({noise:1,seconds:14,face}); z.track.P.forEach((p,i)=>{if(z.track.t[i]>=a&&z.track.t[i]<b)for(const [n,k] of [['RElbow',1],['LElbow',1],['RWrist',1.2],['LWrist',1.2]]){const q=p[F.KP.indexOf(n)];q[0]-=dx*k*face;q[1]-=dy*k}}); return z};
 for(const f1 of [1,-1]){const z=lift(5,7.2,45,20,f1), q=F.analyse(z.track), w=F.analyse(z.track,{whole:true}), g=q.hold.runs[0]; ok(`hands lifted for 2 s is found and left out, facing ${f1}`, q.off&&q.hold.runs.length===1&&Math.abs(g.from-5)<.8&&Math.abs(g.to-7.2)<.8&&q.strokes<w.strokes, g&&[g.from.toFixed(1),g.to.toFixed(1),q.strokes,w.strokes]);
  ok(' angles stay true', Math.abs(q.metrics.arm_angle.value-100)<1.5&&Math.abs(q.metrics.shoulder_angle.value-86)<1.5, q.metrics.arm_angle.value.toFixed(1)); ok(' review pictures come from the steady part', [0,1,2,3,4,5,6,7,8,9,10,11].every(n=>F.keyframes(q,n).every(k=>z.track.t[k.i]<=g.from+.05||z.track.t[k.i]>=g.to-.05)));
  ok(' the check names the time; counting them fails it', F.checks(q,z.track).some(c=>c.ok&&/left out/.test(c.text))&&F.checks(w,z.track).some(c=>!c.ok&&/counted/.test(c.text)));
  ok(' the simulator uses the same strokes', F.NAMES.every(n=>Math.abs(F.simulate(q,z.track,{},O).metrics[n].change)<1e-6)); }
 {const z=lift(4,11,45,20), q=F.analyse(z.track); ok('half the clip in another position: refuses to choose', q.hold.split&&!q.off&&F.checks(q,z.track).some(c=>!c.ok&&/kept changing/.test(c.text)));}
 // nine taps
 {const kp=F.kneePictures(b), J=['Hip','Knee','Ankle'], tru=i=>Object.fromEntries(J.map(j=>[j,r0.auto[j][i]])), tp=kp.map(i=>({i,...tru(i)})), K=F.kneeMarks(b,tp); const fr=kb.map(k=>({phase:k.phase,d:{}})); fr[2]={phase:K.phase,d:K.d}; const z=F.analyse(bad,{marks:{frames:fr},spread:{knee_extension:K.spread}});
  ok('nine true taps repair the knee', kp.length===3&&Math.abs(z.metrics.knee_extension.value-r0.metrics.knee_extension.value)<.5&&K.range<.5, (z.metrics.knee_extension.value-r0.metrics.knee_extension.value).toFixed(2));
  {const Kh=F.kneeMarks(b,tp,F.TRUST), Kf=F.kneeMarks(b,tp); ok('taps without stickers move half way and widen the band', Math.abs(Kh.d.Knee[0]-Kf.d.Knee[0]/2)<1e-9&&Math.abs(Kh.gap-Kf.gap)<1e-9&&Kh.spread>=Math.abs(Kf.gap)/2-1e-9&&Kf.spread<Kh.spread, [Kh.gap,Kh.spread,Kf.spread].map(v=>v.toFixed(2)).join(' '));}
  tp[0].Knee=[tp[0].Knee[0]+30,tp[0].Knee[1]]; const K2=F.kneeMarks(b,tp), z2=F.analyse(bad,{marks:{frames:fr},spread:{knee_extension:K2.spread}}); ok('a careless tap shows as disagreement and a wider band', K2.range>6&&z2.metrics.knee_extension.band>z.metrics.knee_extension.band+2, K2.range.toFixed(1)+' '+z2.metrics.knee_extension.band.toFixed(1));}
 // ordered aerobar advice
 {const T={knee_extension:{lo:32,hi:38},hip_closed:{lo:48,hi:58},back_angle:{lo:16,hi:26},shoulder_angle:{lo:83,hi:93}}, fk=(o,ahead=30)=>({...rb,metrics:Object.fromEntries(F.NAMES.map(n=>[n,{value:{knee_extension:35,hip_closed:53,back_angle:21,shoulder_angle:88,...o}[n]??100,band:3}])),phase:[90],face:1,roll:0,off:null,long:[0,1],kp:{Knee:[[Math.tan(ahead*Math.PI/180)*100,0]],Ankle:[[0,100]]}}), C=(o,a,rd=true)=>F.coach(fk(o,a),T,rd), S=c=>c.map(q=>q.state).join();
  ok('coach: a good position is left alone', S(C({}))==='ok,ok,ok,ok,ok', S(C({})));
  const h=C({knee_extension:45,back_angle:40,shoulder_angle:60}); ok('coach: bent knee raises the saddle 5, the rest waits', h[0].mm===5&&S(h)==='change,wait,wait,wait,ok', S(h)); ok('coach: straight knee lowers it, far off means 10', C({knee_extension:25})[0].mm===-5&&C({knee_extension:18})[0].mm===-10);
  const f=C({},F.AHEAD.ok+6); ok('coach: knee far ahead is only a hint, pads do not wait', f[1].mm===-5&&f[1].state==='hint'&&f[2].state==='ok', S(f));
  const pt=v=>F.plan({...rb,metrics:{...rb.metrics,arm_angle:{value:v,band:3}}},base.track,{arm_angle:{lo:82,hi:112}},[],O).find(p=>p.key==='padTilt').say; ok('elbow outside its range is explained, inside it is not', pt(70).includes('more than')&&pt(125).includes('straighter')&&!pt(95).includes('range'));
  ok('coach: pads', C({back_angle:32})[2].mm===-5&&C({back_angle:10})[2].mm===5&&C({shoulder_angle:78})[3].mm===5&&C({shoulder_angle:99})[3].mm===-5); ok('coach: closed hip suggests a shorter crank', C({hip_closed:42})[4].mm===-2.5&&C({hip_closed:70})[4].state==='ok'); ok('coach: unconfirmed points never give a move', C({knee_extension:45},30,false)[0].state==='check');
  ok('impossible angles fail the clip', F.checks({...r0,metrics:{...r0.metrics,arm_angle:{value:171},knee_flexion:{value:71}}},s.track,null,true).some(c=>!c.ok&&/can't be right/.test(c.text))&&!F.impossible(r0).length); ok('knee ahead reads the same both ways round', Math.abs(F.kneeAhead(rb)-F.kneeAhead(rm))<.3, F.kneeAhead(rb).toFixed(1)); }
 // points from stickers or from a slower finder
 {const s0=F.synth({noise:.5}), a=F.analyse(s0.track), N=s0.track.t.length, off=(p)=>[9+5*Math.cos(p*Math.PI/180),-6+4*Math.sin(p*Math.PI/180)], kn=F.KP.indexOf('RKnee'), tr={t:s0.track.t,C:s0.track.C,P:s0.track.P.map((f,i)=>f.map((p,k)=>k===kn?[p[0]+off(a.phase[i])[0],p[1]+off(a.phase[i])[1]]:p))}, want=F.analyse(tr,{side:'R'}).metrics.knee_extension.value;
  const at=(keep)=>({Knee:tr.P.map((f,i)=>keep(i)?(i%17===3?[f[kn][0]+40,f[kn][1]]:f[kn]):null)}), st=F.improve(s0.track,a,at(i=>i%5),true), v=F.analyse(st.track,{side:'R'}).metrics.knee_extension.value;
  ok('stickers: gaps filled, wrong finds thrown out', st.joints.Knee.ok&&Math.abs(v-want)<.4&&Math.abs(want-a.metrics.knee_extension.value)>2, [a.metrics.knee_extension.value,v,want].map(q=>q.toFixed(2)));
  const few=F.improve(s0.track,a,at(i=>i%10===0),true); ok('stickers seen in a tenth of the pictures are not used', !few.joints.Knee.ok&&F.analyse(few.track,{side:'R'}).metrics.knee_extension.value===a.metrics.knee_extension.value);
  const ids=F.sample(a,60), sl=F.improve(s0.track,a,at(i=>ids.includes(i)),false), v2=F.analyse(sl.track,{side:'R'}).metrics.knee_extension.value; ok('60 sampled pictures carry the correction to all', ids.length===60&&new Set(ids.map(i=>Math.floor(a.phase[i]/30))).size===12&&Math.abs(v2-want)<.5, v2.toFixed(2));
  const flip=ids.map(i=>s0.track.P[i].map((_,k)=>s0.track.P[i][F.KP[k][0]==='R'?F.KP.indexOf('L'+F.KP[k].slice(1)):F.KP[k][0]==='L'?F.KP.indexOf('R'+F.KP[k].slice(1)):k])); ok('left and right mixed up by the other finder is noticed', F.sameSide(a,ids,flip)==='L'&&F.sameSide(a,ids,ids.map(i=>s0.track.P[i]))==='R');
  const pic=(dots,W=80)=>{const c=new OffscreenCanvas(W,W),x=c.getContext('2d');x.fillStyle='#20262a';x.fillRect(0,0,W,W);x.fillStyle='#c99773';x.fillRect(0,W/2,W,W/2);for(const [a,b,r,col] of dots){x.fillStyle=col;x.beginPath();x.arc(a,b,r,0,7);x.fill()}return {data:x.getImageData(0,0,W,W).data,w:W,h:W}}, G='#7cf53b';
  const L=F.learnSticker(pic([[41.5,38.5,5,G]]),45,41,24); ok('a tap beside the sticker lands on its centre', L&&Math.hypot(L.x+.5-41.5,L.y+.5-38.5)<.6, L&&[L.x.toFixed(1),L.y.toFixed(1)]); ok('a tap on bare skin is refused', !F.learnSticker(pic([]),40,60,24)&&!F.learnSticker(pic([]),40,41,24));
  const f=F.findSticker(pic([[55.5,30.5,5,'#5fbd2d'],[12,12,16,G]]),45,40,L); ok('found again when darker, a large patch of the same colour ignored', f&&Math.hypot(f[0]-55,f[1]-30)<.8, f&&f.map(q=>q.toFixed(1))); ok('no sticker, no find', F.findSticker(pic([[12,12,16,G]]),45,40,L)===null); }
 let e=0; try{F.analyse(F.synth({seconds:1}).track)}catch{e=1} ok('too few strokes refuses', e);
 return out }"""
def slow(r):
    """Stands in for mac/server.py: the true points of the picture, with every knee 15 px further back."""
    if r.request.method == 'GET': return r.fulfill(json={'ready': True})
    i = SEEN.pop(0); r.fulfill(json={'P': [[p[0] - (15 if k in (13, 14) else 0), p[1]] for k, p in enumerate(TRUE[i])], 'C': []})
SEEN, TRUE = [], []
def step(pg, n): pg.click(f'#steps button:nth-child({n})'); pg.evaluate("document.querySelectorAll('details').forEach(d=>d.open=true)"); pg.wait_for_timeout(120)
def extra(pg, res):
    pg.click('#stickBtn'); res.append(['sticker guide: three main spots with a drawing each, three more on request', pg.locator('#stick > .spots > li svg').count() == 3 and pg.locator('#stick details li svg').count() == 3 and not pg.is_visible('#start'), ''])
    pg.set_viewport_size({'width': 390, 'height': 850}); pg.wait_for_timeout(80); res.append(['sticker guide fits a phone', pg.evaluate('document.documentElement.scrollWidth<=innerWidth'), '']); pg.set_viewport_size({'width': 1200, 'height': 850})
    pg.evaluate("document.querySelector('#recLen').append(new Option('2','2'));document.querySelector('#wait').append(new Option('0','0'))"); pg.click('#stickRec'); pg.wait_for_selector('#recGo:not([disabled])'); pg.select_option('#recLen', '2'); pg.select_option('#wait', '0'); pg.click('#recGo')
    pg.wait_for_selector('#setup:not([hidden])', timeout=20000); d = pg.evaluate("document.querySelector('#video').duration"); res.append(['recording in the page ends in a playable clip, sticker box ticked, camera off', 1.2 < d < 4 and pg.is_checked('#stickOn') and pg.is_visible('#keepClip') and pg.evaluate("document.querySelector('#cam').srcObject===null"), f"{d:.1f} s {pg.get_attribute('#keepClip', 'download')}"])
    # a drawn rider with green discs 8 px in front of the true knee; 'pictures' are real JPEGs
    pg.evaluate("location.reload()"); pg.wait_for_load_state(); pg.click('#example'); pg.wait_for_selector('#table tbody tr')
    step(pg, 1); pg.evaluate('''async()=>{const S=__app.S,F=__app.F,c=document.createElement('canvas');c.width=S.size.w;c.height=S.size.h;const x=c.getContext('2d');S.frames=[];for(const f of S.track.P){x.fillStyle='#30383d';x.fillRect(0,0,c.width,c.height);for(const [j,d] of [['Hip',0],['Knee',8],['Ankle',0]]){const p=f[F.KP.indexOf('R'+j)];x.fillStyle='#7cf53b';x.beginPath();x.arc(p[0]+d,p[1],7,0,7);x.fill()}S.frames.push(await new Promise(r=>c.toBlob(r,'image/jpeg',.82)))}S.example=false;document.querySelector('#clear').disabled=false;document.querySelector('#clear').click()}''')
    v = lambda: pg.evaluate('__app.S.r.metrics.knee_extension.value'); k0, t0 = v(), pg.evaluate("[...document.querySelectorAll('#targets input')].map(e=>e.value)"); pg.click('#findStick'); pg.wait_for_timeout(150)
    for n in range(6):
        if n < 3:
            pg.mouse.click(*pg.evaluate("(()=>{const S=__app.S,s=S.guide.steps[S.guide.n],V=__app.V,r=document.querySelector('#mark').getBoundingClientRect(),p=S.r.auto[s.j][s.i],k=V.k/V.dpr;return [r.left+(p[0]+(s.j==='Knee'?8:0)+3-V.b.x)*k,r.top+(p[1]+2-V.b.y)*k]})()")); pg.wait_for_timeout(80); pg.click('#gNext')
        else: pg.click('#gSkip')
        pg.wait_for_timeout(80)
    pg.wait_for_selector('#srcBox:not([hidden])', timeout=60000); say = pg.inner_text('#srcSay'); want = pg.evaluate("(()=>{const S=__app.S,F=__app.F,k=F.KP.indexOf('RKnee');return F.analyse({...S.track,P:S.tracks.auto.P.map(f=>f.map((p,i)=>i===k?[p[0]+8,p[1]]:p))},{side:'R'}).metrics.knee_extension.value})()")
    pg.evaluate("document.querySelector('#save').click()"); pg.wait_for_timeout(600); kept = pg.evaluate("(async()=>{const h=JSON.parse(localStorage['trifit.history'])[0],q=await Shots.get(h.id);return [q&&q.pics.length,q&&q.pts.length,Object.keys(h.bands).length,h.targets.back_angle.lo,h.report.checks.length,h.report.moves.length,Math.max(...q.pics.map(p=>p.length)),Fit.readShots({shots:[q]}).length]})()")
    res.append(['saving keeps four pictures, errors, targets and advice', kept[:3] == [4, 4, 7] and kept[4] > 4 and kept[5] > 2 and kept[7] == 1, kept])
    res.append(['stickers tapped once are followed and used', abs(v() - want) < .3 and abs(want - k0) > 1.2 and 'hip in 100%' in say, f'{k0:.2f}->{v():.2f}, true {want:.2f}. {say}'])
    H = 2 * pg.evaluate("__app.F.NAMES.indexOf('hip_closed')"); t1 = pg.evaluate("[...document.querySelectorAll('#targets input')].map(e=>e.value)"); sh = pg.evaluate("Math.round(__app.S.vals.stickers.hip_closed-__app.S.vals.auto.hip_closed)"); res.append(['aerobar ranges follow the sticker points, the knee range stays', t1[:2] == t0[:2] and int(t1[H]) == int(t0[H]) + sh and 'shifted' in pg.inner_text('#src'), f'{t0[H]}->{t1[H]}'])
    SEEN[:] = pg.evaluate("(()=>{const S=__app.S,F=__app.F;return F.sample(F.analyse(S.tracks.auto,{side:'R'}),60)})()"); TRUE[:] = pg.evaluate('__app.S.tracks.auto.P'); pg.click('#slow'); pg.wait_for_selector('#srcPick button:has-text("Slow check")', timeout=60000); say = pg.inner_text('#srcSay')
    res.append(['slow check is compared, not used by itself', pg.evaluate('__app.S.src') == 'stickers' and 'Against your stickers' in say and pg.locator('#srcT th').count() == 4 and not SEEN, say]); pg.click('#srcPick button:has-text("Slow check")'); res.append(['it can be chosen', pg.evaluate('__app.S.src') == 'sapiens' and abs(v() - pg.evaluate('__app.S.vals.sapiens.knee_extension')) < 1e-6, ''])
    pg.click('#srcPick button:has-text("Automatic")'); res.append(['and back to automatic', abs(v() - k0) < 1e-9, ''])
def main():
    fails = 0; base = serve()
    with sync_playwright() as p:
        b = p.chromium.launch(channel='chrome', headless=True, args=['--use-fake-device-for-media-stream', '--use-fake-ui-for-media-stream']); pg = b.new_page(viewport={'width': 1200, 'height': 850}); errs = []; ext = []
        pg.on('pageerror', lambda e: errs.append(str(e))); pg.on('console', lambda m: errs.append(m.text) if m.type == 'error' else None)
        pg.on('request', lambda r: ext.append(r.url) if not r.url.startswith((base, 'blob:', 'data:')) else None)
        fit = {'id': 1758981120000, 'date': '2025-09-27', 'name': 'x', 'note': 'Sample fit', 'advice': 'Saddle up 5 mm', 'metrics': dict(knee_extension=36, knee_flexion=115, hip_closed=50, hip_open=95, back_angle=20, shoulder_angle=87, arm_angle=99)}
        pg.route('**/my-fits.json', lambda r: r.fulfill(json=[fit])); pg.route('**/sapiens*', slow); pg.goto(base); res = pg.evaluate(MATHS)
        pg.click('#example'); pg.wait_for_selector('#table tbody tr'); pg.wait_for_timeout(200)
        says = pg.locator('#table .chip').all_inner_texts(); res.append(['readings use plain words', 'In range' in says and set(says) <= {'In range', 'Borderline', 'Outside', 'No agreed target'}, says])
        tint = pg.evaluate("[...document.querySelectorAll('#table tbody tr')].map(r=>[r.querySelector('.chip').textContent,...['.chip','.you'].map(q=>getComputedStyle(r.querySelector(q)).backgroundColor)])"); want = {'In range': 'rgb(27, 122, 61)', 'Borderline': 'rgb(245, 162, 27)', 'Outside': 'rgb(211, 32, 47)'}
        res.append(['green, orange and red, on the word and on the dot', all(want[w] == a == b for w, a, b in tint), tint[0]])
        read = lambda: pg.evaluate("__app.S.r.metrics.hip_closed.value"); a = read()
        res.append(['the example opens on its results, without a save button', pg.is_visible('#advice') and not pg.is_visible('#review') and not pg.is_visible('#save'), '']); bar = pg.evaluate("(()=>{const r=document.querySelector('#table tbody tr'),b=q=>r.querySelector(q).getBoundingClientRect(),v=__app.S.r.metrics.knee_extension.value,d=b('.band'),y=b('.you');return [(y.left+y.width/2-d.left)/d.width,(v-32)/6]})()"); res.append(['the bar puts the rider where the number says', abs(bar[0] - bar[1]) < .06, bar]); step(pg, 1)
        bx = pg.locator('#mark').bounding_box(); q = pg.evaluate("(()=>{const S=__app.S,k=S.key[0].i,p=S.r.auto.Hip[k];return p})()")
        pg.click('#joints button:has-text("Hip")'); [pg.keyboard.press('Shift+ArrowRight') for _ in range(4)]; c = read()
        res.append(['keyboard moves a joint and the angle follows', abs(c - a) > 1, f'{a:.1f}->{c:.1f}'])
        [pg.click('#undo') for _ in range(4)]; res.append(['undo restores', abs(read() - a) < 1e-9, ''])
        for k in range(4): pg.click('#ok')
        res.append(['four looks confirm the points and lead to the results', pg.evaluate('__app.S.reviewed') and pg.is_visible('#result') and not pg.is_visible('#review'), '']); step(pg, 3)
        pg.wait_for_selector('#cranks tbody tr'); pg.fill('#a-saddleX', '20'); pg.select_option('#a-crank', '160'); pg.wait_for_timeout(150)
        res.append(['sliders change the prediction', '°' in pg.inner_text('#pred tbody') and pg.inner_text('#o-saddleX') == '20 mm forward' and 'pads' in pg.inner_text('#o-crank'), pg.inner_text('#o-crank')])
        res.append(['five steps in order, saddle first', pg.locator('#coachList li').count() == 5 and pg.inner_text('#coachList li:first-child h3') == 'Saddle height', pg.inner_text('#coachList').replace(chr(10), ' ')[:160]])
        step(pg, 2); pg.select_option('#against', str(fit['id'])); res.append(['an earlier fit of mine can be compared', 'since then' in pg.inner_text('#table') or 'no real change' in pg.inner_text('#table'), '']); pg.select_option('#against', '')
        step(pg, 3); pg.click('#zero'); res.append(['back to now', pg.inner_text('#pred tbody').count('same') == 7, ''])
        step(pg, 1); pg.click('#bb'); pg.wait_for_timeout(100); g = pg.evaluate("(()=>{const S=__app.S;return [S.bb,S.scene.bb]})()"); bx = pg.locator('#mark').bounding_box()
        pg.evaluate("__app.S.bb=[...__app.S.scene.bb]"); pg.click('#bb'); txt = pg.inner_text('#extra'); res.append(['bottom bracket mark gives the seat angle', '77' in txt and 'none seen' in txt, txt.replace(chr(10), ' ').replace(chr(9), ' ')])
        pg.click('#bb'); d0 = pg.evaluate("__app.S.pd.at"); m = pg.evaluate("(()=>{const r=document.querySelector('#mark').getBoundingClientRect(),c=document.querySelector('#mark');return [r.width]})()")
        pg.evaluate("(()=>{const S=__app.S;S.pd={tab:S.pd.tab,at:[S.bb[0]+95.2,S.bb[1]],set:true}})()"); pg.click('#bb'); txt = pg.inner_text('#extra'); res.append(['a marked pedal sets the millimetres (true hip distance 759)', 'about 760 mm' in txt, txt[-90:].replace(chr(10), ' ')])
        pg.click('#same') if pg.is_enabled('#same') else None; res.append(['example corrections are not stored', pg.evaluate("localStorage.getItem('trifit.own.m')") is None, ''])
        # guided knee check with real mouse clicks, off by a known amount
        pg.click('#clear') if pg.is_enabled('#clear') else None; k0 = pg.evaluate('__app.S.r.metrics.knee_extension.value'); pg.click('#gStart'); pg.wait_for_timeout(150)
        res.append(['guide hides the other tools and waits for a tap', not pg.is_visible('#tools') and pg.is_disabled('#gNext'), pg.inner_text('#gStep')])
        ink = "(()=>{const c=document.querySelector('#mark'),d=c.getContext('2d').getImageData(0,0,c.width,c.height).data;let n=0;for(let i=0;i<d.length;i+=4)if(d[i]===255&&d[i+1]===59&&d[i+2]===71)n++;return n})()"; res.append(['no automatic point on the guide picture', pg.evaluate(ink) == 0, ''])
        for want in (12, 6):
            if want == 6: pg.click('#undo'); pg.click('#gStart'); pg.wait_for_timeout(150)
            pg.set_checked('#stuck', want == 12)
            for n in range(9):
                q = pg.evaluate("(()=>{const S=__app.S,g=S.guide,V=__app.V,r=document.querySelector('#mark').getBoundingClientRect(),j=['Hip','Knee','Ankle'][g.n%3],p=S.r.auto[j][g.pics[Math.floor(g.n/3)]],k=V.k/V.dpr;return [r.left+(p[0]+(j==='Knee'?12:0)-V.b.x)*k,r.top+(p[1]-V.b.y)*k]})()")
                pg.mouse.click(*q)
                if n == 4: pg.click('#gBack'); pg.wait_for_timeout(60); pg.click('#gNext'); pg.wait_for_timeout(60)
                pg.click('#gNext'); pg.wait_for_timeout(60)
            d = pg.evaluate("__app.S.marks.frames[2].d"); k1 = pg.evaluate('__app.S.r.metrics.knee_extension.value'); res.append([f'nine clicks move the knee {want} of 12 px, stickers {want == 12}', abs(d['Knee'][0] - want) < 1.5 and abs(d['Hip'][0]) < 1.5 and abs(k1 - k0) > want / 6 and pg.is_visible('#tools'), f"{d['Knee']} {k0:.1f}->{k1:.1f}"])
        res.append(['the result is said in words', 'from your taps alone' in pg.inner_text('#gDone') and 'agree within' in pg.inner_text('#gDone'), pg.inner_text('#gDone')])
        pg.click('#undo'); res.append(['one undo takes the whole check back', abs(pg.evaluate('__app.S.r.metrics.knee_extension.value') - k0) < 1e-9 and not pg.inner_text('#gDone'), ''])
        pg.click('#gStart'); pg.keyboard.press('ArrowRight'); pg.keyboard.press('Enter'); pg.wait_for_timeout(80); res.append(['guide works from the keyboard', 'knee' in pg.inner_text('#gStep'), pg.inner_text('#gStep')]); pg.click('#gStop')
        res.append(['stopping keeps nothing', pg.evaluate('Object.keys(__app.S.marks.frames[2].d).length') == 0, '']); res.append(['steady example shows no position notice', not pg.is_visible('#hold'), ''])
        pg.evaluate("(()=>{const S=__app.S,F=__app.F;S.track.P.forEach((p,i)=>{if(S.track.t[i]>3&&S.track.t[i]<5)for(const n of ['RElbow','LElbow','RWrist','LWrist']){const q=p[F.KP.indexOf(n)];q[0]-=45;q[1]-=20}})})()"); pg.click('#other'); say = pg.inner_text('#holdSay')
        res.append(['notice says when and what changed', pg.is_visible('#hold') and 'shoulder angle' in say and '3.0 to 5.1' in say and 'leave those strokes out' in say, say]); n1 = pg.evaluate('__app.S.r.strokes'); pg.click('#whole')
        res.append(['they can be counted after all', pg.evaluate('__app.S.r.strokes') > n1 and 'mix two positions' in pg.inner_text('#holdSay'), '']); pg.click('#whole')
        for n, w in [(n, w) for w in (1200, 390) for n in (1, 2, 3)]:
            step(pg, n); pg.set_viewport_size({'width': w, 'height': 850}); pg.wait_for_timeout(120)
            res.append([f'no sideways scroll at {w}, step {n}', pg.evaluate('document.documentElement.scrollWidth<=innerWidth'), pg.evaluate("[...document.querySelectorAll('main *')].filter(e=>e.getBoundingClientRect().right>innerWidth+1).slice(0,4).map(e=>e.tagName+'#'+e.id+' '+e.textContent.slice(0,20))")])
        pg.set_viewport_size({'width': 1200, 'height': 850}); pg.reload(); extra(pg, res)
        res += [['no page errors', not errs, errs], ['no request leaves the site', not ext, ext]]; b.close()
    for n, ok, x in res: fails += not ok; print('ok  ' if ok else 'FAIL', n, x)
    sys.exit(bool(fails))
if __name__ == '__main__': main()
