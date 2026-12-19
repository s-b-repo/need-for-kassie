# Mapped walls' see-through cousins for Need for Kassie, made in Blender: steel palisade, welded
# mesh, farm wire, hedges, a sliding driveway gate and its pillars, bollards, concrete blocks, a
# raised estate boom, a toll plaza's booth island and canopy, an open-road toll gantry, and the
# street's speed humps, bumps, raised tables and rumble strips, fixed speed cameras and their warning
# boards, and the pylons, poles, gantries and
# transformers of the mapped power lines (tools/power_assets.py). The
# guardrail and the concrete barrier are the freeway ones (tools/highway_assets.py).
#
#   blender -b --factory-startup -P tools/barrier_assets.py -- [--out DIR] [--only NAME]
#
# Output (default public/assets/): barrier-props.bin/json, in the layout of extras-props, read by
# public/barriers.js. Masonry walls are not here: the city draws those as thin buildings.
#
# Sizes: steel palisade after SANS 301-12 (posts at 2.75 m centres, heights to 2.4 m; drawn 1.8 m
# and stretched to the mapped or typical height), pales about 100 mm apart. Everything is generic:
# no maker, operator or brand is depicted.
import bpy, bmesh, sys, os, math
from mathutils import Vector, Matrix

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import neon_assets as na
import street_assets as sa
import highway_assets as ha
import power_assets as pa
import transit_assets as ta
from neon_assets import Prop, PLAIN, SCREEN, PANEL, STEEL, STEEL_DARK, BLACK, CONCRETE, turn_x, turn_y, turn_z
from street_assets import flat

# Blender space: x to the right, -y to the front (the game's +z), z up. A run is RUNS[name] long
# along x, centred on the origin, standing on z = 0 and HEIGHT tall: barriers.js lays copies end to
# end along the mapped line, stretched to fit, and scales z to the line's height.
RUNS = {'palisade': 2.75, 'mesh': 2.75, 'farm': 3.0, 'hedge': 2.0, 'gate': 4.0}
HEIGHT = 1.8
VEIL = SCREEN  # see-through faces: barriers.js draws them with a translucent material
GALV = (0.46, 0.48, 0.49)
CHARCOAL = (0.11, 0.115, 0.12)
HEDGE, HEDGE_DARK = (0.09, 0.2, 0.06), (0.05, 0.12, 0.035)
WHITE, RED = (0.85, 0.85, 0.83), (0.75, 0.06, 0.04)
YELLOW = (0.85, 0.66, 0.05)
BRICK = (0.42, 0.2, 0.12)
GLASS = (0.06, 0.08, 0.09)
LAMP, GREEN_LAMP = (1.0, 0.9, 0.7), (0.2, 1.0, 0.35)


def br_palisade():
    # Steel palisade: an angle-iron post at the left end, two rails behind (+y), and pales in front
    # with pointed heads, about 100 mm apart.
    p = Prop('palisade', 'street')
    L = RUNS['palisade']
    p.box((0.1, 0.1, HEIGHT + 0.05), (-L / 2, 0.06, (HEIGHT + 0.05) / 2), CHARCOAL)
    for z in (0.32, HEIGHT - 0.3):
        p.box((L, 0.05, 0.05), (0, 0.035, z), CHARCOAL)
    pales = 15
    for k in range(pales):
        x = -L / 2 + (k + 0.5) * L / pales
        w = 0.068
        flat(p, [(x - w / 2, 0, 0.04), (x + w / 2, 0, 0.04), (x + w / 2, 0, HEIGHT - 0.12), (x - w / 2, 0, HEIGHT - 0.12)], CHARCOAL, both=True)
        flat(p, [(x - w / 2, 0, HEIGHT - 0.12), (x + w / 2, 0, HEIGHT - 0.12), (x, 0, HEIGHT)], CHARCOAL, both=True)
    return p


def br_mesh():
    # Welded mesh security fencing (the dense, hard-to-climb kind): a post, the mesh as a
    # see-through sheet with two stiffening folds, and four electric strands on brackets above.
    p = Prop('mesh', 'street')
    L, H = RUNS['mesh'], HEIGHT - 0.3
    p.box((0.08, 0.06, HEIGHT + 0.05), (-L / 2, 0.04, (HEIGHT + 0.05) / 2), CHARCOAL)
    flat(p, [(-L / 2, 0, 0.02), (L / 2, 0, 0.02), (L / 2, 0, H), (-L / 2, 0, H)], CHARCOAL, VEIL, both=True)
    for z in (H * 0.33, H * 0.72):
        p.box((L, 0.03, 0.03), (0, -0.012, z), CHARCOAL)
    p.box((0.03, 0.03, 0.32), (-L / 2, 0.02, H + 0.16), STEEL)
    for k in range(4):
        z = H + 0.05 + k * 0.085
        flat(p, [(-L / 2, -0.02, z), (L / 2, -0.02, z), (L / 2, -0.02, z + 0.008), (-L / 2, -0.02, z + 0.008)], GALV, both=True)
    return p


