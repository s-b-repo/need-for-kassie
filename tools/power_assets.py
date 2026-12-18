# Power lines for Need for Kassie, made in Blender: the pylons and poles OpenStreetMap maps across
# Gauteng (tools/osm_power.py) and the transformers of a substation yard. Built into the barrier
# props pack by tools/barrier_assets.py, which imports POWER and ARMS from here.
#
# Blender space: x across the line (the cross-arms), -y along it (the game's +z), z up. Every model
# stands on z = 0 at its middle. ARMS gives the points the conductors hang from, in game space
# (x, y up, z): public/power.js strings the wires between them and has the same table (the pack
# listing carries it for the test).
#
# Sizes: one Eskom 400 kV line specification (Mercury-Perseus) gives towers 25 to 50 m tall with
# conductors 18 to 33 m up; the 275/400 kV lattice here is 36 m with its outer phases at 20.5 m.
# Distribution poles are 11 m, H-frames 16 m, 88/132 kV lattice towers 28.5 m and steel monopoles
# 25 m: typical figures, not measurements. All are generic: no operator or maker is depicted.
import math
from neon_assets import Prop, PLAIN, CONCRETE

GALV = (0.42, 0.44, 0.45)
GALV_DARK = (0.3, 0.31, 0.32)
INSUL = (0.26, 0.33, 0.3)       # toughened glass strings, greenish
PORCELAIN = (0.55, 0.32, 0.2)   # brown porcelain on poles
POLE = (0.5, 0.49, 0.46)        # spun concrete
WOOD = (0.28, 0.2, 0.13)
TRANSFORMER = (0.33, 0.36, 0.33)


def member(p, a, b, r=0.09, colour=GALV, sides=3):
    p.rod(a, b, r, colour, sides=sides, caps=False)


def strings(p, tips, drop, r=0.14):
    # Insulator strings hanging `drop` metres from each tip.
    for x, z in tips:
        member(p, (x, 0, z), (x, 0, z - drop), r, INSUL, sides=4)


def lattice_body(p, base, top, levels, r=0.11, braced=None):
    # A square lattice body: corner legs from +-base at the foot to +-top at levels[-1], horizontal
    # rings at each level and X bracing on the four faces of the braced panels.
    h = levels[-1]
    half = lambda z: base + (top - base) * z / h
    corners = lambda z: [(s * half(z), t * half(z), z) for s, t in ((-1, -1), (1, -1), (1, 1), (-1, 1))]
    for i in range(4):
        member(p, corners(0)[i], corners(h)[i], r)
    braced = len(levels) - 1 if braced is None else braced
    prev = 0
    for k, z in enumerate(levels):
        c = corners(z)
        for i in range(4):
            member(p, c[i], c[(i + 1) % 4], r * 0.6)
        if k < braced:
            c0 = corners(prev)
            for i in range(4):
                j = (i + 1) % 4
                member(p, c0[i], c[j], r * 0.5)
                member(p, c0[j], c[i], r * 0.5)
        prev = z


def pw_delta():
    # 275 and 400 kV self-supporting lattice with a delta head: the outer phases hang from a cross
    # beam, the middle one from a bridge between the two earth-wire peaks.
    p = Prop('delta', 'ground')
    lattice_body(p, 4.5, 1.2, [6, 12, 18, 24], r=0.16)
    for y in (-0.9, 0.9):
        member(p, (-12, y, 24.5), (12, y, 24.5), 0.12)
        member(p, (-12, y, 24.5), (-6, y, 26.2), 0.1)
        member(p, (12, y, 24.5), (6, y, 26.2), 0.1)
        member(p, (-6, y, 26.2), (6, y, 26.2), 0.1)
    for s in (-1, 1):
        member(p, (s * 1.2, -1.2, 24), (s * 6, 0, 36), 0.12)
        member(p, (s * 1.2, 1.2, 24), (s * 6, 0, 36), 0.12)
        member(p, (s * 12, 0, 24.5), (s * 6, 0, 36), 0.1)
    member(p, (-6, 0, 34), (6, 0, 34), 0.1)
    strings(p, [(-10.5, 24.5), (10.5, 24.5)], 4.0)
    strings(p, [(0, 34)], 4.0)
    return p


