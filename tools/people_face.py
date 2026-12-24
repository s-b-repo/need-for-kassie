# The close-up heads of people4 (tools/people_hd.py --ultra): a face modelled as one smooth surface, not
# a stack of ellipses. Skull, jaw, cheekbones, brow, nose, lips, sockets and eyeballs are blended
# distance fields; rays from the middle of the head find the surface, closest together over the eyes,
# nose and mouth. What is drawn on the skin (lids, irises, lashes, brows, lip edges, stubble) is painted
# by public/peoplelook.js at these same heights, so keep EYE, MOUTH and BROW in step with it.
#
# Design space, metres: x to the side, f forward, z up; chin 1.515, crown 1.768. No real person.
import math
import numpy as np

EYE = (0.0315, 1.634)
MOUTH = 1.5615
WOMAN, CHILD, MAN = 5, 6, 7   # the feature code of a head's skin, for the shader


def V(*p):
    return np.array(p, float)


def ell(P, c, r):
    q = (P - V(*c)) / V(*r)
    k0 = np.linalg.norm(q, axis=1)
    k1 = np.linalg.norm(q / V(*r), axis=1)
    return k0 * (k0 - 1) / np.maximum(k1, 1e-9)


def ball(P, c, r):
    return np.linalg.norm(P - V(*c), axis=1) - r


def rod(P, a, b, ra, rb):
    a, b = V(*a), V(*b)
    t = np.clip(((P - a) @ (b - a)) / ((b - a) @ (b - a)), 0, 1)
    return np.linalg.norm(P - a - t[:, None] * (b - a), axis=1) - (ra + (rb - ra) * t)


def join(a, b, k):
    h = np.clip(0.5 + 0.5 * (b - a) / k, 0, 1)
    return b + (a - b) * h - k * h * (1 - h)


def cut(a, b, k):
    # a with b taken out of it.
    return -join(-a, b, k)