def br_farm():
    # A farm fence: a steel Y-standard every 3 m and five strands of wire.
    p = Prop('farm', 'street')
    L = RUNS['farm']
    p.box((0.035, 0.035, 1.25), (-L / 2, 0.0, 0.625), (0.08, 0.09, 0.07))
    for k in range(5):
        z = 0.2 + k * 0.24
        flat(p, [(-L / 2, -0.01, z), (L / 2, -0.01, z), (L / 2, -0.01, z + 0.01), (-L / 2, -0.01, z + 0.01)], (0.3, 0.31, 0.3), both=True)
    return p


def br_hedge():
    # A clipped hedge: a rounded green block with a darker, lumpier base.
    p = Prop('hedge', 'street')
    L = RUNS['hedge']
    p.box((L, 0.8, HEIGHT - 0.15), (0, 0, (HEIGHT - 0.15) / 2), HEDGE, bevel=0.12)
    p.box((L * 0.5, 0.6, 0.25), (-L * 0.2, -0.05, HEIGHT - 0.1), HEDGE, bevel=0.08)
    p.box((L, 0.9, 0.3), (0, 0, 0.15), HEDGE_DARK, bevel=0.05)
    return p


def br_gate():
    # A steel sliding driveway gate set into a wall: a frame, vertical bars, the bottom track.
    p = Prop('gate', 'street')
    L, H = RUNS['gate'], HEIGHT - 0.05
    for a, b in (((-L / 2, 0.06), (L / 2, 0.06)), ((-L / 2, H), (L / 2, H)), ((-L / 2, 0.06), (-L / 2, H)), ((L / 2, 0.06), (L / 2, H))):
        p.rod((a[0], 0, a[1]), (b[0], 0, b[1]), 0.03, BLACK, sides=4, caps=False)
    p.rod((-L / 2, 0, H * 0.55), (L / 2, 0, H * 0.55), 0.02, BLACK, sides=4, caps=False)
    bars = 28
    for k in range(1, bars):
        x = -L / 2 + L * k / bars
        flat(p, [(x - 0.012, 0, 0.06), (x + 0.012, 0, 0.06), (x + 0.012, 0, H), (x - 0.012, 0, H)], BLACK, both=True)
    p.box((L, 0.08, 0.04), (0, 0, 0.02), STEEL)
    return p


def br_pillar():
    # A brick gate pillar with a concrete cap, at each side of a gateway across a road.
    p = Prop('pillar', 'street')
    p.box((0.5, 0.5, 2.0), (0, 0, 1.0), BRICK, bevel=0.01)
    p.box((0.6, 0.6, 0.1), (0, 0, 2.05), CONCRETE, bevel=0.02)
    p.box((0.18, 0.04, 0.12), (0, -0.27, 1.65), LAMP, PANEL)
    return p


def br_bollard():
    # A steel bollard with a reflective band.
    p = Prop('bollard', 'street')
    p.cone((0, 0, 0.45), 0.065, 0.065, 0.9, CHARCOAL, sides=8)
    p.cone((0, 0, 0.78), 0.068, 0.068, 0.08, WHITE, sides=8, caps=False)
    return p


def br_block():
    # A precast concrete block, 1.2 m long, as used to close off a road.
    p = Prop('block', 'street')
    p.box((1.2, 0.6, 0.6), (0, 0, 0.3), CONCRETE, bevel=0.03)
    p.box((1.21, 0.61, 0.1), (0, 0, 0.45), YELLOW)
    return p


def br_boom():
    # An estate access boom, standing open: the motor cabinet on the kerb and the striped arm raised.
    # The arm would close across -x; standing open it points straight up.
    p = Prop('boom', 'street')
    p.box((0.38, 0.32, 1.0), (0, 0, 0.5), (0.62, 0.62, 0.6), bevel=0.02)
    p.box((0.4, 0.34, 0.05), (0, 0, 1.02), CHARCOAL)
    p.box((0.1, 0.02, 0.1), (0, -0.17, 0.85), LAMP, PANEL)
    n = 6
    for k in range(n):
        p.box((0.06, 0.09, 4.2 / n), (0.12, -0.18, 1.0 + (k + 0.5) * 4.2 / n), RED if k % 2 else WHITE)
    p.cone((0.12, -0.18, 0.95), 0.07, 0.07, 0.12, CHARCOAL, sides=6, turn=turn_x(90))
    return p


BOOTH_LONG = 16.0   # the island along the road
CANOPY_Y = 5.6      # underside of the toll canopy


