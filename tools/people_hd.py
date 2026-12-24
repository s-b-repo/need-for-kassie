# A third, finer set of people for Need for Kassie, made in Blender: faces with a nose, brow, lips,
# chin, ears, eyes and eyebrows; hands with a thumb; shoes with soles; collars, belts and cuffs;
# a dozen hair styles and headwear; and twelve figures instead of eight.
#
#   blender -b --factory-startup -P tools/people_hd.py -- [--out DIR] [--only NAME] [--cast]
#
# --cast writes people3c.bin/json instead: the same figures, skeleton, parts and limbs, with a face
# lofted about three times as finely (so the nose, lips and brow read in a close-up) and hands with
# four fingers. Only the cut scenes (public/cutscene.js) draw it: a handful of people, seen close.
#
# --ultra writes people4.bin/json: the same people again for the street within a few metres of the camera
# (public/walkers.js), every loft drawn through its rings as a smooth curve with twice the sides, so no
# facets show, and 'look' (four bytes a vertex) telling the shader what it is painting:
#   [feature, a, b, c]  feature 0 cloth or plain skin: a lips, b cheeks, c eyelids (weights, faces only);
#   1 an eye: a across it, b up it (0..255, 128 the middle);  2 a brow;  3 hair;  4 a shoe, bag or strap.
#
# Output (default public/assets/): people3.bin/json, in the layout of people2 (tools/street_extras.py),
# so public/walkers.js draws them with the same pose shader: limbs straight down, joints on z = 0,
# facing the game's +z. part: 0 top, 1 trousers or skirt, 2 skin, 3 hair, shoes and eyes.
# limb: 0 none, 1 and 2 legs, 3 and 4 arms. A skirt or coat below the hips is limb 0.
# Everything is generic: no real person, uniform, badge or brand.
#
# Bodies vary as people do: curvy and plus-size women, muscular, heavy-set and scrawny men. A figure
# may carry bust and seat shapes (bust_lobe, glute) and muscle (pecs, biceps, neck), all clothed. soft
# (two bytes a vertex: chest or belly, then seat; 0..255) says how much each body vertex moves with the
# stride; public/softbody.js turns it into motion. Rigid parts (limbs, hair, shoes) are 0.
import bpy, bmesh, sys, os, json, math
from mathutils import Vector, Matrix
import numpy as np

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import people_face

argv = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else []
OUT = argv[argv.index('--out') + 1] if '--out' in argv else os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'public', 'assets')
ONLY = argv[argv.index('--only') + 1] if '--only' in argv else None
ULTRA = '--ultra' in argv
CAST = '--cast' in argv or ULTRA
PACK = 'people4' if ULTRA else 'people3c' if CAST else 'people3'
EYE, BROW, HAIR, GEAR = 1, 2, 3, 4

TOP, LEGS, SKIN, DARK = 0, 1, 2, 3
JOINTS = {'hip': 0.86, 'knee': 0.47, 'shoulder': 1.38, 'elbow': 1.10, 'legX': 0.10}
NECK = 1.47
TRIANGLES = (15000, 52000) if ULTRA else (2500, 4800) if CAST else (1500, 2700)
g = lambda x, s: math.exp(-(x / s) ** 2)
wrap = lambda a: (a + math.pi) % (2 * math.pi) - math.pi
# Blender: x to the figure's side, −y forward (the game's +z), z up.
FORWARD = Matrix(((1, 0, 0, 0), (0, 0, -1, 0), (0, 1, 0, 0), (0, 0, 0, 1)))


def smooth_rings(rings, n):
    # n rings for every given one, on a curve through them that never overshoots (monotone cubic), so a
    # waistband stays a waistband and a calf becomes round.
    R = np.array(rings, float)
    if len(R) < 3 or n < 2:
        return [tuple(r) for r in R]
    t = np.concatenate([[0], np.cumsum(np.maximum(1e-4, np.linalg.norm(np.diff(R, axis=0), axis=1)))])
    h = np.diff(t)[:, None]
    d = np.diff(R, axis=0) / h
    m = np.zeros_like(R)
    m[0], m[-1] = d[0], d[-1]
    w1, w2 = 2 * h[1:] + h[:-1], h[1:] + 2 * h[:-1]
    same = d[:-1] * d[1:] > 0
    with np.errstate(divide='ignore', invalid='ignore'):
        m[1:-1] = np.where(same, (w1 + w2) / (w1 / d[:-1] + w2 / d[1:]), 0)
    out = []
    for i in range(len(R) - 1):
        for k in range(n):
            s = k / n
            a, b = (1 + 2 * s) * (1 - s) ** 2, s * (1 - s) ** 2
            c, e = s * s * (3 - 2 * s), s * s * (s - 1)
            out.append(tuple(a * R[i] + b * h[i] * m[i] + c * R[i + 1] + e * h[i] * m[i + 1]))
    return out + [tuple(R[-1])]


def between(angles):
    # The angles with one more in the middle of each gap, all the way round.
    out = []
    for i, a in enumerate(angles):
        b = angles[(i + 1) % len(angles)]
        out += [a, a + ((b - a) % (2 * math.pi)) / 2]
    return out


class Builder:
    def __init__(self):
        self.bm = bmesh.new()
        self.layer = self.bm.faces.layers.int.new('code')
        self.look = self.bm.verts.layers.float_vector.new('look')
        self.kind = self.bm.verts.layers.int.new('kind')

    # Everything made since vertex number 'start' is this feature.
    def mark(self, start, kind):
        self.bm.verts.ensure_lookup_table()
        for i in range(start, len(self.bm.verts)):
            if not self.bm.verts[i][self.kind]:
                self.bm.verts[i][self.kind] = kind

    def face(self, verts, code):
        f = self.bm.faces.new(verts)
        f[self.layer] = code
        return f

    # rings: (height, centre x, centre forward, radius x, radius forward), bottom up. angles: where
    # round each ring the vertices sit, measured from +x towards forward; by default evenly with one
    # vertex dead ahead. push(z, a): how far to move a vertex out along the ring's normal.
    def loft(self, rings, sides, code, cap_top=True, cap_bottom=True, frame=None, angles=None, push=None, fine=True):
        angles = angles or [math.pi / 2 + 2 * math.pi * k / sides for k in range(sides)]
        if rings[0][0] > rings[-1][0]:
            # Listed from the top down, as arms and legs are: turned over, or they come out inside out.
            rings, cap_top, cap_bottom = rings[::-1], cap_bottom, cap_top
        if ULTRA and fine:
            angles = between(angles)
            rings = smooth_rings(rings, 2)
        loops = []
        for z, cx, cf, rx, rf in rings:
            loop = []
            for a in angles:
                c, s = math.cos(a), math.sin(a)
                x, f = cx + rx * c, cf + rf * s
                if push:
                    nx, nf = c / max(rx, 1e-4), s / max(rf, 1e-4)
                    k = math.hypot(nx, nf) or 1
                    d = push(z, a)
                    x += nx / k * d
                    f += nf / k * d
                co = Vector((x, -f, z))
                loop.append(self.bm.verts.new(frame @ co if frame else co))
            loops.append(loop)
        n = len(angles)
        for a, b in zip(loops, loops[1:]):
            for k in range(n):
                j = (k + 1) % n
                self.face((a[k], b[k], b[j], a[j]), code)
        if cap_bottom:
            self.face(loops[0], code)
        if cap_top:
            self.face(loops[-1][::-1], code)
        return loops

    # A small ellipsoid: radii (side, forward, up), at centre, its forward axis turned to point at angle a.
    def blob(self, centre, radii, a, code, segs=(6, 4)):
        u, v = (segs[0] * 3, segs[1] * 3) if ULTRA else segs
        rot = Matrix.Rotation(a - math.pi / 2, 4, 'Z')
        rows = []
        for i in range(1, v):
            t = math.pi * i / v
            ring = []
            for k in range(u):
                p = 2 * math.pi * k / u
                co = Vector((radii[0] * math.sin(t) * math.cos(p), -radii[1] * math.sin(t) * math.sin(p), radii[2] * math.cos(t)))
                w = self.bm.verts.new(Vector(centre) + rot @ co)
                w[self.look] = Vector((0.5 + 0.5 * math.sin(t) * math.cos(p), 0.5 + 0.5 * math.cos(t), 0))
                ring.append(w)
            rows.append(ring)
        top = self.bm.verts.new(Vector(centre) + Vector((0, 0, radii[2])))
        bottom = self.bm.verts.new(Vector(centre) - Vector((0, 0, radii[2])))
        top[self.look], bottom[self.look] = Vector((0.5, 1, 0)), Vector((0.5, 0, 0))
        for k in range(u):
            j = (k + 1) % u
            self.face((top, rows[0][j], rows[0][k]), code)
            for r0, r1 in zip(rows, rows[1:]):
                self.face((r0[k], r0[j], r1[j], r1[k]), code)
            self.face((bottom, rows[-1][k], rows[-1][j]), code)


