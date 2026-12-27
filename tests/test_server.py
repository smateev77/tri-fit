"""Checks mac/server.py without starting the model.   python tests/test_server.py"""
import http.client, json, pathlib, sys, threading
sys.path.insert(0, str(pathlib.Path(__file__).resolve().parent.parent / 'mac')); import server
s = server.make(0); P = s.server_port; threading.Thread(target=s.serve_forever, daemon=True).start(); server.sapiens.ask = lambda d, b, t='pose': {'P': [b], 'n': len(d)} if t == 'pose' else {'runs': [len(d)]}
def ask(m, path, body=None, **h):
    c = http.client.HTTPConnection('127.0.0.1', P); c.request(m, path, body, {k.replace('_', '-'): v for k, v in h.items()}); r = c.getresponse(); d = r.read(); return r.status, d
J = dict(Content_Type='image/jpeg'); own = f'http://127.0.0.1:{P}'; box = '/sapiens?box=1,2,3,4'
tests = [('page', ask('GET', '/')[0] == 200), ('status', 'ready' in json.loads(ask('GET', '/sapiens')[1])), ('picture', json.loads(ask('POST', box, b'x' * 9, Origin=own, **J)[1]) == {'P': [[1, 2, 3, 4]], 'n': 9}),
  ('outline', json.loads(ask('POST', '/outline', b'x' * 9, Origin=own, **J)[1]) == {'runs': [9]}), ('outline from another site is refused', ask('POST', '/outline', b'x', Origin='https://example.com', **J)[0] == 403),
  ('another site is refused', ask('POST', box, b'x', Origin='https://example.com', **J)[0] == 403), ('another host name is refused', ask('GET', '/my-fits.json', Host='evil.test')[0] == 403),
  ('no box', ask('POST', '/sapiens', b'x', **J)[0] == 400), ('not a picture', ask('POST', box, b'x', Content_Type='text/plain')[0] == 400), ('hidden files stay hidden', ask('GET', '/.git/config')[0] == 404 and ask('GET', '/%2egit/config')[0] == 404), ('only this Mac', s.server_address[0] == '127.0.0.1')]
for n, ok in tests: print('ok  ' if ok else 'FAIL', n)
sys.exit(not all(ok for _, ok in tests))
