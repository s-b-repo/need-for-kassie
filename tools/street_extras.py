# More of the street for Need for Kassie, made in Blender: the things a city leaves on its
# pavements and round its building sites, and a second, rounder set of people.
#
#   blender -b --factory-startup -P tools/street_extras.py -- [extras] [people2] [--out DIR] [--only NAME]
#
# With no stage named, both run. Output (default public/assets/):
#   extras-props.bin/json   cctv, bags, litter, skip, cone, barrier, sign_works, scaffold, sandpile, brickstack
#   people2.bin/json        eight figures of about a thousand triangles, in the layout of people.bin
#
# Shares its helpers and file format with tools/neon_assets.py and tools/street_assets.py.
# Everything is original and generic: no real brand, sign maker or person is depicted.
import bpy, bmesh, sys, os, json, math, random
from mathutils import Vector, Matrix
import numpy as np

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import neon_assets as na
import street_assets as sa
from neon_assets import Prop, PLAIN, STEEL, STEEL_DARK, ZINC, BLACK, CONCRETE, RUST, WHITE, turn_x, turn_y, turn_z
from street_assets import flat

argv = na.argv
OUT, ONLY = na.OUT, na.ONLY
STAGES = [a for a in argv if a in ('extras', 'people2')] or ['extras', 'people2']

# ---- street extras ------------------------------------------------------------------------------
# Blender space: x to the right, -y to the front (the game's +z), z up. Each stands on the origin.
# Mount 'street' is shaded by the ground under it alone: these stand in the open, seen from all sides.
ORANGE, RED, SIGN_YELLOW = (0.9, 0.2, 0.02), (0.62, 0.03, 0.03), (0.95, 0.68, 0.04)
BAG, TIMBER, SAND, BRICK = (0.016, 0.017, 0.02), (0.5, 0.36, 0.2), (0.62, 0.5, 0.32), (0.48, 0.17, 0.1)

def tub(p, size, at, colour, turn=None, taper=1.0, drop='bottom'):
    # A box without the face nobody sees, narrower at the foot if taper < 1.
    part = bmesh.new()
    bmesh.ops.create_cube(part, size=1, matrix=Matrix.Diagonal((*size, 1)))
    part.faces.ensure_lookup_table()
    want = {'bottom': Vector((0, 0, -1)), 'top': Vector((0, 0, 1)), 'back': Vector((0, 1, 0))}[drop]
    bmesh.ops.delete(part, geom=[f for f in part.faces if f.normal.dot(want) > 0.9], context='FACES')
    for v in part.verts:
        if v.co.z < 0:
            v.co.x *= taper
            v.co.y *= taper
    m = Matrix.Translation(at)
    if turn is not None:
        m = m @ turn
    p.take(part, colour, PLAIN, m)

def extra_cctv():
    # A bullet camera on a bracket. Origin: the middle of the back of its plate, which goes
    # against the post or wall. The camera looks forward and a little down.
    p = Prop('cctv', 'free')
    p.box((0.12, 0.016, 0.18), (0, -0.008, 0), STEEL)
    p.rod((0, -0.016, 0.02), (0, -0.3, 0.02), 0.016, STEEL, sides=4, caps=False)
    p.box((0.05, 0.05, 0.07), (0, -0.3, -0.005), STEEL_DARK)
    aim = turn_x(-18)
    at = Vector((0, -0.34, -0.1))
    p.box((0.11, 0.3, 0.1), at, (0.86, 0.87, 0.88), turn=aim)
    # A hood over the body, standing out past the lens.
    p.box((0.135, 0.36, 0.012), at + aim @ Vector((0, -0.045, 0.06)), (0.8, 0.81, 0.82), turn=aim)
    p.cone(at + aim @ Vector((0, -0.156, 0)), 0.036, 0.036, 0.014, BLACK, sides=6, turn=aim @ turn_x(90))
    p.cone(at + aim @ Vector((0, -0.165, 0)), 0.018, 0.018, 0.006, (0.1, 0.16, 0.3), sides=5, turn=aim @ turn_x(90))
    p.rod(at + aim @ Vector((0, 0.15, -0.02)), (0, -0.02, -0.07), 0.008, BLACK, sides=3, caps=False)
    return p

GLOSS = 1  # face kind: shiny plastic (streetExtras.js draws it with a low roughness)

