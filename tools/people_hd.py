# A third, finer set of people for Need for Kassie, made in Blender: faces with a nose, brow, lips,
# chin, ears, eyes and eyebrows; hands with a thumb; shoes with soles; collars, belts and cuffs;
# a dozen hair styles and headwear; and twelve figures instead of eight.
#
#   blender -b --factory-startup -P tools/people_hd.py -- [--out DIR] [--only NAME]
#
# Output (default public/assets/): people3.bin/json, in the layout of people2 (tools/street_extras.py),
# so public/walkers.js draws them with the same pose shader: limbs straight down, joints on z = 0,
# facing the game's +z. part: 0 top, 1 trousers or skirt, 2 skin, 3 hair, shoes and eyes.
# limb: 0 none, 1 and 2 legs, 3 and 4 arms. A skirt or coat below the hips is limb 0.
# Everything is generic: no real person, uniform, badge or brand.
import bpy, bmesh, sys, os, json, math
from mathutils import Vector, Matrix
import numpy as np

argv = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else []
OUT = argv[argv.index('--out') + 1] if '--out' in argv else os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'public', 'assets')
ONLY = argv[argv.index('--only') + 1] if '--only' in argv else None

TOP, LEGS, SKIN, DARK = 0, 1, 2, 3
JOINTS = {'hip': 0.86, 'knee': 0.47, 'shoulder': 1.38, 'elbow': 1.10, 'legX': 0.10}
NECK = 1.47
TRIANGLES = (1500, 2300)
g = lambda x, s: math.exp(-(x / s) ** 2)
wrap = lambda a: (a + math.pi) % (2 * math.pi) - math.pi
# Blender: x to the figure's side, −y forward (the game's +z), z up.
FORWARD = Matrix(((1, 0, 0, 0), (0, 0, -1, 0), (0, 1, 0, 0), (0, 0, 0, 1)))


class Builder:
    def __init__(self):
        self.bm = bmesh.new()
        self.layer = self.bm.faces.layers.int.new('code')

    def face(self, verts, code):
        f = self.bm.faces.new(verts)
        f[self.layer] = code
        return f

    # rings: (height, centre x, centre forward, radius x, radius forward), bottom up. angles: where
    # round each ring the vertices sit, measured from +x towards forward; by default evenly with one
    # vertex dead ahead. push(z, a): how far to move a vertex out along the ring's normal.
    def loft(self, rings, sides, code, cap_top=True, cap_bottom=True, frame=None, angles=None, push=None):
        angles = angles or [math.pi / 2 + 2 * math.pi * k / sides for k in range(sides)]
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
        u, v = segs
        rot = Matrix.Rotation(a - math.pi / 2, 4, 'Z')
        rows = []
        for i in range(1, v):
            t = math.pi * i / v
            ring = []
            for k in range(u):
                p = 2 * math.pi * k / u
                co = Vector((radii[0] * math.sin(t) * math.cos(p), -radii[1] * math.sin(t) * math.sin(p), radii[2] * math.cos(t)))
                ring.append(self.bm.verts.new(Vector(centre) + rot @ co))
            rows.append(ring)
        top = self.bm.verts.new(Vector(centre) + Vector((0, 0, radii[2])))
        bottom = self.bm.verts.new(Vector(centre) - Vector((0, 0, radii[2])))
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


def head(b, look, hs):
    # hs scales the head about the neck (a child's head is bigger for its body).
    H = lambda z: NECK + (z - NECK) * hs
    rings = []
    for z, cf, rx, rf in SKULL[:-1]:
        rings.append((H(z), 0, cf * hs, rx * hs, rf * hs))
    push = lambda zz, a: face_push(NECK + (zz - NECK) / hs, a, look) * hs
    b.loft(rings + [(H(SKULL[-1][0]), 0, SKULL[-1][1] * hs, SKULL[-1][2] * hs, SKULL[-1][3] * hs)], 0, SKIN, cap_bottom=False, angles=HEAD_ANGLES, push=push)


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
        # Eyes: dark ovals set into the sockets; eyebrows a slim dark bar above them.
        b.blob(surface(1.628, a, hs, look, -0.001), (0.0125 * hs, 0.0055 * hs, 0.0068 * hs), a, DARK, (6, 3))
        b.blob(surface(1.65, math.pi / 2 - side * 0.42, hs, look, 0.0015), (0.019 * hs, 0.004 * hs, 0.0042 * hs), math.pi / 2 - side * 0.42, DARK, (5, 3))
        # Ears: a flattened oval standing off each side, a little behind the middle.
        ea = math.pi / 2 - side * 1.75
        b.blob(surface(1.618, ea, hs, look, 0.004), (0.022 * hs, 0.007 * hs, 0.028 * hs), ea - side * 0.25, SKIN, (6, 4))


# ---- hair and headwear --------------------------------------------------------------------------
def hairline(a, front=1.685, side=1.615, back=1.575):
    d = abs(wrap(a - math.pi / 2)) / math.pi       # 0 at the front, 1 at the back
    return front + (side - front) * min(1, d * 2) if d < 0.5 else side + (back - side) * (d - 0.5) * 2