def br_booth():
    # A toll plaza island: a kerbed island with a yellow-and-black nose at each end, the cashier's
    # kiosk in the middle, a lane light, and the two columns that carry the canopy.
    # x runs along the road (barriers.js turns it), the island is 1.2 m across (y).
    p = Prop('booth', 'street')
    p.box((BOOTH_LONG, 1.2, 0.2), (0, 0, 0.1), CONCRETE)
    for s in (-1, 1):
        p.box((1.0, 1.22, 0.22), (s * (BOOTH_LONG / 2 - 0.5), 0, 0.11), YELLOW)
        p.box((0.3, 1.23, 0.23), (s * (BOOTH_LONG / 2 - 0.85), 0, 0.115), BLACK)
        p.cone((s * 5.2, 0, 0.2 + CANOPY_Y / 2), 0.2, 0.2, CANOPY_Y, (0.62, 0.62, 0.6), sides=8, caps=False)
    p.box((2.2, 1.0, 2.4), (0, 0, 1.4), (0.7, 0.7, 0.68), bevel=0.03)
    p.box((1.6, 1.02, 0.8), (0, 0, 1.75), GLASS)
    p.box((2.4, 1.15, 0.12), (0, 0, 2.66), CHARCOAL)
    p.box((0.22, 0.04, 0.22), (-1.2, -0.52, 2.2), GREEN_LAMP, PANEL)
    p.box((0.22, 0.04, 0.22), (1.2, 0.52, 2.2), GREEN_LAMP, PANEL)
    return p


def br_canopy():
    # The canopy over a toll plaza: 4.7 m of it across the road (x; barriers.js stretches it over
    # the whole carriageway), 12 m deep along it, with a lit white fascia and lamps underneath.
    p = Prop('canopy', 'street')
    W, D = 4.7, 12.0
    p.box((W, D, 0.7), (0, 0, CANOPY_Y + 0.35), (0.7, 0.71, 0.7))
    for s in (-1, 1):
        p.box((W, 0.06, 0.5), (0, s * (D / 2 + 0.03), CANOPY_Y + 0.4), WHITE, PANEL)
    for y in (-3.0, 3.0):
        p.box((0.6, 1.2, 0.02), (0, y, CANOPY_Y - 0.01), LAMP, PANEL)
    return p


TOLL_SPAN = 20.0


def br_tollgantry():
    # An open-road toll gantry over one carriageway: two box legs, a deep box girder across with a
    # walkway behind, and a reader and a camera over each lane.
    p = Prop('tollgantry', 'street')
    half = TOLL_SPAN / 2
    GREY = (0.5, 0.51, 0.5)
    for x in (-half, half):
        p.box((1.0, 1.0, 0.5), (x, 0, 0.25), CONCRETE)
        p.box((0.6, 0.8, 7.3), (x, 0, 0.5 + 7.3 / 2), GREY)
    p.box((TOLL_SPAN + 0.6, 1.0, 1.5), (0, 0, 6.6 + 0.75), GREY)
    p.box((TOLL_SPAN, 0.9, 0.05), (0, 0.95, 6.62), STEEL_DARK)
    p.rod((-half, 1.38, 7.6), (half, 1.38, 7.6), 0.025, GALV, sides=4, caps=False)
    for k in range(5):
        x = -half + 2.0 + k * (TOLL_SPAN - 4.0) / 4
        p.box((0.45, 0.35, 0.3), (x, -0.55, 6.4), (0.82, 0.82, 0.8))
        p.box((0.2, 0.4, 0.2), (x + 0.6, -0.6, 6.45), CHARCOAL)
        p.box((0.12, 0.02, 0.08), (x + 0.6, -0.81, 6.45), (1.0, 0.25, 0.2), PANEL)
    return p


def br_guardrail():
    return ha.hw_guardrail()


def br_jersey():
    p = ha.hw_median()
    p.name = 'jersey'
    return p


# ---- traffic calming ----------------------------------------------------------------------------
# Laid across the street by barriers.js: x from -0.5 to +0.5 m, stretched to the road's width; the
# profile runs along y (the road), symmetric about the middle. barriers.js lifts a car by the same
# profile (CALMING there must match this table: the pack's listing carries it for the test). After
# the South African guideline (CSIR, Emslie 1997, "Design and implementation of speed humps:
# supplement to the National Guidelines for Traffic Calming"):
#   hump   round-top, a circular segment 3.7 m long and 100 mm high (the height for 40 km/h; 120 mm
#          for 30 and 80 mm for 50).
#   bump   0.5 m long, 100 mm high (the guideline: 100 to 150 mm, private property only).
#   table  flat-top, 100 mm high, a 2.4 m top and 1:15 ramps, so 5.4 m in all.
#   rumble six raised bars 150 mm wide, 12 mm high, over 3 m (a typical figure).
CALMING = {'hump': {'len': 3.7, 'high': 0.1, 'top': 0}, 'bump': {'len': 0.5, 'high': 0.1, 'top': 0},
           'table': {'len': 5.4, 'high': 0.1, 'top': 2.4}, 'rumble': {'len': 3.0, 'high': 0.012, 'top': 0, 'bars': 6, 'bar': 0.15}}