def bag(p, rnd, x, y, r, squash, colour, lean=0.0):
    # One black refuse bag: a soft, lumpy body sagging onto the pavement, gathered at the top into a
    # neck and tied off in a knot with two ears. Smooth all over, so it reads as plastic, not stone.
    part = bmesh.new()
    bmesh.ops.create_uvsphere(part, u_segments=10, v_segments=5, radius=r)
    lumps = [(Vector((rnd.uniform(-1, 1), rnd.uniform(-1, 1), rnd.uniform(-0.3, 0.8))).normalized(), rnd.uniform(0.05, 0.12)) for _ in range(3)]
    top_z = max(v.co.z for v in part.verts)
    for v in part.verts:
        d = v.co.normalized()
        bulge = 1 + sum(k * max(0.0, d.dot(a)) ** 3 for a, k in lumps) + rnd.uniform(-0.025, 0.025)
        v.co *= bulge
        # The bottom sags flat on the ground and spreads a little.
        if v.co.z < -r * 0.45:
            v.co.x *= 1.08; v.co.y *= 1.08
        v.co.z = max(v.co.z * squash, -r * 0.5)
    # The gathered neck: the pole and the ring under it drawn in and up.
    ring = sorted({round(v.co.z, 4) for v in part.verts})
    for v in part.verts:
        if v.co.z >= ring[-1] - 1e-4:
            v.co = Vector((0, 0, r * squash + 0.1))
        elif v.co.z >= ring[-2] - 1e-4:
            v.co.x *= 0.32; v.co.y *= 0.32; v.co.z += 0.035
    low = min(v.co.z for v in part.verts)
    bmesh.ops.delete(part, geom=[f for f in part.faces if all(v.co.z < low + 0.01 for v in f.verts)], context='FACES')
    # Leaning on its neighbours, and lifted so its lowest point stays on the pavement.
    tilt = turn_z(rnd.uniform(0, 360)) @ turn_x(lean)
    m = Matrix.Translation((x, y, -min((tilt @ v.co).z for v in part.verts))) @ tilt
    p.take(part, colour, GLOSS, m)
    # The knot and its two ears.
    top = r * squash + 0.1
    knot = bmesh.new()
    bmesh.ops.create_icosphere(knot, subdivisions=0, radius=0.034)
    p.take(knot, colour, GLOSS, m @ Matrix.Translation((0, 0, top)) @ Matrix.Diagonal((1, 0.8, 0.85, 1)))
    for side in (-1, 1):
        ear = bmesh.new()
        bmesh.ops.create_cone(ear, cap_ends=False, segments=3, radius1=0.028, radius2=0.004, depth=0.09)
        p.take(ear, colour, GLOSS, m @ Matrix.Translation((side * 0.035, 0, top + 0.03)) @ turn_y(side * 55) @ Matrix.Translation((0, 0, 0.04)) @ Matrix.Diagonal((1, 0.35, 1, 1)))

def extra_bags():
    # Rubbish put out for collection: three black bags, a carton and a couple of scraps. About 1.2 m across.
    p = Prop('bags', 'street')
    rnd = random.Random(41)
    for x, y, r, squash, lean in ((-0.3, -0.05, 0.32, 0.82, 4), (0.28, 0.08, 0.3, 0.74, -8), (0.02, -0.34, 0.26, 0.72, 12)):
        tone = rnd.uniform(0.9, 1.6)
        bag(p, rnd, x, y, r, squash, tuple(c * tone for c in BAG), lean)
    tub(p, (0.36, 0.28, 0.24), (0.5, -0.38, 0.12), (0.5, 0.38, 0.24), turn=turn_z(24))
    flat(p, [(-0.62, -0.5, 0.012), (-0.38, -0.56, 0.012), (-0.33, -0.36, 0.012), (-0.57, -0.3, 0.012)], (0.8, 0.8, 0.76))
    flat(p, [(0.12, -0.66, 0.012), (0.3, -0.62, 0.012), (0.27, -0.52, 0.012), (0.09, -0.56, 0.012)], (0.2, 0.45, 0.7))
    return p

def extra_litter():
    # What the wind leaves in a gutter: paper, packets and flattened bottles, on a card a metre across.
    p = Prop('litter', 'free')
    rnd = random.Random(8)
    kinds = [((0.86, 0.86, 0.82), 0.2, 0.14), ((0.75, 0.12, 0.1), 0.12, 0.08), ((0.2, 0.5, 0.75), 0.07, 0.2), ((0.85, 0.7, 0.15), 0.11, 0.09),
             ((0.8, 0.8, 0.78), 0.15, 0.11), ((0.25, 0.55, 0.3), 0.06, 0.18), ((0.55, 0.42, 0.28), 0.22, 0.16), ((0.9, 0.9, 0.9), 0.09, 0.07)]
    for k, (colour, w, d) in enumerate(kinds):
        a = k * 0.785 + rnd.uniform(-0.3, 0.3)
        r = rnd.uniform(0.12, 0.45)
        m = Matrix.Translation((math.cos(a) * r, math.sin(a) * r, 0.008 + k * 0.0006)) @ turn_z(rnd.uniform(0, 360))
        flat(p, [tuple(m @ Vector(c)) for c in ((-w / 2, -d / 2, 0), (w / 2, -d / 2, 0), (w / 2, d / 2, 0), (-w / 2, d / 2, 0))], colour)
    return p

