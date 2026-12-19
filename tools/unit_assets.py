# The KSS's heavy units and the air units for Need for Kassie, made in Blender, for public/units3d.js.
#
#   blender -b --factory-startup -P tools/unit_assets.py -- [--out DIR] [--only NAME]
#
# Output (default public/assets/): unit-props.bin/json, in the layout of barrier-props, plus the uv of
# every vertex. The json also carries, for each vehicle, where its wheels, lamps and rotors go, and the
# cells of the lettering atlas units3d.js paints.
#
# What they are (all invented designs, no real vehicle, livery or unit copied):
#   tactical   KSS Tactical: a heavy navy four-by-four with a push bar, a white roof and a light bar.
#              5.3 x 2.1 m (roam.js UNIT_BODY tactical: half width 1.05, half length 2.65).
#   rhino      KSS Rhino: a mine-protected four-by-four, a V hull under a tall white body with small
#              thick windows, wire-guarded lamps and a brush guard. 6.4 x 2.6 m (1.3, 3.2).
#   ndlovu     Task Force Ndlovu: an olive six-wheeled armoured carrier with a sloped glacis, vision
#              blocks, hatches, stowage and whip aerials. No weapons. 6.6 x 2.6 m (1.3, 3.3).
#   heli-kss   The KSS air unit: a light single-engine helicopter on skids, white over navy with a
#              yellow line, a searchlight and a camera ball. Main rotor 10.6 m.
#   heli-army  Task Force Ndlovu's helicopter: a bigger olive twin-engine one on wheels, with sliding
#              doors and a searchlight. Main rotor 14 m.
#   cashvan    The invented Kluis Cash Carriers' armoured van (holdups.js): a bottle-green armoured box on a
#              semi-bonneted cab, a brass band, a vault-door badge, small thick windows, a kerb-side door,
#              an amber roof beacon. Not police: no blue lamps. 6.2 x 2.2 m (holdups.js van; hw 1.1, hl 3.1).
# Each rotor and wheel is its own prop, so units3d.js can spin and steer it.
#
# Axes here: x right, y forward (the nose), z up; the export turns them to the game's (nose -z, y up).
# Vehicles stand on z = 0 with the middle of the footprint at the origin; a helicopter's origin is the
# middle of its cabin (the old box model's), and the json gives how far below that its gear reaches.
#
# Face kinds (paint alpha), read by units3d.js:
#   0 TRIM   matt: tyres, guards, rubber, steel
#   1 PAINT  the livery, under a clear coat
#   2 GLASS  windows (thick and dark on the armoured ones)
#   3 DECAL  lettering, from the atlas cell its uv points into
#   4 LAMP   a lamp, lit by units3d.js; its uv.x is the lamp's number (LAMPS below)
import bpy, bmesh, sys, os, math, json
import numpy as np
from mathutils import Vector, Matrix

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import neon_assets as na
from neon_assets import Prop, turn_x, turn_y, turn_z

TRIM, PAINT, GLASS, DECAL, LAMP = 0, 1, 2, 3, 4
LAMPS = ['headL', 'headR', 'tailL', 'tailR', 'blueL', 'blueR', 'indL', 'indR', 'beacon', 'navRed', 'navGreen', 'strobe', 'search', 'spot']
L = {name: i for i, name in enumerate(LAMPS)}

C = na.srgb
WHITE = C('#e1e6ec')
NAVY = C('#132e5f')
YELLOW = C('#ffd239')
BLACK = C('#16181b')
RUBBER = C('#1b1c1e')
STEEL = C('#5d636b')
GUN = C('#2c3035')
UNDER = C('#2a2c2f')
GLASS_C = C('#1a222b')
ARMOUR_GLASS = C('#202a24')
OLIVE = C('#4f5733')
OLIVE_DARK = C('#383f24')
OLIVE_LOW = C('#30351f')
CANVAS = C('#5e5a42')
TACT = C('#1e2d4c')
KLUIS_GREEN = C('#1c4034')
KLUIS_DARK = C('#132a22')
BRASS = C('#c39a43')
CREAM = C('#e8e1cc')
CHROME_C = C('#c8ced6')
LENS = C('#d8dde2')
RED_L, AMBER_L, BLUE_L, WHITE_L = C('#b0121c'), C('#c77812'), C('#1d4fd0'), C('#f4f1e6')

# The lettering atlas, 1024 x 256 px (units3d.js paints it). Pixel rects [x, y, w, h], y down.
CELLS = {
    'kss': [0, 0, 256, 128], 'air': [256, 0, 512, 128], 'emblem': [768, 0, 128, 128],
    'army': [0, 128, 256, 128], 'rhino': [256, 128, 256, 64], 'tactical': [256, 192, 256, 64],
    'ndlovu': [512, 128, 256, 64], 'unit': [512, 192, 256, 64], 'reg': [768, 128, 256, 64],
    'plate': [768, 192, 256, 64], 'armyplate': [0, 256, 256, 64],
    'kluis': [256, 256, 512, 128], 'vault': [768, 256, 128, 128], 'kcc': [0, 320, 256, 64],
    'gpplate': [0, 384, 256, 64], 'keepback': [256, 384, 512, 64],
}
ATLAS = (1024, 512)


def cell_uv(name, tu, tv):
    x, y, w, h = CELLS[name]
    # three.js flips canvas textures: v = 0 is the bottom row of the canvas.
    return ((x + tu * w) / ATLAS[0], 1 - (y + (1 - tv) * h) / ATLAS[1])


# ---- building blocks ----------------------------------------------------------------------------
def merge(p, part):
    bmesh.ops.recalc_face_normals(part, faces=part.faces)
    tmp = bpy.data.meshes.new('part')
    part.to_mesh(tmp)
    part.free()
    p.bm.from_mesh(tmp)
    bpy.data.meshes.remove(tmp)


def lamp_uv(lamp):
    return lambda co: (L[lamp] + 0.5, 0.5)


def box(p, size, at, colour, kind=TRIM, bevel=0.0, turn=None, lamp=None):
    part = bmesh.new()
    bmesh.ops.create_cube(part, size=1, matrix=Matrix.Diagonal((*size, 1)))
    if bevel:
        bmesh.ops.bevel(part, geom=part.edges[:], offset=bevel, segments=1, affect='EDGES', profile=0.5)
    m = Matrix.Translation(at)
    if turn is not None:
        m = m @ turn
    p.take(part, colour, LAMP if lamp else kind, m, lamp_uv(lamp) if lamp else None)


def cyl(p, at, r, depth, colour, kind=TRIM, sides=12, axis='y', r2=None, lamp=None, caps=True):
    part = bmesh.new()
    bmesh.ops.create_cone(part, cap_ends=caps, segments=sides, radius1=r, radius2=r if r2 is None else r2, depth=depth)
    turn = {'z': Matrix.Identity(4), 'y': turn_x(-90), 'x': turn_y(90)}[axis] if isinstance(axis, str) else axis
    p.take(part, colour, LAMP if lamp else kind, Matrix.Translation(at) @ turn, lamp_uv(lamp) if lamp else None)


def rod(p, a, b, r, colour, sides=6):
    p.rod(a, b, r, colour, TRIM, sides=sides)


def ball(p, at, r, colour, kind=TRIM, segs=12, rings=8):
    part = bmesh.new()
    bmesh.ops.create_uvsphere(part, u_segments=segs, v_segments=rings, radius=r)
    p.take(part, colour, kind, Matrix.Translation(at))


def quad(p, corners, colour, kind=TRIM, uvs=None, outward=None, lamp=None):
    # One face. With outward given, the corners are put in the order that faces it.
    corners = [Vector(c) for c in corners]
    if lamp:
        kind, uvs = LAMP, [(L[lamp] + 0.5, 0.5)] * len(corners)
    if outward is not None:
        n = (corners[1] - corners[0]).cross(corners[2] - corners[0])
        if n.dot(Vector(outward)) < 0:
            corners = corners[::-1]
            uvs = uvs[::-1] if uvs else None
    p.quad([tuple(c) for c in corners], colour, kind, uvs)


def prism(p, poly, x0, x1, colour, kind=TRIM):
    # A flat plate: the outline poly [(y, z), ...] in the side view, from x0 to x1.
    part = bmesh.new()
    a = [part.verts.new((x0, y, z)) for y, z in poly]
    b = [part.verts.new((x1, y, z)) for y, z in poly]
    part.faces.new(a)
    part.faces.new(b[::-1])
    for i in range(len(poly)):
        j = (i + 1) % len(poly)
        part.faces.new((a[i], a[j], b[j], b[i]))
    p.take(part, colour, kind)


def fin(p, poly, x0, x1, colour, kind=TRIM):
    # Like prism, but the outline is [(x, y), ...] in the plan view, from z0 = x0 to z1 = x1.
    part = bmesh.new()
    a = [part.verts.new((x, y, x0)) for x, y in poly]
    b = [part.verts.new((x, y, x1)) for x, y in poly]
    part.faces.new(a)
    part.faces.new(b[::-1])
    for i in range(len(poly)):
        j = (i + 1) % len(poly)
        part.faces.new((a[i], a[j], b[j], b[i]))
    p.take(part, colour, kind)


def ring(half):
    # A half profile from the bottom middle (x = 0) round one side to the top middle, mirrored.
    return list(half) + [(-x, z) for x, z in reversed(half[1:-1])]


def soften(half, r, steps):
    # Round every inner corner of a half profile: each becomes steps + 1 points on a curve that
    # leaves the corner r along both edges (less on a short edge). The ends stay on the middle line.
    out = [half[0]]
    for j in range(1, len(half) - 1):
        P, A, B = Vector(half[j]), Vector(half[j - 1]), Vector(half[j + 1])
        ra = min(r, 0.42 * (A - P).length)
        rb = min(r, 0.42 * (B - P).length)
        a = P + (A - P).normalized() * ra if ra > 1e-6 else P.copy()
        b = P + (B - P).normalized() * rb if rb > 1e-6 else P.copy()
        for t in range(steps + 1):
            u = t / steps
            q = a * (1 - u) ** 2 + P * 2 * u * (1 - u) + b * u * u
            out.append((q.x, q.y))
    out.append(half[-1])
    return out


