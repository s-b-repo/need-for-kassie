# The drops for Need for Kassie, made in Blender, for public/breakers.js: roadside structures a car
# can knock down across the street behind it. Each is built of loose pieces so it can come apart.
#
#   blender -b --factory-startup -P tools/breaker_assets.py -- [--out DIR] [--only NAME]
#
# Output (default public/assets/): breaker-props.bin/json, in the layout of unit-props (with uv).
#
# Pieces (all invented, no brand or real site copied). Axes: x along the street, y towards it, z up;
# the export turns them to the game's (x, y up, z = -y). Origins are given per piece.
#   scaf-lift   one bay of a tube-and-fitting scaffold, 2.0 x 1.3 x 2.0 m, deck and toe board on top,
#               green shade cloth on the street side. Origin: the middle of its foot.
#   bb-leg      a roadside billboard's steel leg, 7.2 m, with a ladder. Origin: the middle of its foot.
#   bb-board    the board, 7.0 x 3.2 m, walkway and two floodlights; its face (DECAL) is one atlas cell
#               the game paints. Origin: the middle of its bottom edge.
#   tyre        a worn car tyre, 0.66 m across. Origin: its middle, axle along x.
#   tyre-sign   a tyre fitter's A-frame board (DECAL face). Origin: the middle of its foot.
#   tank-stand  a steel stand for a water tank, 1.7 m square and 3.0 m tall. Origin: the middle of its foot.
#   tank        a 5 000 litre ribbed plastic tank, 1.9 m across and 2.1 m tall. Origin: its middle.
# The ad boards to smash (public/adboards.js), a 3.0 x 1.5 m plywood panel on two timber posts:
#   adb-post    one post, 2.5 m. Origin: the middle of its foot.
#   adb-half-a  the half of the panel a viewer sees on the left (uv 0..0.5 of the poster), 1.5 x 1.5 m,
#               battens behind. Origin: its middle. adb-half-b is the right half (uv 0.5..1).
#   splinter    a jagged shard of plywood, 0.5 m long. Origin: its middle.
#
# Face kinds as unit-props: 0 TRIM (its own colour), 3 DECAL (uv 0..1 over the face), 4 LAMP (uv.x
# the lamp: 0 a floodlight).
import bpy, bmesh, sys, os, math, json
from mathutils import Vector, Matrix

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import neon_assets as na
from neon_assets import Prop, turn_x, turn_y, turn_z
import unit_assets as ua
from unit_assets import box, cyl, rod, quad, lathe, TRIM, DECAL, LAMP

C = na.srgb
GALV = C('#8a8f93')
GALV_DARK = C('#5d6267')
TIMBER = C('#9a7a4e')
TIMBER_DARK = C('#6e5433')
CLOTH = C('#6fbf86')
STEEL = C('#3d4247')
STEEL_LIGHT = C('#6d737a')
RUBBER = C('#1a1a1b')
RUBBER_WORN = C('#2a2927')
TANK = C('#4d6b4a')
TANK_LID = C('#3c553b')
LENS = C('#e8e3d2')
WHITE = (1, 1, 1)


def decal_face(p, corners, outward):
    # A face the game paints from its atlas. Corners in the order a viewer in front of it sees them:
    # bottom left, bottom right, top right, top left; uv runs 0..1 across and up.
    quad(p, corners, WHITE, DECAL, [(0, 0), (1, 0), (1, 1), (0, 1)], outward=outward)