def extra_skip():
    # An open builder's skip, half full. 3.2 m long, 1.7 m wide. Its long side faces the front.
    p = Prop('skip', 'street')
    L, W, H, foot = 3.2, 1.7, 1.25, 0.14
    paint, inside = (0.78, 0.5, 0.04), (0.2, 0.15, 0.08)
    bx, by = L / 2 - 0.5, W / 2 - 0.12                    # the floor is shorter than the rim
    top = [(-L / 2, -W / 2), (L / 2, -W / 2), (L / 2, W / 2), (-L / 2, W / 2)]
    base = [(-bx, -by), (bx, -by), (bx, by), (-bx, by)]
    t = 0.05
    for k in range(4):
        a, b, c, d = top[k], top[(k + 1) % 4], base[(k + 1) % 4], base[k]
        flat(p, [(d[0], d[1], foot), (c[0], c[1], foot), (b[0], b[1], H), (a[0], a[1], H)], paint)
        ia, ib = (a[0] * (1 - t), a[1] * (1 - 2 * t)), (b[0] * (1 - t), b[1] * (1 - 2 * t))
        flat(p, [(ia[0], ia[1], H), (ib[0], ib[1], H), (c[0] * 0.96, c[1] * 0.94, foot + 0.04), (d[0] * 0.96, d[1] * 0.94, foot + 0.04)], inside)
        flat(p, [(a[0], a[1], H), (b[0], b[1], H), (ib[0], ib[1], H), (ia[0], ia[1], H)], tuple(c * 0.8 for c in paint))
    for y in (-by + 0.12, by - 0.12):
        tub(p, (2 * bx - 0.1, 0.12, foot), (0, y, foot / 2), STEEL_DARK)
    # Lifting lugs, and the rubble and timber thrown in.
    for x in (-L / 2 + 0.34, L / 2 - 0.34):
        for y in (-W / 2 - 0.02, W / 2 + 0.02):
            p.rod((x, y * 0.97, H - 0.34), (x, y * 1.04, H - 0.34), 0.035, STEEL_DARK, sides=4, caps=False)
            flat(p, [(x - 0.035, y * 1.04, H - 0.375), (x + 0.035, y * 1.04, H - 0.375), (x + 0.035, y * 1.04, H - 0.305), (x - 0.035, y * 1.04, H - 0.305)][::(1 if y < 0 else -1)], STEEL_DARK)
    rnd = random.Random(3)
    n = 3
    def fill(i, j):
        r = random.Random(i * 7 + j * 13)
        x, y = (i / n - 0.5) * (L - 0.5), (j / 2 - 0.5) * (W - 0.3)
        return (x, y, H * (0.62 if 0 < i < n else 0.48) + r.uniform(-0.1, 0.16))
    for i in range(n):
        for j in range(2):
            tone = rnd.uniform(0.6, 1.0)
            flat(p, [fill(i, j), fill(i + 1, j), fill(i + 1, j + 1), fill(i, j + 1)], (0.36 * tone, 0.34 * tone, 0.31 * tone))
    p.box((1.5, 0.11, 0.035), (0.4, 0.1, H * 0.8), TIMBER, turn=turn_z(22) @ turn_y(-14))
    p.box((0.6, 0.45, 0.07), (-0.7, -0.2, H * 0.74), (0.62, 0.6, 0.56), turn=turn_z(-30) @ turn_x(20))
    return p

def extra_cone():
    # A road cone with a reflective collar. 0.7 m tall.
    p = Prop('cone', 'street')
    tub(p, (0.36, 0.36, 0.035), (0, 0, 0.0175), ORANGE)
    r = lambda z: 0.135 - 0.105 * (z - 0.035) / 0.665
    for z0, z1, colour in ((0.035, 0.3, ORANGE), (0.3, 0.46, (0.9, 0.9, 0.88)), (0.46, 0.7, ORANGE)):
        p.cone((0, 0, (z0 + z1) / 2), r(z0), r(z1), z1 - z0, colour, sides=8, caps=False)
    flat(p, [(math.cos(k * math.pi / 4) * r(0.7), math.sin(k * math.pi / 4) * r(0.7), 0.7) for k in range(8)], (0.55, 0.12, 0.02))
    return p

def extra_barrier():
    # A water-filled road barrier in red and white lengths. 2 m long, 0.9 m tall.
    p = Prop('barrier', 'street')
    section = [(-0.24, 0.0), (-0.24, 0.16), (-0.09, 0.42), (-0.075, 0.9), (0.075, 0.9), (0.09, 0.42), (0.24, 0.16), (0.24, 0.0)]
    n = 4
    for k in range(n):
        x0, x1 = -1 + 2 * k / n, -1 + 2 * (k + 1) / n
        colour = RED if k % 2 == 0 else (0.88, 0.88, 0.86)
        for (y0, z0), (y1, z1) in zip(section, section[1:]):
            flat(p, [(x0, y0, z0), (x1, y0, z0), (x1, y1, z1), (x0, y1, z1)], colour)
    for x, order in ((-1, -1), (1, 1)):
        ring = [(x, y, z) for y, z in section][::order]
        flat(p, [ring[0], ring[7], ring[6], ring[1]], RED if x < 0 else (0.88, 0.88, 0.86))
        flat(p, [ring[1], ring[6], ring[5], ring[2]], RED if x < 0 else (0.88, 0.88, 0.86))
        flat(p, [ring[2], ring[5], ring[4], ring[3]], RED if x < 0 else (0.88, 0.88, 0.86))
    return p