class Face:
    # look: nose, lips (1 usual), jaw 0..1, neck; woman, child.
    # shoulder, chest: the figure's half width and depth there, for the skin a neckline shows.
    def __init__(self, look, neck=1.0, woman=False, child=False, shoulder=0.18, chest=0.1):
        self.base = (shoulder * 0.72, chest * 0.68)
        self.nose, self.lips, self.jaw = look.get('nose', 1.0), look.get('lips', 1.0), look.get('jaw', 0.0)
        self.woman, self.child = woman, child
        self.neck = (0.0435 if woman else 0.049 if child else 0.0515) * (1 + (neck - 1) * 0.75)
        self.trap = 0.0 if child else (0.55 if woman else 0.9) + 1.2 * (neck - 1)
        self.code = CHILD if child else WOMAN if woman else MAN

    def skull(self, P):
        Q = P.copy(); Q[:, 0] = np.abs(Q[:, 0])
        d = ell(Q, (0, -0.002, 1.675), (0.0745, 0.1, 0.0925))
        d = join(d, ell(Q, (0, -0.03, 1.63), (0.063, 0.062, 0.07)), 0.02)        # the back of the head
        d = join(d, ell(Q, (0, 0.03, 1.615), (0.061, 0.067, 0.085)), 0.02)       # the face
        return d

    def __call__(self, P):
        w, soft = self.woman, 1.0 if (self.woman or self.child) else 0.0
        d = self.skull(P)
        Q = P.copy(); Q[:, 0] = np.abs(Q[:, 0])
        jw = 0.046 + 0.006 * self.jaw - 0.004 * soft
        d = join(d, ell(Q, (0, 0.034, 1.555), (jw, 0.056, 0.034)), 0.016)
        d = join(d, ball(Q, (jw - 0.002, 0.006, 1.567), 0.011 + 0.004 * self.jaw), 0.018)       # the angle of the jaw
        d = join(d, ell(Q, (0, 0.080, 1.533), (0.0165 + 0.005 * self.jaw, 0.0185, 0.0165)), 0.018)   # chin
        d = join(d, ball(Q, (0.044, 0.060, 1.607), 0.0185), 0.018)               # cheekbones
        if soft:
            d = join(d, ball(Q, (0.034, 0.064, 1.585), 0.0205), 0.02)            # fuller cheeks
        if not soft:
            d = join(d, rod(Q, (0.008, 0.093, 1.650), (0.043, 0.074, 1.654), 0.0085, 0.007), 0.012)  # brow ridge
        d = join(d, ell(Q, (0, 0.074, 1.562), (0.029, 0.0255, 0.0195)), 0.012)   # over the teeth
        d = cut(d, ell(Q, (0.033, 0.110, 1.6345), (0.0185, 0.0195, 0.0125)), 0.012)                    # sockets
        d = join(d, ball(Q, (EYE[0], 0.0755, EYE[1]), 0.0135), 0.0045)           # the eyeball under its lids
        # The nose: bridge, tip, wings and the strip between the nostrils.
        n, wide = self.nose, 0.0065 + 0.0065 * self.nose
        d = join(d, rod(Q, (0, 0.0905, 1.644), (0, 0.105, 1.603), 0.0058, 0.0074 + 0.001 * n), 0.009)
        d = join(d, ball(Q, (0, 0.1095, 1.5945), 0.0094 + 0.0012 * n), 0.008)
        d = join(d, ell(Q, (wide, 0.1005, 1.5905), (0.0066 + 0.001 * n, 0.0105, 0.0072)), 0.005)
        d = cut(d, ell(Q, (wide * 0.62, 0.107, 1.5835), (0.0040, 0.0062, 0.0042)), 0.002)
        # Lips, with the groove above them and the fold below.
        full = 0.72 + 0.28 * self.lips
        d = cut(d, rod(Q, (0, 0.1045, 1.584), (0, 0.1060, 1.573), 0.0022, 0.0030), 0.004)
        d = join(d, rod(Q, (0.0035, 0.0968, MOUTH + 0.0046 * full), (0.0215, 0.0845, MOUTH + 0.0005), 0.0050 * full, 0.0022), 0.0035)
        d = join(d, rod(Q, (0.0, 0.0962, MOUTH - 0.0054 * full), (0.0195, 0.0850, MOUTH - 0.001), 0.0062 * full, 0.0022), 0.0035)
        d = cut(d, rod(Q, (0, 0.1075, MOUTH), (0.024, 0.0925, MOUTH - 0.0002), 0.0022, 0.0016), 0.0022)
        # Neck, with a throat on men.
        r = self.neck
        neck = rod(Q, (0, -0.012, 1.38), (0, -0.006, 1.56), r * 1.05, r * 0.97)
        neck = join(neck, rod(Q, (0.016, 0.034, 1.44), (0.045, -0.016, 1.566), 0.0085, 0.008), 0.016)
        neck = join(neck, ell(Q, (0, -0.008, 1.372), (*self.base, 0.06)), 0.035)     # down to the collarbones
        if self.trap:
            # The slope from the neck to the shoulder.
            t = self.trap
            neck = join(neck, rod(Q, (0.026, -0.022, 1.462 + 0.012 * t), (0.092, -0.014, 1.412), 0.016 + 0.008 * t, 0.012 + 0.004 * t), 0.022)
        neck = join(neck, rod(Q, (0.012, 0.040, 1.418), (0.075, 0.018, 1.414), 0.006, 0.006), 0.016)
        d = join(d, neck, 0.012)
        if not soft:
            d = join(d, ball(Q, (0, r - 0.014, 1.492), 0.0085), 0.012)
        return d

    def trace(self, O, D, field=None):
        # From outside, inwards, to the first surface.
        field = field or self
        t = np.full(len(O), 0.22)
        for _ in range(90):
            d = field(O + D * t[:, None])
            t = np.maximum(0.0, t - d * 0.75)
        return O + D * t[:, None]

    def normal(self, P, e=0.0006):
        g = np.stack([self(P + e * u) - self(P - e * u) for u in np.eye(3)], 1)
        return g / np.maximum(np.linalg.norm(g, axis=1, keepdims=True), 1e-9)

    def cavity(self, P, N):
        # 0 in the open, 1 deep in a fold.
        out = np.zeros(len(P))
        for h, w in ((0.0025, 0.3), (0.006, 0.3), (0.013, 0.25), (0.026, 0.15)):
            out += w * np.clip(1 - self(P + N * h) / h, 0, 1)
        return np.clip(out * 1.5, 0, 1)


def spaced(a, b, n, weight):
    # n + 1 places from a to b, closer together where weight is larger.
    x = np.linspace(a, b, 4001)
    c = np.concatenate([[0], np.cumsum((weight(x[1:]) + weight(x[:-1])) / 2)])
    return np.interp(np.linspace(0, c[-1], n + 1), c, x)


