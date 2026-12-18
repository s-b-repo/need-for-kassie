# The small homes of Gauteng's townships and informal settlements for Need for Kassie, made in Blender:
# informal shacks of mixed corrugated sheets under lean-to roofs weighed down with tyres, stones and
# bricks; joined shacks where the map's traced outline covers two or three; backyard rooms of block;
# brick outbuildings and a garage; and township houses: the 40 m2 subsidised (RDP) house, the older
# four-room matchbox house, and a matchbox house with a room built on. public/dwellings.js fits one to
# each outline the look classifier (public/looks.js) calls shack, backyard, outbuilding or township.
#
#   blender -b --factory-startup -P tools/dwelling_assets.py -- [--out DIR] [--only NAME]
#
# Output (default public/assets/): dwelling-props.bin/json, in the layout of barrier-props.
#
# Sizes: the outlines' oriented boxes over a sample of the pack (shack 6.4 x 4.2 m at the median, 4.3
# to 10 m long; backyard 6.4 x 4.1; outbuilding 6.2 x 4.2; township house 9.7 x 7.1, 7.6 to 13 m long).
# The 40 m2 subsidised house and its 23 degree roof with a 300 mm overhang follow the Polokwane
# municipality's standard RDP plans (2023/24). Each model is drawn at a typical size and stretched by
# dwellings.js to its outline: length along x, depth along y, wall height to `wall` (the pack's height
# is the walls'; the roof sits on top).
#
# Face kinds (paint alpha), read by dwellings.js:
#   0 PLAIN   its own colour
#   1 SHEET   corrugated sheet in its own colour; the shader adds the ribs, rust and lap seams
#   2 WALL    masonry multiplied by the copy's wall colour; the shader draws block, brick or plaster
#   3 ROOF    roof sheet multiplied by the copy's roof colour, with ribs
#   4 GLASS   a window: dark by day, lit warm in some homes after dark
#   6 TRIM    doors, frames and fascias, multiplied by the copy's trim colour
# Nothing is copied from any real home; no names, brands or signs.
import bpy, bmesh, sys, os, math, random
from mathutils import Vector, Matrix

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import neon_assets as na
import street_assets as sa
from neon_assets import Prop, turn_x, turn_y, turn_z

PLAIN, SHEET, WALL, ROOF, GLASS, TRIM = 0, 1, 2, 3, 4, 6
WHITE = (1.0, 1.0, 1.0)
UNDER = (0.55, 0.55, 0.55)  # the underside of a tinted roof sheet
TYRE, STONE, BRICK = (0.018, 0.018, 0.02), (0.3, 0.28, 0.25), (0.36, 0.13, 0.06)
STEEL, CONCRETE, DARK = (0.1, 0.105, 0.11), (0.36, 0.35, 0.33), (0.03, 0.035, 0.04)
GLASS_C = (0.035, 0.045, 0.055)
# Sheets as they come to a shack: galvanised, dull, rusted, and painted ones off other buildings.
SHEETS = [(0.42, 0.44, 0.45), (0.31, 0.32, 0.32), (0.26, 0.13, 0.065), (0.34, 0.2, 0.11), (0.38, 0.39, 0.4),
          (0.07, 0.15, 0.3), (0.09, 0.21, 0.11), (0.3, 0.06, 0.045), (0.55, 0.5, 0.38), (0.22, 0.22, 0.21)]