def extra_sign_works():
    # A temporary warning board on a folding frame, weighed down with a sandbag: a red triangle
    # with a plain exclamation mark. 1.25 m tall.
    p = Prop('sign_works', 'street')
    lean = turn_x(-12)
    c = Vector((0, -0.1, 0.78))
    tri = lambda s, y: [tuple(c + lean @ Vector((x * s, y, z * s))) for x, z in ((-0.43, -0.25), (0.43, -0.25), (0, 0.5))]
    flat(p, tri(1.0, 0), RED)
    flat(p, tri(0.72, -0.004), SIGN_YELLOW)
    flat(p, tri(1.0, 0.012)[::-1], (0.4, 0.41, 0.42))
    put = lambda pts: [tuple(c + lean @ Vector((x, -0.008, z))) for x, z in pts]
    flat(p, put([(-0.028, -0.02), (0.028, -0.02), (0.036, 0.22), (-0.036, 0.22)]), BLACK)
    flat(p, put([(-0.03, -0.12), (0.03, -0.12), (0.03, -0.06), (-0.03, -0.06)]), BLACK)
    for x in (-0.36, 0.36):
        p.rod((x, -0.3, 0), (x * 0.8, -0.04, 0.62), 0.014, ZINC, sides=3, caps=False)
        p.rod((x, 0.32, 0), (x * 0.8, -0.02, 0.62), 0.014, ZINC, sides=3, caps=False)
    p.rod((-0.36, 0.32, 0.03), (0.36, 0.32, 0.03), 0.012, ZINC, sides=3, caps=False)
    part = bmesh.new()
    bmesh.ops.create_cube(part, size=1, matrix=Matrix.Diagonal((0.42, 0.24, 0.1, 1)))
    rnd = random.Random(2)
    for v in part.verts:
        v.co += Vector((rnd.uniform(-0.03, 0.03), rnd.uniform(-0.03, 0.03), 0.02 if v.co.z > 0 else 0))
    p.take(part, (0.72, 0.66, 0.5), PLAIN, Matrix.Translation((0, 0.3, 0.07)) @ turn_z(8))
    return p

def extra_scaffold():
    # One bay of tube scaffold: 2.5 m wide, 2 m high, 1.2 m deep, boarded at the top. Bays stack:
    # the rail at mid height guards the deck of the bay below. Origin at the foot of the side
    # against the building, in the middle; the bay stands out to the front.
    p = Prop('scaffold', 'street')
    w, hgt, d, r = 2.5, 2.0, 1.2, 0.026
    tube = (0.5, 0.52, 0.54)
    xs, ys = (-w / 2 + r, w / 2 - r), (-r, -d + r)
    for x in xs:
        for y in ys:
            p.rod((x, y, 0), (x, y, hgt), r, tube, sides=4, caps=False)
            flat(p, [(x - 0.08, y - 0.08, 0.004), (x + 0.08, y - 0.08, 0.004), (x + 0.08, y + 0.08, 0.004), (x - 0.08, y + 0.08, 0.004)], STEEL)
        p.rod((x, ys[0], hgt - 0.12), (x, ys[1], hgt - 0.12), r, tube, sides=4, caps=False)
        p.rod((x, ys[0], 0.25), (x, ys[1], hgt - 0.3), r * 0.9, tube, sides=3, caps=False)
    for y in ys:
        p.rod((xs[0], y, hgt - 0.17), (xs[1], y, hgt - 0.17), r, tube, sides=4, caps=False)
    p.rod((xs[0], ys[1], 1.0), (xs[1], ys[1], 1.0), r, tube, sides=4, caps=False)
    p.rod((xs[0], ys[0], 0.2), (xs[1], ys[0], hgt - 0.35), r * 0.9, tube, sides=3, caps=False)
    rnd = random.Random(9)
    for k in range(3):
        tone = rnd.uniform(0.8, 1.1)
        tub(p, (w - 0.02, 0.36, 0.04), (0, -d / 2 + (k - 1) * 0.385, hgt - 0.07), tuple(c * tone for c in TIMBER), drop='bottom')
    flat(p, [(xs[0], ys[1] - 0.03, hgt - 0.05), (xs[1], ys[1] - 0.03, hgt - 0.05), (xs[1], ys[1] - 0.03, hgt + 0.1), (xs[0], ys[1] - 0.03, hgt + 0.1)], TIMBER, both=True)
    return p