# ---- the head ---------------------------------------------------------------------------------
# The skull as a stack of ellipses (height, centre forward, half width, half depth), and the face
# pushed out of it: nose, brow, cheekbones, lips, chin; eye sockets and temples pressed in.
SKULL = [
    (1.43, -0.01, 0.058, 0.06), (1.5, -0.002, 0.058, 0.062), (1.51, 0.008, 0.06, 0.07), (1.522, 0.014, 0.064, 0.08),
    (1.537, 0.016, 0.068, 0.086), (1.552, 0.016, 0.071, 0.09), (1.57, 0.015, 0.073, 0.092), (1.588, 0.015, 0.074, 0.094),
    (1.605, 0.014, 0.075, 0.095), (1.628, 0.012, 0.077, 0.097), (1.649, 0.011, 0.078, 0.098), (1.68, 0.009, 0.078, 0.099),
    (1.71, 0.006, 0.075, 0.096), (1.735, 0.002, 0.066, 0.086), (1.755, 0.0, 0.05, 0.066), (1.768, 0.0, 0.022, 0.03),
]
# Finer round the face than round the back of the head.
FACE_ANGLES = [math.pi / 2 + d for d in (-1.3, -0.95, -0.66, -0.4, -0.2, 0, 0.2, 0.4, 0.66, 0.95, 1.3)]
HEAD_ANGLES = FACE_ANGLES + [math.pi / 2 + 1.3 + (2 * math.pi - 2.6) * k / 5 for k in range(1, 5)]
# The cast's face: twice the angles across the front, and rings between chin and brow every 5-8 mm.
CAST_FACE = [math.pi / 2 + d for d in (-1.3, -1.12, -0.95, -0.8, -0.66, -0.53, -0.4, -0.3, -0.2, -0.1, 0, 0.1, 0.2, 0.3, 0.4, 0.53, 0.66, 0.8, 0.95, 1.12, 1.3)]
CAST_ANGLES = CAST_FACE + [math.pi / 2 + 1.3 + (2 * math.pi - 2.6) * k / 6 for k in range(1, 6)]


def cast_skull():
    rows = []
    for (z0, *a), (z1, *b) in zip(SKULL, SKULL[1:]):
        rows.append((z0, *a))
        n = 3 if 1.5 <= z0 < 1.68 else 1
        for k in range(1, n):
            t = k / n
            rows.append((z0 + (z1 - z0) * t, *(p + (q - p) * t for p, q in zip(a, b))))
    return rows + [SKULL[-1]]


def skull_at(z):
    if z <= SKULL[0][0]:
        return SKULL[0][1:]
    for (z0, *a), (z1, *b) in zip(SKULL, SKULL[1:]):
        if z <= z1:
            t = (z - z0) / (z1 - z0)
            return tuple(p + (q - p) * t for p, q in zip(a, b))
    return SKULL[-1][1:]


def face_push(z, a, look):
    d = wrap(a - math.pi / 2)
    p = 0.0
    nose = look.get('nose', 1.0)
    p += 0.017 * nose * g(d, 0.17) * g(z - 1.59, 0.013)                                   # tip and wings
    p += 0.009 * nose * g(d, 0.12) * min(1, max(0, (1.645 - z) / 0.014)) * min(1, max(0, (z - 1.592) / 0.006))  # bridge
    p += 0.006 * g(d, 0.6) * g(z - 1.649, 0.007)                                           # brow
    p -= 0.007 * (g(d - 0.4, 0.17) + g(d + 0.4, 0.17)) * g(z - 1.628, 0.011)               # eye sockets
    p += 0.006 * (g(d - 0.8, 0.24) + g(d + 0.8, 0.24)) * g(z - 1.605, 0.02)                # cheekbones
    p += 0.006 * look.get('lips', 1.0) * g(d, 0.3) * g(z - 1.56, 0.008)                     # upper lip
    p += 0.005 * look.get('lips', 1.0) * g(d, 0.26) * g(z - 1.545, 0.007)                   # lower lip
    p += 0.006 * g(d, 0.34) * g(z - 1.522, 0.01)                                            # chin
    p -= 0.004 * (g(d - 1.25, 0.3) + g(d + 1.25, 0.3)) * g(z - 1.645, 0.02)               # temples
    p += 0.004 * look.get('jaw', 0) * (g(d - 0.9, 0.35) + g(d + 0.9, 0.35)) * g(z - 1.525, 0.02)  # a square jaw
    return p


def is_woman(f):
    return bool(f.get('bust') or f.get('bust_lobe'))


def close_head(b, f, hs, look):
    # people4: the sculpted head and its hair (tools/people_face.py).
    style = f.get('hair', 'short')
    face = people_face.Face(look, f.get('neck', 1.0), is_woman(f), f.get('scale', 1) < 0.9, f['shoulder'], f['chest'])
    edge = {'bald': (0.02, 0.12), 'grey': (0.02, 0.8), 'short': (0.03, 0.95), 'long': (0.006, 0.95), 'braids': (0.006, 0.95), 'bun': (0.008, 0.95), 'locs': (0.012, 0.95), 'doek': (0.006, 0.25)}
    people_face.build_head(b, face, hs, NECK, SKIN, edge.get(style, (0.02, 0.85)), Vector)
    start = len(b.bm.verts)
    s = people_face.Scalp(face, hs, NECK, Vector)
    line, chest = people_face.hairline, f['chest'] + f.get('bust', 0) * 0.6
    straight = style in ('long', 'bun', 'braids')
    if style == 'short':
        s.cover(b, DARK, lambda t: 0.0015 + 0.009 * min(1, t * 3), low=lambda d: line(d, 1.706, 1.64, 1.60), bumps=0.0012)
    if style in ('grey', 'cap'):
        s.cover(b, DARK, lambda t: 0.001 + 0.002 * min(1, t * 3), low=lambda d: line(d, 1.71, 1.64, 1.59))
    if style in ('bun', 'braids'):
        s.cover(b, DARK, lambda t: 0.002 + 0.007 * min(1, t * 4), low=lambda d: line(d, 1.706, 1.63, 1.565), bumps=0.0008)
    if style == 'bun':
        p = s.at(np.array([math.pi]), np.array([1.735]))[0]
        for r, up, back in ((0.040, 0.014, 0.008), (0.035, 0.034, 0.007), (0.024, 0.051, 0.004)):
            b.blob(s.put(p + np.array([0, 0.012 - back, up])), (r * hs, r * hs, r * 0.72 * hs), math.pi / 2, DARK, (8, 5))
    if style == 'braids':
        rng = np.random.default_rng(11)
        # Down the back a full head of them, and in front of each shoulder a bundle, two and three deep, so that
        # they hang as one mass and not as loose strings.
        back = [1.52 + (2 * math.pi - 3.04) * (k + 0.5) / 44 for k in range(44)]
        front = [q * (1.17 + 0.31 * (k + 0.5) / 15) for q in (-1, 1) for k in range(15)]
        for k, d in enumerate(front + back):
            d = float(wrap(d))
            ahead = abs(d) < 1.5
            s.rope(b, s.fall(d, 1.665 + 0.02 * rng.random(), (1.31 if ahead else 1.24) + 0.035 * rng.random(), 18, chest + f.get('bust_lobe', 0) * 0.3, out=0.010 + (0.007 * (k % 3) if ahead else 0.004 * (k % 2)), wave=0.0008 if ahead else 0.002, phase=k * 1.3), 0.0052, DARK, 5, plait=0.2)
    if style == 'locs':
        s.cover(b, DARK, lambda t: 0.003 + 0.013 * min(1, t * 3), low=lambda d: line(d, 1.706, 1.625, 1.57), bumps=0.008, steps=18)
        rng = np.random.default_rng(7)
        for k in range(42):
            d = -math.pi + 2 * math.pi * (k + 0.5) / 42
            if abs(d) < 1.15:
                continue
            s.rope(b, s.fall(d, 1.68, (1.42 if abs(d) < 1.5 else 1.36) + 0.05 * rng.random(), 12, chest, out=0.016, wave=0.004, phase=k * 2.1), 0.0085 + 0.002 * rng.random(), DARK, 6, plait=0.1, taper=0.7)
    if style == 'long':
        s.cover(b, DARK, lambda t: 0.002 + 0.011 * min(1, t * 3), low=lambda d: line(d, 1.706, 1.60, 1.56), bumps=0.0006, steps=18)
        ends = lambda u: 0.03 * abs(2 * u - 1) ** 2
        s.sheet(b, np.linspace(1.5, 2 * math.pi - 1.5, 34) * 1.0, 1.70, 1.24, chest, DARK, thick=0.02, n=24, ends=ends)
        for q in (-1, 1):
            s.sheet(b, q * np.linspace(0.98, 1.49, 11), 1.69, 1.29, chest + f.get('bust_lobe', 0) * 0.45, DARK, thick=0.014, n=24, lumps=0.004, ends=lambda u: 0.05 * (2 * u - 1) ** 2)
    if style == 'afro':
        # Close at the forehead and the temples, full above and behind, and nowhere quite round.
        s.cover(b, DARK, lambda t: 0.003 + 0.043 * math.sin(math.pi / 2 * min(1, t * 1.7)) ** 0.9, low=lambda d: line(d, 1.708, 1.625, 1.555), bumps=0.009, steps=24,
                by_angle=lambda d: 0.74 + 0.26 * float(people_face.smooth(0.3, 1.5, abs(d))) + 0.05 * math.sin(d * 3 + 1.1) + 0.03 * math.sin(d * 7))
    if style in ('short', 'grey', 'cap', 'bun', 'braids', 'locs', 'long', 'afro'):
        b.bm.verts.ensure_lookup_table()
        for v in list(b.bm.verts)[start:]:
            if round(v[b.look].x, 3):
                v[b.look] = Vector((0, 0, 0))     # a bun's own numbers, which are not a hairline
            v[b.look] = Vector((1 if straight else 0, v[b.look].y if style != 'afro' else v[b.look].y, v[b.look].z if style != 'afro' else 1))
        b.mark(start, HAIR)
    start = len(b.bm.verts)
    if style == 'cap':
        s.cover(b, TOP, lambda t: 0.010 + 0.007 * min(1, t * 3), low=lambda d: 1.69 - 0.014 * people_face.smooth(0.9, 2.6, np.abs(d)), steps=12)
        peak(b, s, 0.009, 0.075)
    if style == 'beanie':
        s.cover(b, TOP, lambda t: 0.012 + 0.012 * t, low=lambda d: 1.684 - 0.03 * people_face.smooth(0.7, 1.5, np.abs(d)), steps=14, bumps=0.0015)
    if style == 'doek':
        s.cover(b, TOP, lambda t: 0.013 + 0.03 * math.sin(math.pi * min(1, t * 0.8)), low=lambda d: 1.696 - 0.06 * people_face.smooth(0.8, 2.0, np.abs(d)), bumps=0.006, steps=16)
        p = s.at(np.array([0.0]), np.array([1.715]))[0]
        for x, r in ((0, 0.018), (-0.026, 0.015), (0.026, 0.015)):
            b.blob(s.put(p + np.array([x, 0.016, 0.012])), (r * 1.3 * hs, r * hs, r * hs), math.pi / 2, TOP, (7, 4))
    if style == 'hardhat':
        s.cover(b, TOP, lambda t: 0.018 + 0.012 * min(1, t * 2), low=lambda d: 1.694 - 0.008 * people_face.smooth(0.8, 2.0, np.abs(d)), steps=12)
        peak(b, s, 0.016, 0.05, all_round=0.012)
    if style == 'hat':
        H = lambda z: NECK + (z - NECK) * hs
        b.loft([(H(1.698), 0, 0, 0.155 * hs, 0.17 * hs), (H(1.703), 0, 0, 0.158 * hs, 0.173 * hs), (H(1.707), 0, 0, 0.15 * hs, 0.165 * hs)], 24, DARK)
        b.loft([(H(1.70), 0, -0.002, 0.09 * hs, 0.114 * hs), (H(1.76), 0, -0.002, 0.085 * hs, 0.106 * hs), (H(1.795), 0, -0.002, 0.074 * hs, 0.092 * hs), (H(1.80), 0, -0.002, 0.05 * hs, 0.065 * hs)], 24, DARK, cap_bottom=False)
        b.mark(start, GEAR)
    if style == 'hoodup':
        sm = people_face.smooth
        low = lambda d: 1.708 - 0.236 * sm(0.62, 1.05, np.abs(d))
        s.cover(b, TOP, lambda t: 0.02 + 0.016 * math.sin(math.pi * min(1, t + 0.1)), low=low, steps=20, bumps=0.002, by_angle=lambda d: 0.55 + 0.55 * float(sm(0.6, 1.6, abs(d))))
        rows = b.loft([(1.385, 0, -0.012, 0.135, 0.1), (1.42, 0, -0.014, 0.118, 0.094), (1.45, 0, -0.014, 0.1, 0.09), (1.485, 0, -0.014, 0.092, 0.095), (1.52, 0, -0.012, 0.09, 0.1)], 28, TOP, cap_top=False, cap_bottom=False)
        dip(rows, 1.40, 1.52, 0.07, 0.8)


