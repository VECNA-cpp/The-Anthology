"""The five giants behind the source and the cliff the water falls over.
blender -b --factory-startup -P v2/giants.py -- trunks <web dir> [quick]     five trunks with bark from scans, creepers, veins of sap, baked light
blender -b --factory-startup -P v2/giants.py -- pillars <web dir> [quick]    the ten slimmer trees that stand nearer
blender -b --factory-startup -P v2/giants.py -- wall <web dir> [quick]       a cliff of scanned rock, seen from the pool: colour, depth and light"""
import bpy, sys, os, time
import numpy as np
JOB, WEB, *REST = sys.argv[sys.argv.index('--') + 1:]
QUICK = 'quick' in REST
HERE = os.path.dirname(os.path.abspath(__file__)).replace('\\', '/'); PH = HERE.rsplit('/', 1)[0] + '/work/ph'
sys.path.insert(0, HERE); sys.argv = [sys.argv[0], '--', WEB, WEB]
from words import Bush, spline, light, LEAF, BARK, CUT
T0 = time.time(); say = lambda *a: print('##', '%5.1fs' % (time.time() - T0), *a, flush=True)
TO_SUN = np.array([-.66, .42, .8]); TO_SUN /= np.linalg.norm(TO_SUN)

GIANTS = [dict(x=-9.2, y=13.5, r=1.25, lean=(.02, .01)), dict(x=-14.6, y=15.5, r=1.45, lean=(.015, 0)), dict(x=7.6, y=17.5, r=1.35, lean=(.03, .01)), dict(x=12.6, y=13.2, r=1.30, lean=(-.01, .02)), dict(x=14.9, y=23.0, r=1.70, lean=(0, 0))]
COLUMNS = [(-5.4, 9.5, .42), (-9.2, 8.2, .55), (-3.0, 13.5, .36), (7.6, 11.2, .50), (11.0, 8.4, .62), (-7.6, 15.5, .5), (5.0, 15.8, .38), (9.6, 16.5, .55), (-12.5, 13, .7), (14.5, 13.5, .6)]
SLIM = JOB == 'pillars'; OTHERS = [(g['x'], g['y'], g['r'] * .8) for g in GIANTS] if SLIM else COLUMNS
if SLIM:  # they stand exactly where the first version of the forest had its plain columns
    z_ = np.load(HERE.rsplit('/', 1)[0] + '/work/web/WA.npz')['v']; GIANTS = [dict(x=x, y=y, r=R * 1.12, lean=(0, 0), seed=i + 3, z0=float(z_[(np.hypot(z_[:, 0] - x, z_[:, 1] - y) < 2 * R)][:, 2].min()) + .45) for i, (x, y, R) in enumerate(COLUMNS)]
W, H, COL = (2048, 1024, 204) if SLIM else (2048, 1536, 409)  # the picture all of them share, one column each
if QUICK: W, H, COL = W // 2, H // 2, COL // 2
smooth = lambda a, b, x: (lambda t: t * t * (3 - 2 * t))(np.clip((x - a) / (b - a), 0, 1))
mix = lambda a, b, t: a + (b - a) * t


def noise(p, seed=0):
    p = np.asarray(p, np.float32); i = np.floor(p).astype(np.int64); f = p - i; f = f * f * f * (f * (f * 6 - 15) + 10)
    def h(a, b, c):
        n = ((i[..., 0] + a) * 374761393 + (i[..., 1] + b) * 668265263 + (i[..., 2] + c) * 1274126177 + seed * 982451653) & 0xffffffff
        n = ((n ^ (n >> 13)) * 1274126177) & 0xffffffff; return ((n ^ (n >> 16)) & 0xffff).astype(np.float32) / 65535
    x, y, z = f[..., 0], f[..., 1], f[..., 2]
    L = lambda c: mix(mix(h(0, 0, c), h(1, 0, c), x), mix(h(0, 1, c), h(1, 1, c), x), y)
    return mix(L(0), L(1), z) * 2 - 1
def fbm(p, n=4, seed=0): return sum(noise(np.asarray(p) * 2.03 ** k, seed + k) * .5 ** k for k in range(n)) / (2 - .5 ** (n - 1))


class Creeper(Bush):
    def leaf(self, at, dir_, face, size, g):
        """Eight triangles are enough for a leaf fifteen metres away."""
        r = self.r; f = face / np.linalg.norm(face); d = dir_ - f * dir_.dot(f) * .6; d /= np.linalg.norm(d); s = np.cross(f, d); s /= np.linalg.norm(s); f = np.cross(d, s); x0, y0, x1, y1, side = CUT[r.integers(len(CUT))]; w = (y1 - y0) / (x1 - x0); droop, fold = r.uniform(.15, .45), r.uniform(.10, .30)
        u, v = np.meshgrid([0, .55, 1.], [-1, 0, 1.], indexing='ij'); u, v = u.ravel(), v.ravel(); o = (d * u[:, None] + s * (v * w / 2)[:, None] + f * (np.abs(v) * fold * w * .6 - droop * u ** 2)[:, None]) * size; n = f + d * (2 * droop * u)[:, None] - s * (np.sign(v) * fold)[:, None]; t = u if side == 0 else 1 - u
        i, j = np.meshgrid(np.arange(2), np.arange(2), indexing='ij'); a = i * 3 + j; self.put(np.repeat(np.asarray(at)[None], 9, 0), o, n, g, LEAF, r.uniform(), np.stack([(x0 + (x1 - x0) * t) / 1600, (y0 + (y1 - y0) * (v * .5 + .5)) / 800], 1), np.stack([a, a + 1, a + 3, a + 1, a + 4, a + 3], -1).reshape(-1, 3))


