# Buses and a bus rapid transit station for Need for Kassie, made in Blender, for public/buses3d.js
# (which hands them to the Gauteng session's traffic in commuters.js and its busway stations).
#
#   blender -b --factory-startup -P tools/bus_assets.py -- [--out DIR] [--only NAME]
#
# Output (default public/assets/): bus-props.bin/json, in the layout of unit-props (with uv).
#
# All invented: no operator's livery, name, logo or colours (no Rea Vaya, A Re Yeng, Metrobus or
# Putco). Route boards carry made-up routes, painted by buses3d.js into its own small atlas.
#   citybus   a 12 m low-floor city bus, 2.55 m wide and 3.2 m tall, doors on the left (kerb) side
#             ahead of the front axle and between the axles; amber LED route boards.
#   brtbus    a 12.5 m rigid trunk bus for the busways, high floor (0.9 m, level with the stations),
#             three doors on the RIGHT for the median stations; 3.3 m tall.
#   brt-bay   one 5 m bay of a median station: a 0.9 m platform 4.4 m wide, glass walls on both sides
#             with a sliding door to each busway, steel posts, a roof and lights. Tile it along x.
#   brt-entry the station's entrance end, 3 m: an end wall with a gateway, turnstiles and a ticket
#             kiosk. brt-cap is the closed end, 1 m. brt-ramp runs from the platform (x = 0) down to
#             the road at x = 9 m (1:10), 2.2 m wide with handrails.
#
# Axes: x right, y forward (a bus's nose; along the station for its pieces), z up; the export turns
# them to the game's (nose -z, y up). A bus stands on z = 0 with the middle of its length at the
# origin. Its wheels are not here: commuters.js draws them from the json's axles, track and radius.
# Face kinds as unit-props: 0 TRIM, 1 PAINT (the body: tinted by the traffic's instance colour),
# 2 GLASS, 3 DECAL (uv into buses3d.js's route atlas: ROUTE_ATLAS cells below), 4 LAMP (uv.x 0).
import bpy, bmesh, sys, os, math, json
from mathutils import Vector, Matrix

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import neon_assets as na
from neon_assets import Prop, turn_x, turn_y, turn_z
from unit_assets import box, cyl, rod, quad, prism, TRIM, PAINT, GLASS, DECAL, LAMP

C = na.srgb
WHITE = (1, 1, 1)
BLACK = C('#141619')
RUBBER = C('#1b1d20')
GLASS_C = C('#1c2731')
GREY = C('#8d939a')
ROOF = C('#d9dcdf')
STEEL = C('#5b6168')
STEEL_LIGHT = C('#a3a9b0')
CONCRETE = C('#a39f95')
CONCRETE_DARK = C('#7c786f')
TACTILE = C('#e2b821')
LENS = C('#e8e6dc')
# Stripes: invented liveries. The city bus's body takes its fleet colour from the instance tint
# (buses3d.js TINTS suggests one); the stripe and roof are fixed.
CITY_STRIPE = C('#f2b51c')
BRT_STRIPE = C('#ef7a1a')
STATION_BAND = C('#1f7f86')

# Route board cells in buses3d.js's 1024 x 128 atlas: [u0, v0, u1, v1] (v up).
ROUTE_ATLAS = {
    'city-front': [0, 0.5, 0.5, 1], 'brt-front': [0.5, 0.5, 1, 1],
    'city-side': [0, 0, 0.25, 0.5], 'brt-side': [0.25, 0, 0.5, 0.5],
    'city-rear': [0.5, 0, 0.6875, 0.5], 'brt-rear': [0.6875, 0, 0.875, 0.5],
}

CITY = {'length': 12.0, 'width': 2.55, 'height': 3.05, 'axles': (3.3, -2.8), 'radius': 0.5, 'track': 2.04, 'floor': 0.36}
BRT = {'length': 12.5, 'width': 2.55, 'height': 3.15, 'axles': (3.45, -2.75), 'radius': 0.52, 'track': 2.06, 'floor': 0.9}


