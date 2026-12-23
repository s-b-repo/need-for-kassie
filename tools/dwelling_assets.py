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
# The 40 m2 subsidised house has a low-pitched roof with a 300 mm overhang. Each model is drawn at a
# typical size and stretched by dwellings.js to an outline: length along x, depth along y, wall height
# to `wall` (the pack's height is the walls'; the roof sits on top).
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
    gable_house(p, -L / 2, L / 2, -D / 2, D / 2, 2.5, 8)
    p.door(-0.9, -D / 2)
    p.box((1.2, 0.6, 0.16), (-0.9, -D / 2 - 0.3, 0.02), CONCRETE)
    for x in (-2.4, 1.3):
        p.window(x, -D / 2, 1.5, w=1.0 if x < 0 else 1.4, h=0.9)
    p.window(0.9, L / 2, 1.55, w=0.9, h=0.8, face=1, side=True)
    p.window(L / 2 - 4.4, D / 2, 1.6, w=0.6, h=0.6, face=1, bars=2)
    p.door(1.8, D / 2, face=1)
    p.box((L + 0.12, D + 0.12, 0.25), (0, 0, -0.02), CONCRETE)
    return p


def matchbox(p, x0, x1, D, wall=2.55, pitch=8, stoep=True):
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

# ---- more shacks ----------------------------------------------------------------------------------
RUSTY, TIMBER, PALLET = (0.3, 0.14, 0.07), (0.27, 0.17, 0.09), (0.36, 0.25, 0.14)


def post(p, x, y, z0, z1, r=0.05, colour=TIMBER, kind=PLAIN):
    p.box((2 * r, 2 * r, z1 - z0), (x, y, (z0 + z1) / 2), colour, kind)


def dish(p, x, y, z):
    # A satellite dish on its arm, looking north and up.
    p.rod((x, y, z - 0.3), (x, y, z + 0.1), 0.02, STEEL, sides=4)
    p.cone((x, y - 0.08, z + 0.2), 0.33, 0.1, 0.12, (0.45, 0.46, 0.47), sides=10, turn=turn_x(-60))


def dw_shack4():
    # A shack with a sheet roof carried out over a swept yard on crooked poles, and a tank.
    L, D = 6.6, 5.0
    p = Home('shack4', (L, D), 2.3, 'leanto')
    y0, y1, ym = -D / 2, D / 2, -D / 2 + 1.7
    p.walls(-L / 2, ym, L / 2, y1, 2.25, 1.95, SHEET, None, strip=0.78)
    p.slope(-L / 2 - 0.12, L / 2 + 0.12, ym - 0.1, 2.3, y1 + 0.18, 1.96, SHEET, None, strip=0.8)
    p.slope(-L / 2, L * 0.2, y0, 2.02, ym, 2.24, SHEET, None, strip=0.8)
    for x in (-L / 2 + 0.1, -L * 0.14, L * 0.2 - 0.1):
        post(p, x, y0 + 0.1, 0, 2.02, 0.04)
    p.door(-1.1, ym, w=0.78, h=1.9)
    p.window(1.5, ym, 1.3, w=0.7, h=0.55, bars=2)
    p.cone((L / 2 - 0.65, y0 + 0.75, 0.7), 0.55, 0.55, 1.4, (0.07, 0.16, 0.1), sides=10)
    p.box((1.3, 0.4, 0.42), (-2.0, y0 + 1.2, 0.21), PALLET)
    p.weights([('tyre', (-1.6, 0.6, 2.18, -5)), ('stone', (0.6, 1.4, 2.1, -5)), ('tyre', (2.2, 0.2, 2.22, -5)), ('brick', (-0.4, 1.9, 2.05, -5))])
    dish(p, 2.6, ym + 0.3, 2.5)
    return p


def dw_shack5():
    # A home that is a spaza too: a serving hatch propped open over a counter, crates by the door.
    L, D = 6.0, 4.0
    p = Home('shack5', (L, D), 2.4, 'leanto')
    y0, y1 = -D / 2 + 0.5, D / 2
    p.walls(-L / 2, y0, L / 2, y1, 2.4, 2.05, SHEET, (0.09, 0.2, 0.33), strip=0)
    p.slope(-L / 2 - 0.15, L / 2 + 0.15, y0 - 0.45, 2.48, y1 + 0.18, 2.03, SHEET, None, strip=0.8)
    p.panel(-1.1, y0, 1.42, 1.9, 0.85, 0.012, DARK)
    for k in range(5):
        p.panel(-1.9 + 0.4 * k, y0, 1.42, 0.025, 0.85, 0.03, STEEL)
    p.quad([(-2.1, y0 - 0.03, 1.9), (-2.1, y0 - 0.62, 2.12), (-0.1, y0 - 0.62, 2.12), (-0.1, y0 - 0.03, 1.9)][::-1], (0.09, 0.2, 0.33), SHEET)
    p.quad([(-2.1, y0 - 0.03, 1.88), (-2.1, y0 - 0.62, 2.1), (-0.1, y0 - 0.62, 2.1), (-0.1, y0 - 0.03, 1.88)], (0.2, 0.2, 0.2), SHEET)
    p.box((2.0, 0.34, 0.05), (-1.1, y0 - 0.17, 0.98), PALLET)
    p.door(1.7, y0, w=0.8, h=1.95)
    for k, c in enumerate(((0.35, 0.03, 0.03), (0.35, 0.03, 0.03), (0.4, 0.3, 0.04))):
        p.box((0.42, 0.32, 0.28), (0.45 + 0.02 * k, y0 - 0.22, 0.14 + 0.28 * k), c)
    p.weights([('tyre', (-1.8, 0.4, 2.3, -6)), ('stone', (1.5, 0.9, 2.24, -6)), ('brick', (0.1, 1.2, 2.2, -6))])
    return p