ASPHALT = (0.12, 0.12, 0.125)
FADED = (0.62, 0.62, 0.6)
BASE = -0.03  # the hump's sides reach a little under the road so no gap shows


def calming_rise(kind, s):
    c = CALMING[kind]
    L, H, a = c['len'], c['high'], abs(s)
    if a >= L / 2:
        return 0.0
    if kind == 'table':
        return H if a <= c['top'] / 2 else H * (L / 2 - a) / ((L - c['top']) / 2)
    if kind == 'rumble':
        step = L / c['bars']
        return H if abs((s + L / 2) % step - step / 2) <= c['bar'] / 2 else 0.0
    R = L * L / (8 * H) + H / 2  # a circular segment: chord L, rise H (written so the crown is exact)
    return max(0.0, H - s * s / (R + math.sqrt(R * R - s * s)))


def calming_body(p, kind, ss, colour=ASPHALT):
    # The top over the slices ss (along the road), and a side wall at each road edge.
    zs = [calming_rise(kind, s) for s in ss]
    for i in range(len(ss) - 1):
        p.quad([(-0.5, ss[i], zs[i]), (0.5, ss[i], zs[i]), (0.5, ss[i + 1], zs[i + 1]), (-0.5, ss[i + 1], zs[i + 1])], colour)
    for x in (-0.5, 0.5):
        ring = [(x, ss[0], BASE)] + [(x, s, z) for s, z in zip(ss, zs)][1:-1] + [(x, ss[-1], BASE)]
        p.quad(ring if x > 0 else ring[::-1], colour)


def calming_teeth(p, kind, edge, apex, count=4, steps=3, lift=0.004):
    # White triangles on each approach, from the foot (|s| = edge) pointing up towards |s| = apex,
    # following the profile.
    w = 0.8 / count
    for side in (-1, 1):
        for j in range(count):
            cx = -0.5 + (j + 0.5) / count
            for k in range(steps):
                s0 = edge - (edge - apex) * k / steps
                s1 = edge - (edge - apex) * (k + 1) / steps
                h0, h1 = w * (1 - k / steps) / 2, w * (1 - (k + 1) / steps) / 2
                z0, z1 = calming_rise(kind, s0) + lift, calming_rise(kind, s1) + lift
                y0, y1 = side * s0, side * s1
                if h1 <= 1e-6:
                    p.quad([(cx - h0, y0, z0), (cx + h0, y0, z0), (cx, y1, z1)], FADED)
                else:
                    p.quad([(cx - h0, y0, z0), (cx + h0, y0, z0), (cx + h1, y1, z1), (cx - h1, y1, z1)], FADED)


def br_hump():
    p = Prop('hump', 'street')
    L = CALMING['hump']['len']
    calming_body(p, 'hump', [L * (i / 12 - 0.5) for i in range(13)])
    calming_teeth(p, 'hump', L / 2 - 0.05, L * 0.12)
    return p


def br_bump():
    # A short bump, in yellow and black segments like the rubber ones.
    p = Prop('bump', 'street')
    L = CALMING['bump']['len']
    ss = [L * (i / 6 - 0.5) for i in range(7)]
    zs = [calming_rise('bump', s) for s in ss]
    for j in range(8):
        x0, x1 = -0.5 + j / 8, -0.5 + (j + 1) / 8
        colour = YELLOW if j % 2 == 0 else CHARCOAL
        for i in range(6):
            p.quad([(x0, ss[i], zs[i]), (x1, ss[i], zs[i]), (x1, ss[i + 1], zs[i + 1]), (x0, ss[i + 1], zs[i + 1])], colour)
    for x in (-0.5, 0.5):
        ring = [(x, ss[0], BASE)] + [(x, s, z) for s, z in zip(ss, zs)][1:-1] + [(x, ss[-1], BASE)]
        p.quad(ring if x > 0 else ring[::-1], CHARCOAL)
    return p


def br_table():
    # A raised table at a crossing: ramps with white triangles, a flat top in paving.
    p = Prop('table', 'street')
    c = CALMING['table']
    L, T = c['len'], c['top']
    calming_body(p, 'table', [-L / 2, -T / 2, T / 2, L / 2])
    p.quad([(-0.5, -T / 2 + 0.05, c['high'] + 0.003), (0.5, -T / 2 + 0.05, c['high'] + 0.003),
            (0.5, T / 2 - 0.05, c['high'] + 0.003), (-0.5, T / 2 - 0.05, c['high'] + 0.003)], CONCRETE)
    calming_teeth(p, 'table', L / 2 - 0.05, T / 2 + 0.1, steps=1)
    return p