def board(p, corners, cell, outward):
    # A route board face: corners bottom left, bottom right, top right, top left as a viewer sees them.
    u0, v0, u1, v1 = ROUTE_ATLAS[cell]
    quad(p, corners, WHITE, DECAL, [(u0, v0), (u1, v0), (u1, v1), (u0, v1)], outward=outward)


def outline(L, H, bottom, axles, arch=0.68, arch_z=0.45, corner=0.22):
    # The side view (y, z) of the body: the floor line with a notch over each wheel, the nose, the
    # roof with rounded ends, the tail.
    pts = []
    hl = L / 2
    pts.append((-hl, bottom))
    for ay in sorted(axles):
        pts.append((ay - arch, bottom))
        pts.append((ay - arch, arch_z))
        for k in range(1, 8):
            a = math.pi - k * math.pi / 8
            pts.append((ay + arch * math.cos(a), arch_z + arch * math.sin(a)))
        pts.append((ay + arch, arch_z))
        pts.append((ay + arch, bottom))
    pts.append((hl, bottom))
    for k in range(5):
        a = k * (math.pi / 2) / 4
        pts.append((hl - corner + corner * math.cos(a), H - corner + corner * math.sin(a)))
    for k in range(5):
        a = math.pi / 2 + k * (math.pi / 2) / 4
        pts.append((-hl + corner + corner * math.cos(a), H - corner + corner * math.sin(a)))
    return pts


def inset(pts, L, d):
    # The same outline with its nose and tail pulled in by d (for the rounded vertical corners).
    hl = L / 2
    return [(max(-hl + d, min(hl - d, y)), z) for y, z in pts]


def body(p, spec):
    L, W, H, f = spec['length'], spec['width'], spec['height'], spec['floor']
    pts = outline(L, H, 0.3, spec['axles'])
    hw = W / 2
    # The core, and the two side skins pulled in at the ends (a chamfered vertical corner) and stopping
    # under the roof's rounded edge.
    R = 0.12
    prism(p, pts, -hw + R, hw - R, WHITE, PAINT)
    low = outline(L, H - R, 0.3, spec['axles'], corner=0.16)
    for s in (-1, 1):
        a, b = sorted((s * (hw - R), s * hw))
        prism(p, inset(low, L, 0.07), a, b, WHITE, PAINT)
        # The rounded roof edge: a quarter round along the length.
        # A closed pie slice (the corner point and the arc), so take() can find its outside.
        edge = bmesh.new()
        n = 4
        poly = [(s * (hw - R), H - R)] + [(s * (hw - R + R * math.cos(k * math.pi / 2 / n)), H - R + R * math.sin(k * math.pi / 2 / n)) for k in range(n + 1)]
        a = [edge.verts.new((x, -L / 2 + 0.2, z)) for x, z in poly]
        b = [edge.verts.new((x, L / 2 - 0.2, z)) for x, z in poly]
        edge.faces.new(a)
        edge.faces.new(b[::-1])
        for i in range(len(poly)):
            j = (i + 1) % len(poly)
            edge.faces.new((a[i], a[j], b[j], b[i]))
        p.take(edge, WHITE, PAINT)
    # Dark housings behind the wheels, so the arches read as openings.
    for ay in spec['axles']:
        box(p, (W - 0.5, 1.3, 0.7), (0, ay, 0.72), BLACK)
        # Rubber arch lips round each opening.
        for s in (-1, 1):
            for k in range(8):
                a0, a1 = math.pi - k * math.pi / 8, math.pi - (k + 1) * math.pi / 8
                y0, z0 = ay + 0.7 * math.cos(a0), 0.45 + 0.7 * math.sin(a0)
                y1, z1 = ay + 0.7 * math.cos(a1), 0.45 + 0.7 * math.sin(a1)
                rod(p, (s * (hw + 0.005), y0, z0), (s * (hw + 0.005), y1, z1), 0.035, RUBBER, sides=4)
    # The roof: a pale cap and the air-conditioning pod.
    box(p, (W - 0.3, L - 0.8, 0.05), (0, 0, H + 0.02), ROOF)
    box(p, (1.7, 3.2, 0.24), (0, -0.6, H + 0.16), ROOF, bevel=0.05)
    for y in (2.8, -3.6):
        box(p, (0.8, 0.8, 0.07), (0, y, H + 0.06), GREY)
    # Bumpers and the skirt's rubbing strip.
    for y in (L / 2 + 0.02, -L / 2 - 0.02):
        box(p, (W - 0.1, 0.12, 0.3), (0, y, 0.45), BLACK, bevel=0.03)
    for s in (-1, 1):
        box(p, (0.03, L - 0.6, 0.08), (s * (hw + 0.012), 0, 0.42), BLACK)


