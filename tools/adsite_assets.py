# The ad sites for Need for Kassie, made in Blender, for public/adsites.js: the big roadside
# monopole billboards and the banner frames at the taxi ranks. The printed faces are not here: the
# game draws them as quads over these, from public/map/adsites.json (tools/adsites.mjs). Bus shelter
# panels are the shelter model's own (transit_assets.py); wall posters need no model.
#
#   blender -b --factory-startup -P tools/adsite_assets.py -- [--out DIR] [--only NAME]
#
# Output (default public/assets/): adsite-props.bin/json, in the layout of unit-props (with uv).
#
# All invented: no outdoor-media company's livery, plate or mark. Built like the common South
# African steel monopole: a concrete plinth, a flanged tapered column, a box-truss head behind the
# face, a grated catwalk along the foot of the face and floodlights on arms shining up at it.
# Axes: x across the face (a viewer in front has +x on the left), y towards the viewer, z up; the
# export turns them to the game's (x, y up, z = -y), so a face looks along the game's -z.
#   ads-foot     the plinth, base plate, bolts, flare and hatch. Origin: the middle of its foot.
#   ads-shaft    the column, a tapered tube from z 0 to 1 (the game stretches it to its length; the
#                taper stays a taper). Origin: the middle of its foot.
#   ads-head1    a one-faced head for a 12 x 6 m face (the game scales x and z to the real face):
#                frame, back cladding, truss, the collar the column enters, catwalk, rail and four
#                floodlights. The column's axis is HEAD1_DEPTH behind the face. Origin: the middle
#                of the face's bottom edge, on its plane.
#   ads-head2    the same, back to back: a second face HEAD2_DEPTH behind the first, looking the
#                other way, with its own catwalk and lights; the column halfway between.
#   ads-rankpost a galvanised post from z 0 to 1 with a foot plate and a cap (stretched in game).
#   ads-rankframe a 3.0 x 1.5 m banner's top and bottom pipes, the ties through its eyelets, and
#                the plain back of the vinyl. Origin: the middle of the banner's bottom edge.
#
# Face kinds as unit-props: 0 TRIM, 4 LAMP (uv.x the lamp: 0 a floodlight).
import bpy, bmesh, sys, os, math, json
from mathutils import Vector, Matrix

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import neon_assets as na
from neon_assets import Prop, turn_x, turn_y, turn_z
from unit_assets import box, cyl, rod, quad, TRIM, LAMP

C = na.srgb
GALV = C('#8c9196')
GALV_DARK = C('#5f6469')
STEEL = C('#3b4045')
STEEL_MID = C('#4c5258')
PAINTED = C('#2d3236')    # the column and head are painted a dark grey
CONCRETE = C('#9a968c')
CONCRETE_DARK = C('#77736a')
GRATE = C('#4a4f54')
LENS = C('#ece6d4')
VINYL_BACK = C('#d9d6cc')
TIE = C('#141414')
HATCH = C('#3a3f44')

FACE_W, FACE_H = 12.0, 6.0       # the face the heads are built for
HEAD1_DEPTH = 0.9                # column axis behind a one-faced head's face
HEAD2_DEPTH = 1.6                # face to face on a back-to-back head
RANK_W, RANK_H = 3.0, 1.5


def ads_foot():
    p = Prop('ads-foot', 'floor')
    # The plinth stands a little proud of the ground, chamfered.
    box(p, (1.7, 1.7, 0.55), (0, 0, -0.05), CONCRETE, bevel=0.04)
    box(p, (1.86, 1.86, 0.06), (0, 0, -0.26), CONCRETE_DARK)
    box(p, (1.3, 1.3, 0.05), (0, 0, 0.245), STEEL, bevel=0.01)
    # Anchor bolts with their nuts and washers, two per side.
    for i in range(8):
        a = math.pi / 8 + i * math.pi / 4
        x, y = 0.56 * math.cos(a), 0.56 * math.sin(a)
        cyl(p, (x, y, 0.28), 0.045, 0.02, GALV, sides=6, axis='z')
        cyl(p, (x, y, 0.31), 0.032, 0.05, GALV_DARK, sides=6, axis='z')
        cyl(p, (x, y, 0.36), 0.016, 0.07, GALV, sides=5, axis='z')
    # The flare where the column meets the plate, and stiffening gussets.
    cyl(p, (0, 0, 0.47), 0.58, 0.4, PAINTED, sides=20, axis='z', r2=0.46)
    for i in range(8):
        a = i * math.pi / 4
        c, s = math.cos(a), math.sin(a)
        box(p, (0.26, 0.025, 0.36), (0.62 * c, 0.62 * s, 0.45), PAINTED, turn=turn_z(math.degrees(a)))
    # The access hatch at the back, about chest height, with its lock.
    box(p, (0.36, 0.06, 0.62), (0, -0.47, 1.15), HATCH, bevel=0.01, turn=turn_x(-3))
    box(p, (0.05, 0.03, 0.08), (0.12, -0.51, 1.15), GALV)
    cyl(p, (0, 0, 0.67), 0.465, 1.0, PAINTED, sides=20, axis='z', r2=0.455)
    return p