def dw_shack6():
    # The two-storey shack of the tightest settlements: a smaller room on top, a ladder stair outside.
    L, D = 5.6, 4.4
    p = Home('shack6', (L, D), 2.35, 'leanto')
    x0, x1, y0, y1 = -L / 2, L / 2 - 0.9, -D / 2, D / 2
    p.walls(x0, y0, x1, y1, 2.35, 2.35, SHEET, None, strip=0.78)
    p.box((x1 - x0 + 0.5, D + 0.3, 0.12), ((x0 + x1) / 2, 0, 2.41), TIMBER)
    ux1, uy0 = x1 - 0.3, y0 + 0.9
    for a, b, ta, tb in (((x0, uy0), (ux1, uy0), 4.6, 4.6), ((ux1, uy0), (ux1, y1), 4.6, 4.3), ((ux1, y1), (x0, y1), 4.3, 4.3), ((x0, y1), (x0, uy0), 4.3, 4.6)):
        p.wall_run(a, b, 2.45, ta, tb, SHEET, None, 0.78, skirt=0)
    p.slope(x0 - 0.12, ux1 + 0.12, uy0 - 0.25, 4.67, y1 + 0.18, 4.3, SHEET, None, strip=0.8)
    p.door(-0.9, y0, w=0.78, h=1.95)
    p.window(0.6, y0, 1.35, w=0.7, h=0.6, bars=2)
    p.panel(-0.2, uy0, 3.4, 0.76, 1.85, 0.02, WHITE, TRIM)
    p.window(-1.6, uy0, 3.7, w=0.7, h=0.6, bars=2)
    # The rail along the landing, and the stair up the side.
    for x in (x0, -0.9, 0.5, x1 + 0.2):
        post(p, x, y0 + 0.04, 2.45, 3.35, 0.03)
    p.box((x1 - x0 + 0.2, 0.05, 0.07), ((x0 + x1) / 2 + 0.1, y0 + 0.04, 3.35), TIMBER)
    for k in range(9):
        p.box((0.7, 0.24, 0.04), (x1 + 0.45, y1 - 0.4 - 0.4 * k, 0.25 + 0.27 * k), PALLET)
    for x in (x1 + 0.12, x1 + 0.8):
        p.rod((x, y1 - 0.2, 0.05), (x, y0 + 0.75, 2.5), 0.04, TIMBER, sides=4)
    p.weights([('tyre', (-1.6, 0.6, 4.5, -5)), ('stone', (0.4, 1.2, 4.42, -5))])
    return p


def dw_shack7():
    # Patched together of planks, old doors and sheets under a shallow pitched roof.
    L, D = 7.4, 4.6
    p = Home('shack7', (L, D), 2.2, 'gable')
    x0, x1, y0, y1 = -L / 2, L / 2, -D / 2, D / 2
    zr = 2.2 + 0.5
    for a, b, k in (((x0, y0), (0, y0), PLAIN), ((0, y0), (x1, y0), SHEET), ((x1, y0), (x1, y1), SHEET), ((x1, y1), (x0, y1), SHEET), ((x0, y1), (x0, y0), PLAIN)):
        p.wall_run(a, b, 0, 2.2, 2.2, k, TIMBER if k == PLAIN else None, 0.78)
    for k in range(12):
        # Planks nailed up the timber half, each its own age.
        c = p.rng.choice([(0.3, 0.2, 0.11), (0.22, 0.15, 0.09), (0.36, 0.27, 0.17), (0.25, 0.23, 0.2)])
        x = x0 + 0.16 + 0.3 * k
        if abs(x + 2.4) < 0.5:  # under and over the window
            p.panel(x, y0, 0.5, 0.28, 0.95, 0.02, c)
            p.panel(x, y0, 1.94, 0.28, 0.42, 0.02, c)
        elif abs(x + 0.7) > 0.5 and x < -0.1:  # beside the door
            p.panel(x, y0, 1.08, 0.28, 2.1, 0.02, c)
    for s, kind, c in ((x1, SHEET, (0.31, 0.32, 0.32)), (x0, PLAIN, TIMBER)):
        tri = [(s, y0, 2.2), (s, y1, 2.2), (s, 0, zr)]
        p.quad(tri if s > 0 else tri[::-1], c, kind)
    for ya in (y0 - 0.2, y1 + 0.2):
        p.slope(x0 - 0.15, x1 + 0.15, ya, 2.2, 0, zr + 0.02, SHEET, None, strip=0.8)
    p.door(-0.7, y0, w=0.8, h=1.95)
    p.door(2.6, y0, w=0.78, h=1.9)
    p.window(-2.4, y0, 1.35, w=0.7, h=0.6, bars=0)
    p.window(1.2, y0, 1.35, w=0.6, h=0.5, bars=2)
    p.weights([('tyre', (-2.2, -1.1, 2.47, 11)), ('tyre', (1.6, -1.2, 2.45, 11)), ('stone', (0.2, 1.2, 2.45, -11)), ('brick', (2.9, 0.9, 2.52, -11))])
    dish(p, -3.3, y0 + 0.3, 2.65)
    return p


def dw_zozo():
    # The bought steel hut that stands in back yards and on new stands: one colour, a small pitched roof.
    L, D = 4.8, 3.2
    p = Home('zozo', (L, D), 2.1, 'gable')
    x0, x1, y0, y1 = -L / 2, L / 2, -D / 2, D / 2
    green = (0.12, 0.2, 0.13)
    p.walls(x0, y0, x1, y1, 2.1, 2.1, SHEET, green)
    p.quad([(x1, y0, 2.1), (x1, y1, 2.1), (x1, 0, 2.5)], green, SHEET)
    p.quad([(x0, y1, 2.1), (x0, y0, 2.1), (x0, 0, 2.5)], green, SHEET)
    for ya in (y0 - 0.1, y1 + 0.1):
        p.slope(x0 - 0.06, x1 + 0.06, ya, 2.09, 0, 2.52, SHEET, (0.36, 0.38, 0.38), strip=1.2)
    p.door(-0.7, y0, w=0.8, h=1.9)
    p.window(1.1, y0, 1.4, w=0.9, h=0.7, bars=3)
    for x in (x0 + 0.5, x1 - 0.5):
        p.box((0.4, 0.2, 0.2), (x, y0 + 0.1, 0.02), CONCRETE)
    return p