def side_glass(p, spec, z0, z1, gaps, s):
    # The window band on side s: panes between pillars, leaving the door openings (gaps: [(y0, y1)]).
    L, hw = spec['length'], spec['width'] / 2
    x = s * (hw + 0.004)
    y_from, y_to = -L / 2 + 0.6, L / 2 - 0.9
    cuts = sorted(gaps)
    spans, at = [], y_from
    for g0, g1 in cuts:
        if g0 > at:
            spans.append((at, min(g0, y_to)))
        at = max(at, g1)
    if at < y_to:
        spans.append((at, y_to))
    for a, b in spans:
        if b - a < 0.3:
            continue
        quad(p, [(x, a, z0), (x, b, z0), (x, b, z1), (x, a, z1)], GLASS_C, GLASS, outward=(s, 0, 0))
        n = max(1, round((b - a) / 1.5))
        for k in range(n + 1):
            y = a + (b - a) * k / n
            box(p, (0.03, 0.09, z1 - z0 + 0.04), (s * (hw + 0.01), y, (z0 + z1) / 2), BLACK)
        for z in (z0 - 0.02, z1 + 0.02):
            box(p, (0.03, b - a, 0.05), (s * (hw + 0.01), (a + b) / 2, z), BLACK)


def door(p, spec, y0, y1, z0, z1, s):
    # A pair of glazed folding leaves in a black frame, on side s.
    hw = spec['width'] / 2
    x = s * (hw + 0.006)
    mid = (y0 + y1) / 2
    for a, b in ((y0 + 0.05, mid - 0.015), (mid + 0.015, y1 - 0.05)):
        quad(p, [(x, a, z0 + 0.08), (x, b, z0 + 0.08), (x, b, z1 - 0.05), (x, a, z1 - 0.05)], GLASS_C, GLASS, outward=(s, 0, 0))
        box(p, (0.035, b - a, 0.07), (x, (a + b) / 2, (z0 + z1) / 2 - 0.25), BLACK)
    for y in (y0, mid, y1):
        box(p, (0.04, 0.07, z1 - z0), (x, y, (z0 + z1) / 2), BLACK)
    box(p, (0.04, y1 - y0, 0.07), (x, mid, z1), BLACK)
    box(p, (0.04, y1 - y0, 0.06), (x, mid, z0 + 0.03), BLACK)


