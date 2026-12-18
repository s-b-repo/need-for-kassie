# The furniture of a South African freeway for Need for Kassie, made in Blender: the concrete median
# barrier with its lighting masts, guardrail, the overhead sign gantry, delineator posts and an
# emergency phone.
#
#   blender -b --factory-startup -P tools/highway_assets.py -- [--out DIR] [--only NAME]
#
# Output (default public/assets/): highway-props.bin/json, in the layout of extras-props
# (tools/street_extras.py), read by public/highway.js.
#
# Sizes follow the published description of the Gauteng N1 upgrade (a 0,8 m median barrier between
# carriageways of 3,5 m lanes; source in public/map/n1.json) and ordinary freeway practice. The sign
# boards are not modelled here: highway.js draws their faces with the place names from n1.json.
# Everything is original and generic: no agency logo, maker or brand is depicted.
import bpy, bmesh, sys, os, math
from mathutils import Vector, Matrix

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import neon_assets as na
import street_assets as sa
from neon_assets import Prop, PLAIN, PANEL, STEEL, STEEL_DARK, ZINC, BLACK, CONCRETE, turn_x, turn_y, turn_z

# Blender space: x to the right, -y to the front (the game's +z), z up. Each stands on the origin.
# A run (median, guardrail) is LENGTH long along x, from -LENGTH/2 to +LENGTH/2, so copies laid end
# to end along a road join up; highway.js turns x along the road.
LENGTH = 4.0
BARRIER = (0.55, 0.54, 0.51)
GALV = (0.5, 0.52, 0.53)
WHITE_PAINT = (0.82, 0.83, 0.82)
ORANGE = (0.9, 0.36, 0.03)
LAMP = (1.0, 0.86, 0.62)
RED_EYE, AMBER_EYE, WHITE_EYE = (1.0, 0.1, 0.05), (1.0, 0.62, 0.05), (0.95, 0.95, 0.9)

def extrude(p, profile, x0, x1, colour, kind=PLAIN, caps=True):
    # A prism: the profile [(y, z), ...] (counter-clockwise seen from +x) swept from x0 to x1.
    part = bmesh.new()
    a = [part.verts.new((x0, y, z)) for y, z in profile]
    b = [part.verts.new((x1, y, z)) for y, z in profile]
    n = len(profile)
    for i in range(n):
        j = (i + 1) % n
        part.faces.new((a[i], a[j], b[j], b[i]))
    if caps:
        part.faces.new(a[::-1])
        part.faces.new(b)
    p.take(part, colour, kind)

def hw_median():
    # The concrete safety barrier on the median, 0.8 m across the foot and 0.9 m high, in the
    # profile of the common safety shape: a short upright kerb, a steep slope, then nearly upright.
    # Reflectors on top every 4 m, amber to the right-hand (median) side of each carriageway.
    p = Prop('median', 'street')
    # Seen from +x: up the -y face from its foot, over the top, down the +y face.
    profile = [(-0.40, 0.0), (-0.40, 0.075), (-0.25, 0.33), (-0.10, 0.90), (0.10, 0.90), (0.25, 0.33), (0.40, 0.075), (0.40, 0.0)]
    extrude(p, profile, -LENGTH / 2, LENGTH / 2 - 0.03, BARRIER, caps=False)
    # The joint between precast pieces: a dark band round the profile at one end.
    extrude(p, profile, LENGTH / 2 - 0.03, LENGTH / 2, (0.2, 0.2, 0.19), caps=False)
    p.box((0.05, 0.03, 0.12), (0, -0.115, 0.83), AMBER_EYE, PANEL, turn=turn_x(-8))
    p.box((0.05, 0.03, 0.12), (0, 0.115, 0.83), AMBER_EYE, PANEL, turn=turn_x(8))
    return p

def hw_guardrail():
    # Galvanised W-beam on posts 2 m apart, the beam's face towards the road (-y, the game's +z),
    # its middle 0.6 m up. Origin: the foot of the beam line at the middle of the run.
    p = Prop('guardrail', 'street')
    # The W: two ridges and a valley, 0.31 m tall, 0.085 m deep.
    w = [(0.0, 0.445), (-0.085, 0.51), (-0.085, 0.565), (0.0, 0.6), (-0.085, 0.635), (-0.085, 0.69), (0.0, 0.755)]
    # As a thin plate, front then back.
    front = [(y - 0.0, z) for y, z in w]
    back = [(y + 0.004, z) for y, z in reversed(w)]
    extrude(p, front + back, -LENGTH / 2, LENGTH / 2, GALV, caps=False)
    for x in (-1.0, 1.0):
        p.box((0.1, 0.15, 0.74), (x, 0.2, 0.37), STEEL)                    # C post behind
        p.box((0.1, 0.12, 0.3), (x, 0.065, 0.6), STEEL)                    # spacer block
        p.box((0.04, 0.02, 0.09), (x, -0.095, 0.6), RED_EYE, PANEL)         # reflector on the bolt
    return p