# ---- backyard rows and township houses that have been worked on -----------------------------------
def dw_rooms():
    # A row of rooms to let: one door and one window each, a step, a tap at the end.
    L, D, n = 10.2, 3.8, 3
    p = block_room('rooms', L, D, 2.5, 2.2, [], [], stones=False)
    w = L / n
    for k in range(n):
        x = -L / 2 + w * k
        p.door(x + 0.85, -D / 2)
        p.window(x + 2.2, -D / 2, 1.45, w=0.9, h=0.8, bars=3)
        p.box((0.95, 0.35, 0.12), (x + 0.85, -D / 2 - 0.17, 0.04), CONCRETE)
    p.rod((L / 2 - 0.12, -D / 2 - 0.12, -0.1), (L / 2 - 0.12, -D / 2 - 0.12, 0.8), 0.02, STEEL, sides=4)
    return p


def hip_roof(p, x0, x1, y0, y1, z, pitch, oh=0.45, ridge=None, gutter=True):
    # A hipped roof over the box, the ridge along x (a point when the box is square). Returns its height.
    a0, a1, b0, b1 = x0 - oh, x1 + oh, y0 - oh, y1 + oh
    half, ym = (b1 - b0) / 2, (b0 + b1) / 2
    k = math.tan(math.radians(pitch))
    z -= k * 0.0
    zr, inset = z + k * half, min(half, (a1 - a0) / 2 - 0.05) if ridge is None else ridge
    r0, r1 = a0 + inset, a1 - inset
    p.quad([(a0, b0, z), (a1, b0, z), (r1, ym, zr), (r0, ym, zr)], WHITE, ROOF)
    p.quad([(a1, b1, z), (a0, b1, z), (r0, ym, zr), (r1, ym, zr)], WHITE, ROOF)
    p.quad([(a1, b0, z), (a1, b1, z), (r1, ym, zr)], WHITE, ROOF)
    p.quad([(a0, b1, z), (a0, b0, z), (r0, ym, zr)], WHITE, ROOF)
    # The ceiling under the eaves, the fascia and the gutter.
    p.quad([(a0, b0, z - 0.02), (a0, b1, z - 0.02), (a1, b1, z - 0.02), (a1, b0, z - 0.02)], (0.6, 0.59, 0.56))
    if gutter:
        eaves(p, a0, a1, b0, b1, z)
    p.box((r1 - r0 + 0.3, 0.24, 0.1), ((r0 + r1) / 2, ym, zr), WHITE, ROOF)
    return zr


def eaves(p, a0, a1, b0, b1, z, colour=(0.75, 0.75, 0.73)):
    for y in (b0, b1):
        p.box((a1 - a0, 0.09, 0.17), ((a0 + a1) / 2, y, z - 0.06), colour)
    for x in (a0, a1):
        p.box((0.09, b1 - b0, 0.17), (x, (b0 + b1) / 2, z - 0.06), colour)


def cross_gable(p, x0, x1, y0, y1, z, pitch, oh=0.4, wall=True):
    # A gable that faces the street: its ridge runs back along y from y0 to y1, into the main roof.
    xm, k = (x0 + x1) / 2, math.tan(math.radians(pitch))
    zr = z + k * (x1 - x0) / 2
    a0, a1, ze, yf = x0 - oh, x1 + oh, z - k * oh, y0 - oh
    for lift, flip, c, kind in ((0.04, False, WHITE, ROOF), (0.0, True, (0.6, 0.59, 0.56), PLAIN)):
        left = [(a0, y1, ze + lift), (a0, yf, ze + lift), (xm, yf, zr + lift), (xm, y1, zr + lift)]
        right = [(a1, yf, ze + lift), (a1, y1, ze + lift), (xm, y1, zr + lift), (xm, yf, zr + lift)]
        for q in (left, right):
            p.quad(q[::-1] if flip else q, c, kind)
    if wall:
        p.quad([(x0, y0, z), (x1, y0, z), (xm, y0, zr)], WHITE, WALL)
    # Barge boards up the two edges.
    for sx in (a0, a1):
        p.quad([(sx, yf - 0.02, ze - 0.12), (xm, yf - 0.02, zr - 0.12), (xm, yf - 0.02, zr + 0.06), (sx, yf - 0.02, ze + 0.06)][::1 if sx < xm else -1], (0.75, 0.75, 0.73))
    return zr


def tiled_gable(p, x0, x1, y0, y1, z, pitch, oh=0.4, back=None):
    # A gable roof with the ridge along x, its end walls of masonry.
    k, ym = math.tan(math.radians(pitch)), (y0 + y1) / 2
    zr = z + k * (y1 - y0) / 2
    p.quad([(x1, y0, z), (x1, y1, z), (x1, ym, zr)], WHITE, WALL)
    p.quad([(x0, y1, z), (x0, y0, z), (x0, ym, zr)], WHITE, WALL)
    for ya in (y0 - oh, y1 + oh):
        p.slope(x0 - oh, x1 + oh, ya, z - k * oh + 0.04, ym, zr + 0.04, ROOF, WHITE, under=(0.6, 0.59, 0.56))
        p.box((x1 - x0 + 2 * oh, 0.09, 0.16), ((x0 + x1) / 2, ya, z - k * oh - 0.02), (0.75, 0.75, 0.73))
    p.box((x1 - x0 + 2 * oh, 0.24, 0.1), ((x0 + x1) / 2, ym, zr + 0.05), WHITE, ROOF)
    return zr


def garage_door(p, x, y, w=4.8, h=2.15):
    # A sectional or tip-up door in the front wall.
    p.panel(x, y, h / 2, w + 0.16, h + 0.08, 0.01, DARK)
    p.box((w, 0.05, h), (x, y - 0.01, h / 2), WHITE, TRIM)
    for k in range(1, 5):
        p.box((w, 0.015, 0.02), (x, y - 0.045, h * k / 5), DARK)


def pane(p, x, y, z, w, h, n=2, face=-1, side=False, frame=(0.7, 0.7, 0.68), sill=True):
    # A wide window or sliding door in n leaves.
    p.panel(x, y, z, w + 0.12, h + 0.12, 0.01, frame, PLAIN, face, side)
    p.panel(x, y, z, w, h, 0.018, GLASS_C, GLASS, face, side)
    for k in range(1, n):
        p.panel(x - w / 2 + w * k / n, y, z, 0.05, h, 0.03, frame, PLAIN, face, side)
    if sill and not side:
        p.box((w + 0.25, 0.14, 0.07), (x, y + face * 0.06, z - h / 2 - 0.07), CONCRETE)


