"""Grows the titles: letters woven from two roots around a core of sap, hanging from lianas in the air of the forest.
blender -b --factory-startup -P v2/words.py -- <web dir> <out dir> [places]      writes words.bin + words.json"""
import json, sys, os, time, gzip
import numpy as np

ARG = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else sys.argv[1:]
WEB, OUT = ARG[0], ARG[1]
ONLY = [int(c) for c in ARG[2]] if len(ARG) > 2 else None
T0 = time.time()
say = lambda *a: print('%5.1fs' % (time.time() - T0), *a, flush=True)

# ── my own alphabet: only the middle line of every stroke, one unit tall. The same lines become roots here and glowing veins in the leaves.
def arc(cx, cy, rx, ry, a, b, n=9):
    t = np.radians(np.linspace(a, b, n))
    return [(cx + rx * np.cos(k), cy + ry * np.sin(k)) for k in t]
ABC = {
    'A': (.80, [[(0, 0), (.14, .36), (.27, .70), (.40, 1.03)], [(.38, 1.0), (.52, .70), (.66, .36), (.80, 0)], [(.10, .33), (.28, .37), (.48, .36), (.70, .31)]]),
    'B': (.62, [[(.06, 1), (.05, .5), (.06, 0)], [(.03, .98), (.30, 1.0), (.50, .88), (.50, .68), (.34, .55), (.08, .53)], [(.10, .53), (.40, .54), (.61, .42), (.61, .18), (.42, .02), (.04, .01)]]),
    'C': (.80, [arc(.44, .5, .44, .51, 48, 312, 15)]),
    'D': (.76, [[(.06, 1), (.05, .5), (.06, 0)], [(.02, .99), (.32, .99), (.60, .86), (.75, .5), (.60, .14), (.32, .01), (.02, .01)]]),
    'E': (.56, [[(.06, 1), (.05, .5), (.06, 0)], [(.03, .99), (.30, 1.0), (.55, .96)], [(.07, .53), (.26, .55), (.45, .53)], [(.04, .01), (.30, 0), (.57, .05)]]),
    'F': (.54, [[(.06, 1), (.05, .5), (.06, -.02)], [(.03, .99), (.30, 1.0), (.56, .96)], [(.07, .53), (.26, .55), (.46, .53)]]),
    'G': (.84, [arc(.44, .5, .44, .51, 50, 322, 15) + [(.80, .30), (.80, .44)], [(.50, .45), (.66, .47), (.86, .45)]]),
    'H': (.72, [[(.06, 1), (.05, .5), (.06, 0)], [(.67, 1), (.68, .5), (.67, 0)], [(.05, .51), (.36, .54), (.68, .51)]]),
    'I': (.12, [[(.06, 1), (.05, .5), (.06, 0)]]),
    'J': (.44, [[(.38, 1), (.38, .4), (.30, .06), (.12, 0), (0, .12)]]),
    'K': (.66, [[(.06, 1), (.05, .5), (.06, 0)], [(.62, 1), (.40, .74), (.08, .44)], [(.24, .58), (.44, .30), (.67, 0)]]),
    'L': (.54, [[(.06, 1), (.05, .5), (.06, .02)], [(.04, .02), (.30, 0), (.56, .05)]]),
    'M': (.96, [[(.02, 0), (.07, .5), (.13, 1)], [(.12, 1), (.30, .60), (.48, .16)], [(.48, .16), (.66, .60), (.84, 1)], [(.83, 1), (.89, .5), (.94, 0)]]),
    'N': (.74, [[(.06, 0), (.05, .5), (.06, 1)], [(.05, 1), (.36, .52), (.68, 0)], [(.68, 0), (.69, .5), (.68, 1)]]),
    'O': (.90, [arc(.45, .5, .44, .51, 96, 460, 19)]),
    'P': (.60, [[(.06, 1), (.05, .5), (.06, -.02)], [(.03, .98), (.34, .99), (.57, .86), (.57, .60), (.36, .46), (.07, .46)]]),
    'Q': (.90, [arc(.45, .5, .44, .51, 96, 460, 19), [(.50, .24), (.70, .06), (.92, -.10)]]),
    'R': (.66, [[(.06, 1), (.05, .5), (.06, 0)], [(.03, .98), (.34, .99), (.56, .87), (.56, .64), (.36, .51), (.07, .50)], [(.30, .50), (.46, .26), (.68, 0)]]),
    'S': (.58, [[(.54, .84), (.42, .98), (.24, 1.0), (.08, .88), (.07, .70), (.24, .56), (.42, .46), (.54, .30), (.50, .11), (.32, 0), (.14, .02), (.01, .16)]]),
    'T': (.74, [[(0, .97), (.20, 1.0), (.52, 1.0), (.74, .97)], [(.37, 1), (.36, .5), (.37, 0)]]),
    'U': (.74, [[(.06, 1), (.05, .5), (.10, .16), (.36, -.01), (.63, .16), (.69, .5), (.68, 1)]]),
    'V': (.76, [[(0, 1), (.18, .52), (.38, 0)], [(.38, 0), (.58, .52), (.76, 1)]]),
    'W': (1.10, [[(0, 1), (.14, .5), (.29, 0)], [(.29, 0), (.42, .44), (.55, .84)], [(.55, .84), (.68, .44), (.81, 0)], [(.81, 0), (.96, .5), (1.10, 1)]]),
    'X': (.70, [[(0, 1), (.34, .52), (.70, 0)], [(.68, 1), (.36, .52), (0, 0)]]),
    'Y': (.70, [[(0, 1), (.18, .74), (.35, .48)], [(.70, 1), (.52, .74), (.35, .48), (.35, 0)]]),
    'Z': (.64, [[(.03, .98), (.30, 1.0), (.62, .98)], [(.60, .97), (.32, .50), (.02, .03)], [(.02, .02), (.32, 0), (.64, .04)]]),
    '-': (.36, [[(.03, .47), (.18, .49), (.33, .47)]]),
}