def peak(b, s, out, reach, all_round=0.0):
    # The peak of a cap: a curved plate from the brow of the crown forward.
    d = np.linspace(-1.25, 1.25, 19)
    root = s.at(d, np.full(19, 1.692))
    rows = []
    for t in (0, 0.35, 0.7, 1):
        for lift in ((0.0015,) if t < 1 else (0.0015, -0.0015)):
            f = reach * t * np.cos(d * 0.9) ** 1.2 + all_round
            p = root * 1.0
            p[:, 0] += np.sin(d) * (out + 0.1 * f); p[:, 1] += np.cos(d) * out + f
            p[:, 2] += lift - 0.10 * f - 0.9 * (p[:, 0] ** 2) * t
            rows.append([b.bm.verts.new(s.put(q)) for q in p])
    low = []
    for t in (0.7, 0.35, 0):
        f = reach * t * np.cos(d * 0.9) ** 1.2 + all_round
        p = root * 1.0
        p[:, 0] += np.sin(d) * (out + 0.1 * f); p[:, 1] += np.cos(d) * out + f
        p[:, 2] += -0.0015 - 0.10 * f - 0.9 * (p[:, 0] ** 2) * t
        low.append([b.bm.verts.new(s.put(q)) for q in p])
    rows = rows + low
    people_face.grid(b, rows[::-1], TOP, close=False)


def head(b, look, hs):
    # hs scales the head about the neck (a child's head is bigger for its body).
    H = lambda z: NECK + (z - NECK) * hs
    rings = []
    skull = cast_skull() if CAST else SKULL
    for z, cf, rx, rf in skull[:-1]:
        rings.append((H(z), 0, cf * hs, rx * hs, rf * hs))
    push = lambda zz, a: face_push(NECK + (zz - NECK) / hs, a, look) * hs
    start = len(b.bm.verts)
    b.loft(rings + [(H(skull[-1][0]), 0, skull[-1][1] * hs, skull[-1][2] * hs, skull[-1][3] * hs)], 0, SKIN, cap_bottom=False, angles=CAST_ANGLES if CAST else HEAD_ANGLES, push=push)
    # Where the lips, cheeks and eyelids are, for the shader's make-up.
    b.bm.verts.ensure_lookup_table()
    for v in list(b.bm.verts)[start:]:
        z = NECK + (v.co.z - NECK) / hs
        d = wrap(math.atan2(-v.co.y - 0.012 * hs, v.co.x) - math.pi / 2)
        lip = max(g(z - 1.5605, 0.0068), g(z - 1.546, 0.0068)) * min(1, max(0, (0.36 - abs(d)) / 0.12))
        cheek = g(abs(d) - 0.8, 0.3) * g(z - 1.6, 0.02)
        lid = g(abs(d) - 0.42, 0.2) * g(z - 1.638, 0.009)
        v[b.look] = Vector((lip, cheek, lid))


def surface(z, a, hs, look, out=0.0, radial=False):
    # A point on the head (design height z, angle a) pushed out by out: for eyes, ears and hair.
    # radial: push away from the middle of the skull instead, so a shell is as thick on the crown as
    # at the sides.
    cf, rx, rf = skull_at(z)
    c, s = math.cos(a), math.sin(a)
    nx, nf = c / rx, s / rf
    k = math.hypot(nx, nf)
    d = face_push(z, a, look) + (0 if radial else out)
    x, f = rx * c + nx / k * d, cf + rf * s + nf / k * d
    p = Vector((x, -f, z))
    if radial:
        p += (p - Vector((0, -0.008, 1.64))).normalized() * out
    return Vector((p.x * hs, p.y * hs, NECK + (p.z - NECK) * hs))


def features(b, look, hs):
    for side in (-1, 1):
        a = math.pi / 2 - side * 0.4
        start = len(b.bm.verts)
        # Eyes: dark ovals set into the sockets; eyebrows a slim dark bar above them.
        b.blob(surface(1.628, a, hs, look, -0.001), ((0.0145 if ULTRA else 0.0125) * hs, 0.0055 * hs, (0.0074 if ULTRA else 0.0068) * hs), a, DARK, (6, 3))
        b.mark(start, EYE)
        start = len(b.bm.verts)
        b.blob(surface(1.65, math.pi / 2 - side * 0.42, hs, look, 0.0015), (0.019 * hs, 0.004 * hs, 0.0042 * hs), math.pi / 2 - side * 0.42, DARK, (5, 3))
        b.mark(start, BROW)
        # Ears: a flattened oval standing off each side, a little behind the middle.
        ea = math.pi / 2 - side * 1.75
        b.blob(surface(1.618, ea, hs, look, 0.004), (0.022 * hs, 0.007 * hs, 0.028 * hs), ea - side * 0.25, SKIN, (6, 4))


# ---- hair and headwear --------------------------------------------------------------------------
def hairline(a, front=1.685, side=1.615, back=1.575):
    d = abs(wrap(a - math.pi / 2)) / math.pi       # 0 at the front, 1 at the back
    return front + (side - front) * min(1, d * 2) if d < 0.5 else side + (back - side) * (d - 0.5) * 2