def hw_mast():
    # A lighting mast standing on the median barrier: 13 m, two arms over both carriageways.
    p = Prop('mast', 'street')
    p.box((0.5, 0.5, 0.06), (0, 0, 0.93), STEEL_DARK)
    p.cone((0, 0, 0.9 + 6.5), 0.13, 0.075, 13.0, GALV, sides=8)
    for s in (-1, 1):
        pts = [(0, 0, 13.2), (0, s * 0.6, 13.75), (0, s * 1.4, 14.05), (0, s * 2.2, 14.12)]
        for a, b in zip(pts, pts[1:]):
            p.rod(a, b, 0.045, GALV, sides=6, caps=False)
        at = Vector((0, s * 2.55, 14.08))
        p.box((0.3, 0.75, 0.12), at, (0.32, 0.33, 0.34), bevel=0.02, turn=turn_x(s * 6))
        p.box((0.24, 0.6, 0.01), at + Vector((0, 0, -0.066)), LAMP, PANEL, turn=turn_x(s * 6))
    p.cone((0, 0, 14.05), 0.09, 0.05, 0.12, GALV, sides=8)
    return p

def hw_lamp():
    # A roadside mast with one arm, for the verge where there is no lit median: 11 m, the arm
    # reaching 2 m over the road (-y).
    p = Prop('lamp', 'street')
    p.cone((0, 0, 0.3), 0.3, 0.28, 0.6, CONCRETE, sides=8)
    p.cone((0, 0, 0.6 + 5.5), 0.11, 0.065, 11.0, GALV, sides=8)
    pts = [(0, 0, 11.4), (0, -0.7, 11.95), (0, -1.6, 12.2)]
    for a, b in zip(pts, pts[1:]):
        p.rod(a, b, 0.04, GALV, sides=6, caps=False)
    at = Vector((0, -1.95, 12.16))
    p.box((0.28, 0.7, 0.11), at, (0.32, 0.33, 0.34), bevel=0.02, turn=turn_x(-6))
    p.box((0.22, 0.56, 0.01), at + Vector((0, 0, -0.06)), LAMP, PANEL, turn=turn_x(-6))
    return p

GANTRY_SPAN = 20.0          # between the legs; highway.js stretches x to fit the carriageway
GANTRY_LOW, GANTRY_HIGH = 6.6, 7.8   # the truss; sign boards hang in front of it, from 5.7 m up

def hw_gantry():
    # An overhead sign gantry over one carriageway: two tubular legs on concrete plinths and a box
    # truss across. The boards (highway.js) hang on the face towards the traffic (-y).
    p = Prop('gantry', 'street')
    half = GANTRY_SPAN / 2
    for x in (-half, half):
        p.box((1.2, 1.2, 0.6), (x, 0, 0.3), CONCRETE, bevel=0.04)
        p.box((0.8, 0.8, 0.04), (x, 0, 0.62), STEEL_DARK)
        p.cone((x, 0, 0.6 + (GANTRY_HIGH + 0.3 - 0.6) / 2), 0.24, 0.2, GANTRY_HIGH + 0.3 - 0.6, GALV, sides=10)
        p.box((0.7, 1.1, 0.2), (x, 0, GANTRY_HIGH + 0.25), STEEL)
    d = 0.45
    for y in (-d, d):
        for z in (GANTRY_LOW, GANTRY_HIGH):
            p.rod((-half, y, z), (half, y, z), 0.07, GALV, sides=6, caps=False)
    bays = 16
    for k in range(bays + 1):
        x = -half + GANTRY_SPAN * k / bays
        for y in (-d, d):
            p.rod((x, y, GANTRY_LOW), (x, y, GANTRY_HIGH), 0.035, GALV, sides=4, caps=False)
        for z in (GANTRY_LOW, GANTRY_HIGH):
            p.rod((x, -d, z), (x, d, z), 0.03, GALV, sides=4, caps=False)
        if k < bays:
            x1 = -half + GANTRY_SPAN * (k + 1) / bays
            flip = k % 2
            for y in (-d, d):
                a, b = (x, y, GANTRY_LOW if flip else GANTRY_HIGH), (x1, y, GANTRY_HIGH if flip else GANTRY_LOW)
                p.rod(a, b, 0.028, GALV, sides=4, caps=False)
    # Hangers for the boards, every 2.5 m across the front.
    for k in range(-3, 4):
        p.box((0.08, 0.08, 2.2), (k * 2.5, -d - 0.12, 6.5), STEEL)
    # A catwalk with a rail along the back for the sign crews.
    p.box((GANTRY_SPAN, 0.7, 0.04), (0, d + 0.4, GANTRY_LOW - 0.02), STEEL_DARK)
    p.rod((-half, d + 0.72, GANTRY_LOW + 1.0), (half, d + 0.72, GANTRY_LOW + 1.0), 0.025, GALV, sides=4, caps=False)
    return p