def scaf_lift():
    p = Prop('scaf-lift', 'floor')
    W, D, H, r = 1.0, 0.65, 2.0, 0.024
    for x in (-W, W):
        for y in (-D, D):
            rod(p, (x, y, 0), (x, y, H), r, GALV, sides=6)
            box(p, (0.12, 0.12, 0.012), (x, y, 0.006), TIMBER_DARK)
    for y in (-D, D):
        for z in (0.12, H - 0.02):
            rod(p, (-W - 0.05, y, z), (W + 0.05, y, z), r, GALV, sides=6)
        rod(p, (-W, y, 0.15), (W, y, H - 0.05), r * 0.9, GALV_DARK, sides=5)
    for x in (-W, W):
        rod(p, (x, -D - 0.05, H - 0.04), (x, D + 0.05, H - 0.04), r, GALV, sides=6)
    # The street side's guard rail at waist height.
    rod(p, (-W - 0.05, D, H - 1.0), (W + 0.05, D, H - 1.0), r, GALV, sides=6)
    # Deck: three planks and a toe board.
    for k in range(5):
        y = -D + 0.15 + k * 0.25
        box(p, (2 * W + 0.12, 0.22, 0.04), (0, y, H + 0.02), TIMBER if k % 2 == 0 else TIMBER_DARK)
    box(p, (2 * W + 0.12, 0.03, 0.15), (0, D + 0.03, H + 0.1), TIMBER_DARK)
    # Couplers at the joints.
    for x in (-W, W):
        for y in (-D, D):
            for z in (0.12, H - 0.03):
                box(p, (0.07, 0.07, 0.07), (x, y, z), GALV_DARK)
    # Green shade cloth hung on the street side, both faces drawn.
    for sgn in (1, -1):
        quad(p, [(-W - 0.02, D + 0.06, 0.2), (W + 0.02, D + 0.06, 0.2), (W + 0.02, D + 0.06, H - 0.05), (-W - 0.02, D + 0.06, H - 0.05)], CLOTH, outward=(0, sgn, 0))
    for z in (0.25, H / 2, H - 0.1):
        for x in (-W + 0.05, W - 0.05):
            box(p, (0.03, 0.03, 0.03), (x, D + 0.07, z), C('#d9d4c3'))
    return p


def bb_leg():
    p = Prop('bb-leg', 'floor')
    box(p, (1.3, 1.3, 0.12), (0, 0, 0.06), STEEL, bevel=0.02)
    for x in (-0.5, 0.5):
        for y in (-0.5, 0.5):
            cyl(p, (x, y, 0.15), 0.035, 0.08, STEEL_LIGHT, sides=6, axis='z')
    cyl(p, (0, 0, 3.66), 0.3, 7.2, STEEL, sides=16, axis='z')
    cyl(p, (0, 0, 0.35), 0.42, 0.5, STEEL, sides=16, axis='z', r2=0.3)
    # The ladder up the back of the leg, in a cage near the top.
    for x in (-0.2, 0.2):
        rod(p, (x, -0.36, 1.8), (x, -0.36, 7.2), 0.018, STEEL_LIGHT, sides=5)
    for k in range(18):
        z = 2.0 + k * 0.3
        rod(p, (-0.2, -0.36, z), (0.2, -0.36, z), 0.013, STEEL_LIGHT, sides=4)
    for z in (4.6, 5.6, 6.6):
        for a in range(5):
            a0, a1 = math.pi * a / 5, math.pi * (a + 1) / 5
            rod(p, (0.35 * math.cos(a0), -0.36 - 0.35 * math.sin(a0), z), (0.35 * math.cos(a1), -0.36 - 0.35 * math.sin(a1), z), 0.012, STEEL_LIGHT, sides=4)
    return p