class Hull:
    # A body lofted through cross-sections [(y, half profile)], rear to front, each with as many
    # points. style(i, k, side) gives (colour, kind) of the strip k (0 at the bottom) between
    # sections i and i + 1, on the side 1 (right) or -1 (left); i = -1 or the last for the end caps.
    # soft rounds the corners between strips (see soften); k still counts the strips as given, and
    # a rounded corner takes the paint of the strip below it, or of the one above if that is trim.
    def __init__(self, sections, soft=0.0, steps=2):
        self.steps = steps if soft > 0 else 0
        self.s = [(y, soften(half, soft, steps)) for y, half in sections] if soft > 0 else sections
        self.n = len(self.s[0][1])

    def K(self, k):
        # The strip given as k, among the softened ones.
        return k * (self.steps + 1)

    def build(self, p, style, caps=(True, True)):
        part = bmesh.new()
        col, uvl, kl = Prop.layers(part)
        rings = [[part.verts.new((x, y, z)) for x, z in ring(half)] for y, half in self.s]
        m, n = len(rings[0]), self.n

        def paint(f, c, kind):
            f[kl] = kind
            for l in f.loops:
                l[col] = (*c, 1)
                l[uvl].uv = (-1, -1)
        step = self.steps + 1

        def look(i, k, side):
            if k % step == 0:
                return style(i, k // step, side)
            j = (k - 1) // step + 1
            below, above = style(i, j - 1, side), style(i, j, side)
            return below if below[1] == PAINT or above[1] != PAINT else above
        for i in range(len(rings) - 1):
            a, b = rings[i], rings[i + 1]
            for j in range(m):
                jn = (j + 1) % m
                right = j < n - 1
                k = j if right else 2 * n - 3 - j
                paint(part.faces.new((a[j], a[jn], b[jn], b[j])), *look(i, k, 1 if right else -1))
        if caps[0]:
            paint(part.faces.new(rings[0][::-1]), *style(-1, -1, 0))
        if caps[1]:
            paint(part.faces.new(rings[-1]), *style(len(rings) - 1, -1, 0))
        merge(p, part)

    def corner(self, i, k, side):
        y, half = self.s[i]
        x, z = half[k]
        return Vector((side * x, y, z))

    def at(self, i, k, side, u, v, off=0.0):
        # The point u of the way from section i to i + 1 and v up the strip k, lifted off it by off.
        k = self.K(k)
        a, b = self.corner(i, k, side), self.corner(i, k + 1, side)
        c, d = self.corner(i + 1, k, side), self.corner(i + 1, k + 1, side)
        pt = a.lerp(c, u).lerp(b.lerp(d, u), v)
        du = (c - a).lerp(d - b, v)
        dv = (b - a).lerp(d - c, u)
        nrm = du.cross(dv)
        if nrm.length < 1e-9:
            nrm = Vector((side, 0, 0))
        nrm.normalize()
        zs = [z for _, z in self.s[i][1]]
        centre = Vector((0, pt.y, (min(zs) + max(zs)) / 2))
        if nrm.dot(pt - centre) < 0:
            nrm = -nrm
        return pt + nrm * off, nrm

    def rect(self, p, i, k, side, u0, u1, v0, v1, off, colour, kind=TRIM, cell=None, lamp=None):
        # A panel on one strip: a window, a band of livery, a decal (cell: the atlas cell, read the
        # right way round from outside on either side).
        pts = [self.at(i, k, side, u, v, off) for u, v in ((u0, v0), (u1, v0), (u1, v1), (u0, v1))]
        corners = [q for q, _ in pts]
        uvs = None
        if cell:
            tus = (0, 1, 1, 0) if side > 0 else (1, 0, 0, 1)
            uvs = [cell_uv(cell, tu, tv) for tu, tv in zip(tus, (0, 0, 1, 1))]
        quad(p, corners, colour, DECAL if cell else kind, uvs, outward=pts[0][1], lamp=lamp)


def side_decal(p, cell, side, y0, y1, z0, z1, x, colour=(1, 1, 1)):
    # Lettering on a flat upright face at x = side * x, read from outside.
    xs = side * x
    corners = [(xs, y0, z0), (xs, y1, z0), (xs, y1, z1), (xs, y0, z1)]
    tus = (0, 1, 1, 0) if side > 0 else (1, 0, 0, 1)
    uvs = [cell_uv(cell, tu, tv) for tu, tv in zip(tus, (0, 0, 1, 1))]
    quad(p, corners, colour, DECAL, uvs, outward=(side, 0, 0))


def flank_decal(p, cell, side, y0, y1, h, _, w0, w1, z0, z1, colour=(1, 1, 1)):
    # Lettering just off a tapering boom: the panel leans in with it, h tall about its middle.
    corners = [(side * (w0 / 2 + 0.008), y0, z0 - h / 2), (side * (w1 / 2 + 0.008), y1, z1 - h / 2),
               (side * (w1 / 2 + 0.008), y1, z1 + h / 2), (side * (w0 / 2 + 0.008), y0, z0 + h / 2)]
    tus = (0, 1, 1, 0) if side > 0 else (1, 0, 0, 1)
    uvs = [cell_uv(cell, tu, tv) for tu, tv in zip(tus, (0, 0, 1, 1))]
    quad(p, corners, colour, DECAL, uvs, outward=(side, 0, 0))


def hull_w(secs, y):
    # The width of a helicopter's sections [(y, w, h, zc)] at y, by straight lines between them.
    return _hull_at(secs, y, 1)


def hull_zc(secs, y):
    return _hull_at(secs, y, 3)


def _hull_at(secs, y, field):
    s = sorted(secs)
    for a, b in zip(s, s[1:]):
        if a[0] <= y <= b[0]:
            t = (y - a[0]) / (b[0] - a[0])
            return a[field] + (b[field] - a[field]) * t
    return s[0][field] if y < s[0][0] else s[-1][field]


def end_decal(p, cell, end, x0, x1, z0, z1, y, colour=(1, 1, 1)):
    # Lettering on a flat face across the vehicle at y, front (end 1) or back (end -1).
    corners = [(x0, y, z0), (x1, y, z0), (x1, y, z1), (x0, y, z1)]
    tus = (1, 0, 0, 1) if end > 0 else (0, 1, 1, 0)
    uvs = [cell_uv(cell, tu, tv) for tu, tv in zip(tus, (0, 0, 1, 1))]
    quad(p, corners, colour, DECAL, uvs, outward=(0, end, 0))


def lathe(p, profile, sides, colour_of, at=(0, 0, 0), notch=None, caps=True):
    # A solid of revolution about x: profile [(x, r)], outer face at +x. colour_of(j) gives
    # (colour, kind) of the band j. notch(j, s) may push a ring's radius in on segment s (tread).
    part = bmesh.new()
    col, uvl, kl = Prop.layers(part)
    rings = []
    for j, (x, r) in enumerate(profile):
        row = []
        for s in range(sides):
            a = 2 * math.pi * s / sides
            rr = r - (notch(j, s) if notch else 0)
            row.append(part.verts.new((x + at[0], at[1] + rr * math.cos(a), at[2] + rr * math.sin(a))))
        rings.append(row)
    for j in range(len(rings) - 1):
        c, kind = colour_of(j)
        for s in range(sides):
            t = (s + 1) % sides
            a, b = rings[j], rings[j + 1]
            if (a[s].co - b[s].co).length < 1e-6 and (a[t].co - b[t].co).length < 1e-6:
                continue
            f = part.faces.new((a[s], a[t], b[t], b[s]))
            f[kl] = kind
            for l in f.loops:
                l[col] = (*c, 1)
                l[uvl].uv = (-1, -1)
    # Close the ends with fans to the axis.
    for j, sign in ((0, 1), (len(rings) - 1, -1)):
        if caps and profile[j][1] > 1e-4:
            centre = part.verts.new((profile[j][0] + at[0], at[1], at[2]))
            c, kind = colour_of(max(0, j - 1))
            for s in range(sides):
                t = (s + 1) % sides
                f = part.faces.new((centre, rings[j][s], rings[j][t]) if sign > 0 else (centre, rings[j][t], rings[j][s]))
                f[kl] = kind
                for l in f.loops:
                    l[col] = (*c, 1)
                    l[uvl].uv = (-1, -1)
    merge(p, part)


def lamp_pod(p, at, r, lamp, facing=1, rim=BLACK, depth=0.06):
    # A round lamp as it is built, facing along y: a housing, a chrome bowl, and the lens that lights.
    x, y, z = at
    cyl(p, (x, y - facing * depth / 2, z), r * 1.22, depth, rim, sides=16)
    cyl(p, (x, y + facing * 0.004, z), r * 1.02, 0.012, CHROME_C, sides=16)
    cyl(p, (x, y + facing * 0.012, z), r * 0.62, 0.012, LENS, sides=12, lamp=lamp)


def bolt_row(p, a, b, n, colour=GUN, size=0.03):
    # n bolt heads evenly from a to b (both included).
    a, b = Vector(a), Vector(b)
    for t in range(n):
        q = a.lerp(b, t / max(1, n - 1))
        box(p, (size, size, size), tuple(q), colour)


def jerrycan(p, at, colour, across=False):
    # A jerrycan standing upright, its handles on top (0.17 x 0.34 x 0.47 m), in a bracket strap.
    # Its broad face looks sideways, or with across, fore and aft (on a vehicle's back).
    x, y, z = at
    w, d = (0.34, 0.17) if across else (0.17, 0.34)
    box(p, (w, d, 0.44), (x, y, z), colour, PAINT, bevel=0.02)
    for t in (-0.09, 0.0, 0.09):
        box(p, (0.03, 0.04, 0.05) if across else (0.04, 0.03, 0.05), (x + t, y, z + 0.24) if across else (x, y + t, z + 0.24), colour, PAINT)
    box(p, (w + 0.02, d + 0.02, 0.03), (x, y, z - 0.08), GUN)


def oval(w, h, zc, n=13, e=2.6):
    # A rounded section: half profile from the bottom middle to the top middle.
    out = []
    for i in range(n):
        a = -math.pi / 2 + math.pi * i / (n - 1)
        c, s = math.cos(a), math.sin(a)
        x = w / 2 * (abs(c) ** (2 / e))
        z = zc + h / 2 * math.copysign(abs(s) ** (2 / e), s)
        out.append((0.0 if i in (0, n - 1) else x, z))
    return out


# ---- wheels -------------------------------------------------------------------------------------
def make_wheel(name, r, width, rim_r, tread=True, beadlock=False, colour=STEEL):
    # Outer face towards +x, centred on the origin.
    p = Prop(name, 'free')
    w = width / 2
    sh = min(0.06, r * 0.12)
    prof = [(-w + 0.02, rim_r * 0.9), (-w, rim_r + 0.02), (-w, r - sh), (-w + sh * 0.6, r - sh * 0.2), (-w + sh, r),
            (w - sh, r), (w - sh * 0.6, r - sh * 0.2), (w, r - sh), (w, rim_r + 0.02), (w - 0.02, rim_r * 0.92)]
    sides = 40

    def notch(j, s):
        # Chunky blocks: every other pair of segments sits lower on the crown and shoulders.
        if not tread or j not in (3, 4, 5, 6):
            return 0
        return 0.022 if (s // 1) % 2 == 0 else 0
    lathe(p, prof, sides, lambda j: (RUBBER, TRIM), notch=notch, caps=False)
    # The rim: a dished steel disc with a hub and its nuts.
    disc = [(w - 0.03, rim_r * 0.92), (w - 0.05, rim_r * 0.55), (w - 0.03, rim_r * 0.42), (w - 0.0, rim_r * 0.3), (w + 0.03, rim_r * 0.18), (w + 0.04, 0.0)]
    lathe(p, disc, 20, lambda j: (colour if j < 2 else GUN, TRIM), caps=False)
    inner = [(-w + 0.02, 0.0), (-w + 0.02, rim_r * 0.9)]
    lathe(p, inner, 16, lambda j: (UNDER, TRIM))
    for k in range(8 if beadlock else 6):
        a = 2 * math.pi * k / (8 if beadlock else 6)
        rr = rim_r * (0.84 if beadlock else 0.24)
        box(p, (0.03, 0.045, 0.045), (w - (0.03 if beadlock else -0.02), rr * math.cos(a), rr * math.sin(a)), GUN)
    if beadlock:
        lathe(p, [(w - 0.02, rim_r * 0.96), (w - 0.01, rim_r * 0.96), (w - 0.01, rim_r * 0.74), (w - 0.02, rim_r * 0.74)], 24, lambda j: (colour, TRIM), caps=False)
    return p


# ---- KSS Tactical -------------------------------------------------------------------------------
def tactical():
    p = Prop('tactical', 'floor')
    mid = [(0, 0.44), (0.86, 0.44), (0.93, 0.52), (0.95, 0.93), (0.94, 1.19), (0.83, 1.86), (0, 1.9)]
    S = [
        (-2.63, [(0, 0.52), (0.84, 0.52), (0.9, 0.57), (0.93, 0.9), (0.92, 1.17), (0.81, 1.82), (0, 1.86)]),
        (-2.5, mid),
        (0.55, mid),
        (1.38, [(0, 0.44), (0.86, 0.44), (0.93, 0.52), (0.95, 0.93), (0.94, 1.19), (0.91, 1.22), (0, 1.24)]),
        (2.48, [(0, 0.46), (0.84, 0.46), (0.91, 0.53), (0.93, 0.89), (0.92, 1.11), (0.86, 1.14), (0, 1.16)]),
        (2.62, [(0, 0.52), (0.8, 0.52), (0.86, 0.57), (0.88, 0.86), (0.87, 1.05), (0.8, 1.08), (0, 1.1)]),
    ]
    hull = Hull(S, soft=0.075)

    def style(i, k, side):
        if k < 0:
            return (TACT, PAINT)
        if k <= 1:
            return (UNDER, TRIM)
        if k == 4 and i in (1, 2):
            return (GLASS_C, GLASS)
        if k == 5 and i == 2:
            return (GLASS_C, GLASS)
        if k == 5 and i in (0, 1):
            return (WHITE, PAINT)
        return (TACT, PAINT)
    hull.build(p, style)
    # Pillars over the side glass: B and C, and a dark A.
    for side in (1, -1):
        for u0, u1 in ((0.0, 0.05), (0.36, 0.41), (0.66, 0.71)):
            hull.rect(p, 1, 4, side, u0, u1, 0.0, 1.0, 0.006, BLACK)
        hull.rect(p, 2, 4, side, 0.0, 1.0, 0.86, 1.0, 0.006, TACT, PAINT)
        # A yellow line and the lettering on the doors.
        hull.rect(p, 1, 3, side, 0.0, 1.0, 0.05, 0.17, 0.004, YELLOW, PAINT)
        hull.rect(p, 2, 3, side, 0.0, 1.0, 0.05, 0.17, 0.004, YELLOW, PAINT)
        hull.rect(p, 1, 2, side, 0.42, 0.68, 0.2, 0.8, 0.006, (1, 1, 1), cell='tactical')
        hull.rect(p, 1, 2, side, 0.73, 0.97, 0.05, 0.95, 0.006, (1, 1, 1), cell='kss')
        # Door seams and handles.
        for u in (0.40, 0.70):
            hull.rect(p, 1, 3, side, u, u + 0.004, 0.0, 1.0, 0.003, BLACK)
            hull.rect(p, 1, 2, side, u, u + 0.004, 0.0, 1.0, 0.003, BLACK)
        for y in (-0.55, 0.42):
            box(p, (0.03, 0.18, 0.035), (side * 0.955, y, 1.06), BLACK, bevel=0.01)
            box(p, (0.012, 0.05, 0.02), (side * 0.972, y + 0.05, 1.04), GUN)
        # The bonnet's shut lines, the wing's vent and the fuel flap.
        hull.rect(p, 3, 5, side, 0.02, 0.98, 0.07, 0.078, 0.003, BLACK)
        for dz in (0.0, 0.035, 0.07):
            hull.rect(p, 3, 3, side, 0.18, 0.42, 0.28 + dz * 2.2, 0.32 + dz * 2.2, 0.004, BLACK)
        if side < 0:
            hull.rect(p, 1, 3, side, 0.08, 0.16, 0.35, 0.75, 0.004, BLACK)
            hull.rect(p, 1, 3, side, 0.086, 0.154, 0.38, 0.72, 0.006, TACT, PAINT)
        # Wheel flares round each wheel, a side step and a mirror.
        for ya in (1.7, -1.6):
            # A mud flap behind the wheel.
            box(p, (0.3, 0.015, 0.2), (side * 0.8, ya - 0.56, 0.42), RUBBER)
            for k in range(10):
                a0, a1 = math.pi * k / 10, math.pi * (k + 1) / 10
                pa = (ya + 0.5 * math.cos(a0), 0.4 + 0.5 * math.sin(a0))
                pb = (ya + 0.5 * math.cos(a1), 0.4 + 0.5 * math.sin(a1))
                qa = (ya + 0.58 * math.cos(a0), 0.4 + 0.58 * math.sin(a0))
                qb = (ya + 0.58 * math.cos(a1), 0.4 + 0.58 * math.sin(a1))
                prism(p, [pa, qa, qb, pb], side * 0.93, side * 1.06, BLACK)
            # The dark well behind the tyre.
            quad(p, [(side * 0.935, ya - 0.48, 0.42), (side * 0.935, ya + 0.48, 0.42), (side * 0.935, ya + 0.48, 0.88), (side * 0.935, ya - 0.48, 0.88)], UNDER, outward=(side, 0, 0))
        # A side step with a ribbed tread, on two hangers.
        box(p, (0.16, 2.0, 0.05), (side * 1.0, -0.35, 0.44), BLACK, bevel=0.012)
        for k in range(12):
            box(p, (0.12, 0.025, 0.012), (side * 1.0, -1.25 + k * 0.165, 0.47), GUN)
        for y in (-1.2, 0.5):
            box(p, (0.05, 0.05, 0.12), (side * 0.95, y, 0.49), BLACK)
        # A towing mirror on two arms: a deep housing with its glass set in the back.
        rod(p, (side * 0.92, 0.75, 1.2), (side * 1.02, 0.82, 1.24), 0.015, BLACK)
        rod(p, (side * 0.92, 0.78, 1.32), (side * 1.02, 0.84, 1.34), 0.012, BLACK)
        box(p, (0.08, 0.17, 0.2), (side * 1.05, 0.85, 1.29), BLACK, bevel=0.03)
        box(p, (0.06, 0.01, 0.16), (side * 1.05, 0.762, 1.29), GLASS_C, GLASS)
        # Lamps: twin round headlamps in a housing, indicators, fog lamps in the bumper, and the
        # tail lamps up the rear corners with a reverse lamp under each.
        box(p, (0.34, 0.05, 0.17), (side * 0.66, 2.615, 0.95), BLACK, bevel=0.015)
        for dx in (-0.085, 0.085):
            lamp_pod(p, (side * 0.66 + dx, 2.64, 0.95), 0.058, 'headR' if side > 0 else 'headL')
        box(p, (0.1, 0.04, 0.05), (side * 0.78, 2.6, 0.8), AMBER_L, lamp='indR' if side > 0 else 'indL')
        lamp_pod(p, (side * 0.7, 2.7, 0.56), 0.045, 'headR' if side > 0 else 'headL', depth=0.04)
        box(p, (0.11, 0.04, 0.36), (side * 0.85, -2.635, 1.0), BLACK)
        box(p, (0.09, 0.03, 0.22), (side * 0.85, -2.645, 1.06), RED_L, lamp='tailR' if side > 0 else 'tailL')
        box(p, (0.09, 0.03, 0.06), (side * 0.85, -2.645, 0.9), WHITE_L)
        box(p, (0.08, 0.03, 0.08), (side * 0.85, -2.64, 0.76), AMBER_L, lamp='indR' if side > 0 else 'indL')
        # Tow hooks under the bumper.
        box(p, (0.06, 0.12, 0.06), (side * 0.55, 2.7, 0.43), GUN)
    # Grille: a frame with five slats and the blue strobes behind it; bumper and push bar.
    box(p, (0.95, 0.04, 0.24), (0, 2.6, 0.9), BLACK)
    box(p, (0.97, 0.05, 0.02), (0, 2.63, 1.02), GUN)
    box(p, (0.97, 0.05, 0.02), (0, 2.63, 0.78), GUN)
    for k in range(5):
        box(p, (0.92, 0.03, 0.018), (0, 2.63, 0.81 + k * 0.042), GUN)
    for side in (1, -1):
        box(p, (0.1, 0.03, 0.04), (side * 0.3, 2.645, 0.93), BLUE_L, lamp='blueR' if side > 0 else 'blueL')
    box(p, (1.82, 0.14, 0.22), (0, 2.62, 0.56), BLACK, bevel=0.03)
    box(p, (1.2, 0.03, 0.05), (0, 2.695, 0.47), GUN)
    for x in (-0.48, 0.48):
        rod(p, (x, 2.66, 0.48), (x, 2.73, 0.98), 0.03, BLACK)
    for z in (0.62, 0.95):
        rod(p, (-0.48, 2.73 - (0.98 - z) * 0.07 / 0.5, z), (0.48, 2.73 - (0.98 - z) * 0.07 / 0.5, z), 0.028, BLACK)
    box(p, (1.0, 0.04, 0.09), (0, 2.71, 0.79), GUN)
    # Number plates.
    end_decal(p, 'plate', 1, -0.26, 0.26, 0.6, 0.71, 2.705)
    end_decal(p, 'plate', -1, -0.26, 0.26, 0.62, 0.73, -2.645)
    # Rear: a window, the tailgate seam, a bumper and blue lamps in the glass.
    quad(p, [(-0.7, -2.635, 1.24), (0.7, -2.635, 1.24), (0.66, -2.635, 1.72), (-0.66, -2.635, 1.72)], GLASS_C, GLASS, outward=(0, -1, 0))
    for side in (1, -1):
        box(p, (0.12, 0.02, 0.035), (side * 0.45, -2.64, 1.69), BLUE_L, lamp='blueR' if side > 0 else 'blueL')
    box(p, (1.8, 0.14, 0.2), (0, -2.64, 0.57), BLACK, bevel=0.03)
    end_decal(p, 'kss', -1, -0.4, 0.0, 0.95, 1.15, -2.636)
    end_decal(p, 'tactical', -1, 0.04, 0.56, 0.98, 1.12, -2.636)
    # Roof: a light bar, rails and an aerial.
    box(p, (1.36, 0.28, 0.09), (0, 0.2, 1.95), BLACK, bevel=0.02)
    for side in (1, -1):
        box(p, (0.5, 0.24, 0.07), (side * 0.38, 0.2, 2.0), BLUE_L, lamp='blueR' if side > 0 else 'blueL')
    box(p, (0.2, 0.24, 0.07), (0, 0.2, 2.0), LENS, lamp='spot')
    for side in (1, -1):
        rod(p, (side * 0.7, -2.2, 1.95), (side * 0.7, 0.0, 1.95), 0.02, BLACK)
        for y in (-2.2, -1.1, 0.0):
            box(p, (0.04, 0.04, 0.07), (side * 0.7, y, 1.92), BLACK)
    for y in (-2.2, -1.5, -0.8):
        rod(p, (-0.7, y, 1.97), (0.7, y, 1.97), 0.016, BLACK)
    rod(p, (0.4, -1.9, 1.9), (0.42, -2.0, 2.6), 0.006, BLACK, sides=4)
    # A wiper on the rear window and a tow ball.
    rod(p, (0.0, -2.645, 1.3), (-0.5, -2.645, 1.42), 0.008, BLACK, sides=4)
    rod(p, (0.0, -2.7, 0.5), (0.0, -2.82, 0.5), 0.025, GUN)
    ball(p, (0.0, -2.84, 0.55), 0.04, CHROME_C, segs=8, rings=6)
    # Axles under the body.
    for ya in (1.7, -1.6):
        rod(p, (-0.78, ya, 0.4), (0.78, ya, 0.4), 0.05, UNDER)
    return p


# ---- KSS Rhino ----------------------------------------------------------------------------------
def rhino():
    p = Prop('rhino', 'floor')
    mid = [(0, 0.62), (0.62, 0.92), (1.22, 1.24), (1.28, 1.3), (1.28, 2.06), (1.06, 2.74), (0, 2.8)]
    S = [
        (-3.0, [(0, 0.72), (0.6, 0.98), (1.18, 1.26), (1.24, 1.32), (1.24, 2.04), (1.03, 2.7), (0, 2.76)]),
        (-2.88, mid),
        (0.75, mid),
        (1.4, [(0, 0.62), (0.62, 0.92), (1.22, 1.24), (1.27, 1.3), (1.27, 2.04), (1.04, 2.62), (0, 2.66)]),
        (1.95, [(0, 0.66), (0.6, 0.9), (1.05, 1.2), (1.08, 1.28), (1.08, 1.86), (0.98, 1.92), (0, 1.95)]),
        (2.95, [(0, 0.68), (0.58, 0.86), (1.0, 1.12), (1.04, 1.2), (1.04, 1.66), (0.94, 1.74), (0, 1.77)]),
        (3.12, [(0, 0.72), (0.55, 0.88), (0.95, 1.12), (0.99, 1.2), (0.99, 1.6), (0.9, 1.68), (0, 1.7)]),
    ]
    hull = Hull(S, soft=0.06)

    def style(i, k, side):
        if k < 0:
            return (WHITE, PAINT) if i < 0 else (BLACK, TRIM)
        if k <= 2:
            return (UNDER, TRIM)
        if i == 3 and k == 5:
            return (ARMOUR_GLASS, GLASS)
        if i == 3 and k == 4:
            return (NAVY, PAINT)
        return (WHITE, PAINT)
    hull.build(p, style)
    for side in (1, -1):
        # The navy band and its yellow line along the body, the lettering on it.
        for i in (1, 2):
            hull.rect(p, i, 3, side, 0.0, 1.0, 0.36, 0.84, 0.004, NAVY, PAINT)
            hull.rect(p, i, 3, side, 0.0, 1.0, 0.28, 0.35, 0.004, YELLOW, PAINT)
        hull.rect(p, 1, 3, side, 0.06, 0.235, 0.38, 0.82, 0.008, (1, 1, 1), cell='kss')
        hull.rect(p, 1, 3, side, 0.27, 0.52, 0.45, 0.76, 0.008, (1, 1, 1), cell='rhino')
        hull.rect(p, 1, 3, side, 0.7, 0.86, 0.04, 0.25, 0.008, (1, 1, 1), cell='unit')
        # Bolt rows where the armour plates meet: over the band and along the sill.
        for v in (0.94, 0.14):
            a, _ = hull.at(1, 3, side, 0.02, v, 0.012)
            b, _ = hull.at(1, 3, side, 0.98, v, 0.012)
            bolt_row(p, a, b, 15)
        # Plate seams down the body.
        for u in (0.3, 0.56):
            hull.rect(p, 1, 3, side, u, u + 0.003, 0.88, 1.0, 0.005, GUN)
            hull.rect(p, 1, 4, side, u, u + 0.003, 0.0, 0.1, 0.005, GUN)
        # Small thick windows high in the sloped sides, in rubber frames, each behind a grille of
        # three bars; the cab's are bigger. Grab handles under them.
        for uc in (0.18, 0.42, 0.66):
            hull.rect(p, 1, 4, side, uc - 0.085, uc + 0.085, 0.16, 0.78, 0.006, BLACK)
            hull.rect(p, 1, 4, side, uc - 0.07, uc + 0.07, 0.22, 0.72, 0.012, ARMOUR_GLASS, GLASS)
            for du in (-0.04, 0.0, 0.04):
                a, _ = hull.at(1, 4, side, uc + du, 0.14, 0.035)
                b, _ = hull.at(1, 4, side, uc + du, 0.8, 0.035)
                rod(p, tuple(a), tuple(b), 0.009, GUN, sides=4)
            a, _ = hull.at(1, 3, side, uc - 0.05, 0.97, 0.04)
            b, _ = hull.at(1, 3, side, uc + 0.05, 0.97, 0.04)
            rod(p, tuple(a), tuple(b), 0.014, GUN)
        hull.rect(p, 2, 4, side, 0.08, 0.92, 0.1, 0.85, 0.006, BLACK)
        hull.rect(p, 2, 4, side, 0.13, 0.87, 0.16, 0.79, 0.012, ARMOUR_GLASS, GLASS)
        # The cab door: seams, hinges and a handle; steps under it.
        for u in (0.04, 0.95):
            hull.rect(p, 2, 3, side, u, u + 0.012, 0.0, 1.0, 0.009, BLACK)
        for z in (1.5, 1.9):
            box(p, (0.04, 0.12, 0.08), (side * 1.29, 0.82, z), GUN)
        box(p, (0.05, 0.2, 0.05), (side * 1.3, 1.25, 1.72), GUN)
        for z in (0.62, 0.98):
            box(p, (0.3, 0.42, 0.04), (side * 1.12, 1.05, z), GUN)
        rod(p, (side * 1.24, 0.82, 0.58), (side * 1.24, 0.82, 1.24), 0.025, GUN)
        rod(p, (side * 1.24, 1.28, 0.58), (side * 1.24, 1.28, 1.24), 0.025, GUN)
        # The front mudguard over the wheel and its flap; flaps behind the rear wheel.
        prism(p, [(1.38, 1.25), (2.0, 1.3), (2.72, 1.24), (2.85, 1.05), (2.76, 1.02), (2.65, 1.18), (2.0, 1.22), (1.45, 1.17)], side * 0.8, side * 1.29, UNDER)
        box(p, (0.42, 0.02, 0.36), (side * 1.02, 1.42, 0.98), RUBBER)
        box(p, (0.42, 0.02, 0.42), (side * 1.02, -2.4, 0.9), RUBBER)
        # Mirrors on arms, with a wide-angle mirror under each.
        rod(p, (side * 1.27, 1.6, 2.1), (side * 1.42, 1.7, 2.18), 0.02, GUN)
        rod(p, (side * 1.27, 1.6, 1.82), (side * 1.42, 1.7, 1.94), 0.02, GUN)
        box(p, (0.08, 0.2, 0.34), (side * 1.44, 1.72, 2.06), BLACK, bevel=0.03)
        box(p, (0.06, 0.01, 0.28), (side * 1.44, 1.615, 2.06), GLASS_C, GLASS)
        box(p, (0.07, 0.16, 0.14), (side * 1.44, 1.72, 1.8), BLACK, bevel=0.03)
        # Lamps in wire guards, indicators; tail lamps and blues at the back.
        cyl(p, (side * 0.68, 3.13, 1.42), 0.11, 0.05, LENS, sides=12, lamp='headR' if side > 0 else 'headL')
        cyl(p, (side * 0.68, 3.11, 1.42), 0.13, 0.04, GUN, sides=12)
        for dx in (-0.09, 0.0, 0.09):
            rod(p, (side * 0.68 + dx, 3.2, 1.28), (side * 0.68 + dx, 3.2, 1.56), 0.008, GUN, sides=4)
        rod(p, (side * 0.68 - 0.13, 3.2, 1.56), (side * 0.68 + 0.13, 3.2, 1.56), 0.008, GUN, sides=4)
        box(p, (0.1, 0.03, 0.06), (side * 0.9, 3.12, 1.25), AMBER_L, lamp='indR' if side > 0 else 'indL')
        box(p, (0.12, 0.03, 0.2), (side * 1.02, -3.015, 1.25), RED_L, lamp='tailR' if side > 0 else 'tailL')
        box(p, (0.12, 0.03, 0.08), (side * 1.02, -3.015, 1.05), AMBER_L, lamp='indR' if side > 0 else 'indL')
        box(p, (0.16, 0.04, 0.07), (side * 0.9, -3.02, 2.56), BLUE_L, lamp='blueR' if side > 0 else 'blueL')
    # The grille and the brush guard.
    box(p, (1.2, 0.04, 0.3), (0, 3.12, 1.42), BLACK)
    for x in (-0.45, -0.15, 0.15, 0.45):
        box(p, (0.04, 0.03, 0.28), (x, 3.14, 1.42), GUN)
    for x in (-0.86, -0.3, 0.3, 0.86):
        rod(p, (x, 3.24, 0.72), (x, 3.24, 1.66), 0.035, BLACK)
    for z in (1.0, 1.66):
        rod(p, (-0.86, 3.24, z), (0.86, 3.24, z), 0.035, BLACK)
    box(p, (2.1, 0.2, 0.26), (0, 3.14, 0.82), BLACK)
    for x in (-0.7, 0.7):
        box(p, (0.1, 0.12, 0.1), (x, 3.26, 0.7), GUN)
    end_decal(p, 'plate', 1, -0.26, 0.26, 0.86, 0.97, 3.245)
    # The rear: a door with a small window and a spare wheel, a step and the plate.
    quad(p, [(-0.62, -3.005, 1.1), (0.62, -3.005, 1.1), (0.62, -3.005, 2.52), (-0.62, -3.005, 2.52)], BLACK, outward=(0, -1, 0))
    quad(p, [(-0.58, -3.01, 1.14), (0.58, -3.01, 1.14), (0.58, -3.01, 2.48), (-0.58, -3.01, 2.48)], WHITE, PAINT, outward=(0, -1, 0))
    quad(p, [(-0.3, -3.015, 2.05), (0.3, -3.015, 2.05), (0.3, -3.015, 2.4), (-0.3, -3.015, 2.4)], ARMOUR_GLASS, GLASS, outward=(0, -1, 0))
    cyl(p, (0, -3.17, 1.58), 0.5, 0.28, RUBBER, sides=20)
    cyl(p, (0, -3.315, 1.58), 0.3, 0.02, STEEL, sides=16)
    box(p, (0.1, 0.1, 0.1), (0, -3.05, 1.58), GUN)
    box(p, (1.4, 0.26, 0.05), (0, -3.12, 0.72), GUN)
    for k in range(6):
        box(p, (1.3, 0.025, 0.012), (0, -3.22 + k * 0.042, 0.75), STEEL)
    box(p, (2.2, 0.16, 0.2), (0, -3.04, 0.95), BLACK)
    # The rear door's hinges and handle, jerrycans on the left, a ladder to the roof on the right.
    for z in (1.3, 2.3):
        box(p, (0.06, 0.05, 0.12), (-0.6, -3.03, z), GUN)
    box(p, (0.05, 0.05, 0.2), (0.5, -3.035, 1.7), GUN)
    for z in (1.45, 1.95):
        jerrycan(p, (-0.95, -3.1, z), BLACK, across=True)
    for x in (0.86, 1.14):
        rod(p, (x, -3.06, 1.1), (x, -3.06, 2.74), 0.02, GUN)
    for k in range(7):
        rod(p, (0.86, -3.06, 1.25 + k * 0.22), (1.14, -3.06, 1.25 + k * 0.22), 0.016, GUN)
    end_decal(p, 'plate', -1, -0.26, 0.26, 0.9, 1.0, -3.125)
    # Roof: the light bar, two hatches, rails and aerials.
    box(p, (1.5, 0.3, 0.1), (0, 1.05, 2.72), BLACK, bevel=0.02)
    for side in (1, -1):
        box(p, (0.55, 0.26, 0.08), (side * 0.42, 1.05, 2.78), BLUE_L, lamp='blueR' if side > 0 else 'blueL')
    box(p, (0.24, 0.26, 0.08), (0, 1.05, 2.78), LENS, lamp='spot')
    for y in (-1.9, -0.4):
        box(p, (0.78, 0.78, 0.07), (0, y, 2.83), WHITE, PAINT, bevel=0.02)
        box(p, (0.1, 0.18, 0.05), (0.3, y, 2.88), GUN)
    for side in (1, -1):
        rod(p, (side * 0.95, -2.7, 2.84), (side * 0.95, 0.5, 2.84), 0.022, GUN)
        for y in (-2.7, -1.1, 0.5):
            box(p, (0.04, 0.04, 0.08), (side * 0.95, y, 2.8), GUN)
    for x in (-0.8, 0.8):
        rod(p, (x, -2.75, 2.76), (x * 1.02, -2.85, 3.9), 0.007, BLACK, sides=4)
        cyl(p, (x, -2.75, 2.8), 0.04, 0.08, BLACK, sides=8, axis='z')
    # Underneath: axles and the drive line; a fuel tank on the left, the exhaust stack up the right
    # of the body behind the cab, with its heat shield and rain cap.
    for ya in (2.05, -1.75):
        rod(p, (-0.82, ya, 0.58), (0.82, ya, 0.58), 0.07, UNDER)
        box(p, (0.34, 0.3, 0.3), (0, ya, 0.6), UNDER)
    rod(p, (0, 1.9, 0.62), (0, -1.6, 0.62), 0.05, UNDER)
    cyl(p, (-1.0, -0.55, 0.98), 0.2, 1.1, GUN, sides=14)
    for y in (-0.9, -0.2):
        box(p, (0.44, 0.04, 0.03), (-1.0, y, 1.19), BLACK)
    rod(p, (1.38, 0.62, 1.15), (1.38, 0.62, 2.95), 0.055, GUN, sides=10)
    box(p, (0.04, 0.16, 0.7), (1.45, 0.62, 2.2), STEEL)
    for z in (1.5, 2.0):
        rod(p, (1.28, 0.62, z), (1.38, 0.62, z), 0.012, GUN)
    box(p, (0.14, 0.14, 0.02), (1.38, 0.62, 2.97), BLACK)
    return p


# ---- Task Force Ndlovu carrier ------------------------------------------------------------------
def ndlovu():
    p = Prop('ndlovu', 'floor')
    mid = [(0, 0.66), (0.7, 0.94), (1.24, 1.22), (1.3, 1.27), (1.3, 1.8), (1.02, 2.36), (0, 2.4)]
    S = [
        (-3.3, [(0, 0.74), (0.68, 1.0), (1.2, 1.24), (1.26, 1.29), (1.26, 1.78), (0.98, 2.32), (0, 2.36)]),
        (-3.18, mid),
        (1.7, mid),
        (2.6, [(0, 0.74), (0.66, 0.96), (1.2, 1.2), (1.26, 1.25), (1.26, 1.68), (1.0, 1.92), (0, 1.95)]),
        (3.3, [(0, 0.9), (0.6, 1.0), (1.1, 1.16), (1.16, 1.2), (1.16, 1.4), (0.96, 1.46), (0, 1.48)]),
    ]
    hull = Hull(S, soft=0.05)

    def style(i, k, side):
        if k < 0:
            return (OLIVE, PAINT)
        if k <= 1:
            return (OLIVE_LOW, TRIM)
        return (OLIVE, PAINT)
    hull.build(p, style)
    # Vision blocks for the driver and co-driver in the glacis, each under its armoured hood.
    for side in (1, -1):
        hull.rect(p, 2, 5, side, 0.04, 0.3, 0.18, 0.58, 0.006, BLACK)
        hull.rect(p, 2, 5, side, 0.07, 0.27, 0.22, 0.54, 0.012, ARMOUR_GLASS, GLASS)
        a, _ = hull.at(2, 5, side, 0.0, 0.38, 0.0)
        box(p, (0.5, 0.12, 0.06), (a.x, a.y + 0.02, a.z + 0.04), OLIVE_DARK, PAINT)
    for side in (1, -1):
        # Vision blocks down the sloped sides, a door outline, hinges and a handle.
        for uc in (0.2, 0.42, 0.62, 0.85):
            hull.rect(p, 1, 4, side, uc - 0.03, uc + 0.03, 0.3, 0.6, 0.006, BLACK)
            hull.rect(p, 1, 4, side, uc - 0.024, uc + 0.024, 0.34, 0.56, 0.01, ARMOUR_GLASS, GLASS)
        for u0, u1, v0, v1 in ((0.5, 0.505, 0.05, 1.0), (0.705, 0.71, 0.05, 1.0), (0.5, 0.71, 0.05, 0.065)):
            hull.rect(p, 1, 3, side, u0, u1, v0, v1, 0.006, BLACK)
        for z in (1.45, 1.7):
            box(p, (0.05, 0.1, 0.07), (side * 1.31, -0.66, z), OLIVE_DARK)
        box(p, (0.05, 0.18, 0.05), (side * 1.31, 0.4, 1.55), GUN)
        hull.rect(p, 1, 3, side, 0.08, 0.221, 0.15, 0.8, 0.008, (1, 1, 1), cell='army')
        hull.rect(p, 1, 3, side, 0.86, 0.946, 0.1, 0.9, 0.008, (1, 1, 1), cell='emblem')
        # Bolt rows along the top of the side plate and the foot of the sloped one; a plate seam.
        for k, v in ((3, 0.92), (4, 0.1)):
            a, _ = hull.at(1, k, side, 0.02, v, 0.01)
            b, _ = hull.at(1, k, side, 0.98, v, 0.01)
            bolt_row(p, a, b, 18, OLIVE_DARK)
        hull.rect(p, 1, 3, side, 0.33, 0.333, 0.1, 1.0, 0.005, OLIVE_DARK, PAINT)
        # Grab rails along the roof edge, on stand-offs.
        for k in range(3):
            y0 = -0.9 + k * 0.95
            rod(p, (side * 0.94, y0, 2.46), (side * 0.94, y0 + 0.75, 2.46), 0.016, OLIVE_DARK)
            for y in (y0, y0 + 0.75):
                rod(p, (side * 0.94, y, 2.37), (side * 0.94, y, 2.46), 0.014, OLIVE_DARK)
        # Pioneer tools in brackets on the side plate: a shovel and a long bar.
        rod(p, (side * 1.33, -2.8, 1.5), (side * 1.33, -1.95, 1.5), 0.02, CANVAS)
        box(p, (0.02, 0.26, 0.2), (side * 1.33, -1.8, 1.5), OLIVE_DARK)
        rod(p, (side * 1.33, -2.85, 1.34), (side * 1.33, -1.75, 1.34), 0.016, GUN)
        for y in (-2.6, -2.0):
            box(p, (0.03, 0.04, 0.22), (side * 1.32, y, 1.42), GUN)
        # Stowage boxes on the ledge between the wheels, and a step.
        box(p, (0.3, 0.9, 0.4), (side * 1.12, -1.55, 1.04), OLIVE_DARK, PAINT, bevel=0.02)
        box(p, (0.3, 0.6, 0.35), (side * 1.12, 1.15, 1.02), OLIVE_DARK, PAINT, bevel=0.02)
        rod(p, (side * 1.3, 0.2, 0.62), (side * 1.3, 0.2, 1.2), 0.025, GUN)
        box(p, (0.3, 0.36, 0.04), (side * 1.2, 0.2, 0.68), GUN)
        # Mirrors on armoured arms.
        rod(p, (side * 1.26, 2.5, 1.62), (side * 1.42, 2.55, 1.8), 0.025, OLIVE_DARK)
        box(p, (0.08, 0.2, 0.3), (side * 1.44, 2.58, 1.86), BLACK, bevel=0.015)
        # Lamps: in boxed guards on the nose; convoy and tail lamps at the back; blue strobes up top.
        box(p, (0.34, 0.16, 0.22), (side * 0.78, 3.26, 1.3), OLIVE_DARK, PAINT)
        box(p, (0.2, 0.03, 0.12), (side * 0.74, 3.345, 1.31), LENS, lamp='headR' if side > 0 else 'headL')
        box(p, (0.06, 0.03, 0.06), (side * 0.89, 3.345, 1.31), AMBER_L, lamp='indR' if side > 0 else 'indL')
        for dx in (-0.12, 0.0, 0.12):
            rod(p, (side * 0.78 + dx, 3.37, 1.2), (side * 0.78 + dx, 3.37, 1.42), 0.01, GUN, sides=4)
        box(p, (0.16, 0.03, 0.12), (side * 1.0, -3.315, 1.6), RED_L, lamp='tailR' if side > 0 else 'tailL')
        box(p, (0.16, 0.03, 0.06), (side * 1.0, -3.315, 1.45), AMBER_L, lamp='indR' if side > 0 else 'indL')
        box(p, (0.18, 0.18, 0.12), (side * 0.85, 2.1, 2.42), BLACK)
        box(p, (0.14, 0.14, 0.08), (side * 0.85, 2.1, 2.52), BLUE_L, lamp='blueR' if side > 0 else 'blueL')
        box(p, (0.1, 0.03, 0.06), (side * 0.45, -3.31, 2.25), BLUE_L, lamp='blueR' if side > 0 else 'blueL')
    # The nose: tow hooks, a winch, the plate and the emblem; a wire cutter would mean a gun mount: none.
    for x in (-0.6, 0.6):
        box(p, (0.12, 0.14, 0.12), (x, 3.32, 0.98), GUN)
    box(p, (0.6, 0.18, 0.24), (0, 3.33, 1.12), GUN, bevel=0.02)
    end_decal(p, 'armyplate', 1, -0.2, 0.2, 1.3, 1.39, 3.306)
    # Rear doors and their seams, a step.
    quad(p, [(-0.72, -3.305, 1.08), (0.72, -3.305, 1.08), (0.72, -3.305, 2.16), (-0.72, -3.305, 2.16)], BLACK, outward=(0, -1, 0))
    for x0, x1 in ((-0.69, -0.015), (0.015, 0.69)):
        quad(p, [(x0, -3.31, 1.11), (x1, -3.31, 1.11), (x1, -3.31, 2.13), (x0, -3.31, 2.13)], OLIVE, PAINT, outward=(0, -1, 0))
    for x in (-0.3, 0.3):
        quad(p, [(x - 0.06, -3.315, 1.8), (x + 0.06, -3.315, 1.8), (x + 0.06, -3.315, 1.95), (x - 0.06, -3.315, 1.95)], ARMOUR_GLASS, GLASS, outward=(0, -1, 0))
    box(p, (1.6, 0.14, 0.06), (0, -3.36, 0.78), GUN)
    end_decal(p, 'armyplate', -1, -0.22, 0.22, 1.18, 1.27, -3.316)
    # Door hinges and handles; jerrycans in brackets either side of the doors; a towing pintle.
    for x in (-0.72, 0.72):
        for z in (1.3, 1.95):
            box(p, (0.07, 0.05, 0.1), (x, -3.33, z), OLIVE_DARK)
    for x in (-0.12, 0.12):
        box(p, (0.04, 0.05, 0.16), (x, -3.335, 1.55), GUN)
    for side in (1, -1):
        jerrycan(p, (side * 0.98, -3.4, 1.42), OLIVE_DARK, across=True)
    box(p, (0.16, 0.2, 0.12), (0, -3.38, 0.95), GUN)
    cyl(p, (0, -3.45, 0.95), 0.06, 0.05, GUN, sides=10, axis='z')
    # The exhaust on the left flank under a perforated guard.
    box(p, (0.12, 0.9, 0.2), (-1.36, 0.5, 1.95), GUN, bevel=0.02)
    for k in range(6):
        box(p, (0.02, 0.05, 0.12), (-1.425, 0.15 + k * 0.14, 1.95), BLACK)
    # Lifting eyes at the corners of the roof.
    for x, y in ((-0.85, 1.75), (0.85, 1.75), (-0.85, -3.05), (0.85, -3.05)):
        cyl(p, (x, y, 2.43), 0.05, 0.02, GUN, sides=10, axis='x')
    end_decal(p, 'army', -1, 0.75, 1.1, 1.8, 2.0, -3.315)
    # Roof: the commander's cupola with a searchlight, a two-leaf hatch, rolled tarpaulins in a
    # basket, and two whip aerials.
    cyl(p, (0.35, 0.8, 2.48), 0.42, 0.18, OLIVE, PAINT, sides=16, axis='z')
    cyl(p, (0.35, 0.8, 2.59), 0.36, 0.05, OLIVE_DARK, PAINT, sides=16, axis='z')
    for k in range(6):
        a = 2 * math.pi * (k + 0.5) / 6
        quad(p, [(0.35 + 0.415 * math.cos(a - 0.12), 0.8 + 0.415 * math.sin(a - 0.12), 2.44), (0.35 + 0.415 * math.cos(a + 0.12), 0.8 + 0.415 * math.sin(a + 0.12), 2.44),
                 (0.35 + 0.415 * math.cos(a + 0.12), 0.8 + 0.415 * math.sin(a + 0.12), 2.52), (0.35 + 0.415 * math.cos(a - 0.12), 0.8 + 0.415 * math.sin(a - 0.12), 2.52)],
             ARMOUR_GLASS, GLASS, outward=(math.cos(a), math.sin(a), 0))
    cyl(p, (-0.05, 1.05, 2.68), 0.1, 0.2, BLACK, sides=10, axis='y')
    cyl(p, (-0.05, 1.155, 2.68), 0.08, 0.01, LENS, sides=10, axis='y', lamp='spot')
    box(p, (0.06, 0.06, 0.12), (-0.05, 1.05, 2.6), GUN)
    for x in (-0.34, 0.34):
        box(p, (0.64, 0.9, 0.06), (x * 1.02 - 0.0, -1.2, 2.43), OLIVE, PAINT, bevel=0.015)
    box(p, (0.04, 0.9, 0.02), (0, -1.2, 2.46), BLACK)
    for side in (1, -1):
        rod(p, (side * 0.95, -3.0, 2.42), (side * 0.95, -1.95, 2.42), 0.02, GUN)
        rod(p, (side * 0.95, -3.0, 2.38), (side * 0.95, -3.0, 2.52), 0.02, GUN)
        rod(p, (side * 0.95, -1.95, 2.38), (side * 0.95, -1.95, 2.52), 0.02, GUN)
    rod(p, (-0.95, -3.0, 2.52), (0.95, -3.0, 2.52), 0.02, GUN)
    rod(p, (-0.95, -1.95, 2.52), (0.95, -1.95, 2.52), 0.02, GUN)
    cyl(p, (0, -2.45, 2.56), 0.2, 1.7, CANVAS, sides=10, axis='x')
    cyl(p, (0.1, -2.15, 2.52), 0.15, 1.5, OLIVE_DARK, sides=10, axis='x')
    for x in (-0.9, 0.9):
        cyl(p, (x, -2.85, 2.45), 0.05, 0.12, BLACK, sides=8, axis='z')
        rod(p, (x, -2.85, 2.5), (x * 1.04, -2.95, 4.6), 0.006, BLACK, sides=4)
    # Underneath: three axles.
    for ya in (2.2, -0.9, -2.3):
        rod(p, (-0.84, ya, 0.6), (0.84, ya, 0.6), 0.08, UNDER)
        box(p, (0.36, 0.32, 0.32), (0, ya, 0.62), UNDER)
    rod(p, (0, 2.0, 0.66), (0, -2.3, 0.66), 0.06, UNDER)
    return p


# ---- helicopters --------------------------------------------------------------------------------
def heli_kss():
    p = Prop('heli-kss', 'free')
    secs = [(3.25, 0.22, 0.35, -0.25), (3.05, 0.9, 1.0, -0.15), (2.65, 1.45, 1.55, -0.02), (2.0, 1.72, 1.82, 0.06),
            (1.0, 1.82, 1.9, 0.1), (-0.5, 1.82, 1.9, 0.1), (-1.35, 1.55, 1.65, 0.18), (-2.0, 0.95, 1.05, 0.38),
            (-2.6, 0.46, 0.55, 0.52), (-6.2, 0.3, 0.34, 0.6), (-6.75, 0.18, 0.22, 0.62)]
    secs = secs[::-1]
    hull = Hull([(y, oval(w, h, zc)) for y, w, h, zc in secs])
    last = len(secs) - 1

    def style(i, k, side):
        if k < 0:
            return (NAVY, PAINT) if i < 0 else (WHITE, PAINT)
        front = last - 1 - i  # 0 at the nose
        if front in (1, 2) and k >= 3:
            return (GLASS_C, GLASS)
        if front == 1 and k == 2:
            return (GLASS_C, GLASS)
        if front == 3 and 6 <= k <= 8:
            return (GLASS_C, GLASS)
        if k <= 4:
            return (NAVY, PAINT)
        if k == 5:
            return (YELLOW, PAINT)
        return (WHITE, PAINT)
    hull.build(p, style)
    # Cabin doors with windows, a rear window, the door seams.
    for side in (1, -1):
        cab = last - 1 - 4
        hull.rect(p, cab, 7, side, 0.12, 0.55, 0.0, 1.0, 0.008, GLASS_C, GLASS)
        hull.rect(p, cab, 6, side, 0.12, 0.55, 0.3, 1.0, 0.008, GLASS_C, GLASS)
        hull.rect(p, cab, 8, side, 0.12, 0.55, 0.0, 0.6, 0.008, GLASS_C, GLASS)
        for u in (0.08, 0.6, 0.98):
            hull.rect(p, cab, 6, side, u, u + 0.008, 0.0, 1.0, 0.006, BLACK)
        hull.rect(p, cab, 4, side, 0.6, 0.9, 0.04, 0.96, 0.008, (1, 1, 1), cell='kss')
        flank_decal(p, 'air', side, -4.3, -3.0, 0.3, (0.6, 0.6), hull_w(secs, -4.3), hull_w(secs, -3.0), hull_zc(secs, -4.3), hull_zc(secs, -3.0))
        side_decal(p, 'reg', side, -6.96, -6.52, 1.03, 1.14, 0.04)
    # Engine cowling, intakes and the exhaust.
    cowl = Hull([(y, oval(w, h, zc, n=9)) for y, w, h, zc in [(-2.15, 0.3, 0.2, 0.85), (-1.9, 0.62, 0.4, 0.93), (-1.2, 1.0, 0.56, 1.0), (0.1, 0.96, 0.5, 1.0), (0.45, 0.5, 0.3, 0.97)]])
    cowl.build(p, lambda i, k, s: (WHITE, PAINT) if k >= 2 else (UNDER, TRIM))
    for side in (1, -1):
        quad(p, [(side * 0.47, -0.2, 0.95), (side * 0.47, 0.25, 0.95), (side * 0.45, 0.25, 1.12), (side * 0.47, -0.2, 1.12)], BLACK, outward=(side, 0, 0))
    cyl(p, (0.22, -2.1, 1.0), 0.09, 0.4, GUN, sides=10, axis='y')
    # Mast, swashplate and the hub (the rotor itself is its own prop).
    cyl(p, (0, -0.3, 1.36), 0.09, 0.3, GUN, sides=10, axis='z')
    cyl(p, (0, -0.3, 1.38), 0.24, 0.06, STEEL, sides=14, axis='z')
    # Tail: fins, the stabiliser with endplates, the tail rotor's gearbox, a skid.
    prism(p, [(-6.25, 0.62), (-6.85, 0.62), (-7.15, 1.7), (-6.85, 1.75)], -0.035, 0.035, NAVY, PAINT)
    prism(p, [(-6.3, 0.5), (-6.75, 0.5), (-6.95, 0.05), (-6.75, 0.03)], -0.03, 0.03, NAVY, PAINT)
    fin(p, [(-1.0, -5.0), (1.0, -5.0), (1.0, -5.35), (-1.0, -5.35)], 0.58, 0.63, WHITE, PAINT)
    for side in (1, -1):
        prism(p, [(-4.95, 0.45), (-5.4, 0.45), (-5.45, 0.85), (-5.05, 0.85)], side * 0.99, side * 1.03, NAVY, PAINT)
    cyl(p, (-0.1, -6.78, 1.12), 0.1, 0.16, GUN, sides=10, axis='x')
    rod(p, (0, -6.7, 0.1), (0, -6.95, 0.0), 0.02, GUN)
    # Skids and their cross tubes.
    for side in (1, -1):
        rod(p, (side * 1.0, -1.45, -1.38), (side * 1.0, 1.75, -1.38), 0.045, GUN, sides=8)
        rod(p, (side * 1.0, 1.75, -1.38), (side * 1.0, 2.2, -1.16), 0.045, GUN, sides=8)
        for y in (1.05, -0.65):
            rod(p, (side * 1.0, y, -1.36), (side * 0.92, y, -1.02), 0.04, GUN, sides=8)
            rod(p, (side * 0.92, y, -1.02), (side * 0.55, y, -0.86), 0.04, GUN, sides=8)
    for y in (1.05, -0.65):
        rod(p, (-0.55, y, -0.86), (0.55, y, -0.86), 0.04, GUN, sides=8)
    # Under the nose: the camera ball; on the right skid mount: the searchlight.
    box(p, (0.12, 0.12, 0.14), (0, 2.6, -0.72), GUN)
    ball(p, (0, 2.6, -0.92), 0.19, GUN)
    cyl(p, (0, 2.78, -0.94), 0.07, 0.02, GLASS_C, GLASS, sides=10, axis='y')
    box(p, (0.1, 0.1, 0.16), (0.7, 1.85, -0.85), GUN)
    cyl(p, (0.7, 1.95, -1.0), 0.17, 0.32, BLACK, sides=14, axis='y')
    cyl(p, (0.7, 2.115, -1.0), 0.15, 0.01, LENS, sides=14, axis='y', lamp='search')
    # Beacons and navigation lamps, an aerial under the belly.
    cyl(p, (0, -1.85, 1.16), 0.05, 0.08, RED_L, sides=8, axis='z', lamp='beacon')
    cyl(p, (0, -0.4, -0.97), 0.05, 0.08, RED_L, sides=8, axis='z', lamp='beacon')
    box(p, (0.06, 0.08, 0.06), (-1.03, -5.2, 0.86), RED_L, lamp='navRed')
    box(p, (0.06, 0.08, 0.06), (1.03, -5.2, 0.86), C('#1aa34a'), lamp='navGreen')
    box(p, (0.06, 0.06, 0.06), (0, -7.17, 1.72), WHITE_L, lamp='strobe')
    rod(p, (0, 0.6, -0.9), (0, 0.4, -1.12), 0.01, BLACK, sides=4)
    return p


def heli_army():
    p = Prop('heli-army', 'free')
    secs = [(4.3, 0.3, 0.45, -0.2), (4.05, 1.3, 1.25, -0.05), (3.5, 2.0, 1.95, 0.1), (2.8, 2.3, 2.25, 0.18),
            (1.6, 2.45, 2.4, 0.2), (-1.6, 2.45, 2.4, 0.2), (-2.6, 2.1, 2.0, 0.35), (-3.4, 1.2, 1.25, 0.65),
            (-4.0, 0.6, 0.7, 0.9), (-8.6, 0.38, 0.45, 1.05), (-9.1, 0.22, 0.3, 1.08)]
    secs = secs[::-1]
    hull = Hull([(y, oval(w, h, zc, e=3.0)) for y, w, h, zc in secs])
    last = len(secs) - 1

    def style(i, k, side):
        if k < 0:
            return (OLIVE, PAINT)
        front = last - 1 - i
        if front in (1, 2) and k >= 4:
            return (GLASS_C, GLASS)
        if front == 1 and k == 3:
            return (GLASS_C, GLASS)
        if front == 3 and 6 <= k <= 8:
            return (GLASS_C, GLASS)
        if k <= 2:
            return (OLIVE_LOW, PAINT)
        return (OLIVE, PAINT)
    hull.build(p, style)
    cab = last - 1 - 4
    for side in (1, -1):
        # The sliding door, its rail and two windows; a window further back; the stencils.
        hull.rect(p, cab, 4, side, 0.35, 0.8, 0.0, 1.0, 0.006, OLIVE_DARK, PAINT)
        hull.rect(p, cab, 5, side, 0.35, 0.8, 0.0, 1.0, 0.006, OLIVE_DARK, PAINT)
        hull.rect(p, cab, 6, side, 0.35, 0.8, 0.0, 1.0, 0.006, OLIVE_DARK, PAINT)
        hull.rect(p, cab, 6, side, 0.42, 0.56, 0.2, 0.95, 0.012, GLASS_C, GLASS)
        hull.rect(p, cab, 6, side, 0.6, 0.74, 0.2, 0.95, 0.012, GLASS_C, GLASS)
        hull.rect(p, cab, 6, side, 0.1, 0.22, 0.2, 0.95, 0.008, GLASS_C, GLASS)
        hull.rect(p, cab, 7, side, 0.05, 0.95, 0.4, 0.5, 0.008, GUN)
        side_decal(p, 'army', side, 1.0, 1.5, -0.05, 0.2, 1.232)
        side_decal(p, 'emblem', side, -1.5, -0.9, -0.05, 0.55, 1.232)
        flank_decal(p, 'ndlovu', side, -5.3, -4.5, 0.2, (0.0, 0.0), hull_w(secs, -5.3), hull_w(secs, -4.5), hull_zc(secs, -5.3), hull_zc(secs, -4.5))
    # Two engines on the roof, with dark intakes and exhausts turned out.
    for side in (1, -1):
        eng_build(p, side, [(-2.2, 0.3, 0.25, 1.48), (-1.9, 0.66, 0.56, 1.52), (0.9, 0.72, 0.62, 1.5), (1.3, 0.62, 0.52, 1.48)])
        cyl(p, (side * 0.55, 1.33, 1.48), 0.22, 0.02, BLACK, sides=12, axis='y')
        cyl(p, (side * 0.78, -2.35, 1.5), 0.13, 0.4, GUN, sides=10, axis=turn_z(side * 25) @ turn_x(-90))
    cyl(p, (0, 0.1, 1.62), 0.12, 0.5, GUN, sides=10, axis='z')
    cyl(p, (0, 0.1, 1.82), 0.34, 0.08, STEEL, sides=14, axis='z')
    # Tail: a tall swept fin, a stabiliser, the tail rotor's gearbox.
    prism(p, [(-8.4, 1.0), (-9.1, 0.95), (-9.6, 2.65), (-9.15, 2.7)], -0.05, 0.05, OLIVE, PAINT)
    fin(p, [(0.05, -8.5), (1.45, -8.65), (1.45, -9.0), (0.05, -8.95)], 2.25, 2.31, OLIVE, PAINT)
    cyl(p, (-0.15, -9.3, 2.2), 0.14, 0.2, GUN, sides=10, axis='x')
    # Sponsons with the main wheels, the nose wheel.
    for side in (1, -1):
        prism(p, [(-0.4, -0.55), (-2.1, -0.55), (-2.25, -0.85), (-0.55, -0.98)], side * 1.18, side * 1.55, OLIVE, PAINT)
        rod(p, (side * 1.4, -1.2, -0.8), (side * 1.4, -1.2, -1.38), 0.06, GUN, sides=8)
        cyl(p, (side * 1.4, -1.2, -1.43), 0.32, 0.2, RUBBER, sides=16, axis='x')
        cyl(p, (side * 1.5, -1.2, -1.43), 0.17, 0.02, GUN, sides=12, axis='x')
        box(p, (0.06, 0.08, 0.06), (side * 1.56, -0.45, -0.65), RED_L if side < 0 else C('#1aa34a'), lamp='navRed' if side < 0 else 'navGreen')
    rod(p, (0, 2.9, -0.88), (0, 2.95, -1.5), 0.05, GUN, sides=8)
    for dx in (-0.13, 0.13):
        cyl(p, (dx, 2.95, -1.53), 0.22, 0.12, RUBBER, sides=14, axis='x')
    # The camera ball and the searchlight; beacons, the tail strobe, aerials.
    box(p, (0.14, 0.14, 0.16), (0, 3.6, -0.82), GUN)
    ball(p, (0, 3.6, -1.02), 0.22, GUN)
    cyl(p, (0, 3.8, -1.04), 0.08, 0.02, GLASS_C, GLASS, sides=10, axis='y')
    cyl(p, (1.35, 0.0, -1.0), 0.2, 0.36, BLACK, sides=14, axis='y')
    cyl(p, (1.35, 0.185, -1.0), 0.18, 0.01, LENS, sides=14, axis='y', lamp='search')
    cyl(p, (0, -2.4, 1.6), 0.06, 0.1, RED_L, sides=8, axis='z', lamp='beacon')
    cyl(p, (0, -1.0, -1.02), 0.06, 0.1, RED_L, sides=8, axis='z', lamp='beacon')
    box(p, (0.07, 0.07, 0.07), (0, -9.65, 2.67), WHITE_L, lamp='strobe')
    rod(p, (0, 1.5, -1.0), (0, 1.2, -1.35), 0.01, BLACK, sides=4)
    rod(p, (0, -2.9, 1.2), (0, -3.4, 1.7), 0.01, BLACK, sides=4)
    return p


def eng_build(p, side, secs):
    sections = []
    for y, w, h, zc in secs:
        half = oval(w, h, zc, n=9)
        sections.append((y, half))
    # Build in place at x = side * 0.55: a hull lofted about x = 0, then moved.
    tmp = Prop('engine', 'free')
    Hull(sections).build(tmp, lambda i, k, s: (OLIVE, PAINT) if k >= 2 else (OLIVE_DARK, PAINT))
    bmesh.ops.translate(tmp.bm, vec=(side * 0.55, 0, 0), verts=tmp.bm.verts)
    m = bpy.data.meshes.new('engine')
    tmp.bm.to_mesh(m)
    tmp.bm.free()
    p.bm.from_mesh(m)
    bpy.data.meshes.remove(m)


def make_rotor(name, blades, radius, chord, colour, tip, hub_r):
    # Blades in the xy plane, turning about z, the hub at the origin.
    p = Prop(name, 'free')
    for k in range(blades):
        a = 360 * k / blades
        t = turn_z(a)
        tip_len = 0.3
        for x0, x1, c in ((hub_r, radius - tip_len, colour), (radius - tip_len, radius, tip)):
            part = bmesh.new()
            bmesh.ops.create_cube(part, size=1, matrix=Matrix.Diagonal((x1 - x0, chord, 0.045, 1)))
            p.take(part, c, PAINT if c is tip else TRIM, t @ Matrix.Translation(((x0 + x1) / 2, 0, 0)) @ turn_x(-6))
        rod(p, (0, 0, 0), ((hub_r + 0.2) * math.cos(math.radians(a)), (hub_r + 0.2) * math.sin(math.radians(a)), 0), 0.05, GUN, sides=6)
    cyl(p, (0, 0, 0.05), hub_r, 0.16, GUN, sides=12, axis='z')
    cyl(p, (0, 0, 0.17), hub_r * 0.5, 0.1, STEEL, sides=10, axis='z', r2=0.02)
    return p


def make_tail_rotor(name, blades, radius, chord, colour, tip):
    # Blades in the yz plane, turning about x, the hub at the origin.
    p = Prop(name, 'free')
    for k in range(blades):
        a = 360 * k / blades
        for r0, r1, c in ((0.06, radius - 0.12, colour), (radius - 0.12, radius, tip)):
            part = bmesh.new()
            bmesh.ops.create_cube(part, size=1, matrix=Matrix.Diagonal((0.025, chord, r1 - r0, 1)))
            p.take(part, c, PAINT if c is tip else TRIM, turn_x(a) @ Matrix.Translation((0, 0, (r0 + r1) / 2)) @ turn_z(8))
    cyl(p, (0, 0, 0), 0.07, 0.08, GUN, sides=10, axis='x')
    return p


# ---- Kluis Cash Carriers ------------------------------------------------------------------------
def cashvan():
    p = Prop('cashvan', 'floor')

    def prof(w, zr, zb=0.55):
        # Bottom middle, the sill's chamfer, the waist (the brass band's line), the top of the side,
        # the roof's edge, the roof's middle.
        zw = min(1.2, zr - 0.22)
        return [(0, zb), (w - 0.06, zb), (w, zb + 0.12), (w, zw), (w - 0.012, zr - 0.13), (w - 0.09, zr), (0, zr + 0.025)]
    S = [
        (-3.08, prof(0.99, 2.53, 0.6)),
        (-3.0, prof(1.04, 2.6)),
        (1.3, prof(1.04, 2.6)),
        (1.4, prof(1.01, 2.38)),
        (2.2, prof(1.01, 2.38)),
        (2.8, prof(0.99, 1.52)),
        (3.02, prof(0.95, 1.44, 0.58)),
        (3.09, prof(0.88, 1.38, 0.64)),
    ]
    hull = Hull(S, soft=0.06)

    def style(i, k, side):
        if k < 0:
            return (KLUIS_GREEN, PAINT)
        if k == 0:
            return (UNDER, TRIM)
        if k == 1:
            return (KLUIS_DARK, PAINT)
        if i == 4 and k == 5:
            return (GLASS_C, GLASS)       # the windscreen
        if i in (1, 2) and k == 5:
            return (WHITE, PAINT)         # the box's roof, white against the sun
        return (KLUIS_GREEN, PAINT)
    hull.build(p, style)
    for side in (1, -1):
        # The brass band along the waist, and a fine line over the sill.
        for i in (1, 2, 3, 4, 5):
            hull.rect(p, i, 3, side, 0.0, 1.0, 0.0, 0.07 if i < 4 else 0.08, 0.004, BRASS, PAINT)
            hull.rect(p, i, 2, side, 0.0, 1.0, 0.9, 0.93, 0.004, BRASS, PAINT)
        # The box: the name, the fleet number, two small vision ports, and its seams.
        hull.rect(p, 1, 3, side, 0.2, 0.74, 0.2, 0.74, 0.006, (1, 1, 1), cell='kluis')
        hull.rect(p, 1, 3, side, 0.04, 0.15, 0.62, 0.78, 0.006, (1, 1, 1), cell='kcc')
        for u in (0.86, 0.93):
            hull.rect(p, 1, 3, side, u, u + 0.03, 0.56, 0.68, 0.008, BLACK)
            hull.rect(p, 1, 3, side, u + 0.004, u + 0.026, 0.575, 0.665, 0.011, ARMOUR_GLASS, GLASS)
        for u in (0.0, 0.25, 0.5, 0.75, 0.995):
            hull.rect(p, 1, 3, side, u, u + 0.004, 0.08, 1.0, 0.003, KLUIS_DARK)
        bolt_row(p, (side * 1.045, -2.9, 2.38), (side * 1.045, 1.2, 2.38), 14, KLUIS_DARK, size=0.025)
        # The cab: a small thick side window, the door's seams, its badge, a step and a handle.
        hull.rect(p, 4, 3, side, 0.06, 0.62, 0.14, 0.9, 0.006, BLACK)
        hull.rect(p, 4, 3, side, 0.08, 0.6, 0.18, 0.86, 0.01, ARMOUR_GLASS, GLASS)
        hull.rect(p, 4, 2, side, 0.12, 0.62, 0.08, 0.86, 0.006, (1, 1, 1), cell='vault')
        for u in (0.02, 0.7):
            hull.rect(p, 4, 2, side, u, u + 0.005, 0.0, 1.0, 0.003, BLACK)
            hull.rect(p, 4, 3, side, u, u + 0.005, 0.0, 1.0, 0.003, BLACK)
        box(p, (0.03, 0.16, 0.035), (side * 1.025, 1.95, 1.12), BLACK, bevel=0.01)
        box(p, (0.22, 0.46, 0.04), (side * 0.98, 1.85, 0.42), BLACK, bevel=0.01)
        for k in range(5):
            box(p, (0.18, 0.02, 0.012), (side * 0.98, 1.66 + k * 0.095, 0.445), GUN)
        # Wheel flares and dark wells, as on the Tactical.
        for ya in (2.25, -1.75):
            box(p, (0.3, 0.015, 0.22), (side * 0.86, ya - 0.58, 0.5), RUBBER)
            for k in range(10):
                a0, a1 = math.pi * k / 10, math.pi * (k + 1) / 10
                pa = (ya + 0.5 * math.cos(a0), 0.42 + 0.5 * math.sin(a0))
                pb = (ya + 0.5 * math.cos(a1), 0.42 + 0.5 * math.sin(a1))
                qa = (ya + 0.56 * math.cos(a0), 0.42 + 0.56 * math.sin(a0))
                qb = (ya + 0.56 * math.cos(a1), 0.42 + 0.56 * math.sin(a1))
                prism(p, [pa, qa, qb, pb], side * 1.02, side * 1.08, BLACK)
            quad(p, [(side * 1.0, ya - 0.48, 0.55), (side * 1.0, ya + 0.48, 0.55), (side * 1.0, ya + 0.48, 0.9), (side * 1.0, ya - 0.48, 0.9)], UNDER, outward=(side, 0, 0))
        # The fuel tank and the battery box under the box, and amber side markers along the sill.
        box(p, (0.34, 0.9, 0.32), (side * 0.78, -0.2, 0.53), GUN, bevel=0.04)
        box(p, (0.36, 0.5, 0.26), (side * 0.78, 0.75, 0.53), BLACK, bevel=0.02)
        for y in (-2.6, -1.0, 0.6):
            box(p, (0.02, 0.09, 0.04), (side * 1.05, y, 0.72), AMBER_L)
        # A big mirror on two arms, ahead of the cab door.
        rod(p, (side * 1.0, 2.35, 1.6), (side * 1.17, 2.42, 1.66), 0.014, BLACK)
        rod(p, (side * 1.0, 2.38, 1.95), (side * 1.17, 2.44, 1.94), 0.012, BLACK)
        box(p, (0.07, 0.14, 0.36), (side * 1.2, 2.45, 1.8), BLACK, bevel=0.025)
        box(p, (0.05, 0.01, 0.31), (side * 1.2, 2.379, 1.8), GLASS_C, GLASS)
        # Front: headlamps, indicators and a fog lamp. Rear: tall tail lamps, a reverse and an indicator.
        box(p, (0.36, 0.05, 0.16), (side * 0.66, 3.06, 1.08), BLACK, bevel=0.015)
        lamp_pod(p, (side * 0.58, 3.085, 1.08), 0.055, 'headR' if side > 0 else 'headL')
        lamp_pod(p, (side * 0.75, 3.085, 1.08), 0.05, 'headR' if side > 0 else 'headL')
        box(p, (0.12, 0.04, 0.05), (side * 0.8, 3.07, 0.94), AMBER_L, lamp='indR' if side > 0 else 'indL')
        lamp_pod(p, (side * 0.68, 3.13, 0.62), 0.04, 'headR' if side > 0 else 'headL', depth=0.04)
        box(p, (0.14, 0.04, 0.62), (side * 0.86, -3.085, 1.12), BLACK)
        box(p, (0.11, 0.03, 0.3), (side * 0.86, -3.1, 1.24), RED_L, lamp='tailR' if side > 0 else 'tailL')
        box(p, (0.11, 0.03, 0.09), (side * 0.86, -3.1, 1.02), WHITE_L)
        box(p, (0.11, 0.03, 0.09), (side * 0.86, -3.1, 0.9), AMBER_L, lamp='indR' if side > 0 else 'indL')
        box(p, (0.3, 0.015, 0.22), (side * 0.86, -3.0, 0.5), RUBBER)
    # The kerb-side door into the box (the left: South Africa drives on the left), with heavy hinges.
    hull.rect(p, 1, 3, -1, 0.765, 0.77, 0.0, 0.9, 0.003, BLACK)
    hull.rect(p, 1, 2, -1, 0.765, 0.77, 0.0, 1.0, 0.003, BLACK)
    hull.rect(p, 1, 3, -1, 0.975, 0.98, 0.0, 0.9, 0.003, BLACK)
    hull.rect(p, 1, 2, -1, 0.975, 0.98, 0.0, 1.0, 0.003, BLACK)
    hull.rect(p, 1, 3, -1, 0.765, 0.98, 0.9, 0.905, 0.003, BLACK)
    for z in (0.95, 1.75):
        box(p, (0.05, 0.1, 0.16), (-1.055, 0.27, z), GUN, bevel=0.01)
    box(p, (0.04, 0.2, 0.05), (-1.06, 1.12, 1.3), CHROME_C, bevel=0.01)
    # Front: grille with slats, bumper, plate, tow hooks.
    box(p, (1.0, 0.04, 0.3), (0, 3.06, 0.92), BLACK)
    for k in range(6):
        box(p, (0.96, 0.03, 0.02), (0, 3.085, 0.8 + k * 0.048), GUN)
    box(p, (1.9, 0.16, 0.24), (0, 3.08, 0.6), BLACK, bevel=0.03)
    end_decal(p, 'gpplate', 1, -0.26, 0.26, 0.55, 0.66, 3.165)
    for x in (-0.55, 0.55):
        box(p, (0.06, 0.12, 0.06), (x, 3.16, 0.46), GUN)
    # Rear: the double doors, their hinges and a locking bar, a bumper with a step, the warning.
    for x in (-0.002, 0.002):
        quad(p, [(x - 0.003, -3.085, 0.66), (x + 0.003, -3.085, 0.66), (x + 0.003, -3.085, 2.42), (x - 0.003, -3.085, 2.42)], BLACK, outward=(0, -1, 0))
    for side in (1, -1):
        for z in (0.9, 1.6, 2.25):
            box(p, (0.06, 0.05, 0.14), (side * 0.93, -3.105, z), GUN, bevel=0.01)
        box(p, (0.05, 0.05, 0.2), (side * 0.1, -3.105, 1.5), CHROME_C)
    rod(p, (-0.6, -3.115, 1.62), (0.6, -3.115, 1.62), 0.02, GUN)
    end_decal(p, 'keepback', -1, -0.62, 0.62, 1.82, 1.98, -3.086)
    end_decal(p, 'vault', -1, -0.18, 0.18, 2.03, 2.39, -3.086)
    box(p, (1.96, 0.18, 0.22), (0, -3.12, 0.56), BLACK, bevel=0.03)
    box(p, (0.8, 0.26, 0.04), (0, -3.18, 0.5), GUN)
    for k in range(6):
        box(p, (0.76, 0.02, 0.012), (0, -3.28 + k * 0.04, 0.525), BLACK)
    end_decal(p, 'gpplate', -1, -0.26, 0.26, 0.7, 0.81, -3.086)
    # Roof: an amber beacon at the front of the box, a hatch, a camera dome and two short aerials.
    box(p, (0.5, 0.2, 0.06), (0, 1.05, 2.64), BLACK, bevel=0.015)
    box(p, (0.42, 0.16, 0.1), (0, 1.05, 2.71), AMBER_L, lamp='beacon', bevel=0.02)
    box(p, (0.8, 0.8, 0.05), (0, -1.2, 2.635), KLUIS_DARK, bevel=0.02)
    for x in (-0.38, 0.38):
        box(p, (0.06, 0.14, 0.04), (x, -1.2, 2.67), GUN)
    cyl(p, (0, -2.7, 2.64), 0.1, 0.04, BLACK, sides=14, axis='z')
    ball(p, (0, -2.7, 2.66), 0.085, GLASS_C, GLASS, segs=12, rings=6)
    for x in (-0.6, 0.6):
        rod(p, (x, 0.2, 2.62), (x, 0.18, 3.05), 0.006, BLACK, sides=4)
    # The windscreen's wipers and a sun visor over it.
    for x in (-0.4, 0.3):
        rod(p, (x, 2.78, 1.56), (x - 0.25, 2.55, 1.95), 0.008, BLACK, sides=4)
    box(p, (1.9, 0.18, 0.03), (0, 2.28, 2.36), KLUIS_DARK, bevel=0.01)
    # Chassis rails and axles.
    for x in (-0.45, 0.45):
        rod(p, (x, -3.0, 0.52), (x, 2.9, 0.52), 0.06, UNDER)
    for ya in (2.25, -1.75):
        rod(p, (-0.86, ya, 0.42), (0.86, ya, 0.42), 0.055, UNDER)
    return p


# ---- export -------------------------------------------------------------------------------------
def g(v):
    # Blender (x, y, z) to the game's (x, y up, z = -y), rounded.
    return [round(v[0], 3), round(v[2], 3), round(-v[1], 3)]


VEHICLES = {
    'tactical': {'kind': 'tactical', 'wheel': 'tactical-wheel', 'r': 0.4, 'track': 1.76, 'axles': [[1.7, 1], [-1.6, 0]],
                 'hw': 1.05, 'hl': 2.65, 'height': 2.0,
                 'head': [(-0.66, 2.66, 0.95), (0.66, 2.66, 0.95)], 'tail': [(-0.85, -2.66, 1.0), (0.85, -2.66, 1.0)], 'beacon': (0, 0.2, 2.05)},
    'rhino': {'kind': 'rhino', 'wheel': 'rhino-wheel', 'r': 0.58, 'track': 2.04, 'axles': [[2.05, 1], [-1.75, 0]],
              'hw': 1.3, 'hl': 3.2, 'height': 2.86,
              'head': [(-0.68, 3.16, 1.42), (0.68, 3.16, 1.42)], 'tail': [(-1.02, -3.24, 1.25), (1.02, -3.24, 1.25)], 'beacon': (0, 1.05, 2.84)},
    'ndlovu': {'kind': 'military', 'wheel': 'ndlovu-wheel', 'r': 0.6, 'track': 2.1, 'axles': [[2.2, 1], [-0.9, 0], [-2.3, 0]],
               'hw': 1.3, 'hl': 3.3, 'height': 2.6,
               'head': [(-0.74, 3.36, 1.31), (0.74, 3.36, 1.31)], 'tail': [(-1.0, -3.34, 1.6), (1.0, -3.34, 1.6)], 'beacon': (0.85, 2.1, 2.56)},
    'cashvan': {'kind': 'cashvan', 'wheel': 'cashvan-wheel', 'r': 0.42, 'track': 1.84, 'axles': [[2.25, 1], [-1.75, 0]],
                'hw': 1.1, 'hl': 3.1, 'height': 2.76, 'amber': True,
                'head': [(-0.66, 3.1, 1.08), (0.66, 3.1, 1.08)], 'tail': [(-0.86, -3.11, 1.24), (0.86, -3.11, 1.24)], 'beacon': (0, 1.05, 2.76)},
}
HELIS = {
    'heli-kss': {'kind': 'kss', 'rotor': 'heli-kss-rotor', 'tail': 'heli-kss-tail', 'hub': (0, -0.3, 1.55), 'tailHub': (-0.2, -6.78, 1.12),
                 'light': (0.7, 2.12, -1.0), 'camera': (0, 2.6, -0.92), 'bottom': -1.43, 'radius': 5.3},
    'heli-army': {'kind': 'army', 'rotor': 'heli-army-rotor', 'tail': 'heli-army-tail', 'hub': (0, 0.1, 1.9), 'tailHub': (-0.27, -9.3, 2.2),
                  'light': (1.35, 0.19, -1.0), 'camera': (0, 3.6, -1.02), 'bottom': -1.75, 'radius': 7.0},
}
BUILDERS = [
    tactical, rhino, ndlovu, heli_kss, heli_army, cashvan,
    lambda: make_wheel('tactical-wheel', 0.4, 0.3, 0.24, tread=True),
    lambda: make_wheel('cashvan-wheel', 0.42, 0.28, 0.25, tread=False, colour=C('#9aa0a6')),
    lambda: make_wheel('rhino-wheel', 0.58, 0.42, 0.3, tread=True, colour=WHITE),
    lambda: make_wheel('ndlovu-wheel', 0.6, 0.42, 0.32, tread=True, beadlock=True, colour=OLIVE),
    lambda: make_rotor('heli-kss-rotor', 3, 5.3, 0.28, GUN, YELLOW, 0.22),
    lambda: make_tail_rotor('heli-kss-tail', 2, 0.75, 0.12, GUN, WHITE),
    lambda: make_rotor('heli-army-rotor', 4, 7.0, 0.45, GUN, YELLOW, 0.32),
    lambda: make_tail_rotor('heli-army-tail', 4, 1.35, 0.2, GUN, YELLOW),
]
LIMITS = {'tactical': 7000, 'rhino': 8000, 'ndlovu': 8000, 'heli-kss': 8000, 'heli-army': 9000, 'cashvan': 7000, 'cashvan-wheel': 1600,
          'tactical-wheel': 1600, 'rhino-wheel': 1600, 'ndlovu-wheel': 1800,
          'heli-kss-rotor': 300, 'heli-kss-tail': 200, 'heli-army-rotor': 400, 'heli-army-tail': 300}


def make_units():
    blob = bytearray()
    listing = []
    for build in BUILDERS:
        scene = na.fresh()
        na.world_light(scene, (1, 1, 1), 1)
        p = build()
        if na.ONLY and p.name != na.ONLY:
            continue
        obj, data = na.finish(p, scene, lit_from=LAMP)
        # finish() keeps the uv of every corner (the lamp numbers and the atlas); export it too.
        entry = {'name': p.name, 'mount': p.mount, 'vertices': int(len(data['position'])), 'triangles': int(len(data['index']) // 3)}
        entry['min'] = [round(float(v), 3) for v in data['position'].min(0)]
        entry['max'] = [round(float(v), 3) for v in data['position'].max(0)]
        for key, arr in data.items():
            while len(blob) % 4:
                blob.append(0)
            entry[key] = [len(blob), int(arr.size)]
            blob += arr.tobytes()
        listing.append(entry)
        print('unit prop', p.name, entry['vertices'], 'vertices', entry['triangles'], 'triangles', flush=True)
        if entry['triangles'] > LIMITS[p.name]:
            raise SystemExit('%s has %d triangles, over its limit of %d' % (p.name, entry['triangles'], LIMITS[p.name]))
    vehicles = {}
    for name, v in VEHICLES.items():
        vehicles[name] = {**v, 'axles': [[round(-y, 3), s] for y, s in v['axles']], 'head': [g(a) for a in v['head']], 'tail': [g(a) for a in v['tail']], 'beacon': g(v['beacon'])}
    helis = {}
    for name, h in HELIS.items():
        helis[name] = {**h, 'hub': g(h['hub']), 'tailHub': g(h['tailHub']), 'light': g(h['light']), 'camera': g(h['camera'])}
    if not na.ONLY:
        with open(os.path.join(na.OUT, 'unit-props.bin'), 'wb') as f:
            f.write(bytes(blob))
        with open(os.path.join(na.OUT, 'unit-props.json'), 'w') as f:
            json.dump({'props': listing, 'kinds': ['trim', 'paint', 'glass', 'decal', 'lamp'], 'lamps': LAMPS, 'cells': CELLS, 'atlas': ATLAS,
                       'vehicles': vehicles, 'helis': helis, 'faces': '-z'}, f, separators=(',', ':'))
    return listing


if __name__ == '__main__':
    make_units()
    print('unit props done', na.OUT, flush=True)