def ads_shaft():
    p = Prop('ads-shaft', 'floor')
    cyl(p, (0, 0, 0.5), 0.455, 1.0, PAINTED, sides=20, axis='z', r2=0.38, caps=False)
    return p


def floodlight(p, x, y, z, out):
    # A floodlight on a swan-neck arm from the catwalk rail, tilted up at the face (at y = 0).
    rod(p, (x, y, z), (x, y + 0.45 * out, z + 0.18), 0.03, STEEL, sides=6)
    hx, hy, hz = x, y + 0.55 * out, z + 0.24
    box(p, (0.52, 0.2, 0.3), (hx, hy, hz), STEEL_MID, bevel=0.02, turn=turn_x(-40 * out))
    # The lens on the side looking back at the face and up.
    d = Vector((0, -0.6 * out, 0.8)).normalized()
    t = Vector((0, 0.8, 0.6 * out)).normalized()
    centre = Vector((hx, hy, hz)) + d * 0.11
    corners = [centre + Vector((sx * 0.22, 0, 0)) + t * (sy * 0.1) for sx, sy in ((-1, -1), (1, -1), (1, 1), (-1, 1))]
    quad(p, [tuple(c) for c in corners], LENS, LAMP, [(0.5, 0.5)] * 4, outward=tuple(d))


def face_side(p, y0, out, W, H):
    # One face's frame, its back structure and its catwalk. y0 the face's plane, out = +1 if it looks
    # along +y, -1 along -y.
    T = 0.14
    # The frame round the face, standing just proud of it.
    for z in (-0.05, H + 0.05):
        box(p, (W + 0.3, T, 0.16), (0, y0 - out * T / 2 + out * 0.03, z), PAINTED)
    for x in (-W / 2 - 0.08, W / 2 + 0.08):
        box(p, (0.16, T, H + 0.26), (x, y0 - out * T / 2 + out * 0.03, H / 2), PAINTED)
    # The sheet behind the poster and its studs.
    quad(p, [(-W / 2, y0 - out * 0.02, 0), (W / 2, y0 - out * 0.02, 0), (W / 2, y0 - out * 0.02, H), (-W / 2, y0 - out * 0.02, H)], C('#c9c6bd'), outward=(0, out, 0))
    for x in [(-W / 2) + k * W / 6 for k in range(1, 6)]:
        box(p, (0.1, 0.2, H), (x, y0 - out * 0.13, H / 2), STEEL)
    # The catwalk: a grated deck on brackets, a toe board and a rail, the length of the face.
    deck_y = y0 + out * 0.5
    box(p, (W + 0.4, 0.9, 0.05), (0, deck_y, -0.22), GRATE)
    for x in [(-W / 2) + k * W / 6 for k in range(7)]:
        rod(p, (x, y0 - out * 0.05, -0.25), (x, y0 + out * 0.92, -0.25), 0.03, STEEL, sides=4)
        rod(p, (x, y0 - out * 0.05, -0.9), (x, y0 + out * 0.9, -0.27), 0.025, STEEL, sides=4)
    box(p, (W + 0.4, 0.02, 0.12), (0, y0 + out * 0.94, -0.14), STEEL_MID)
    for x in [(-W / 2) + k * W / 4 for k in range(5)]:
        rod(p, (x, y0 + out * 0.93, -0.2), (x, y0 + out * 0.93, 0.85), 0.022, GALV, sides=5)
    rod(p, (-W / 2 - 0.2, y0 + out * 0.93, 0.85), (W / 2 + 0.2, y0 + out * 0.93, 0.85), 0.022, GALV, sides=5)
    rod(p, (-W / 2 - 0.2, y0 + out * 0.93, 0.42), (W / 2 + 0.2, y0 + out * 0.93, 0.42), 0.016, GALV, sides=4)
    for x in (-W * 3 / 8, -W / 8, W / 8, W * 3 / 8):
        floodlight(p, x, y0 + out * 0.93, -0.2, out)


def truss(p, ya, yb, W, H):
    # The box truss between the face(s) and the column: chords at a third and two thirds up, verticals
    # and diagonals between them.
    for z in (H / 3, 2 * H / 3):
        for y in (ya, yb):
            box(p, (W * 0.8, 0.16, 0.16), (0, y, z), STEEL)
    for x in [-W * 0.4 + k * W * 0.8 / 6 for k in range(7)]:
        for y in (ya, yb):
            rod(p, (x, y, H / 3), (x, y, 2 * H / 3), 0.045, STEEL, sides=5)
        rod(p, (x, ya, H / 3), (x, yb, H / 3), 0.04, STEEL, sides=4)
        rod(p, (x, ya, 2 * H / 3), (x, yb, 2 * H / 3), 0.04, STEEL, sides=4)
    for k in range(6):
        x0, x1 = -W * 0.4 + k * W * 0.8 / 6, -W * 0.4 + (k + 1) * W * 0.8 / 6
        for y in (ya, yb):
            a, b = ((x0, y, H / 3), (x1, y, 2 * H / 3)) if k % 2 == 0 else ((x0, y, 2 * H / 3), (x1, y, H / 3))
            rod(p, a, b, 0.035, STEEL, sides=4)