g = lambda x, s: np.exp(-(x / s) ** 2)
HALF = spaced(0, math.pi, 40, lambda d: 1 + 4.5 * g(d, 0.32) + 2.6 * g(d - 0.4, 0.22) + 0.8 * g(d - 0.9, 0.3))
AROUND = np.concatenate([-HALF[-2:0:-1], HALF])               # d from ahead, one at 0 and one at pi
UP = np.concatenate([[1.375, 1.39, 1.402, 1.414, 1.425, 1.435], spaced(1.445, 1.69, 74, lambda z: 1 + 2.2 * g(z - 1.523, 0.012) + 4.2 * g(z - MOUTH, 0.013) + 3.2 * g(z - 1.59, 0.012) + 2.6 * g(z - 1.634, 0.014))])
FAN = np.linspace(0, math.pi / 2, 13)[1:-1]


def head_points(face):
    # Rows of points, bottom to top, and the crown.
    rows = []
    for z in UP:
        rows.append((np.tile(V(0, 0, z), (len(AROUND), 1)), np.stack([np.sin(AROUND), np.cos(AROUND), 0 * AROUND], 1)))
    for e in FAN:
        rows.append((np.tile(V(0, 0, 1.69), (len(AROUND), 1)), np.stack([np.sin(AROUND) * math.cos(e), np.cos(AROUND) * math.cos(e), np.full(len(AROUND), math.sin(e))], 1)))
    O, D = np.concatenate([r[0] for r in rows]), np.concatenate([r[1] for r in rows])
    P = face.trace(O, D)
    top = face.trace(V(0, 0, 1.69)[None], V(0, 0, 1)[None])
    return P.reshape(len(rows), len(AROUND), 3), top[0]


def smooth(a, b, x):
    t = np.clip((x - a) / (b - a), 0, 1)
    return t * t * (3 - 2 * t)


def hairline(d, front=1.704, side=1.605, back=1.552):
    # Straight across the forehead, a corner at the temple, a sideburn, round the ear, down to the nape.
    d = np.abs(d)
    z = front - 0.006 * smooth(0.0, 0.5, d) + (side - front + 0.006) * smooth(0.72, 1.12, d)
    z = z + (1.648 - side) * smooth(1.3, 1.42, d)
    return z + (back - 1.648) * smooth(1.85, 2.35, d)


# ---- building into people_hd's Builder ---------------------------------------------------------------
def grid(b, rows, code, close=True):
    # Faces between rows of vertices that run round from left to right, bottom row first.
    n = len(rows[0])
    for r0, r1 in zip(rows, rows[1:]):
        for k in range(n if close else n - 1):
            j = (k + 1) % n
            b.face((r0[k], r0[j], r1[j], r1[k]), code)


def build_head(b, face, hs, neck_z, skin, hair_edge, Vec):
    # hair_edge: (soft, how much) of the shaved or combed edge painted on the scalp.
    put = lambda p: Vec((p[0] * hs, -p[1] * hs, neck_z + (p[2] - neck_z) * hs))
    P, top = head_points(face)
    flat = P.reshape(-1, 3)
    N = face.normal(flat)
    cav = face.cavity(flat, N)
    d = np.arctan2(flat[:, 0], flat[:, 1])
    soft, much = hair_edge
    line = hairline(d)
    fade = soft * (0.35 + 0.65 * smooth(0.8, 1.4, np.abs(d)))
    den = much * smooth(-fade, 0.002, flat[:, 2] - line) * smooth(1.545, 1.575, flat[:, 2])
    size = (hs - 0.9) / 0.5        # the head's scale, so the shader can find the eyes and mouth
    start = len(b.bm.verts)
    rows, i = [], 0
    for r in P:
        row = []
        for p in r:
            v = b.bm.verts.new(put(p))
            v[b.look] = Vec((float(cav[i]), float(den[i]), size))
            row.append(v); i += 1
        rows.append(row)
    grid(b, rows, skin)
    crown = b.bm.verts.new(put(top)); crown[b.look] = Vec((0, much, size))
    n = len(rows[-1])
    for k in range(n):
        b.face((rows[-1][k], rows[-1][(k + 1) % n], crown), skin)
    for side in (-1, 1):
        ear(b, side, put, skin, Vec, size)
    b.mark(start, face.code)