def extra_sandpile():
    # A load of building sand tipped on the pavement, with a spade left standing in it. 1.8 m across.
    p = Prop('sandpile', 'street')
    rnd = random.Random(14)
    sides = 8
    ring = lambda rad, z, k: (math.cos(k * 2 * math.pi / sides) * rad * rnd.uniform(0.88, 1.12), math.sin(k * 2 * math.pi / sides) * rad * rnd.uniform(0.88, 1.12), z)
    foot = [ring(0.9, 0.0, k) for k in range(sides)]
    mid = [ring(0.48, 0.34, k + 0.5) for k in range(sides)]
    peak = (0.05, -0.03, 0.6)
    for k in range(sides):
        j = (k + 1) % sides
        tone = rnd.uniform(0.88, 1.06)
        colour = tuple(c * tone for c in SAND)
        flat(p, [foot[k], foot[j], mid[k]], colour)
        flat(p, [foot[j], mid[j], mid[k]], colour)
        flat(p, [mid[k], mid[j], peak], tuple(c * 1.05 for c in colour))
    p.rod((0.5, -0.35, 0.12), (0.72, -0.5, 1.05), 0.018, TIMBER, sides=3)
    flat(p, [(0.4, -0.42, 0.02), (0.56, -0.24, 0.02), (0.6, -0.3, 0.3), (0.45, -0.46, 0.3)], STEEL, both=True)
    return p

def extra_brickstack():
    # Bricks on a pallet, the top course part used, and two lying loose. 1.1 m across.
    p = Prop('brickstack', 'street')
    p.box((1.1, 0.9, 0.12), (0, 0, 0.06), TIMBER)
    rnd = random.Random(6)
    z = 0.12
    for k, (sx, sy) in enumerate(((1.0, 0.8), (1.0, 0.8), (0.66, 0.8))):
        tone = rnd.uniform(0.85, 1.12)
        tub(p, (sx, sy, 0.21), ((sx - 1.0) / 2, 0, z + 0.105), tuple(c * tone for c in BRICK), drop='bottom')
        z += 0.215
    p.box((0.22, 0.105, 0.07), (0.78, -0.42, 0.035), BRICK, turn=turn_z(35))
    return p

EXTRAS = [extra_cctv, extra_bags, extra_litter, extra_skip, extra_cone, extra_barrier, extra_sign_works, extra_scaffold, extra_sandpile, extra_brickstack]
LIMITS = {'cctv': 120, 'bags': 340, 'litter': 16, 'skip': 120, 'cone': 80, 'barrier': 80, 'sign_works': 80, 'scaffold': 140, 'sandpile': 60, 'brickstack': 60}

def make_extras():
    listing = sa.export_props(EXTRAS, 'extras-props', {
        'kinds': ['plain', 'gloss'],
        'faces': '+z',
        # Where each one goes. Offsets are in the game's axes (x right, y up, z forward).
        'place': {
            'cctv': 'origin is the back of the wall plate: put it on the surface of a post or wall (the post radius out from its axis), about 5 m up, facing along +z. The camera reaches 0.54 m forward and hangs 0.2 m below the origin.',
            'scaffold': 'origin is the foot of the side against the building, in the middle; the bay stands 1.25 m out (+z) and 2 m up, boards on top, guard rail on the outer side. Stack the next bay at y + 2.',
            'litter': 'a flat card; lay it 1 cm above the road or pavement.',
        },
    })
    for entry in listing:
        limit = LIMITS[entry['name']]
        if entry['triangles'] > limit:
            raise SystemExit('%s has %d triangles, over its limit of %d' % (entry['name'], entry['triangles'], limit))
    return listing

# ---- people, second set --------------------------------------------------------------------------
# Rounder figures in the layout of people.bin, about a thousand triangles each, for a walk that
# bends at the knee and the elbow. All are built on one skeleton, standing with limbs straight
# down and facing the game's +z; a child is the same skeleton with a child's proportions, to be
# drawn at its "scale". part: 0 top, 1 trousers or skirt, 2 skin, 3 hair and shoes.
# limb: 0 none, 1 and 2 legs, 3 and 4 arms (left, right). A skirt is limb 0, so it never splits.
TOP, LEGS, SKIN, DARK = 0, 1, 2, 3
JOINTS = {'hip': 0.86, 'knee': 0.47, 'shoulder': 1.38, 'elbow': 1.10, 'legX': 0.10}
NECK = 1.47

def loft(bm, layer, rings, sides, code, cap_top=True, cap_bottom=True, frame=None):
    # rings: (height, centre x, centre forward, radius x, radius forward), from the bottom up.
    # Faces are wound to look outward. With ten sides, one vertex of each ring faces dead ahead.
    loops = []
    for z, cx, cf, rx, rf in rings:
        loop = []
        for k in range(sides):
            a = 2 * math.pi * (k + 0.5) / sides
            co = Vector((cx + rx * math.cos(a), -(cf + rf * math.sin(a)), z))
            loop.append(bm.verts.new(frame @ co if frame else co))
        loops.append(loop)
    faces = []
    for a, b in zip(loops, loops[1:]):
        for k in range(sides):
            j = (k + 1) % sides
            faces.append(bm.faces.new((a[k], b[k], b[j], a[j])))
    if cap_bottom:
        faces.append(bm.faces.new(loops[0]))
    if cap_top:
        faces.append(bm.faces.new(loops[-1][::-1]))
    for f in faces:
        f[layer] = code
    return loops

# Turns a loft on its side: what was up runs forward, what was forward points down.
FORWARD = Matrix(((1, 0, 0, 0), (0, 0, -1, 0), (0, 1, 0, 0), (0, 0, 0, 1)))

