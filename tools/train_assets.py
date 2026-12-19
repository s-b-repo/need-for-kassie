# Train cars for Need for Kassie, made in Blender, for public/trains3d.js (which the marketing
# session's public/trains.js runs on the map's railways, drawn instanced).
#
#   blender -b --factory-startup -P tools/train_assets.py -- [--out DIR] [--only NAME]
#
# Output (default public/assets/): train-props.bin/json, in the layout of unit-props (with uv).
#
# All invented: no operator's livery, name, logo or colours (no PRASA, Metrorail or Gautrain). The
# destination boards show place names only, painted by trains3d.js. Sizes, gaps, bogie places and
# liveries are the ones trains.js asked for.
#   commuter-cab   a 20 m suburban electric multiple unit car, 2.9 m wide, with a flat driving cab at
#                  the front and two pairs of sliding doors a side at +-5 m; Cape gauge (1,067 mm).
#                  Green lower body, cream upper, an orange stripe under dark windows, a grey roof and
#                  darker green doors.
#   commuter-mid   the same car with gangways at both ends and a pantograph on the roof.
#   rapid-cab      a 24 m rapid-rail car, 3.0 m wide, with a long raked nose and two wide doors a side;
#                  standard gauge (1,435 mm). Graphite with a cyan stripe and a white roof.
#   rapid-mid      the same car without the nose, with a pantograph.
# Bogie centres at +-0.35 of the length. Couplers reach half the gap between cars (0.7 m commuter,
# 0.8 m rapid), so cars coupled face to face are length + gap apart.
#
# Axes: x right, y forward (the cab end), z up; the export turns them to the game's (front -z, y up).
# trains3d.js turns them round for trains.js, which runs its cars +z forward. A car stands with its
# rails' top at z = 0 and the middle of its length at the origin.
# Face kinds as unit-props: 0 TRIM, 1 PAINT, 2 GLASS, 3 DECAL (uv into trains3d.js's board atlas:
# BOARDS below), 4 LAMP (uv.x: LAMPS below).
import bpy, bmesh, sys, os, math, json
from mathutils import Vector, Matrix

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import neon_assets as na
from neon_assets import Prop
from unit_assets import box, cyl, rod, quad, Hull, TRIM, PAINT, GLASS, DECAL, LAMP

C = na.srgb
BLACK = C('#15171a')
UNDER = C('#2a2c2f')
STEEL = C('#55595e')
RUBBER = C('#1d1e20')
GLASS_C = C('#18222b')
ROOF = C('#9ea3a8')
COPPER = C('#8a5a3a')
INSULATOR = C('#d6d2c8')

COMMUTER = {'length': 20.0, 'width': 2.9, 'roof': 3.58, 'floor': 1.2, 'bottom': 0.95, 'gauge': 1.067, 'wheel': 0.42,
            'bogie': 7.0, 'wheelbase': 2.4, 'gap': 0.7, 'lower': C('#2f5d50'), 'upper': C('#e6dfcb'), 'stripe': C('#e0782c'),
            'roofc': C('#9ea3a8'), 'door': C('#244a3f'), 'nose': C('#2f5d50'), 'doors': [-5.0, 5.0], 'door_w': 1.4}
RAPID = {'length': 24.0, 'width': 3.0, 'roof': 3.7, 'floor': 1.15, 'bottom': 0.95, 'gauge': 1.435, 'wheel': 0.43,
         'bogie': 8.4, 'wheelbase': 2.6, 'gap': 0.8, 'lower': C('#3a3f46'), 'upper': C('#3a3f46'), 'stripe': C('#35c4d6'),
         'roofc': C('#e9ebed'), 'door': C('#3a3f46'), 'nose': C('#35c4d6'), 'doors': [-6.0, 6.0], 'door_w': 1.6}

LAMPS = ['head', 'tail']
# Destination boards in trains3d.js's 512 x 128 atlas: [u0, v0, u1, v1] (v up).
BOARDS = {'commuter': [0, 0.5, 1, 1], 'rapid': [0, 0, 1, 0.5]}


def lamp(p, corners, which, outward):
    quad(p, corners, (1, 1, 1), LAMP, [(LAMPS.index(which) + 0.5, 0.5)] * 4, outward=outward)


