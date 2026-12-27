"""Finds the joints in one picture with Meta's Sapiens2 (0.4B). With "seg" as second argument: outlines the person instead, for the front view. Started by server.py, talks over stdin/stdout, ends by itself when idle.
In:  one JSON line {"n": bytes, "box": [x0, y0, x1, y1]}, then n bytes of JPEG.   Out: one JSON line {"P": 26 points or null, "C": 26 scores}."""
import io, json, sys, os
out = os.fdopen(os.dup(1), 'w'); os.dup2(2, 1)           # libraries may print; keep the answer channel clean
import mlx.core as mx, numpy as np
from PIL import Image
from mlx_vlm import load
from mlx_vlm.models.sapiens2.generate import Sapiens2Predictor
# Sapiens2 index for each of the page's 26 names (core.js, KP); -1 = the page keeps its own point
IX = [0, 1, 2, 3, 4, 5, 6, 7, 8, 62, 41, 9, 10, 11, 12, 13, 14, -1, -1, -1, 15, 18, 16, 19, 17, 20]
def runs(m):                                             # 0/1 mask -> run lengths, starting with 0
    f = m.reshape(-1).astype(np.int8); c = np.flatnonzero(np.diff(f)) + 1; r = np.diff(np.concatenate([[0], c, [f.size]])).tolist(); return [0] + r if f[0] else r
def outline(net, im):                                     # 1024 x 1024 picture, rider in the middle -> 512 x 512 mask
    g = np.array(net.infer(mx.array(im[:, 128:896]))['segmentation']) > 0; m = np.zeros((1024, 1024), np.float32); m[:, 128:896] = g; return {'runs': runs(m.reshape(512, 2, 512, 2).mean((1, 3)) >= .5)}
def main(model, task='pose'):
    mx.set_cache_limit(200 * 1024 * 1024); net = Sapiens2Predictor(load(model)[0])
    print(json.dumps({'ready': True}), file=out, flush=True)
    while line := sys.stdin.buffer.readline():
        q = json.loads(line); data = sys.stdin.buffer.read(q['n'])
        try:
            im = np.asarray(Image.open(io.BytesIO(data)).convert('RGB'))
            if task == 'seg': assert im.shape == (1024, 1024, 3); print(json.dumps(outline(net, im)), file=out, flush=True); mx.clear_cache(); continue
            r = net.infer(mx.array(im), boxes=np.array([q['box']], np.float32), flip_test=False)
            P, C = np.array(r['keypoints'])[0], np.array(r['scores'])[0]
            ans = {'P': [None if i < 0 else [round(float(v), 2) for v in P[i]] for i in IX], 'C': [0 if i < 0 else round(float(C[i]), 3) for i in IX]}
        except Exception as e: ans = {'error': f'{type(e).__name__}: {e}'}
        print(json.dumps(ans), file=out, flush=True)
if __name__ == '__main__': main(*sys.argv[1:3])
