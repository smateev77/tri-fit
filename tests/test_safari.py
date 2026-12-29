"""Runs the joint finder in this Mac's own WebKit, the engine of Safari and of every iPhone. More than one CPU thread hangs there (seen in 26.2)."""
import http.server, functools, pathlib, subprocess, sys, tempfile, threading
ROOT = pathlib.Path(__file__).resolve().parent.parent; sys.path.insert(0, str(ROOT / 'mac'))
import server
s = server.make(0); threading.Thread(target=s.serve_forever, daemon=True).start()
JS = """
const ok=(n,c,x='')=>say((c?'ok  ':'FAIL'),n,x);
ok('the page may use several CPU cores', crossOriginIsolated); ok('and still uses one in Safari', Shared.threads()===1, Shared.threads());
let last=0; const b=await Shared.grab('vendor/rtmpose-m-halpe26-fp16.onnx',27863647,n=>last=n); ok('model arrives complete', b.length===27863647&&last===b.length);
ok('and is kept for offline use', !!await (await caches.open('big-v1')).match('vendor/rtmpose-m-halpe26-fp16.onnx'));
ok('a wrong size is refused', await Shared.grab('icon.svg',99999999).then(()=>false,e=>e.message==='download'));
ort.env.wasm.wasmPaths=new URL('vendor/',document.baseURI).href; ort.env.wasm.proxy=true; ort.env.wasm.numThreads=Shared.threads(); ort.env.wasm.wasmBinary=await Shared.grab(...Shared.RUNTIME);
const m=await ort.InferenceSession.create(b,{executionProviders:['wasm'],graphOptimizationLevel:'all'}); const t=performance.now(); let o;
for(let i=0;i<10;i++)o=await m.run({input:new ort.Tensor('float32',new Float32Array(3*256*192),[1,3,256,192])}); ok('ten pictures without hanging', o.simcc_x.dims[1]===26, Math.round((performance.now()-t)/10)+' ms each');
ok('camera can be asked for', !!navigator.mediaDevices?.getUserMedia); await Shared.give(new Blob(['{"a":1}'],{type:'application/json'}),'fit.json'); setTimeout(()=>say('END'),1500);
"""
with tempfile.TemporaryDirectory() as t:
    t = pathlib.Path(t); (t / 'x.js').write_text(JS); subprocess.run(['swiftc', '-O', str(ROOT / 'tests/webkit.swift'), '-o', str(t / 'wk')], check=True, stderr=subprocess.DEVNULL)
    r = subprocess.run([str(t / 'wk'), f'http://127.0.0.1:{s.server_port}/', str(t / 'x.js'), '45'], capture_output=True, text=True).stdout
print(r.strip()); good = 'FAIL' not in r and 'END' in r; print('ok  ' if 'download fit.json' in r else 'FAIL', 'a file is offered for saving'); sys.exit(not (good and 'download fit.json' in r))
