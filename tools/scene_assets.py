# The cut-scene sets for Need for Kassie, made in Blender, for public/cutscene.js: a courtroom, a KSS
# interview room and a sweet shop that fronts for a network. All invented: no real court, station or
# shop is copied, and no real emblem is used (the court's crest is a plain pair of scales).
#
#   blender -b --factory-startup -P tools/scene_assets.py -- [--out DIR] [--only NAME]
#
# Output (default public/assets/): scene-props.bin/json, in the layout of unit-props (with uv). The
# lettering and pictures (DECAL faces) come from one 1024 x 1024 atlas that cutscene.js paints; CELLS
# below is shared with it. Lights are LAMP faces (lamp 0 'ceiling', 1 'fridge', 2 'sign').
# Axes: x across the room, y into it (towards the bench, the table, the counter), z up; the export
# turns them to the game's (x, y up, z = -y). The set's origin is the middle of its floor.
#   court      14 x 18 m, 5 m high: bench, clerk, witness box, dock, counsel tables, gallery, the bar.
#   cell       4.2 x 5 m, 2.8 m high: a bolted table, two chairs, a barred door, a dark mirror.
#   sweetshop  the pavement and the shop, 7 x 9 m: counter, jars, a fridge, burglar bars, the sign.
#   office     a KSS office, 6 x 5 m: Mokoena's desk, the wall of cars that got away, a whiteboard, blinds.
#   chopshop   a car-theft crew's workshop, 10 x 8 m, open to its yard: a stripped car on stands, an
#              engine hoist, tyres, a bench, the plate rack and the price board.
#   tavern     the back room of a tavern, 5 x 5 m: a table with the ledger, beer crates, a fridge, a TV,
#              the curtain to the bar.
import os
import sys
import json
import math

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import neon_assets as na
from neon_assets import Prop, turn_z
import unit_assets as ua
from unit_assets import box, cyl, rod, ball, quad, TRIM, PAINT, GLASS, DECAL, LAMP

C = na.srgb
WOOD = C('#5b3a22')
WOOD_DARK = C('#3e2615')
WOOD_LIGHT = C('#8a5f3a')
PLASTER = C('#e4dccb')
CEILING = C('#ecebe6')
FLOOR_COURT = C('#6d5a49')
CARPET = C('#5a2a2e')
LEATHER = C('#2a1d1a')
GREY = C('#8b9095')
GREY_DARK = C('#4b5055')
GREY_WALL = C('#b9bcb4')
STEEL = C('#6b7177')
TILE = C('#c9c2b4')
TILE_DARK = C('#a49c8c')
GREEN_WALL = C('#5f8f6a')
PINK = C('#f08cb4')
WHITE = (1, 1, 1)
LAMPS = ['ceiling', 'fridge', 'sign']

# The atlas cutscene.js paints, 2048 x 2048 px. Pixel rects [x, y, w, h], y down.
CELLS = {
    'crest': [0, 0, 512, 512], 'clock': [512, 0, 256, 256], 'notice': [768, 0, 256, 256],
    'poster1': [512, 256, 256, 256], 'poster2': [768, 256, 256, 256],
    'sweets': [0, 512, 1024, 256], 'menu': [0, 768, 512, 256], 'room': [512, 768, 512, 128], 'warn': [512, 896, 512, 128],
    # The office.
    'kss': [1024, 0, 512, 512], 'wall': [1536, 0, 512, 512], 'board': [1024, 512, 1024, 512], 'door': [0, 1792, 512, 128],
    # The chop shop.
    'plates': [0, 1024, 1024, 256], 'parts': [0, 1280, 512, 512], 'nosmoke': [512, 1280, 512, 256], 'calendar': [512, 1536, 512, 512],
    # The tavern.
    'tv': [1024, 1024, 512, 288], 'lager': [1536, 1024, 256, 384], 'rules': [1024, 1344, 512, 128], 'ledger': [1024, 1536, 512, 384],
    'tavern': [1536, 1408, 512, 128],
}
ATLAS = 2048


def cell_uvs(name):
    x, y, w, h = CELLS[name]
    u0, u1 = x / ATLAS, (x + w) / ATLAS
    v0, v1 = 1 - (y + h) / ATLAS, 1 - y / ATLAS
    return [(u0, v0), (u1, v0), (u1, v1), (u0, v1)]


def decal(p, name, corners, outward):
    # Corners as the viewer in front sees them: bottom left, bottom right, top right, top left.
    quad(p, corners, WHITE, DECAL, cell_uvs(name), outward=outward)


def lamp_face(p, corners, lamp, outward, colour=(1, 1, 1)):
    quad(p, corners, colour, LAMP, [(LAMPS.index(lamp) + 0.5, 0.5)] * 4, outward=outward)


