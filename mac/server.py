"""Serves Tri Fit on this Mac only and adds the slow accuracy check. Standard library only; the heavy part is worker.py.
    "$HOME/Library/Application Support/TriFit/env/bin/python" mac/server.py [port]"""
import functools, http.server, json, os, pathlib, subprocess, sys, threading, time, urllib.parse
ROOT = pathlib.Path(__file__).resolve().parent.parent
HOME = pathlib.Path(os.environ.get('TRIFIT_HOME') or pathlib.Path.home() / 'Library/Application Support/TriFit')
PY, MODEL, SEG, WORKER = HOME / 'env/bin/python', HOME / 'sapiens2-0.4b', HOME / 'sapiens2-seg-0.4b', pathlib.Path(__file__).with_name('worker.py')
IDLE, MAX = 90, 8 << 20
class Sapiens:
    """One worker process, started on the first picture and stopped after IDLE seconds, so its 1 GB of memory is given back."""
    def __init__(self): self.task = 'pose'; self.p, self.lock, self.last = None, threading.Lock(), 0; threading.Thread(target=self.reap, daemon=True).start()
    ready = property(lambda self: PY.exists() and (MODEL / 'model.safetensors').exists())
    outline = property(lambda self: PY.exists() and (SEG / 'model.safetensors').exists())
    def start(self):
        self.p = subprocess.Popen([str(PY), '-I', str(WORKER), str(SEG if self.task == 'seg' else MODEL), self.task], stdin=subprocess.PIPE, stdout=subprocess.PIPE, stderr=subprocess.DEVNULL)
        if not self.p.stdout.readline(): self.stop(); raise RuntimeError('the model did not start')
    def stop(self):
        if self.p: self.p.kill(); self.p.wait(); self.p = None
    def reap(self):
        while True:
            time.sleep(5)
            if self.p and time.time() - self.last > IDLE:
                with self.lock:
                    if time.time() - self.last > IDLE: self.stop()
    def ask(self, data, box, task='pose'):
        with self.lock:
            if task != self.task: self.stop(); self.task = task          # one model in memory at a time
            self.last = time.time()
            if not self.p or self.p.poll() is not None: self.start()
            self.p.stdin.write(json.dumps({'n': len(data), 'box': box}).encode() + b'\n' + data); self.p.stdin.flush(); line = self.p.stdout.readline(); self.last = time.time()
            if not line: self.stop(); raise RuntimeError('the model stopped')
            return json.loads(line)
sapiens = Sapiens()
class H(http.server.SimpleHTTPRequestHandler):
    extensions_map = {**http.server.SimpleHTTPRequestHandler.extensions_map, '.mjs': 'text/javascript', '.wasm': 'application/wasm', '.webmanifest': 'application/manifest+json'}
    def log_message(self, *a): pass
    def end_headers(self):                       # the two headers that let the page use several CPU cores; no stale copies after an update
        self.send_header('Cross-Origin-Opener-Policy', 'same-origin'); self.send_header('Cross-Origin-Embedder-Policy', 'require-corp'); self.send_header('Cross-Origin-Resource-Policy', 'same-origin')
        if not any(b'Cache-Control' in h for h in getattr(self, '_headers_buffer', [])): self.send_header('Cache-Control', 'no-cache')
        super().end_headers()
    def ours(self):                              # another website must not reach this through the visitor's browser
        port = self.server.server_port; host = self.headers.get('Host', ''); org = self.headers.get('Origin'); ok = {f'127.0.0.1:{port}', f'localhost:{port}'}
        if host in ok and (org is None or org in {f'http://{h}' for h in ok}): return True
        self.send_error(403); return False
    def answer(self, code, obj):
        b = json.dumps(obj).encode(); self.send_response(code); self.send_header('Content-Type', 'application/json'); self.send_header('Cache-Control', 'no-store'); self.send_header('Content-Length', str(len(b))); self.end_headers(); self.wfile.write(b)
    def do_GET(self):
        if not self.ours(): return
        path = urllib.parse.unquote(urllib.parse.urlsplit(self.path).path)
        if path == '/sapiens': return self.answer(200, {'ready': sapiens.ready, 'outline': sapiens.outline})
        if any(s.startswith('.') for s in path.split('/') if s): return self.send_error(404)
        super().do_GET()
    def do_HEAD(self):
        if self.ours(): super().do_HEAD()
    def do_POST(self):
        if not self.ours(): return
        u = urllib.parse.urlsplit(self.path); n = int(self.headers.get('Content-Length') or 0)
        if u.path not in ('/sapiens', '/outline') or self.headers.get('Content-Type') != 'image/jpeg' or not 0 < n <= MAX: return self.send_error(400)
        data = self.rfile.read(n)
        task = 'seg' if u.path == '/outline' else 'pose'
        try: box = None if task == 'seg' else [float(v) for v in urllib.parse.parse_qs(u.query)['box'][0].split(',')]; assert task == 'seg' or len(box) == 4
        except Exception: return self.send_error(400)
        try: r = sapiens.ask(data, box, task); self.answer(500 if 'error' in r else 200, r)
        except (BrokenPipeError, ConnectionResetError): sapiens.stop()
        except Exception as e: self.answer(500, {'error': str(e)})
def with_app(parent=os.getppid()):               # started by Tri Fit.app: stop when the app is gone, even if it crashed
    while os.getppid() == parent: time.sleep(2)
    sapiens.stop(); os._exit(0)
def make(port=8765): return http.server.ThreadingHTTPServer(('127.0.0.1', port), functools.partial(H, directory=str(ROOT)))
if __name__ == '__main__':
    s = make(int(sys.argv[1]) if len(sys.argv) > 1 else 8765); print(f'Tri Fit: http://127.0.0.1:{s.server_port}/   slow check: {"ready" if sapiens.ready else "not installed, run mac/setup.sh"}', flush=True)
    if '--with-app' in sys.argv: threading.Thread(target=with_app, daemon=True).start()
    try: s.serve_forever()
    except KeyboardInterrupt: pass
    finally: sapiens.stop()