def hw_delineator():
    # A plastic guide post on the verge, 1 m high, with a reflector facing the traffic (-y):
    # red on the left-hand verge in South Africa; highway.js tints it per side.
    p = Prop('delineator', 'street')
    p.box((0.1, 0.06, 1.0), (0, 0, 0.5), WHITE_PAINT, bevel=0.012)
    p.box((0.102, 0.062, 0.12), (0, 0, 0.78), BLACK)
    p.box((0.05, 0.01, 0.11), (0, -0.034, 0.78), RED_EYE, PANEL)
    p.box((0.05, 0.01, 0.11), (0, 0.034, 0.78), WHITE_EYE, PANEL)
    return p

def hw_sos():
    # An emergency telephone on the verge: an orange cabinet on a post with a small hood.
    p = Prop('sos', 'street')
    p.box((0.4, 0.4, 0.15), (0, 0, 0.075), CONCRETE)
    p.box((0.1, 0.1, 1.0), (0, 0, 0.65), STEEL)
    p.box((0.5, 0.3, 0.7), (0, 0, 1.45), ORANGE, bevel=0.03)
    p.box((0.58, 0.4, 0.05), (0, -0.04, 1.83), ORANGE, bevel=0.01)
    p.box((0.34, 0.02, 0.36), (0, -0.155, 1.5), (0.05, 0.05, 0.06))
    p.box((0.1, 0.02, 0.07), (0, -0.165, 1.62), (0.9, 0.92, 0.95), PANEL)
    p.box((0.04, 0.02, 0.04), (0.12, -0.165, 1.62), (0.1, 0.8, 0.2), PANEL)
    return p

HIGHWAY = [hw_median, hw_guardrail, hw_mast, hw_lamp, hw_gantry, hw_delineator, hw_sos]
LIMITS = {'median': 60, 'guardrail': 120, 'mast': 260, 'lamp': 160, 'gantry': 1400, 'delineator': 90, 'sos': 160}

def make_highway():
    listing = sa.export_props(HIGHWAY, 'highway-props', {
        'kinds': ['plain', 'lamp'],
        'faces': '+z',
        'length': LENGTH,
        'gantry': {'span': GANTRY_SPAN, 'low': GANTRY_LOW, 'high': GANTRY_HIGH, 'board_face': -0.45 - 0.2, 'board_top': GANTRY_LOW - 0.2},
        'place': {
            'median': 'runs along x from -2 to +2 m: lay copies end to end along the middle of a dual carriageway. 0.8 m wide, 0.9 m high.',
            'guardrail': 'runs along x from -2 to +2 m; the beam face is towards +z: turn it to face the carriageway, on the edge of the shoulder.',
            'mast': 'stands on the median barrier (0.9 m up is its foot plate); arms reach 2.5 m each way along z, lamps 14 m up.',
            'lamp': 'stands on the verge; its arm reaches 2 m towards +z: turn that over the road. Lamp 12 m up.',
            'gantry': 'legs at x = -10 and +10 m; scale x to the span wanted. Truss 6.6 to 7.8 m up. Hang boards in front (+z) of z = 0.65, top at 6.4 m.',
            'delineator': 'on the verge every 50 m; the red reflector faces +z, the white one -z.',
            'sos': 'on the verge, facing the road (+z).',
        },
    })
    for entry in listing:
        limit = LIMITS[entry['name']]
        if entry['triangles'] > limit:
            raise SystemExit('%s has %d triangles, over its limit of %d' % (entry['name'], entry['triangles'], limit))
    return listing

if __name__ == '__main__':
    make_highway()
    print('highway props done', na.OUT, flush=True)