def front_and_rear(p, spec, name, stripe):
    L, W, H = spec['length'], spec['width'], spec['height']
    hl, hw = L / 2, W / 2
    yf, yr = hl + 0.004, -hl - 0.004
    # The windscreen in two panes, a black band over it holding the route board.
    for a, b in ((-hw + 0.15, -0.02), (0.02, hw - 0.15)):
        quad(p, [(a, yf, 1.05), (b, yf, 1.05), (b, yf, H - 0.42), (a, yf, H - 0.42)], GLASS_C, GLASS, outward=(0, 1, 0))
    box(p, (W - 0.24, 0.02, 0.36), (0, yf, H - 0.22), BLACK)
    board(p, [(hw - 0.3, yf + 0.012, H - 0.36), (-hw + 0.3, yf + 0.012, H - 0.36), (-hw + 0.3, yf + 0.012, H - 0.1), (hw - 0.3, yf + 0.012, H - 0.1)], name + '-front', (0, 1, 0))
    # Wipers parked at the foot of the screen.
    for x in (-0.55, 0.45):
        rod(p, (x, yf + 0.02, 1.08), (x + 0.75, yf + 0.02, 1.12), 0.012, BLACK, sides=4)
    # Headlamp housings (the lenses are drawn by commuters.js from info.head).
    for s in (-1, 1):
        box(p, (0.42, 0.03, 0.22), (s * 0.98, yf, 0.66), BLACK)
        box(p, (0.16, 0.025, 0.08), (s * 0.98, yf + 0.004, 0.86), C('#e9a53a'))
    # The grille panel and a stripe across the nose and the tail.
    box(p, (1.1, 0.02, 0.24), (0, yf, 0.68), C('#2a2d31'))
    for y in (yf, yr):
        box(p, (W - 0.12, 0.02, 0.12), (0, y, 1.0), stripe)
    # Rams-horn mirrors.
    for s in (-1, 1):
        rod(p, (s * (hw - 0.05), hl - 0.2, H - 0.35), (s * (hw + 0.22), hl + 0.35, H - 0.45), 0.025, BLACK, sides=5)
        rod(p, (s * (hw + 0.22), hl + 0.35, H - 0.45), (s * (hw + 0.24), hl + 0.38, H - 0.8), 0.025, BLACK, sides=5)
        box(p, (0.09, 0.2, 0.42), (s * (hw + 0.25), hl + 0.38, H - 1.0), BLACK, bevel=0.02)
    # Rear: a small window, the route number, the engine grille and lamp housings.
    quad(p, [(hw - 0.35, yr, 2.0), (-hw + 0.35, yr, 2.0), (-hw + 0.35, yr, H - 0.4), (hw - 0.35, yr, H - 0.4)], GLASS_C, GLASS, outward=(0, -1, 0))
    box(p, (0.72, 0.02, 0.28), (0, yr, H - 0.24), BLACK)
    board(p, [(-0.3, yr - 0.012, H - 0.35), (0.3, yr - 0.012, H - 0.35), (0.3, yr - 0.012, H - 0.13), (-0.3, yr - 0.012, H - 0.13)], name + '-rear', (0, -1, 0))
    for k in range(7):
        box(p, (1.5, 0.03, 0.04), (0, yr - 0.004, 0.68 + k * 0.1), C('#25282c'))
    for s in (-1, 1):
        box(p, (0.24, 0.03, 0.5), (s * 1.05, yr, 0.88), BLACK)
    box(p, (0.52, 0.02, 0.12), (0, yr - 0.006, 0.42), C('#f2f2ec'))  # the plate, blank


def make_bus(name, spec, stripe, doors_side, doors, glass_z):
    p = Prop(name + 'bus', 'floor')
    body(p, spec)
    front_and_rear(p, spec, name, stripe)
    L, W = spec['length'], spec['width']
    hw = W / 2
    for s in (-1, 1):
        gaps = [(a - 0.02, b + 0.02) for a, b in doors] if s == doors_side else []
        # The driver's window on the right, ahead of the band.
        side_glass(p, spec, glass_z[0], glass_z[1], gaps, s)
        # The livery stripe under the windows, broken at the doors.
        at = -L / 2 + 0.1
        for a, b in sorted(gaps) + [(L / 2 - 0.1, L / 2)]:
            if a > at:
                box(p, (0.025, a - at, 0.13), (s * (hw + 0.008), (at + a) / 2, glass_z[0] - 0.16), stripe)
            at = b
    quad(p, [(hw + 0.004, L / 2 - 0.85, glass_z[0] - 0.1), (hw + 0.004, L / 2 - 0.2, glass_z[0] - 0.1), (hw + 0.004, L / 2 - 0.2, glass_z[1]), (hw + 0.004, L / 2 - 0.85, glass_z[1])], GLASS_C, GLASS, outward=(1, 0, 0))
    for a, b in doors:
        door(p, spec, a, b, spec['floor'], spec['height'] - 0.32, doors_side)
    # The side route board, in the window just behind the front door.
    a, b = sorted(doors)[-1]
    x = doors_side * (hw + 0.012)
    y0 = a - 0.95
    corners = [(x, y0 + 0.7, glass_z[1] - 0.3), (x, y0, glass_z[1] - 0.3), (x, y0, glass_z[1] - 0.08), (x, y0 + 0.7, glass_z[1] - 0.08)]
    if doors_side > 0:
        corners = [corners[1], corners[0], corners[3], corners[2]]
    board(p, corners, name + '-side', (doors_side, 0, 0))
    return p


