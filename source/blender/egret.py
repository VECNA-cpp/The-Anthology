"""A white egret, feather by feather, in four poses that share every point: standing, wings up, wings spread, wings down.
blender -b --factory-startup -P v2/egret.py -- <web dir> <preview.jpg or ->      writes egret.bin + egret.json.   Metres; x to its right, y ahead, z up, feet at zero."""
import bpy, sys, os, json, gzip, time
import numpy as np
OUT, SHOT = sys.argv[sys.argv.index('--') + 1:][:2]; HERE = os.path.dirname(os.path.abspath(__file__)); sys.path.insert(0, HERE); sys.argv = [sys.argv[0], '--', OUT, OUT]
from words import spline
E = lambda *a: np.array(a, float); unit = lambda v: v / (np.linalg.norm(v, axis=-1, keepdims=True) + 1e-9)
STAND, UP, MID, DOWN = range(4); Z = .56  # how high the body is


def along(P, n, extra=None):
    """n evenly spread points of a smooth line; `extra` are values that travel along."""
    A = np.column_stack([P, extra]) if extra is not None else np.asarray(P, float); Q = np.vstack([2 * A[0] - A[1], A, 2 * A[-1] - A[-2]]); u = np.linspace(0, len(A) - 1 - 1e-6, n); i = u.astype(int); t = (u - i)[:, None]; a, b, c, d = Q[i], Q[i + 1], Q[i + 2], Q[i + 3]
    return .5 * (2 * b + (c - a) * t + (2 * a - 5 * b + 4 * c - d) * t ** 2 + (3 * b - a - 3 * c + d) * t ** 3)