def collar(p, y, H):
    # Where the column enters the head: a sleeve up the middle of the truss, with a ring flange.
    cyl(p, (0, y, H / 2 - 0.2), 0.44, H / 3 + 0.8, PAINTED, sides=20, axis='z', r2=0.42)
    cyl(p, (0, y, H / 3 - 0.55), 0.56, 0.06, STEEL, sides=20, axis='z')
    for a in (0, 90, 180, 270):
        c, s = math.cos(math.radians(a)), math.sin(math.radians(a))
        box(p, (0.5, 0.03, 0.5), (0.55 * c, y + 0.55 * s, H / 3 - 0.3), STEEL, turn=turn_z(a))


def ads_head1():
    p = Prop('ads-head1', 'free')
    W, H, D = FACE_W, FACE_H, HEAD1_DEPTH
    face_side(p, 0, 1, W, H)
    truss(p, -0.3, -D - 0.25, W, H)
    collar(p, -D, H)
    # The back of the head, closed with ribbed sheeting between the chords.
    for z in (H / 3 - 0.1, 2 * H / 3 + 0.1):
        box(p, (W * 0.8, 0.04, 0.2), (0, -D - 0.35, z), STEEL_MID)
    return p


def ads_head2():
    p = Prop('ads-head2', 'free')
    W, H, D = FACE_W, FACE_H, HEAD2_DEPTH
    face_side(p, 0, 1, W, H)
    face_side(p, -D, -1, W, H)
    truss(p, -0.3, -D + 0.3, W, H)
    collar(p, -D / 2, H)
    return p


def ads_rankpost():
    p = Prop('ads-rankpost', 'floor')
    box(p, (0.22, 0.22, 0.012), (0, 0, 0.006), GALV_DARK)
    cyl(p, (0, 0, 0.5), 0.032, 1.0, GALV, sides=10, axis='z', caps=False)
    cyl(p, (0, 0, 0.995), 0.036, 0.012, GALV_DARK, sides=10, axis='z')
    return p


def ads_rankframe():
    p = Prop('ads-rankframe', 'free')
    W, H = RANK_W, RANK_H
    # Pipes along the top and the bottom, clamped to the posts at both ends.
    for z in (-0.06, H + 0.06):
        rod(p, (-W / 2 - 0.12, -0.04, z), (W / 2 + 0.12, -0.04, z), 0.022, GALV, sides=8)
        for x in (-W / 2 - 0.12, W / 2 + 0.12):
            box(p, (0.1, 0.1, 0.07), (x, -0.04, z), GALV_DARK)
    # Ties from the eyelets round the pipes.
    for z, dz in ((0.02, -0.08), (H - 0.02, 0.08)):
        for k in range(7):
            x = -W / 2 + 0.06 + k * (W - 0.12) / 6
            rod(p, (x, 0.004, z), (x, -0.04, z + dz), 0.006, TIE, sides=3)
    # The back of the vinyl: the print shows through, pale.
    quad(p, [(-W / 2, -0.004, 0), (W / 2, -0.004, 0), (W / 2, -0.004, H), (-W / 2, -0.004, H)], VINYL_BACK, outward=(0, -1, 0))
    return p


BUILDERS = [ads_foot, ads_shaft, ads_head1, ads_head2, ads_rankpost, ads_rankframe]
LIMITS = {'ads-foot': 900, 'ads-shaft': 60, 'ads-head1': 2600, 'ads-head2': 4600, 'ads-rankpost': 80, 'ads-rankframe': 260}


def make_adsites():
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
        print('adsite prop', p.name, entry['vertices'], 'vertices', entry['triangles'], 'triangles', flush=True)
        if entry['triangles'] > LIMITS[p.name]:
            raise SystemExit('%s has %d triangles, over its limit of %d' % (p.name, entry['triangles'], LIMITS[p.name]))
    if not na.ONLY:
        with open(os.path.join(na.OUT, 'adsite-props.bin'), 'wb') as f:
            f.write(bytes(blob))
        with open(os.path.join(na.OUT, 'adsite-props.json'), 'w') as f:
            json.dump({'props': listing, 'kinds': ['trim', 'paint', 'glass', 'decal', 'lamp'], 'lamps': ['flood'], 'faces': '-z',
                       'face': [FACE_W, FACE_H], 'depth': [HEAD1_DEPTH, HEAD2_DEPTH], 'rank': [RANK_W, RANK_H]}, f, separators=(',', ':'))
    return listing


if __name__ == '__main__':
    make_adsites()
    print('adsite props done', na.OUT, flush=True)