def br_rumble():
    p = Prop('rumble', 'street')
    c = CALMING['rumble']
    step = c['len'] / c['bars']
    for i in range(c['bars']):
        s = -c['len'] / 2 + (i + 0.5) * step
        y0, y1, h = s - c['bar'] / 2, s + c['bar'] / 2, c['high']
        p.quad([(-0.5, y0, h), (0.5, y0, h), (0.5, y1, h), (-0.5, y1, h)], FADED)
        p.quad([(-0.5, y0, BASE), (0.5, y0, BASE), (0.5, y0, h), (-0.5, y0, h)], FADED)
        p.quad([(0.5, y1, BASE), (-0.5, y1, BASE), (-0.5, y1, h), (0.5, y1, h)], FADED)
    return p


# ---- fuel stations and level crossings ----------------------------------------------------------
# A forecourt as South African ones are laid out: a flat canopy 24 m along the road and 12 m deep,
# 5.6 m clear, over four pump islands in two rows along the road, a lit fascia band and light panels
# underneath. Three invented colour schemes; no real brand's colours or marks are copied.
FUEL = {'long': 24.0, 'deep': 12.0, 'clear': 5.6, 'islands': [[-6, -2.8], [6, -2.8], [-6, 2.8], [6, 2.8]], 'island': [5.0, 1.2]}
SCHEMES = [((0.0, 0.5, 0.52), (0.9, 0.9, 0.88)), ((0.42, 0.08, 0.32), (0.7, 0.72, 0.74)), ((0.95, 0.58, 0.05), (0.08, 0.08, 0.09))]


def pump(p, cx, cy, header, nozzle):
    # One dispenser, faces towards -y and +y (a car stops either side of the island): a plinth, the
    # cabinet, a lit header, and on each face a lit price display, a keypad, two nozzles in their
    # holsters and the hoses that loop down to them from the top.
    p.box((0.96, 0.56, 0.12), (cx, cy, 0.22), CHARCOAL)
    p.box((0.9, 0.5, 1.68), (cx, cy, 0.28 + 0.84), (0.85, 0.85, 0.83))
    p.box((0.92, 0.52, 0.35), (cx, cy, 0.16 + 1.62), header, PANEL)
    for f in (-1, 1):
        y = cy + f * 0.252
        flat(p, [(cx - 0.34, y, 1.16), (cx + 0.08, y, 1.16), (cx + 0.08, y, 1.46), (cx - 0.34, y, 1.46)][::-f], GLASS)
        flat(p, [(cx - 0.31, y + f * 0.002, 1.22), (cx + 0.05, y + f * 0.002, 1.22), (cx + 0.05, y + f * 0.002, 1.4), (cx - 0.31, y + f * 0.002, 1.4)][::-f], (0.55, 0.85, 0.7), PANEL)
        flat(p, [(cx + 0.14, y, 1.18), (cx + 0.32, y, 1.18), (cx + 0.32, y, 1.38), (cx + 0.14, y, 1.38)][::-f], CHARCOAL)
        for k, dx in enumerate((-0.24, 0.24)):
            hx, out = cx + dx, (1 if dx > 0 else -1)
            flat(p, [(hx - 0.06, y, 0.76), (hx + 0.06, y, 0.76), (hx + 0.06, y, 0.98), (hx - 0.06, y, 0.98)][::-f], CHARCOAL)
            p.box((0.06, 0.13, 0.09), (hx, y + f * 0.07, 0.92), nozzle if k == 0 else BLACK)
            # The hose leaves the top of the cabinet and sags out before it comes back to the nozzle.
            bend = (hx + 0.13 * out, y + f * 0.22, 1.25)
            p.rod((hx + 0.04 * out, y + f * 0.02, 1.86), bend, 0.018, BLACK, sides=3, caps=False)
            p.rod(bend, (hx, y + f * 0.1, 0.95), 0.018, BLACK, sides=3, caps=False)


def forecourt(n):
    main, accent = SCHEMES[n]
    p = Prop('forecourt%d' % (n + 1), 'ground')
    L, D, H = FUEL['long'], FUEL['deep'], FUEL['clear']
    # The canopy: a slab with the fascia round it, lit, and light panels under it.
    p.box((L, D, 0.5), (0, 0, H + 0.55), accent)
    for y in (-D / 2, D / 2):
        flat(p, [(-L / 2, y, H + 0.3), (L / 2, y, H + 0.3), (L / 2, y, H + 1.2), (-L / 2, y, H + 1.2)], main, PANEL, both=True)
    for x in (-L / 2, L / 2):
        flat(p, [(x, -D / 2, H + 0.3), (x, D / 2, H + 0.3), (x, D / 2, H + 1.2), (x, -D / 2, H + 1.2)], main, PANEL, both=True)
    for x in (-8, 0, 8):
        for y in (-2.8, 2.8):
            flat(p, [(x - 2.5, y - 0.5, H + 0.29), (x + 2.5, y - 0.5, H + 0.29), (x + 2.5, y + 0.5, H + 0.29), (x - 2.5, y + 0.5, H + 0.29)][::-1], (1, 0.97, 0.9), PANEL)
    il, iw = FUEL['island']
    for x, y in FUEL['islands']:
        # The island kerb, striped yellow at the ends, a column in the middle and a pump either side.
        p.box((il, iw, 0.16), (x, y, 0.08), CONCRETE)
        for e in (-1, 1):
            p.box((0.3, iw + 0.02, 0.17), (x + e * (il / 2 - 0.15), y, 0.085), YELLOW)
        p.box((0.32, 0.32, H), (x, y, H / 2), accent)
        for e in (-1, 1):
            pump(p, x + e * 1.4, y, main, accent)
    return p