class Bird:
    def __init__(s, pose): s.pose = pose; s.V, s.F, s.U, s.K, s.L, s.n, s.lean = [], [], [], [], [], 0, True; s.r = np.random.default_rng(4); s.body(); s.legs(); s.tail(); [s.wing(k) for k in (1, -1)]; s.plumes(); s.V, s.F, s.U, s.K, s.L = map(np.concatenate, (s.V, s.F, s.U, s.K, s.L))
    def add(s, v, f, uv, kind):  # uv: across, along; kind: colour, how much it hangs on the head, how far out on the wing, feather?
        s.L.append(np.full(len(f), s.lean)); s.V.append(v); s.F.append(np.asarray(f) + s.n); s.U.append(uv); s.K.append(np.broadcast_to(kind, (len(v), 4)).astype(float)); s.n += len(v)
    def tube(s, P, W, H, kind, sides=12, up=E(0, 0, 1)):
        n = len(P); T = unit(np.gradient(P, axis=0)); A = unit(np.cross(T, up)); A[np.abs(T @ up) > .98] = E(1, 0, 0); A = unit(A - T * (A * T).sum(1, keepdims=True)); A *= np.sign(A[:, :1] + 1e-6); B = np.cross(A, T); th = np.arange(sides) / sides * 6.28319
        v = (P[:, None] + A[:, None] * (np.cos(th)[None, :] * np.asarray(W)[:, None])[..., None] + B[:, None] * (np.sin(th)[None, :] * np.asarray(H)[:, None])[..., None]).reshape(-1, 3); i, j = np.meshgrid(np.arange(n - 1), np.arange(sides), indexing='ij'); a, b = i * sides + j, i * sides + (j + 1) % sides
        f = np.stack([a, b, b + sides, a, b + sides, a + sides], -1).reshape(-1, 3); c = v - np.repeat(P, sides, 0); fn = np.cross(v[f[:, 1]] - v[f[:, 0]], v[f[:, 2]] - v[f[:, 0]]); f = f if (fn * (c[f[:, 0]] + c[f[:, 1]])).sum() > 0 else f[:, [0, 2, 1]]  # its skin looks outwards
        s.add(v, f, np.stack([np.tile(np.arange(sides) / sides, n), np.repeat(np.linspace(0, 1, n), sides)], 1), np.repeat(kind, sides, 0) if np.ndim(kind) > 1 else kind)
    def body(s):
        #        y, z, half width, half height, colour (0 white, 1 bill, 2 skin at the eye, 3 legs), head
        if s.pose == STAND: C = [(-.300, .405), (-.225, .450), (-.120, .515), (-.010, .575), (.075, .632), (.112, .690), (.118, .745), (.082, .800), (.052, .855), (.066, .912), (.112, .945), (.158, .949)]
        else: C = [(-.310, Z - .005), (-.235, Z + .002), (-.120, Z + .004), (0, Z), (.105, Z - .012), (.178, Z - .026), (.215, Z - .034), (.232, Z - .012), (.216, Z + .020), (.236, Z + .046), (.280, Z + .050), (.322, Z + .043)]
        W = [.008, .040, .066, .068, .050, .030, .020, .0165, .0155, .0165, .021, .012]; H = [.008, .036, .066, .076, .058, .034, .022, .018, .0165, .0175, .0215, .0125]; head = [0, 0, 0, 0, .05, .15, .30, .5, .7, .9, 1, 1]
        P = along(np.array([(0, y, z) for y, z in C]), 40, np.array([W, H, head]).T); s.tube(P[:, :3], P[:, 3], P[:, 4], np.stack([np.zeros(40), P[:, 5], np.zeros(40), np.zeros(40)], 1), 14)
        tip = P[-1, :3]; d = E(0, 1, -.10 if s.pose == STAND else -.05); d /= np.linalg.norm(d); t = np.linspace(0, 1, 9); B = tip + d * (t * .118 - .012)[:, None]; B[:, 2] += -.004 * t ** 2; s.tube(B, .0098 * (1 - t) ** .75 + .0012, .0112 * (1 - t) ** .75 + .0012, (1, 1, 0, 0), 8)
        s.lean = False  # what follows is too small to be seen on a bird far away
        for k in (1, -1): c = P[-3, :3] + E(k * .0150, .004, .004); a = np.linspace(-1.5, 1.5, 5); s.tube(c + np.stack([np.zeros(5), np.sin(a) * .0050, np.zeros(5)], 1), .0052 * np.cos(a) + .0004, .0052 * np.cos(a) + .0004, (2, 1, 0, 0), 8)
    def legs(s):
        for k in (1, -1):
            s.lean = True
            if s.pose == STAND: J = [E(k * .032, -.035, .50), E(k * .034, -.030, .40), E(k * .035, -.052, .262), E(k * .036, -.030, .13), E(k * .037, -.012, .012)] if k > 0 else [E(k * .032, -.030, .50), E(k * .034, -.018, .40), E(k * .036, -.030, .265), E(k * .038, .010, .13), E(k * .040, .035, .012)]
            else: J = [E(k * .030, -.12, Z - .040), E(k * .026, -.21, Z - .040), E(k * .022, -.335, Z - .034), E(k * .018, -.47, Z - .036), E(k * .016, -.590, Z - .044)]
            P = along(J, 17); q = np.linspace(0, 1, 17); R = .0125 * np.exp(-q * 9) + .0050 + .0032 * np.exp(-((q - .5) / .05) ** 2) - .0008 * q; s.tube(P, R, R, np.stack([np.where(q < .12, 0, 3.), np.zeros(17), np.zeros(17), np.zeros(17)], 1), 7, E(0, 1, .2) if s.pose == STAND else E(0, 0, 1))
            s.lean = False
            for a, l in ((-.42, .074), (0, .088), (.42, .076), (3.14, .050)):
                t = np.linspace(0, 1, 6); d = E(np.sin(a) + .06 * k, np.cos(a), 0) if s.pose == STAND else unit(E(np.sin(a) * .35, -1 if abs(a) < 2 else -.8, -.10 if abs(a) < 2 else -.5)); T = J[-1] + d * (t * l)[:, None] - E(0, 0, .006 if s.pose == STAND else 0) * t[:, None] + E(0, 0, .006) * np.sin(t * 3.14)[:, None] * (s.pose == STAND); s.tube(T, .0040 * (1 - .75 * t), .0036 * (1 - .75 * t), (3, 0, 0, 0), 5)
    def feather(s, at, d, n, L, w, tip, out, bow=.10, rows=6):
        d = unit(d); n = unit(n - d * (n @ d)); x = np.cross(d, n); t = np.array([0, .18, .45, .72, .92, 1.])[:rows]; wide = w * np.array([.35, .85, 1, .92, .62 if tip < .5 else .34, .16 if tip < .5 else .05]); P = at + d * (t * L)[:, None] - n * (bow * L * t ** 2)[:, None]
        v = np.stack([P + x * (wide * c)[:, None] - n * (.16 * wide * abs(c))[:, None] for c in (-1, 0, 1)], 1).reshape(-1, 3); i, j = np.meshgrid(np.arange(rows - 1), np.arange(2), indexing='ij'); a = i * 3 + j
        s.add(v, np.stack([a, a + 1, a + 4, a, a + 4, a + 3], -1).reshape(-1, 3), np.stack([np.tile([0, .5, 1], rows), np.repeat(t, 3)], 1), np.column_stack([np.zeros(18), np.zeros(18), np.full(18, out), np.ones(18)]))
    def tail(s):
        s.lean = True
        base = E(0, -.235, .447) if s.pose == STAND else E(0, -.255, Z + .004); d = E(0, -1, -.62) if s.pose == STAND else E(0, -1, -.02); fan = .10 if s.pose == STAND else .34
        for k in range(9): a = (k - 4) / 4; s.feather(base + E(a * .016, 0, -.004 * abs(a)), d + E(a * fan, 0, 0), E(0, .5, 1) if s.pose == STAND else E(0, 0, 1), .135 - .02 * abs(a), .017, 0, 0)
    def wing(s, k):
        q = s.pose; m = E(k, 1, 1); s.lean = True
        if q == STAND:  # folded: elbow back, wrist forward again, all feathers lie along the back
            S, El, Wr, Fi = E(.050, .055, .600), E(.074, -.085, .520), E(.076, .072, .590), E(.076, -.030, .530); out = E(1, 0, .42); dirs = dict(p0=E(-.10, -1, -.72), p1=E(-.12, -1, -.66), s0=E(-.05, -1, -.80), s1=E(-.10, -1, -.62), t=E(-.16, -1, -.56), c=E(-.02, -1, -.70))
        else:
            lift, bend, sweep = {UP: (.95, .16, .10), MID: (.10, .02, 0), DOWN: (-.62, -.34, -.08)}[q]; rot = lambda v, a: E(v[0] * np.cos(a) - v[2] * np.sin(a), v[1], v[0] * np.sin(a) + v[2] * np.cos(a)); S = E(.040, .062, Z + .040); El = S + rot(E(.150, -.050, .0), lift * .85); Wr = El + rot(E(.205, .100 - sweep * .4, 0), lift); Fi = Wr + rot(E(.150, -.022 - sweep, 0), lift + bend); out = rot(E(0, 0, 1), lift); o2 = rot(E(0, 0, 1), lift + bend); b = lambda v, a=0: rot(v, lift + a)
            dirs = dict(p0=b(E(1, -.30 - sweep, 0), bend * 1.5), p1=b(E(.18, -1, 0), bend), s0=b(E(.13, -1, 0)), s1=b(E(-.04, -1, 0)), t=b(E(-.10, -1, 0)), c=b(E(.05, -1, 0)))
        n = out if q == STAND else None
        for i in range(10):  # the hand: ten long quills that open like fingers
            t = i / 9; at = Wr + (Fi - Wr) * t; d = unit(dirs['p1']) * (1 - t ** 1.25) + unit(dirs['p0']) * t ** 1.25; s.feather((at - (out if q == STAND else o2) * (.004 + .0012 * i)) * m, d * m, (out if q == STAND else o2) * m, .265 + .035 * np.sin(t * 3) - (.05 * t if q != STAND else .10 * (1 - t)), .0225 - .003 * t, 1, .62 + .38 * t, .07)
        for i in range(14):  # the forearm
            t = i / 13; at = El + (Wr - El) * t; d = dirs['s1'] * (1 - t) + dirs['s0'] * t; s.feather((at - out * (.002 + .0006 * i)) * m, d * m, out * m, .205 + .035 * t, .0255, 0, .25 + .35 * t, .10)
        for i in range(6): t = i / 5; at = S + (El - S) * (.15 + .8 * t); s.feather((at + out * .001) * m, dirs['t'] * m, out * m, .195, .029, 0, .05 + .2 * t, .12)
        s.lean = False
        for row, (l, w, h, cnt) in enumerate([(.118, .021, .006, 20), (.072, .018, .011, 18)]):  # shorter ones cover where they grow
            for i in range(cnt):
                t = i / (cnt - 1); at = S + (El - S) * t / .3 if t < .3 else El + (Wr - El) * (t - .3) / .4 if t < .7 else Wr + (Fi - Wr) * (t - .7) / .3; d = dirs['t'] if t < .3 else dirs['c'] if t < .7 else dirs['p1'] * (1.6 - (t - .7) / .3) + dirs['p0'] * ((t - .7) / .3); s.feather((at + out * h) * m, d * m, out * m, l * (1 - .25 * t), w, 0, t * .85, .16)
        s.lean = True; P = along(np.array([S, El, Wr, Fi]), 14) * m; t = np.linspace(0, 1, 14); s.tube(P, .022 - .016 * t, .015 - .010 * t, np.stack([np.zeros(14), np.zeros(14), t * .85, np.zeros(14)], 1), 8, E(0, 1, 0) if q != STAND else E(0, 0, 1))
    def plumes(s):
        s.lean = False
        for i in range(16):  # the fine long plumes of its back
            a = s.r.uniform(-1, 1); l = s.r.uniform(.20, .34); b = s.r.normal(0, .02, 2)
            if s.pose == STAND: P = along(np.array([(a * .030, -.02, .612), (a * .042, -.13, .572), (a * .050 + b[0], -.13 - l * .55, .490), (a * .055 + b[0] * 2, -.15 - l * .85, .400 + b[1])]), 7)
            else: P = along(np.array([(a * .030, 0, Z + .072), (a * .040, -.12, Z + .066), (a * .045 + b[0], -.12 - l * .6, Z + .030), (a * .05 + b[0] * 2, -.12 - l, Z + .012 + b[1] * .5)]), 7)
            t = np.linspace(0, 1, 7); x = np.stack([np.ones(7), np.zeros(7), np.zeros(7)], 1) * (.0042 * (1 - t) + .0010)[:, None]; v = np.stack([P - x, P + x], 1).reshape(-1, 3); j = np.arange(6) * 2; s.add(v, np.stack([j, j + 1, j + 3, j, j + 3, j + 2], -1).reshape(-1, 3), np.stack([np.tile([0, 1], 7), np.repeat(t, 2)], 1), (0, 0, 0, 1))