def spline(P, step):
    """A smooth line through all points, evenly walked."""
    P = np.asarray(P, float)
    if len(P) < 3:
        P = np.vstack([P[0], P.mean(0), P[-1]])
    Q = np.vstack([2 * P[0] - P[1], P, 2 * P[-1] - P[-2]])
    t = np.linspace(0, 1, 13)[:-1, None]
    out = [.5 * ((2 * b) + (c - a) * t + (2 * a - 5 * b + 4 * c - d) * t ** 2 + (3 * b - a - 3 * c + d) * t ** 3) for a, b, c, d in zip(Q, Q[1:], Q[2:], Q[3:])]
    F = np.vstack(out + [P[-1:]])
    s = np.concatenate([[0], np.cumsum(np.linalg.norm(np.diff(F, axis=0), axis=1))])
    n = max(4, int(round(s[-1] / step)) + 1)
    return np.stack([np.interp(np.linspace(0, s[-1], n), s, F[:, k]) for k in range(P.shape[1])], 1)

# ── where every title hangs: seen from the resting camera of its place (film.js). Lines: text, height of the letters, shift sideways.
# Leaves: words, x and y on the screen (-1..1), distance, tilt in degrees, which side the stalk is on
E = lambda *a: np.array(a, float)
PLACES = [
    dict(eye=E(-.59, -7.30, 1.16), line=E(.109, .985, .130), fov=40, far=7.6, top=.86, yaw=-7, lines=[('THE', .62, -.30), ('SOURCE', 1.12, .05)],
         leaves=[('EVERY RIVER|STARTS SOMEWHERE', -.58, -.24, 4.2, 9, -1)]),
    dict(eye=E(-1.26, -2.17, .42), line=E(.367, .928, .064), fov=42, far=2.9, top=.90, yaw=6, lines=[('SOFTWARE', .325, -.03), ('ENGINEER', .325, .05)],
         leaves=[('FULL-STACK', -.68, .06, 2.30, 15, -1), ('DISTRIBUTED|SYSTEMS', -.50, -.30, 2.05, -7, -1), ('LOW-LATENCY|ARCHITECTURE', .67, -.02, 2.35, -13, 1), ('ROBUST|BACKENDS', .47, -.40, 2.0, 10, 1)]),
    dict(eye=E(4.86, -.97, .96), line=E(-.447, .894, .010), fov=42, far=2.65, top=.90, yaw=-6, lines=[('WEB', .34, -.22), ('DEVELOPER', .30, .02)],
         leaves=[('SPATIAL|WEBGL', -.67, .00, 1.95, 13, -1), ('END-TO-END|WEB PLATFORMS', .60, -.08, 1.75, -11, 1), ('IMMERSIVE|EXPERIENCES', -.44, -.40, 1.65, -8, -1)]),
    dict(eye=E(1.93, -.57, 1.26), line=E(.373, .922, .099), fov=42, far=2.55, top=.90, yaw=7, lines=[('DESKTOP', .31, -.04), ('ENGINEER', .29, .05)],
         leaves=[('SYSTEMS|ARCHITECTURE', -.67, .04, 1.95, 14, -1), ('NATIVE|APPLICATIONS', -.49, -.34, 1.75, -9, -1), ('CROSS-PLATFORM', .66, -.03, 2.0, -12, 1), ('HIGH|THROUGHPUT', .46, -.41, 1.75, 9, 1)]),
    dict(eye=E(-1.86, -2.15, 1.03), line=E(.321, .749, .580), fov=52, far=5.2, top=.90, yaw=-5, lines=[('APPLIED', .52, -.35), ('MACHINE', .66, .0), ('LEARNING', .66, .15)],
         leaves=[('NEURAL|SYSTEMS', -.68, -.06, 2.7, 15, -1), ('MULTI-LLM|ARCHITECTURES', -.52, -.46, 2.4, -8, -1), ('AUTONOMOUS|AGENTS', .68, -.14, 2.7, -13, 1), ('AGENTIC AI|WORKFLOWS', .47, -.54, 2.35, 10, 1)]),
    dict(eye=E(-3.36, -1.18, .76), line=E(.399, .917, .010), fov=42, far=2.45, top=.90, yaw=7, lines=[('AGENTIC AI', .275, -.05), ('ARCHITECT', .29, .05)],
         leaves=[('AUTONOMOUS|INTELLIGENCE', -.64, .00, 1.9, 13, -1), ('MULTI-AGENT|COLLABORATION', .66, .02, 2.0, -13, 1), ('SPATIAL|REALMS', .45, -.38, 1.75, 9, 1)]),
    dict(eye=E(.67, -7.95, 1.78), line=E(-.010, .996, .093), fov=43, far=7.8, top=.86, yaw=5, lines=[('FOLLOW', .95, -.10), ('THE WATER', .82, .10)],
         leaves=[('IT FREEZES|INTO SNOW', -.60, -.22, 4.4, 11, -1), ('AND ENDS|IN THE OCEAN', .54, -.34, 4.0, -9, 1)]),
]