def board(p, corners, cell, outward):
    u0, v0, u1, v1 = BOARDS[cell]
    quad(p, corners, (1, 1, 1), DECAL, [(u0, v0), (u1, v0), (u1, v1), (u0, v1)], outward=outward)


def profile(spec, w=None, roof=None, bottom=None):
    # Half a cross-section, bottom middle round to the roof's middle. Strips: 0 underside, 1 sill,
    # 2 lower side, 3 window band, 4 cantrail, 5 roof edge, 6 roof.
    # A nose's sections are the saloon's scaled: across to w, and between bottom and roof.
    W, R, B = spec['width'] / 2, spec['roof'], spec['bottom']
    w = W if w is None else w
    roof = R if roof is None else roof
    zb = B if bottom is None else bottom
    g, f = w / W, (roof - zb) / (R - B)
    base = [(0, B), (W - 0.1, B), (W, B + 0.2), (W, 1.85), (W, 2.95), (W - 0.09, R - 0.32), (W - 0.42, R - 0.07), (0, R)]
    return [(x * g, zb + (z - B) * f) for x, z in base]


def side_panel(p, spec, s, y0, y1, z0, z1, colour, kind=TRIM, off=0.006):
    x = s * (spec['width'] / 2 + off)
    quad(p, [(x, y0, z0), (x, y1, z0), (x, y1, z1), (x, y0, z1)], colour, kind, outward=(s, 0, 0))


def bogie(p, spec, yb):
    g, r, wb = spec['gauge'], spec['wheel'], spec['wheelbase']
    for s in (-1, 1):
        x = s * (g / 2 + 0.16)
        box(p, (0.16, wb + 0.7, 0.28), (x, yb, r + 0.05), UNDER)
        for dy in (-wb / 2, wb / 2):
            # A wheel on the rail and its axlebox outside it.
            cyl(p, (s * g / 2, yb + dy, r), r, 0.12, STEEL, sides=10, axis='x')
            box(p, (0.2, 0.34, 0.3), (s * (g / 2 + 0.3), yb + dy, r + 0.04), BLACK)
        # A brake unit between the wheels.
        box(p, (0.14, 0.4, 0.18), (s * (g / 2 + 0.12), yb, r + 0.02), STEEL)
    for dy in (-wb / 2, wb / 2):
        rod(p, (-g / 2, yb + dy, r), (g / 2, yb + dy, r), 0.07, STEEL, sides=6)
    # The bolster and the air springs under the body.
    box(p, (g + 0.5, 0.5, 0.22), (0, yb, r + 0.28), UNDER)
    for s in (-1, 1):
        cyl(p, (s * (g / 2 + 0.05), yb, spec['bottom'] - 0.12), 0.22, 0.2, RUBBER, sides=8, axis='z', caps=False)


def underframe(p, spec, cab):
    L, zb = spec['length'], spec['bottom']
    span = spec['bogie'] - 1.9
    # Equipment cases between the bogies, of a few sizes.
    for y, w, d, h in ((-span + 0.9, 1.6, 2.2, 0.42), (-span / 3, 2.1, 3.2, 0.5), (span / 3, 2.1, 2.6, 0.46), (span - 1.1, 1.5, 1.8, 0.38)):
        box(p, (w, d, h), (0, y, zb - h / 2), UNDER)
    box(p, (2.2, L - 1.0, 0.08), (0, 0, zb - 0.03), BLACK)


def coupler(p, spec, y, s):
    # A drawbar and the coupler's head, its face half the gap out from y; s = 1 at the front end.
    reach = spec['gap'] / 2
    box(p, (0.3, reach, 0.18), (0, y + s * reach / 2, spec['bottom'] - 0.05), BLACK)
    box(p, (0.38, 0.14, 0.3), (0, y + s * (reach - 0.07), spec['bottom'] - 0.05), STEEL)