def figure(name, g):
    bm = bmesh.new()
    layer = bm.faces.layers.int.new('code')
    code = lambda part, limb=0: part + 4 * limb
    sh, ch, wa, wd, hip, hd = g['shoulder'], g['chest'], g['waist'], g['waist_deep'], g['hip'], g['hip_deep']
    belly, bust = g.get('belly', 0), g.get('bust', 0)
    grow = lambda ring, k: (ring[0], ring[1], ring[2], ring[3] * k, ring[4] * k)
    th, cr, ar = g['thigh'], g['calf'], g['arm']
    ax = sh + ar * 0.1
    # The hips are as wide as the thighs that hang from them.
    hipw = max(hip, JOINTS['legX'] + th * 0.98)
    waist = (0.955, 0, belly * 0.6, (hipw + wa) / 2 + belly * 0.3, (hd + wd) / 2 + belly * 0.8)

    # Trunk, from the hips to the root of the neck. A top worn with a skirt is tucked into it;
    # over trousers it hangs outside. Either way the two cloths keep a clear gap, so neither
    # shows through the other.
    hem = g.get('skirt')
    loft(bm, layer, [
        (0.86, 0, 0, hipw * 0.98, hd * 0.98) if hem else (0.84, 0, 0, hipw * 1.03, max(hd, th * 1.07) * 1.04), waist,
        (1.05, 0, belly * 0.8, wa + belly * 0.3, wd + belly),
        (1.17, 0, 0.005 + bust * 0.5 + belly * 0.3, (wa + sh) / 2 * 0.98, (wd + ch) / 2 + bust * 0.5 + belly * 0.4),
        (1.28, 0, 0.008 + bust, sh * 0.97, ch + bust),
        (1.37, 0, 0, sh, ch * 0.9),
        (1.415, 0, -0.004, sh * 0.8, ch * 0.78),
        (1.45, 0, -0.005, sh * 0.42, ch * 0.62),
        (NECK, 0, -0.005, 0.062, 0.064),
    ], 10, code(TOP), cap_top=False, cap_bottom=False)

    # Trousers to the waistband, or a skirt to its hem.
    if hem:
        loft(bm, layer, [
            (hem, 0, 0, hipw + 0.06, hd + 0.115), ((hem + 0.86) / 2, 0, 0, hipw + 0.03, hd + 0.06),
            (0.86, 0, 0, hipw * 1.05, hd * 1.08), grow(waist, 1.07),
        ], 10, code(LEGS), cap_top=False)
    else:
        loft(bm, layer, [(0.765, 0, 0, hipw * 0.45, th * 0.8), (0.8, 0, 0, hipw * 0.985, th * 1.07), (0.9, 0, 0, hipw * 0.96, hd * 0.95), grow(waist, 0.94)], 10, code(LEGS), cap_top=False)

    # Neck and head in one piece: jaw, cheek, nose, brow, crown. No features, so no expression.
    hs = g.get('head', 1.0)
    H = lambda z, cf, rx, rf: (NECK + (z - NECK) * hs, 0, cf * hs, rx * hs, rf * hs)
    head = loft(bm, layer, [
        (1.44, 0, 0, 0.052, 0.055), H(1.5, 0.004, 0.05, 0.056), H(1.522, 0.014, 0.058, 0.07), H(1.545, 0.016, 0.066, 0.084),
        H(1.59, 0.014, 0.073, 0.092), H(1.635, 0.012, 0.077, 0.097), H(1.68, 0.008, 0.078, 0.099), H(1.72, 0.004, 0.072, 0.094), H(1.748, 0, 0.05, 0.068),
    ], 10, code(SKIN), cap_bottom=False)
    for ring, push in ((4, 0.006), (5, 0.018), (6, 0.004)):
        head[ring][2].co.y -= push * hs            # the vertex that faces dead ahead

    hair = g.get('hair', 'short')
    if hair == 'short':
        loft(bm, layer, [H(1.66, -0.03, 0.081, 0.082), H(1.71, -0.012, 0.08, 0.092), H(1.75, -0.004, 0.06, 0.075), H(1.766, 0, 0.03, 0.04)], 10, code(DARK), cap_bottom=False)
    if hair == 'long':
        loft(bm, layer, [H(1.52, -0.065, 0.07, 0.045), H(1.6, -0.05, 0.092, 0.075), H(1.68, -0.022, 0.093, 0.1), H(1.745, -0.008, 0.075, 0.09), H(1.778, 0, 0.035, 0.045)], 10, code(DARK))
    elif hair == 'afro':
        loft(bm, layer, [H(1.63, -0.03, 0.1, 0.1), H(1.7, -0.015, 0.118, 0.125), H(1.77, -0.01, 0.105, 0.11), H(1.81, -0.005, 0.055, 0.06)], 10, code(DARK))
    elif hair == 'cap':
        # A cap pulled down over cropped hair, in the colour of the top.
        loft(bm, layer, [H(1.66, -0.012, 0.082, 0.1), H(1.73, -0.004, 0.081, 0.099), H(1.772, -0.004, 0.055, 0.07)], 10, code(TOP), cap_bottom=False)
        loft(bm, layer, [H(1.672, 0.135, 0.075, 0.06), H(1.684, 0.13, 0.07, 0.055)], 6, code(TOP))
    elif hair == 'doek':
        loft(bm, layer, [H(1.655, -0.012, 0.086, 0.104), H(1.7, -0.016, 0.1, 0.112), H(1.77, -0.03, 0.098, 0.1), H(1.82, -0.045, 0.06, 0.06)], 10, code(TOP), cap_bottom=False)
    elif hair == 'hat':
        loft(bm, layer, [H(1.7, 0, 0.15, 0.16), H(1.711, 0, 0.15, 0.16)], 10, code(DARK))
        loft(bm, layer, [H(1.705, 0, 0.084, 0.1), H(1.775, 0, 0.078, 0.092)], 10, code(DARK), cap_bottom=False)

    for s, leg, arm in ((-1, 1, 3), (1, 2, 4)):
        lx = s * JOINTS['legX']
        # A leg with a ring at the knee and one each side of it, so it can bend there.
        bone = [
            (0.9, lx, 0, th, th * 1.05), (0.8, lx, 0, th, th * 1.08), (0.64, lx, 0.004, th * 0.86, th * 0.92), (0.52, lx, 0.006, th * 0.72, th * 0.76),
            (0.47, lx, 0.008, th * 0.7, th * 0.74), (0.42, lx, 0, th * 0.66, th * 0.72), (0.33, lx, -0.012, cr, cr * 1.1), (0.2, lx, -0.008, cr * 0.8, cr * 0.86), (0.09, lx, 0, cr * 0.6, cr * 0.66),
        ]
        cloth = bone[:5] + [(0.42, lx, 0, th * 0.7, th * 0.75), (0.33, lx, -0.006, cr * 1.06, cr * 1.14), (0.2, lx, -0.004, cr * 1.0, cr * 1.06), (0.09, lx, 0.004, cr * 0.98, cr * 1.04)]
        if hem:
            loft(bm, layer, [r for r in bone if r[0] <= hem + 0.13], 8, code(SKIN, leg), cap_bottom=False)
        elif g.get('shorts'):
            loft(bm, layer, [grow(r, 1.08) for r in bone[:2]] + [(0.57, lx, 0.005, th * 0.9, th * 0.95)], 8, code(LEGS, leg), cap_top=False)
            loft(bm, layer, bone[2:], 8, code(SKIN, leg), cap_top=False, cap_bottom=False)
        else:
            loft(bm, layer, cloth, 8, code(LEGS, leg), cap_top=False, cap_bottom=False)
        # A shoe: heel, instep, ball and toe, flat on the ground.
        loft(bm, layer, [(-0.08, lx, -0.035, 0.03, 0.032), (-0.03, lx, -0.052, 0.046, 0.052), (0.09, lx, -0.038, 0.05, 0.038), (0.165, lx, -0.024, 0.036, 0.024)],
             6, code(DARK, leg), frame=FORWARD)
        # An arm with rings about the elbow, a sleeve to above it or to the wrist, and a hand.
        # The wrist is closed: a bent arm shows its end past the hand.
        x = s * ax
        arm_rings = [
            (1.42, x - s * 0.03, 0, ar * 0.5, ar * 0.62), (1.38, x, 0, ar * 1.1, ar * 1.2), (1.3, x + s * 0.004, 0, ar * 1.08, ar * 1.16), (1.17, x + s * 0.006, 0, ar * 0.92, ar * 0.98),
            (1.1, x + s * 0.008, 0, ar * 0.86, ar * 0.9), (1.04, x + s * 0.008, 0.004, ar * 0.84, ar * 0.88), (0.95, x + s * 0.008, 0.008, ar * 0.74, ar * 0.78), (0.86, x + s * 0.008, 0.012, ar * 0.56, ar * 0.62),
        ]
        if g.get('sleeve', 'short') == 'long':
            loft(bm, layer, [grow(r, 1.1) for r in arm_rings], 8, code(TOP, arm))
        else:
            loft(bm, layer, arm_rings[:3] + [(1.19, x + s * 0.006, 0, ar * 1.02, ar * 1.08)], 8, code(TOP, arm))
            loft(bm, layer, [(1.21, x + s * 0.006, 0, ar * 0.93, ar * 0.99)] + arm_rings[3:], 8, code(SKIN, arm), cap_top=False)
        hx = x + s * 0.008
        loft(bm, layer, [(0.69, hx, 0.028, 0.013, 0.024), (0.77, hx, 0.02, 0.024, 0.042), (0.875, hx, 0.012, 0.019, 0.021)], 6, code(SKIN, arm), cap_top=False)
    if g.get('pack'):
        loft(bm, layer, [(1.0, 0, -(ch + 0.07), 0.13, 0.07), (1.2, 0, -(ch + 0.08), 0.14, 0.08), (1.4, 0, -(ch + 0.065), 0.12, 0.06)], 6, code(DARK))
    if g.get('bag'):
        # A handbag carried in the right hand: it swings with the arm.
        hx = ax + 0.008
        loft(bm, layer, [(0.46, hx, 0.02, 0.036, 0.115), (0.63, hx, 0.02, 0.03, 0.1)], 6, code(DARK, 4))
        loft(bm, layer, [(0.63, hx, 0.02, 0.007, 0.05), (0.71, hx, 0.022, 0.007, 0.03)], 4, code(DARK, 4), cap_top=False, cap_bottom=False)

    bmesh.ops.triangulate(bm, faces=bm.faces[:])
    for f in bm.faces:
        f.smooth = True
    for e in bm.edges:
        e.smooth = len(e.link_faces) == 2 and e.link_faces[0][layer] == e.link_faces[1][layer] and e.calc_face_angle(3.14) < math.radians(62)
    mesh = bpy.data.meshes.new(name)
    bm.to_mesh(mesh)
    bm.free()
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