class Home(Prop):
    """A Prop with the walls, roofs and openings a small home is made of."""

    def __init__(self, name, size, wall, roof):
        super().__init__(name, 'street')
        self.size, self.wall, self.roofkind = size, wall, roof
        self.rng = random.Random(name)

    def sheet_colour(self):
        return self.rng.choice(SHEETS)

    def wall_run(self, a, b, z0, top_a, top_b, kind, colour=WHITE, strip=0.0, skirt=0.5):
        # A wall face from a to b (x, y) seen from outside going left to right, from z0 (less a skirt
        # into the ground) up to top_a at a and top_b at b. In sheets `strip` wide, each lapped a
        # little proud of the last, when strip > 0.
        a, b = Vector((*a, 0)), Vector((*b, 0))
        run = (b - a).length
        n = max(1, round(run / strip)) if strip else 1
        side = (b - a).normalized()
        out = Vector((side.y, -side.x, 0))
        for k in range(n):
            t0, t1 = k / n, (k + 1) / n
            p0, p1 = a.lerp(b, t0), a.lerp(b, t1)
            lap = out * (0.008 if k % 2 else 0)
            h0, h1 = top_a + (top_b - top_a) * t0, top_a + (top_b - top_a) * t1
            c = (self.sheet_colour() if kind == SHEET and colour is None else colour)
            self.quad([p0 + lap + Vector((0, 0, z0 - skirt)), p1 + lap + Vector((0, 0, z0 - skirt)),
                       p1 + lap + Vector((0, 0, h1)), p0 + lap + Vector((0, 0, h0))], c, kind)

    def walls(self, x0, y0, x1, y1, front, back, kind, colour=WHITE, strip=0.0, skip=()):
        # Four walls round the box x0..x1, y0 (front) .. y1 (back); tops at `front` and `back`.
        sides = {'front': ((x0, y0), (x1, y0), front, front), 'right': ((x1, y0), (x1, y1), front, back),
                 'back': ((x1, y1), (x0, y1), back, back), 'left': ((x0, y1), (x0, y0), back, front)}
        for name, (a, b, ta, tb) in sides.items():
            if name not in skip:
                self.wall_run(a, b, 0.0, ta, tb, kind, colour, strip)

    def slope(self, x0, x1, ya, za, yb, zb, kind, colour=WHITE, strip=0.0, under=UNDER):
        # A roof plane from the eave at (ya, za) up or down to (yb, zb), x0..x1, in sheets along x.
        n = max(1, round((x1 - x0) / strip)) if strip else 1
        up = 1 if yb > ya else -1
        for k in range(n):
            u0, u1 = x0 + (x1 - x0) * k / n, x0 + (x1 - x0) * (k + 1) / n
            lift = 0.006 if k % 2 else 0.0
            c = self.sheet_colour() if colour is None else colour
            A, B, C, D = (u0, ya, za + lift), (u1, ya, za + lift), (u1, yb, zb + lift), (u0, yb, zb + lift)
            top = [A, B, C, D] if up > 0 else [B, A, D, C]
            self.quad(top, c, kind)
            # The underside a little below, so the two never share a plane (nor shade each other).
            self.quad([(q[0], q[1], q[2] - 0.02) for q in top[::-1]], tuple(x * 0.6 for x in c) if kind == SHEET else under, kind)

    def panel(self, u, y, z, w, h, d, colour, kind=PLAIN, face=-1, side=False):
        # A flat panel on a wall, d out from it, facing out. The wall is at y (side: at x = y), u runs
        # along it; face -1 for the front or the left wall, +1 for the back or the right wall.
        a, b, c0, c1 = u - w / 2, u + w / 2, z - h / 2, z + h / 2
        o = y + face * d
        if side:
            pts = [(o, a, c0), (o, b, c0), (o, b, c1), (o, a, c1)]
            if face < 0:
                pts = pts[::-1]
        else:
            pts = [(a, o, c0), (b, o, c0), (b, o, c1), (a, o, c1)]
            if face > 0:
                pts = pts[::-1]
        self.quad(pts, colour, kind)

    def door(self, x, y, w=0.82, h=2.0, face=-1, colour=WHITE, side=False):
        # A door in the wall at y (face -1: the front, +1: the back), a dark frame round it.
        self.panel(x, y, h / 2, w + 0.1, h + 0.06, 0.012, DARK, PLAIN, face, side)
        self.panel(x, y, h / 2, w, h, 0.02, colour, TRIM, face, side)
        self.panel(x - face * w * 0.36 * (1 if not side else -1), y, h * 0.5, 0.05, 0.05, 0.035, STEEL, PLAIN, face, side)

    def window(self, x, y, z, w=0.9, h=0.9, face=-1, bars=3, frame=WHITE, side=False):
        # Glass in a frame, and burglar bars across it. side: the wall at x = y, x running along it.
        self.panel(x, y, z, w + 0.1, h + 0.1, 0.01, frame, TRIM, face, side)
        self.panel(x, y, z, w, h, 0.016, GLASS_C, GLASS, face, side)
        for k in range(bars):
            u = x - w / 2 + w * (k + 1) / (bars + 1)
            self.panel(u, y, z, 0.02, h, 0.045, STEEL, PLAIN, face, side)
        self.panel(x, y, z, w, 0.02, 0.05, STEEL, PLAIN, face, side)

    def weights(self, pts):
        # What holds a shack's roof down in a storm: tyres, stones and bricks, on the slope (z at y).
        for kind, (x, y, z, a) in pts:
            if kind == 'tyre':
                self.cone((x, y, z + 0.08), 0.3, 0.3, 0.17, TYRE, sides=7, turn=turn_x(a))
            elif kind == 'stone':
                self.box((0.32, 0.26, 0.16), (x, y, z + 0.07), STONE, turn=turn_z(self.rng.uniform(0, 90)) @ turn_x(a))
            else:
                self.box((0.22, 0.11, 0.075), (x, y, z + 0.04), BRICK, turn=turn_z(self.rng.uniform(0, 180)) @ turn_x(a))