class Scan:
    """A scanned surface, small enough for what is seen from fifteen metres away, repeated without a seam."""
    def __init__(self, name, metres, size=512, tall=1):
        self.m = (metres, metres * tall); d = f'{PH}/tex/{name}'; self.c = self.read(f'{d}/Diffuse.jpg', size, tall); self.h = self.read(f'{d}/Displacement.png', size, tall)[..., 0]
        lo, hi = np.percentile(self.h, [2, 98]); self.h = np.clip((self.h - lo) / (hi - lo), 0, 1)
    def read(self, f, size, tall):
        im = bpy.data.images.load(f); im.colorspace_settings.name = 'Non-Color'; im.scale(size, size * tall); a = np.empty(size * size * tall * 4, np.float32); im.pixels.foreach_get(a); bpy.data.images.remove(im); a = a.reshape(size * tall, size, 4)[..., :3]
        return a if 'Displ' in f else np.where(a < .04045, a / 12.92, ((a + .055) / 1.055) ** 2.4).astype(np.float32)
    def at(self, u, v, what):
        a = getattr(self, what); h, w = a.shape[:2]; x = u / self.m[0] * w; y = v / self.m[1] * h; i, j = np.floor(x).astype(int), np.floor(y).astype(int); fx, fy = (x - i), (y - j)
        if a.ndim == 3: fx, fy = fx[..., None], fy[..., None]
        g = lambda a_, b_: a[(j + b_) % h, (i + a_) % w]
        return mix(mix(g(0, 0), g(1, 0), fx), mix(g(0, 1), g(1, 1), fx), fy)
    def around(self, P, N, what, turn=0.):
        """From three sides, so nothing is stretched on roots or on the flanks of a buttress."""
        c, s = np.cos(turn), np.sin(turn); x, y, z = P[..., 0] * c - P[..., 1] * s, P[..., 0] * s + P[..., 1] * c, P[..., 2]; n = np.abs(np.stack([N[..., 0] * c - N[..., 1] * s, N[..., 0] * s + N[..., 1] * c, N[..., 2] * .8], -1)) ** 4; n /= n.sum(-1, keepdims=True) + 1e-9
        if what == 'c': n = n[..., None, :]
        return self.at(y, z, what) * n[..., 0] + self.at(x + 3.1, z + .7, what) * n[..., 1] + self.at(x + 1.3, y + 2.2, what) * n[..., 2]


class Trunk:
    def __init__(s, i):
        g = s.g = GIANTS[i]; s.i = i; r = s.r = np.random.default_rng(700 + i * 13); s.o = np.array([g['x'], g['y'], 0.]); K = 7
        m = .5 if SLIM else 1; s.but = [dict(a=(k + r.uniform(-.28, .28)) * 6.2832 / K, reach=g['r'] * r.uniform(.75, 1.9) * m, h=r.uniform(.8, 2.3) * m, w=r.uniform(.15, .24), bend=r.normal(0, .16), run=r.uniform(.5, 1.5) * m * m) for k in range(K)]
        s.vines = [dict(a=r.uniform(0, 6.283), tilt=r.normal(0, .055), wig=r.uniform(.05, .16), f=r.uniform(.25, .7), p=r.uniform(0, 6.28), w=r.uniform(.035, .11) * (m + .1), z0=r.uniform(-1, 3)) for k in range(int(r.integers(0, 7)) if SLIM else [13, 7, 15, 10, 8][i])]
        s.ph = r.uniform(0, 6.28, 4); s.seed = 40 + i * 9
    def centre(s, z):
        g = s.g; zz = z - g.get('z0', 0)
        if SLIM: return np.stack([g['x'] + .525 * np.sin(zz * .22 + g['seed']) * zz / 17, g['y'] + .3 * np.cos(zz * .19 + g['seed']) * zz / 17, z], -1)
        return np.stack([g['x'] + g['lean'][0] * z + .20 * np.sin(z * .22 + s.ph[0]), g['y'] + g['lean'][1] * z + .16 * np.sin(z * .19 + s.ph[1]), z], -1)
    def radius(s, a, z, fine=True):
        g = s.g; z = z - g.get('z0', 0); zz = np.maximum(z, 0); r = g['r'] * (.70 + .14 * np.exp(-zz / 3) - zz * .008) if SLIM else g['r'] * (.64 + .24 * np.exp(-zz / 5) - zz * .005)
        for b in s.but:
            d = np.abs((a - b['a'] - b['bend'] * np.exp(-zz / 1.2) + np.pi) % 6.2832 - np.pi)
            thin = .62 + .38 * smooth(0, 3, zz)
            r = r + (b['reach'] * np.exp(-zz / b['h']) + b['run'] * np.exp(-zz / .22)) * np.exp(-(d / (b['w'] * thin)) ** 1.55) + g['r'] * .13 * np.exp(-zz / 10) * np.exp(-(d / .27) ** 2)
        core = np.stack([np.cos(a) * g['r'], np.sin(a) * g['r'], z], -1)
        r = r + .085 * min(1, g['r']) * fbm(core * [.9, .9, .55], 3, s.seed) * (1 + .6 * np.exp(-zz / 2)) + .030 * min(1, g['r'] + .2) * fbm(core * [3.4, 3.4, 1.3], 3, s.seed + 5)
        for v in s.vines:  # roots of a strangler fig hold the trunk: they grew down along it and into it
            at = v['a'] + v['tilt'] * z + v['wig'] * np.sin(z * v['f'] + v['p']) + .03 * np.sin(z * 2.1 + v['p']); d = np.abs((a - at + np.pi) % 6.2832 - np.pi) * r
            r = r + v['w'] * np.sqrt(np.maximum(0, 1 - (d / (v['w'] * 1.15)) ** 2)) * .95 * smooth(v['z0'] - .5, v['z0'] + .5, z)
        return r
    def at(s, a, z, out=0.):
        r = s.radius(a, z) + out; c = s.centre(z); return np.stack([c[..., 0] + np.cos(a) * r, c[..., 1] + np.sin(a) * r, z], -1)
    # u runs around the visible side, slower where the foot folds; v runs up, slower near the ground
    def frame(s):
        a = np.linspace(-np.pi / 2 - 2.02, -np.pi / 2 + 2.02, 1600); p = s.at(a, np.full_like(a, .55)); L = np.concatenate([[0], np.cumsum(np.linalg.norm(np.diff(p, axis=0), axis=1))]); t = .60 * L / L[-1] + .40 * np.linspace(0, 1, 1600); s.A = (t, a); return s
    def a_of(s, u): return np.interp(u, *s.A)
    def u_of(s, a): return np.interp(a, s.A[1], s.A[0])
    @staticmethod
    def z_of(v): return (-.35 + 13.8 * (.55 * v + .45 * v * v)) * (1.18 if SLIM else 1)
    @staticmethod
    def v_of(z): q = (z / (1.18 if SLIM else 1) + .35) / 13.8; return (-.55 + np.sqrt(np.maximum(.3025 + 1.8 * q, 0))) / .9


