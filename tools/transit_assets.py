# Bus stops and radio masts for the barrier props pack, built by tools/barrier_assets.py, which
# imports TRANSIT and TRANSIT_LIMITS from here. Blender space: x right, -y front (game +z), z up.
#
# The bus shelter is the common South African municipal kind: a steel frame about 4 m long and
# 1.6 m deep, a monopitch roof, a glazed back, a bench, and a lit advertising panel at one end
# (blank: no real advertiser). The stop pole carries a plain plate with no operator's name or mark.
#
# Cell masts in Gauteng are mostly 25 to 30 m: three-legged lattice towers, tapered monopoles, and
# monopoles dressed as palm trees in suburbs, each with three sectors of panel antennas and an
# equipment cabinet at the foot. Heights where OpenStreetMap tags them stretch the model in game.
import math
from neon_assets import Prop, PLAIN, PANEL, SCREEN, CONCRETE, turn_x, turn_z
from street_assets import flat

FRAME = (0.2, 0.22, 0.24)
ROOF = (0.55, 0.57, 0.58)
GLASS = (0.06, 0.08, 0.09)
SEAT = (0.32, 0.34, 0.36)
PLATE = (0.82, 0.83, 0.8)
BAND = (0.06, 0.28, 0.5)
GALV = (0.42, 0.44, 0.45)
ANTENNA = (0.78, 0.79, 0.77)
CABINET = (0.62, 0.64, 0.6)
TRUNK = (0.36, 0.27, 0.18)
FROND = (0.24, 0.42, 0.15)
FROND_DARK = (0.15, 0.3, 0.1)
SECTOR = (0.17, 0.28, 0.14)  # panels painted to hide among the fronds

# turn_x/turn_z take degrees.
# Model heights, so barriers.js can stretch a mast to a tagged height.
MASTS = {'mastlattice': 30.0, 'mastpole': 25.0, 'mastpalm': 20.0}


def ts_busstop():
    # A stop pole on the kerb: the plate faces along the road (both ways), x along the kerb.
    p = Prop('busstop', 'street')
    p.cone((0, 0, 1.4), 0.04, 0.04, 2.8, FRAME, sides=6, caps=False)
    p.box((0.5, 0.03, 0.62), (0.27, 0, 2.45), PLATE)
    for y in (-0.016, 0.016):
        s = 1 if y > 0 else -1
        flat(p, [(0.03, y, 2.6), (0.51, y, 2.6), (0.51, y, 2.72), (0.03, y, 2.72)][::s], BAND)
    return p


def ts_shelter():
    # Open to the road at -y: 4 m along x, 1.6 m deep, 2.5 m high at the front.
    p = Prop('shelter', 'street')
    L, D = 4.0, 1.6
    for x in (-L / 2 + 0.05, L / 2 - 0.05):
        for y in (-D / 2 + 0.1, D / 2 - 0.05):
            p.box((0.08, 0.08, 2.4 if y < 0 else 2.2), (x, y, 1.2 if y < 0 else 1.1), FRAME)
    # The roof falls to the back.
    p.box((L + 0.3, D + 0.3, 0.08), (0, 0, 2.38), ROOF, turn=turn_x(-6))
    # The glazed back and the end at +x; the lit panel at -x.
    flat(p, [(-L / 2, D / 2 - 0.05, 0.15), (L / 2, D / 2 - 0.05, 0.15), (L / 2, D / 2 - 0.05, 2.1), (-L / 2, D / 2 - 0.05, 2.1)], GLASS, SCREEN, both=True)
    flat(p, [(L / 2 - 0.05, -D / 2 + 0.3, 0.15), (L / 2 - 0.05, D / 2 - 0.05, 0.15), (L / 2 - 0.05, D / 2 - 0.05, 2.1), (L / 2 - 0.05, -D / 2 + 0.3, 2.1)], GLASS, SCREEN, both=True)
    p.box((0.16, 1.25, 1.85), (-L / 2 + 0.05, 0.1, 1.15), FRAME)
    for x in (-L / 2 - 0.035, -L / 2 + 0.135):
        s = 1 if x > -L / 2 else -1
        flat(p, [(x, -0.48, 0.32), (x, 0.68, 0.32), (x, 0.68, 1.98), (x, -0.48, 1.98)][::s], (0.92, 0.9, 0.82), PANEL)
    # The bench along the back.
    p.box((L - 0.8, 0.4, 0.05), (0.2, D / 2 - 0.35, 0.46), SEAT)
    for x in (-1.2, 0.2, 1.6):
        p.box((0.05, 0.3, 0.44), (x, D / 2 - 0.35, 0.22), FRAME)
    p.box((L, D, 0.1), (0, 0, 0.05), CONCRETE)
    return p


def sectors(p, z, r, colour=ANTENNA, size=(0.3, 0.12, 1.4)):
    # Three sectors of two panel antennas, 120 degrees apart.
    for k in range(3):
        a = math.radians(90 + 120 * k)
        for d in (-0.35, 0.35):
            x, y = r * math.cos(a) - d * math.sin(a), r * math.sin(a) + d * math.cos(a)
            p.box(size, (x, y, z), colour, turn=turn_z(math.degrees(a) + 90))