def cover(b, hs, look, code, thick, low=None, bumps=0.0, steps=5, by_angle=None):
    # A shell over the skull from a hairline (by angle) up to the crown. by_angle(a) scales its
    # thickness round the head (a hood is thin at the face and full behind).
    low = low or hairline
    if ULTRA:
        steps = steps * 3 - 2
    ring_angles = between(between(HEAD_ANGLES)) if ULTRA else HEAD_ANGLES
    n = len(ring_angles)
    rows = []
    for i in range(steps):
        t = i / (steps - 1)
        row = []
        for a in ring_angles:
            z0 = low(a)
            z = z0 + (1.762 - z0) * (1 - (1 - t) ** 1.6)
            lump = bumps * (0.5 + 0.5 * math.sin(a * 7 + z * 90) * math.cos(a * 5 - z * 70))
            row.append(b.bm.verts.new(surface(z, a, hs, look, thick(t) * (by_angle(a) if by_angle else 1) + lump, radial=True)))
        rows.append(row)
    top = b.bm.verts.new(Vector((0, -0.004 * hs, NECK + (1.768 + thick(1) - NECK) * hs)))
    for r0, r1 in zip(rows, rows[1:]):
        for k in range(n):
            j = (k + 1) % n
            b.face((r0[k], r1[k], r1[j], r0[j]), code)
    for k in range(n):
        b.face((rows[-1][k], top, rows[-1][(k + 1) % n]), code)
    return rows


def strands(b, hs, look, count, length, width, code, spread=(0.75, 1.0), sides=4):
    # Braids or locs hanging from round the back and sides of the head.
    for i in range(count):
        # spread[0]: the share of the circle, either side of the face, left bare.
        a = math.pi / 2 + math.pi * spread[0] + (2 * math.pi - 2 * math.pi * spread[0]) * (i + 0.5) / count
        top = surface(hairline(a) + 0.02, a, hs, look, 0.012)
        out = Vector((top.x, top.y, 0)).normalized()
        rings = []
        for t in (0, 0.5, 1):
            p = top + out * (0.014 * t) - Vector((0, 0, length * t))
            rings.append((p.z, p.x, -p.y, width * (1 - 0.3 * t), width * (1 - 0.3 * t)))
        b.loft(rings[::-1], sides, code, cap_top=False)


def hair(b, style, hs, look):
    if style in ('short', 'bun', 'braids'):
        cover(b, hs, look, DARK, lambda t: 0.006 + 0.006 * t, steps=4 if style == 'braids' else 5)
    if style == 'bun':
        b.blob(surface(1.715, 3 * math.pi / 2, hs, look, 0.032, radial=True), (0.04 * hs, 0.035 * hs, 0.035 * hs), math.pi / 2, DARK, (7, 4))
    if style == 'braids':
        strands(b, hs, look, 8, 0.2 * hs, 0.013 * hs, DARK, spread=(0.3, 1))
    if style == 'locs':
        cover(b, hs, look, DARK, lambda t: 0.012 + 0.01 * t, bumps=0.006, steps=4)
        strands(b, hs, look, 7, 0.17 * hs, 0.019 * hs, DARK, spread=(0.32, 1))
    if style == 'afro':
        cover(b, hs, look, DARK, lambda t: 0.028 + 0.022 * math.sin(math.pi / 2 * min(1, t * 1.5)), low=lambda a: hairline(a, 1.68, 1.6, 1.57), bumps=0.007, steps=6)
    if style == 'cap':
        # A peaked cap in the colour of the top, over cropped hair.
        cover(b, hs, look, DARK, lambda t: 0.005, low=lambda a: hairline(a, 1.675, 1.615, 1.585), steps=3)
        cover(b, hs, look, TOP, lambda t: 0.012 + 0.004 * t, low=lambda a: 1.688 - 0.01 * abs(math.sin(a)), steps=4)
        p = surface(1.688, math.pi / 2, hs, look, 0.012)
        b.loft([(p.z - 0.004 * hs, 0, -p.y + 0.045 * hs, 0.07 * hs, 0.05 * hs), (p.z + 0.004 * hs, 0, -p.y + 0.04 * hs, 0.066 * hs, 0.046 * hs)], 10, TOP)
    if style == 'beanie':
        cover(b, hs, look, TOP, lambda t: 0.014 + 0.006 * t, low=lambda a: 1.672, steps=4)
        b.loft([(NECK + (1.664 - NECK) * hs, 0, 0.011 * hs, 0.09 * hs, 0.11 * hs), (NECK + (1.688 - NECK) * hs, 0, 0.01 * hs, 0.092 * hs, 0.112 * hs)], 14, TOP, cap_top=False, cap_bottom=False)
    if style == 'doek':
        # A head wrap, tied in a knot at the front of the crown.
        cover(b, hs, look, TOP, lambda t: 0.016 + 0.03 * t * t, low=lambda a: 1.672 - 0.05 * max(0, -math.sin(a)), steps=5)
    if style == 'hardhat':
        # A safety helmet in the colour of the top (hi-vis), with a ridge and a brim all round.
        cover(b, hs, look, TOP, lambda t: 0.022 + 0.006 * t, low=lambda a: 1.68, steps=4)
        b.loft([(NECK + (1.675 - NECK) * hs, 0, 0.02 * hs, 0.112 * hs, 0.135 * hs), (NECK + (1.683 - NECK) * hs, 0, 0.02 * hs, 0.11 * hs, 0.132 * hs)], 14, TOP)
        b.blob(surface(1.745, math.pi / 2, hs, look, 0.026, radial=True), (0.012 * hs, 0.09 * hs, 0.012 * hs), math.pi / 2, TOP, (4, 3))
    if style == 'hat':
        b.loft([(NECK + (1.712 - NECK) * hs, 0, 0.008 * hs, 0.15 * hs, 0.165 * hs), (NECK + (1.722 - NECK) * hs, 0, 0.008 * hs, 0.15 * hs, 0.165 * hs)], 14, DARK)
        b.loft([(NECK + (1.716 - NECK) * hs, 0, 0.008 * hs, 0.086 * hs, 0.102 * hs), (NECK + (1.782 - NECK) * hs, 0, 0.008 * hs, 0.08 * hs, 0.094 * hs), (NECK + (1.794 - NECK) * hs, 0, 0.008 * hs, 0.06 * hs, 0.07 * hs)], 12, DARK, cap_bottom=False)
    if style == 'hoodup':
        # A hood pulled up: a thick shell round the face opening, over the crown and down the sides
        # and back to the neck, where it gathers into the hoodie's collar. No hair shows.
        def low(a):
            d = abs(wrap(a - math.pi / 2))
            t = min(1, max(0, (d - 0.9) / 0.35))
            return 1.7 + (1.47 - 1.7) * t * t * (3 - 2 * t)
        def full(a):
            d = abs(wrap(a - math.pi / 2))
            t = min(1, max(0, (d - 0.6) / 1.0))
            return 0.3 + 0.7 * t * t * (3 - 2 * t)
        cover(b, hs, look, TOP, lambda t: 0.034 + 0.01 * t, low=low, steps=6 if CAST else 4, by_angle=full)
        # The hood's gathered back, from the shoulders up into the hood: open at both ends.
        b.loft([(1.39, 0, -0.02, 0.13, 0.095), (1.45, 0, -0.035, 0.11, 0.085), (1.51, 0, -0.04, 0.085, 0.068)], 12, TOP, cap_top=False, cap_bottom=False)
    if style == 'long':
        # Long hair, straightened or a weave: close over the crown, falling past the shoulders.
        cover(b, hs, look, DARK, lambda t: 0.009 + 0.008 * t, low=lambda a: hairline(a, 1.69, 1.6, 1.53), steps=5)
        # A sheet down the back to between the shoulder blades, and a lock either side of the face.
        H = lambda z: NECK + (z - NECK) * hs
        b.loft([(H(1.3), 0, -0.118 * hs, 0.1 * hs, 0.014 * hs), (H(1.4), 0, -0.108 * hs, 0.112 * hs, 0.022 * hs),
                (H(1.5), 0, -0.088 * hs, 0.1 * hs, 0.032 * hs), (H(1.6), 0, -0.07 * hs, 0.088 * hs, 0.045 * hs)], 10, DARK, cap_top=False)
        for side in (-1, 1):
            top = surface(1.6, math.pi / 2 - side * 1.25, hs, look, 0.012)
            b.loft([(top.z - 0.2 * hs, top.x * 1.02, -top.y - 0.012, 0.012 * hs, 0.02 * hs), (top.z - 0.1 * hs, top.x * 1.05, -top.y - 0.008, 0.015 * hs, 0.024 * hs),
                    (top.z + 0.02, top.x, -top.y, 0.014 * hs, 0.022 * hs)], 6, DARK, cap_top=False)
    if style == 'grey':
        # Close-cropped and thinning: a low shell round the back and sides only.
        cover(b, hs, look, DARK, lambda t: 0.004, low=lambda a: hairline(a, 1.705, 1.615, 1.575), steps=3)


# ---- body shape ---------------------------------------------------------------------------------
TRUNK_ANGLES = [math.pi / 2 + 2 * math.pi * k / (28 if CAST else 16) for k in range(28 if CAST else 16)]


def bust_rise(z):
    # The bust's height profile: a firm crease underneath, a gentler slope up to the collarbone.
    return g(z - 1.225, 0.034) if z < 1.225 else g(z - 1.225, 0.062)