def panel(p, x0, x1, y0, y1, z0, z1, colour, kind=TRIM):
    box(p, (x1 - x0, y1 - y0, z1 - z0), ((x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2), colour, kind)


def chair(p, x, y, facing, colour=LEATHER, frame=STEEL):
    # facing: the way a person sitting looks, in degrees about z (0: +y).
    m = turn_z(facing)
    def at(dx, dy, dz):
        v = m @ na.Vector((dx, dy, dz))
        return (x + v.x, y + v.y, v.z)
    for dx in (-0.21, 0.21):
        for dy in (-0.2, 0.2):
            rod(p, at(dx, dy, 0), at(dx, dy, 0.44), 0.015, frame, sides=4)
    box(p, (0.48, 0.46, 0.07), at(0, 0, 0.47), colour, turn=m)
    box(p, (0.46, 0.06, 0.45), at(0, -0.24, 0.74), colour, turn=m)


def table(p, x, y, w, d, h, colour=WOOD, legs=WOOD_DARK):
    box(p, (w, d, 0.05), (x, y, h - 0.025), colour, bevel=0.01)
    for sx in (-1, 1):
        for sy in (-1, 1):
            box(p, (0.06, 0.06, h - 0.05), (x + sx * (w / 2 - 0.06), y + sy * (d / 2 - 0.06), (h - 0.05) / 2), legs)


def room(p, W, D, H, wall, floor, ceiling, skirting=None, open_front=False):
    # Floor, ceiling and walls facing in. W across (x), D deep (y).
    quad(p, [(-W / 2, -D / 2, 0), (W / 2, -D / 2, 0), (W / 2, D / 2, 0), (-W / 2, D / 2, 0)], floor, outward=(0, 0, 1))
    quad(p, [(-W / 2, -D / 2, H), (W / 2, -D / 2, H), (W / 2, D / 2, H), (-W / 2, D / 2, H)], ceiling, outward=(0, 0, -1))
    quad(p, [(-W / 2, D / 2, 0), (W / 2, D / 2, 0), (W / 2, D / 2, H), (-W / 2, D / 2, H)], wall, outward=(0, -1, 0))
    quad(p, [(-W / 2, -D / 2, 0), (-W / 2, D / 2, 0), (-W / 2, D / 2, H), (-W / 2, -D / 2, H)], wall, outward=(1, 0, 0))
    quad(p, [(W / 2, -D / 2, 0), (W / 2, D / 2, 0), (W / 2, D / 2, H), (W / 2, -D / 2, H)], wall, outward=(-1, 0, 0))
    if not open_front:
        quad(p, [(-W / 2, -D / 2, 0), (W / 2, -D / 2, 0), (W / 2, -D / 2, H), (-W / 2, -D / 2, H)], wall, outward=(0, 1, 0))
    if skirting:
        for (x0, y0, x1, y1) in ((-W / 2, D / 2 - 0.02, W / 2, D / 2), (-W / 2, -D / 2, -W / 2 + 0.02, D / 2), (W / 2 - 0.02, -D / 2, W / 2, D / 2)):
            panel(p, x0, x1, y0, y1, 0, 0.12, skirting)


def tube_light(p, x, y, z, length=1.25, along='x'):
    w, d = (length, 0.22) if along == 'x' else (0.22, length)
    box(p, (w + 0.04, d + 0.04, 0.06), (x, y, z + 0.03), C('#dcdcd6'))
    lamp_face(p, [(x - w / 2, y - d / 2, z - 0.001), (x + w / 2, y - d / 2, z - 0.001), (x + w / 2, y + d / 2, z - 0.001), (x - w / 2, y + d / 2, z - 0.001)], 'ceiling', (0, 0, -1))


# ---- the courtroom -----------------------------------------------------------------------------
def court():
    p = Prop('court', 'free')
    W, D, H = 14.0, 18.0, 5.0
    room(p, W, D, H, PLASTER, FLOOR_COURT, CEILING)
    # Wood panelling to 2.4 m round the room, with a rail on top.
    for (x0, x1, y0, y1) in ((-W / 2, W / 2, D / 2 - 0.05, D / 2), (-W / 2, -W / 2 + 0.05, -D / 2, D / 2), (W / 2 - 0.05, W / 2, -D / 2, D / 2), (-W / 2, W / 2, -D / 2, -D / 2 + 0.05)):
        panel(p, x0, x1, y0, y1, 0, 2.4, WOOD)
        panel(p, x0 - 0.01 if x0 == x1 else x0, x1, y0, y1, 2.38, 2.46, WOOD_DARK)
    # Vertical battens in the panelling of the back wall.
    for k in range(-6, 7):
        panel(p, k - 0.03, k + 0.03, D / 2 - 0.08, D / 2 - 0.05, 0, 2.4, WOOD_DARK)
    # Carpet runner down the aisle and in the well of the court.
    panel(p, -0.7, 0.7, -D / 2, -3.2, 0, 0.012, CARPET)
    panel(p, -5.2, 5.2, -3.0, 5.8, 0, 0.012, CARPET)
    # The bench: a raised platform with a tall front, and the magistrate's chair behind.
    panel(p, -4.5, 4.5, 6.6, D / 2, 0, 0.9, WOOD_DARK)
    panel(p, -4.0, 4.0, 6.6, 7.3, 0.9, 2.05, WOOD)
    panel(p, -4.1, 4.1, 6.5, 7.45, 2.05, 2.13, WOOD_DARK)
    for k in (-3, -1, 1, 3):
        panel(p, k - 0.9, k + 0.9, 6.57, 6.6, 1.05, 1.95, WOOD_LIGHT)
    box(p, (0.8, 0.12, 1.4), (0, 8.75, 0.9 + 0.7), LEATHER, bevel=0.04)
    box(p, (0.7, 0.6, 0.1), (0, 8.35, 0.9 + 0.5), LEATHER, bevel=0.03)
    # The crest on the wall above the bench, and the room's name over the door.
    decal(p, 'crest', [(-1.1, D / 2 - 0.09, 2.7), (1.1, D / 2 - 0.09, 2.7), (1.1, D / 2 - 0.09, 4.9), (-1.1, D / 2 - 0.09, 4.9)], (0, -1, 0))
    # The clerk's desk below the bench.
    panel(p, -2.4, 2.4, 5.2, 6.0, 0, 0.3, WOOD_DARK)
    panel(p, -2.2, 2.2, 5.2, 5.4, 0.3, 1.25, WOOD)
    box(p, (4.6, 0.6, 0.05), (0, 5.6, 1.05), WOOD_LIGHT)
    chair(p, -0.8, 5.75, 180)
    # A monitor and the recorder on the clerk's desk.
    box(p, (0.5, 0.05, 0.32), (-0.8, 5.75, 1.3), GREY_DARK)
    box(p, (0.32, 0.25, 0.1), (1.0, 5.7, 1.13), GREY_DARK)
    # The witness box on the right: raised, a rail round three sides.
    panel(p, 4.0, 5.6, 3.6, 5.0, 0, 0.4, WOOD_DARK)
    for (x0, x1, y0, y1) in ((4.0, 5.6, 3.6, 3.68), (4.0, 4.08, 3.6, 5.0), (5.52, 5.6, 3.6, 5.0)):
        panel(p, x0, x1, y0, y1, 0.4, 1.45, WOOD)
    panel(p, 3.95, 5.65, 3.55, 3.75, 1.45, 1.52, WOOD_DARK)
    # Counsel tables, chairs, files.
    for sx in (-1, 1):
        table(p, sx * 2.7, 2.2, 2.6, 0.9, 0.76)
        for dx in (-0.6, 0.6):
            chair(p, sx * 2.7 + dx, 1.4, 0)
        for k in range(3):
            box(p, (0.32, 0.24, 0.05 + 0.02 * k), (sx * 2.7 - 0.5 + 0.45 * k, 2.25, 0.76 + 0.03 + 0.01 * k), [C('#c9b48a'), C('#7a8fa6'), C('#d7d2c4')][k])
        # A lectern for whoever is speaking.
        box(p, (0.55, 0.45, 0.06), (sx * 1.2, 1.2, 1.12), WOOD_DARK, turn=na.Matrix.Rotation(math.radians(-14), 4, 'X'))
        box(p, (0.42, 0.34, 1.05), (sx * 1.2, 1.25, 0.52), WOOD)
    # The dock: a wooden enclosure with a rail, raised, at the left of the well.
    panel(p, -5.4, -3.2, -2.6, -0.6, 0, 0.3, WOOD_DARK)
    for (x0, x1, y0, y1) in ((-5.4, -3.2, -0.68, -0.6), (-5.4, -5.32, -2.6, -0.6), (-3.28, -3.2, -2.6, -0.6), (-5.4, -4.6, -2.6, -2.52)):
        panel(p, x0, x1, y0, y1, 0.3, 1.25, WOOD)
    for (a, b) in (((-5.4, -0.64), (-3.2, -0.64)), ((-5.36, -2.6), (-5.36, -0.6)), ((-3.24, -2.6), (-3.24, -0.6))):
        rod(p, (a[0], a[1], 1.3), (b[0], b[1], 1.3), 0.03, WOOD_DARK, sides=6)
    for x in (-5.0, -4.3, -3.6):
        rod(p, (x, -0.64, 1.25), (x, -0.64, 1.95), 0.012, STEEL, sides=4)
    rod(p, (-5.4, -0.64, 1.95), (-3.2, -0.64, 1.95), 0.015, STEEL, sides=4)
    # The bar between the well and the gallery, with a gate.
    for sx in (-1, 1):
        panel(p, sx * 0.75, sx * (W / 2 - 0.1), -3.25, -3.15, 0, 0.95, WOOD)
        panel(p, sx * 0.75, sx * (W / 2 - 0.1), -3.3, -3.1, 0.95, 1.02, WOOD_DARK)
    # The gallery: five rows of pews either side of the aisle.
    for r in range(5):
        y = -4.4 - r * 1.0
        for sx in (-1, 1):
            x0, x1 = sx * 0.85, sx * 6.4
            lo, hi = min(x0, x1), max(x0, x1)
            panel(p, lo, hi, y - 0.22, y + 0.22, 0.42, 0.48, WOOD_LIGHT)
            panel(p, lo, hi, y - 0.27, y - 0.22, 0.42, 0.95, WOOD)
            for x in (lo + 0.1, (lo + hi) / 2, hi - 0.1):
                panel(p, x - 0.04, x + 0.04, y - 0.2, y + 0.2, 0, 0.42, WOOD_DARK)
    # Windows with blinds on the left wall, the door at the back, the clock on the right.
    for y in (-5.5, -0.5, 4.5):
        quad(p, [(-W / 2 + 0.06, y - 1.1, 2.7), (-W / 2 + 0.06, y + 1.1, 2.7), (-W / 2 + 0.06, y + 1.1, 4.5), (-W / 2 + 0.06, y - 1.1, 4.5)], C('#cfe0ea'), LAMP, [(LAMPS.index('ceiling') + 0.5, 0.5)] * 4, outward=(1, 0, 0))
        for k in range(10):
            z = 2.75 + k * 0.18
            box(p, (0.03, 2.2, 0.05), (-W / 2 + 0.09, y, z), C('#e9e4d8'))
        panel(p, -W / 2 + 0.05, -W / 2 + 0.12, y - 1.2, y + 1.2, 2.62, 2.7, WOOD_DARK)
    for sx in (-1, 1):
        panel(p, sx * 0.05, sx * 1.0, -D / 2 + 0.05, -D / 2 + 0.1, 0, 2.3, WOOD_LIGHT)
        box(p, (0.04, 0.06, 0.3), (sx * 0.15, -D / 2 + 0.14, 1.05), STEEL)
    decal(p, 'room', [(0.9, -D / 2 + 0.07, 2.45), (-0.9, -D / 2 + 0.07, 2.45), (-0.9, -D / 2 + 0.07, 2.75), (0.9, -D / 2 + 0.07, 2.75)], (0, 1, 0))
    cyl(p, (W / 2 - 0.06, 2.0, 3.6), 0.3, 0.06, GREY_DARK, axis='x', sides=24)
    decal(p, 'clock', [(W / 2 - 0.1, 2.27, 3.33), (W / 2 - 0.1, 1.73, 3.33), (W / 2 - 0.1, 1.73, 3.87), (W / 2 - 0.1, 2.27, 3.87)], (-1, 0, 0))
    # Ceiling lights in two rows.
    for y in (-6, -2, 2, 6):
        for x in (-3.5, 3.5):
            tube_light(p, x, y, H - 0.02, 1.6, 'y')
    return p


# ---- the interview room ------------------------------------------------------------------------
def cell():
    p = Prop('cell', 'free')
    W, D, H = 4.2, 5.0, 2.8
    room(p, W, D, H, GREY_WALL, C('#7c7f80'), C('#d8d9d4'), skirting=GREY_DARK)
    # A dado line of darker paint to 1.1 m.
    for (x0, x1, y0, y1) in ((-W / 2, W / 2, D / 2 - 0.012, D / 2 - 0.01), (-W / 2 + 0.01, -W / 2 + 0.012, -D / 2, D / 2), (W / 2 - 0.012, W / 2 - 0.01, -D / 2, D / 2), (-W / 2, W / 2, -D / 2 + 0.01, -D / 2 + 0.012)):
        panel(p, x0, x1, y0, y1, 0, 1.1, C('#7d8a86'))
    # The table bolted to the floor, two steel chairs, a ring on the table.
    table(p, 0, 0.2, 1.4, 0.8, 0.74, C('#9da3a6'), STEEL)
    chair(p, 0, -0.55, 0, C('#3a4046'))
    chair(p, 0, 0.95, 180, C('#3a4046'))
    cyl(p, (0.35, 0.2, 0.78), 0.05, 0.02, STEEL, axis='z', sides=10)
    box(p, (0.3, 0.22, 0.02), (-0.3, 0.35, 0.75), C('#e8e3d2'))
    # The barred door in the near wall, on the right.
    for k in range(9):
        x = 0.9 + k * 0.12
        rod(p, (x, -D / 2 + 0.1, 0), (x, -D / 2 + 0.1, 2.1), 0.012, STEEL, sides=6)
    for z in (0.05, 1.05, 2.1):
        rod(p, (0.85, -D / 2 + 0.1, z), (1.95, -D / 2 + 0.1, z), 0.02, STEEL, sides=6)
    panel(p, 0.8, 2.0, -D / 2 + 0.02, -D / 2 + 0.06, 2.1, 2.2, STEEL)
    # A dark mirror along the left wall, a camera in the corner, the notice by the door.
    quad(p, [(-W / 2 + 0.02, -1.0, 1.0), (-W / 2 + 0.02, 1.3, 1.0), (-W / 2 + 0.02, 1.3, 2.1), (-W / 2 + 0.02, -1.0, 2.1)], C('#1d2428'), GLASS, outward=(1, 0, 0))
    panel(p, -W / 2, -W / 2 + 0.05, -1.05, 1.35, 0.95, 1.0, GREY_DARK)
    panel(p, -W / 2, -W / 2 + 0.05, -1.05, 1.35, 2.1, 2.15, GREY_DARK)
    box(p, (0.14, 0.2, 0.12), (W / 2 - 0.15, D / 2 - 0.15, H - 0.2), C('#e5e5e0'))
    cyl(p, (W / 2 - 0.2, D / 2 - 0.26, H - 0.22), 0.035, 0.06, C('#121212'), axis='y', sides=10)
    decal(p, 'notice', [(-0.5, D / 2 - 0.012, 1.4), (0.5, D / 2 - 0.012, 1.4), (0.5, D / 2 - 0.012, 2.4), (-0.5, D / 2 - 0.012, 2.4)], (0, -1, 0))
    tube_light(p, 0, 0.2, H - 0.01, 1.25, 'x')
    return p


# ---- the sweet shop ----------------------------------------------------------------------------
def sweetshop():
    p = Prop('sweetshop', 'free')
    # Pavement and kerb in front (y < -2), the shop behind (y -2 .. 4), a back room door at the back.
    W, D, H = 7.0, 6.0, 3.0
    y0 = -2.0
    quad(p, [(-6, -6, 0), (6, -6, 0), (6, y0, 0), (-6, y0, 0)], C('#9c958b'), outward=(0, 0, 1))
    panel(p, -6, 6, -6.2, -6.0, -0.15, 0.0, C('#b8b2a6'))
    for k in range(-5, 6):
        panel(p, k * 1.0 - 0.01, k * 1.0 + 0.01, -6.0, y0, 0, 0.004, C('#857f75'))
    # The shop: tiled floor, green walls, open front behind the burglar bars.
    quad(p, [(-W / 2, y0, 0.12), (W / 2, y0, 0.12), (W / 2, y0 + D, 0.12), (-W / 2, y0 + D, 0.12)], TILE, outward=(0, 0, 1))
    panel(p, -W / 2, W / 2, y0, y0 + 0.4, 0, 0.12, C('#a39a8c'))
    for i in range(7):
        for j in range(6):
            if (i + j) % 2:
                panel(p, -W / 2 + i * 1.0, -W / 2 + i * 1.0 + 1.0, y0 + j * 1.0, y0 + j * 1.0 + 1.0, 0.12, 0.125, TILE_DARK)
    for (a, b, out) in (((-W / 2, y0 + D), (W / 2, y0 + D), (0, -1, 0)), ((-W / 2, y0), (-W / 2, y0 + D), (1, 0, 0)), ((W / 2, y0), (W / 2, y0 + D), (-1, 0, 0))):
        quad(p, [(a[0], a[1], 0.12), (b[0], b[1], 0.12), (b[0], b[1], H), (a[0], a[1], H)], GREEN_WALL, outward=out)
    quad(p, [(-W / 2, y0, H), (W / 2, y0, H), (W / 2, y0 + D, H), (-W / 2, y0 + D, H)], C('#ece9df'), outward=(0, 0, -1))
    # The front wall above the opening, the facade either side, and the sign.
    quad(p, [(-W / 2, y0, 2.4), (W / 2, y0, 2.4), (W / 2, y0, 4.2), (-W / 2, y0, 4.2)], C('#f2e9d8'), outward=(0, -1, 0))
    for sx in (-1, 1):
        quad(p, [(sx * W / 2, y0, 0), (sx * (W / 2 + 2.5), y0, 0), (sx * (W / 2 + 2.5), y0, 4.2), (sx * W / 2, y0, 4.2)], C('#d9cfbb'), outward=(0, -1, 0))
    decal(p, 'sweets', [(-3.2, y0 - 0.02, 2.6), (3.2, y0 - 0.02, 2.6), (3.2, y0 - 0.02, 4.0), (-3.2, y0 - 0.02, 4.0)], (0, -1, 0))
    decal(p, 'poster1', [(-5.6, y0 - 0.02, 0.9), (-4.4, y0 - 0.02, 0.9), (-4.4, y0 - 0.02, 2.1), (-5.6, y0 - 0.02, 2.1)], (0, -1, 0))
    decal(p, 'poster2', [(4.4, y0 - 0.02, 0.9), (5.6, y0 - 0.02, 0.9), (5.6, y0 - 0.02, 2.1), (4.4, y0 - 0.02, 2.1)], (0, -1, 0))
    # Burglar bars across the opening, the gate standing open on the left.
    for k in range(25):
        x = -1.0 + k * 0.18
        rod(p, (x, y0 - 0.05, 0.12), (x, y0 - 0.05, 2.4), 0.012, C('#2b2e31'), sides=4)
    for z in (0.15, 1.2, 2.35):
        rod(p, (-1.0, y0 - 0.05, z), (W / 2, y0 - 0.05, z), 0.015, C('#2b2e31'), sides=4)
    for k in range(7):
        rod(p, (-W / 2 - 0.05 - k * 0.0, y0 - 0.05 - k * 0.18, 0.12), (-W / 2 - 0.05, y0 - 0.05 - k * 0.18, 2.3), 0.012, C('#2b2e31'), sides=4)
    # The counter with a glass front, the till and a rack of chips.
    panel(p, -2.4, 2.4, 0.4, 1.0, 0.12, 1.05, C('#d8c7a1'))
    quad(p, [(-2.3, 0.39, 0.4), (2.3, 0.39, 0.4), (2.3, 0.39, 1.0), (-2.3, 0.39, 1.0)], C('#bcd8de'), GLASS, outward=(0, -1, 0))
    box(p, (4.9, 0.7, 0.05), (0, 0.7, 1.08), C('#efefe9'))
    box(p, (0.38, 0.32, 0.2), (1.6, 0.75, 1.2), GREY_DARK)
    for i, col in enumerate(['#ff5fa2', '#53c7f0', '#ffd23f', '#7cd35a', '#ff7b2e', '#a874ff']):
        for k in range(4):
            box(p, (0.32, 0.06, 0.04), (-2.0 + i * 0.42, 0.5, 0.55 + k * 0.11), C(col))
    # Shelves of jars behind the counter.
    for k in range(4):
        z = 0.9 + k * 0.45
        panel(p, -3.2, 3.2, y0 + D - 0.4, y0 + D - 0.05, z, z + 0.03, WOOD_LIGHT)
        for i in range(14):
            x = -3.0 + i * 0.45
            col = ['#ff5fa2', '#53c7f0', '#ffd23f', '#7cd35a', '#ff7b2e', '#a874ff', '#e8e3d2'][(i + k * 3) % 7]
            # The jar is drawn as its sweets seen through the glass: the colour, paler where the glass is empty.
            full, empty = C(col), tuple(0.55 * c + 0.45 * 0.85 for c in C(col))
            cyl(p, (x, y0 + D - 0.22, z + 0.03 + 0.1), 0.09, 0.2, full, GLASS, axis='z', sides=10)
            cyl(p, (x, y0 + D - 0.22, z + 0.03 + 0.235), 0.09, 0.07, empty, GLASS, axis='z', sides=10)
            cyl(p, (x, y0 + D - 0.22, z + 0.03 + 0.3), 0.07, 0.04, C('#d0322c'), axis='z', sides=10)
    # The fridge on the right wall: a lit glass door, bottles.
    panel(p, W / 2 - 0.8, W / 2 - 0.05, 1.3, 2.3, 0.12, 2.2, C('#e8e8e4'))
    lamp_face(p, [(W / 2 - 0.81, 1.35, 0.3), (W / 2 - 0.81, 2.25, 0.3), (W / 2 - 0.81, 2.25, 2.0), (W / 2 - 0.81, 1.35, 2.0)], 'fridge', (-1, 0, 0), C('#eaf6ff'))
    for k in range(4):
        for i in range(5):
            cyl(p, (W / 2 - 0.83, 1.42 + i * 0.18, 0.42 + k * 0.4), 0.035, 0.26, C(['#e0582c', '#2f9e44', '#f2c21b', '#7a1f24', '#2f6fd1'][i]), axis='z', sides=8)
    # The bead curtain to the back room.
    for k in range(14):
        x = -2.9 + k * 0.06
        rod(p, (x, y0 + D - 0.06, 0.2), (x, y0 + D - 0.06, 2.1), 0.006, C(['#ff5fa2', '#ffd23f', '#53c7f0'][k % 3]), sides=3)
    panel(p, -3.0, -2.0, y0 + D - 0.05, y0 + D - 0.02, 0.12, 2.15, C('#1d1d1d'))
    decal(p, 'menu', [(-1.0, y0 + D - 0.03, 2.35), (1.0, y0 + D - 0.03, 2.35), (1.0, y0 + D - 0.03, 2.85), (-1.0, y0 + D - 0.03, 2.85)], (0, -1, 0))
    decal(p, 'warn', [(2.2, y0 + D - 0.03, 2.35), (3.2, y0 + D - 0.03, 2.35), (3.2, y0 + D - 0.03, 2.6), (2.2, y0 + D - 0.03, 2.6)], (0, -1, 0))
    # A street light pole and a bin on the pavement, a tube light in the shop and the sign's lamp.
    rod(p, (-5.2, -5.6, 0), (-5.2, -5.6, 5.5), 0.07, GREY_DARK, sides=8)
    box(p, (0.5, 0.25, 0.14), (-5.0, -5.6, 5.5), GREY_DARK)
    lamp_face(p, [(-5.2, -5.7, 5.42), (-4.8, -5.7, 5.42), (-4.8, -5.5, 5.42), (-5.2, -5.5, 5.42)], 'sign', (0, 0, -1), C('#ffd9a0'))
    cyl(p, (4.6, -5.4, 0.45), 0.28, 0.9, C('#2f6b3a'), axis='z', sides=12)
    tube_light(p, 0, 1.0, H - 0.01, 1.6, 'x')
    tube_light(p, 0, 3.0, H - 0.01, 1.6, 'x')
    for x in (-2.6, 2.6):
        box(p, (0.3, 0.12, 0.08), (x, y0 - 0.2, 4.15), GREY_DARK)
        lamp_face(p, [(x - 0.13, y0 - 0.27, 4.1), (x + 0.13, y0 - 0.27, 4.1), (x + 0.13, y0 - 0.13, 4.1), (x - 0.13, y0 - 0.13, 4.1)], 'sign', (0, 0, -1), C('#fff1d0'))
    return p


# ---- the KSS office ------------------------------------------------------------------------------
def office():
    p = Prop('office', 'free')
    W, D, H = 6.0, 5.0, 2.9
    room(p, W, D, H, C('#c3ccd2'), C('#4a5058'), C('#e6e7e3'), skirting=GREY_DARK)
    # Carpet tiles, a shade apart.
    for i in range(6):
        for j in range(5):
            if (i + j) % 2:
                panel(p, -W / 2 + i, -W / 2 + i + 1, -D / 2 + j, -D / 2 + j + 1, 0, 0.003, C('#434951'))
    # The desk, its modesty panel, and what is on it.
    table(p, 0, 0.9, 1.8, 0.85, 0.76, C('#6b5440'), C('#3e3024'))
    panel(p, -0.86, 0.86, 0.47, 0.5, 0.1, 0.74, C('#5a4636'))
    for sx in (-1, 1):
        panel(p, sx * 0.86 - 0.02, sx * 0.86 + 0.02, 0.5, 1.3, 0.1, 0.74, C('#5a4636'))
    chair(p, 0, 1.6, 180, C('#22262c'), GREY_DARK)
    chair(p, 0, 0.05, 0, C('#3a4046'))
    chair(p, 0.95, 0.15, -18, C('#3a4046'))
    box(p, (0.34, 0.24, 0.02), (0.45, 1.0, 0.77), C('#2a2d31'))                     # laptop base
    box(p, (0.34, 0.02, 0.22), (0.45, 1.13, 0.88), C('#2a2d31'), turn=na.Matrix.Rotation(math.radians(-12), 4, 'X'))
    quad(p, [(0.29, 1.115, 0.79), (0.61, 1.115, 0.79), (0.61, 1.135, 0.98), (0.29, 1.135, 0.98)], C('#7fa6c9'), GLASS, outward=(0, -1, 0))
    for k, col in enumerate(['#d8c79a', '#c96a2a', '#d8c79a', '#2f6fd1']):
        box(p, (0.3, 0.23, 0.025), (-0.5 + k * 0.01, 1.0 - k * 0.01, 0.775 + k * 0.026), C(col))
    cyl(p, (-0.15, 0.75, 0.82), 0.04, 0.1, C('#f2f2ee'), axis='z', sides=10)
    box(p, (0.16, 0.2, 0.06), (0.75, 0.7, 0.79), C('#1d1f22'))                       # desk phone
    box(p, (0.07, 0.05, 0.17), (-0.75, 1.15, 0.845), C('#1d1f22'))                   # radio on its charger
    rod(p, (-0.73, 1.15, 0.93), (-0.73, 1.15, 1.08), 0.006, C('#1d1f22'), sides=4)
    # The nameplate faces the visitor's chair.
    box(p, (0.46, 0.03, 0.12), (0, 0.5, 0.82), C('#1a1a1a'))
    decal(p, 'door', [(-0.21, 0.484, 0.77), (0.21, 0.484, 0.77), (0.21, 0.484, 0.875), (-0.21, 0.484, 0.875)], (0, -1, 0))
    # Back wall: the crest, a clock, the window with its blinds and frame.
    decal(p, 'kss', [(-1.55, D / 2 - 0.012, 1.45), (-0.85, D / 2 - 0.012, 1.45), (-0.85, D / 2 - 0.012, 2.15), (-1.55, D / 2 - 0.012, 2.15)], (0, -1, 0))
    decal(p, 'clock', [(-2.55, D / 2 - 0.012, 2.15), (-2.15, D / 2 - 0.012, 2.15), (-2.15, D / 2 - 0.012, 2.55), (-2.55, D / 2 - 0.012, 2.55)], (0, -1, 0))
    lamp_face(p, [(0.6, D / 2 - 0.02, 0.95), (2.4, D / 2 - 0.02, 0.95), (2.4, D / 2 - 0.02, 2.25), (0.6, D / 2 - 0.02, 2.25)], 'sign', (0, -1, 0), C('#dfeefa'))
    for z in (0.92, 2.28):
        panel(p, 0.55, 2.45, D / 2 - 0.08, D / 2, z - 0.03, z + 0.03, C('#d9d9d4'))
    for x in (0.57, 1.5, 2.43):
        panel(p, x - 0.03, x + 0.03, D / 2 - 0.08, D / 2, 0.92, 2.28, C('#d9d9d4'))
    for k in range(15):
        z = 1.0 + k * 0.085
        box(p, (1.86, 0.035, 0.012), (1.5, D / 2 - 0.1, z), C('#eeeeea'), turn=na.Matrix.Rotation(math.radians(55), 4, 'X'))
    # Left wall: the wall of cars that got away, on cork in a frame.
    x0 = -W / 2 + 0.012
    panel(p, -W / 2, -W / 2 + 0.03, -0.72, 1.12, 0.66, 2.44, C('#5a4636'))
    decal(p, 'wall', [(x0 + 0.03, -0.62, 0.76), (x0 + 0.03, 1.02, 0.76), (x0 + 0.03, 1.02, 2.34), (x0 + 0.03, -0.62, 2.34)], (1, 0, 0))
    # Right wall: the whiteboard with its tray.
    x1 = W / 2 - 0.012
    panel(p, W / 2 - 0.03, W / 2, -0.96, 1.56, 0.86, 2.14, C('#b8bcc0'))
    decal(p, 'board', [(x1 - 0.03, 1.5, 0.9), (x1 - 0.03, -0.9, 0.9), (x1 - 0.03, -0.9, 2.1), (x1 - 0.03, 1.5, 2.1)], (-1, 0, 0))
    box(p, (0.08, 2.3, 0.03), (W / 2 - 0.06, 0.3, 0.86), C('#9ea3a8'))
    for k, col in enumerate(['#1d4fd1', '#d9342b', '#1d1d1d']):
        cyl(p, (W / 2 - 0.06, 0.9 + k * 0.16, 0.885), 0.009, 0.13, C(col), axis='y', sides=6)
    # Filing cabinets, a coat stand, a plant, a water cooler, the door.
    for k in range(2):
        x = -2.6 + k * 0.5
        panel(p, x - 0.23, x + 0.23, D / 2 - 0.62, D / 2 - 0.02, 0, 1.32, C('#8d949a'))
        for z in (0.32, 0.64, 0.96, 1.28):
            panel(p, x - 0.2, x + 0.2, D / 2 - 0.64, D / 2 - 0.62, z - 0.29, z - 0.03, C('#9aa1a7'))
            box(p, (0.12, 0.02, 0.025), (x, D / 2 - 0.65, z - 0.08), C('#5b6066'))
    rod(p, (-2.6, -1.9, 0), (-2.6, -1.9, 1.8), 0.02, C('#3e3024'))
    for a in range(4):
        ang = a * math.pi / 2
        rod(p, (-2.6, -1.9, 1.7), (-2.6 + math.cos(ang) * 0.18, -1.9 + math.sin(ang) * 0.18, 1.76), 0.01, C('#3e3024'), sides=4)
        rod(p, (-2.6, -1.9, 0.02), (-2.6 + math.cos(ang) * 0.25, -1.9 + math.sin(ang) * 0.25, 0.0), 0.012, C('#3e3024'), sides=4)
    box(p, (0.5, 0.06, 0.95), (-2.45, -1.95, 1.2), C('#1f3557'), turn=turn_z(20))  # a KSS jacket on the stand
    cyl(p, (2.6, 2.15, 0.2), 0.17, 0.4, C('#7a4a2a'), axis='z', sides=12, r2=0.13)
    for k in range(7):
        a = k * 0.9
        ball(p, (2.6 + math.cos(a) * 0.12, 2.15 + math.sin(a) * 0.12, 0.55 + (k % 3) * 0.16), 0.13, C(['#3f6b3a', '#4d7d42', '#335c31'][k % 3]), segs=8, rings=6)
    box(p, (0.32, 0.32, 0.95), (2.7, -1.0, 0.475), C('#e4e6e8'))
    cyl(p, (2.7, -1.0, 1.15), 0.13, 0.4, C('#9ec9e8'), GLASS, axis='z', sides=12)
    panel(p, -2.3, -1.3, -D / 2, -D / 2 + 0.05, 0, 2.1, C('#6b5440'))
    cyl(p, (-1.4, -D / 2 + 0.08, 1.0), 0.02, 0.1, C('#c9c9c4'), axis='y', sides=8)
    tube_light(p, -0.8, 0.4, H - 0.01, 1.25, 'y')
    tube_light(p, 1.4, 0.4, H - 0.01, 1.25, 'y')
    return p


# ---- the chop shop ------------------------------------------------------------------------------
def chopshop():
    p = Prop('chopshop', 'free')
    W, D, H = 10.0, 8.0, 4.5
    iron, iron_dark = C('#8a8f93'), C('#6f757a')
    # Floor and its oil stains; the yard outside, a palisade fence and a street light at its gate.
    quad(p, [(-W / 2, -D / 2, 0), (W / 2, -D / 2, 0), (W / 2, D / 2, 0), (-W / 2, D / 2, 0)], C('#6e6a64'), outward=(0, 0, 1))
    for (x, y, r) in ((-1.4, 0.6, 1.1), (-1.9, 1.6, 0.6), (2.4, 2.0, 0.5), (3.9, -0.4, 0.4), (0.4, -2.6, 0.7)):
        cyl(p, (x, y, 0.002), r, 0.002, C('#4e4b47'), axis='z', sides=14)
    quad(p, [(-8, -10, 0), (8, -10, 0), (8, -D / 2, 0), (-8, -D / 2, 0)], C('#5c5246'), outward=(0, 0, 1))
    for k in range(-26, 27):
        x = k * 0.3
        rod(p, (x, -9.6, 0), (x, -9.6, 2.2), 0.018, C('#3b3f44'), sides=4)
    for z in (0.3, 1.9):
        rod(p, (-8, -9.6, z), (8, -9.6, z), 0.02, C('#3b3f44'), sides=4)
    rod(p, (5.6, -9.0, 0), (5.6, -9.0, 6.0), 0.07, GREY_DARK, sides=8)
    box(p, (0.5, 0.25, 0.14), (5.4, -9.0, 6.0), GREY_DARK)
    lamp_face(p, [(5.2, -9.1, 5.92), (5.6, -9.1, 5.92), (5.6, -8.9, 5.92), (5.2, -8.9, 5.92)], 'sign', (0, 0, -1), C('#ffcf8a'))
    # Corrugated walls: ribs on the back, alternate strips on the sides; the roof and its trusses.
    quad(p, [(-W / 2, D / 2, 0), (W / 2, D / 2, 0), (W / 2, D / 2, H), (-W / 2, D / 2, H)], iron, outward=(0, -1, 0))
    for k in range(66):
        x = -W / 2 + 0.075 + k * 0.15
        panel(p, x - 0.025, x + 0.025, D / 2 - 0.03, D / 2, 0, H, iron_dark)
    for sx in (-1, 1):
        quad(p, [(sx * W / 2, -D / 2, 0), (sx * W / 2, D / 2, 0), (sx * W / 2, D / 2, H), (sx * W / 2, -D / 2, H)], iron, outward=(-sx, 0, 0))
        for k in range(53):
            y = -D / 2 + 0.075 + k * 0.15
            quad(p, [(sx * (W / 2 - 0.01), y - 0.025, 0), (sx * (W / 2 - 0.01), y + 0.025, 0), (sx * (W / 2 - 0.01), y + 0.025, H), (sx * (W / 2 - 0.01), y - 0.025, H)], iron_dark, outward=(-sx, 0, 0))
    quad(p, [(-W / 2, -D / 2, H), (W / 2, -D / 2, H), (W / 2, D / 2, H), (-W / 2, D / 2, H)], C('#7b8085'), outward=(0, 0, -1))
    for y in (-2.5, 0, 2.5):
        rod(p, (-W / 2, y, H - 0.35), (W / 2, y, H - 0.35), 0.05, C('#4c3a2c'), sides=6)
        for k in range(-4, 5):
            rod(p, (k * 1.1, y, H - 0.35), (k * 1.1 + 0.55, y, H - 0.02), 0.025, C('#4c3a2c'), sides=4)
    # The front: walls either side of the roller door, rolled up into its drum.
    for sx in (-1, 1):
        quad(p, [(sx * W / 2, -D / 2, 0), (sx * 4.1, -D / 2, 0), (sx * 4.1, -D / 2, H), (sx * W / 2, -D / 2, H)], iron, outward=(0, -1, 0))
    quad(p, [(-4.1, -D / 2, 3.6), (4.1, -D / 2, 3.6), (4.1, -D / 2, H), (-4.1, -D / 2, H)], iron, outward=(0, -1, 0))
    cyl(p, (0, -D / 2 + 0.25, 3.85), 0.26, 8.2, C('#9a9fa3'), axis='x', sides=14)
    for sx in (-1, 1):
        panel(p, sx * 4.1 - 0.06, sx * 4.1 + 0.06, -D / 2, -D / 2 + 0.12, 0, 3.6, GREY_DARK)
    # The car on its stands: a hatchback with no doors, no wheels and its bonnet up.
    cx, cy = -1.5, 0.6
    body, primer, dark = C('#4d6a85'), C('#9a9c96'), C('#151719')
    box(p, (1.7, 3.9, 0.56), (cx, cy, 0.8), body, PAINT, bevel=0.06)
    box(p, (1.55, 1.9, 0.5), (cx, cy - 0.15, 1.33), body, PAINT, bevel=0.08)
    for sx in (-1, 1):
        quad(p, [(cx + sx * 0.86, cy - 1.05, 0.58), (cx + sx * 0.86, cy + 0.65, 0.58), (cx + sx * 0.86, cy + 0.65, 1.5), (cx + sx * 0.86, cy - 1.05, 1.5)], dark, outward=(sx, 0, 0))
        panel(p, cx + sx * 0.86 - 0.01, cx + sx * 0.86 + 0.01, cy + 0.66, cy + 1.6, 0.6, 1.0, primer)
        for wy in (-1.25, 1.25):
            cyl(p, (cx + sx * 0.8, cy + wy, 0.62), 0.33, 0.2, dark, axis='x', sides=14)
            rod(p, (cx + sx * 0.6, cy + wy, 0.0), (cx + sx * 0.6, cy + wy, 0.52), 0.035, C('#b23a2a'), sides=6)
            for dx, dy in ((-0.15, -0.12), (0.15, -0.12), (0, 0.15)):
                rod(p, (cx + sx * 0.6, cy + wy, 0.25), (cx + sx * 0.6 + dx, cy + wy + dy, 0.0), 0.018, C('#b23a2a'), sides=4)
    quad(p, [(cx - 0.7, cy - 0.15 - 0.92, 1.12), (cx + 0.7, cy - 0.15 - 0.92, 1.12), (cx + 0.7, cy - 0.15 - 0.92, 1.52), (cx - 0.7, cy - 0.15 - 0.92, 1.52)], C('#40505c'), GLASS, outward=(0, -1, 0))
    box(p, (1.6, 1.0, 0.04), (cx, cy + 2.1, 1.55), body, PAINT, turn=na.Matrix.Rotation(math.radians(60), 4, 'X'))
    box(p, (0.7, 0.6, 0.4), (cx, cy + 1.45, 0.95), C('#2e3236'))
    # The inspection lamp hung on the bonnet.
    box(p, (0.1, 0.1, 0.22), (cx + 0.4, cy + 1.75, 1.6), C('#e2b33a'))
    lamp_face(p, [(cx + 0.35, cy + 1.69, 1.52), (cx + 0.45, cy + 1.69, 1.52), (cx + 0.45, cy + 1.69, 1.68), (cx + 0.35, cy + 1.69, 1.68)], 'sign', (0, -1, 0), C('#fff2c8'))
    # Its doors against the left wall, its seats on the floor.
    for k in range(2):
        box(p, (0.06, 1.05, 0.95), (-W / 2 + 0.25 + k * 0.12, 1.4 + k * 1.2, 0.5), body if k else primer, PAINT, turn=na.Matrix.Rotation(math.radians(-14), 4, 'Y'))
    for k in range(2):
        box(p, (0.5, 0.5, 0.12), (-3.6 + k * 0.6, -2.0, 0.06), C('#2a2a2a'))
        box(p, (0.5, 0.12, 0.55), (-3.6 + k * 0.6, -1.78, 0.35), C('#2a2a2a'), turn=na.Matrix.Rotation(math.radians(-15), 4, 'X'))
    # The engine hoist and an engine on its chain.
    hx, hy = 2.4, 2.4
    for sx in (-1, 1):
        rod(p, (hx + sx * 0.45, hy - 0.6, 0.05), (hx + sx * 0.45, hy + 0.7, 0.05), 0.04, C('#c23b3b'), sides=6)
    rod(p, (hx, hy + 0.6, 0.05), (hx, hy + 0.6, 2.0), 0.05, C('#c23b3b'), sides=6)
    rod(p, (hx, hy + 0.6, 1.95), (hx, hy - 0.7, 2.35), 0.045, C('#c23b3b'), sides=6)
    rod(p, (hx, hy - 0.7, 2.35), (hx, hy - 0.7, 1.55), 0.008, C('#2b2b2b'), sides=4)
    box(p, (0.55, 0.65, 0.5), (hx, hy - 0.7, 1.28), C('#3a3d40'), bevel=0.03)
    cyl(p, (hx + 0.3, hy - 0.7, 1.3), 0.12, 0.06, C('#5a5e62'), axis='x', sides=12)
    # Tyre stacks, oil drums, a compressor.
    for (tx, ty, n) in ((3.9, -2.6, 4), (3.2, -3.2, 3), (4.3, -1.6, 5)):
        for k in range(n):
            cyl(p, (tx, ty, 0.11 + k * 0.22), 0.33, 0.21, C('#1c1d1f'), axis='z', sides=16)
            cyl(p, (tx, ty, 0.11 + k * 0.22), 0.2, 0.215, C('#111213'), axis='z', sides=12)
    for (dx, dy, col) in ((-4.3, 3.3, '#2f6b9a'), (-3.6, 3.4, '#8a2f2a')):
        cyl(p, (dx, dy, 0.44), 0.29, 0.88, C(col), axis='z', sides=14)
    cyl(p, (-4.3, -3.2, 0.35), 0.25, 0.9, C('#c23b3b'), axis='x', sides=12)
    box(p, (0.3, 0.3, 0.35), (-4.3, -3.2, 0.78), C('#2a2d31'))
    # The workbench on the right wall: a vice, tools, the price board above, a calendar.
    bx = W / 2 - 0.4
    box(p, (0.7, 3.0, 0.06), (bx, 0.4, 0.9), C('#7a5a3a'))
    for by in (-1.0, 0.4, 1.8):
        panel(p, bx - 0.32, bx + 0.32, by - 0.03, by + 0.03, 0, 0.87, GREY_DARK)
    box(p, (0.16, 0.22, 0.14), (bx - 0.15, -0.6, 1.0), C('#2f6b9a'))
    for k in range(5):
        box(p, (0.04, 0.3, 0.02), (bx + 0.05 - k * 0.07, 0.6 + k * 0.12, 0.94), C(['#c23b3b', '#e2b33a', '#5a5e62', '#2f6b9a', '#5a5e62'][k]))
    for k in range(6):
        box(p, (0.02, 0.33, 0.11), (bx + 0.1, 1.3 + (k % 3) * 0.12, 0.98 + (k // 3) * 0.12), C('#f2d34a' if k % 2 else '#f4f4f0'))
    xw = W / 2 - 0.012
    decal(p, 'parts', [(xw - 0.04, 1.3, 1.5), (xw - 0.04, 0.1, 1.5), (xw - 0.04, 0.1, 2.7), (xw - 0.04, 1.3, 2.7)], (-1, 0, 0))
    panel(p, W / 2 - 0.035, W / 2, 0.05, 1.35, 1.45, 2.75, C('#3e3024'))
    decal(p, 'calendar', [(xw - 0.04, -0.4, 1.6), (xw - 0.04, -1.0, 1.6), (xw - 0.04, -1.0, 2.2), (xw - 0.04, -0.4, 2.2)], (-1, 0, 0))
    # Back wall: the plate rack, the plate press under it, the rules.
    yb = D / 2 - 0.035
    panel(p, -0.05, 2.45, yb - 0.02, yb, 1.62, 2.38, C('#3e3024'))
    decal(p, 'plates', [(0.0, yb - 0.025, 1.7), (2.4, yb - 0.025, 1.7), (2.4, yb - 0.025, 2.3), (0.0, yb - 0.025, 2.3)], (0, -1, 0))
    box(p, (0.8, 0.5, 0.9), (1.2, yb - 0.3, 0.45), C('#4b5055'))
    box(p, (0.5, 0.4, 0.35), (1.2, yb - 0.3, 1.1), C('#2f6b9a'))
    rod(p, (1.2, yb - 0.3, 1.28), (1.2, yb - 0.3, 1.5), 0.03, STEEL, sides=6)
    rod(p, (0.95, yb - 0.3, 1.5), (1.45, yb - 0.3, 1.5), 0.02, STEEL, sides=6)
    decal(p, 'nosmoke', [(-3.0, yb - 0.025, 1.8), (-1.8, yb - 0.025, 1.8), (-1.8, yb - 0.025, 2.4), (-3.0, yb - 0.025, 2.4)], (0, -1, 0))
    # Hanging tubes.
    for (x, y) in ((-1.5, -1.2), (-1.5, 2.0), (2.6, 0.4)):
        rod(p, (x - 0.5, y, H - 0.35), (x - 0.5, y, 3.2), 0.006, C('#2b2b2b'), sides=3)
        rod(p, (x + 0.5, y, H - 0.35), (x + 0.5, y, 3.2), 0.006, C('#2b2b2b'), sides=3)
        tube_light(p, x, y, 3.2, 1.25, 'x')
    return p


# ---- the tavern's back room ---------------------------------------------------------------------
def tavern():
    p = Prop('tavern', 'free')
    W, D, H = 5.0, 5.0, 2.7
    room(p, W, D, H, C('#d8c9a8'), C('#6b3b2e'), C('#2a2522'), skirting=C('#3a1a1c'))
    # A maroon dado to 1 m on the three walls the camera sees.
    for (x0, x1, y0, y1) in ((-W / 2, W / 2, D / 2 - 0.012, D / 2 - 0.006), (-W / 2 + 0.006, -W / 2 + 0.012, -D / 2, D / 2), (W / 2 - 0.012, W / 2 - 0.006, -D / 2, D / 2)):
        panel(p, x0, x1, y0, y1, 0, 1.0, C('#5a1f24'))
    for (x0, x1, y0, y1) in ((-W / 2, W / 2, D / 2 - 0.03, D / 2), (-W / 2, -W / 2 + 0.03, -D / 2, D / 2), (W / 2 - 0.03, W / 2, -D / 2, D / 2)):
        panel(p, x0, x1, y0, y1, 0.98, 1.03, C('#3a1a1c'))
    # The table, its chairs, and what is on it: the ledger, cash, a calculator, glasses, a quart.
    table(p, 0, 0.3, 1.2, 1.2, 0.75, C('#4a2e1c'), C('#2e1c12'))
    chair(p, 0, 1.0, 180, C('#6b4a2e'), C('#3e2a1a'))
    chair(p, 0, -0.4, 0, C('#6b4a2e'), C('#3e2a1a'))
    chair(p, -0.85, 0.35, 75, C('#6b4a2e'), C('#3e2a1a'))
    box(p, (0.5, 0.36, 0.03), (0, 0.3, 0.765), C('#5a1f24'))
    box(p, (0.46, 0.33, 0.012), (0, 0.3, 0.786), C('#efe6cf'))
    decal(p, 'ledger', [(-0.22, 0.14, 0.793), (0.22, 0.14, 0.793), (0.22, 0.46, 0.793), (-0.22, 0.46, 0.793)], (0, 0, 1))
    for k in range(5):
        box(p, (0.15, 0.07, 0.03), (0.42, 0.55 - k * 0.02, 0.765 + k * 0.03), C('#7fb069' if k % 2 else '#c9b46a'), turn=turn_z(k * 9))
    box(p, (0.09, 0.15, 0.02), (-0.38, 0.6, 0.76), C('#2a2d31'))
    for (gx, gy) in ((0.3, 0.0), (-0.32, 0.05)):
        cyl(p, (gx, gy, 0.81), 0.035, 0.12, C('#d9c79a'), GLASS, axis='z', sides=10)
    cyl(p, (0.45, 0.15, 0.89), 0.045, 0.28, C('#5a3412'), GLASS, axis='z', sides=10)
    cyl(p, (0.45, 0.15, 1.06), 0.015, 0.06, C('#5a3412'), GLASS, axis='z', sides=8)
    # Beer crates along the left wall, three high.
    for i in range(3):
        for k in range(3 - (i % 2)):
            col = ['#e0b02a', '#c23b3b', '#2f7a44'][(i + k) % 3]
            box(p, (0.4, 0.32, 0.28), (-W / 2 + 0.25, -1.4 + i * 0.36, 0.14 + k * 0.29), C(col))
            box(p, (0.36, 0.28, 0.02), (-W / 2 + 0.25, -1.4 + i * 0.36, 0.28 + k * 0.29), C('#2b1a10'))
    # The fridge in the back-right corner, lit, with bottles.
    panel(p, W / 2 - 0.75, W / 2 - 0.05, D / 2 - 0.75, D / 2 - 0.05, 0, 1.9, C('#e8e8e4'))
    lamp_face(p, [(W / 2 - 0.7, D / 2 - 0.76, 0.2), (W / 2 - 0.1, D / 2 - 0.76, 0.2), (W / 2 - 0.1, D / 2 - 0.76, 1.75), (W / 2 - 0.7, D / 2 - 0.76, 1.75)], 'fridge', (0, -1, 0), C('#eaf6ff'))
    for k in range(4):
        for i in range(4):
            cyl(p, (W / 2 - 0.62 + i * 0.15, D / 2 - 0.78, 0.33 + k * 0.38), 0.035, 0.24, C(['#5a3412', '#2f7a44', '#5a3412', '#c9b46a'][i]), axis='z', sides=8)
    # The TV high on the back wall, on its bracket.
    box(p, (1.06, 0.06, 0.64), (0.9, D / 2 - 0.1, 2.05), C('#111214'))
    decal(p, 'tv', [(0.42, D / 2 - 0.135, 1.78), (1.38, D / 2 - 0.135, 1.78), (1.38, D / 2 - 0.135, 2.32), (0.42, D / 2 - 0.135, 2.32)], (0, -1, 0))
    rod(p, (0.9, D / 2 - 0.07, 2.05), (0.9, D / 2, 2.05), 0.03, C('#2b2b2b'), sides=6)
    # The curtain to the bar, with its light, and the rules above it.
    panel(p, -2.0, -1.0, D / 2 - 0.03, D / 2 - 0.01, 0, 2.05, C('#0c0a09'))
    lamp_face(p, [(-1.95, D / 2 - 0.035, 0.05), (-1.05, D / 2 - 0.035, 0.05), (-1.05, D / 2 - 0.035, 2.0), (-1.95, D / 2 - 0.035, 2.0)], 'sign', (0, -1, 0), C('#ffb46a'))
    for k in range(15):
        x = -1.97 + k * 0.064
        rod(p, (x, D / 2 - 0.06, 0.12), (x, D / 2 - 0.06, 2.04), 0.008, C(['#c23b3b', '#e0b02a', '#2f7a44'][k % 3]), sides=3)
    panel(p, -2.06, -0.94, D / 2 - 0.05, D / 2 - 0.01, 2.05, 2.12, C('#3a1a1c'))
    decal(p, 'rules', [(-2.1, D / 2 - 0.02, 2.16), (-0.9, D / 2 - 0.02, 2.16), (-0.9, D / 2 - 0.02, 2.46), (-2.1, D / 2 - 0.02, 2.46)], (0, -1, 0))
    # A poster on the left wall, the price board on the right, a speaker on a shelf.
    decal(p, 'lager', [(-W / 2 + 0.012, 0.6, 1.2), (-W / 2 + 0.012, 1.2, 1.2), (-W / 2 + 0.012, 1.2, 2.1), (-W / 2 + 0.012, 0.6, 2.1)], (1, 0, 0))
    decal(p, 'tavern', [(W / 2 - 0.012, 0.6, 1.5), (W / 2 - 0.012, -0.9, 1.5), (W / 2 - 0.012, -0.9, 1.875), (W / 2 - 0.012, 0.6, 1.875)], (-1, 0, 0))
    box(p, (0.3, 0.6, 0.03), (W / 2 - 0.15, -1.6, 2.0), C('#3e2a1a'))
    box(p, (0.26, 0.3, 0.42), (W / 2 - 0.15, -1.6, 2.23), C('#161616'))
    cyl(p, (W / 2 - 0.3, -1.6, 2.18), 0.08, 0.01, C('#3a3a3a'), axis='x', sides=12)
    # One bulb on its cord, under a shade.
    rod(p, (0, 0.3, H), (0, 0.3, 1.75), 0.006, C('#1d1d1d'), sides=3)
    cyl(p, (0, 0.3, 1.68), 0.09, 0.14, C('#2f5a3a'), axis='z', sides=14, r2=0.25, caps=False)
    ball(p, (0, 0.3, 1.62), 0.045, C('#fff2c8'), segs=8, rings=6)
    lamp_face(p, [(-0.05, 0.25, 1.575), (0.05, 0.25, 1.575), (0.05, 0.35, 1.575), (-0.05, 0.35, 1.575)], 'ceiling', (0, 0, -1), C('#fff2c8'))
    return p


BUILDERS = [court, cell, sweetshop, office, chopshop, tavern]
LIMITS = {'court': 40000, 'cell': 8000, 'sweetshop': 40000, 'office': 24000, 'chopshop': 40000, 'tavern': 24000}


def flat_ao(scene, obj, mount):
    # The sets are lit in the game with real lights and shadows; vertex occlusion on whole rooms is
    # too coarse to help, so every corner gets full light here.
    mesh = obj.data
    ao = mesh.color_attributes.new('ao', 'FLOAT_COLOR', 'CORNER')
    for d in ao.data:
        d.color = (1, 1, 1, 1)
    return ao


def make_sets():
    na.bake_occlusion = flat_ao
    blob = bytearray()
    listing = []
    for build in BUILDERS:
        scene = na.fresh()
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
        print('scene set', p.name, entry['vertices'], 'vertices', entry['triangles'], 'triangles', flush=True)
        if entry['triangles'] > LIMITS[p.name]:
            raise SystemExit('%s has %d triangles, over its limit of %d' % (p.name, entry['triangles'], LIMITS[p.name]))
    if not na.ONLY:
        with open(os.path.join(na.OUT, 'scene-props.bin'), 'wb') as f:
            f.write(bytes(blob))
        with open(os.path.join(na.OUT, 'scene-props.json'), 'w') as f:
            json.dump({'props': listing, 'kinds': ['trim', 'paint', 'glass', 'decal', 'lamp'], 'lamps': LAMPS, 'cells': CELLS, 'atlas': ATLAS, 'faces': '-z'}, f, separators=(',', ':'))
    return listing


if __name__ == '__main__':
    make_sets()
    print('scene sets done', na.OUT, flush=True)