BARK, CORE, LEAF, FLOWER = 0, 1, 2, 3
# leaves cut from the shared leaf picture: x0, y0, x1, y1 in 1600 x 800, where the stalk is (0 left, 1 right, 2 bottom)
CUT = [(850, 402, 942, 458, 1), (854, 462, 940, 490, 1), (830, 498, 940, 556, 1), (872, 552, 990, 600, 1), (1218, 128, 1312, 168, 1), (490, 128, 656, 196, 0)]
BLOOM = [(1014, 564, 1040, 592), (1056, 546, 1083, 575), (1090, 562, 1113, 586)]


class Bush:
    """Collects geometry. Every vertex knows its place on the middle line, so it can grow out of it."""
    def __init__(self, seed):
        self.r = np.random.default_rng(seed)
        self.C, self.O, self.N, self.G, self.K, self.A, self.U, self.I, self.W = [], [], [], [], [], [], [], [], []
        self.n = 0

    def put(self, c, o, n, g, kind, along, uv, idx, warm=None):
        m = len(c)
        self.C.append(c); self.O.append(o); self.N.append(n / (np.linalg.norm(n, axis=1, keepdims=True) + 1e-9)); self.G.append(np.broadcast_to(g, m).astype(float)); self.K.append(np.full(m, kind))
        self.A.append(np.broadcast_to(along, m).astype(float)); self.U.append(uv); self.I.append(np.asarray(idx) + self.n)
        self.W.append(np.zeros(m) if warm is None else warm); self.n += m

    def tube(self, P, R, g, kind, along, sides=6, rough=.16, core=None):
        P = np.asarray(P, float); n = len(P)
        T = np.gradient(P, axis=0); T /= np.linalg.norm(T, axis=1, keepdims=True) + 1e-9
        up = np.array([.31, .77, .56]); A = np.zeros_like(P); a = np.cross(T[0], up); a /= np.linalg.norm(a)
        for i in range(n):  # carried along without twisting
            a = a - T[i] * a.dot(T[i]); a /= np.linalg.norm(a) + 1e-9; A[i] = a
        B = np.cross(T, A); th = np.arange(sides) / sides * 2 * np.pi
        d = A[:, None] * np.cos(th)[None, :, None] + B[:, None] * np.sin(th)[None, :, None]
        rad = np.asarray(R)[:, None] * (1 + rough * self.r.normal(size=(n, sides)).clip(-1.6, 1.6))
        i, j = np.meshgrid(np.arange(n - 1), np.arange(sides), indexing='ij'); k = (j + 1) % sides
        q = np.stack([i * sides + j, i * sides + k, (i + 1) * sides + j, i * sides + k, (i + 1) * sides + k, (i + 1) * sides + j], -1).reshape(-1, 3)
        L = np.repeat(np.linspace(0, 1, n), sides)
        self.put(np.repeat(P, sides, 0), (d * rad[..., None]).reshape(-1, 3), d.reshape(-1, 3), np.repeat(np.broadcast_to(g, n), sides), kind, np.repeat(np.broadcast_to(along, n), sides), np.stack([np.tile(th / 6.2832, n), L], 1), q, None if core is None else np.clip(np.einsum('ijk,ik->ij', d, core) * .62 + .30, 0, 1).reshape(-1))

    def leaf(self, at, dir_, face, size, g, kind=LEAF):
        """A leaf that unfolds from its stalk."""
        r = self.r; f = face / np.linalg.norm(face); d = dir_ - f * dir_.dot(f) * .6; d /= np.linalg.norm(d); s = np.cross(f, d); s /= np.linalg.norm(s); f = np.cross(d, s)
        if kind == LEAF:
            x0, y0, x1, y1, side = CUT[r.integers(len(CUT))]; nu, nv, w = 4, 2, (y1 - y0) / (x1 - x0)
        else:
            x0, y0, x1, y1 = BLOOM[r.integers(3)]; side, nu, nv, w = 0, 2, 2, 1.0
        u, v = np.meshgrid(np.linspace(0, 1, nu + 1), np.linspace(-1, 1, nv + 1), indexing='ij'); u, v = u.ravel(), v.ravel()
        if kind == LEAF:
            droop, fold = r.uniform(.12, .42), r.uniform(.10, .30)
            o = (d * u[:, None] + s * (v * w / 2)[:, None] + f * (np.abs(v) * fold * w * .6 - droop * u ** 2)[:, None]) * size
            n = f + d * (2 * droop * u)[:, None] - s * (np.sign(v) * fold)[:, None]
        else:
            o = (d * (u - .5)[:, None] + s * (v / 2)[:, None] + f * (((u - .5) ** 2 + (v / 2) ** 2) * .8)[:, None]) * size; n = f + (d * (.5 - u)[:, None] - s * (v / 2)[:, None]) * .8
        t = u if side == 0 else 1 - u
        uv = np.stack([(x0 + (x1 - x0) * t) / 1600, (y0 + (y1 - y0) * (v * .5 + .5)) / 800], 1)
        i, j = np.meshgrid(np.arange(nu), np.arange(nv), indexing='ij'); m = nv + 1; a = i * m + j
        q = np.stack([a, a + 1, a + m, a + 1, a + m + 1, a + m], -1).reshape(-1, 3)
        self.put(np.repeat(at[None], len(u), 0), o, n, g, kind, r.uniform(), uv, q)