def bb_board():
    p = Prop('bb-board', 'free')
    W, H, T = 3.5, 3.2, 0.3
    # Back frame and the sheet the poster is pasted on.
    box(p, (2 * W + 0.1, T, 0.14), (0, 0, 0.07), STEEL)
    box(p, (2 * W + 0.1, T, 0.14), (0, 0, H - 0.07), STEEL)
    for x in (-W, -W / 2, 0, W / 2, W):
        box(p, (0.12, T, H), (x, 0, H / 2), STEEL)
    quad(p, [(-W, -T / 2, 0), (W, -T / 2, 0), (W, -T / 2, H), (-W, -T / 2, H)], STEEL_LIGHT, outward=(0, -1, 0))
    for z in (0.8, 1.6, 2.4):
        rod(p, (-W, -T / 2 - 0.05, z), (W, -T / 2 - 0.05, z), 0.04, STEEL, sides=4)
    # The poster, facing the street (+y), in a thin frame.
    # Seen from the street (+y), the viewer's left is +x.
    decal_face(p, [(W - 0.06, T / 2 + 0.01, 0.06), (-W + 0.06, T / 2 + 0.01, 0.06), (-W + 0.06, T / 2 + 0.01, H - 0.06), (W - 0.06, T / 2 + 0.01, H - 0.06)], (0, 1, 0))
    for z in (0.03, H - 0.03):
        box(p, (2 * W, 0.06, 0.06), (0, T / 2 + 0.02, z), C('#e7e3d6'))
    for x in (-W, W):
        box(p, (0.06, 0.06, H), (x, T / 2 + 0.02, H / 2), C('#e7e3d6'))
    # A walkway along the foot with its rail, and two floodlights on arms over the top.
    box(p, (2 * W, 0.7, 0.05), (0, T / 2 + 0.35, -0.05), STEEL)
    for x in (-W, -W / 3, W / 3, W):
        rod(p, (x, T / 2 + 0.68, -0.05), (x, T / 2 + 0.68, 0.95), 0.02, STEEL_LIGHT, sides=5)
    rod(p, (-W, T / 2 + 0.68, 0.95), (W, T / 2 + 0.68, 0.95), 0.02, STEEL_LIGHT, sides=5)
    for x in (-W / 2, W / 2):
        rod(p, (x, 0, H), (x, 1.0, H + 0.35), 0.03, STEEL, sides=5)
        box(p, (0.42, 0.22, 0.16), (x, 1.05, H + 0.32), STEEL, turn=turn_x(35))
        quad(p, [(x - 0.18, 1.03, H + 0.2), (x + 0.18, 1.03, H + 0.2), (x + 0.18, 1.12, H + 0.32), (x - 0.18, 1.12, H + 0.32)], LENS, LAMP, [(0.5, 0.5)] * 4, outward=(0, 0.5, -1))
    # The mount on the leg's head.
    cyl(p, (0, 0, -0.1), 0.32, 0.2, STEEL, sides=16, axis='z')
    return p


def tyre():
    p = Prop('tyre', 'free')
    r, w = 0.33, 0.21
    hw = w / 2
    prof = [(-hw + 0.03, 0.2), (-hw, 0.23), (-hw, r - 0.05), (-hw + 0.03, r - 0.01), (-hw + 0.05, r), (hw - 0.05, r), (hw - 0.03, r - 0.01), (hw, r - 0.05), (hw, 0.23), (hw - 0.03, 0.2)]

    def notch(j, s):
        return 0.008 if j in (4, 5) and s % 2 == 0 else 0
    lathe(p, prof, 24, lambda j: (RUBBER_WORN if j in (3, 4, 5) else RUBBER, TRIM), notch=notch, caps=False)
    # The bead's inner face closes the ring.
    lathe(p, [(hw - 0.03, 0.2), (-hw + 0.03, 0.2)], 24, lambda j: (C('#121212'), TRIM), caps=False)
    return p


def tyre_sign():
    p = Prop('tyre-sign', 'floor')
    W, H, lean = 0.42, 1.05, 0.22
    for sgn in (1, -1):
        y0 = sgn * lean
        quad(p, [(-W, y0, 0.02), (W, y0, 0.02), (W, 0.02 * sgn, H), (-W, 0.02 * sgn, H)], C('#2c2f33'), outward=(0, sgn, 0.25))
        quad(p, [(-W, y0, 0.02), (W, y0, 0.02), (W, 0.02 * sgn, H), (-W, 0.02 * sgn, H)][::-1], C('#2c2f33'), outward=(0, -sgn, -0.25))
    # The front leaf's face, just off it: y falls from lean at the foot to 0.02 at the top.
    leaf = lambda z: lean + (0.02 - lean) * (z - 0.02) / (H - 0.02) + 0.012
    decal_face(p, [(W - 0.05, leaf(0.12), 0.12), (-W + 0.05, leaf(0.12), 0.12), (-W + 0.05, leaf(H - 0.08), H - 0.08), (W - 0.05, leaf(H - 0.08), H - 0.08)], (0, 1, 0.25))
    for x in (-W, W):
        rod(p, (x, lean, 0.0), (x, 0.0, H), 0.015, STEEL, sides=4)
        rod(p, (x, -lean, 0.0), (x, 0.0, H), 0.015, STEEL, sides=4)
    return p