# ---- shacks ---------------------------------------------------------------------------------------
def leanto_shack(name, L, D, units, wall_hi=2.35, wall_lo=1.95, seed=0):
    # One or more rooms side by side under lean-to roofs, high at the front (-y), each in its own
    # sheets, the roofs stepped. units: [(width share, height step)].
    p = Home(name, (L, D), wall_hi, 'leanto')
    p.rng.seed(name + str(seed))
    y0, y1, x = -D / 2, D / 2, -L / 2
    total = sum(u[0] for u in units)
    for i, (share, step) in enumerate(units):
        w = L * share / total
        x0, x1 = x, x + w
        hi, lo = wall_hi + step, wall_lo + step
        skip = () if len(units) == 1 else (('right',) if i == 0 else ('left',) if i == len(units) - 1 else ('left', 'right'))
        p.walls(x0, y0, x1, y1, hi, lo, SHEET, None, strip=0.78, skip=skip)
        # A party wall to the next room, up to the taller roof.
        if i < len(units) - 1:
            nhi, nlo = wall_hi + units[i + 1][1], wall_lo + units[i + 1][1]
            p.wall_run((x1, y0), (x1, y1), 0, max(hi, nhi), max(lo, nlo), SHEET, None, 0.78)
            p.wall_run((x1, y1), (x1, y0), 0, max(lo, nlo), max(hi, nhi), SHEET, None, 0.78)
        # The roof overhangs the front and back a little; sheets run front to back.
        oh = 0.18
        slope = (hi - lo) / D
        p.slope(x0 - (0.1 if i == 0 else 0), x1 + (0.1 if i == len(units) - 1 else 0), y0 - oh, hi + slope * oh + 0.03,
                y1 + oh, lo - slope * oh + 0.03, SHEET, None, strip=0.8)
        # A door and a small barred window in the front of each room.
        dx = x0 + w * (0.32 if i % 2 == 0 else 0.68)
        p.door(dx, y0, w=0.78, h=min(1.95, hi - 0.15))
        if w > 2.4:
            p.window(x0 + w * (0.75 if i % 2 == 0 else 0.25), y0, 1.35, w=0.6, h=0.5, bars=2)
        # Weights on the roof.
        r = random.Random(name + str(i))
        pts = []
        for k in range(2 + int(w > 3)):
            u = r.uniform(x0 + 0.4, x1 - 0.4)
            v = r.uniform(y0 + 0.4, y1 - 0.4)
            z = hi + (lo - hi) * (v - y0) / D + 0.03
            pts.append((r.choice(['tyre', 'tyre', 'stone', 'brick']), (u, v, z, -math.degrees(math.atan(slope)))))
        p.weights(pts)
        x = x1
    # A stand pipe or a drum by the wall now and then.
    p.cone((L / 2 - 0.35, y0 - 0.4, 0.42), 0.29, 0.29, 0.84, (0.08, 0.17, 0.3), sides=8)
    return p


def dw_shack1(): return leanto_shack('shack1', 4.4, 3.4, [(1, 0)])
def dw_shack2(): return leanto_shack('shack2', 6.4, 4.2, [(1.4, 0), (1, -0.2)], seed=2)
def dw_shack3(): return leanto_shack('shack3', 9.6, 5.4, [(1, 0), (1.1, 0.15), (0.9, -0.15)], seed=3)