def pw_guyedv():
    # Eskom's guyed V: two masts from one footing, a cross beam, four guys to the ground.
    p = Prop('guyedv', 'ground')
    for s in (-1, 1):
        member(p, (0, 0, 0.5), (s * 9, 0, 30), 0.42, GALV, sides=4)
        member(p, (s * 9, 0, 30), (s * 9, 0, 32.5), 0.08)
        for t in (-1, 1):
            member(p, (s * 9, 0, 29.5), (s * 16, t * 14, 0), 0.03, GALV_DARK)
    member(p, (-13, 0, 30), (13, 0, 30), 0.32, GALV, sides=4)
    member(p, (-13, 0, 31.4), (13, 0, 31.4), 0.18, GALV, sides=4)
    p.box((1.6, 1.6, 0.6), (0, 0, 0.3), CONCRETE)
    strings(p, [(-11, 30), (0, 30), (11, 30)], 5.0)
    return p


def pw_lattice():
    # 88 and 132 kV double-circuit lattice: three cross-arms a side, an earth peak on top.
    p = Prop('lattice', 'ground')
    lattice_body(p, 2.6, 0.8, [6, 12, 17, 21, 26], r=0.11, braced=3)
    for z, L in ((17, 4.2), (21, 5.0), (25, 4.2)):
        for s in (-1, 1):
            member(p, (s * 0.85, 0, z), (s * L, 0, z), 0.08)
            member(p, (s * 0.85, 0, z + 1.4), (s * L, 0, z), 0.07)
    member(p, (0, 0, 26), (0, 0, 28.5), 0.1)
    strings(p, [(-4.2, 17), (4.2, 17), (-5.0, 21), (5.0, 21), (-4.2, 25), (4.2, 25)], 1.8, 0.1)
    return p


def pw_monopole():
    # A tapered steel pole with six arms (two circuits).
    p = Prop('monopole', 'ground')
    p.cone((0, 0, 12.5), 0.45, 0.22, 25, GALV, sides=8, caps=False)
    for z in (14, 17.5, 21):
        for s in (-1, 1):
            member(p, (0, 0, z), (s * 2.8, 0, z), 0.08, GALV, sides=4)
    strings(p, [(s * 2.8, z) for z in (14, 17.5, 21) for s in (-1, 1)], 1.2, 0.09)
    return p


def pw_hframe():
    # Two poles, a cross beam and an X brace: the common 88 kV wood or steel frame on the Highveld.
    p = Prop('hframe', 'ground')
    for s in (-1, 1):
        p.cone((s * 2.5, 0, 8), 0.2, 0.15, 16, WOOD, sides=6, caps=False)
    p.box((10.4, 0.28, 0.32), (0, 0, 14), WOOD)
    member(p, (-2.5, 0, 6), (2.5, 0, 12), 0.06, GALV_DARK)
    member(p, (2.5, 0, 6), (-2.5, 0, 12), 0.06, GALV_DARK)
    strings(p, [(-4, 13.85), (0, 13.85), (4, 13.85)], 1.05, 0.09)
    return p


def pw_pole():
    # An 11 kV to 44 kV spun-concrete pole with a cross-arm and three porcelain insulators.
    p = Prop('pole', 'ground')
    p.cone((0, 0, 5.5), 0.14, 0.1, 11, POLE, sides=6, caps=False)
    p.box((2.4, 0.1, 0.1), (0, 0, 10.2), GALV_DARK)
    for x, z in ((-1.05, 10.25), (1.05, 10.25), (0, 10.95)):
        p.cone((x, 0, z + 0.13), 0.06, 0.04, 0.26, PORCELAIN, sides=5, caps=False)
    return p


def pw_portal():
    # A substation gantry: two lattice columns and a beam with three strings.
    p = Prop('portal', 'ground')
    for s in (-1, 1):
        for t in (-1, 1):
            member(p, (s * 5 + t * 0.35, -0.35, 0), (s * 5 + t * 0.25, -0.25, 12), 0.07)
            member(p, (s * 5 + t * 0.35, 0.35, 0), (s * 5 + t * 0.25, 0.25, 12), 0.07)
        for z0, z1 in ((0, 4), (4, 8), (8, 12)):
            member(p, (s * 5 - 0.33, 0, z0), (s * 5 + 0.3, 0, z1), 0.04)
    for y in (-0.3, 0.3):
        member(p, (-6, y, 12), (6, y, 12), 0.08)
    strings(p, [(-3, 12), (0, 12), (3, 12)], 1.5, 0.1)
    return p