def gangway(p, spec, y, s):
    # The flexible gangway at a car's inner end (stopping just short of its neighbour's), its end
    # door, and the coupler.
    zf = spec['floor']
    d = spec['gap'] / 2 - 0.02
    box(p, (1.25, d + 0.04, 2.2), (0, y + s * (d - 0.04) / 2, zf + 1.1), RUBBER)
    yd = y + s * (d + 0.005)
    quad(p, [(-0.45, yd, zf + 1.0), (0.45, yd, zf + 1.0), (0.45, yd, zf + 1.9), (-0.45, yd, zf + 1.9)], GLASS_C, GLASS, outward=(0, s, 0))
    coupler(p, spec, y, s)


def roof_kit(p, spec, pantograph):
    L, roof = spec['length'], spec['roof']
    # Air-conditioning units at both ends of the roof, a resistor case in the middle.
    for y in (-L / 2 + 3.2, L / 2 - 3.2):
        box(p, (1.9, 2.6, 0.24), (0, y, roof + 0.06), ROOF)
        for k in (-0.5, 0.5):
            quad(p, [(k - 0.3, y - 0.3, roof + 0.185), (k + 0.3, y - 0.3, roof + 0.185), (k + 0.3, y + 0.3, roof + 0.185), (k - 0.3, y + 0.3, roof + 0.185)], C('#5d6267'), outward=(0, 0, 1))
    if not pantograph:
        box(p, (1.2, 3.2, 0.14), (0, 0, roof + 0.02), ROOF)
        return
    # A pantograph, folded flat: its frame on four insulators, the arms and the head, all within
    # 0.3 m of the roof.
    yb = 1.0
    for x in (-0.55, 0.55):
        for y in (yb - 0.6, yb + 0.6):
            cyl(p, (x, y, roof + 0.06), 0.05, 0.12, INSULATOR, sides=6, axis='z', caps=False)
    box(p, (1.2, 1.4, 0.05), (0, yb, roof + 0.135), STEEL)
    rod(p, (0, yb - 0.5, roof + 0.18), (0, yb + 0.9, roof + 0.23), 0.035, STEEL, sides=6)
    rod(p, (0, yb + 0.9, roof + 0.23), (0, yb - 0.4, roof + 0.25), 0.025, STEEL, sides=6)
    box(p, (1.7, 0.08, 0.035), (0, yb - 0.4, roof + 0.28), COPPER)
    for x in (-0.85, 0.85):
        rod(p, (x * 0.7, yb - 0.4, roof + 0.28), (x, yb - 0.4, roof + 0.24), 0.018, STEEL, sides=4)
    # The cable from the pantograph to the roof's middle, on two insulators.
    rod(p, (0.3, yb + 0.7, roof + 0.18), (0.3, -3.0, roof + 0.12), 0.025, COPPER, sides=4)


def doors_and_windows(p, spec, front_end, rear_end):
    # Front_end / rear_end: how far along y the plain flank runs at each end.
    zf = spec['floor']
    dw = spec['door_w']
    for s in (-1, 1):
        cuts = sorted((y - dw / 2, y + dw / 2) for y in spec['doors'])
        # Windows between the doors and to the ends: panes in the dark band, with pillars.
        at = rear_end
        for a, b in cuts + [(front_end, front_end)]:
            if a - at > 0.8:
                n = max(1, round((a - at - 0.4) / 1.9))
                for k in range(n):
                    y0 = at + 0.25 + k * (a - at - 0.5) / n
                    y1 = y0 + (a - at - 0.5) / n - 0.12
                    side_panel(p, spec, s, y0, y1, 2.0, 2.82, GLASS_C, GLASS, off=0.008)
            at = b
        for a, b in cuts:
            # The door pair: two leaves with windows, a frame, a step light; its own colour.
            side_panel(p, spec, s, a - 0.05, b + 0.05, zf - 0.02, 3.05, BLACK, off=0.004)
            mid = (a + b) / 2
            for y0, y1 in ((a, mid - 0.012), (mid + 0.012, b)):
                side_panel(p, spec, s, y0, y1, zf, 3.0, spec['door'], PAINT, off=0.007)
                side_panel(p, spec, s, y0 + 0.1, y1 - 0.1, 1.95, 2.85, GLASS_C, GLASS, off=0.01)
            side_panel(p, spec, s, a, b, zf - 0.1, zf - 0.04, C('#e7d48a'), off=0.009)
            # A door-open lamp over each pair.
            side_panel(p, spec, s, mid - 0.08, mid + 0.08, 3.12, 3.2, C('#d9852a'), off=0.009)