def citybus():
    hl = CITY['length'] / 2
    return make_bus('city', CITY, CITY_STRIPE, -1, [(hl - 1.75, hl - 0.45), (-0.55, 0.75)], (1.35, 2.62))


def brtbus():
    hl = BRT['length'] / 2
    p = make_bus('brt', BRT, BRT_STRIPE, 1, [(hl - 2.0, hl - 0.75), (-0.75, 0.55), (-hl + 1.4, -hl + 2.6)], (1.6, 2.72))
    # The high floor shows as a deeper skirt with a step light under each door.
    for a, b in [(BRT['length'] / 2 - 2.0, BRT['length'] / 2 - 0.75), (-0.75, 0.55), (-BRT['length'] / 2 + 1.4, -BRT['length'] / 2 + 2.6)]:
        box(p, (0.03, b - a, 0.04), (BRT['width'] / 2 + 0.01, (a + b) / 2, 0.88), C('#f2d36b'))
    return p


# ---- the median station ------------------------------------------------------------------------
PLAT_H, PLAT_W, WALL_Y, ROOF_Z = 0.9, 4.4, 1.9, 3.35


def slab(p, x0, x1):
    box(p, (x1 - x0, PLAT_W, PLAT_H), ((x0 + x1) / 2, 0, PLAT_H / 2), CONCRETE)
    box(p, (x1 - x0, PLAT_W + 0.06, 0.12), ((x0 + x1) / 2, 0, PLAT_H - 0.06), CONCRETE_DARK)
    for s in (-1, 1):
        quad(p, [(x0, s * (PLAT_W / 2 - 0.05), PLAT_H + 0.005), (x1, s * (PLAT_W / 2 - 0.05), PLAT_H + 0.005), (x1, s * (PLAT_W / 2 - 0.45), PLAT_H + 0.005), (x0, s * (PLAT_W / 2 - 0.45), PLAT_H + 0.005)], TACTILE, outward=(0, 0, 1))


def roof(p, x0, x1):
    box(p, (x1 - x0, PLAT_W + 0.9, 0.14), ((x0 + x1) / 2, 0, ROOF_Z), C('#dfe2e4'))
    for s in (-1, 1):
        box(p, (x1 - x0, 0.06, 0.32), ((x0 + x1) / 2, s * (PLAT_W / 2 + 0.45), ROOF_Z - 0.06), STATION_BAND)
    # A light strip under the roof.
    quad(p, [(x0 + 0.2, -0.15, ROOF_Z - 0.075), (x1 - 0.2, -0.15, ROOF_Z - 0.075), (x1 - 0.2, 0.15, ROOF_Z - 0.075), (x0 + 0.2, 0.15, ROOF_Z - 0.075)], C('#fff6e0'), LAMP, [(0.5, 0.5)] * 4, outward=(0, 0, -1))