def pw_transformer():
    # A yard transformer: tank, radiator banks, three bushings and the conservator on top.
    p = Prop('transformer', 'ground')
    p.box((3.6, 2.4, 2.8), (0, 0, 1.6), TRANSFORMER)
    p.box((3.8, 2.6, 0.2), (0, 0, 0.1), CONCRETE)
    for s in (-1, 1):
        p.box((3.0, 0.5, 2.2), (0, s * 1.45, 1.5), GALV_DARK)
    for x in (-1.0, 0, 1.0):
        p.cone((x, 0.4, 3.45), 0.14, 0.08, 1.3, PORCELAIN, sides=6, caps=False)
    p.cone((1.2, -0.6, 3.3), 0.35, 0.35, 2.4, TRANSFORMER, sides=8, turn=_turn_x())
    return p


def _turn_x():
    from mathutils import Matrix
    return Matrix.Rotation(math.pi / 2, 4, 'Y')


def pw_catmast():
    # A railway overhead-line mast: a steel H-section 7.6 m tall with its cantilever reaching 2.9 m
    # along +x to the track's middle: the bracket tube carrying the messenger wire at 6.7 m, the
    # stay above it, and the registration arm holding the contact wire at 5.5 m.
    p = Prop('catmast', 'ground')
    p.box((0.26, 0.22, 0.3), (0, 0, 0.15), CONCRETE)
    for y in (-0.09, 0.09):
        p.box((0.24, 0.025, 7.6), (0, y, 3.8), GALV)
    p.box((0.025, 0.18, 7.6), (0, 0, 3.8), GALV)
    member(p, (0.12, 0, 5.75), (3.15, 0, 6.6), 0.045, GALV, sides=4)
    member(p, (0.12, 0, 7.15), (3.05, 0, 6.72), 0.03, GALV, sides=4)
    member(p, (2.0, 0, 6.38), (2.9, 0, 5.52), 0.03, GALV, sides=4)
    for a, b in (((0.14, 0, 5.75), (0.6, 0, 5.88)), ((0.14, 0, 7.15), (0.6, 0, 7.08))):
        member(p, a, b, 0.07, PORCELAIN, sides=6)
    member(p, (2.9, 0, 6.7), (2.9, 0, 6.6), 0.06, GALV, sides=4)
    return p


POWER = [pw_delta, pw_guyedv, pw_lattice, pw_monopole, pw_hframe, pw_pole, pw_portal, pw_transformer, pw_catmast]
POWER_LIMITS = {'delta': 520, 'guyedv': 200, 'lattice': 480, 'monopole': 260, 'hframe': 160, 'pole': 90, 'portal': 220,
                'transformer': 140, 'catmast': 140}
# Where the conductors hang, game space (x across, y up, z along the line): the bottom of each
# string, and the tips of the earth-wire peaks.
ARMS = {
    'delta': {'phases': [[-10.5, 20.5, 0], [0, 30, 0], [10.5, 20.5, 0]], 'earth': [[-6, 36, 0], [6, 36, 0]]},
    'guyedv': {'phases': [[-11, 25, 0], [0, 25, 0], [11, 25, 0]], 'earth': [[-9, 32.5, 0], [9, 32.5, 0]]},
    'lattice': {'phases': [[-4.2, 15.2, 0], [-5.0, 19.2, 0], [-4.2, 23.2, 0], [4.2, 15.2, 0], [5.0, 19.2, 0], [4.2, 23.2, 0]],
                'earth': [[0, 28.5, 0]]},
    'monopole': {'phases': [[-2.8, 12.8, 0], [-2.8, 16.3, 0], [-2.8, 19.8, 0], [2.8, 12.8, 0], [2.8, 16.3, 0], [2.8, 19.8, 0]],
                 'earth': [[0, 25, 0]]},
    'hframe': {'phases': [[-4, 12.8, 0], [0, 12.8, 0], [4, 12.8, 0]], 'earth': [[-2.5, 16, 0], [2.5, 16, 0]]},
    'pole': {'phases': [[-1.05, 10.51, 0], [0, 11.21, 0], [1.05, 10.51, 0]], 'earth': []},
    'portal': {'phases': [[-3, 10.5, 0], [0, 10.5, 0], [3, 10.5, 0]], 'earth': []},
}