PEOPLE2 = {
    'man': dict(shoulder=0.185, chest=0.105, waist=0.15, waist_deep=0.1, hip=0.16, hip_deep=0.105, thigh=0.085, calf=0.055, arm=0.046),
    'worker': dict(shoulder=0.195, chest=0.115, waist=0.17, waist_deep=0.115, belly=0.02, hip=0.17, hip_deep=0.11, thigh=0.09, calf=0.058, arm=0.05, hair='cap', sleeve='long'),
    'woman': dict(shoulder=0.162, chest=0.09, bust=0.028, waist=0.125, waist_deep=0.085, hip=0.17, hip_deep=0.11, thigh=0.08, calf=0.05, arm=0.038, head=0.97, hair='long', skirt=0.52, bag=True),
    'lady': dict(shoulder=0.166, chest=0.092, bust=0.03, waist=0.135, waist_deep=0.09, hip=0.175, hip_deep=0.115, thigh=0.082, calf=0.05, arm=0.04, head=0.97, hair='afro', sleeve='long'),
    'youth': dict(shoulder=0.168, chest=0.09, waist=0.135, waist_deep=0.088, hip=0.145, hip_deep=0.095, thigh=0.072, calf=0.048, arm=0.04, hair='cap', shorts=True, pack=True),
    'child': dict(shoulder=0.172, chest=0.105, waist=0.16, waist_deep=0.105, hip=0.16, hip_deep=0.105, thigh=0.08, calf=0.055, arm=0.046, head=1.3, shorts=True, pack=True, scale=0.66),
    'elder': dict(shoulder=0.182, chest=0.11, waist=0.18, waist_deep=0.12, belly=0.05, hip=0.175, hip_deep=0.115, thigh=0.084, calf=0.054, arm=0.046, hair='hat', sleeve='long'),
    'gogo': dict(shoulder=0.174, chest=0.105, bust=0.04, waist=0.17, waist_deep=0.115, belly=0.03, hip=0.19, hip_deep=0.125, thigh=0.085, calf=0.055, arm=0.045, head=0.98, hair='doek', sleeve='long', skirt=0.4),
}