def chimney(p, x, y, z0, z1, w=0.7):
    p.box((w, 0.55, z1 - z0), (x, y, (z0 + z1) / 2), WHITE, WALL)
    p.box((w + 0.14, 0.7, 0.1), (x, y, z1), CONCRETE)
    for s in (-0.15, 0.15):
        p.cone((x + s, y, z1 + 0.18), 0.1, 0.08, 0.28, (0.36, 0.14, 0.07), sides=6)


def geyser(p, x, y, z, a):
    # A solar geyser: the collector lying on the roof, the tank along its top edge.
    t = turn_x(a)
    c, s = math.cos(math.radians(a)), math.sin(math.radians(a))
    p.box((1.05, 1.7, 0.08), (x, y, z), (0.02, 0.03, 0.05), GLASS, turn=t)
    p.box((1.13, 1.78, 0.06), (x, y, z - 0.03), (0.5, 0.5, 0.5), turn=t)
    p.cone((x, y + c * 1.08, z + s * 1.08 + 0.12), 0.24, 0.24, 1.3, (0.62, 0.63, 0.63), sides=8, turn=turn_y(90))


def slab(p, L, D):
    p.box((L + 0.14, D + 0.14, 0.34), (0, 0, -0.08), CONCRETE)


def dw_town4():
    # The newer subsidised house: plastered, under concrete tiles, a solar geyser on the roof.
    L, D = 7.0, 6.2
    p = Home('town4', (L, D), 2.5, 'gable')
    x0, x1, y0, y1 = -L / 2, L / 2, -D / 2, D / 2
    p.walls(x0, y0, x1, y1, 2.5, 2.5, WALL)
    zr = tiled_gable(p, x0, x1, y0, y1, 2.5, 17, 0.35)
    p.door(-0.6, y0)
    p.box((1.2, 0.6, 0.16), (-0.6, y0 - 0.3, 0.02), CONCRETE)
    p.window(-2.3, y0, 1.5, w=1.1, h=0.95)
    p.window(1.6, y0, 1.5, w=1.5, h=0.95, bars=4)
    p.window(0.6, x1, 1.55, w=0.9, h=0.8, face=1, side=True)
    p.window(-1.4, y1, 1.6, w=0.6, h=0.6, face=1, bars=2)
    p.door(1.7, y1, face=1)
    geyser(p, 1.8, y0 + 1.5, 2.5 + math.tan(math.radians(17)) * 1.5 + 0.14, 17)
    slab(p, L, D)
    return p


def dw_town5():
    # A four-room house done up: a hipped tile roof, a porch on square brick pillars, a carport.
    L, D = 10.6, 8.2
    p = Home('town5', (L, D), 2.6, 'hip')
    x0, x1, y0, y1 = -L / 2, L / 2, -D / 2, D / 2
    yf = y0 + 1.9
    p.walls(x0, yf, x1, y1, 2.6, 2.6, WALL)
    p.walls(x0, y0, x0 + 3.7, yf, 2.6, 2.6, WALL, skip=('back',))
    hip_roof(p, x0, x1, y0, y1, 2.62, 21, 0.4)
    for x in (x0 + 5.6, x0 + 8.0, x1 - 0.2):
        p.box((0.4, 0.4, 2.6), (x, y0 + 0.2, 1.3), (0.36, 0.13, 0.07))
        p.box((0.5, 0.5, 0.1), (x, y0 + 0.2, 2.5), WHITE, WALL)
    for a, b in ((x0 + 5.8, x0 + 7.8), (x0 + 8.2, x1 - 0.4)):
        p.box((b - a, 0.16, 0.7), ((a + b) / 2, y0 + 0.2, 0.35), WHITE, WALL)
    p.door(x0 + 4.7, yf, w=0.95, h=2.05)
    pane(p, x0 + 7.4, yf, 1.45, 2.0, 1.2, 3)
    p.window(x0 + 1.85, y0, 1.45, w=2.0, h=1.2, bars=5)
    p.window(0.8, x1, 1.55, w=1.2, h=0.9, face=1, side=True)
    p.window(1.4, x0, 1.55, w=1.2, h=0.9, face=-1, side=True)
    p.door(2.4, y1, face=1)
    p.window(-2.2, y1, 1.6, w=0.8, h=0.7, face=1, bars=2)
    dish(p, x1 - 0.4, y1 - 1.2, 3.35)
    slab(p, L, D)
    return p


# ---- the suburbs ----------------------------------------------------------------------------------
def dw_ranch():
    # The face-brick house of the 1960s to 1980s: long and low under tiles, a wing to the street, a stoep
    # along the rest of the front, a garage at the end.
    L, D, W = 17.0, 10.0, 2.7
    p = Home('ranch', (L, D), W, 'gable')
    x0, x1, y0, y1 = -L / 2, L / 2, -D / 2, D / 2
    yf = y0 + 1.8
    p.walls(x0, yf, x1, y1, W, W, WALL)
    p.walls(x0 + 0.6, y0, x0 + 5.6, yf, W, W, WALL, skip=('back',))
    tiled_gable(p, x0, x1, yf, y1, W, 22, 0.45)
    cross_gable(p, x0 + 0.6, x0 + 5.6, y0, 0.6, W, 22, 0.4)
    # The stoep: red polished, its roof on steel posts.
    sx0, sx1 = x0 + 5.6, x1 - 5.8
    p.box((sx1 - sx0, 1.8, 0.2), ((sx0 + sx1) / 2, yf - 0.9, 0.08), (0.27, 0.05, 0.03))
    k = math.tan(math.radians(6))
    p.slope(sx0, sx1 + 0.2, y0 + 0.05, W - 0.32, yf, W - 0.32 + k * 1.75, ROOF, WHITE)
    for x in (sx0 + 1.9, sx1):
        post(p, x, y0 + 0.2, 0, W - 0.3, 0.05, (0.7, 0.7, 0.68))
    pane(p, x0 + 3.1, y0, 1.5, 2.8, 1.4, 4)
    p.door(sx0 + 0.9, yf, w=0.95, h=2.05)
    pane(p, sx0 + 3.6, yf, 1.25, 2.6, 1.9, 2, sill=False)
    garage_door(p, x1 - 2.9, yf)
    pane(p, 0.6, x0, 1.6, 1.6, 1.1, 2, -1, True)
    pane(p, 1.4, x1, 1.7, 1.2, 0.8, 2, 1, True)
    for x in (-5.8, -1.6, 2.4):
        pane(p, x, y1, 1.6, 1.7, 1.1, 2, 1)
    p.door(5.4, y1, face=1)
    chimney(p, -0.6, y1 - 2.2, W, W + 2.9)
    slab(p, L, D - 0.4)
    return p