def seat_rise(z):
    # The seat's: a crease where it meets the thigh, a long slope up to the small of the back.
    return g(z - 0.87, 0.052) if z < 0.87 else g(z - 0.87, 0.088)


def refine(rings, zs):
    # The rings with more put in at heights zs (each between two given ones, by straight lines), so
    # a shape pushed out there is round and every shell over it has rings at the same heights.
    out = list(rings)
    for z in zs:
        for i in range(len(out) - 1):
            a, b = out[i], out[i + 1]
            if a[0] < z < b[0]:
                t = (z - a[0]) / (b[0] - a[0])
                out.insert(i + 1, tuple([z] + [p + (q - p) * t for p, q in zip(a[1:], b[1:])]))
                break
    return out


def body_push(f):
    # How far the trunk and its clothes stand out at height z and ring angle a (from +x towards the front).
    bust, glute, pecs = f.get('bust_lobe', 0), f.get('glute', 0), f.get('pecs', 0)

    def push(z, a):
        d = abs(wrap(a - math.pi / 2))       # 0 dead ahead, pi behind
        back = math.pi - d
        out = 0.0
        if bust:
            out += bust * g(d - 0.42, 0.3) * bust_rise(z)
        if pecs:
            out += pecs * g(d - 0.4, 0.38) * g(z - 1.275, 0.045)
        if glute:
            out += glute * g(back - 0.4, 0.36) * seat_rise(z)
            # The hip's own curve at the side, below the waist.
            # Widest above the thigh and gone where the leg begins, or it stands out like a frill.
            out += glute * 0.3 * g(d - math.pi / 2, 0.5) * g(z - 0.9, 0.05 if z < 0.9 else 0.08)
        belly = f.get('belly', 0)
        if belly >= 0.04:
            # A big belly is round, not a ridge.
            out += belly * 0.35 * g(d, 1.0) * g(z - 1.0, 0.09)
        return out
    return push


def soft_weights(f, P, part, limb):
    # Per vertex (game axes: x side, y up, z forward): (chest or belly, seat), 0..1. Only the trunk
    # and its clothes move; never a child (no shaping params), limbs, hair or shoes.
    bust, glute, belly = f.get('bust_lobe', 0), f.get('glute', 0), f.get('belly', 0)
    out = np.zeros((len(P), 2), np.float32)
    body = (limb == 0) & (part != DARK)
    d = np.abs(np.angle(np.exp(1j * (np.arctan2(P[:, 2], P[:, 0]) - math.pi / 2))))
    y = P[:, 1]
    if bust:
        rise = np.where(y < 1.225, np.exp(-((y - 1.225) / 0.04) ** 2), np.exp(-((y - 1.225) / 0.07) ** 2))
        out[:, 0] = np.minimum(1, bust / 0.035) * np.exp(-((d - 0.42) / 0.4) ** 2) * rise
    if belly >= 0.04:
        out[:, 0] = np.maximum(out[:, 0], min(1, belly / 0.08) * np.exp(-(d / 0.9) ** 2) * np.exp(-((y - 1.02) / 0.08) ** 2))
    if glute:
        back = math.pi - d
        rise = np.where(y < 0.875, np.exp(-((y - 0.875) / 0.05) ** 2), np.exp(-((y - 0.875) / 0.085) ** 2))
        out[:, 1] = np.minimum(1, glute / 0.04) * np.exp(-((back - 0.4) / 0.45) ** 2) * rise
    out[~body] = 0
    return np.clip(out, 0, 1)


def dip(rows, low, high, drop, wide):
    # The front of an open collar or hood drawn down to a point, wide radians either side of ahead.
    for loop in rows:
        for v in loop:
            d = abs(math.atan2(v.co.x, -v.co.y))
            v.co.z -= drop * float(people_face.smooth(low, high, v.co.z)) * float(people_face.smooth(wide, 0.0, d))


def neckline(b, rows, f):
    # The front of the neck opening drawn down: a scoop on women, a crew neck on men; then a hem inside.
    drop = 0.0 if f.get('collar') in ('shirt', 'hood') or f.get('hoodie') else 0.042 if is_woman(f) else 0.012
    for loop in rows:
        for v in loop:
            up = people_face.smooth(1.385, 1.438, v.co.z)
            front = max(0.0, -v.co.y / 0.07)
            v.co.z -= drop * float(up) * min(1.0, front) ** 1.5
            if drop and v.co.y < 0:
                v.co.y -= 0.010 * float(up) * min(1.0, front) * drop / 0.042
    last = rows[-1]
    inner = [b.bm.verts.new(Vector((v.co.x * 0.96, v.co.y * 0.96, v.co.z - 0.006))) for v in last]
    lip = [b.bm.verts.new(Vector((v.co.x * 0.985, v.co.y * 0.985, v.co.z + 0.0018))) for v in last]
    n = len(last)
    for r0, r1 in ((last, lip), (lip, inner)):
        for k in range(n):
            j = (k + 1) % n
            b.face((r0[k], r1[k], r1[j], r0[j]), TOP)