def livery(p, spec, y0, y1):
    for s in (-1, 1):
        cuts = sorted((y - spec['door_w'] / 2 - 0.06, y + spec['door_w'] / 2 + 0.06) for y in spec['doors'])
        at = y0
        for a, b in cuts + [(y1, y1)]:
            if a > at:
                side_panel(p, spec, s, at, a, 1.74, 1.88, spec['stripe'], PAINT, off=0.005)
            at = b


def car_body(p, spec, sections, style):
    hull = Hull(sections, soft=0.08)
    hull.build(p, style)
    return hull


def straight(spec, y0, y1):
    return [(y0, profile(spec)), (y1, profile(spec))]


def plain_style(spec):
    def style(i, k, side):
        if k < 0:
            return (spec['upper'], PAINT)
        if k == 0:
            return (UNDER, TRIM)
        if k == 1:
            return (BLACK, TRIM)
        if k == 2:
            return (spec['lower'], PAINT)
        if k >= 5:
            return (spec['roofc'], PAINT)
        return (spec['upper'], PAINT)
    return style


def commuter(name, cab, pantograph):
    spec = COMMUTER
    p = Prop(name, 'floor')
    L = spec['length']
    hl = L / 2
    if cab:
        # The cab: the body runs to a flat front, slightly narrowed and rounded at its edges.
        W = spec['width'] / 2
        S = [(-hl, profile(spec)), (hl - 0.5, profile(spec)), (hl - 0.12, profile(spec, w=W - 0.03, roof=spec['roof'] - 0.04)),
             (hl, profile(spec, w=W - 0.1, roof=spec['roof'] - 0.1))]
    else:
        S = straight(spec, -hl, hl)
    car_body(p, spec, S, plain_style(spec))
    doors_and_windows(p, spec, hl - (1.6 if cab else 0.6), -hl + 0.6)
    livery(p, spec, -hl + 0.2, hl - (0.5 if cab else 0.2))
    underframe(p, spec, cab)
    for yb in (spec['bogie'], -spec['bogie']):
        bogie(p, spec, yb)
    roof_kit(p, spec, pantograph)
    gangway(p, spec, -hl, -1)
    if not cab:
        gangway(p, spec, hl, 1)
    else:
        yf = hl + 0.006
        # The cab's side windows and the driver's door, ahead of the saloon.
        for s in (-1, 1):
            side_panel(p, spec, s, hl - 1.45, hl - 0.65, spec['floor'], 3.0, BLACK, off=0.004)
            side_panel(p, spec, s, hl - 1.4, hl - 0.7, 2.0, 2.85, GLASS_C, GLASS, off=0.008)
        # The front: two big windscreen panes, the green lower front under the orange stripe with a
        # door panel in its middle, the lamps, the board.
        for a, b in ((-1.16, -0.06), (0.06, 1.16)):
            quad(p, [(b, yf, 2.1), (a, yf, 2.1), (a, yf, 3.04), (b, yf, 3.04)], GLASS_C, GLASS, outward=(0, 1, 0))
        quad(p, [(1.26, yf, 1.0), (-1.26, yf, 1.0), (-1.26, yf, 1.74), (1.26, yf, 1.74)], spec['lower'], PAINT, outward=(0, 1, 0))
        quad(p, [(1.3, yf, 1.74), (-1.3, yf, 1.74), (-1.3, yf, 1.88), (1.3, yf, 1.88)], spec['stripe'], PAINT, outward=(0, 1, 0))
        quad(p, [(0.42, yf + 0.004, 1.02), (-0.42, yf + 0.004, 1.02), (-0.42, yf + 0.004, 1.72), (0.42, yf + 0.004, 1.72)], spec['door'], PAINT, outward=(0, 1, 0))
        for s in (-1, 1):
            x = s * 0.88
            quad(p, [(x + 0.2, yf + 0.008, 1.28), (x - 0.2, yf + 0.008, 1.28), (x - 0.2, yf + 0.008, 1.5), (x + 0.2, yf + 0.008, 1.5)], BLACK, outward=(0, 1, 0))
            lamp(p, [(x + 0.17, yf + 0.012, 1.31), (x + 0.02, yf + 0.012, 1.31), (x + 0.02, yf + 0.012, 1.47), (x + 0.17, yf + 0.012, 1.47)], 'head', (0, 1, 0))
            lamp(p, [(x - 0.02, yf + 0.012, 1.31), (x - 0.17, yf + 0.012, 1.31), (x - 0.17, yf + 0.012, 1.47), (x - 0.02, yf + 0.012, 1.47)], 'tail', (0, 1, 0))
        box(p, (1.7, 0.03, 0.28), (0, yf, 3.24), BLACK)
        board(p, [(0.76, yf + 0.018, 3.13), (-0.76, yf + 0.018, 3.13), (-0.76, yf + 0.018, 3.35), (0.76, yf + 0.018, 3.35)], 'commuter', (0, 1, 0))
        for x in (-0.65, 0.6):
            rod(p, (x, yf + 0.03, 2.14), (x + 0.5, yf + 0.03, 2.48), 0.012, BLACK, sides=4)
        # The anticlimber and the coupler.
        box(p, (2.5, 0.16, 0.2), (0, hl + 0.08, spec['bottom'] + 0.08), BLACK)
        coupler(p, spec, hl, 1)
    return p, spec