def tank_stand():
    p = Prop('tank-stand', 'floor')
    S, H = 0.82, 3.0
    for x in (-S, S):
        for y in (-S, S):
            box(p, (0.07, 0.07, H), (x, y, H / 2), STEEL)
            box(p, (0.24, 0.24, 0.02), (x, y, 0.01), STEEL)
    for z in (0.9, 2.0, H - 0.04):
        for y in (-S, S):
            box(p, (2 * S, 0.05, 0.05), (0, y, z), STEEL)
        for x in (-S, S):
            box(p, (0.05, 2 * S, 0.05), (x, 0, z), STEEL)
    for y in (-S, S):
        rod(p, (-S, y, 0.9), (S, y, 2.0), 0.02, STEEL_LIGHT, sides=4)
    for x in (-S, S):
        rod(p, (x, -S, 0.9), (x, S, 2.0), 0.02, STEEL_LIGHT, sides=4)
    # The deck the tank stands on: slats.
    for k in range(7):
        box(p, (2 * S + 0.06, 0.16, 0.04), (0, -S + 0.12 + k * 0.24, H + 0.02), C('#55504a'))
    # The down pipe and tap.
    rod(p, (0.5, 0.0, H), (0.5, 0.0, 0.5), 0.025, C('#2f3236'), sides=6)
    box(p, (0.08, 0.12, 0.06), (0.5, 0.06, 0.5), C('#a08a4a'))
    return p


def tank():
    p = Prop('tank', 'free')
    R, H = 0.95, 2.1
    prof = [(-H / 2, 0.0), (-H / 2, R - 0.06)]
    # Ribs round the barrel, as the moulds give them.
    ribs = 7
    for k in range(ribs + 1):
        z = -H / 2 + 0.08 + k * (H - 0.4) / ribs
        prof += [(z, R - 0.02), (z + 0.06, R + 0.02), (z + 0.14, R + 0.02), (z + 0.2, R - 0.02)]
    prof += [(H / 2 - 0.2, R - 0.03), (H / 2 - 0.05, R - 0.25), (H / 2, R - 0.55), (H / 2 + 0.02, 0.32), (H / 2 + 0.02, 0.0)]
    part = Prop('tmp', 'free')
    lathe(part, prof, 28, lambda j: (TANK, TRIM), caps=False)
    # lathe() turns about x: stand it up (x becomes z).
    bmesh.ops.rotate(part.bm, verts=part.bm.verts, cent=(0, 0, 0), matrix=Matrix.Rotation(-math.pi / 2, 3, 'Y'))
    m = bpy.data.meshes.new('tank')
    part.bm.to_mesh(m)
    part.bm.free()
    p.bm.from_mesh(m)
    bpy.data.meshes.remove(m)
    cyl(p, (0, 0, H / 2 + 0.08), 0.3, 0.12, TANK_LID, sides=20, axis='z')
    cyl(p, (0, 0, H / 2 + 0.15), 0.24, 0.03, TANK_LID, sides=20, axis='z')
    # Inlet and outlet.
    cyl(p, (0.55, 0.0, H / 2 + 0.02), 0.05, 0.14, C('#2f3236'), sides=8, axis='z')
    cyl(p, (R + 0.04, 0, -H / 2 + 0.2), 0.05, 0.16, C('#2f3236'), sides=8, axis='x')
    return p


PLY = C('#c9a877')
PLY_EDGE = C('#a8885a')
PINE = C('#b48a55')


def adb_post():
    p = Prop('adb-post', 'floor')
    box(p, (0.09, 0.09, 2.5), (0, 0, 1.25), PINE, bevel=0.008)
    # A galvanised strap where the panel's battens are bolted on.
    for z in (1.05, 2.25):
        box(p, (0.1, 0.1, 0.05), (0, 0, z), GALV)
    return p