from mathutils.bvhtree import BVHTree
poses = [Bird(p) for p in range(4)]; F = poses[0].F; assert all((np.sort(b.F, 1) == np.sort(F, 1)).all() for b in poses); print('##', len(F), 'triangles', len(poses[0].V), 'points')
def look(V, F):
    n = np.zeros_like(V); f = np.cross(V[F[:, 1]] - V[F[:, 0]], V[F[:, 2]] - V[F[:, 0]]); [np.add.at(n, F[:, k], f) for k in range(3)]; n = unit(n); feathers = poses[0].K[:, 3] > .5
    tree = BVHTree.FromPolygons(V.tolist(), F.tolist(), all_triangles=True); k = (np.arange(24) + .5) / 24; ph = np.arange(24) * 2.39996; D = np.stack([np.sqrt(k) * np.cos(ph), np.sqrt(k) * np.sin(ph), np.sqrt(1 - k)], 1); ao = np.zeros(len(V))
    for i in range(len(V)):
        m = n[i]; a = unit(np.cross(m, E(0, 0, 1) if abs(m[2]) < .9 else E(1, 0, 0))); b = np.cross(m, a); d = D[:, :1] * a + D[:, 1:2] * b + D[:, 2:] * m; o = (V[i] + m * .0045).tolist(); ao[i] = np.mean([tree.ray_cast(o, q, .35)[0] is None for q in d.tolist()])
    return n, ao