def glass_wall(p, x0, x1, y, out):
    quad(p, [(x0, y, PLAT_H + 0.12), (x1, y, PLAT_H + 0.12), (x1, y, ROOF_Z - 0.3), (x0, y, ROOF_Z - 0.3)], GLASS_C, GLASS, outward=(0, out, 0))
    quad(p, [(x0, y, PLAT_H + 0.12), (x1, y, PLAT_H + 0.12), (x1, y, ROOF_Z - 0.3), (x0, y, ROOF_Z - 0.3)], GLASS_C, GLASS, outward=(0, -out, 0))
    for z in (PLAT_H + 0.08, PLAT_H + 1.05, ROOF_Z - 0.27):
        box(p, (x1 - x0, 0.05, 0.06), ((x0 + x1) / 2, y, z), STEEL)


def brt_bay():
    p = Prop('brt-bay', 'floor')
    x0, x1 = -2.5, 2.5
    slab(p, x0, x1)
    for s in (-1, 1):
        y = s * WALL_Y
        glass_wall(p, x0, -0.95, y, s)
        glass_wall(p, 0.95, x1, y, s)
        # The sliding door to the busway: two leaves, a header with its signal lamp.
        for a, b in ((-0.93, -0.01), (0.01, 0.93)):
            quad(p, [(a, y + s * 0.03, PLAT_H + 0.05), (b, y + s * 0.03, PLAT_H + 0.05), (b, y + s * 0.03, 3.0), (a, y + s * 0.03, 3.0)], GLASS_C, GLASS, outward=(0, s, 0))
            box(p, (b - a, 0.05, 0.08), ((a + b) / 2, y + s * 0.03, 3.0), STEEL)
            box(p, (0.05, 0.05, 2.1), (a if a < 0 else b, y + s * 0.03, PLAT_H + 1.05), STEEL)
        box(p, (2.0, 0.12, 0.3), (0, y, 3.15), STEEL)
        box(p, (0.16, 0.03, 0.08), (0, y + s * 0.07, 3.15), C('#3be06a'), lamp=None)
        for x in (x0 + 0.04, -0.97, 0.97):
            box(p, (0.1, 0.1, ROOF_Z - PLAT_H), (x, y, (PLAT_H + ROOF_Z) / 2), STEEL)
    # A bench down the middle and the roof.
    box(p, (2.4, 0.45, 0.06), (0, 0, PLAT_H + 0.46), STEEL_LIGHT)
    for x in (-1.0, 1.0):
        box(p, (0.06, 0.4, 0.44), (x, 0, PLAT_H + 0.22), STEEL)
    roof(p, x0, x1)
    return p


def brt_entry():
    p = Prop('brt-entry', 'floor')
    x0, x1 = -1.5, 1.5
    slab(p, x0, x1)
    for s in (-1, 1):
        glass_wall(p, x0, x1, s * WALL_Y, s)
        box(p, (0.1, 0.1, ROOF_Z - PLAT_H), (x0 + 0.04, s * WALL_Y, (PLAT_H + ROOF_Z) / 2), STEEL)
        box(p, (0.1, 0.1, ROOF_Z - PLAT_H), (x1 - 0.04, s * WALL_Y, (PLAT_H + ROOF_Z) / 2), STEEL)
    # The end wall with its gateway (1.6 m wide, in the middle) where the ramp arrives.
    for a, b in ((-WALL_Y, -0.8), (0.8, WALL_Y)):
        quad(p, [(x1, a, PLAT_H + 0.12), (x1, b, PLAT_H + 0.12), (x1, b, ROOF_Z - 0.3), (x1, a, ROOF_Z - 0.3)], GLASS_C, GLASS, outward=(1, 0, 0))
        quad(p, [(x1, a, PLAT_H + 0.12), (x1, b, PLAT_H + 0.12), (x1, b, ROOF_Z - 0.3), (x1, a, ROOF_Z - 0.3)], GLASS_C, GLASS, outward=(-1, 0, 0))
    for y in (-0.8, 0.8):
        box(p, (0.1, 0.1, ROOF_Z - PLAT_H), (x1, y, (PLAT_H + ROOF_Z) / 2), STEEL)
    box(p, (0.1, 1.7, 0.3), (x1, 0, ROOF_Z - 0.2), STATION_BAND)
    # Turnstiles: three waist-high posts with arms.
    for y in (-0.55, 0, 0.55):
        box(p, (0.5, 0.18, 1.0), (x1 - 0.9, y - 0.2 if y < 0 else y + 0.2 if y > 0 else y, PLAT_H + 0.5), STEEL_LIGHT, bevel=0.02)
    for y in (-0.3, 0.3):
        rod(p, (x1 - 0.9, y, PLAT_H + 0.9), (x1 - 0.9, y + (0.22 if y < 0 else -0.22), PLAT_H + 0.9), 0.02, STEEL, sides=5)
    # The ticket kiosk on one side, with its window to the gateway.
    box(p, (1.2, 1.0, 2.2), (x0 + 0.75, -1.25, PLAT_H + 1.1), C('#d4d6d2'), bevel=0.03)
    quad(p, [(x0 + 1.36, -1.6, PLAT_H + 1.0), (x0 + 1.36, -0.9, PLAT_H + 1.0), (x0 + 1.36, -0.9, PLAT_H + 1.8), (x0 + 1.36, -1.6, PLAT_H + 1.8)], GLASS_C, GLASS, outward=(1, 0, 0))
    box(p, (1.24, 1.04, 0.2), (x0 + 0.75, -1.25, PLAT_H + 2.1), STATION_BAND)
    roof(p, x0, x1)
    return p