def grid(n, m): i, j = np.meshgrid(np.arange(m - 1), np.arange(n - 1), indexing='ij'); a = i * n + j; return np.stack([a, a + 1, a + n + 1, a + n], -1).reshape(-1, 4)
def normals(P): n = np.cross(np.gradient(P, axis=1), np.gradient(P, axis=0)); return n / (np.linalg.norm(n, axis=-1, keepdims=True) + 1e-9)
uv_of = lambda i, u, v: ((i * COL + 4.5 + u * (COL - 9)) / W, (.5 + v * (H - 1)) / H)
def canopy(x, y):  # leaves high above: where they leave a gap, a patch of sun comes through
    p = np.stack([np.asarray(x) * .33, np.asarray(y) * .33, np.full(np.shape(x), 4.4)], -1); return fbm(p, 4, 3) > .02


def mesh(name, P, F, uv=None):
    me = bpy.data.meshes.new(name); me.vertices.add(len(P)); me.vertices.foreach_set('co', np.asarray(P, np.float32).ravel()); k = F.shape[1]; me.loops.add(F.size); me.loops.foreach_set('vertex_index', F.ravel().astype(np.int32)); me.polygons.add(len(F)); me.polygons.foreach_set('loop_start', np.arange(0, F.size, k, dtype=np.int32)); me.polygons.foreach_set('loop_total', np.full(len(F), k, np.int32)); me.polygons.foreach_set('use_smooth', np.ones(len(F), bool))
    if uv is not None: me.uv_layers.new(name='uv').data.foreach_set('uv', uv[F.ravel()].astype(np.float32).ravel())
    me.update(); me.validate(); o = bpy.data.objects.new(name, me); bpy.context.scene.collection.objects.link(o); return o
def picture(name, a):
    h, w = a.shape[:2]; im = bpy.data.images.new(name, w, h, float_buffer=True); im.colorspace_settings.name = 'Non-Color'; q = np.ones((h, w, 4), np.float32); q[..., :3] = a if a.ndim == 3 else a[..., None]; im.pixels.foreach_set(q.ravel()); return im
def plain(name, c):
    m = bpy.data.materials.new(name); m.use_nodes = True; b = m.node_tree.nodes['Principled BSDF']; b.inputs['Base Color'].default_value = (*c, 1); b.inputs['Roughness'].default_value = 1; b.inputs['Specular IOR Level'].default_value = 0; return m