def adb_half(which):
    # The poster's half: seen from +y, the viewer's left is +x. Half a spans x 0..1.5 of the panel
    # (the poster's left), half b x -1.5..0; each is built about its own middle.
    p = Prop('adb-half-' + which, 'free')
    W, H, T = 0.75, 0.75, 0.018
    u0, u1 = (0.0, 0.5) if which == 'a' else (0.5, 1.0)
    box(p, (2 * W, T, 2 * H), (0, 0, 0), PLY_EDGE)
    quad(p, [(W, T / 2 + 0.002, -H), (-W, T / 2 + 0.002, -H), (-W, T / 2 + 0.002, H), (W, T / 2 + 0.002, H)], WHITE, DECAL,
         [(u0, 0), (u1, 0), (u1, 1), (u0, 1)], outward=(0, 1, 0))
    quad(p, [(-W, -T / 2 - 0.002, -H), (W, -T / 2 - 0.002, -H), (W, -T / 2 - 0.002, H), (-W, -T / 2 - 0.002, H)], PLY, outward=(0, -1, 0))
    # Battens behind: two rails and the edge stile.
    for z in (-0.6, 0.6):
        box(p, (2 * W, 0.045, 0.07), (0, -T / 2 - 0.024, z), PINE)
    x = -W + 0.035 if which == 'a' else W - 0.035
    box(p, (0.07, 0.045, 2 * H), (x, -T / 2 - 0.024, 0), PINE)
    return p


def splinter():
    p = Prop('splinter', 'free')
    # A shard, thick enough to read: jagged at both ends.
    w, t = 0.035, 0.009
    outline = [(-0.25, -w * 0.4), (-0.18, -w), (0.15, -w), (0.25, -w * 0.2), (0.21, w * 0.5), (0.12, w), (-0.2, w), (-0.24, w * 0.1)]
    quad(p, [(x, y, t) for x, y in outline], PLY, outward=(0, 0, 1))
    quad(p, [(x, y, -t) for x, y in outline], PLY, outward=(0, 0, -1))
    n = len(outline)
    for i in range(n):
        (x0, y0), (x1, y1) = outline[i], outline[(i + 1) % n]
        mx, my = (x0 + x1) / 2, (y0 + y1) / 2
        quad(p, [(x0, y0, -t), (x1, y1, -t), (x1, y1, t), (x0, y0, t)], PLY_EDGE, outward=(mx, my, 0))
    return p


BUILDERS = [scaf_lift, bb_leg, bb_board, tyre, tyre_sign, tank_stand, tank, adb_post, lambda: adb_half('a'), lambda: adb_half('b'), splinter]
LIMITS = {'scaf-lift': 1400, 'bb-leg': 1600, 'bb-board': 1200, 'tyre': 700, 'tyre-sign': 200, 'tank-stand': 900, 'tank': 2400,
          'adb-post': 120, 'adb-half-a': 160, 'adb-half-b': 160, 'splinter': 60}


def make_breakers():
    blob = bytearray()
    listing = []
    for build in BUILDERS:
        scene = na.fresh()
        na.world_light(scene, (1, 1, 1), 1)
        p = build()
        if na.ONLY and p.name != na.ONLY:
            continue
        obj, data = na.finish(p, scene, lit_from=LAMP)
        entry = {'name': p.name, 'mount': p.mount, 'vertices': int(len(data['position'])), 'triangles': int(len(data['index']) // 3)}
        entry['min'] = [round(float(v), 3) for v in data['position'].min(0)]
        entry['max'] = [round(float(v), 3) for v in data['position'].max(0)]
        for key, arr in data.items():
            while len(blob) % 4:
                blob.append(0)
            entry[key] = [len(blob), int(arr.size)]
            blob += arr.tobytes()
        listing.append(entry)
        print('breaker prop', p.name, entry['vertices'], 'vertices', entry['triangles'], 'triangles', flush=True)
        if entry['triangles'] > LIMITS[p.name]:
            raise SystemExit('%s has %d triangles, over its limit of %d' % (p.name, entry['triangles'], LIMITS[p.name]))
    if not na.ONLY:
        with open(os.path.join(na.OUT, 'breaker-props.bin'), 'wb') as f:
            f.write(bytes(blob))
        with open(os.path.join(na.OUT, 'breaker-props.json'), 'w') as f:
            json.dump({'props': listing, 'kinds': ['trim', 'paint', 'glass', 'decal', 'lamp'], 'lamps': ['flood'], 'faces': '-z'}, f, separators=(',', ':'))
    return listing


if __name__ == '__main__':
    make_breakers()
    print('breaker props done', na.OUT, flush=True)