def wobble(r, n, amp, waves=2.0):
    t = np.linspace(0, 1, n)[:, None]
    return sum(amp / k * np.sin(t * 6.283 * waves * k * r.uniform(.7, 1.3) + r.uniform(0, 6.28, (1, 3))) for k in (1, 2, 3))


def grow(i, p):
    b, r = Bush(40 + i), np.random.default_rng(900 + i)
    line = p['line'] / np.linalg.norm(p['line']); right = E(line[1], -line[0], 0); right /= np.linalg.norm(right); up = np.cross(right, line)
    hh = p['far'] * np.tan(np.radians(p['fov'] / 2)); hw = hh * 1.75; mid = p['eye'] + line * p['far']
    c, s = np.cos(np.radians(p['yaw'])), np.sin(np.radians(p['yaw'])); rx, back = right * c + line * s, line * c - right * s  # turned a little, so that perspective shows its depth
    place = lambda u, v, w: mid + rx * u + up * v - back * (w + .035 * u * u / p['far'] * 2.9)  # bent softly towards the viewer
    put = lambda q: np.array([place(*k) for k in q])
    def turned(D):  # which way the light of the core lies, seen from the root around it
        D = D[:, :1] * rx + D[:, 1:2] * up - D[:, 2:3] * back; return D / (np.linalg.norm(D, axis=1, keepdims=True) + 1e-9)
    y = p['top'] * hh; lines = []; total = sum(len(t.replace(' ', '')) for t, _, _ in p['lines']); count = 0
    for text, H, shift in p['lines']:
        gap = .23; wide = sum((ABC[ch][0] + gap) if ch != ' ' else .74 for ch in text) - gap
        x = shift * hw * .5 - wide * H / 2; y -= H; letters = []
        for ch in text:
            if ch == ' ': x += .74 * H; continue
            letters.append((ch, x, y + r.uniform(-.035, .035) * H, count / total)); x += (ABC[ch][0] + gap) * H; count += 1
        lines.append((letters, H, shift * hw * .5 - wide * H / 2, shift * hw * .5 + wide * H / 2, y)); y -= .30 * H
    lamp = -line * .75 + up * .35  # leaves turn towards the viewer and the light
    # the liana every line hangs from: it comes in from outside the picture and leaves on the other side
    for li, (letters, H, x0, x1, y0) in enumerate(lines):
        top = y0 + H * 1.05; far = hw * 1.25; rise = .75 * hh if li == 0 else .10 * hh
        U = np.linspace(-far, far, 9); V = top + H * .07 + rise * (np.maximum(np.abs(U) - max(-x0, x1) * .9, 0) / (far * .5)) ** 1.6 + r.normal(0, .035 * H, 9)
        if li > 0:  # lower lines hang from the one above, on thin strands
            U = np.linspace(x0 - .25 * H, x1 + .25 * H, 7); V = top + H * .05 + r.normal(0, .03 * H, 7)
            up0 = lines[li - 1][4]
            for u in np.linspace(x0 + .1 * H, x1 - .1 * H, 4) + r.uniform(-.2, .2, 4) * H:
                L = put(spline([(u + r.uniform(-.1, .1) * H, up0 + .02 * H, -.03 * H), (u + r.uniform(-.08, .08) * H, (up0 + top) / 2, .02 * H), (u, top + .03 * H, 0)], .09 * H)); n = len(L)
                b.tube(L, np.full(n, .018 * H), .20 + .1 * li + np.linspace(0, .06, n), BARK, .3, 5)
        for k in range(2 if li == 0 else 1):
            M = spline(np.stack([U, V + k * .02 * H, np.full(len(U), -.05 * H)], 1), .10 * H); n = len(M); t = np.linspace(0, 1, n)
            ph = np.cumsum(np.full(n, .33)) + k * np.pi; M[:, 1] += np.cos(ph) * .036 * H; M[:, 2] += np.sin(ph) * .036 * H
            g = .02 + .16 * li + .24 * np.abs(t - (0 if k == 0 else 1)); P = put(M) + wobble(r, n, .012 * H, 3)
            b.tube(P, H * (.040 if k == 0 else .028) * (1 + .25 * np.sin(t * 40 + k)) * (.35 + .65 * np.minimum(1, np.minimum(t, 1 - t) * 14) if li else 1), g, BARK, t, 6)
            for q in r.choice(n - 2, min(n - 2, 11 if li == 0 else 4), replace=False) + 1:
                b.leaf(P[q], up * r.uniform(-1.0, .5) + rx * r.normal(0, .8), lamp + r.normal(0, .35, 3), H * r.uniform(.26, .46), g[q] + .06)
        # the letters
        for ch, x, y1, order in letters:
            g0 = .24 + .50 * order; tone = r.uniform()
            for si, stroke in enumerate(ABC[ch][1]):
                S = spline([(x + a * H, y1 + v * H, 0) for a, v in stroke], .052 * H); n = len(S)
                closed = np.linalg.norm(S[0] - S[-1]) < .1 * H
                S[:, 2] += H * .03 * np.sin(np.linspace(0, 3.1, n)) * (1 if si % 2 else -1)
                T = np.gradient(S, axis=0); T /= np.linalg.norm(T, axis=1, keepdims=True) + 1e-9
                side = np.stack([-T[:, 1], T[:, 0], np.zeros(n)], 1); t = np.linspace(0, 1, n); g = g0 + .045 * si + .13 * t
                b.tube(put(S), np.full(n, .027 * H) * (1 + .25 * np.sin(np.linspace(0, 1, n) * 23 + x * 9)), g, CORE, order + .12 * t, 6, .06)
                turn = np.cumsum(np.full(n, .052 * 6.283 / r.uniform(.62, .80))) + r.uniform(0, 6.28)
                for k, (ra, he) in enumerate([(.049, .053), (.043, .055), (.015, .092)]):  # two roots hold the light, a thin one runs over them
                    e = 0 if closed else int(r.integers(1, 4)) if k < 2 else 0  # their ends reach a little further than the letter
                    ph = turn * (1 if k < 2 else -1.45) + k * np.pi; O = side * (np.cos(ph) * he * H)[:, None]; O[:, 2] += np.sin(ph) * he * H
                    Q = S + O
                    if e:
                        a0, a1 = Q[0] - Q[1], Q[-1] - Q[-2]; w0, w1 = r.normal(0, .02 * H, 3), r.normal(0, .02 * H, 3)
                        Q = np.vstack([[Q[0] + a0 * j * .8 + w0 * j * j * .5 for j in range(e, 0, -1)], Q, [Q[-1] + a1 * j * .8 + w1 * j * j * .5 for j in range(1, e + 1)]])
                    m = len(Q); tt = np.linspace(0, 1, m); end = np.minimum(1, np.minimum(tt, 1 - tt) * m / 3.5 + (1 if closed else .16))
                    b.tube(put(Q) + wobble(r, m, .006 * H, 3), ra * H * end * (1 + .22 * np.sin(tt * r.uniform(9, 16) + r.uniform(0, 6))) * r.uniform(.85, 1.15), g0 + .045 * si + .13 * tt - .01, BARK, tone, 6 if k < 2 else 4, core=turned(np.vstack([S[:1]] * e + [S] + [S[-1:]] * e) - Q))
                if r.uniform() < .62:  # a leaf where the stroke ends, turned away from the letter so it stays easy to read
                    q = 0 if r.uniform() < .5 else -1; b.leaf(put(S[[q]])[0], (rx * (S[q, 0] - x - ABC[ch][0] * H / 2) + up * (S[q, 1] - y1 - H * .5)) / H + r.normal(0, .25, 3), lamp + r.normal(0, .3, 3), H * r.uniform(.20, .36), g0 + .16)
            low = min(v for st in ABC[ch][1] for _, v in st)
            feet = [(a, v) for st in ABC[ch][1] for a, v in (st[0], st[-1]) if v < low + .08]
            for a, v in feet:  # fine roots feel their way down from its feet
                for _ in range(int(r.integers(1, 3))):
                    ln = r.uniform(.12, .42) * H; m = 6; t = np.linspace(0, 1, m); w = r.normal(0, .10, 2)
                    Q = np.stack([x + a * H + (r.normal(0, .02) + w[0] * t ** 2) * H + .02 * H * np.sin(t * 7 + a * 9), y1 + v * H - ln * t, (w[1] * t ** 2) * H], 1)
                    b.tube(put(Q), .012 * H * (1.05 - t), g0 + .14 + .10 * t, BARK, tone, 4)
            for _ in range(int(r.integers(1, 3))):  # buds: they open where the visitor touches
                st = ABC[ch][1][r.integers(len(ABC[ch][1]))]; a, v = st[r.integers(len(st))]; w = put([(x + a * H, y1 + v * H, .085 * H)])[0]
                b.leaf(w, up + r.normal(0, .4, 3), -line + r.normal(0, .25, 3) + up * .2, H * r.uniform(.17, .25), g0 + .2, FLOWER)
    # the big leaves that carry the skills: here only their stalks, the page unfolds the leaves
    out = []
    last = lines[-1]
    for k, (text, sx, sy, far, tilt, side) in enumerate(p['leaves']):
        h = far * np.tan(np.radians(p['fov'] / 2)); size = h * 1.75 * .56 * r.uniform(.90, 1.10); at = p['eye'] + line * far + right * sx * h * 1.75 + up * sy * h
        a = np.radians(tilt); d = (right * np.cos(a) + up * np.sin(a)) * -side; foot = at - d * size * .5  # the stalk sits on the outer side, the tip points to the middle
        H = last[1]; x = np.sign(sx) * (abs(last[2]) if sx < 0 else last[3]) * r.uniform(.72, .98)
        start = place(x, last[4] + H * .02, 0) if k < 2 or i in (0, 6) else p['eye'] + line * far + right * np.sign(sx) * h * 1.75 * 1.30 + up * h * (sy - .50)  # rises from below, outside the picture, so it never crosses a word
        bow = (start + foot) / 2 - d * size * .22 + up * h * .05
        P = spline([start, start * .6 + bow * .4 + r.normal(0, .02, 3), bow, foot * .8 + bow * .2 - up * .03 * h, foot], h * .045); n = len(P); t = np.linspace(0, 1, n)
        g = .62 + .06 * k + .22 * t; b.tube(P + wobble(r, n, h * .006, 2), h * (.013 - .005 * t), g, BARK, .5, 5)
        for q in r.integers(1, n - 3, 3): b.leaf(P[q], -d + r.normal(0, .6, 3), -line + r.normal(0, .3, 3) + up * .4, h * r.uniform(.10, .17), g[q] + .05)
        out.append(dict(text=text.split('|'), at=foot.round(4).tolist(), dir=d.round(4).tolist(), size=round(float(size), 4), side=side))
    f = lambda q: np.concatenate(q)
    g = f(b.G); return dict(c=f(b.C), o=f(b.O), n=f(b.N), g=np.clip(g / max(1.0, g.max()), 0, 1), k=f(b.K), a=f(b.A), uv=f(b.U), idx=f(b.I), w=f(b.W)), out, dict(eye=(mid).round(3).tolist(), right=rx.round(4).tolist(), up=up.round(4).tolist(), half=[round(float(max(abs(l[2]) for l in lines) + max(l[3] for l in lines)) / 2, 3), round(float((p['top'] * hh - lines[-1][4]) / 2), 3)], mid=round(float((p['top'] * hh + lines[-1][4]) / 2), 3))


