"""Carves the titles: letters with two slanted faces that meet in a ridge, like cut stone.
blender -b --factory-startup -P work/cards/letters.py -- <out.glb>      one mesh per project: title (letters 1 high) and its number
UVMap = where in the letter, UV2 = which letter counted from the left (0..1), light"""
import bpy, sys, json, math, time
import numpy as np
from mathutils import Vector
from mathutils.geometry import delaunay_2d_cdt
OUT = sys.argv[sys.argv.index('--') + 1]; T0 = time.time(); say = lambda *a: print('%5.1fs' % (time.time() - T0), *a, flush=True)
import os; R = os.path.abspath('work/cards/raw').replace('\\', '/') + '/'; D = json.load(open(R + 'glyphs.json')); SIZE, BASE, PAD = D['size'], D['base'], D['pad']
bpy.ops.wm.read_factory_settings(use_empty=True)

def outline(ch):
    im = bpy.data.images.load(R + 'g%d.png' % ord(ch), check_existing=False); w, h = im.size; a = np.empty(w * h * 4, 'f'); im.pixels.foreach_get(a); g = a.reshape(h, w, 4)[..., 0]; bpy.data.images.remove(im)
    g = g[::1]  # row 0 is the bottom
    # marching squares at one half
    segs = []; A, B, C, E = g[:-1, :-1], g[:-1, 1:], g[1:, 1:], g[1:, :-1]; k = (A > .5) + 2 * (B > .5) + 4 * (C > .5) + 8 * (E > .5)
    t = lambda p, q: (.5 - p) / (q - p)
    for y, x in zip(*np.nonzero((k > 0) & (k < 15))):
        a, b, c, e = A[y, x], B[y, x], C[y, x], E[y, x]; q = k[y, x]
        P = {0: lambda: (x + t(a, b), y), 1: lambda: (x + 1, y + t(b, c)), 2: lambda: (x + t(e, c), y + 1), 3: lambda: (x, y + t(a, e))}
        for i, j in {1: [(3, 0)], 2: [(0, 1)], 3: [(3, 1)], 4: [(1, 2)], 5: [(3, 2), (1, 0)], 6: [(0, 2)], 7: [(3, 2)], 8: [(2, 3)], 9: [(2, 0)], 10: [(2, 1), (0, 3)], 11: [(2, 1)], 12: [(1, 3)], 13: [(1, 0)], 14: [(0, 3)]}[int(q)]: segs.append((P[i](), P[j]()))
    key = lambda p: (round(p[0] * 512), round(p[1] * 512)); nxt = {key(a): (key(b), b) for a, b in segs}; loops = []
    while nxt:
        s, (n, p) = nxt.popitem(); L = [p]
        while n in nxt: n, p = nxt.pop(n); L.append(p)
        if len(L) > 12: loops.append(np.array(L, float))
    return loops

def simple(P, tol):
    """Leaves out points that lie on a straight line anyway."""
    n = len(P); i0 = int(np.argmin(P.sum(1))); P = np.roll(P, -i0, 0); j = int(np.argmax(((P - P[0]) ** 2).sum(1))); keep = {0, j}
    def go(a, b):
        if b - a < 2: return
        p, q = P[a], P[b % n]; d = q - p; L = np.hypot(*d) or 1; m = P[a + 1:b] - p; o = np.abs(m[:, 0] * d[1] - m[:, 1] * d[0]) / L; k = int(np.argmax(o))
        if o[k] > tol: keep.add(a + 1 + k); go(a, a + 1 + k); go(a + 1 + k, b)
    go(0, j); go(j, n); return P[sorted(keep)]

def dist(Q, S0, S1):
    out = np.full(len(Q), 1e9); d = S1 - S0; l = (d ** 2).sum(1)
    for i in range(0, len(Q), 4000):
        q = Q[i:i + 4000, None]; t = np.clip(((q - S0) * d).sum(2) / l, 0, 1); out[i:i + 4000] = np.sqrt(((q - S0 - t[..., None] * d) ** 2).sum(2)).min(1)
    return out

def carve(ch):
    loops = [simple(l, .45) for l in outline(ch)]; S0 = np.concatenate(loops); S1 = np.concatenate([np.roll(l, -1, 0) for l in loops])
    lo, hi = S0.min(0), S0.max(0); st = 5.0; gx, gy = np.meshgrid(np.arange(lo[0], hi[0], st), np.arange(lo[1], hi[1], st)); Q = np.stack([gx.ravel(), gy.ravel()], 1)
    x, y = Q[:, 0:1], Q[:, 1:2]; c = ((S0[:, 1] > y) != (S1[:, 1] > y)) & (x < (S1[:, 0] - S0[:, 0]) * (y - S0[:, 1]) / (S1[:, 1] - S0[:, 1] + 1e-12) + S0[:, 0]); Q = Q[c.sum(1) % 2 == 1]
    d = dist(Q, S0, S1); e = 1.5; gr = np.stack([dist(Q + [e, 0], S0, S1) - dist(Q - [e, 0], S0, S1), dist(Q + [0, e], S0, S1) - dist(Q - [0, e], S0, S1)], 1) / (2 * e); m = np.hypot(gr[:, 0], gr[:, 1])
    ridge = (m < .82) & (d > 3)
    # climbs onto the ridge
    P = Q[ridge].copy()
    for step in (2, 1, .5, .25):
        for _ in range(3):
            c8 = [P + step * np.array([math.cos(a), math.sin(a)]) for a in np.arange(8) * math.pi / 4]; ds = np.stack([dist(P, S0, S1)] + [dist(k, S0, S1) for k in c8]); b = ds.argmax(0); P = np.where((b == 0)[:, None], P, np.stack([P] + c8)[b, np.arange(len(P))])
    keep = [];  # not two in the same place
    seen = set()
    for p in P:
        k = (round(p[0] / 4), round(p[1] / 4))
        if k not in seen: seen.add(k); keep.append(p)
    P = np.array(keep) if keep else np.zeros((0, 2)); body = Q[(~ridge) & (d > 6)][::3]
    V = np.concatenate([S0, P, body]); E = []; o = 0
    for l in loops: n = len(l); E += [(o + i, o + (i + 1) % n) for i in range(n)]; o += n
    vs, es, fs, ov, oe, of = delaunay_2d_cdt([Vector(v) for v in V], E, [], 1, 1e-4)
    vs = np.array([tuple(v) for v in vs]); F = np.array([f for f in fs if len(f) == 3]); mid = vs[F].mean(1); x, y = mid[:, 0:1], mid[:, 1:2]
    c = ((S0[:, 1] > y) != (S1[:, 1] > y)) & (x < (S1[:, 0] - S0[:, 0]) * (y - S0[:, 1]) / (S1[:, 1] - S0[:, 1] + 1e-12) + S0[:, 0]); F = F[c.sum(1) % 2 == 1]
    a, b, k = vs[F[:, 0]], vs[F[:, 1]], vs[F[:, 2]]; turn = (b[:, 0] - a[:, 0]) * (k[:, 1] - a[:, 1]) - (b[:, 1] - a[:, 1]) * (k[:, 0] - a[:, 0]); F[turn < 0] = F[turn < 0][:, ::-1]
    z = dist(vs, S0, S1); z[z < 1e-3] = 0
    return loops, vs, F, z