def dw_hip():
    # The plastered family house under a big hipped tile roof, a double garage in one end of the front.
    L, D, W = 16.0, 11.0, 2.75
    p = Home('hip', (L, D), W, 'hip')
    x0, x1, y0, y1 = -L / 2, L / 2, -D / 2, D / 2
    yf = y0 + 1.5
    p.walls(x0, yf, x1, y1, W, W, WALL)
    p.walls(x1 - 6.0, y0, x1, yf, W, W, WALL, skip=('back',))
    hip_roof(p, x0, x1, yf, y1, W, 25)
    # The garage's own hip, tucked under the main one.
    hip_roof(p, x1 - 6.0, x1, y0, y0 + 6.0, W + 0.02, 25)
    garage_door(p, x1 - 3.0, y0)
    # The entrance: a small gable on two columns.
    ex = x1 - 7.6
    cross_gable(p, ex - 1.2, ex + 1.2, y0 + 0.1, yf + 2.0, W - 0.1, 27, 0.2)
    for x in (ex - 1.05, ex + 1.05):
        p.cone((x, y0 + 0.3, 1.3), 0.15, 0.13, 2.7, WHITE, WALL, sides=8)
    p.box((2.7, 1.5, 0.18), (ex, yf - 0.75, 0.06), (0.33, 0.24, 0.17))
    p.door(ex, yf, w=1.15, h=2.1)
    pane(p, x0 + 1.9, yf, 1.5, 2.2, 1.4, 3)
    pane(p, x0 + 5.0, yf, 1.5, 1.8, 1.4, 2)
    pane(p, 0.5, x0, 1.55, 1.8, 1.2, 2, -1, True)
    pane(p, 2.2, x1, 1.7, 1.0, 0.7, 1, 1, True)
    pane(p, -4.5, y1, 1.2, 3.2, 2.1, 3, 1, sill=False)
    pane(p, 1.0, y1, 1.6, 1.6, 1.1, 2, 1)
    p.door(4.6, y1, face=1)
    geyser(p, -3.4, yf + 2.4, W + 0.25 + math.tan(math.radians(25)) * 2.85, 25)
    slab(p, L, D)
    return p


def dw_iron():
    # The old house of Kensington, Melville and Troyeville: a steep hipped iron roof, a pressed gable,
    # and a veranda across the front on turned posts with a low wall.
    L, D, W = 12.5, 11.0, 3.1
    p = Home('iron', (L, D), W, 'hip')
    x0, x1, y0, y1 = -L / 2, L / 2, -D / 2, D / 2
    yf = y0 + 2.2
    p.walls(x0, yf, x1, y1, W, W, WALL)
    p.walls(x0, y0 + 0.4, x0 + 4.2, yf, W, W, WALL, skip=('back',))
    hip_roof(p, x0, x1, yf, y1, W, 32, 0.35)
    cross_gable(p, x0, x0 + 4.2, y0 + 0.4, y0 + 6.0, W, 36, 0.3)
    p.cone((x0 + 2.1, y0 + 0.36, W + 0.85), 0.28, 0.28, 0.06, (0.75, 0.75, 0.73), sides=8, turn=turn_x(90))
    # The veranda's own lean-to, its posts, wall and red floor.
    vx0, vx1 = x0 + 4.2, x1
    p.slope(vx0, vx1 + 0.25, y0, 2.35, yf, 2.85, ROOF, WHITE)
    p.box((vx1 - vx0 + 0.2, 0.06, 0.2), ((vx0 + vx1) / 2, y0 + 0.05, 2.28), WHITE, TRIM)
    p.box((vx1 - vx0, 2.1, 0.36), ((vx0 + vx1) / 2, yf - 1.05, 0.12), (0.27, 0.05, 0.03))
    for k in range(4):
        x = vx0 + 0.15 + (vx1 - vx0 - 0.3) * k / 3
        p.box((0.34, 0.34, 0.95), (x, y0 + 0.25, 0.47), WHITE, WALL)
        p.cone((x, y0 + 0.25, 1.62), 0.075, 0.06, 1.35, WHITE, TRIM, sides=8)
        if k != 1 and k < 3:
            w = (vx1 - vx0 - 0.3) / 3 - 0.34
            p.box((w, 0.2, 0.75), (x + 0.17 + w / 2, y0 + 0.25, 0.37), WHITE, WALL)
    pane(p, x0 + 2.1, y0 + 0.4, 1.65, 1.7, 1.7, 2)
    p.door(vx0 + 3.6, yf, w=1.1, h=2.25)
    p.panel(vx0 + 3.6, yf, 2.5, 1.1, 0.35, 0.02, GLASS_C, GLASS)
    for x in (vx0 + 1.5, vx0 + 6.4):
        pane(p, x, yf, 1.6, 1.2, 1.7, 1)
    for y in (0.4, 3.4):
        pane(p, y, x0, 1.65, 1.0, 1.6, 1, -1, True)
        pane(p, y, x1, 1.65, 1.0, 1.6, 1, 1, True)
    pane(p, -2.8, y1, 1.7, 1.2, 1.2, 2, 1)
    p.door(2.2, y1, face=1)
    chimney(p, -2.4, 0.4, W + 0.6, W + 4.1)
    chimney(p, 3.4, 2.2, W + 0.6, W + 3.6)
    slab(p, L, D - 0.6)
    return p