def light(w, scene):
    """How much daylight and sun reaches every vertex: thousands of small looks around, through the real forest and the letters themselves."""
    from mathutils.bvhtree import BVHTree
    P = w['c'] + w['o']; lo, hi = P.min(0) - 2.0, P.max(0) + 2.0; V, I, base = [P], [w['idx']], len(P)
    for v, ix in scene:
        q = v[ix[:, 0]]; m = ((q > lo) & (q < hi)).all(1); V.append(v); I.append(ix[m] + base); base += len(v)
    V, I = np.concatenate(V), np.concatenate(I); used, inv = np.unique(I, return_inverse=True)
    tree = BVHTree.FromPolygons(V[used].tolist(), inv.reshape(-1, 3).tolist(), all_triangles=True); cast = tree.ray_cast
    r = np.random.default_rng(3); S = 20; k = (np.arange(S) + .5) / S; ph = np.arange(S) * 2.39996; rr = np.sqrt(k); D = np.stack([rr * np.cos(ph), rr * np.sin(ph), np.sqrt(1 - k)], 1)
    sun0 = -np.array([.66, -.42, -.8]); sun0 /= np.linalg.norm(sun0); size = float(np.median(np.linalg.norm(w['o'], axis=1))); sky, sun = np.zeros(len(P)), np.zeros(len(P)); N = w['n']; cloth = w['k'] >= LEAF
    J = r.normal(0, .07, (5, 3)); suns = (sun0 + J) / np.linalg.norm(sun0 + J, axis=1, keepdims=True)
    for i in range(len(P)):
        n = N[i]; h = E(0, 0, 1) if abs(n[2]) < .9 else E(1, 0, 0); a = np.cross(n, h); a /= np.linalg.norm(a); c = np.cross(n, a); th = r.uniform(0, 6.28); ca, sa = np.cos(th), np.sin(th)
        d = (D[:, :1] * ca - D[:, 1:2] * sa) * a + (D[:, :1] * sa + D[:, 1:2] * ca) * c + D[:, 2:] * n; o = (P[i] + n * size * .25).tolist(); s = 0.
        for q in d.tolist():
            s += .10 if cast(o, q, 2.2)[0] is not None else .30 + .70 * min(1., max(0., (q[2] + .25) / 1.0))
        sky[i] = s / S; l = suns @ n; s = 0.
        for q, f in zip(suns.tolist(), l.tolist()):
            f = abs(f) * .7 + .15 if cloth[i] else f
            if f > 0 and cast(o, q, 4.)[0] is None: s += f
        sun[i] = s / 5
    return sky, sun