def totem(n):
    # The price sign by the road: a 7 m pylon with a lit panel and four lit price rows.
    main, accent = SCHEMES[n]
    p = Prop('totem%d' % (n + 1), 'street')
    p.box((1.8, 0.5, 7.0), (0, 0, 3.5), accent)
    p.box((1.9, 0.56, 2.0), (0, 0, 5.9), main, PANEL)
    for k in range(4):
        z = 1.4 + k * 0.85
        for y in (-0.29, 0.29):
            flat(p, [(-0.75, y, z), (0.75, y, z), (0.75, y, z + 0.6), (-0.75, y, z + 0.6)], (0.95, 0.95, 0.9), PANEL, both=True)
    return p


def br_pumps():
    # One pump island on its own, for under a canopy the map already has: x along the island.
    p = Prop('pumps', 'ground')
    il, iw = FUEL['island']
    p.box((il, iw, 0.16), (0, 0, 0.08), CONCRETE)
    for e in (-1, 1):
        p.box((0.3, iw + 0.02, 0.17), (e * (il / 2 - 0.15), 0, 0.085), YELLOW)
        pump(p, e * 1.4, 0, (0.1, 0.4, 0.45), (0.1, 0.45, 0.2))
    # The bin and the screen wash stand between the pumps.
    p.box((0.5, 0.36, 1.1), (0, 0, 0.16 + 0.55), (0.55, 0.57, 0.58), bevel=0.02)
    p.box((0.3, 0.3, 0.3), (0, 0, 1.4), (0.2, 0.35, 0.6))
    return p


def br_forecourt1(): return forecourt(0)
def br_forecourt2(): return forecourt(1)
def br_forecourt3(): return forecourt(2)
def br_totem1(): return totem(0)
def br_totem2(): return totem(1)
def br_totem3(): return totem(2)


def br_railcross():
    # A level crossing's post: the drive housing with the boom's pivot, the crossbuck, and two red
    # lamps, dark (railboom and raillamp are drawn on it: the boom swings and the lamps flash only
    # when a train comes).
    p = Prop('railcross', 'street')
    p.box((0.45, 0.4, 1.1), (0, 0, 0.55), (0.5, 0.51, 0.5))
    p.cone((0, 0, 2.0), 0.08, 0.08, 4.0, WHITE, sides=6, caps=False)
    # The pivot's shaft out of the housing to the boom at x = 0.32, z = 1.3.
    p.cone((0.2, 0, 1.3), 0.05, 0.05, 0.26, CHARCOAL, sides=8, turn=turn_y(90))
    for s in (-1, 1):
        p.box((1.3, 0.05, 0.22), (0, -0.12, 3.1), WHITE, turn=turn_y(s * 35))
    p.box((0.9, 0.06, 0.3), (0, -0.12, 2.45), CHARCOAL)
    for x in (-0.3, 0.3):
        p.cone((x, -0.17, 2.45), 0.1, 0.1, 0.06, (0.3, 0.02, 0.02), sides=8, turn=turn_x(90))
        # The hood over each lamp.
        p.box((0.24, 0.12, 0.03), (x, -0.24, 2.57), CHARCOAL)
    return p


def br_railboom():
    # The crossing's boom, about its pivot at the origin: 4.5 m up +z (raised), red and white bands,
    # a hub and a counterweight below the pivot. The game turns it about y (Blender) to lower it.
    p = Prop('railboom', 'street')
    for k in range(6):
        z = k * 0.75
        p.box((0.1, 0.12, 0.74), (0, 0, z + 0.38), RED if k % 2 == 0 else WHITE)
    p.cone((0, 0, 0), 0.09, 0.09, 0.16, CHARCOAL, sides=10, turn=turn_x(90))
    p.box((0.16, 0.14, 0.42), (0, 0, -0.27), CHARCOAL)
    return p


def br_raillamp():
    # One lit lamp of a crossing, at the origin, its lens to the front (-y): drawn where a dark one is,
    # on alternate beats while a train comes.
    p = Prop('raillamp', 'street')
    p.cone((0, -0.012, 0), 0.098, 0.098, 0.02, (1.0, 0.09, 0.05), PANEL, sides=10, turn=turn_x(90))
    p.cone((0, -0.03, 0), 0.06, 0.03, 0.02, (1.0, 0.55, 0.4), PANEL, sides=8, turn=turn_x(90))
    return p