def rapid(name, cab, pantograph):
    spec = RAPID
    p = Prop(name, 'floor')
    L = spec['length']
    hl = L / 2
    if cab:
        # The nose: from the saloon's section the roof falls and the sides tuck in over 3 m, the
        # windscreen across the falling strips.
        S = [(-hl, profile(spec)), (hl - 3.4, profile(spec)), (hl - 2.4, profile(spec, w=1.49, roof=spec['roof'] - 0.06)),
             (hl - 1.3, profile(spec, w=1.44, roof=3.05)), (hl - 0.55, profile(spec, w=1.3, roof=2.35, bottom=0.98)),
             (hl, profile(spec, w=1.02, roof=1.85, bottom=1.05))]
    else:
        S = straight(spec, -hl, hl)
    base = plain_style(spec)

    def style(i, k, side):
        if not cab:
            return base(i, k, side)
        # Segments: 0 the saloon, 1 the roof starting down, 2 the glass canopy, 3 the windscreen,
        # 4 the nose's tip; the front cap is the tip's face.
        if (i == 2 and k >= 4) or (i == 3 and k >= 3):
            return (GLASS_C, GLASS)
        # The stripe's colour sweeps round the nose's lower half.
        if (i == 3 and k in (1, 2)) or (i == 4 and 0 < k <= 2):
            return (spec['nose'], PAINT)
        if i == 4 or i == len(S) - 1:
            return (spec['lower'], PAINT)
        return base(i, k, side)
    hull = car_body(p, spec, S, style)
    doors_and_windows(p, spec, hl - (3.6 if cab else 0.6), -hl + 0.6)
    livery(p, spec, -hl + 0.2, hl - (3.45 if cab else 0.2))
    underframe(p, spec, cab)
    for yb in (spec['bogie'], -spec['bogie']):
        bogie(p, spec, yb)
    roof_kit(p, spec, pantograph)
    gangway(p, spec, -hl, -1)
    if not cab:
        gangway(p, spec, hl, 1)
    else:
        # The nose's face: a black band with the lamps in it.
        yf = hl + 0.006
        tip = S[-1][1]
        zb = tip[0][1]
        quad(p, [(0.9, yf, zb + 0.1), (-0.9, yf, zb + 0.1), (-0.9, yf, zb + 0.42), (0.9, yf, zb + 0.42)], BLACK, outward=(0, 1, 0))
        for sx in (-1, 1):
            def at(a, b):
                return [(sx * a, yf + 0.006, zb + 0.17), (sx * b, yf + 0.006, zb + 0.17), (sx * b, yf + 0.006, zb + 0.35), (sx * a, yf + 0.006, zb + 0.35)]
            c = at(0.36, 0.66)
            lamp(p, c if sx > 0 else [c[1], c[0], c[3], c[2]], 'head', (0, 1, 0))
            c = at(0.7, 0.84)
            lamp(p, c if sx > 0 else [c[1], c[0], c[3], c[2]], 'tail', (0, 1, 0))
        # The board at the windscreen's top, on the glass along the centre line where it slopes down.
        (ya, ra), (yb_, rb) = (S[3][0], S[3][1][-1][1]), (S[4][0], S[4][1][-1][1])
        def centre(y):
            return ra + (rb - ra) * (y - ya) / (yb_ - ya)
        y0, y1 = ya + 0.05, ya + 0.24
        n = Vector((0, rb - ra, -(yb_ - ya))).normalized()
        if n.z < 0:
            n = -n
        n = Vector((0, -n.y, n.z)) if n.y < 0 else n
        lift = n * 0.045
        corners = [(0.55, y1, centre(y1)), (-0.55, y1, centre(y1)), (-0.55, y0, centre(y0)), (0.55, y0, centre(y0))]
        board(p, [tuple(Vector(c) + lift) for c in corners], 'rapid', tuple(n))
        box(p, (1.9, 0.12, 0.18), (0, hl - 0.05, spec['bottom'] + 0.12), BLACK)
        coupler(p, spec, hl - 0.15, 1)
    return p, spec