def join(other, which):
    """Two processes grow different titles side by side; this puts the ones from `other` into OUT."""
    A, B = [(json.load(open(f'{d}/words.json')), gzip.open(f'{d}/words.bin').read()) for d in (OUT, other)]; blob = bytearray()
    for i in range(len(A[0]['places'])):
        m, raw = (B[0]['places'][i], B[1]) if i in which else (A[0]['places'][i], A[1]); A[0]['places'][i] = m
        for k, t in (('pos', 2), ('off', 2), ('nor', 1), ('uv', 2), ('lit', 1), ('idx', 4)):
            at, n = m[k]; blob.extend(b'\0' * (-len(blob) % 4)); m[k] = [len(blob), n]; blob.extend(raw[at:at + n * t])
    open(f'{OUT}/words.bin', 'wb').write(gzip.compress(bytes(blob), 7, mtime=0)); json.dump(A[0], open(f'{OUT}/words.json', 'w'), separators=(',', ':')); say('joined', os.path.getsize(f'{OUT}/words.bin') // 1024, 'KB')


def main():
    if len(ARG) > 3: return join(ARG[3], ONLY)
    L = lambda n: np.load(f'{WEB}/{n}.npz'); scene = []
    for n in ('WA', 'WB', 'plants'): z = L(n); scene.append((z['v'].astype(float), z['idx'].astype(np.int64)))
    say('scene', sum(len(i) for _, i in scene), 'triangles'); blob, META = bytearray(), dict(places=[], abc={k: [w, [spline(s, .05).round(3).tolist() for s in st]] for k, (w, st) in ABC.items()})
    old = json.load(open(f'{OUT}/words.json')) if ONLY and os.path.exists(f'{OUT}/words.json') else None; raw = gzip.open(f'{OUT}/words.bin').read() if old else b''
    def add(a):
        while len(blob) % 4: blob.append(0)
        at = len(blob); blob.extend(a.tobytes()); return [at, int(a.size)]
    for i, p in enumerate(PLACES):
        if old and i not in ONLY:
            m = dict(old['places'][i])
            for k, t in (('pos', 2), ('off', 2), ('nor', 1), ('uv', 2), ('lit', 1), ('idx', 4)): at, n = m[k]; m[k] = add(np.frombuffer(raw, {1: np.uint8, 2: np.uint16, 4: np.uint32}[t], n, at))
            META['places'].append(m); continue
        w, leaves, frame = grow(i, p); sky, sun = light(w, scene); lo = w['c'].min(0); size = w['c'].max(0) - lo; far = np.abs(w['o']).max(); q = lambda a, m: np.clip(np.round(a * m), 0, m)
        kind = w['k'] * 64 + np.clip(w['a'], 0, .999) * 63
        m = dict(leaves=leaves, frame=frame, lo=lo.tolist(), size=size.tolist(), reach=float(far), tris=len(w['idx']),
                 pos=add(np.column_stack([q((w['c'] - lo) / size, 65535), q(w['g'], 65535)]).astype(np.uint16)), off=add(np.column_stack([q(w['o'] / far * .5 + .5, 65535), kind * 256]).astype(np.uint16)),
                 nor=add(np.column_stack([np.round(w['n'] * 127), np.zeros(len(sky))]).astype(np.int8)), uv=add(q(w['uv'], 65535).astype(np.uint16)), lit=add(np.column_stack([q(sky, 255), q(sun, 255), q(w['w'], 255), np.zeros(len(sky))]).astype(np.uint8)), idx=add(w['idx'].astype(np.uint32)))
        META['places'].append(m); say('place', i, ' / '.join(t for t, _, _ in p['lines']), len(w['idx']), 'triangles', len(w['c']), 'points, daylight', sky.mean().round(2), 'sun', sun.mean().round(2))
    os.makedirs(OUT, exist_ok=True); open(f'{OUT}/words.bin', 'wb').write(gzip.compress(bytes(blob), 7, mtime=0)); json.dump(META, open(f'{OUT}/words.json', 'w'), separators=(',', ':')); say('written', os.path.getsize(f'{OUT}/words.bin') // 1024, 'KB')


if __name__ == '__main__': main()