def br_speedcam():
    # A fixed speed camera: a grey housing with a sun hood on a 3.5 m galvanised pole, its lens and
    # flash window to the front (-y, the game's +z: towards the traffic it measures), a cabinet at
    # the foot and a reflective band on the pole. Generic: no maker or operator is shown.
    p = Prop('speedcam', 'street')
    HOUSING, HOOD = (0.55, 0.56, 0.55), (0.42, 0.43, 0.43)
    p.cone((0, 0, 1.85), 0.065, 0.06, 3.7, GALV, sides=8, caps=False)
    for k in range(4):
        p.cone((0, 0, 1.05 + k * 0.2 + 0.05), 0.07, 0.07, 0.1, YELLOW if k % 2 == 0 else CHARCOAL, sides=8, caps=False)
    p.box((0.24, 0.24, 0.1), (0, 0, 3.66), GALV)
    p.box((0.46, 0.62, 0.48), (0, 0.04, 3.95), HOUSING, bevel=0.03)
    p.box((0.52, 0.2, 0.03), (0, -0.33, 4.2), HOOD, turn=turn_x(-8))
    for x in (-0.245, 0.245):
        p.box((0.025, 0.2, 0.22), (x, -0.34, 4.09), HOOD)
    # Front: the dark lens window and the frosted flash beside it.
    p.box((0.2, 0.02, 0.16), (-0.09, -0.275, 3.99), BLACK)
    p.cone((-0.09, -0.29, 3.99), 0.055, 0.05, 0.03, (0.02, 0.025, 0.03), sides=10, turn=turn_x(90))
    p.box((0.13, 0.02, 0.2), (0.13, -0.275, 3.98), (0.78, 0.8, 0.82))
    p.box((0.4, 0.03, 0.05), (0, -0.275, 3.77), CHARCOAL)
    # The cabinet at the foot, behind the pole.
    p.box((0.38, 0.26, 0.66), (0, 0.24, 0.36), HOUSING, bevel=0.02)
    p.box((0.42, 0.3, 0.04), (0, 0.24, 0.71), HOOD)
    return p


def br_camsign():
    # The warning ahead of a camera: a white board with a black border and a camera pictogram (body,
    # lens, flash), on a grey post. No words. The face is to the front (-y, the game's +z).
    p = Prop('camsign', 'street')
    W, H, Z = 0.9, 0.9, 2.25
    p.cone((0, 0.04, 1.4), 0.04, 0.04, 2.8, GALV, sides=6, caps=False)
    p.box((W + 0.04, 0.03, H + 0.04), (0, 0.0, Z), (0.45, 0.46, 0.46))
    p.box((W, 0.012, H), (0, -0.02, Z), CHARCOAL)
    p.box((W - 0.08, 0.012, H - 0.08), (0, -0.027, Z), WHITE)
    # The pictogram: a camera body with a lens and a flash on top.
    p.box((0.46, 0.01, 0.28), (0.0, -0.034, Z - 0.05), CHARCOAL)
    p.box((0.14, 0.01, 0.08), (-0.13, -0.034, Z + 0.13), CHARCOAL)
    p.cone((0.04, -0.041, Z - 0.05), 0.1, 0.1, 0.01, WHITE, sides=14, turn=turn_x(90))
    p.cone((0.04, -0.046, Z - 0.05), 0.065, 0.065, 0.01, CHARCOAL, sides=14, turn=turn_x(90))
    for k, (x, z) in enumerate([(0.2, 0.25), (0.3, 0.2), (0.33, 0.1)]):
        p.box((0.09, 0.01, 0.025), (x, -0.034, Z + z), CHARCOAL, turn=turn_y(-35 + k * 35))
    return p


BARRIERS = [br_palisade, br_mesh, br_farm, br_hedge, br_gate, br_pillar, br_bollard, br_block, br_boom, br_booth, br_canopy,
            br_tollgantry, br_guardrail, br_jersey, br_hump, br_bump, br_table, br_rumble, br_forecourt1, br_forecourt2, br_forecourt3,
            br_totem1, br_totem2, br_totem3, br_pumps, br_railcross, br_railboom, br_raillamp, br_speedcam, br_camsign] + ta.TRANSIT + pa.POWER
LIMITS = {'palisade': 140, 'mesh': 70, 'farm': 40, 'hedge': 160, 'gate': 170, 'pillar': 110, 'bollard': 50, 'block': 80, 'boom': 170,
          'booth': 260, 'canopy': 60, 'tollgantry': 320, 'guardrail': 120, 'jersey': 60, 'hump': 150, 'bump': 130, 'table': 60,
          'rumble': 40, 'forecourt1': 1500, 'forecourt2': 1500, 'forecourt3': 1500, 'totem1': 80, 'totem2': 80, 'totem3': 80,
          'pumps': 400, 'railcross': 200, 'railboom': 140, 'raillamp': 80, 'speedcam': 400, 'camsign': 240, **ta.TRANSIT_LIMITS, **pa.POWER_LIMITS}