def ear(b, side, put, skin, Vec, size):
    # A shell: a rolled rim, the fold inside it, the bowl, and a lobe.
    n, rings = 26, 7
    fwd, out_ = V(side * -0.30, 0.954, 0.0), V(side * 0.954, 0.30, 0.0)   # the flat of the ear stands off the head
    base = V(side * 0.0735, -0.004, 1.622)
    def outline(t):
        c, s = math.cos(t), math.sin(t)
        return 0.0150 * c * (1 + 0.2 * s), 0.0275 * s
    front, back = [], []
    for i in range(1, rings + 1):
        q = i / rings
        rf, rb = [], []
        for k in range(n):
            t = 2 * math.pi * k / n
            u, w = outline(t)
            behind = 0.5 - 0.5 * math.cos(t)     # 1 at the rear edge
            upper = 0.5 + 0.5 * math.sin(t)
            relief = 0.0045 * g(q - 0.9, 0.11) * (0.35 + 0.65 * max(behind, upper)) + 0.0026 * g(q - 0.6, 0.12) * behind - 0.005 * g(q, 0.42)
            lift = 0.007 * behind * q
            p = base + fwd * (u * q - 0.006) + V(0, 0, w * q - 0.002) + out_ * (0.003 + relief + lift)
            hollow = min(1.0, 0.85 * g(q, 0.42) + 0.5 * g(q - 0.76, 0.07) * behind)
            v = b.bm.verts.new(put(p)); v[b.look] = Vec((hollow, 0, size)); rf.append(v)
            v = b.bm.verts.new(put(p - out_ * (0.0035 + 0.004 * (1 - q)))); v[b.look] = Vec((0.35, 0, size)); rb.append(v)
        front.append(rf); back.append(rb)
    mid = base - fwd * 0.006 + out_ * -0.002
    cf, cb = b.bm.verts.new(put(mid)), b.bm.verts.new(put(mid - out_ * 0.006))
    cf[b.look] = Vec((1, 0, size)); cb[b.look] = Vec((0.4, 0, size))
    def f(*v):
        b.face(v if side > 0 else v[::-1], skin)
    for k in range(n):
        j = (k + 1) % n
        f(cf, front[0][j], front[0][k]); f(cb, back[0][k], back[0][j])
        for a, c in zip(front, front[1:]):
            f(a[k], a[j], c[j], c[k])
        for a, c in zip(back, back[1:]):
            f(a[k], c[k], c[j], a[j])
        f(front[-1][k], front[-1][j], back[-1][j], back[-1][k])