def dw_thatch():
    # A thatched house: a deep steep roof down to low eaves, a big stone chimney, stable door.
    L, D, W = 14.5, 9.5, 2.4
    p = Home('thatch', (L, D), W, 'gable')
    x0, x1, y0, y1 = -L / 2, L / 2, -D / 2, D / 2
    p.walls(x0, y0 + 0.4, x1, y1 - 0.4, W, W, WALL)
    y0, y1 = y0 + 0.4, y1 - 0.4
    k, oh, ym = math.tan(math.radians(43)), 0.4, 0
    zr = W + k * (y1 - y0) / 2
    p.quad([(x1, y0, W), (x1, y1, W), (x1, ym, zr)], WHITE, WALL)
    p.quad([(x0, y1, W), (x0, y0, W), (x0, ym, zr)], WHITE, WALL)
    for ya, s in ((y0 - oh, -1), (y1 + oh, 1)):
        ze = W - k * oh
        p.slope(x0 - 0.35, x1 + 0.35, ya, ze + 0.3, ym, zr + 0.3, ROOF, WHITE)
        # The cut edge of the thatch along the eaves and up the gables.
        q = [(x0 - 0.35, ya, ze + 0.02), (x1 + 0.35, ya, ze + 0.02), (x1 + 0.35, ya, ze + 0.3), (x0 - 0.35, ya, ze + 0.3)]
        p.quad(q if s < 0 else q[::-1], (0.62, 0.62, 0.62), ROOF)
        for sx in (x0 - 0.35, x1 + 0.35):
            q = [(sx, ya, ze), (sx, ym, zr), (sx, ym, zr + 0.3), (sx, ya, ze + 0.3)]
            p.quad(q if (sx > 0) == (s < 0) else q[::-1], (0.62, 0.62, 0.62), ROOF)
        p.quad(([(x0 - 0.35, ya, ze), (x0 - 0.35, ym, zr), (x1 + 0.35, ym, zr), (x1 + 0.35, ya, ze)])[::1 if s < 0 else -1], (0.2, 0.15, 0.09))
    # The ridge is capped with mortar.
    p.box((L + 0.7, 0.7, 0.16), (0, ym, zr + 0.26), (0.42, 0.4, 0.36))
    p.door(-0.6, y0, w=1.05, h=1.95)
    for x in (-4.9, -2.6, 2.0, 5.0):
        pane(p, x, y0, 1.35, 1.3, 1.1, 2)
    pane(p, 3.4, y1, 1.15, 3.0, 1.9, 3, 1, sill=False)
    pane(p, -3.0, y1, 1.35, 1.4, 1.0, 2, 1)
    pane(p, 0, x1, 3.6, 1.2, 1.1, 2, 1, True)
    pane(p, 1.4, x1, 1.4, 1.3, 1.1, 2, 1, True)
    p.box((1.5, 0.9, zr + 1.0), (x0 - 0.15 + 0.6, 1.0, (zr + 1.0) / 2), (0.33, 0.28, 0.22))
    p.box((1.7, 1.1, 0.12), (x0 - 0.15 + 0.6, 1.0, zr + 1.05), CONCRETE)
    slab(p, L, D - 0.8)
    return p


def dw_dutch():
    # Cape Dutch revival: white, a curled gable over the door, shutters, a long even front.
    L, D, W = 16.0, 9.0, 2.9
    p = Home('dutch', (L, D), W, 'gable')
    x0, x1, y0, y1 = -L / 2, L / 2, -D / 2, D / 2
    yf = y0 + 0.25
    p.walls(x0, yf, x1, y1, W, W, WALL)
    zr = tiled_gable(p, x0, x1, yf, y1, W, 36, 0.3)
    # The gable's outline, bottom to top, mirrored: a shoulder, a scroll, a half-round head. One closed slab
    # from the ground up, so that every face of it is lit from its own side.
    prof = [(2.3, -0.4), (2.3, W + 0.25), (2.05, W + 0.5), (1.6, W + 0.65), (1.45, W + 1.05), (1.3, W + 1.45), (0.95, W + 1.6), (0.8, W + 1.95), (0.5, W + 2.25), (0, W + 2.38)]
    ring = prof + [(-x, z) for x, z in prof[-2::-1]]
    yb = yf + 0.3
    for (xa, za), (xb, zb) in zip(ring, ring[1:] + ring[:1]):
        p.quad([(xa, y0, za), (xa, yb, za), (xb, yb, zb), (xb, y0, zb)], WHITE, WALL)
    for (xa, za), (xb, zb) in zip(prof, prof[1:]):
        q = [(-xa, za), (xa, za), (xb, zb), (-xb, zb)][:4 if xb else 3]
        p.quad([(x, y0, z) for x, z in q], WHITE, WALL)
        p.quad([(x, yb, z) for x, z in q][::-1], WHITE, WALL)
    p.door(0, y0, w=1.25, h=2.2)
    p.panel(0, y0, 2.45, 1.25, 0.4, 0.02, GLASS_C, GLASS)
    pane(p, 0, y0, W + 0.95, 0.75, 0.8, 1, sill=False)
    for x in (-6.4, -4.0, 4.0, 6.4):
        pane(p, x, yf, 1.6, 1.0, 1.6, 2)
        for s in (-0.78, 0.78):
            p.panel(x + s, yf, 1.6, 0.46, 1.7, 0.03, WHITE, TRIM)
    for x in (-5.2, -1.6, 1.8, 5.4):
        pane(p, x, y1, 1.6, 1.2, 1.4, 2, 1)
    pane(p, 0.8, x0, 1.6, 1.0, 1.4, 2, -1, True)
    pane(p, 0.8, x1, 1.6, 1.0, 1.4, 2, 1, True)
    p.box((4.4, 0.9, 0.2), (0, y0 - 0.0, 0.0), (0.27, 0.05, 0.03))
    chimney(p, x0 + 0.9, 0.2, W + 1.6, zr + 1.0)
    chimney(p, x1 - 0.9, 0.2, W + 1.6, zr + 1.0)
    slab(p, L, D)
    return p