def make_people2():
    blob = bytearray()
    listing = []
    for name, build in PEOPLE2.items():
        if ONLY and name != ONLY:
            continue
        na.fresh()
        data, arm_x = figure(name, build)
        entry = {'name': name, 'vertices': int(len(data['position'])), 'triangles': int(len(data['index']) // 3)}
        entry['height'] = round(float(data['position'][:, 1].max()), 3)
        entry['scale'] = build.get('scale', 1)
        entry['armX'] = arm_x
        entry['skirt'] = build.get('skirt', 0)
        for key, arr in data.items():
            while len(blob) % 4:
                blob.append(0)
            entry[key] = [len(blob), int(arr.size)]
            blob += arr.tobytes()
        listing.append(entry)
        print('street person2', name, entry['vertices'], 'vertices', entry['triangles'], 'triangles', entry['height'], 'm', flush=True)
        if not 900 <= entry['triangles'] <= 1200:
            raise SystemExit('%s has %d triangles, outside 900 to 1200' % (name, entry['triangles']))
    with open(os.path.join(OUT, 'people2.bin'), 'wb') as f:
        f.write(bytes(blob))
    with open(os.path.join(OUT, 'people2.json'), 'w') as f:
        json.dump({
            'figures': listing, 'parts': ['top', 'trousers', 'skin', 'hair and shoes'], 'limbs': ['none', 'left leg', 'right leg', 'left arm', 'right arm'],
            'joints': JOINTS, 'pivots': {'legs': JOINTS['hip'], 'arms': JOINTS['shoulder']}, 'faces': '+z',
            'notes': 'Rest pose: limbs straight down, joints on z = 0. Draw each figure at its scale. armX is per figure. A skirt (its hem height given) is limb 0.',
        }, f, separators=(',', ':'))
    return listing

STAGE_MAKERS = {'extras': make_extras, 'people2': make_people2}

def main():
    for stage, make in STAGE_MAKERS.items():
        if stage in STAGES:
            make()
    print('street extras done', STAGES, OUT, flush=True)

if __name__ == '__main__':
    main()