def cover(b, hs, look, code, thick, low=None, bumps=0.0, steps=5):
    # A shell over the skull from a hairline (by angle) up to the crown.
    low = low or hairline
    n = len(HEAD_ANGLES)
    rows = []
    for i in range(steps):
        t = i / (steps - 1)
        row = []
        for a in HEAD_ANGLES:
            z0 = low(a)
            z = z0 + (1.762 - z0) * (1 - (1 - t) ** 1.6)
            lump = bumps * (0.5 + 0.5 * math.sin(a * 7 + z * 90) * math.cos(a * 5 - z * 70))
            row.append(b.bm.verts.new(surface(z, a, hs, look, thick(t) + lump, radial=True)))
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
    if style == 'grey':
        # Close-cropped and thinning: a low shell round the back and sides only.
        cover(b, hs, look, DARK, lambda t: 0.004, low=lambda a: hairline(a, 1.705, 1.615, 1.575), steps=3)


# ---- the figure ---------------------------------------------------------------------------------
def figure(name, f):
    b = Builder()
    L = lambda limb: 4 * limb
    sh, ch, wa, wd, hip, hd = f['shoulder'], f['chest'], f['waist'], f['waist_deep'], f['hip'], f['hip_deep']
    belly, bust = f.get('belly', 0), f.get('bust', 0)
    th, cr, ar = f['thigh'], f['calf'], f['arm']
    ax = sh + ar * 0.1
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
        (1.34, 0, 0.002, sh * 1.0, ch * 0.96),
        (1.385, 0, -0.002, sh * 0.96, ch * 0.88),
        (1.42, 0, -0.004, sh * 0.78, ch * 0.76),
        (1.45, 0, -0.005, sh * 0.42, ch * 0.62),
        (NECK, 0, -0.005, 0.062, 0.064),
    ]
    if not hem:
        # The hem turns under, so the open edge of the top never shows from below.
        trunk.insert(0, (0.855, 0, -0.006, hipw * 0.99, max(hd, th * 1.07) * 1.0))
    b.loft(trunk, 12, TOP, cap_top=False, cap_bottom=False)
    # A collar: a shirt's turned down, or a crew neck's ribbed edge.
    collar = f.get('collar', 'crew')
    if collar == 'shirt':
        b.loft([(1.44, 0, -0.008, 0.074, 0.074), (1.475, 0, -0.012, 0.068, 0.07), (1.495, 0, -0.016, 0.06, 0.062)], 12, TOP, cap_top=False, cap_bottom=False)
    elif collar == 'hood':
        b.loft([(1.41, 0, -0.03, 0.12, 0.1), (1.45, 0, -0.05, 0.11, 0.085), (1.5, 0, -0.075, 0.08, 0.05)], 10, TOP)
    else:
        b.loft([(1.448, 0, -0.005, 0.066, 0.068), (1.462, 0, -0.005, 0.066, 0.068)], 12, TOP, cap_top=False, cap_bottom=False)
    if f.get('jacket'):
        # A jacket hanging open below the waist, outside the trousers.
        b.loft([(0.8, 0, -0.004, hipw * 1.1, max(hd, th * 1.07) * 1.12), (0.9, 0, -0.002, hipw * 1.07, hd * 1.08), grow(waist, 0.98)], 12, TOP, cap_top=False, cap_bottom=False)
    if coat:
        # A long coat to below the knee; limb 0, so its hem swings with the thighs.
        b.loft([(coat, 0, -0.01, hipw + 0.08, hd + 0.12), ((coat + 0.86) / 2, 0, -0.008, hipw + 0.05, hd + 0.07), (0.86, 0, -0.004, hipw * 1.08, hd * 1.1), grow(waist, 0.98)], 12, TOP, cap_top=False)

    # Trousers to the waistband with a belt, or a skirt to its hem.
    if hem:
        b.loft([(hem, 0, 0, hipw + 0.065, hd + 0.12), ((hem + 0.86) / 2, 0, 0, hipw + 0.032, hd + 0.062), (0.86, 0, 0, hipw * 1.05, hd * 1.08), grow(waist, 1.07)], 12, LEGS, cap_top=False)
    else:
        b.loft([(0.765, 0, -0.004, hipw * 0.45, th * 0.8), (0.8, 0, -0.008, hipw * 0.99, th * 1.1), (0.88, 0, -0.008, hipw * 0.97, hd * 0.98), grow(waist, 0.95)], 12, LEGS, cap_top=False)
        if f.get('belt', True) and not f.get('jacket') and not coat:
            b.loft([(0.93, 0, belly * 0.55, waist[3] * 0.985, waist[4] * 0.99), (0.955, 0, belly * 0.6, waist[3] * 0.99, waist[4] * 0.995)], 12, DARK, cap_top=False, cap_bottom=False)

    hs = f.get('head', 1.0)
    look = f.get('look', {})
    head(b, look, hs)
    features(b, look, hs)
    hair(b, f.get('hair', 'short'), hs, look)

    for s, leg, arm in ((-1, 1, 3), (1, 2, 4)):
        lx = s * JOINTS['legX']
        # The leg, with rings about the knee so it bends there, a calf and an ankle.
        bone = [
            (0.9, lx, 0, th, th * 1.05), (0.8, lx, -0.004, th, th * 1.08), (0.62, lx, 0.004, th * 0.84, th * 0.89),
            (0.52, lx, 0.008, th * 0.72, th * 0.76), (0.47, lx, 0.009, th * 0.7, th * 0.74), (0.42, lx, 0.002, th * 0.66, th * 0.72),
            (0.34, lx, -0.014, cr * 1.02, cr * 1.14), (0.2, lx, -0.006, cr * 0.76, cr * 0.82), (0.1, lx, 0, cr * 0.58, cr * 0.64),
        ]
        cloth = bone[:5] + [(0.42, lx, 0, th * 0.7, th * 0.75), (0.34, lx, -0.008, cr * 1.08, cr * 1.18), (0.2, lx, -0.003, cr * 1.02, cr * 1.08), (0.1, lx, 0.004, cr * 1.06, cr * 1.1)]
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
        arm_rings = [
            (1.425, x - s * 0.03, 0, ar * 0.45, ar * 0.55), (1.395, x - s * 0.008, 0, ar * 0.95, ar * 1.06), (1.33, x + s * 0.002, 0, ar * 1.02, ar * 1.1), (1.24, x + s * 0.004, 0, ar * 0.96, ar * 1.02),
            (1.15, x + s * 0.006, 0, ar * 0.9, ar * 0.95), (1.1, x + s * 0.008, 0, ar * 0.86, ar * 0.9), (1.05, x + s * 0.008, 0.004, ar * 0.86, ar * 0.9), (0.97, x + s * 0.008, 0.008, ar * 0.76, ar * 0.82),
            (0.9, x + s * 0.008, 0.011, ar * 0.6, ar * 0.68), (0.875, x + s * 0.008, 0.012, ar * 0.52, ar * 0.6),
        ]
        if f.get('sleeve', 'short') == 'long':
            b.loft([grow(r, 1.08) for r in arm_rings[:-1]] + [(0.88, x + s * 0.008, 0.012, ar * 0.72, ar * 0.8)], 8, L(arm) + TOP)
        else:
            b.loft(arm_rings[:3] + [(1.22, x + s * 0.005, 0, ar * 1.1, ar * 1.15)], 8, L(arm) + TOP)
            b.loft([(1.235, x + s * 0.005, 0, ar * 0.98, ar * 1.03)] + arm_rings[4:], 8, L(arm) + SKIN, cap_top=False)
        # A hand: palm and fingers in one, the thumb forward of it.
        hx = x + s * 0.008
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
    co = np.zeros(len(mesh.vertices) * 3, np.float32); mesh.vertices.foreach_get('co', co); co = co.reshape(-1, 3)
    vi = np.zeros(n, np.int32); mesh.loops.foreach_get('vertex_index', vi)
    nrm = np.zeros(n * 3, np.float32); mesh.corner_normals.foreach_get('vector', nrm); nrm = nrm.reshape(-1, 3)
    codes = np.zeros(len(mesh.polygons), np.int32); mesh.attributes['code'].data.foreach_get('value', codes)
    per = np.repeat(codes, 3)
    pos = co[vi]
    P = np.stack([pos[:, 0], pos[:, 2], -pos[:, 1]], 1)
    N = np.stack([nrm[:, 0], nrm[:, 2], -nrm[:, 1]], 1)
    rows = np.concatenate([np.round(P, 4), np.round(N, 2), per[:, None]], 1)
    uniq, inverse = np.unique(rows, axis=0, return_inverse=True)
    return {
        'position': uniq[:, 0:3].astype(np.float32),
        'normal': np.clip(np.round(uniq[:, 3:6] * 127), -127, 127).astype(np.int8),
        'part': (uniq[:, 6].astype(np.int32) % 4).astype(np.uint8),
        'limb': (uniq[:, 6].astype(np.int32) // 4).astype(np.uint8),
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
    with open(os.path.join(OUT, 'people3.bin'), 'wb') as fh:
        fh.write(bytes(blob))
    with open(os.path.join(OUT, 'people3.json'), 'w') as fh:
        json.dump({
            'figures': listing, 'parts': ['top', 'trousers', 'skin', 'hair, shoes and eyes'], 'limbs': ['none', 'left leg', 'right leg', 'left arm', 'right arm'],
            'joints': JOINTS, 'pivots': {'legs': JOINTS['hip'], 'arms': JOINTS['shoulder']}, 'faces': '+z',
            'notes': 'Rest pose: limbs straight down, joints on z = 0. Draw each figure at its scale. armX is per figure. A skirt or a coat (its hem height given) is limb 0; legs in trousers go on under a coat.',
        }, fh, separators=(',', ':'))
    return listing


if __name__ == '__main__':
    make_people3()
    print('people3 done', OUT, flush=True)