def dw_simplex():
    # One unit of a townhouse complex: face brick, a tiled gable, a patio behind a low wall, a carport.
    L, D, W = 10.5, 8.0, 2.6
    p = Home('simplex', (L, D), W, 'gable')
    x0, x1, y0, y1 = -L / 2, L / 2, -D / 2, D / 2
    yf = y0 + 1.4
    p.walls(x0, yf, x1, y1, W, W, WALL)
    p.walls(x0, y0, x0 + 3.9, yf, W, W, WALL, skip=('back',))
    tiled_gable(p, x0, x1, yf, y1, W, 20, 0.35)
    cross_gable(p, x0, x0 + 3.9, y0, 0.3, W, 20, 0.35)
    pane(p, x0 + 1.95, y0, 1.5, 1.9, 1.3, 3)
    p.door(x0 + 4.9, yf, w=0.9, h=2.05)
    pane(p, x0 + 7.4, yf, 1.1, 2.4, 2.0, 2, sill=False)
    p.box((x1 - x0 - 5.7, 0.2, 0.9), ((x0 + 5.7 + x1) / 2, y0 + 0.15, 0.45), WHITE, WALL)
    p.box((x1 - x0 - 5.5, 0.28, 0.06), ((x0 + 5.7 + x1) / 2, y0 + 0.15, 0.93), CONCRETE)
    p.box((x1 - x0 - 3.9, 1.3, 0.12), ((x0 + 3.9 + x1) / 2, yf - 0.65, 0.05), (0.3, 0.25, 0.2))
    pane(p, 0.6, x1, 1.6, 1.0, 1.0, 1, 1, True)
    pane(p, 0.6, x0, 1.6, 1.0, 1.0, 1, -1, True)
    p.door(2.6, y1, face=1)
    pane(p, -1.8, y1, 1.6, 1.4, 1.0, 2, 1)
    slab(p, L, D)
    return p


def dw_duplex():
    # A two-storey townhouse: garage below, a balcony over the door, a tiled gable to the street.
    L, D, W = 10.0, 8.6, 5.3
    p = Home('duplex', (L, D), W, 'gable')
    x0, x1, y0, y1 = -L / 2, L / 2, -D / 2, D / 2
    yf = y0 + 1.3
    p.walls(x0, yf, x1, y1, W, W, WALL)
    p.walls(x0, y0, x0 + 4.6, yf, W, W, WALL, skip=('back',))
    tiled_gable(p, x0, x1, yf, y1, W, 22, 0.35)
    cross_gable(p, x0, x0 + 4.6, y0, 0.4, W, 22, 0.35)
    garage_door(p, x0 + 2.3, y0, w=2.7)
    pane(p, x0 + 2.3, y0, 4.0, 1.9, 1.3, 3)
    bx = (x0 + 4.6 + x1) / 2
    p.box((x1 - x0 - 4.6, 1.3, 0.18), (bx, yf - 0.65, 2.65), (0.6, 0.59, 0.56))
    p.box((0.22, 0.22, 2.6), (x1 - 0.12, y0 + 0.12, 1.3), WHITE, WALL)
    p.box((x1 - x0 - 4.6, 0.05, 0.05), (bx, y0 + 0.05, 3.7), STEEL)
    for k in range(12):
        p.box((0.025, 0.025, 0.95), (x0 + 4.75 + (x1 - x0 - 4.9) * k / 11, y0 + 0.05, 3.22), STEEL)
    p.door(x0 + 5.6, yf, w=0.95, h=2.05)
    pane(p, x0 + 8.0, yf, 1.45, 1.9, 1.3, 2)
    pane(p, bx, yf, 3.8, 2.4, 2.0, 2, sill=False)
    for z in (1.5, 4.0):
        pane(p, 1.0, x1, z, 1.1, 1.0, 1, 1, True)
        pane(p, 1.0, x0, z, 1.1, 1.0, 1, -1, True)
        pane(p, -2.4, y1, z, 1.5, 1.1, 2, 1)
    pane(p, 1.8, y1, 1.15, 2.4, 2.0, 2, 1, sill=False)
    pane(p, 1.8, y1, 4.0, 1.4, 1.1, 2, 1)
    slab(p, L, D)
    return p


def dw_tuscan():
    # The big estate house of the 2000s: two storeys of ochre plaster under low hipped tiles, a tall
    # portico on columns, a double garage, mouldings round everything.
    L, D, W = 17.5, 12.5, 5.8
    p = Home('tuscan', (L, D), W, 'hip')
    x0, x1, y0, y1 = -L / 2, L / 2, -D / 2, D / 2
    yf, gx = y0 + 2.2, x1 - 6.6
    p.walls(x0, yf, gx, y1, W, W, WALL)
    p.walls(gx, y0 + 0.6, x1, y1, 3.0, 3.0, WALL)
    hip_roof(p, x0, gx, yf, y1, W, 20, 0.6)
    hip_roof(p, gx, x1, y0 + 0.6, y1, 3.0, 20, 0.5, ridge=3.0)
    garage_door(p, gx + 3.3, y0 + 0.6)
    # The portico.
    ex = x0 + 5.6
    for x in (ex - 1.6, ex + 1.6):
        p.cone((x, y0 + 0.45, 2.55), 0.24, 0.2, 5.1, (0.68, 0.62, 0.5), sides=10)
        p.box((0.62, 0.62, 0.3), (x, y0 + 0.45, 0.15), (0.68, 0.62, 0.5))
        p.box((0.6, 0.6, 0.22), (x, y0 + 0.45, 5.1), (0.68, 0.62, 0.5))
    p.box((4.2, 2.4, 0.4), (ex, y0 + 1.2, 5.38), (0.68, 0.62, 0.5))
    cross_gable(p, ex - 2.1, ex + 2.1, y0 + 0.02, yf + 1.5, W - 0.22, 22, 0.25)
    p.box((4.4, 2.2, 0.3), (ex, yf - 1.1, 0.1), (0.36, 0.28, 0.2))
    p.door(ex, yf, w=1.7, h=2.6)
    pane(p, ex, yf, 4.2, 1.7, 1.6, 2, sill=False)
    for x in (x0 + 1.7, gx - 1.3):
        pane(p, x, yf, 1.5, 1.4, 1.7, 2)
        pane(p, x, yf, 4.3, 1.4, 1.4, 2)
    # A moulded band between the floors, and quoins at the corners.
    p.box((gx - x0 + 0.14, D - 2.2 + 0.14, 0.2), ((x0 + gx) / 2, (yf + y1) / 2, 2.95), (0.68, 0.62, 0.5))
    for k in range(6):
        for x in (x0, gx):
            p.box((0.5, 0.12, 0.42), (x + (0.2 if x == x0 else -0.2), yf - 0.02, 0.45 + 0.95 * k), (0.68, 0.62, 0.5))
    for z in (1.5, 4.3):
        for y in (-0.6, 3.4):
            pane(p, y, x0, z, 1.2, 1.4, 2, -1, True)
    pane(p, 1.5, x1, 1.7, 1.4, 1.0, 2, 1, True)
    pane(p, x0 + 3.4, y1, 1.25, 4.2, 2.3, 4, 1, sill=False)
    pane(p, x0 + 3.4, y1, 4.2, 2.6, 1.5, 3, 1)
    pane(p, x0 + 8.4, y1, 1.6, 1.5, 1.2, 2, 1)
    pane(p, x0 + 8.4, y1, 4.3, 1.5, 1.2, 2, 1)
    slab(p, L, D - 0.6)
    return p