def build(ch, cache={}):
    if ch in cache: return cache[ch]
    loops, vs, F, z = carve(ch); SLOPE, DEEP, LIP = .78, 46., 2.2
    P = np.concatenate([vs, z[:, None] * SLOPE + LIP], 1).tolist(); f = F.tolist(); o = len(P); lay = {}
    for l in loops: # the sides, straight down
        n = len(l); top = [[p[0], p[1], LIP] for p in l]; low = [[p[0], p[1], -DEEP] for p in l]; P += top + low
        f += [[o + i, o + n + i, o + n + (i + 1) % n, o + (i + 1) % n] for i in range(n)]; o += 2 * n
    m = bpy.data.meshes.new('g'); m.from_pydata(P, [], f); m.validate(); m.update(); ob = bpy.data.objects.new('g', m); bpy.context.scene.collection.objects.link(ob); bpy.context.view_layer.objects.active = ob; ob.select_set(True)
    w = ob.modifiers.new('w', 'WELD'); w.merge_threshold = .05; bpy.ops.object.modifier_apply(modifier='w')
    d = ob.modifiers.new('d', 'DECIMATE'); d.decimate_type = 'DISSOLVE'; d.angle_limit = math.radians(3.2); bpy.ops.object.modifier_apply(modifier='d')
    t = ob.modifiers.new('t', 'TRIANGULATE'); bpy.ops.object.modifier_apply(modifier='t')
    vol = ob.data; bpy.ops.object.mode_set(mode='EDIT'); bpy.ops.mesh.select_all(action='SELECT'); bpy.ops.object.mode_set(mode='OBJECT')
    v = np.empty(len(vol.vertices) * 3, 'f'); vol.vertices.foreach_get('co', v); fs = [tuple(p.vertices) for p in vol.polygons]; bpy.data.objects.remove(ob); cache[ch] = (v.reshape(-1, 3), np.array(fs)); say(repr(ch), len(cache[ch][0]), len(fs)); return cache[ch]

objs = []
for site in range(5):
    for name, rows in (('title%d' % (site + 1), (0, 1)), ('number%d' % (site + 1), (9,))):
        VV, FF, ID, o = [], [], [], 0; L = [l for l in D['lines'] if l['site'] == site and l['row'] in rows]; total = sum(len(l['text'].replace(' ', '')) for l in L); k = 0
        for l in L:
            for ch, x in zip(l['text'], l['at']):
                if ch == ' ': continue
                v, f = build(ch); v = v.copy(); v[:, 0] += x - PAD; v[:, 1] -= 460 - BASE; v /= SIZE * .7
                VV.append(np.concatenate([v, np.full((len(v), 1), l['row'] if l['row'] < 9 else 0)], 1)); FF.append(f + o); ID.append(np.full(len(v), (k + .5) / total)); o += len(v); k += 1
        V, F, I = np.concatenate(VV), np.concatenate(FF), np.concatenate(ID); m = bpy.data.meshes.new(name); m.from_pydata(V[:, :3].tolist(), [], F.tolist()); m.polygons.foreach_set('use_smooth', np.ones(len(F), bool)); m.set_sharp_from_angle(angle=math.radians(24))
        li = np.empty(len(m.loops), int); m.loops.foreach_get('vertex_index', li)
        m.uv_layers.new(name='UVMap').data.foreach_set('uv', np.stack([V[:, 3], np.zeros(len(V))], 1)[li].astype('f').ravel())   # which line
        m.uv_layers.new(name='UV2').data.foreach_set('uv', np.stack([I, np.zeros(len(V))], 1)[li].astype('f').ravel())
        ob = bpy.data.objects.new(name, m); bpy.context.scene.collection.objects.link(ob); objs.append(ob); say(name, len(V), len(F))
bpy.ops.object.select_all(action='SELECT')
bpy.ops.export_scene.gltf(filepath=OUT, export_format='GLB', export_yup=False, export_normals=True, export_texcoords=True, export_materials='NONE', export_draco_mesh_compression_enable=True, export_draco_mesh_compression_level=7, export_draco_position_quantization=14, export_draco_normal_quantization=10, export_draco_texcoord_quantization=10)
import os; say('written', os.path.getsize(OUT) // 1024, 'KB')