def setup(spp):
    sc = bpy.context.scene; sc.render.engine = 'CYCLES'; cy = sc.cycles; cy.device = 'CPU'; cy.samples = spp; cy.use_adaptive_sampling = False; cy.max_bounces = cy.diffuse_bounces = 3; cy.glossy_bounces = 0; cy.sample_clamp_indirect = 4; sc.render.threads_mode = 'FIXED'; sc.render.threads = 3; sc.view_settings.view_transform = 'Raw'
    w = sc.world or bpy.data.worlds.new('w'); sc.world = w; w.use_nodes = True; nt = w.node_tree; bg = nt.nodes['Background']; tc = nt.nodes.new('ShaderNodeTexCoord'); se = nt.nodes.new('ShaderNodeSeparateXYZ'); mr = nt.nodes.new('ShaderNodeMapRange'); mr.inputs[1].default_value, mr.inputs[2].default_value, mr.inputs[3].default_value, mr.inputs[4].default_value = -.15, 1, .10, 1.0
    nt.links.new(tc.outputs['Generated'], se.inputs[0]); nt.links.new(se.outputs[2], mr.inputs[0]); nt.links.new(mr.outputs[0], bg.inputs[1]); bg.inputs[0].default_value = (1, 1, 1, 1)
    l = bpy.data.lights.new('sun', 'SUN'); l.energy = np.pi; l.angle = .012; o = bpy.data.objects.new('sun', l); sc.collection.objects.link(o); from mathutils import Vector; o.rotation_euler = Vector(TO_SUN).to_track_quat('Z', 'Y').to_euler()
    return sc, bg, mr, o