BUILDERS = [
    lambda: commuter('commuter-cab', True, False),
    lambda: commuter('commuter-mid', False, True),
    lambda: rapid('rapid-cab', True, False),
    lambda: rapid('rapid-mid', False, True),
]
LIMIT = 2000


def shade_by_height(scene, obj, mount):
    # As in bus_assets: the long flat flanks fool a per-vertex occlusion bake, so shade by height
    # instead (the rail's top at 0, the body above about 1 m), with downward faces darker.
    mesh = obj.data
    ao = mesh.color_attributes.new('ao', 'FLOAT_COLOR', 'CORNER')
    values = []
    for poly in mesh.polygons:
        down = poly.normal.z < -0.5
        for li in poly.loop_indices:
            z = mesh.vertices[mesh.loops[li].vertex_index].co.z
            t = max(0.0, min(1.0, z / 2.2))
            occ = 0.4 + 0.6 * t * t * (3 - 2 * t)
            if down:
                occ *= 0.6
            values += [occ, occ, occ, 1.0]
    ao.data.foreach_set('color', values)
    return ao


def info(name, spec, cab, pantograph, data):
    hl = spec['length'] / 2
    top = float(data['position'][:, 1].max())
    out = {'length': spec['length'], 'width': spec['width'], 'height': round(top, 3), 'floor': spec['floor'],
           'gauge': spec['gauge'], 'wheel': spec['wheel'], 'bogies': [-spec['bogie'], spec['bogie']],
           'gap': spec['gap'], 'coupler': round(hl + spec['gap'] / 2, 3), 'nose': round(float(-data['position'][:, 2].min()), 3), 'cab': cab, 'pantograph': pantograph}
    return out


def make_trains():
    na.bake_occlusion = shade_by_height
    blob = bytearray()
    listing, cars = [], {}
    for build in BUILDERS:
        scene = na.fresh()
        na.world_light(scene, (1, 1, 1), 1)
        p, spec = build()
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
        cab = p.name.endswith('-cab')
        cars[p.name] = info(p.name, spec, cab, p.name.endswith('-mid'), data)
        print('train car', p.name, entry['vertices'], 'vertices', entry['triangles'], 'triangles', flush=True)
        if entry['triangles'] > LIMIT:
            raise SystemExit('%s has %d triangles, over the limit of %d' % (p.name, entry['triangles'], LIMIT))
    if not na.ONLY:
        with open(os.path.join(na.OUT, 'train-props.bin'), 'wb') as f:
            f.write(bytes(blob))
        with open(os.path.join(na.OUT, 'train-props.json'), 'w') as f:
            json.dump({'props': listing, 'kinds': ['trim', 'paint', 'glass', 'decal', 'lamp'], 'lamps': LAMPS, 'faces': '-z',
                       'cars': cars, 'boards': BOARDS}, f, separators=(',', ':'))
    return listing


if __name__ == '__main__':
    make_trains()
    print('train cars done', na.OUT, flush=True)