def brt_cap():
    p = Prop('brt-cap', 'floor')
    x0, x1 = -0.5, 0.5
    slab(p, x0, x1)
    for s in (-1, 1):
        glass_wall(p, x0, x1, s * WALL_Y, s)
    quad(p, [(x1, -WALL_Y, PLAT_H + 0.12), (x1, WALL_Y, PLAT_H + 0.12), (x1, WALL_Y, ROOF_Z - 0.3), (x1, -WALL_Y, ROOF_Z - 0.3)], GLASS_C, GLASS, outward=(1, 0, 0))
    quad(p, [(x1, -WALL_Y, PLAT_H + 0.12), (x1, WALL_Y, PLAT_H + 0.12), (x1, WALL_Y, ROOF_Z - 0.3), (x1, -WALL_Y, ROOF_Z - 0.3)], GLASS_C, GLASS, outward=(-1, 0, 0))
    for y in (-WALL_Y, 0, WALL_Y):
        box(p, (0.1, 0.1, ROOF_Z - PLAT_H), (x1 - 0.05, y, (PLAT_H + ROOF_Z) / 2), STEEL)
    roof(p, x0, x1)
    return p


RAMP_LEN, RAMP_W = 9.0, 2.2


def brt_ramp():
    p = Prop('brt-ramp', 'floor')
    # The deck from the platform at x = 0 down to the road at x = RAMP_LEN: a wedge, side view (x, z)
    # turned into prism's (y, z) by building it across y and turning it about z.
    wedge = [(0.0, 0.0), (RAMP_LEN, 0.0), (RAMP_LEN, 0.02), (0.0, PLAT_H)]
    for (a, b, colour) in ((-RAMP_W / 2, RAMP_W / 2, CONCRETE),):
        bm = bmesh.new()
        va = [bm.verts.new((x, a, z)) for x, z in wedge]
        vb = [bm.verts.new((x, b, z)) for x, z in wedge]
        bm.faces.new(va[::-1])
        bm.faces.new(vb)
        for i in range(len(wedge)):
            j = (i + 1) % len(wedge)
            bm.faces.new((va[i], va[j], vb[j], vb[i]))
        p.take(bm, colour, TRIM)
    # Kerbs and handrails both sides, and a tactile strip at the foot.
    for s in (-1, 1):
        y = s * (RAMP_W / 2 - 0.05)
        for k in range(4):
            x = 0.3 + k * (RAMP_LEN - 0.6) / 3
            z = PLAT_H * (1 - x / RAMP_LEN)
            box(p, (0.05, 0.05, 1.0), (x, y, z + 0.5), STEEL_LIGHT)
        rod(p, (0.0, y, PLAT_H + 1.0), (RAMP_LEN - 0.3, y, 0.03 + 1.0), 0.025, STEEL_LIGHT, sides=6)
        rod(p, (0.0, y, PLAT_H + 0.6), (RAMP_LEN - 0.3, y, 0.03 + 0.6), 0.02, STEEL_LIGHT, sides=5)
    quad(p, [(RAMP_LEN - 0.6, -RAMP_W / 2 + 0.1, 0.06), (RAMP_LEN - 0.05, -RAMP_W / 2 + 0.1, 0.03), (RAMP_LEN - 0.05, RAMP_W / 2 - 0.1, 0.03), (RAMP_LEN - 0.6, RAMP_W / 2 - 0.1, 0.06)], TACTILE, outward=(0, 0, 1))
    return p