class Scalp:
    # Places on and off the bare skull, for hair and hats.
    def __init__(self, face, hs, neck_z, Vec):
        self.face, self.hs, self.neck_z, self.Vec = face, hs, neck_z, Vec
        self.C = V(0, -0.004, 1.64)

    def put(self, p):
        return self.Vec((p[0] * self.hs, -p[1] * self.hs, self.neck_z + (p[2] - self.neck_z) * self.hs))

    def at(self, d, z):
        # The skull at height z, d radians round from ahead (arrays).
        d, z = np.broadcast_arrays(np.asarray(d, float), np.asarray(z, float))
        O = np.stack([0 * z, 0 * z - 0.004, z], 1)
        return self.face.trace(O, np.stack([np.sin(d), np.cos(d), 0 * d], 1), self.face.skull)

    def cover(self, b, code, thick, low=hairline, bumps=0.0, steps=16, by_angle=None, rough=0.0, tuck=True):
        # A shell from the line low(d) up to the crown. thick(t), t 0 at the edge, 1 at the crown.
        d = np.linspace(-math.pi, math.pi, 73)[:-1]
        edge = self.at(d, low(d)) - self.C
        e0 = np.arctan2(edge[:, 2], np.hypot(edge[:, 0], edge[:, 1]))
        rows = []
        rng = np.random.default_rng(5)
        jag = rough * rng.random(len(d))
        for i in range(-1 if tuck else 0, steps):
            t = max(0, i) / steps
            e = e0 + (math.pi / 2 - e0) * (1 - (1 - t) ** 1.25)
            D = np.stack([np.sin(d) * np.cos(e), np.cos(d) * np.cos(e), np.sin(e)], 1)
            S = self.face.trace(np.tile(self.C, (len(d), 1)), D, self.face.skull)
            o = np.full(len(d), -0.003 if i < 0 else thick(t)) * (1 if by_angle is None or i < 0 else np.array([by_angle(x) for x in d]))
            if i >= 0:
                o = o + bumps * (0.5 + 0.5 * np.sin(d * 23 + t * 41) * np.cos(d * 17 - t * 37)) * min(1, 0.3 + 3 * t)
            P = S + D * o[:, None] - np.stack([0 * d, 0 * d, jag * (1 - t) ** 6], 1)
            rows.append([b.bm.verts.new(self.put(p)) for p in P])
            for v in rows[-1]:
                v[b.look] = self.Vec((0, max(0.0, 1 - t * 9), 0))     # how near the edge, for a feathered hairline
        grid(b, rows, code)
        top = b.bm.verts.new(self.put(self.face.trace(self.C[None], V(0, 0, 1)[None], self.face.skull)[0] + V(0, 0, thick(1))))
        n = len(d)
        for k in range(n):
            b.face((rows[-1][k], rows[-1][(k + 1) % n], top), code)

    def fall(self, d, z0, z1, n, chest, out=0.012, wave=0.0, phase=0.0):
        # The path of a lock from the scalp at height z0 down to z1: close to the head, then over the
        # collarbone (in front) or the shoulder blades (behind).
        z = z0 + (z1 - z0) * np.linspace(0, 1, n) ** 1.05
        near = self.at(np.full(n, d), np.maximum(z, 1.60))
        ahead = abs(d) < 1.5
        s = 1 if d >= 0 else -1
        down = smooth(1.60, 1.44, z)
        tx = s * (0.052 + 0.095 * (abs(d) - 0.95)) if ahead else math.sin(d) * 0.105
        tf = chest + 0.014 if ahead else -(chest + 0.02) + 0.035 * abs(math.sin(d)) ** 3
        x = near[:, 0] * (1 - down) + tx * down
        f = near[:, 1] * (1 - down) + tf * down
        r = np.hypot(near[:, 0], near[:, 1])
        k = (1 - down) * out * smooth(0.0, 0.16, np.linspace(0, 1, n) + 0.05)
        x = x + near[:, 0] / r * k + wave * np.sin(z * 70 + phase)
        f = f + near[:, 1] / r * k + wave * np.cos(z * 55 + phase * 1.7)
        return np.stack([x, f, z], 1)

    def rope(self, b, path, r, code, sides=6, plait=0.0, taper=0.6):
        rows = []
        for i, p in enumerate(path):
            t = i / (len(path) - 1)
            q = r * (1 - (1 - taper) * t) * (1 + plait * math.sin(i * 2.4))
            rows.append([b.bm.verts.new(self.put(p + V(math.cos(a) * q, math.sin(a) * q, 0))) for a in np.linspace(0, 2 * math.pi, sides + 1)[:-1]])
        n = sides
        for r0, r1 in zip(rows, rows[1:]):
            for k in range(n):
                j = (k + 1) % n
                b.face((r0[k], r0[j], r1[j], r1[k]), code)   # path runs down, seen from outside
        b.face(rows[-1], code)

    def sheet(self, b, ds, z0, z1, chest, code, thick=0.012, n=20, lumps=0.004, ends=None):
        # A curtain of hair across the angles ds.
        ds = np.asarray(ds)
        m = len(ds)
        outer, inner = [], []
        for i, d in enumerate(ds):
            edge = min(1.0, 4 * min(i, m - 1 - i) / (m - 1) + 0.12)
            tip = z1 + (0 if ends is None else ends(i / (m - 1)))
            p = self.fall(d, z0, tip, n, chest, out=0.013, wave=0.0015, phase=d * 3)
            c = np.stack([0 * p[:, 0], 0 * p[:, 1] + (0.0 if abs(d) < 1.5 else 0.02), p[:, 2]], 1)
            r = p - c; r = r / np.maximum(np.linalg.norm(r, axis=1, keepdims=True), 1e-6)
            t = np.linspace(0, 1, n)
            lump = lumps * np.sin(i * 2.1 + 3 * t) * smooth(0, 0.3, t)
            outer.append(p + r * lump[:, None])
            inner.append(p - r * (thick * edge * (1 - 0.75 * smooth(0.6, 1, t)))[:, None])
        rows = []
        for k in range(n):
            loop = [outer[i][k] for i in range(m)] + [inner[i][k] for i in range(m - 1, -1, -1)]
            rows.append([b.bm.verts.new(self.put(p)) for p in loop])
            for v in rows[-1]:
                v[b.look] = self.Vec((0, 0, k / (n - 1)))     # how near the tips, for the shader to thin them
        faces = []
        c = 2 * m
        for r0, r1 in zip(rows, rows[1:]):
            for k in range(c):
                j = (k + 1) % c
                faces.append((r0[k], r0[j], r1[j], r1[k]))
        for k in range(m - 1):
            faces.append((rows[-1][k], rows[-1][k + 1], rows[-1][c - 2 - k], rows[-1][c - 1 - k]))
        # Right side out, whichever way the angles ran.
        vol = sum((f[0].co - rows[0][0].co).dot((f[1].co - rows[0][0].co).cross(f[2].co - rows[0][0].co)) for f in faces)
        for f in faces:
            b.face(f if vol > 0 else f[::-1], code)