# ---- the figure ---------------------------------------------------------------------------------
def figure(name, f):
    b = Builder()
    L = lambda limb: 4 * limb
    sh, ch, wa, wd, hip, hd = f['shoulder'], f['chest'], f['waist'], f['waist_deep'], f['hip'], f['hip_deep']
    belly, bust = f.get('belly', 0), f.get('bust', 0)
    th, cr, ar = f['thigh'], f['calf'], f['arm']
    ax = sh - ar * 0.15
    hipw = max(hip, JOINTS['legX'] + th * 0.98)
    grow = lambda ring, k: (ring[0], ring[1], ring[2], ring[3] * k, ring[4] * k)
    waist = (0.955, 0, belly * 0.6, (hipw + wa) / 2 + belly * 0.3, (hd + wd) / 2 + belly * 0.8)
    hem, coat = f.get('skirt'), f.get('coat')

    # Trunk: seat, small of the back, chest and shoulder blades, to the root of the neck.
    trunk = [
        (0.86, 0, 0, hipw * 0.98, hd * 0.98) if hem else (0.835, 0, -0.006, hipw * 1.08, max(hd, th * 1.07) * 1.1), waist,
        (1.05, 0, belly * 0.8, wa + belly * 0.3, wd + belly),
        (1.12, 0, 0.003 + bust * 0.3 + belly * 0.5, (wa * 0.6 + sh * 0.4), (wd * 0.6 + ch * 0.4) + bust * 0.3 + belly * 0.6),
        (1.2, 0, 0.006 + bust * 0.6 + belly * 0.2, (wa + sh) / 2 * 1.0, (wd + ch) / 2 + bust * 0.6 + belly * 0.3),
        (1.28, 0, 0.008 + bust, sh * 0.97, ch + bust),
        # The shoulders slope: widest at the armpit, falling away from the neck to the joint.
        (1.33, 0, 0.002 + bust * 0.5, sh * 0.96, ch * 0.96 + bust * 0.45),
        (1.375, 0, -0.002, sh * (0.86 + 0.3 * f.get('traps', 0)), ch * 0.86),
        (1.408, 0, -0.004, sh * (0.66 + 0.7 * f.get('traps', 0)), ch * 0.76),
        (1.45, 0, -0.005, sh * (0.42 + f.get('traps', 0)), ch * 0.62),
        (NECK, 0, -0.005, 0.062 * f.get('neck', 1), 0.064 * f.get('neck', 1)),
    ]
    if not hem:
        # The hem turns under, so the open edge of the top never shows from below.
        trunk.insert(0, (0.855, 0, -0.006, hipw * 0.99, max(hd, th * 1.07) * 1.0))
    shaped = any(f.get(k) for k in ('bust_lobe', 'glute', 'pecs')) or f.get('belly', 0) >= 0.04
    push = body_push(f) if shaped else None
    SEAT = [0.82, 0.86, 0.9] if f.get('glute') else []
    trunk = refine(trunk, (SEAT[1:] if not hem else []) + ([1.16, 1.245] if f.get('bust_lobe') else []) + ([1.0, 1.085] if f.get('belly', 0) >= 0.04 else []))
    loft_body = lambda rings, code, **kw: b.loft(rings, 12, code, angles=TRUNK_ANGLES if shaped else None, push=push, **kw)

    def full(z, a):
        # Round the shoulders and the shoulder blades a chest is nearer a rounded box than an oval, so that the
        # arm grows out of it instead of standing beside it.
        box = 0.13 * sh * math.sin(2 * a) ** 2 * (g(z - 1.35, 0.075) if z < 1.35 else g(z - 1.35, 0.045))
        return box + (push(z, a) if push else 0)
    loft_top = lambda rings, code, **kw: b.loft(rings, 12, code, angles=TRUNK_ANGLES, push=full, **kw)
    if ULTRA:
        # The top ends in a neckline at the collarbones, not up the neck.
        trunk = [r for r in trunk if r[0] < 1.45] + [(1.438, 0, -0.006, 0.088 + 0.3 * f.get('traps', 0) * sh, 0.074)]
    if f.get('crop'):
        # A crop top: bare from the waistband up to under the bust.
        # The bare part starts inside the waistband, a little narrower than the trousers there.
        cut = next(i for i, r in enumerate(trunk) if r[0] >= 1.12)
        low = next(i for i, r in enumerate(trunk) if r[0] >= 0.95)
        loft_body([grow(r, 0.97) if r[0] < 1.0 else r for r in trunk[low:cut + 1]], SKIN, cap_top=False, cap_bottom=False)
        edge = trunk[cut]
        trunk_rows = loft_top([(edge[0] - 0.012, edge[1], edge[2], edge[3] * 1.035, edge[4] * 1.035)] + trunk[cut:], TOP, cap_top=False, cap_bottom=False)
    else:
        trunk_rows = loft_top(trunk, TOP, cap_top=False, cap_bottom=False)
    if ULTRA:
        neckline(b, trunk_rows, f)
    # A collar: a shirt's turned down, or a crew neck's ribbed edge.
    collar = f.get('collar', 'crew')
    if ULTRA and collar == 'shirt':
        # Open at the throat: the stand, folded over into two points.
        rows = b.loft([(1.425, 0, -0.007, 0.092, 0.08), (1.447, 0, -0.008, 0.078, 0.073), (1.470, 0, -0.012, 0.0675, 0.069), (1.474, 0, -0.012, 0.0695, 0.071), (1.466, 0, -0.012, 0.0745, 0.0755), (1.438, 0, -0.010, 0.098, 0.090)], 28, TOP, cap_top=False, cap_bottom=False, fine=False)
        dip(rows, 1.425, 1.466, 0.036, 0.75)
    elif collar == 'shirt':
        b.loft([(1.44, 0, -0.008, 0.074, 0.074), (1.475, 0, -0.012, 0.068, 0.07), (1.495, 0, -0.016, 0.06, 0.062)], 12, TOP, cap_top=False, cap_bottom=False)
    elif collar == 'hood':
        b.loft([(1.41, 0, -0.03, 0.12, 0.1), (1.45, 0, -0.05, 0.11, 0.085), (1.5, 0, -0.075, 0.08, 0.05)], 10, TOP)
    else:
        ULTRA or b.loft([(1.448, 0, -0.005, 0.066, 0.068), (1.462, 0, -0.005, 0.066, 0.068)], 12, TOP, cap_top=False, cap_bottom=False)
    if f.get('hoodie'):
        # A hoodie: a ribbed band at the hem over the trousers, a pouch pocket across the front and
        # the two drawstrings hanging from the neck.
        band = max(hd, th * 1.07) * 1.13
        b.loft(refine([(0.79, 0, -0.006, hipw * 1.11, band), (0.845, 0, -0.006, hipw * 1.11, band), (0.92, 0, -0.005, hipw * 1.06, hd * 1.08)], SEAT[1:2]), 12, TOP, push=push, cap_top=False, cap_bottom=False)
        front = (wd + ch) / 2 + belly * 0.5 + f.get('bust_lobe', 0) * 0.3
        b.blob((0, -(wd + belly * 0.9 + 0.004), 1.02), (wa * 0.78, 0.011, 0.058), math.pi / 2, TOP, (10, 3))
        for s in (-1, 1):
            b.loft([(1.27, s * 0.036, front + 0.01, 0.0045, 0.0045), (1.44, s * 0.042, ch * 0.72, 0.0045, 0.0045)], 4, DARK)
    if f.get('jacket'):
        # A jacket hanging open below the waist, outside the trousers.
        b.loft([(0.8, 0, -0.004, hipw * 1.1, max(hd, th * 1.07) * 1.12), (0.9, 0, -0.002, hipw * 1.07, hd * 1.08), grow(waist, 0.98)], 12, TOP, cap_top=False, cap_bottom=False)
    if coat:
        # A long coat to below the knee; limb 0, so its hem swings with the thighs.
        b.loft([(coat, 0, -0.01, hipw + 0.08, hd + 0.12), ((coat + 0.86) / 2, 0, -0.008, hipw + 0.05, hd + 0.07), (0.86, 0, -0.004, hipw * 1.08, hd * 1.1), grow(waist, 0.98)], 12, TOP, cap_top=False)

    # Trousers to the waistband with a belt, or a skirt to its hem.
    if hem and f.get('fitted'):
        # A fitted dress: it follows the hips and the seat down to the hem.
        loft_body(refine([(hem, 0, 0, max(hipw * 0.86, JOINTS['legX'] + th * 0.9), hd * 0.9), ((hem + 0.86) / 2, 0, 0, hipw * 0.96, hd * 0.99), (0.84, 0, -0.004, hipw * 1.03, hd * 1.05),
                   (0.9, 0, -0.004, hipw * 1.02, hd * 1.04), grow(waist, 1.04)], [0.8, 0.87]), LEGS, cap_top=False)
    elif hem:
        loft_body([(hem, 0, 0, hipw + 0.065, hd + 0.12), ((hem + 0.86) / 2, 0, 0, hipw + 0.032, hd + 0.062), (0.86, 0, 0, hipw * 1.05, hd * 1.08), grow(waist, 1.07)], LEGS, cap_top=False)
    elif shaped:
        # Under a top that hangs over them, the trousers stay inside it above its hem; a crop top
        # shows them to the waistband. Under a hoodie's band the seat is hidden anyway.
        seat = refine([(0.765, 0, -0.004, hipw * 0.45, th * 0.8), (0.8, 0, -0.008, hipw * 0.99, th * 1.1), (0.84, 0, -0.008, hipw * 0.99, (th * 1.1 + hd * 0.98) / 2),
                       (0.88, 0, -0.008, hipw * 0.97, hd * 0.98), grow(waist, 0.95)], [0.92] + ([] if f.get('hoodie') else SEAT))
        if not f.get('crop'):
            seat = [grow(r, 0.94) if r[0] > 0.85 else r for r in seat]
        loft_body(seat, LEGS, cap_top=False)
    else:
        b.loft([(0.765, 0, -0.004, hipw * 0.45, th * 0.8), (0.8, 0, -0.008, hipw * 0.99, th * 1.1), (0.88, 0, -0.008, hipw * 0.97, hd * 0.98), grow(waist, 0.95)], 12, LEGS, cap_top=False)
        if f.get('belt', True) and not f.get('jacket') and not coat:
            b.loft([(0.93, 0, belly * 0.55, waist[3] * 0.965, waist[4] * 0.965), (0.955, 0, belly * 0.6, waist[3] * 0.965, waist[4] * 0.965)], 12, DARK, cap_top=False, cap_bottom=False)

    hs = f.get('head', 1.0)
    look = f.get('look', {})
    if ULTRA:
        close_head(b, f, hs, look)
    else:
        head(b, look, hs)
        features(b, look, hs)
        start = len(b.bm.verts)
        hair(b, f.get('hair', 'short'), hs, look)
        b.mark(start, HAIR)

    for s, leg, arm in ((-1, 1, 3), (1, 2, 4)):
        lx = s * JOINTS['legX']
        # The leg, with rings about the knee so it bends there, a calf and an ankle.
        bone = [
            (0.9, lx * 0.85, 0, th * 0.72, th * 0.76), (0.8, lx, -0.004, th, th * 1.08), (0.62, lx, 0.004, th * 0.84, th * 0.89),
            (0.52, lx, 0.008, th * 0.72, th * 0.76), (0.47, lx, 0.009, th * 0.7, th * 0.74), (0.42, lx, 0.002, th * 0.66, th * 0.72),
            (0.34, lx, -0.014, cr * 1.02, cr * 1.14), (0.2, lx, -0.006, cr * 0.76, cr * 0.82), (0.1, lx, 0, cr * 0.58, cr * 0.64),
        ]
        cloth = bone[:5] + [(0.42, lx, 0, th * 0.7, th * 0.75), (0.34, lx, -0.008, cr * 1.08, cr * 1.18), (0.2, lx, -0.003, cr * 1.02, cr * 1.08), (0.1, lx, 0.004, cr * 1.06, cr * 1.1)]
        if f.get('tight'):
            # Leggings or skinny jeans: the cloth follows the leg, with a little room.
            cloth = [grow(r, 1.04) for r in bone]
        if hem or coat and f.get('bare_legs'):
            b.loft([r for r in bone if r[0] <= (hem or coat) + 0.13], 8, L(leg) + SKIN, cap_bottom=False)
        elif f.get('shorts'):
            b.loft([grow(r, 1.1) for r in bone[:2]] + [(0.58, lx, 0.005, th * 0.9, th * 0.95), (0.56, lx, 0.006, th * 0.9, th * 0.95)], 8, L(leg) + LEGS, cap_top=False)
            b.loft([(0.575, lx, 0.006, th * 0.8, th * 0.84)] + bone[3:], 8, L(leg) + SKIN, cap_top=False, cap_bottom=False)
        else:
            b.loft(cloth, 8, L(leg) + LEGS, cap_top=False, cap_bottom=False)
        # A shoe: heel counter, ankle, instep, vamp and toe box, on a sole a little wider than it.
        b.loft([(-0.074, lx, -0.034, 0.027, 0.03), (-0.058, lx, -0.05, 0.04, 0.05), (-0.015, lx, -0.054, 0.044, 0.054), (0.045, lx, -0.042, 0.047, 0.04),
                (0.105, lx, -0.032, 0.045, 0.028), (0.152, lx, -0.026, 0.037, 0.021), (0.172, lx, -0.022, 0.022, 0.014)], 7, L(leg) + DARK, frame=FORWARD)
        b.loft([(-0.08, lx, -0.009, 0.036, 0.009), (0.05, lx, -0.01, 0.052, 0.01), (0.178, lx, -0.009, 0.03, 0.008)], 6, L(leg) + DARK, frame=FORWARD)

        # The arm: shoulder cap, upper arm, rings about the elbow, forearm, wrist; a sleeve over it.
        x = s * ax
        bi, dl = f.get('biceps', 0), f.get('delt', 0)
        arm_rings = [
            (1.405, x - s * 0.036, 0, ar * 0.45, ar * 0.55), (1.38, x - s * 0.016, 0, ar * 0.9, ar * 1.02), (1.325, x - s * 0.001, 0, ar * 1.02, ar * 1.1), (1.24, x + s * 0.004, 0, ar * 0.96, ar * 1.02),
            (1.15, x + s * 0.006, 0, ar * 0.9, ar * 0.95), (1.1, x + s * 0.008, 0, ar * 0.86, ar * 0.9), (1.05, x + s * 0.008, 0.004, ar * 0.86, ar * 0.9), (0.97, x + s * 0.008, 0.008, ar * 0.76, ar * 0.82),
            (0.9, x + s * 0.008, 0.011, ar * 0.6, ar * 0.68), (0.875, x + s * 0.008, 0.012, ar * 0.52, ar * 0.6),
        ]
        if ULTRA:
            # A round shoulder let into the top's, turning about the joint.
            arm_rings[:3] = [(1.402, x - s * 0.046, 0, ar * 0.3, ar * 0.42), (1.394, x - s * 0.036, 0, ar * 0.64, ar * 0.76), (1.374, x - s * 0.021, 0, ar * 0.9, ar * 1.0), (1.342, x - s * 0.008, 0, ar * 1.03, ar * 1.1), (1.3, x, 0, ar * 1.03, ar * 1.09)]
            top_n = 5
        else:
            top_n = 3
        if bi or dl:
            # Muscle: the shoulder cap rounder, the biceps fuller in front, the forearm thicker.
            arm_rings = [(z, cx, cf + (bi * ar * 0.35 * g(z - 1.25, 0.05)), rx * (1 + dl * g(z - 1.39, 0.03) + bi * 0.5 * g(z - 1.25, 0.06) + bi * 0.25 * g(z - 1.0, 0.05)),
                          rf * (1 + dl * 0.8 * g(z - 1.39, 0.03) + bi * g(z - 1.25, 0.05) + bi * 0.3 * g(z - 1.0, 0.05))) for z, cx, cf, rx, rf in arm_rings]
        if f.get('sleeve', 'short') == 'long':
            b.loft([grow(r, 1.08) for r in arm_rings[:-1]] + [(0.88, x + s * 0.008, 0.012, ar * 0.72, ar * 0.8)], 8, L(arm) + TOP)
        else:
            b.loft(arm_rings[:top_n] + [(1.22, x + s * 0.005, 0, ar * 1.1, ar * 1.15)], 8, L(arm) + TOP)
            b.loft([(1.235, x + s * 0.005, 0, ar * 0.98, ar * 1.03)] + arm_rings[top_n + 1:], 8, L(arm) + SKIN, cap_top=False)
        # A hand: palm and fingers in one, the thumb forward of it.
        hx = x + s * 0.008
        if CAST:
            # The palm down to the knuckles, then four fingers, curling a little towards the thigh.
            b.loft([(0.79, hx, 0.022, 0.013, 0.04), (0.8, hx, 0.02, 0.016, 0.044),
                    (0.845, hx, 0.016, 0.017, 0.038), (0.885, hx, 0.012, 0.019, 0.024)], 7, L(arm) + SKIN, cap_top=False)
            for off, length, r in ((0.029, 0.072, 0.0078), (0.01, 0.082, 0.0084), (-0.009, 0.077, 0.008), (-0.026, 0.061, 0.007)):
                top, f0 = 0.802, 0.021 + off
                b.loft([(top - length, hx - s * 0.009, f0 + 0.002, r * 0.7, r * 0.75), (top - length * 0.55, hx - s * 0.004, f0 + 0.001, r * 0.95, r),
                        (top, hx, f0, r * 1.05, r * 1.1)], 5, L(arm) + SKIN, cap_top=False)
        else:
            b.loft([(0.7, hx, 0.03, 0.008, 0.026), (0.72, hx, 0.028, 0.012, 0.037), (0.76, hx, 0.024, 0.014, 0.042), (0.8, hx, 0.02, 0.016, 0.044),
                    (0.845, hx, 0.016, 0.017, 0.038), (0.885, hx, 0.012, 0.019, 0.024)], 7, L(arm) + SKIN, cap_top=False)
        b.loft([(0.775, hx - s * 0.006, 0.058, 0.007, 0.008), (0.8, hx - s * 0.005, 0.054, 0.009, 0.01), (0.835, hx - s * 0.003, 0.04, 0.011, 0.012)], 5, L(arm) + SKIN)

    if f.get('pack'):
        b.loft([(1.0, 0, -(ch + 0.075), 0.13, 0.07), (1.2, 0, -(ch + 0.088), 0.145, 0.082), (1.42, 0, -(ch + 0.055), 0.11, 0.05)], 8, DARK)
        for s in (-1, 1):
            b.loft([(1.12, s * 0.1, 0, 0.012, ch + 0.012), (1.4, s * 0.1, -0.01, 0.012, ch * 0.9)], 4, DARK, cap_top=False, cap_bottom=False)
    if f.get('bag'):
        hx = ax + 0.008
        b.loft([(0.46, hx, 0.02, 0.036, 0.115), (0.55, hx, 0.02, 0.038, 0.12), (0.63, hx, 0.02, 0.03, 0.1)], 8, L(4) + DARK)
        b.loft([(0.63, hx, 0.02, 0.007, 0.05), (0.71, hx, 0.022, 0.007, 0.03)], 4, L(4) + DARK, cap_top=False, cap_bottom=False)

    bmesh.ops.triangulate(b.bm, faces=b.bm.faces[:])
    for fc in b.bm.faces:
        fc.smooth = True
    for e in b.bm.edges:
        e.smooth = len(e.link_faces) == 2 and e.link_faces[0][b.layer] == e.link_faces[1][b.layer] and e.calc_face_angle(3.14) < math.radians(62)
    mesh = bpy.data.meshes.new(name)
    b.bm.to_mesh(mesh)
    b.bm.free()
    n = len(mesh.loops)
    lk = np.zeros(len(mesh.vertices) * 3, np.float32); mesh.attributes['look'].data.foreach_get('vector', lk); lk = lk.reshape(-1, 3)
    kd = np.zeros(len(mesh.vertices), np.int32); mesh.attributes['kind'].data.foreach_get('value', kd)
    co = np.zeros(len(mesh.vertices) * 3, np.float32); mesh.vertices.foreach_get('co', co); co = co.reshape(-1, 3)
    vi = np.zeros(n, np.int32); mesh.loops.foreach_get('vertex_index', vi)
    nrm = np.zeros(n * 3, np.float32); mesh.corner_normals.foreach_get('vector', nrm); nrm = nrm.reshape(-1, 3)
    codes = np.zeros(len(mesh.polygons), np.int32); mesh.attributes['code'].data.foreach_get('value', codes)
    per = np.repeat(codes, 3)
    pos = co[vi]
    P = np.stack([pos[:, 0], pos[:, 2], -pos[:, 1]], 1)
    N = np.stack([nrm[:, 0], nrm[:, 2], -nrm[:, 1]], 1)
    rows = np.concatenate([np.round(P, 4), np.round(N, 2), per[:, None]] + ([kd[vi][:, None], np.round(lk[vi] * 255)] if ULTRA else []), 1)
    uniq, inverse = np.unique(rows, axis=0, return_inverse=True)
    part = (uniq[:, 6].astype(np.int32) % 4).astype(np.uint8)
    limb = (uniq[:, 6].astype(np.int32) // 4).astype(np.uint8)
    soft = soft_weights(f, uniq[:, 0:3], part, limb)
    seen = {}
    if ULTRA:
        look4 = np.clip(uniq[:, 7:11], 0, 255).astype(np.uint8)
        # Shoes, bags and straps: dark parts nothing else has claimed.
        look4[(look4[:, 0] == 0) & (part == DARK), 0] = GEAR
        seen['look'] = look4.reshape(-1)
    return {
        **seen,
        'position': uniq[:, 0:3].astype(np.float32),
        'normal': np.clip(np.round(uniq[:, 3:6] * 127), -127, 127).astype(np.int8),
        'part': part,
        'limb': limb,
        'soft': np.round(soft * 255).astype(np.uint8).reshape(-1),
        'index': inverse.reshape(-1).astype(np.uint16),
    }, round(ax, 3)


# Twelve people of the street. look: nose, lips (1 usual) and jaw (0..1) vary the face.
PEOPLE3 = {
    'man': dict(shoulder=0.185, chest=0.105, waist=0.15, waist_deep=0.1, hip=0.16, hip_deep=0.105, thigh=0.085, calf=0.055, arm=0.046, look=dict(jaw=0.6)),
    'worker': dict(shoulder=0.195, chest=0.115, waist=0.17, waist_deep=0.115, belly=0.02, hip=0.17, hip_deep=0.11, thigh=0.09, calf=0.058, arm=0.05, hair='hardhat', sleeve='long', collar='shirt', look=dict(jaw=1, nose=1.1)),
    'woman': dict(shoulder=0.162, chest=0.09, bust=0.028, waist=0.125, waist_deep=0.085, hip=0.17, hip_deep=0.11, thigh=0.08, calf=0.05, arm=0.038, head=0.97, hair='bun', skirt=0.52, bag=True, look=dict(nose=0.8, lips=1.2)),
    'lady': dict(shoulder=0.166, chest=0.092, bust=0.03, waist=0.135, waist_deep=0.09, hip=0.175, hip_deep=0.115, thigh=0.082, calf=0.05, arm=0.04, head=0.97, hair='afro', sleeve='long', look=dict(nose=0.85, lips=1.2)),
    'youth': dict(shoulder=0.168, chest=0.09, waist=0.135, waist_deep=0.088, hip=0.145, hip_deep=0.095, thigh=0.072, calf=0.048, arm=0.04, hair='beanie', shorts=True, pack=True, look=dict(nose=0.9)),
    'child': dict(shoulder=0.172, chest=0.105, waist=0.16, waist_deep=0.105, hip=0.16, hip_deep=0.105, thigh=0.08, calf=0.055, arm=0.046, head=1.3, shorts=True, pack=True, scale=0.66, collar='shirt', belt=False, look=dict(nose=0.6, lips=0.9)),
    'elder': dict(shoulder=0.182, chest=0.11, waist=0.18, waist_deep=0.12, belly=0.05, hip=0.175, hip_deep=0.115, thigh=0.084, calf=0.054, arm=0.046, hair='hat', sleeve='long', coat=0.5, collar='shirt', look=dict(jaw=0.4, nose=1.1)),
    'gogo': dict(shoulder=0.174, chest=0.105, bust=0.04, waist=0.17, waist_deep=0.115, belly=0.03, hip=0.19, hip_deep=0.125, thigh=0.085, calf=0.055, arm=0.045, head=0.98, hair='doek', sleeve='long', skirt=0.4, look=dict(nose=0.95, lips=1.1)),
    'guard': dict(shoulder=0.19, chest=0.11, waist=0.16, waist_deep=0.105, belly=0.01, hip=0.165, hip_deep=0.108, thigh=0.088, calf=0.057, arm=0.048, hair='cap', sleeve='long', collar='shirt', look=dict(jaw=0.8)),
    'braids': dict(shoulder=0.164, chest=0.09, bust=0.026, waist=0.128, waist_deep=0.086, hip=0.172, hip_deep=0.112, thigh=0.083, calf=0.051, arm=0.039, head=0.97, hair='braids', sleeve='long', look=dict(nose=0.85, lips=1.15)),
    'locs': dict(shoulder=0.183, chest=0.1, waist=0.145, waist_deep=0.098, hip=0.155, hip_deep=0.102, thigh=0.083, calf=0.054, arm=0.045, hair='locs', look=dict(jaw=0.3)),
    'jogger': dict(shoulder=0.178, chest=0.098, waist=0.138, waist_deep=0.09, hip=0.15, hip_deep=0.098, thigh=0.08, calf=0.056, arm=0.043, hair='grey', shorts=True, belt=False, collar='hood', look=dict(nose=1.0)),
    # Curvy: a full bust, a small waist, wide hips and a full seat, in a fitted dress, or in a crop top
    # and high-waisted jeans.
    'baddie': dict(shoulder=0.163, chest=0.09, bust=0.015, bust_lobe=0.042, waist=0.118, waist_deep=0.082, hip=0.212, hip_deep=0.128, glute=0.052, thigh=0.094, calf=0.055, arm=0.039, head=0.97,
                   hair='long', skirt=0.6, fitted=True, look=dict(nose=0.8, lips=1.3)),
    'curvy': dict(shoulder=0.165, chest=0.092, bust=0.012, bust_lobe=0.036, waist=0.122, waist_deep=0.084, hip=0.214, hip_deep=0.13, glute=0.052, thigh=0.096, calf=0.056, arm=0.04, head=0.97,
                  hair='bun', crop=True, tight=True, look=dict(nose=0.85, lips=1.25)),
    # Plus-size, in leggings and a long top.
    'thick': dict(shoulder=0.178, chest=0.105, bust=0.02, bust_lobe=0.046, waist=0.165, waist_deep=0.112, belly=0.035, hip=0.225, hip_deep=0.145, glute=0.042, thigh=0.106, calf=0.066, arm=0.052, head=0.98,
                  hair='braids', sleeve='long', tight=True, belt=False, look=dict(nose=0.95, lips=1.2)),
    # Strong: broad shoulders, a deep chest, thick arms and neck, in a fitted tee.
    'strong': dict(shoulder=0.228, chest=0.128, pecs=0.02, waist=0.158, waist_deep=0.104, hip=0.168, hip_deep=0.108, thigh=0.1, calf=0.066, arm=0.06, biceps=0.32, delt=0.22,
                   neck=1.25, traps=0.12, hair='short', look=dict(jaw=1.0, nose=1.05)),
    # Big all over, the belly that moves with every step: a bouncer or a taxi marshal.
    'heavy': dict(shoulder=0.215, chest=0.13, waist=0.19, waist_deep=0.135, belly=0.062, hip=0.19, hip_deep=0.125, thigh=0.105, calf=0.066, arm=0.058, neck=1.2, traps=0.08,
                  hair='bald', collar='shirt', look=dict(jaw=0.9, nose=1.15)),
    # Scrawny: narrow shoulders, thin arms and legs, in a hoodie a size too big, skinny jeans.
    'scrawny': dict(shoulder=0.158, chest=0.083, waist=0.119, waist_deep=0.078, hip=0.133, hip_deep=0.088, thigh=0.06, calf=0.04, arm=0.031, head=1.03,
                    hair='short', sleeve='long', hoodie=True, collar='hood', tight=True, belt=False, look=dict(nose=1.05, jaw=0.2)),
    # Hood up, hands down: a man and a woman.
    'hoodie': dict(shoulder=0.185, chest=0.104, waist=0.148, waist_deep=0.098, hip=0.158, hip_deep=0.104, thigh=0.084, calf=0.055, arm=0.046,
                   hair='hoodup', sleeve='long', hoodie=True, collar='crew', belt=False, look=dict(jaw=0.6)),
    'hoodgirl': dict(shoulder=0.162, chest=0.09, bust=0.008, bust_lobe=0.03, waist=0.125, waist_deep=0.085, hip=0.19, hip_deep=0.12, glute=0.046, thigh=0.09, calf=0.053, arm=0.039, head=0.97,
                     hair='hoodup', sleeve='long', hoodie=True, collar='crew', tight=True, belt=False, look=dict(nose=0.85, lips=1.2)),
}


def make_people3():
    blob = bytearray()
    listing = []
    for name, build in PEOPLE3.items():
        if ONLY and name != ONLY:
            continue
        data, arm_x = figure(name, build)
        entry = {'name': name, 'vertices': int(len(data['position'])), 'triangles': int(len(data['index']) // 3)}
        entry['height'] = round(float(data['position'][:, 1].max()), 3)
        entry['scale'] = build.get('scale', 1)
        entry['armX'] = arm_x
        entry['skirt'] = build.get('skirt', 0)
        entry['coat'] = build.get('coat', 0)
        for key, arr in data.items():
            while len(blob) % 4:
                blob.append(0)
            entry[key] = [len(blob), int(arr.size)]
            blob += arr.tobytes()
        listing.append(entry)
        print('person3', name, entry['vertices'], 'vertices', entry['triangles'], 'triangles', entry['height'], 'm', flush=True)
        if not TRIANGLES[0] <= entry['triangles'] <= TRIANGLES[1]:
            raise SystemExit('%s has %d triangles, outside %d to %d' % (name, entry['triangles'], *TRIANGLES))
        if entry['vertices'] > 65535:
            raise SystemExit('%s has too many vertices for 16-bit indices' % name)
    if ONLY:
        print('--only: nothing written', flush=True)
        return listing
    with open(os.path.join(OUT, PACK + '.bin'), 'wb') as fh:
        fh.write(bytes(blob))
    with open(os.path.join(OUT, PACK + '.json'), 'w') as fh:
        json.dump({
            'figures': listing, 'parts': ['top', 'trousers', 'skin', 'hair, shoes and eyes'], 'limbs': ['none', 'left leg', 'right leg', 'left arm', 'right arm'],
            'joints': JOINTS, 'pivots': {'legs': JOINTS['hip'], 'arms': JOINTS['shoulder']}, 'faces': '+z',
            'notes': 'Rest pose: limbs straight down, joints on z = 0. Draw each figure at its scale. armX is per figure. A skirt or a coat (its hem height given) is limb 0; legs in trousers go on under a coat.',
        }, fh, separators=(',', ':'))
    return listing


if __name__ == '__main__':
    make_people3()
    print(PACK, 'done', OUT, flush=True)