def cabinet(p):
    p.box((1.2, 0.8, 1.6), (3.2, 0.5, 0.8), CABINET)
    p.box((1.6, 1.2, 0.12), (3.2, 0.5, 0.06), CONCRETE)


def ts_mastlattice():
    # A three-legged lattice tower: legs from 1.6 m apart at the foot to 0.5 m at the top.
    p = Prop('mastlattice', 'ground')
    H = MASTS['mastlattice']
    legs = lambda z: [((1.6 - 1.1 * z / H) * math.cos(a), (1.6 - 1.1 * z / H) * math.sin(a), z) for a in (math.radians(90), math.radians(210), math.radians(330))]
    for i in range(3):
        p.rod(legs(0)[i], legs(H)[i], 0.07, GALV, sides=3, caps=False)
    levels = [0, 4, 8, 12, 16, 20, 24, 28, H]
    for a, b in zip(levels, levels[1:]):
        la, lb = legs(a), legs(b)
        for i in range(3):
            j = (i + 1) % 3
            p.rod(la[i], lb[j], 0.035, GALV, sides=3, caps=False)
            p.rod(lb[i], lb[j], 0.035, GALV, sides=3, caps=False)
    # The head frame, the sectors on it and two microwave dishes lower down.
    for i in range(3):
        a, b = legs(H - 1.5)[i], legs(H - 1.5)[(i + 1) % 3]
        p.rod((a[0] * 2.2, a[1] * 2.2, a[2]), (b[0] * 2.2, b[1] * 2.2, b[2]), 0.05, GALV, sides=3, caps=False)
    sectors(p, H - 1.5, 1.2)
    for a, z in ((math.radians(30), 22.5), (math.radians(200), 19.5)):
        x, y = 0.8 * math.cos(a), 0.8 * math.sin(a)
        p.cone((x, y, z), 0.45, 0.45, 0.3, ANTENNA, sides=10, turn=turn_z(math.degrees(a) + 90) @ turn_x(90))
    p.cone((0, 0, H + 1.2), 0.04, 0.02, 2.4, GALV, sides=4, caps=False)
    cabinet(p)
    return p


def ts_mastpole():
    # A tapered monopole with a triangular head frame and three sectors.
    p = Prop('mastpole', 'ground')
    H = MASTS['mastpole']
    p.cone((0, 0, H / 2), 0.42, 0.22, H, GALV, sides=8, caps=False)
    for k in range(3):
        a, b = math.radians(90 + 120 * k), math.radians(90 + 120 * (k + 1))
        p.rod((1.3 * math.cos(a), 1.3 * math.sin(a), H - 1.4), (1.3 * math.cos(b), 1.3 * math.sin(b), H - 1.4), 0.05, GALV, sides=3, caps=False)
        p.rod((0, 0, H - 1.4), (1.3 * math.cos(a), 1.3 * math.sin(a), H - 1.4), 0.05, GALV, sides=3, caps=False)
    sectors(p, H - 1.2, 1.25)
    p.cone((0, 0, H + 0.1), 0.24, 0.05, 0.2, GALV, sides=8, caps=True)
    cabinet(p)
    return p


def ts_mastpalm():
    # A monopole dressed as a palm: a brown trunk, fronds drooping from the crown and the panels
    # painted green among them.
    p = Prop('mastpalm', 'ground')
    H = MASTS['mastpalm']
    p.cone((0, 0, H / 2), 0.38, 0.24, H, TRUNK, sides=7, caps=False)
    for k in range(14):
        a = math.radians(k * 360 / 14 + (11 if k % 2 else 0))
        up = 0.45 if k % 2 else 0.1
        L = 4.2 if k % 2 else 4.8
        ca, sa_ = math.cos(a), math.sin(a)
        base = (0.2 * ca, 0.2 * sa_, H - 0.3 + up)
        mid = (L * 0.55 * ca, L * 0.55 * sa_, H + 0.9 + up)
        tip = (L * ca, L * sa_, H - 0.7 + up)
        w = 0.55
        side = (-sa_ * w, ca * w, 0)
        colour = FROND if k % 2 else FROND_DARK
        flat(p, [base, (mid[0] - side[0], mid[1] - side[1], mid[2]), (mid[0] + side[0], mid[1] + side[1], mid[2])], colour, both=True)
        flat(p, [(mid[0] - side[0], mid[1] - side[1], mid[2]), tip, (mid[0] + side[0], mid[1] + side[1], mid[2])], colour, both=True)
    sectors(p, H - 1.0, 0.55, SECTOR, (0.26, 0.1, 1.2))
    p.cone((0, 0, H + 0.6), 0.3, 0.05, 1.2, FROND_DARK, sides=6, caps=False)
    cabinet(p)
    return p


TRANSIT = [ts_busstop, ts_shelter, ts_mastlattice, ts_mastpole, ts_mastpalm]
TRANSIT_LIMITS = {'busstop': 60, 'shelter': 260, 'mastlattice': 520, 'mastpole': 220, 'mastpalm': 300}