def make_barriers():
    listing = sa.export_props(BARRIERS, 'barrier-props', {
        'kinds': ['plain', 'veil', 'lamp'],
        'faces': '+z',
        'runs': RUNS,
        'height': HEIGHT,
        'booth': {'long': BOOTH_LONG, 'canopy': CANOPY_Y, 'columns': 5.2},
        'tollgantry': {'span': TOLL_SPAN},
        'calming': CALMING,
        'arms': pa.ARMS,
        'fuel': FUEL,
        'masts': ta.MASTS,
        'place': {
            'palisade': 'runs along x from -1.375 to +1.375 m, 1.8 m tall; post at the left end.',
            'mesh': 'runs along x from -1.375 to +1.375 m; the mesh faces are see-through (kind 3).',
            'farm': 'runs along x from -1.5 to +1.5 m, 1.2 m tall.',
            'hedge': 'runs along x from -1 to +1 m, 1.8 m tall, 0.9 m deep.',
            'gate': 'runs along x from -2 to +2 m: stretch it over the gateway.',
            'pillar': 'one each side of a gateway; its lamp faces +z.',
            'boom': 'on the kerb, open: the arm stands straight up from x = 0.12.',
            'booth': 'x along the road, centred on a lane line; columns at x = -5.2 and +5.2 reach the canopy at 5.6 m.',
            'canopy': 'x across the road, 4.7 m: stretch over the carriageway; 12 m deep along it.',
            'tollgantry': 'legs at x = -10 and +10 m; scale x to the span wanted. Girder 6.6 to 8.1 m up.',
            'guardrail': 'as highway-props guardrail: beam face towards +z.',
            'jersey': 'as highway-props median: runs along x from -2 to +2 m.',
            'hump': 'across the road: x from -0.5 to +0.5 m, stretch it to the width; 3.7 m along the road, 100 mm high (circular).',
            'bump': 'across the road like the hump: 0.5 m along it, 100 mm high, yellow and black.',
            'table': 'across the road like the hump: 5.4 m along it, 100 mm high, flat for the middle 2.4 m.',
            'rumble': 'across the road like the hump: six bars 150 mm wide over 3 m, 12 mm high.',
            'forecourt1': 'a fuel forecourt: canopy 24 m along x (the road) by 12 m, 5.6 m clear; islands at fuel.islands. 2 and 3 are recoloured.',
            'totem1': 'a fuel price sign, 7 m: its faces towards +-z. 2 and 3 are recoloured.',
            'pumps': 'one pump island, 5 m along x, for under a mapped canopy.',
            'busstop': 'a bus stop pole on the kerb: its plate stands out along +x.',
            'shelter': 'a bus shelter, 4 m along x, open to +z (the road), 1.6 m deep.',
            'mastlattice': 'a cell mast, 30 m (masts gives each model height, to stretch to a tagged one); cabinet at +x.',
            'railcross': 'a level crossing post on the kerb: the boom pivots at x = 0.32, y = 1.3; the crossbuck and lamps (x = -0.3, 0.3 at y = 2.45) face +z.',
            'railboom': 'the boom, about its pivot: raised along +y, it lowers towards +x (over the road).',
            'raillamp': 'one lit lamp of a crossing, its lens to +z.',
            'speedcam': 'a fixed speed camera on a 3.7 m pole at the kerb: its lens faces +z, towards the traffic it measures.',
            'camsign': 'a speed camera warning board, 0.9 m square on a 2.8 m post: its face is to +z.',
            'delta': 'a 275/400 kV pylon, 36 m: x across the line, z along it; conductors hang from arms.delta.',
            'guyedv': 'a 400 kV guyed V, 32.5 m, guys to +-16 m across and +-14 m along the line.',
            'lattice': 'an 88/132 kV double-circuit lattice tower, 28.5 m.',
            'monopole': 'an 88/132 kV steel pole, 25 m, six arms.',
            'hframe': 'an 88 kV H-frame, poles at x = -2.5 and +2.5 m, 16 m.',
            'pole': 'an 11 to 44 kV concrete pole, 11 m.',
            'portal': 'a substation gantry, columns at x = -5 and +5 m, 12 m.',
            'transformer': 'a yard transformer, 3.8 by 2.6 m, 4 m tall.',
        },
    })
    for entry in listing:
        limit = LIMITS[entry['name']]
        if entry['triangles'] > limit:
            raise SystemExit('%s has %d triangles, over its limit of %d' % (entry['name'], entry['triangles'], limit))
    return listing


if __name__ == '__main__':
    make_barriers()
    print('barrier props done', na.OUT, flush=True)