def dw_modern():
    # The flat-roofed new house: white and charcoal boxes, one floating over the garage, tall glass.
    L, D, W = 17.0, 11.5, 6.0
    p = Home('modern', (L, D), W, 'flat')
    x0, x1, y0, y1 = -L / 2, L / 2, -D / 2, D / 2
    dark, wood = (0.075, 0.078, 0.082), (0.3, 0.16, 0.08)
    yf, mx = y0 + 2.4, x0 + 7.6
    p.walls(x0, yf, x1, y1, 3.0, 3.0, WALL)
    # The upper box reaches out over the drive, dark below.
    for a, b in (((x0, y0), (x0 + 10.4, y0)), ((x0 + 10.4, y0), (x0 + 10.4, y1)), ((x0 + 10.4, y1), (x0, y1)), ((x0, y1), (x0, y0))):
        p.wall_run(a, b, 3.0, W, W, WALL, WHITE, 0, skirt=0)
    p.quad([(x0, y0, 3.0), (x0, y1, 3.0), (x0 + 10.4, y1, 3.0), (x0 + 10.4, y0, 3.0)], wood)
    p.quad([(x0, y0, W - 0.3), (x0 + 10.4, y0, W - 0.3), (x0 + 10.4, y1, W - 0.3), (x0, y1, W - 0.3)], (0.4, 0.4, 0.38))
    p.quad([(x0 + 10.4, yf, 2.98), (x1, yf, 2.98), (x1, y1, 2.98), (x0 + 10.4, y1, 2.98)], (0.36, 0.34, 0.31))
    for y in (y0, y1):
        p.box((10.5, 0.24, 0.1), (x0 + 5.2, y, W + 0.02), dark)
    for x in (x0, x0 + 10.4):
        p.box((0.24, D, 0.1), (x, 0, W + 0.02), dark)
    garage_door(p, x0 + 3.0, yf)
    # A screen of slats by the front door.
    for k in range(9):
        p.box((0.09, 0.16, 3.0), (x0 + 6.2 + 0.2 * k, y0 + 1.4, 1.5), wood)
    p.box((0.3, 2.3, 3.0), (x0 + 0.15, y0 + 1.15, 1.5), dark)
    p.door(x0 + 7.0, yf, w=1.3, h=2.5)
    pane(p, x0 + 9.3, yf, 1.5, 1.7, 2.8, 1, frame=dark, sill=False)
    pane(p, x0 + 13.6, yf, 1.4, 5.6, 2.5, 4, frame=dark, sill=False)
    pane(p, x0 + 3.2, y0, 4.5, 4.6, 1.9, 3, frame=dark, sill=False)
    pane(p, x0 + 8.3, y0, 4.5, 2.2, 1.9, 1, frame=dark, sill=False)
    # The roof terrace: a glass rail and a pergola.
    p.panel(x0 + 13.7, yf, 3.5, 6.5, 0.95, -0.12, (0.2, 0.26, 0.28), GLASS)
    p.panel(x0 + 13.7, yf + 0.14, 3.5, 6.5, 0.95, 0.0, (0.2, 0.26, 0.28), GLASS, 1)
    for x in (x0 + 11.4, x0 + 14.0, x1 - 0.2):
        post(p, x, yf + 0.5, 3.0, 5.6, 0.06, dark)
        p.box((0.1, 4.0, 0.14), (x, yf + 2.3, 5.6), dark)
    pane(p, 1.0, x0 + 10.4, 4.3, 3.0, 2.3, 3, 1, True, dark)
    pane(p, 1.6, x0, 4.5, 1.6, 0.7, 1, -1, True, dark)
    pane(p, 0.8, x1, 1.5, 3.0, 2.2, 2, 1, True, dark)
    pane(p, x0 + 4.0, y1, 1.4, 6.0, 2.5, 4, 1, frame=dark, sill=False)
    pane(p, x0 + 4.0, y1, 4.5, 4.0, 1.5, 3, 1, frame=dark, sill=False)
    pane(p, x0 + 12.6, y1, 1.6, 2.0, 1.2, 2, 1, frame=dark)
    for k in range(3):
        p.box((1.0, 1.9, 0.05), (x0 + 2.2 + 1.2 * k, 1.2, W + 0.2), (0.02, 0.03, 0.06), GLASS, turn=turn_x(-12))
    slab(p, L, D - 4.4)
    return p


DWELLINGS = [dw_shack1, dw_shack2, dw_shack3, dw_room, dw_outbuild, dw_garage, dw_town1, dw_town2, dw_town3,
             dw_shack4, dw_shack5, dw_shack6, dw_shack7, dw_zozo, dw_rooms, dw_town4, dw_town5,
             dw_ranch, dw_hip, dw_iron, dw_thatch, dw_dutch, dw_simplex, dw_duplex, dw_tuscan, dw_modern]
LIMITS = {'shack1': 360, 'shack2': 560, 'shack3': 820, 'room': 360, 'outbuild': 380, 'garage': 380, 'town1': 560, 'town2': 700, 'town3': 860,
          'shack4': 620, 'shack5': 520, 'shack6': 760, 'shack7': 620, 'zozo': 260, 'rooms': 520, 'town4': 640, 'town5': 720,
          'ranch': 900, 'hip': 860, 'iron': 1000, 'thatch': 700, 'dutch': 900, 'simplex': 640, 'duplex': 840, 'tuscan': 1100, 'modern': 1000}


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