blob, M = bytearray(), dict(poses=[])
def add(a):
    while len(blob) % 4: blob.append(0)
    at = len(blob); blob.extend(a.tobytes()); return [at, int(a.size)]
R = 1.4
for b in poses: n, ao = look(b.V, b.F); b.N, b.ao = n, ao; M['poses'].append(dict(pos=add(np.column_stack([np.round((b.V / R * .5 + .5) * 65535), ao * 65535]).astype(np.uint16)), nor=add(np.column_stack([np.round(n * 127), np.zeros(len(n))]).astype(np.int8))))
M.update(reach=R, uv=add(np.round(poses[0].U * 65535).astype(np.uint16)), kind=add(np.round(poses[0].K * [60, 255, 255, 255]).astype(np.uint8)), idx=add(np.concatenate([F[poses[0].L], F[~poses[0].L]]).astype(np.uint16)), lean=int(poses[0].L.sum()) * 3)
B = gzip.compress(bytes(blob), 8, mtime=0); open(OUT + '/egret.bin', 'wb').write(B); json.dump(M, open(OUT + '/egret.json', 'w'), separators=(',', ':')); print('## written', len(B) // 1024, 'KB', [b.ao.mean().round(2) for b in poses])
if SHOT != '-':
    for o in list(bpy.data.objects): bpy.data.objects.remove(o)
    sc = bpy.context.scene; sc.render.engine = 'CYCLES'; sc.cycles.samples = 24; sc.cycles.use_denoising = True; sc.render.threads_mode = 'FIXED'; sc.render.threads = 2; sc.world = bpy.data.worlds.new('w'); sc.world.use_nodes = True; sc.world.node_tree.nodes['Background'].inputs[0].default_value = (.10, .14, .10, 1)
    ms = []
    for c in ((.86, .86, .83), (.75, .38, .04), (.01, .01, .01), (.03, .03, .03)): m = bpy.data.materials.new('m'); m.use_nodes = True; m.node_tree.nodes['Principled BSDF'].inputs['Base Color'].default_value = (*c, 1); m.node_tree.nodes['Principled BSDF'].inputs['Roughness'].default_value = .6; ms.append(m)
    for i, b in enumerate(poses):
        me = bpy.data.meshes.new('b'); me.from_pydata((b.V * [1, 1, 1] + [0, 0, 0]).tolist(), [], F.tolist()); [me.materials.append(m) for m in ms]; me.polygons.foreach_set('material_index', np.round(b.K[F[:, 0], 0]).astype(np.int32)); me.polygons.foreach_set('use_smooth', np.ones(len(F), bool)); o = bpy.data.objects.new('b', me); sc.collection.objects.link(o); o.rotation_euler = (0, 0, [-1.25, -.5, -.5, -.5][i]); o.location = ([-1.75, -.72, .55, 1.72][i], 0, 0)
    l = bpy.data.lights.new('s', 'SUN'); l.energy = 4; l.angle = .05; o = bpy.data.objects.new('s', l); o.rotation_euler = (-.7, -.65, 0); sc.collection.objects.link(o); c = bpy.data.cameras.new('c'); c.lens = 60; o = bpy.data.objects.new('c', c); o.location = (0, -7.2, 1.25); o.rotation_euler = (1.48, 0, 0); sc.collection.objects.link(o); sc.camera = o
    sc.render.resolution_x, sc.render.resolution_y = 1500, 520; sc.render.image_settings.file_format = 'JPEG'; sc.render.filepath = SHOT; sc.view_settings.view_transform = 'AgX'; bpy.ops.render.render(write_still=True); print('## preview')