def trunks():
    for o in list(bpy.data.objects): bpy.data.objects.remove(o)
    T = [Trunk(i).frame() for i in range(len(GIANTS))]; oak, willow, mossy, ground = Scan('jolcham_oak_bark_01', 1.7, 320, 2), Scan('bark_willow', 1.5, 300), Scan('lichen_rock', 1.9, 380), Scan('forrest_ground_01', 1.1, 256); say('scans')
    colour, height, glow = np.zeros((H, W, 3), np.float32), np.zeros((H, W), np.float32), np.zeros((H, W), np.float32)
    out = dict(pos=[], uv=[], who=[], idx=[]); vein = dict(pos=[], nor=[], who=[], idx=[]); base = vb = 0; low = []; bush = Creeper(17); meshes = []
    for t in T:
        i = t.i; r = t.r; u, v = np.meshgrid((np.arange(COL) - 4) / (COL - 9), np.arange(H) / (H - 1)); a, z = t.a_of(np.clip(u, 0, 1)), t.z_of(v); P = t.at(a, z); N = normals(P); Q = P - t.centre(z) * [1, 1, 0]; turn = 1.1 * i
        # bark: two scans in patches, moss where rain stays, pale lichen higher up, dark runs of water
        k = smooth(-.18, .18, fbm(Q * [.5, .5, .28], 3, t.seed + 20) + [.10, -.25, .22, 0, -.05, -.30, .30, -.1, .15, -.2][i])[..., None]; c = mix(oak.around(Q, N, 'c', turn), willow.around(Q, N, 'c', turn) * 1.35, k); h = mix(oak.around(Q, N, 'h', turn), willow.around(Q, N, 'h', turn), k[..., 0])
        lum = c.mean(-1, keepdims=True); c = mix(lum, c, .75) * [1.06, .98, .84] * 1.05
        soft = smooth(-.55, .55, fbm(Q * [6, 6, .45], 3, t.seed + 30))[..., None]; c = c * mix(.52, 1.08, soft)
        pale = smooth(.12, .34, fbm(Q * [1.3, 1.3, 1.0], 4, t.seed + 40) + .10 * smooth(1, 6, z) - .10 + (.22 * (i % 3 == 1) if SLIM else 0))[..., None] * smooth(.25, .6, mossy.around(Q, N, 'c', turn).mean(-1) * 6)[..., None]; c = mix(c, np.array([.29, .31, .235]) * (.6 + .8 * h[..., None]), pale * .62)
        grain = ground.around(Q, N, 'c', turn).mean(-1); grain = np.clip(grain / grain.mean(), .3, 2.2)
        m = smooth(.02, .34, fbm(Q * [.8, .8, .5], 4, t.seed + 50) + .55 * N[..., 2] + .30 * np.exp(-np.maximum(z, 0) / 2.2) + .10 * N[..., 0] - .10 + .16 * (h - .5)); m = m * (.35 + .65 * smooth(13, 3, z))
        moss = np.array([.074, .118, .026]) * (.45 + .62 * grain[..., None]) * mix(np.array([1.25, 1.0, .75]), np.array([.72, .95, 1.0]), smooth(-.4, .4, fbm(Q * 2.2, 3, t.seed + 60))[..., None]); c = mix(c * (.45 + .85 * h[..., None]), moss, m[..., None])
        x0 = i * COL; colour[:, x0:x0 + COL] = c; height[:, x0:x0 + COL] = .045 * h * (1 - .6 * m) + .030 * m * (.6 + .3 * grain)
        # sap: gathers in the roots, climbs the ridges, forks
        du, dv = np.linalg.norm(np.gradient(P, axis=1), axis=-1), np.linalg.norm(np.gradient(P, axis=0), axis=-1)
        def thread(a0, z0, z1, wide, delay):
            nonlocal vb
            n = int(16 + (z1 - z0) * 4.2); zz = z0 + (z1 - z0) * np.linspace(0, 1, n) ** 1.25; ph, drift = r.uniform(0, 6.28), r.normal(0, .035); aa = a0 + drift * (zz - z0) + .10 * np.sin(zz * .85 + ph) * np.minimum(1, zz - z0) + .035 * np.sin(zz * 2.7 + ph * 2) + .02 * np.sin(zz * 5.3 + ph)
            C = t.at(aa, zz, .030); Tn = np.gradient(C, axis=0); Tn /= np.linalg.norm(Tn, axis=1, keepdims=True); o = C - t.centre(zz); o[:, 2] = 0; o /= np.linalg.norm(o, axis=1, keepdims=True); sd = np.cross(Tn, o); sd /= np.linalg.norm(sd, axis=1, keepdims=True); R = wide * (1 - .78 * np.linspace(0, 1, n)) * (.8 + .35 * np.sin(np.arange(n) * 1.7 + ph)); q = np.arange(5) / 4 * np.pi
            d = sd[:, None] * np.cos(q)[None, :, None] + o[:, None] * np.sin(q)[None, :, None]; late = delay + (1 - delay) * zz / 17
            vein['pos'].append((C[:, None] + d * R[:, None, None]).reshape(-1, 3)); vein['nor'].append(d.reshape(-1, 3)); vein['who'].append(np.stack([np.full(n * 5, i), np.repeat(late, 5)], 1)); ii, jj = np.meshgrid(np.arange(n - 1), np.arange(4), indexing='ij'); b = vb + ii * 5 + jj; vein['idx'].append(np.stack([b, b + 1, b + 5, b + 1, b + 6, b + 5], -1).reshape(-1, 3)); vb += n * 5
            uu, vv = t.u_of((aa + np.pi / 2 + np.pi) % 6.2832 - np.pi - np.pi / 2) * (COL - 9) + 4, t.v_of(zz) * (H - 1)
            for x, y, w_ in zip(uu, vv, R):
                if not 5 < x < COL - 6 or not 0 <= y < H - 1: continue
                sx, sy = du[int(y), int(x)] + 1e-4, dv[int(y), int(x)] + 1e-4; rx, ry = int(min(60, .5 / sx)) + 1, int(min(90, .5 / sy)) + 1; X0, X1, Y0, Y1 = max(0, int(x) - rx), min(COL, int(x) + rx), max(0, int(y) - ry), min(H, int(y) + ry)
                yy, xx = np.mgrid[Y0:Y1, X0:X1]; d2 = ((xx - x) * sx) ** 2 + ((yy - y) * sy) ** 2; g = glow[Y0:Y1, x0 + X0:x0 + X1]; np.maximum(g, np.exp(-d2 / .018) * (.5 + 5 * w_), out=g)
            return lambda q_: np.interp(q_, zz, aa)
        for b in ([] if SLIM else t.but):
            if abs((b['a'] + np.pi / 2 + np.pi) % 6.2832 - np.pi) > 1.9: continue
            wide = r.uniform(.045, .080); f = thread(b['a'], .02, r.uniform(8, 13), wide, 0)
            for _ in range(4): zf = r.uniform(.6, 6.5); thread(float(f(zf)) + r.normal(0, .02), zf, zf + r.uniform(2, 6), wide * .6, .02)
        # what the page draws: the same surface with far fewer points, in the same picture
        nu, nv = (24, 40) if SLIM else (46, 54); uu, vv = np.meshgrid(np.linspace(0, 1, nu), np.linspace(0, 1, nv) ** 1.25); p = t.at(t.a_of(uu), t.z_of(vv)); q = grid(nu, nv); tu, tv = uv_of(i, uu, vv)
        out['pos'].append(p.reshape(-1, 3)); out['uv'].append(np.stack([tu, tv], -1).reshape(-1, 2)); out['who'].append(np.full(nu * nv, i)); out['idx'].append(np.concatenate([q[:, [0, 1, 2]], q[:, [0, 2, 3]]]) + base); base += nu * nv
        # what the light is measured on
        nu, nv = ((60, 260) if SLIM else (120, 260)) if QUICK else ((110, 560) if SLIM else (232, 560)); uu, vv = np.meshgrid(np.linspace(0, 1, nu), np.linspace(0, 1, nv)); p = t.at(t.a_of(uu), t.z_of(vv)); tu, tv = uv_of(i, uu, vv); meshes.append((p.reshape(-1, 3), grid(nu, nv), np.stack([tu, tv], -1).reshape(-1, 2)))
        # creepers climb it, lianas hang from it
        for _ in range(int(r.integers(1, 3)) if SLIM else [4, 3, 4, 5, 3][i]):
            a0 = -np.pi / 2 + r.uniform(-1.5, 1.5); z1 = r.uniform(2.5, 8.5); n = int(z1 * 7); zz = np.linspace(.1, z1, n) + t.g.get('z0', 0); ph = r.uniform(0, 6.28); aa = a0 + .16 * np.sin(zz * .8 + ph) + .05 * np.sin(zz * 2.9 + ph) + r.normal(0, .03) * zz; C = t.at(aa, zz, .02); bush.tube(C, np.linspace(.024, .008, n), 0, BARK, .5, 4)
            for k in range(1, n - 1):
                if r.uniform() < .30: continue
                o = np.array([np.cos(aa[k]), np.sin(aa[k]), 0.]); s_ = np.array([-o[1], o[0], 0.]) * (1 if k % 2 else -1); bush.leaf(C[k] + o * .02, s_ * .9 + np.array([0, 0, r.uniform(-.7, .35)]) + o * .3, o + np.array([0, 0, .65]) + r.normal(0, .3, 3), r.uniform(.20, .42) * (1.15 - .5 * k / n), i)
        for _ in range(int(r.integers(1, 3)) if SLIM else [4, 3, 5, 3, 2][i]):
            a0 = -np.pi / 2 + r.uniform(-1.9, 1.9); top = t.at(np.array([a0]), np.array([r.uniform(5, 9) if SLIM else r.uniform(7, 12)]), .1)[0]; o = np.array([np.cos(a0), np.sin(a0), 0.]); foot = top + o * r.uniform(.5, 1.7) + np.array([r.normal(0, .5), 0, 0]); foot[2] = r.uniform(.6, 3.2); mid = (top + foot) / 2 + o * .25; mid[2] -= 1.4; C = spline([top, mid * .5 + top * .5 + o * .2, mid, foot], .22); n = len(C); bush.tube(C, np.full(n, r.uniform(.016, .034)), 0, BARK, .5, 4)
            for k in r.integers(2, n, n // 3): bush.leaf(C[k], r.normal(0, 1, 3) + [0, 0, -.7], np.array([0, -.8, .6]) + r.normal(0, .5, 3), r.uniform(.16, .30), i)
        say('giant', i)
    f = np.concatenate; vein.update({} if vein['pos'] else dict(pos=[np.zeros((3, 3))], nor=[np.zeros((3, 3))], who=[np.zeros((3, 2))], idx=[np.zeros((1, 3), int)])); bush_ = dict(c=f(bush.C), o=f(bush.O), n=f(bush.N), k=f(bush.K), uv=f(bush.U), who=f(bush.G), idx=f(bush.I)); say('creepers', len(bush_['idx']), 'triangles, veins', vb // 5)
    sc, bg, mr, sun = setup(8 if QUICK else 72)
    im, hi = picture('colour', colour), picture('height', height); m = plain('bark', (.1, .1, .1)); nt = m.node_tree; tx, th, bu = nt.nodes.new('ShaderNodeTexImage'), nt.nodes.new('ShaderNodeTexImage'), nt.nodes.new('ShaderNodeBump'); tx.image, th.image = im, hi; bu.inputs['Strength'].default_value = 1; bu.inputs['Distance'].default_value = 1.0; B = nt.nodes['Principled BSDF']; nt.links.new(tx.outputs[0], B.inputs['Base Color']); nt.links.new(th.outputs[0], bu.inputs['Height']); nt.links.new(bu.outputs[0], B.inputs['Normal'])
    P, F, U, n = [], [], [], 0
    for p, q, uv in meshes: P.append(p); F.append(q + n); U.append(uv); n += len(p)
    o = mesh('trunks', f(P), f(F), f(U)); o.data.materials.append(m)
    d = mesh('creepers', bush_['c'] + bush_['o'], bush_['idx']); d.data.materials.append(plain('leaf', (.05, .10, .02)))
    e = mesh('earth', np.array([[-60, -20, -.05], [60, -20, -.05], [60, 80, -.05], [-60, 80, -.05]]), np.array([[0, 1, 2, 3]])); e.data.materials.append(plain('earth', (.05, .06, .03)))
    g = .22; X, Y = np.meshgrid(np.arange(-52, 30, g), np.arange(8, 58, g)); keep = canopy(X, Y).ravel(); q = np.stack([X, Y, 21 + .8 * np.sin(X * .6) * np.sin(Y * .5)], -1).reshape(-1, 3)[keep]; c = np.array([[-1, -1, 0], [1, -1, 0], [1, 1, 0], [-1, 1, 0]]) * g / 2 * 1.02; q = (q[:, None] + c[None]).reshape(-1, 3); roof = mesh('roof', q, np.arange(len(q)).reshape(-1, 4)); roof.data.materials.append(plain('roof', (.03, .06, .015)))
    r = np.random.default_rng(5)  # the other trees of the forest take their share of light, too
    for x, y, R in [(-20, 20, .8), (-5, 22, .7), (2, 25, .9), (19, 17, .6), (21, 27, .9), (-12, 24, .6), (8, 27, .8), (-24, 13, .9), (.9, 5.6, 1.9)] + OTHERS:
        a = np.arange(12) / 12 * 6.283; p = np.concatenate([np.stack([x + np.cos(a) * R, y + np.sin(a) * R, np.full(12, z)], 1) for z in (-1, 24)]); mesh('tree', p, np.stack([np.arange(12), (np.arange(12) + 1) % 12, (np.arange(12) + 1) % 12 + 12, np.arange(12) + 12], 1)).data.materials.append(plain('t', (.06, .05, .03)))
    bpy.ops.object.select_all(action='DESELECT'); o.select_set(True); bpy.context.view_layer.objects.active = o; b = sc.render.bake; b.margin = 3; b.use_clear = True; res = {}
    for what in ('sky', 'sun'):
        sun.hide_render = what == 'sky'; mr.inputs[3].default_value, mr.inputs[4].default_value = (.10, 1.0) if what == 'sky' else (0, 0); sc.cycles.samples = (8 if QUICK else 44) if what == 'sky' else (6 if QUICK else 22); w_, h_ = W, H
        t = bpy.data.images.new(what, w_, h_, float_buffer=True); t.colorspace_settings.name = 'Non-Color'; nd = nt.nodes.new('ShaderNodeTexImage'); nd.image = t; [setattr(q, 'select', False) for q in nt.nodes]; nd.select = True; nt.nodes.active = nd; bpy.ops.object.bake(type='DIFFUSE', pass_filter={'DIRECT', 'INDIRECT'}, target='IMAGE_TEXTURES')
        a = np.empty(w_ * h_ * 4, np.float32); t.pixels.foreach_get(a); res[what] = a.reshape(h_, w_, 4)[..., :3].copy(); say('baked', what, res[what].mean((0, 1)), res[what].max())
    # light on every leaf: small looks around through trunks and creepers
    coarse = []
    for p, q, _ in zip(out['pos'], out['idx'], out['who']): coarse.append((p, q - q.min()))
    sky, sn = light(bush_, coarse); L = bush_['c'] + bush_['o']; k = (21 - L[:, 2]) / TO_SUN[2]; sn = sn * ~canopy(L[:, 0] + TO_SUN[0] * k, L[:, 1] + TO_SUN[1] * k); say('leaves lit', sky.mean(), sn.mean())
    np.savez(f'{WEB}/{JOB}.npz', colour=colour, height=height, glow=glow, sky=res['sky'], sun=res['sun'], pos=f(out['pos']), uv=f(out['uv']), who=f(out['who']), idx=f(out['idx']), v_pos=f(vein['pos']), v_nor=f(vein['nor']), v_who=f(vein['who']), v_idx=f(vein['idx']), b_pos=L, b_nor=bush_['n'], b_kind=bush_['k'], b_uv=bush_['uv'], b_who=bush_['who'], b_idx=bush_['idx'], b_sky=sky, b_sun=sn); say('written')


def bring(name, pick=None):
    with bpy.data.libraries.load(f'{PH}/models/{name}/{name}.blend') as (a, b): b.objects = [x for x in a.objects if pick is None or x in pick]
    return [o for o in b.objects if o and o.type == 'MESH']


def wall():
    from mathutils import Vector, Matrix, Euler
    for o in list(bpy.data.objects): bpy.data.objects.remove(o)
    sc, bg, mr, sun = setup(16 if QUICK else 96); r = np.random.default_rng(12); face = bring('rock_face_02')[0]; stones = bring('rock_moss_set_01'); ferns = bring('fern_02')
    noise_tex = None
    for m in bpy.data.materials:  # moss settles on whatever looks up; the falling water keeps its way dark and bare
        if not m.use_nodes or not any(k in m.name for k in ('rock', 'boulder')): continue
        nt = m.node_tree; B = [n for n in nt.nodes if n.type == 'BSDF_PRINCIPLED']
        if not B: continue
        B = B[0]; s = B.inputs['Base Color']; old = s.links[0].from_socket if s.links else None; N = lambda k: nt.nodes.new('ShaderNode' + k); g, sx, nz, ma, cr, mx, hs, wt, wm = N('NewGeometry'), N('SeparateXYZ'), N('TexNoise'), N('Math'), N('MapRange'), N('MixRGB'), N('MixRGB'), N('SeparateXYZ'), N('MapRange')
        nz.inputs['Scale'].default_value = 1.1; nz.inputs['Detail'].default_value = 8; ma.operation = 'ADD'; nt.links.new(g.outputs['Normal'], sx.inputs[0]); nt.links.new(g.outputs['Position'], nz.inputs['Vector']); nt.links.new(sx.outputs[2], ma.inputs[0]); nt.links.new(nz.outputs[0], ma.inputs[1]); nt.links.new(ma.outputs[0], cr.inputs[0]); cr.inputs[1].default_value, cr.inputs[2].default_value = .84, 1.16
        fz, mc = N('TexNoise'), N('ValToRGB'); fz.inputs['Scale'].default_value = 9; fz.inputs['Detail'].default_value = 10; fz.inputs['Roughness'].default_value = .75; e = mc.color_ramp.elements; e[0].position, e[0].color, e[1].position, e[1].color = .32, (.022, .036, .010, 1), .72, (.125, .165, .036, 1); nt.links.new(g.outputs['Position'], fz.inputs['Vector']); nt.links.new(fz.outputs[0], mc.inputs[0]); nt.links.new(mc.outputs[0], mx.inputs[2]); hs.blend_type = 'MULTIPLY'; hs.inputs[0].default_value = 1; hs.inputs[2].default_value = (.80, .78, .66, 1)
        if old: nt.links.new(old, hs.inputs[1])
        nt.links.new(hs.outputs[0], mx.inputs[1]); nt.links.new(cr.outputs[0], mx.inputs[0]); nt.links.new(mx.outputs[0], s)
    def put(src, at, scale, turn, flat=1.):
        o = src.copy(); sc.collection.objects.link(o); o.matrix_world = Matrix.Translation(at) @ Matrix.Diagonal((1, flat, 1, 1)) @ Euler(turn).to_matrix().to_4x4() @ Matrix.Scale(scale, 4); return o
    d = np.array(face.dimensions); bb = np.array([list(c) for c in face.bound_box]); say('face', d, bb.min(0), bb.max(0))
    # which side of the scan is the cliff? the one most of its faces look to
    n = np.empty(len(face.data.polygons) * 3, np.float32); face.data.polygons.foreach_get('normal', n); ar = np.empty(len(face.data.polygons), np.float32); face.data.polygons.foreach_get('area', ar); n = (n.reshape(-1, 3) * ar[:, None]).sum(0); say('looks to', n); spin = -np.pi / 2 - np.arctan2(n[1], n[0]); mid = (bb.min(0) + bb.max(0)) / 2
    for k in range(5):
        for j in range(4):
            s = r.uniform(.80, 1.12); x = -11.6 + j * 4.0 + (k % 2) * 1.9 + r.normal(0, .3); z = 1.0 + k * 3.15 + r.normal(0, .3); y = 17.2 + k * .62 + r.normal(0, .35) + .10 * ((x + 4.5) / 4) ** 4 + (1.0 if abs(x + 4.5) < 1.6 else 0)
            put(face, Vector((x, y, z)) , s, (r.normal(0, .08), r.normal(0, .12) + (np.pi if (j + k) % 3 == 2 else 0) * 0, spin + r.normal(0, .30)))
    for k in range(34): x = -11 + r.uniform(0, 13); y = 15.4 + r.normal(0, .5) - .5 * np.exp(-((x + 4.5) / 2) ** 2); put(stones[r.integers(len(stones))], Vector((x, y, r.uniform(-.5, .35))), r.uniform(.35, .85), tuple(r.uniform(0, 6.28, 3)))
    for bx, bz in [(-10, 1), (-6, 1.5), (-2, 1), (2, 1.5), (-8, 5), (-4, 5), (0, 5), (-6, 9), (-2, 9), (2, 9)]: put(face, Vector((bx, 19.3 + bz * .16, bz)), 1.35, (r.normal(0, .1), 0, spin + r.normal(0, .2)))
    put(face, Vector((-4.5, 21.6, 6)), 2.4, (0, 0, spin)); put(face, Vector((-9.5, 22.6, 9)), 2.6, (0, 0, spin + .3)); put(face, Vector((1.5, 22.8, 9)), 2.6, (0, 0, spin - .3))
    bpy.context.view_layer.update(); dg = bpy.context.evaluated_depsgraph_get(); n = 0
    for _ in range(1400):  # ferns on every ledge that carries earth
        x, z = r.uniform(-11, 2.4), r.uniform(.2, 14.6)
        if abs(x + 4.5) < 1.25 + r.uniform(0, .4): continue
        hit, p, nn, _, ob, _ = sc.ray_cast(dg, Vector((x, 10, z)), Vector((0, 1, -.35)))
        if not hit or nn.z < .42 or 'fern' in ob.name: continue
        put(ferns[r.integers(4)], p, r.uniform(.55, 1.25), (r.normal(0, .25) + .35, r.normal(0, .2), r.uniform(0, 6.28))); n += 1
        if n > 150: break
    say('ferns', n)
    X0, X1, Z0, Z1 = -10.4, 1.6, -.6, 14.6; PX = 40 if QUICK else 76; cam = bpy.data.cameras.new('c'); cam.type = 'ORTHO'; cam.ortho_scale = max(X1 - X0, Z1 - Z0); cam.clip_end = 60; co = bpy.data.objects.new('c', cam); sc.collection.objects.link(co); co.location = ((X0 + X1) / 2, 0, (Z0 + Z1) / 2); co.rotation_euler = (np.pi / 2, 0, 0); sc.camera = co; sc.render.resolution_x, sc.render.resolution_y = int((X1 - X0) * PX), int((Z1 - Z0) * PX); sc.render.resolution_percentage = 100
    vl = sc.view_layers[0]; vl.use_pass_position = vl.use_pass_diffuse_color = vl.use_pass_diffuse_direct = vl.use_pass_diffuse_indirect = vl.use_pass_normal = True; sc.cycles.use_denoising = False; sc.render.image_settings.file_format = 'OPEN_EXR_MULTILAYER'; sc.render.image_settings.color_depth = '32'; sc.render.film_transparent = True
    g = .22; X, Y = np.meshgrid(np.arange(-34, 14, g), np.arange(8, 44, g)); keep = canopy(X, Y).ravel(); q = np.stack([X, Y, np.full(X.shape, 21.)], -1).reshape(-1, 3)[keep]; c = np.array([[-1, -1, 0], [1, -1, 0], [1, 1, 0], [-1, 1, 0]]) * g / 2 * 1.02; q = (q[:, None] + c[None]).reshape(-1, 3); mesh('roof', q, np.arange(len(q)).reshape(-1, 4)).data.materials.append(plain('roof', (.03, .06, .015)))
    mesh('earth', np.array([[-60, -20, -.3], [60, -20, -.3], [60, 80, -.3], [-60, 80, -.3]]), np.array([[0, 1, 2, 3]])).data.materials.append(plain('earth', (.05, .06, .03)))
    for what in ('sky', 'sun'):
        sun.hide_render = what == 'sky'; mr.inputs[3].default_value, mr.inputs[4].default_value = (.10, 1.0) if what == 'sky' else (0, 0); sc.cycles.samples = (12 if QUICK else 72) if what == 'sky' else (8 if QUICK else 36); sc.render.filepath = f'{WEB}/wall_{what}.exr'; bpy.ops.render.render(write_still=True); say('rendered', what)


(wall if JOB == 'wall' else trunks)()