# ---- backyard rooms and outbuildings --------------------------------------------------------------
def block_room(name, L, D, hi, lo, doors, windows, roof_colour=WHITE, stones=True, garage=False):
    p = Home(name, (L, D), hi, 'leanto')
    y0, y1 = -D / 2, D / 2
    p.walls(-L / 2, y0, L / 2, y1, hi, lo, WALL)
    oh = 0.25
    slope = (hi - lo) / D
    p.slope(-L / 2 - 0.15, L / 2 + 0.15, y0 - oh, hi + slope * oh + 0.04, y1 + oh, lo - slope * oh + 0.04, ROOF, roof_colour, strip=0.9)
    # A fascia board along the front eave.
    p.box((L + 0.3, 0.03, 0.16), (0, y0 - oh, hi + slope * oh - 0.03), WHITE, TRIM)
    for x in doors:
        if garage and x == doors[0]:
            # A garage's roll-up door: a wide panel with its slats.
            w, h = min(2.5, L * 0.45), 2.1
            p.box((w, 0.05, h), (x, y0 - 0.02, h / 2), WHITE, TRIM)
            for k in range(1, 7):
                p.box((w, 0.02, 0.02), (x, y0 - 0.05, h * k / 7), DARK)
        else:
            p.door(x, y0)
    for x in windows:
        p.window(x, y0, 1.45, w=1.0, h=0.9)
    p.window(0, D / 2, 1.5, w=0.8, h=0.5, face=1, bars=2)
    p.box((L + 0.1, D + 0.1, 0.12), (0, 0, -0.03), CONCRETE)
    if stones:
        r = random.Random(name)
        p.weights([(r.choice(['stone', 'brick', 'tyre']), (r.uniform(-L / 2 + 0.5, L / 2 - 0.5), v, hi + (lo - hi) * (v - y0) / D + 0.04, -math.degrees(math.atan(slope))))
                   for v in (r.uniform(y0 + 0.4, y1 - 0.4) for _ in range(2))])
    return p


def dw_room(): return block_room('room', 4.4, 3.4, 2.4, 2.1, [-0.9], [0.9])
def dw_outbuild(): return block_room('outbuild', 6.2, 4.2, 2.5, 2.15, [-1.9, 0.4], [2.0], stones=False)
def dw_garage(): return block_room('garage', 6.4, 4.2, 2.6, 2.3, [-1.3, 1.9], [], stones=False, garage=True)


# ---- township houses ------------------------------------------------------------------------------
def gable_house(p, x0, x1, y0, y1, wall, pitch, oh=0.3, roof_colour=WHITE, ridge_x=True):
    # Walls to `wall`, a gable roof of `pitch` degrees with the ridge along x, its ends of masonry.
    D = y1 - y0
    rise = math.tan(math.radians(pitch)) * D / 2
    ym, zr = (y0 + y1) / 2, wall + rise
    p.walls(x0, y0, x1, y1, wall, wall, WALL)
    # Gable triangles over the side walls.
    p.quad([(x1, y0, wall), (x1, y1, wall), (x1, ym, zr)], WHITE, WALL)
    p.quad([(x0, y1, wall), (x0, y0, wall), (x0, ym, zr)], WHITE, WALL)
    # Two slopes overhanging the walls, sheets running down the slope.
    k = rise / (D / 2)
    p.slope(x0 - oh, x1 + oh, y0 - oh, wall - k * oh + 0.04, ym, zr + 0.04, ROOF, roof_colour, strip=0.95)
    p.slope(x0 - oh, x1 + oh, y1 + oh, wall - k * oh + 0.04, ym, zr + 0.04, ROOF, roof_colour, strip=0.95)
    # Fascias and a ridge cap.
    for y in (y0 - oh, y1 + oh):
        p.box((x1 - x0 + 2 * oh, 0.03, 0.17), ((x0 + x1) / 2, y, wall - k * oh - 0.03), WHITE, TRIM)
    p.box((x1 - x0 + 2 * oh, 0.22, 0.05), ((x0 + x1) / 2, ym, zr + 0.06), (0.3, 0.31, 0.31))
    return zr


def dw_town1():
    # The 40 m2 subsidised house: two bedrooms, a living room and a kitchen under a gable sheet roof.
    L, D = 6.8, 6.0
    p = Home('town1', (L, D), 2.5, 'gable')
    gable_house(p, -L / 2, L / 2, -D / 2, D / 2, 2.5, 23)
    p.door(-0.9, -D / 2)
    p.box((1.2, 0.6, 0.16), (-0.9, -D / 2 - 0.3, 0.02), CONCRETE)
    for x in (-2.4, 1.3):
        p.window(x, -D / 2, 1.5, w=1.0 if x < 0 else 1.4, h=0.9)
    p.window(0.9, L / 2, 1.55, w=0.9, h=0.8, face=1, side=True)
    p.window(L / 2 - 4.4, D / 2, 1.6, w=0.6, h=0.6, face=1, bars=2)
    p.door(1.8, D / 2, face=1)
    p.box((L + 0.12, D + 0.12, 0.25), (0, 0, -0.02), CONCRETE)
    return p