BUILDERS = [citybus, brtbus, brt_bay, brt_entry, brt_cap, brt_ramp]
LIMITS = {'citybus': 3000, 'brtbus': 3000, 'brt-bay': 900, 'brt-entry': 900, 'brt-cap': 300, 'brt-ramp': 400}


def info(spec):
    # What commuters.js wants, in the game's axes (nose -z): axles front first, the lamp lenses.
    hl = spec['length'] / 2
    return {'axles': [-spec['axles'][0], -spec['axles'][1]], 'track': spec['track'], 'radius': spec['radius'], 'width': spec['width'],
            'length': spec['length'], 'height': spec['height'] + 0.3, 'floor': spec['floor'],
            'head': [0.98, 0.66, -hl - 0.03, 0.3, 0.14], 'tail': [1.05, 0.88, hl + 0.03, 0.18, 0.4]}


def shade_by_height(scene, obj, mount):
    # In place of neon_assets' Cycles occlusion bake. A bus side is a few big faces whose vertices all
    # sit where other parts butt onto it, so a per-vertex bake reads the whole flank as buried (it came
    # out at the bake's floor, 22 % of white). Instead: open sky above, the road's shadow low down,
    # and faces that look down darker still.
    mesh = obj.data
    ao = mesh.color_attributes.new('ao', 'FLOAT_COLOR', 'CORNER')
    values = []
    for poly in mesh.polygons:
        down = poly.normal.z < -0.5
        for li in poly.loop_indices:
            z = mesh.vertices[mesh.loops[li].vertex_index].co.z
            t = max(0.0, min(1.0, z / 1.4))
            occ = 0.5 + 0.5 * t * t * (3 - 2 * t)
            if down:
                occ *= 0.6
            values += [occ, occ, occ, 1.0]
    ao.data.foreach_set('color', values)
    return ao


def make_buses():
    na.bake_occlusion = shade_by_height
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
        print('bus prop', p.name, entry['vertices'], 'vertices', entry['triangles'], 'triangles', flush=True)
        if entry['triangles'] > LIMITS[p.name]:
            raise SystemExit('%s has %d triangles, over its limit of %d' % (p.name, entry['triangles'], LIMITS[p.name]))
    if not na.ONLY:
        with open(os.path.join(na.OUT, 'bus-props.bin'), 'wb') as f:
            f.write(bytes(blob))
        with open(os.path.join(na.OUT, 'bus-props.json'), 'w') as f:
            json.dump({'props': listing, 'kinds': ['trim', 'paint', 'glass', 'decal', 'lamp'], 'lamps': ['light'], 'faces': '-z',
                       'buses': {'citybus': info(CITY), 'brtbus': info(BRT)}, 'routes': ROUTE_ATLAS,
                       'station': {'platform': PLAT_H, 'width': PLAT_W, 'bay': 5.0, 'entry': 3.0, 'cap': 1.0, 'ramp': [RAMP_LEN, RAMP_W], 'roof': ROOF_Z}},
                      f, separators=(',', ':'))
    return listing


if __name__ == '__main__':
    make_buses()
    print('bus props done', na.OUT, flush=True)