def matchbox(p, x0, x1, D, wall=2.55, pitch=17, stoep=True):
    y0, y1 = -D / 2, D / 2
    zr = gable_house(p, x0, x1, y0, y1, wall, pitch)
    L = x1 - x0
    cx = (x0 + x1) / 2
    p.door(cx - L * 0.12, y0)
    for u in (-0.36, 0.2, 0.38):
        p.window(cx + L * u, y0, 1.5, w=1.1, h=1.0)
    p.window(0.8, x1, 1.55, w=1.0, h=0.8, face=1, side=True)
    p.window(-0.6, x0, 1.55, w=0.8, h=0.8, face=-1, side=True)
    p.door(cx + L * 0.25, y1, face=1)
    p.window(cx - L * 0.25, y1, 1.6, w=0.7, h=0.6, face=1, bars=2)
    # A coal stove's chimney through the back slope, as the old four-room houses have.
    p.box((0.45, 0.45, 1.4), (cx + L * 0.2, y1 - 1.2, zr - 0.25), (0.42, 0.22, 0.14))
    p.box((0.55, 0.55, 0.06), (cx + L * 0.2, y1 - 1.2, zr + 0.48), CONCRETE)
    if stoep:
        # The stoep: a concrete step along the front, a low wall at its end.
        p.box((L * 0.55, 1.1, 0.22), (cx - L * 0.12, y0 - 0.55, 0.06), CONCRETE)
        p.box((0.2, 1.1, 0.55), (cx - L * 0.12 - L * 0.275, y0 - 0.55, 0.27), WHITE, WALL)
    p.box((L + 0.12, D + 0.12, 0.3), (cx, 0, -0.06), CONCRETE)


def dw_town2():
    # The older four-room house (the 51/9 type): a low-pitched gable roof, a stoep and a chimney.
    L, D = 9.4, 7.0
    p = Home('town2', (L, D), 2.55, 'gable')
    matchbox(p, -L / 2, L / 2, D)
    return p


def dw_town3():
    # A four-room house with a room and a carport built on at the side, under a lean-to.
    L, D = 12.8, 7.6
    p = Home('town3', (L, D), 2.55, 'gable')
    core = 9.2
    matchbox(p, -L / 2, -L / 2 + core, D, stoep=True)
    x0, x1 = -L / 2 + core, L / 2
    y0, y1 = -D / 2 + 1.6, D / 2
    p.walls(x0, y0, x1, y1, 2.45, 2.2, WALL, skip=('left',))
    oh = 0.25
    slope = 0.25 / (y1 - y0)
    p.slope(x0, x1 + 0.15, y0 - oh, 2.45 + slope * oh + 0.04, y1 + oh, 2.2 - slope * oh + 0.04, ROOF, WHITE, strip=0.9)
    p.door((x0 + x1) / 2, y0)
    p.window((y0 + y1) / 2, x1, 1.5, w=0.9, h=0.8, face=1, side=True)
    return p


DWELLINGS = [dw_shack1, dw_shack2, dw_shack3, dw_room, dw_outbuild, dw_garage, dw_town1, dw_town2, dw_town3]
LIMITS = {'shack1': 360, 'shack2': 560, 'shack3': 820, 'room': 360, 'outbuild': 380, 'garage': 380, 'town1': 560, 'town2': 700, 'town3': 860}


def make_dwellings():
    info = {}
    builders = []
    for b in DWELLINGS:
        def wrapped(b=b):
            p = b()
            info[p.name] = {'size': [round(v, 3) for v in p.size], 'wall': p.wall, 'roof': p.roofkind}
            return p
        builders.append(wrapped)
    listing = sa.export_props(builders, 'dwelling-props', {'kinds': ['plain', 'sheet', 'wall', 'roof', 'glass', '', 'trim'], 'faces': '+z', 'models': info})
    for entry in listing:
        limit = LIMITS[entry['name']]
        if entry['triangles'] > limit:
            raise SystemExit('%s has %d triangles, over its limit of %d' % (entry['name'], entry['triangles'], limit))
    return listing


if __name__ == '__main__':
    make_dwellings()
    print('dwelling props done', na.OUT, flush=True)
