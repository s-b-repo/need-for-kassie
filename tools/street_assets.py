# Street-level realism for Need for Kassie, made in Blender: shopfronts for the ground floors,
# the things that hang on and stand on buildings, the pieces things break into, and people.
#
#   blender -b --factory-startup -P tools/street_assets.py -- [bays] [kit] [chunks] [people] [--out DIR] [--threads N]
#
# With no stage named, all run. Output (default public/assets/):
#   facade-bays.webp    eight ground-floor shop bays by day, 4 m x 2.5 m each          (4 x 2 tiles)
#                       as South African street shops are: a roller shutter rolled up in its box over
#                       the glass, folding security gates by the door, burglar bars on the fixed panes,
#                       hand-written price cards (no words) stuck inside the glass, splash dirt low down.
#                       The eight keep their places: streetFronts.js and city.js pair trades with them.
#   facade-glow.webp    the same bays at night: what is lit inside, seen through the glass
#   facade-props.bin/json   awning, balcony, downpipe, dish, water tank, roof plant
#   debris-props.bin/json   brick, concrete, sheet, glass, timber and trim pieces, and a rubble heap
#   people.bin/json     four figures in the layout public/walkers.js animates
#
# Shares its helpers and file format with tools/neon_assets.py. Everything is original and generic:
# no real shop, brand or person is depicted.
import bpy, bmesh, sys, os, json, math, random
from mathutils import Vector, Matrix
import numpy as np

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import neon_assets as na
from neon_assets import Prop, PLAIN, TUBE, PANEL, STEEL, STEEL_DARK, ZINC, BLACK, CONCRETE, PLASTIC, COPPER, RUST, WHITE, turn_x, turn_y, turn_z

argv = na.argv
OUT, WORK, ONLY = na.OUT, na.WORK, na.ONLY
STAGES = [a for a in argv if a in ('bays', 'kit', 'chunks', 'people')] or ['bays', 'kit', 'chunks', 'people']

# ---- shop bays ----------------------------------------------------------------------------------
# Each bay is a real room behind a real shopfront, rendered square on. x right, y into the shop, z up.
BAY_W, BAY_H, BAY_PX = 4.0, 2.5, (512, 320)
BAYS = ['grocer', 'salon', 'tyres', 'takeaway', 'shutter', 'lobby', 'barred', 'phones']

class Room:
    def __init__(self, seed):
        self.rand = random.Random(seed)
        self.mats = {}
        self.lamps = []

    def mat(self, colour, rough=0.6, metal=0.0, glow=0.0):
        key = (tuple(round(c, 3) for c in colour), rough, metal, glow)
        if key not in self.mats:
            m = na.principled('m%d' % len(self.mats), colour, rough, metal)
            if glow:
                p = m.node_tree.nodes['Principled BSDF']
                p.inputs['Emission Color'].default_value = (*colour, 1)
                p.inputs['Emission Strength'].default_value = glow
                self.lamps.append((p, glow))
            self.mats[key] = m
        return self.mats[key]

    def box(self, size, at, colour, rough=0.6, metal=0.0, glow=0.0, turn=None):
        mesh = bpy.data.meshes.new('box')
        bm = bmesh.new()
        bmesh.ops.create_cube(bm, size=1, matrix=Matrix.Diagonal((*size, 1)))
        bm.to_mesh(mesh); bm.free()
        mesh.materials.append(self.mat(colour, rough, metal, glow))
        o = na.add_object('box', mesh)
        o.location = at
        if turn is not None:
            o.rotation_euler = turn
        return o

    def drum(self, radius, depth, at, colour, rough=0.6, metal=0.0, glow=0.0, turn=(0, 0, 0), sides=20):
        mesh = bpy.data.meshes.new('drum')
        bm = bmesh.new()
        bmesh.ops.create_cone(bm, cap_ends=True, segments=sides, radius1=radius, radius2=radius, depth=depth)
        bm.to_mesh(mesh); bm.free()
        for p in mesh.polygons:
            p.use_smooth = True
        mesh.materials.append(self.mat(colour, rough, metal, glow))
        o = na.add_object('drum', mesh)
        o.location = at
        o.rotation_euler = turn
        return o

    def ring(self, major, minor, at, colour, turn=(0, 0, 0)):
        bpy.ops.mesh.primitive_torus_add(major_radius=major, minor_radius=minor, major_segments=24, minor_segments=10, location=at, rotation=turn)
        o = bpy.context.object
        o.data.materials.append(self.mat(colour, 0.85))
        bpy.ops.object.shade_smooth()
        return o

    def goods(self, x0, x1, y, z, depth=0.24, tall=(0.12, 0.3), wide=(0.07, 0.2), palette=None):
        # A row of packets, tins and boxes standing on a shelf.
        palette = palette or [(0.8, 0.1, 0.08), (0.9, 0.7, 0.1), (0.1, 0.35, 0.7), (0.1, 0.55, 0.25), (0.9, 0.9, 0.85), (0.85, 0.35, 0.05), (0.5, 0.1, 0.5), (0.1, 0.6, 0.65)]
        x = x0
        while x < x1 - 0.06:
            w = self.rand.uniform(*wide)
            h = self.rand.uniform(*tall)
            c = self.rand.choice(palette)
            grey = sum(c) / 3
            c = tuple(v * 0.72 + grey * 0.2 for v in c)
            run = self.rand.randint(1, 4)   # several of the same product side by side
            for _ in range(run):
                if x + w > x1:
                    break
                self.box((w - 0.012, depth, h), (x + w / 2, y, z + h / 2), c, 0.45)
                x += w
            x += self.rand.uniform(0, 0.03)

    def shelves(self, x0, x1, y, levels=4, base=0.25, step=0.42, palette=None):
        steel = (0.55, 0.56, 0.57)
        for k in range(levels):
            z = base + k * step
            self.box((x1 - x0, 0.32, 0.03), ((x0 + x1) / 2, y, z), steel, 0.4, 0.6)
            self.goods(x0 + 0.03, x1 - 0.03, y, z + 0.015, palette=palette)
        for x in (x0, x1):
            self.box((0.03, 0.32, base + levels * step), (x, y, (base + levels * step) / 2), steel, 0.4, 0.6)

    def shell(self, wall, floor, pilaster, depth=3.4, ceiling=(0.85, 0.85, 0.82), opening=(0.16, 0.08, 2.4)):
        side, sill, head = opening
        half = BAY_W / 2
        # The street face: piers either side, a kerb under the glass and a beam over it.
        for x in (-half + side / 2, half - side / 2):
            self.box((side, 0.3, BAY_H + 0.4), (x, 0.0, BAY_H / 2), pilaster, 0.8)
            # Rain splash and scuffs: the foot of each pier darker.
            self.box((side + 0.004, 0.304, 0.32), (x, 0.0, 0.14), tuple(c * 0.62 for c in pilaster), 0.95)
        if sill > 0:
            self.box((BAY_W - 2 * side, 0.28, sill), (0, 0.0, sill / 2), tuple(c * 0.55 for c in pilaster), 0.85)
        self.box((BAY_W - 2 * side, 0.28, BAY_H + 0.2 - head), (0, 0.0, head + (BAY_H + 0.2 - head) / 2), tuple(c * 0.9 for c in pilaster), 0.8)
        # The room.
        self.box((BAY_W + 1, depth, 0.1), (0, depth / 2, -0.05), floor, 0.35)
        self.box((BAY_W + 1, 0.1, 3), (0, depth, 1.5), wall, 0.85)
        for x in (-half - 0.45, half + 0.45):
            self.box((0.1, depth, 3), (x, depth / 2, 1.5), wall, 0.85)
        self.box((BAY_W + 1, depth, 0.1), (0, depth / 2, 2.75), ceiling, 0.9)
        return side, sill, head

    def lights(self, colour=(1.0, 0.96, 0.88), power=14.0, rows=((0.0, 1.2), (0.0, 2.4))):
        for x, y in rows:
            self.box((1.3, 0.28, 0.04), (x, y, 2.68), colour, glow=power)

    def glazing(self, side, sill, head, door=None, bars=False):
        # Aluminium shopfront: frame, transom, an optional door leaf, and the panes.
        alu = (0.62, 0.63, 0.64)
        x0, x1 = -BAY_W / 2 + side, BAY_W / 2 - side
        for x in (x0 + 0.025, x1 - 0.025):
            self.box((0.05, 0.06, head - sill), (x, 0.02, (sill + head) / 2), alu, 0.35, 0.9)
        for z in (sill + 0.025, head - 0.025, 2.02):
            self.box((x1 - x0, 0.06, 0.05), (0, 0.02, z), alu, 0.35, 0.9)
        if door is not None:
            for x in (door - 0.48, door + 0.48):
                self.box((0.05, 0.06, 2.0 - sill), (x, 0.02, (sill + 2.0) / 2), alu, 0.35, 0.9)
            self.box((0.03, 0.06, 0.5), (door + 0.36, -0.03, 1.1), alu, 0.25, 1.0)
        else:
            self.box((0.05, 0.06, head - sill), (0, 0.02, (sill + head) / 2), alu, 0.35, 0.9)
        pane = bpy.data.meshes.new('pane')
        bm = bmesh.new()
        bmesh.ops.create_grid(bm, x_segments=1, y_segments=1, size=0.5, matrix=Matrix.Translation((0, 0.03, (sill + head) / 2)) @ Matrix.Rotation(math.radians(90), 4, 'X') @ Matrix.Diagonal((x1 - x0, head - sill, 1, 1)))
        bm.to_mesh(pane); bm.free()
        m, t = na.material('glass')
        out = t.nodes.new('ShaderNodeOutputMaterial')
        mix = t.nodes.new('ShaderNodeMixShader')
        clear = t.nodes.new('ShaderNodeBsdfTransparent')
        clear.inputs['Color'].default_value = (0.86, 0.92, 0.9, 1)
        shine = t.nodes.new('ShaderNodeBsdfGlossy')
        shine.inputs['Roughness'].default_value = 0.03
        fres = t.nodes.new('ShaderNodeFresnel')
        fres.inputs['IOR'].default_value = 1.35
        na.link(t, fres.outputs[0], mix.inputs[0])
        na.link(t, clear.outputs[0], mix.inputs[1])
        na.link(t, shine.outputs[0], mix.inputs[2])
        na.link(t, mix.outputs[0], out.inputs['Surface'])
        pane.materials.append(m)
        na.add_object('pane', pane)
        if bars:
            # Burglar bars. 'fixed': over the fixed panes only, the door left to its gate.
            iron = (0.03, 0.03, 0.035) if bars is True else (0.82, 0.82, 0.8)
            spans = [(x0, x1)] if bars is True or door is None else [(x0, door - 0.52), (door + 0.52, x1)]
            for a, b in spans:
                if b - a < 0.3:
                    continue
                n = max(2, round((b - a) / 0.15))
                for k in range(n + 1):
                    x = a + 0.08 + (b - a - 0.16) * k / n
                    self.drum(0.011, head - sill - 0.1, (x, -0.06, (sill + head) / 2), iron, 0.5, 0.8, sides=6)
                for z in (sill + 0.25, 1.2, head - 0.25):
                    self.box((b - a - 0.1, 0.02, 0.035), ((a + b) / 2, -0.06, z), iron, 0.5, 0.8)

    def shutter_box(self, side, sill, head, colour=(0.5, 0.52, 0.54)):
        # The roller shutter, rolled up into its box under the beam, and its guide channels down the piers.
        x0, x1 = -BAY_W / 2 + side, BAY_W / 2 - side
        self.box((x1 - x0 + 0.04, 0.3, 0.26), (0, -0.29, head - 0.1), colour, 0.55, 0.7)
        self.box((x1 - x0 + 0.04, 0.02, 0.02), (0, -0.45, head - 0.22), tuple(c * 0.7 for c in colour), 0.5, 0.8)
        self.box((x1 - x0 - 0.04, 0.05, 0.045), (0, -0.2, head - 0.25), (0.28, 0.29, 0.3), 0.45, 0.9)
        self.box((0.08, 0.03, 0.03), (0.0, -0.24, head - 0.28), (0.15, 0.15, 0.16), 0.45, 0.9)
        for x in (x0 + 0.035, x1 - 0.035):
            self.box((0.07, 0.09, head - sill), (x, -0.1, (sill + head) / 2), tuple(c * 0.8 for c in colour), 0.5, 0.85)
            self.box((0.12, 0.05, 0.05), (x, -0.12, sill + 0.03), (0.25, 0.25, 0.26), 0.6, 0.8)

    def gate(self, door, sill, colour=(0.06, 0.06, 0.065), side=1):
        # A folding steel security gate, open for the day: its leaves stacked beside the door on its tracks.
        x = door + side * 0.46
        for k in range(8):
            xk = x - side * k * 0.028
            self.box((0.014, 0.035, 2.0 - sill - 0.08), (xk, -0.12, (sill + 2.0) / 2), colour, 0.5, 0.7)
        for z in (sill + 0.35, sill + 0.9, 1.45):
            self.box((0.2, 0.03, 0.02), (x - side * 0.1, -0.14, z), colour, 0.5, 0.7, turn=(0, 0.5 * side, 0))
        for z in (sill + 0.02, 2.0):
            self.box((1.02, 0.05, 0.035), (door, -0.12, z), colour, 0.5, 0.7)
        self.box((0.06, 0.03, 0.1), (x - side * 0.21, -0.16, 1.1), (0.6, 0.5, 0.15), 0.35, 1.0)

    def cards(self, spans, n, low=0.5, high=1.9):
        # Price cards in marker on fluorescent paper, stuck inside the glass: scribbles and a big figure,
        # no words.
        papers = [(1.0, 0.92, 0.1), (1.0, 0.45, 0.6), (0.55, 1.0, 0.3), (1.0, 0.55, 0.12), (0.97, 0.97, 0.94), (0.35, 0.85, 1.0)]
        inks = [(0.02, 0.02, 0.05), (0.05, 0.08, 0.45), (0.6, 0.02, 0.02)]
        placed = []
        for _ in range(n * 6):
            if len(placed) >= n:
                break
            a, b = self.rand.choice(spans)
            w, h = self.rand.choice([(0.21, 0.297), (0.297, 0.21), (0.297, 0.42), (0.42, 0.297)])
            if b - a < w + 0.1:
                continue
            x = self.rand.uniform(a + w / 2 + 0.05, b - w / 2 - 0.05)
            z = self.rand.uniform(low + h / 2, high - h / 2)
            if any(abs(x - px) < (w + pw) / 2 + 0.02 and abs(z - pz) < (h + ph) / 2 + 0.02 for px, pz, pw, ph in placed):
                continue
            placed.append((x, z, w, h))
            tilt = self.rand.uniform(-0.05, 0.05)
            self.box((w, 0.003, h), (x, 0.05, z), self.rand.choice(papers), 0.9, turn=(0, tilt, 0))
            ink = self.rand.choice(inks)
            # A heading scribble, a big price, a line under it.
            self.box((w * 0.7, 0.002, h * 0.07), (x, 0.047, z + h * 0.3), ink, 0.8, turn=(0, tilt, 0))
            self.box((w * 0.55, 0.002, h * 0.22), (x - w * 0.05, 0.047, z - h * 0.02), ink, 0.8, turn=(0, tilt, 0))
            self.box((w * 0.6, 0.002, h * 0.04), (x, 0.047, z - h * 0.3), ink, 0.8, turn=(0, tilt, 0))

def bay_grocer(r):
    o = r.shell((0.78, 0.74, 0.6), (0.5, 0.5, 0.47), (0.72, 0.68, 0.6))
    r.lights()
    r.shelves(-1.9, -0.1, 3.15, levels=5)
    r.shelves(0.1, 1.2, 3.15, levels=5)
    r.shelves(-1.5, 0.3, 1.6, levels=3, base=0.2, step=0.36)
    # Drinks fridge with a lit cabinet.
    r.box((0.75, 0.6, 2.0), (1.6, 3.0, 1.0), (0.85, 0.1, 0.08), 0.4)
    r.box((0.62, 0.02, 1.7), (1.6, 2.69, 1.05), (0.8, 0.93, 1.0), glow=3.5)
    for k in range(5):
        r.goods(1.32, 1.88, 2.66, 0.25 + k * 0.33, depth=0.04, tall=(0.16, 0.22), wide=(0.06, 0.08), palette=[(0.9, 0.2, 0.1), (0.1, 0.5, 0.2), (0.95, 0.6, 0.1), (0.1, 0.2, 0.6)])
    # Bags of maize meal and crates by the door.
    for k in range(3):
        r.box((0.5, 0.35, 0.16), (1.35, 0.9, 0.08 + k * 0.17), (0.92, 0.9, 0.82), 0.8, turn=(0, 0, 0.1 * k))
    r.box((0.4, 0.3, 0.26), (0.75, 0.75, 0.13), (0.8, 0.1, 0.1), 0.5)
    r.box((0.4, 0.3, 0.26), (0.75, 0.75, 0.4), (0.1, 0.2, 0.7), 0.5)
    r.glazing(*o, door=-1.2, bars='fixed')
    r.shutter_box(*o)
    r.gate(-1.2, o[1], side=1)
    r.cards([(-0.7, 1.84)], 5)

def bay_salon(r):
    o = r.shell((0.75, 0.42, 0.55), (0.18, 0.16, 0.15), (0.3, 0.2, 0.26))
    r.lights((1.0, 0.9, 0.86), 10, rows=((-0.9, 1.4), (0.9, 1.4)))
    for x in (-1.2, 0.0, 1.2):
        # Mirror, shelf and chair.
        r.box((0.7, 0.03, 1.1), (x, 3.32, 1.5), (0.75, 0.8, 0.82), 0.04, 1.0)
        r.box((0.82, 0.05, 1.22), (x, 3.34, 1.5), (0.9, 0.75, 0.3), 0.4, 0.8)
        r.box((0.8, 0.22, 0.04), (x, 3.22, 0.9), (0.9, 0.9, 0.88), 0.3)
        r.goods(x - 0.35, x + 0.35, 3.22, 0.92, depth=0.1, tall=(0.08, 0.2), wide=(0.04, 0.07))
        r.drum(0.05, 0.42, (x, 2.5, 0.21), (0.7, 0.7, 0.72), 0.25, 1.0)
        r.drum(0.28, 0.04, (x, 2.5, 0.02), (0.7, 0.7, 0.72), 0.25, 1.0)
        r.box((0.5, 0.5, 0.12), (x, 2.5, 0.48), (0.08, 0.07, 0.07), 0.5)
        r.box((0.5, 0.1, 0.55), (x, 2.72, 0.8), (0.08, 0.07, 0.07), 0.5)
    # Waiting bench, counter and style posters.
    r.box((1.3, 0.4, 0.42), (-1.2, 0.75, 0.21), (0.55, 0.12, 0.3), 0.6)
    r.box((1.0, 0.5, 1.0), (1.35, 0.9, 0.5), (0.95, 0.93, 0.9), 0.3)
    r.box((0.4, 0.3, 0.02), (1.35, 0.9, 1.01), (0.1, 0.1, 0.1), 0.3)
    for k, c in enumerate([(0.9, 0.6, 0.2), (0.2, 0.6, 0.7), (0.8, 0.25, 0.4)]):
        r.box((0.03, 0.5, 0.7), (-2.38, 1.0 + k * 0.75, 1.7), c, 0.5)
    r.glazing(*o, door=1.2)
    r.shutter_box(*o, colour=(0.55, 0.5, 0.52))
    r.gate(1.2, o[1], colour=(0.85, 0.84, 0.8), side=-1)
    r.cards([(-1.84, 0.68)], 2, low=0.4, high=1.0)

def bay_tyres(r):
    o = r.shell((0.32, 0.32, 0.33), (0.25, 0.25, 0.25), (0.6, 0.6, 0.57), opening=(0.16, 0.0, 2.4))
    r.lights((0.9, 0.97, 1.0), 9, rows=((0.0, 1.8),))
    rubber = (0.02, 0.02, 0.022)
    for x, n in ((-1.6, 5), (-1.0, 4), (-0.45, 6), (1.7, 5)):
        for k in range(n):
            r.ring(0.27, 0.1, (x + r.rand.uniform(-0.02, 0.02), 2.9 + r.rand.uniform(-0.03, 0.03), 0.1 + k * 0.2), rubber)
    for k in range(4):
        r.ring(0.27, 0.1, (0.55 + k * 0.22, 3.2, 0.37), rubber, turn=(0, math.radians(90), 0))
    # Rims on the wall, a workbench, a jack and a compressor.
    for k in range(4):
        r.drum(0.2, 0.08, (-1.5 + k * 0.55, 3.33, 2.05), (0.75, 0.76, 0.78), 0.2, 1.0, turn=(math.radians(90), 0, 0))
    r.box((1.4, 0.55, 0.06), (1.0, 2.2, 0.86), (0.4, 0.28, 0.16), 0.7)
    for x in (0.35, 1.65):
        r.box((0.06, 0.5, 0.86), (x, 2.2, 0.43), (0.15, 0.15, 0.16), 0.5, 0.8)
    r.box((0.3, 0.2, 0.22), (0.8, 2.2, 1.0), (0.75, 0.1, 0.08), 0.4)
    r.drum(0.2, 0.7, (1.7, 1.0, 0.3), (0.8, 0.45, 0.05), 0.4, 0.3, turn=(0, math.radians(90), 0))
    r.box((0.9, 0.35, 0.14), (-0.9, 1.1, 0.07), (0.75, 0.1, 0.08), 0.4, 0.5)
    # Roller door, three quarters up.
    for k in range(7):
        r.box((BAY_W - 0.32, 0.03, 0.075), (0, 0.04, 2.36 - k * 0.08), (0.45, 0.47, 0.5), 0.35, 0.9, turn=(0.25, 0, 0))
    for x in (-BAY_W / 2 + 0.19, BAY_W / 2 - 0.19):
        r.box((0.06, 0.08, 2.4), (x, 0.04, 1.2), (0.3, 0.3, 0.32), 0.4, 0.9)

def bay_takeaway(r):
    o = r.shell((0.9, 0.82, 0.6), (0.6, 0.25, 0.18), (0.8, 0.3, 0.12))
    r.lights((1.0, 0.92, 0.78), 12, rows=((0.0, 1.0),))
    # Counter with a warm display, the kitchen pass behind, menu boards over it.
    r.box((3.2, 0.6, 1.0), (-0.2, 2.0, 0.5), (0.85, 0.83, 0.8), 0.3)
    r.box((3.3, 0.66, 0.04), (-0.2, 2.0, 1.02), (0.25, 0.25, 0.26), 0.2, 0.6)
    r.box((1.2, 0.4, 0.4), (-1.0, 1.9, 1.24), (1.0, 0.75, 0.4), glow=1.6)
    r.goods(-1.55, -0.45, 1.85, 1.06, depth=0.2, tall=(0.05, 0.1), wide=(0.1, 0.18), palette=[(0.75, 0.5, 0.2), (0.6, 0.3, 0.1), (0.85, 0.7, 0.3)])
    r.box((0.35, 0.3, 0.3), (0.9, 2.0, 1.19), (0.12, 0.12, 0.13), 0.4)
    for k, c in enumerate([(1.0, 0.85, 0.5), (1.0, 0.6, 0.3), (0.95, 0.9, 0.7)]):
        x = -1.3 + k * 1.1
        r.box((1.0, 0.06, 0.55), (x, 3.3, 2.2), c, glow=2.2)
        for j in range(4):
            r.box((0.8, 0.01, 0.05), (x, 3.26, 2.38 - j * 0.11), (0.12, 0.06, 0.03), 0.6)
        r.box((0.3, 0.01, 0.2), (x - 0.25, 3.26, 2.02), (0.6, 0.2, 0.08), 0.6)
    r.box((3.4, 0.08, 1.0), (-0.2, 3.2, 1.1), (0.7, 0.72, 0.74), 0.25, 0.9)
    r.box((1.4, 0.3, 0.5), (0.4, 3.0, 1.75), (0.6, 0.62, 0.64), 0.3, 0.9)
    for x in (-1.2, -0.5):
        r.drum(0.16, 0.04, (x, 1.2, 0.7), (0.75, 0.1, 0.08), 0.5)
        r.drum(0.025, 0.7, (x, 1.2, 0.35), (0.7, 0.7, 0.72), 0.3, 1.0)
    r.glazing(*o, door=1.25, bars='fixed')
    r.shutter_box(*o, colour=(0.62, 0.3, 0.14))
    r.gate(1.25, o[1], side=-1)
    r.cards([(-1.84, 0.7)], 4, low=0.9, high=1.95)

def bay_shutter(r):
    # Closed for the night or for good: a roller shutter and a steel side door.
    pier = (0.55, 0.5, 0.42)
    side, sill, head = r.shell((0.2, 0.2, 0.2), (0.3, 0.3, 0.3), pier, depth=0.6)
    slat = (0.42, 0.45, 0.47)
    x0, x1 = -BAY_W / 2 + side, BAY_W / 2 - side - 1.05
    n = 30
    for k in range(n):
        z = sill + 0.02 + (head - sill - 0.25) * (k + 0.5) / n
        r.drum(0.042, x1 - x0, ((x0 + x1) / 2, 0.02, z), slat, 0.42, 0.9, turn=(0, math.radians(90), 0), sides=8)
    r.box((x1 - x0 + 0.1, 0.2, 0.24), ((x0 + x1) / 2, 0.0, head - 0.1), (0.3, 0.31, 0.33), 0.5, 0.9)
    for x in (x0, x1):
        r.box((0.07, 0.09, head - sill), (x, 0.0, (sill + head) / 2), (0.25, 0.26, 0.28), 0.5, 0.9)
    r.box((x1 - x0, 0.06, 0.09), ((x0 + x1) / 2, -0.03, sill + 0.06), (0.25, 0.26, 0.28), 0.5, 0.9)
    r.box((0.09, 0.05, 0.12), ((x0 + x1) / 2, -0.07, sill + 0.08), (0.7, 0.55, 0.15), 0.35, 1.0)
    # Brick infill and a painted steel door with a fanlight.
    r.box((1.05, 0.2, head - sill), (x1 + 0.56, 0.02, (sill + head) / 2), (0.45, 0.2, 0.13), 0.85)
    for k in range(26):
        r.box((1.05, 0.005, 0.012), (x1 + 0.56, -0.083, sill + k * 0.09), (0.6, 0.57, 0.5), 0.9)
    r.box((0.84, 0.05, 2.02), (x1 + 0.56, -0.07, sill + 1.01), (0.1, 0.22, 0.2), 0.45, 0.4)
    r.box((0.04, 0.03, 0.14), (x1 + 0.86, -0.11, 1.05), (0.7, 0.7, 0.72), 0.3, 1.0)
    r.box((0.3, 0.05, 0.2), (x1 + 0.56, -0.11, 1.5), (0.1, 0.22, 0.2), 0.45, 0.4)
    r.box((0.5, 0.2, 0.12), (x1 + 0.56, -0.2, 2.28), (0.9, 0.86, 0.7), glow=0.8)

def bay_lobby(r):
    o = r.shell((0.82, 0.8, 0.76), (0.75, 0.73, 0.7), (0.2, 0.21, 0.23), depth=4.5)
    r.lights((1.0, 0.95, 0.86), 9, rows=((-1.0, 1.4), (1.0, 1.4), (0.0, 3.2)))
    # Reception desk in timber and stone, a company board without a name, plants, lift doors.
    r.box((2.0, 0.6, 1.05), (-0.6, 3.2, 0.52), (0.33, 0.2, 0.1), 0.45)
    r.box((2.1, 0.7, 0.05), (-0.6, 3.2, 1.07), (0.15, 0.15, 0.16), 0.12, 0.2)
    r.box((1.4, 0.03, 0.5), (-0.6, 4.42, 1.9), (0.75, 0.6, 0.3), 0.3, 0.9)
    r.box((0.7, 0.04, 2.0), (1.3, 4.42, 1.0), (0.6, 0.61, 0.63), 0.2, 1.0)
    r.box((0.02, 0.05, 2.0), (1.3, 4.4, 1.0), (0.1, 0.1, 0.1), 0.5)
    r.box((0.1, 0.03, 0.1), (1.78, 4.42, 1.2), (0.9, 0.5, 0.1), glow=2)
    for x in (-1.75, 1.8):
        r.drum(0.2, 0.45, (x, 1.0, 0.22), (0.25, 0.25, 0.26), 0.6)
        for k in range(7):
            a = k * 0.9
            r.box((0.05, 0.3, 0.9), (x + 0.12 * math.cos(a), 1.0 + 0.12 * math.sin(a), 0.85), (0.08, 0.3, 0.1), 0.6, turn=(0.35 * math.sin(a), 0.35 * math.cos(a), a))
    # Floor inlay and a mat.
    r.box((1.6, 1.0, 0.01), (0, 0.8, 0.006), (0.12, 0.12, 0.13), 0.9)
    r.glazing(*o, door=0.0)

def bay_barred(r):
    o = r.shell((0.6, 0.62, 0.5), (0.35, 0.33, 0.3), (0.5, 0.55, 0.42))
    r.lights((0.85, 1.0, 0.92), 5, rows=((0.6, 2.0),))
    r.shelves(-1.9, 1.9, 3.15, levels=5)
    r.shelves(-1.8, -0.2, 1.7, levels=3, base=0.2, step=0.38)
    # Paraffin drums, a counter with a scale, hanging brooms and buckets.
    for k in range(3):
        r.drum(0.19, 0.5, (0.5 + k * 0.42, 1.1, 0.25), [(0.1, 0.25, 0.6), (0.7, 0.1, 0.08), (0.9, 0.7, 0.1)][k], 0.5, 0.3)
    r.box((1.4, 0.5, 0.95), (1.1, 2.3, 0.47), (0.4, 0.26, 0.14), 0.7)
    r.box((0.3, 0.25, 0.2), (1.3, 2.3, 1.05), (0.8, 0.8, 0.82), 0.3, 0.8)
    for k in range(5):
        r.drum(0.012, 1.2, (-1.6 + k * 0.2, 0.9, 1.9), (0.6, 0.45, 0.2), 0.7, sides=6)
        r.box((0.14, 0.05, 0.16), (-1.6 + k * 0.2, 0.9, 1.25), (0.75, 0.6, 0.25), 0.8)
    r.glazing(*o, door=1.25, bars=True)
    r.shutter_box(*o, colour=(0.4, 0.42, 0.38))
    r.cards([(-1.84, 0.7)], 3, low=0.4, high=1.1)

def bay_phones(r):
    o = r.shell((0.92, 0.92, 0.95), (0.8, 0.8, 0.82), (0.12, 0.13, 0.16))
    r.lights((0.9, 0.95, 1.0), 14)
    # Glass counters with lit trays of handsets, and a wall of accessories on pegboard.
    for x in (-1.1, 0.5):
        r.box((1.4, 0.55, 0.9), (x, 2.0, 0.45), (0.96, 0.96, 0.97), 0.25)
        r.box((1.3, 0.45, 0.03), (x, 2.0, 0.92), (0.85, 0.95, 1.0), glow=2.2)
        for i in range(7):
            for j in range(2):
                r.box((0.08, 0.15, 0.012), (x - 0.54 + i * 0.18, 1.9 + j * 0.2, 0.945), (0.03, 0.03, 0.04), 0.15, 0.3)
                r.box((0.066, 0.13, 0.002), (x - 0.54 + i * 0.18, 1.9 + j * 0.2, 0.953), r.rand.choice([(0.2, 0.6, 1.0), (1.0, 0.4, 0.5), (0.3, 1.0, 0.6), (1.0, 0.8, 0.3)]), glow=1.5)
    for k in range(6):
        r.goods(-1.9, 1.9, 3.31, 0.9 + k * 0.28, depth=0.05, tall=(0.14, 0.2), wide=(0.08, 0.11), palette=[(0.95, 0.95, 0.95), (0.1, 0.1, 0.12), (0.9, 0.2, 0.3), (0.2, 0.5, 0.9), (0.95, 0.8, 0.2)])
    r.box((0.9, 0.05, 0.5), (1.5, 3.3, 2.25), (0.3, 0.75, 1.0), glow=2.4)
    r.box((0.6, 0.3, 0.02), (1.55, 2.0, 0.93), (0.1, 0.1, 0.12), 0.2)
    r.drum(0.17, 0.03, (1.5, 1.2, 0.62), (0.1, 0.1, 0.12), 0.5)
    r.drum(0.022, 0.62, (1.5, 1.2, 0.31), (0.7, 0.7, 0.72), 0.3, 1.0)
    r.glazing(*o, door=-1.25, bars='fixed')
    r.shutter_box(*o, colour=(0.2, 0.22, 0.26))
    r.gate(-1.25, o[1], side=1)
    r.cards([(-0.73, 1.84)], 4, low=0.3, high=0.95)

def make_bays():
    from PIL import Image
    cols = 4
    w, h = BAY_PX
    day = Image.new('RGB', (w * cols, h * math.ceil(len(BAYS) / cols)))
    glow = Image.new('RGB', day.size)
    for index, name in enumerate(BAYS):
        if ONLY and name != ONLY:
            continue
        scene = na.fresh()
        room = Room(4100 + index)
        globals()['bay_' + name](room)
        cam = bpy.data.cameras.new('cam')
        cam.type = 'ORTHO'
        cam.ortho_scale = BAY_W
        cam.clip_start = 0.5
        co = na.add_object('cam', cam)
        co.location = (0, -6, BAY_H / 2)
        co.rotation_euler = (math.radians(90), 0, 0)
        scene.camera = co
        scene.cycles.max_bounces = 5
        scene.cycles.transparent_max_bounces = 6
        stem = os.path.join(WORK, 'bay-' + name)
        # Night: only what is switched on inside.
        na.world_light(scene, (0.01, 0.012, 0.02), 1.0)
        na.render_to(scene, stem + '-glow.png', w, h, 160)
        # Day: an overcast sky and a high sun on the street side. Inside lights look dim by comparison.
        for p, power in room.lamps:
            p.inputs['Emission Strength'].default_value = power * 0.4
        na.world_light(scene, (0.8, 0.88, 1.0), 0.8)
        sun = bpy.data.lights.new('sun', 'SUN')
        sun.energy = 1.5
        sun.angle = math.radians(4)
        so = na.add_object('sun', sun)
        so.rotation_euler = (math.radians(52), 0, math.radians(-28))
        na.render_to(scene, stem + '-day.png', w, h, 96)
        x, y = (index % cols) * w, (index // cols) * h
        # This build of Cycles has no denoiser, so the last of the grain is taken out here.
        from PIL import ImageFilter
        clean = lambda path: Image.blend(Image.open(path).convert('RGB'), Image.open(path).convert('RGB').filter(ImageFilter.MedianFilter(3)), 0.6)
        day.paste(clean(stem + '-day.png'), (x, y))
        glow.paste(clean(stem + '-glow.png'), (x, y))
        print('street bay', index, name, flush=True)
    if not ONLY:
        day.save(os.path.join(OUT, 'facade-bays.webp'), quality=88, method=6)
        glow.save(os.path.join(OUT, 'facade-glow.webp'), quality=88, method=6)
    return {'names': BAYS, 'columns': cols, 'rows': math.ceil(len(BAYS) / cols), 'tile': [w, h], 'size': [BAY_W, BAY_H]}


# ---- shared export ------------------------------------------------------------------------------
def export_props(builders, stem, extra=None):
    blob = bytearray()
    listing = []
    for build in builders:
        scene = na.fresh()
        na.world_light(scene, (1, 1, 1), 1)
        p = build()
        if ONLY and p.name != ONLY:
            continue
        # Tinted cloth, plastic and masonry are shaded like any other surface. Only lamps are not.
        obj, data = na.finish(p, scene, lit_from=PANEL)
        entry = {'name': p.name, 'mount': p.mount, 'vertices': int(len(data['position'])), 'triangles': int(len(data['index']) // 3)}
        entry['min'] = [round(float(v), 3) for v in data['position'].min(0)]
        entry['max'] = [round(float(v), 3) for v in data['position'].max(0)]
        for key, arr in data.items():
            while len(blob) % 4:
                blob.append(0)
            entry[key] = [len(blob), int(arr.size)]
            blob += arr.tobytes()
        listing.append(entry)
        print('street prop', stem, p.name, entry['vertices'], 'vertices', entry['triangles'], 'triangles', flush=True)
    if not ONLY:
        with open(os.path.join(OUT, stem + '.bin'), 'wb') as f:
            f.write(bytes(blob))
        with open(os.path.join(OUT, stem + '.json'), 'w') as f:
            json.dump({'props': listing, **(extra or {})}, f, separators=(',', ':'))
    return listing

def flat(p, corners, colour, kind=PLAIN, both=False):
    p.quad(corners, colour, kind)
    if both:
        p.quad(corners[::-1], colour, kind)

# ---- building kit -------------------------------------------------------------------------------
# Face kinds for the kit: PLAIN keeps its own colour, TINT (the neon TUBE slot) is multiplied by the
# colour given to each copy (awning cloth, tank plastic, paint), PANEL is a small lamp.
TINT = TUBE

def kit_awning():
    # A striped cloth canopy over a shopfront. Origin at the wall, at the top edge, 4 m wide.
    p = Prop('awning', 'wall')
    w, out, drop, n = 4.0, 1.45, 0.5, 8
    for k in range(n):
        x0, x1 = -w / 2 + w * k / n, -w / 2 + w * (k + 1) / n
        c = (1, 1, 1) if k % 2 == 0 else (0.5, 0.5, 0.5)
        flat(p, [(x0, 0, 0), (x0, -out, -drop), (x1, -out, -drop), (x1, 0, 0)], c, TINT, both=True)
        # Valance with a scalloped edge.
        xm = (x0 + x1) / 2
        flat(p, [(x0, -out, -drop), (x0, -out, -drop - 0.16), (x1, -out, -drop - 0.16), (x1, -out, -drop)], c, TINT, both=True)
        flat(p, [(x0, -out, -drop - 0.16), (xm, -out, -drop - 0.26), (xm, -out, -drop - 0.26), (x1, -out, -drop - 0.16)], c, TINT, both=True)
    for x in (-w / 2, w / 2):
        flat(p, [(x, 0, 0), (x, 0, -drop), (x, -out, -drop), (x, -out, -drop)], (0.8, 0.8, 0.8), TINT, both=True)
    p.rod((-w / 2, -out, -drop), (w / 2, -out, -drop), 0.02, ZINC, sides=4, caps=False)
    p.rod((-w / 2, -0.02, 0), (w / 2, -0.02, 0), 0.025, ZINC, sides=4, caps=False)
    for x in (-w / 2 + 0.05, w / 2 - 0.05):
        p.rod((x, -0.02, -1.0), (x, -out, -drop), 0.018, ZINC, sides=4, caps=False)
        p.box((0.08, 0.03, 0.14), (x, -0.015, -1.0), ZINC)
    return p

def kit_balcony():
    # A concrete balcony with a steel railing. Origin at the wall, at floor level, 3 m wide.
    p = Prop('balcony', 'wall')
    w, out = 3.0, 1.15
    p.box((w, out, 0.14), (0, -out / 2, -0.07), CONCRETE, bevel=0.012)
    for x in (-w / 2 + 0.25, w / 2 - 0.25):
        p.box((0.16, out * 0.8, 0.22), (x, -out * 0.4, -0.25), CONCRETE, turn=turn_x(8))
    rail = (0.05, 0.05, 0.055)
    p.rod((-w / 2 + 0.03, -out + 0.04, 1.0), (w / 2 - 0.03, -out + 0.04, 1.0), 0.025, rail, sides=4, caps=False)
    p.rod((-w / 2 + 0.03, -out + 0.04, 0.08), (w / 2 - 0.03, -out + 0.04, 0.08), 0.015, rail, sides=4, caps=False)
    for x in (-w / 2 + 0.03, w / 2 - 0.03):
        p.rod((x, 0, 1.0), (x, -out + 0.04, 1.0), 0.025, rail, sides=4, caps=False)
        p.rod((x, -out + 0.04, 0), (x, -out + 0.04, 1.0), 0.022, rail, sides=4, caps=False)
        for k in range(1, 7):
            y = -out * k / 7
            flat(p, [(x, y - 0.012, 0.0), (x, y + 0.012, 0.0), (x, y + 0.012, 1.0), (x, y - 0.012, 1.0)], rail, both=True)
    for k in range(1, 22):
        x = -w / 2 + 0.03 + (w - 0.06) * k / 22
        flat(p, [(x - 0.012, -out + 0.04, 0.0), (x + 0.012, -out + 0.04, 0.0), (x + 0.012, -out + 0.04, 1.0), (x - 0.012, -out + 0.04, 1.0)], rail, both=True)
    # What people keep on a balcony.
    p.box((0.5, 0.4, 0.5), (-1.0, -0.35, 0.25), (0.45, 0.3, 0.2), bevel=0.02)
    p.cone((0.9, -0.7, 0.16), 0.13, 0.17, 0.32, (0.5, 0.25, 0.14), sides=8)
    p.cone((0.9, -0.7, 0.55), 0.22, 0.02, 0.5, (0.1, 0.3, 0.12), sides=6)
    return p

def kit_downpipe():
    # A rainwater pipe one metre long, stretched to the height of the wall. Origin at its foot.
    p = Prop('downpipe', 'wall')
    p.rod((0, -0.08, 0), (0, -0.08, 1), 0.05, (0.5, 0.5, 0.5), TINT, sides=6, caps=False)
    for z in (0.15, 0.5, 0.85):
        p.box((0.16, 0.1, 0.012), (0, -0.05, z), ZINC)
    return p

def kit_dish():
    # A satellite dish on a wall bracket.
    p = Prop('dish', 'wall')
    aim = turn_x(-58) @ turn_y(18)
    p.cone((0, -0.42, 0.12), 0.4, 0.05, 0.12, (0.62, 0.63, 0.62), sides=12, turn=aim, caps=False)
    p.cone((0, -0.42, 0.12), 0.4, 0.4, 0.005, (0.5, 0.51, 0.5), sides=12, turn=aim)
    p.rod((0, -0.02, -0.1), (0, -0.36, 0.05), 0.02, ZINC, sides=4)
    p.rod((0, -0.36, 0.05), (0.1, -0.78, 0.42), 0.012, ZINC, sides=4)
    p.box((0.07, 0.07, 0.1), (0.1, -0.78, 0.42), (0.85, 0.85, 0.83))
    p.box((0.12, 0.02, 0.2), (0, -0.01, -0.1), ZINC)
    return p

def kit_tank():
    # A moulded water tank on a plinth, with its feed pipe. Origin on the ground at the wall.
    p = Prop('tank', 'ground')
    cy = -0.95
    p.box((1.8, 1.8, 0.22), (0, cy, 0.11), CONCRETE, bevel=0.02)
    p.cone((0, cy, 1.2), 0.78, 0.78, 1.96, WHITE, TINT, sides=16, caps=False)
    for z in (0.55, 1.05, 1.55):
        p.cone((0, cy, z), 0.81, 0.81, 0.07, (0.92, 0.92, 0.92), TINT, sides=16, caps=False)
    p.cone((0, cy, 2.36), 0.78, 0.2, 0.36, WHITE, TINT, sides=16, caps=False)
    p.cone((0, cy, 2.57), 0.22, 0.22, 0.06, (0.85, 0.85, 0.85), TINT, sides=10)
    p.rod((0.5, -0.06, 2.9), (0.5, -0.06, 2.3), 0.025, (0.75, 0.75, 0.72), sides=5)
    p.rod((0.5, -0.06, 2.3), (0.35, cy + 0.5, 2.3), 0.025, (0.75, 0.75, 0.72), sides=5)
    p.rod((0.6, cy - 0.74, 0.35), (0.6, cy - 0.95, 0.35), 0.03, (0.7, 0.55, 0.15), sides=5)
    return p

def kit_bulkhead():
    # The room at the top of the stairs on a flat roof, with a tank room vent and a lamp over the door.
    p = Prop('bulkhead', 'roof')
    p.box((3.2, 2.6, 2.5), (0, 0, 1.25), (0.86, 0.86, 0.86), TINT)
    p.box((3.5, 2.9, 0.14), (0, 0, 2.57), CONCRETE, bevel=0.02)
    p.box((0.9, 0.05, 2.0), (-0.7, -1.31, 1.0), (0.1, 0.16, 0.2), bevel=0.01)
    p.box((0.05, 0.05, 0.12), (-0.38, -1.35, 1.05), ZINC)
    for k in range(6):
        p.box((0.9, 0.04, 0.05), (0.8, -1.31, 1.5 + k * 0.1), (0.3, 0.3, 0.3), turn=turn_x(30))
    p.box((1.0, 0.03, 0.72), (0.8, -1.3, 1.75), (0.08, 0.08, 0.08))
    p.box((0.2, 0.1, 0.1), (-0.7, -1.36, 2.2), STEEL_DARK)
    p.quad([(-0.79, -1.39, 2.15), (-0.61, -1.39, 2.15), (-0.61, -1.33, 2.15), (-0.79, -1.33, 2.15)], (1.0, 0.85, 0.6), PANEL)
    p.cone((1.1, 0.6, 2.9), 0.12, 0.12, 0.6, ZINC, sides=8)
    p.cone((1.1, 0.6, 3.25), 0.2, 0.12, 0.12, ZINC, sides=8)
    return p

def kit_hvac():
    # A packaged air-conditioning plant on roof skids, with its duct into the building.
    p = Prop('hvac', 'roof')
    for y in (-0.45, 0.45):
        p.box((2.3, 0.12, 0.12), (0, y, 0.06), STEEL)
    p.box((2.1, 1.2, 1.0), (0, 0, 0.62), (0.62, 0.64, 0.63), bevel=0.02)
    for x in (-0.5, 0.5):
        p.cone((x, 0, 1.13), 0.4, 0.4, 0.04, (0.03, 0.03, 0.035), sides=14)
        p.cone((x, 0, 1.16), 0.1, 0.08, 0.04, ZINC, sides=8)
        for a in (0, 60, 120):
            p.box((0.78, 0.02, 0.012), (x, 0, 1.16), ZINC, turn=turn_z(a))
    for k in range(8):
        p.box((0.9, 0.02, 0.04), (-0.5, -0.605, 0.3 + k * 0.09), (0.3, 0.31, 0.3), turn=turn_x(25))
    p.box((0.5, 0.3, 0.6), (0.65, -0.62, 0.6), STEEL, bevel=0.01)
    p.box((0.7, 0.5, 0.5), (1.4, 0, 0.75), ZINC)
    p.box((0.5, 0.5, 0.75), (1.55, 0, 0.37), ZINC)
    p.rod((-1.05, 0.3, 0.3), (-1.6, 0.3, 0.3), 0.03, COPPER, sides=5)
    p.rod((-1.6, 0.3, 0.3), (-1.6, 0.3, 0.0), 0.03, COPPER, sides=5)
    return p

def kit_stall():
    # A street trader's table under an umbrella, with crates of fruit. Origin on the ground at the wall.
    p = Prop('stall', 'ground')
    cy = -0.8
    p.box((1.5, 0.75, 0.04), (0, cy, 0.74), (0.5, 0.36, 0.2))
    for x in (-0.68, 0.68):
        for y in (cy - 0.3, cy + 0.3):
            p.rod((x, y, 0), (x, y, 0.74), 0.02, STEEL, sides=4, caps=False)
    flat(p, [(-0.78, cy - 0.4, 0.77), (0.78, cy - 0.4, 0.77), (0.78, cy - 0.4, 0.3), (-0.78, cy - 0.4, 0.3)], (0.9, 0.9, 0.9), TINT, both=True)
    fruit = [(0.9, 0.45, 0.05), (0.8, 0.1, 0.08), (0.95, 0.8, 0.15), (0.3, 0.6, 0.15), (0.55, 0.1, 0.3)]
    for i in range(3):
        x = -0.48 + i * 0.48
        p.box((0.42, 0.3, 0.14), (x, cy - 0.12, 0.83), (0.4, 0.3, 0.18))
        p.box((0.36, 0.24, 0.07), (x, cy - 0.12, 0.92), fruit[i], bevel=0.02)
        p.box((0.42, 0.3, 0.14), (x, cy + 0.22, 0.83), (0.4, 0.3, 0.18))
        p.box((0.36, 0.24, 0.07), (x, cy + 0.22, 0.92), fruit[(i + 2) % 5], bevel=0.02)
    p.rod((0.85, cy + 0.1, 0), (0.85, cy + 0.1, 2.25), 0.022, ZINC, sides=5)
    p.cone((0.85, cy + 0.1, 2.3), 1.25, 0.03, 0.45, WHITE, TINT, sides=8, caps=False)
    p.cone((0.85, cy + 0.1, 2.29), 0.03, 1.25, 0.45, (0.6, 0.6, 0.6), TINT, sides=8, caps=False)
    p.box((0.32, 0.32, 0.3), (-1.0, cy, 0.15), (0.1, 0.25, 0.55), bevel=0.02)     # upturned crate to sit on
    return p

def kit_bin():
    # A wheeled refuse bin. Origin on the ground at the wall.
    p = Prop('bin', 'ground')
    cy = -0.45
    part = bmesh.new()
    bmesh.ops.create_cube(part, size=1, matrix=Matrix.Diagonal((0.56, 0.68, 0.95, 1)))
    for v in part.verts:
        if v.co.z < 0:
            v.co.x *= 0.82
            v.co.y *= 0.8
    p.take(part, WHITE, TINT, Matrix.Translation((0, cy, 0.56)))
    p.box((0.6, 0.74, 0.06), (0, cy, 1.06), (0.85, 0.85, 0.85), TINT, turn=turn_x(-4))
    p.rod((-0.26, cy + 0.36, 1.03), (0.26, cy + 0.36, 1.03), 0.02, (0.6, 0.6, 0.6), TINT, sides=4)
    for x in (-0.27, 0.27):
        p.cone((x, cy + 0.26, 0.1), 0.1, 0.1, 0.05, BLACK, sides=8, turn=turn_y(90))
    return p

KIT = [kit_awning, kit_balcony, kit_downpipe, kit_dish, kit_tank, kit_bulkhead, kit_hvac, kit_stall, kit_bin]

# ---- what things break into ---------------------------------------------------------------------
def rough_block(p, size, colour, kind, seed, cuts=1, jitter=0.12):
    # A block with knocked corners: every piece of rubble is a little different.
    rnd = random.Random(seed)
    part = bmesh.new()
    bmesh.ops.create_cube(part, size=1, matrix=Matrix.Diagonal((*size, 1)))
    if cuts:
        bmesh.ops.subdivide_edges(part, edges=part.edges[:], cuts=cuts, use_grid_fill=True)
    for v in part.verts:
        v.co += Vector((rnd.uniform(-1, 1) * size[0], rnd.uniform(-1, 1) * size[1], rnd.uniform(-1, 1) * size[2])) * jitter
    p.take(part, colour, kind)

def chunk_brick():
    p = Prop('brick', 'free')
    rough_block(p, (0.22, 0.105, 0.07), WHITE, TINT, 11, cuts=0, jitter=0.07)
    return p

def chunk_lump():
    # Broken concrete with two bars of reinforcing steel standing out of it.
    p = Prop('lump', 'free')
    rnd = random.Random(5)
    part = bmesh.new()
    bmesh.ops.create_icosphere(part, subdivisions=1, radius=0.2)
    for v in part.verts:
        v.co *= rnd.uniform(0.7, 1.2)
        v.co.z *= 0.7
    p.take(part, WHITE, TINT)
    p.rod((0.05, 0, 0.02), (0.36, 0.1, 0.1), 0.012, RUST, sides=4)
    p.rod((-0.02, 0.06, 0), (-0.3, 0.2, -0.06), 0.012, RUST, sides=4)
    return p

def chunk_slab():
    # A flat piece of wall or floor.
    p = Prop('slab', 'free')
    rough_block(p, (0.55, 0.4, 0.09), WHITE, TINT, 23, cuts=1, jitter=0.1)
    return p

def chunk_sheet():
    # Bent corrugated iron.
    p = Prop('sheet', 'free')
    n, w, d = 7, 0.7, 0.45
    for k in range(n):
        x0, x1 = -w / 2 + w * k / n, -w / 2 + w * (k + 1) / n
        z0, z1 = (0.02 if k % 2 else -0.02), (-0.02 if k % 2 else 0.02)
        bend = lambda x: 0.35 * x * x
        flat(p, [(x0, -d / 2, z0 + bend(x0)), (x1, -d / 2, z1 + bend(x1)), (x1, d / 2, z1 + bend(x1) + 0.05), (x0, d / 2, z0 + bend(x0) + 0.05)], (0.62, 0.64, 0.66), TINT, both=True)
    return p

def chunk_shard():
    # A sliver of window glass.
    p = Prop('shard', 'free')
    flat(p, [(-0.1, -0.05, 0), (0.12, -0.02, 0), (0.03, 0.11, 0), (-0.04, 0.06, 0)], (0.75, 0.9, 0.95), PANEL, both=True)
    return p

def chunk_plank():
    p = Prop('plank', 'free')
    rough_block(p, (0.7, 0.1, 0.03), (0.55, 0.4, 0.24), PLAIN, 31, cuts=0, jitter=0.05)
    flat(p, [(0.33, -0.05, 0), (0.5, -0.01, 0.01), (0.36, 0.0, 0), (0.33, 0.05, 0)], (0.6, 0.45, 0.28), PLAIN, both=True)
    return p

def chunk_trim():
    # A length of bumper or body trim.
    p = Prop('trim', 'free')
    pts = [(-0.3, 0.06, 0), (-0.18, 0.015, 0), (0, 0, 0), (0.18, 0.015, 0), (0.3, 0.06, 0)]
    for a, b in zip(pts, pts[1:]):
        flat(p, [(a[0], a[1], -0.05), (b[0], b[1], -0.05), (b[0], b[1] + 0.01, 0.05), (a[0], a[1] + 0.01, 0.05)], WHITE, TINT, both=True)
    return p

def chunk_heap():
    # A mound of rubble, one metre across and one high, to be stretched over a fallen building.
    # Every facet is its own broken slab, a little lighter or darker than the next.
    p = Prop('heap', 'ground')
    rnd = random.Random(77)
    n = 10
    def top(i, j):
        x, y = i / n - 0.5, j / n - 0.5
        edge = max(abs(x), abs(y)) * 2
        if edge >= 0.999:
            return (x, y, 0.0)
        r = random.Random(i * 131 + j * 17)
        fall = (1 - edge ** 2.0) * (1 - 0.3 * min(1.0, math.hypot(x, y) * 2))
        return (x + r.uniform(-0.03, 0.03), y + r.uniform(-0.03, 0.03), max(0.02, fall * r.uniform(0.3, 1.0)))
    for i in range(n):
        for j in range(n):
            tone = rnd.uniform(0.5, 1.0)
            flat(p, [top(i, j), top(i + 1, j), top(i + 1, j + 1), top(i, j + 1)], (tone, tone, tone * rnd.uniform(0.93, 1.0)), TINT)
    # Slabs, lintels and beams lying in it at odd angles.
    for k in range(16):
        a = rnd.uniform(0, 6.28)
        d = rnd.uniform(0.04, 0.4)
        x, y = math.cos(a) * d, math.sin(a) * d
        z = (1 - (max(abs(x), abs(y)) * 2) ** 2.0) * 0.6
        tone = rnd.uniform(0.55, 1.0)
        size = (rnd.uniform(0.07, 0.17), rnd.uniform(0.05, 0.11), rnd.uniform(0.015, 0.035)) if k % 4 else (rnd.uniform(0.2, 0.32), 0.022, 0.028)
        p.box(size, (x, y, z + 0.03), (tone, tone, tone), TINT, turn=Matrix.Rotation(rnd.uniform(0, 6.28), 4, 'Z') @ Matrix.Rotation(rnd.uniform(-0.8, 0.8), 4, 'X') @ Matrix.Rotation(rnd.uniform(-0.6, 0.6), 4, 'Y'))
    for k in range(6):
        a = rnd.uniform(0, 6.28)
        d = rnd.uniform(0.08, 0.3)
        x, y = math.cos(a) * d, math.sin(a) * d
        p.rod((x, y, 0.35), (x + rnd.uniform(-0.09, 0.09), y + rnd.uniform(-0.09, 0.09), rnd.uniform(0.7, 0.93)), 0.005, RUST, sides=3, caps=False)
    return p

CHUNKS = [chunk_brick, chunk_lump, chunk_slab, chunk_sheet, chunk_shard, chunk_plank, chunk_trim, chunk_heap]

# ---- people -------------------------------------------------------------------------------------
# Figures in the layout public/walkers.js animates: about 1.75 m tall, standing on the origin,
# facing the game's +z, legs swinging about y = 0.86 and arms about y = 1.38. part: 0 top,
# 1 trousers, 2 skin, 3 hair and shoes. limb: 0 none, 1 and 2 legs, 3 and 4 arms (left, right).
TOP, LEGS, SKIN, DARK = 0, 1, 2, 3

def loft(bm, layer, rings, sides, code, cap_top=True, cap_bottom=True, phase=0.5):
    # rings: (height, centre x, centre forward, radius x, radius forward). Built facing Blender -y.
    loops = []
    for z, cx, cf, rx, rf in rings:
        loops.append([bm.verts.new((cx + rx * math.cos(2 * math.pi * (k + phase) / sides), -(cf + rf * math.sin(2 * math.pi * (k + phase) / sides)), z)) for k in range(sides)])
    faces = []
    for a, b in zip(loops, loops[1:]):
        for k in range(sides):
            faces.append(bm.faces.new((a[k], a[(k + 1) % sides], b[(k + 1) % sides], b[k])))
    if cap_bottom:
        faces.append(bm.faces.new(loops[0]))
    if cap_top:
        faces.append(bm.faces.new(loops[-1][::-1]))
    for f in faces:
        f[layer] = code

def person(name, build):
    g = build
    bm = bmesh.new()
    layer = bm.faces.layers.int.new('code')
    code = lambda part, limb=0: part + 4 * limb
    sh, hip, wst = g['shoulder'], g['hip'], g['waist']
    belly = g.get('belly', 0)
    # Trunk: hips, waist, chest, shoulders. Six sides with a flat chest and back.
    loft(bm, layer, [(0.84, 0, 0, hip, 0.125 + belly * 0.3), (0.99, 0, 0.01 + belly * 0.5, wst + belly * 0.4, 0.115 + belly), (1.22, 0, 0.012 + belly * 0.3, sh * 0.86, 0.13 + belly * 0.5), (1.38, 0, 0, sh * 0.94, 0.112), (1.45, 0, 0, sh * 0.5, 0.08)], 6, code(TOP), cap_bottom=False, phase=0)
    if g.get('skirt'):
        loft(bm, layer, [(0.5, 0, 0, hip + 0.09, 0.2), (0.72, 0, 0, hip + 0.04, 0.16), (0.92, 0, 0, hip + 0.008, 0.13)], 6, code(LEGS), cap_top=False, phase=0)
    else:
        loft(bm, layer, [(0.76, 0, 0, hip + 0.006, 0.13), (0.92, 0, 0, hip + 0.01, 0.132)], 6, code(LEGS), cap_top=False, cap_bottom=False, phase=0)
    # Neck and head in one piece, the face a little forward of the ears.
    hs = g.get('head', 1.0)
    head = [(1.43, 0.052, 0.055), (1.525, 0.074, 0.088), (1.61, 0.1, 0.112), (1.685, 0.094, 0.106), (1.735, 0.058, 0.07)]
    loft(bm, layer, [(1.43 + (z - 1.43) * hs, 0, 0.012 if z > 1.45 else 0, rx * hs, rf * hs) for z, rx, rf in head], 6, code(SKIN), cap_bottom=False)
    # Hair, cap or headscarf sits over the top and back of the head.
    hair = g.get('hair', 'short')
    top = 1.43 + 0.305 * hs
    if hair == 'short':
        loft(bm, layer, [(1.64, 0, -0.014, 0.106 * hs, 0.108 * hs), (1.7, 0, -0.008, 0.101 * hs, 0.108 * hs), (top + 0.018, 0, 0, 0.062 * hs, 0.07 * hs)], 6, code(DARK), cap_bottom=False)
    elif hair == 'full':
        loft(bm, layer, [(1.55, 0, -0.035, 0.125, 0.115), (1.68, 0, -0.012, 0.14, 0.14), (top + 0.065, 0, 0, 0.085, 0.09)], 6, code(DARK))
    elif hair == 'cap':
        loft(bm, layer, [(1.655, 0, -0.005, 0.107, 0.114), (1.72, 0, -0.005, 0.1, 0.108), (top + 0.02, 0, 0, 0.06, 0.07)], 6, code(DARK), cap_bottom=False)
        loft(bm, layer, [(1.655, 0, 0.15, 0.085, 0.075), (1.67, 0, 0.15, 0.08, 0.07)], 4, code(DARK))
    elif hair == 'wrap':
        loft(bm, layer, [(1.61, 0, -0.02, 0.112, 0.11), (1.72, 0, -0.012, 0.12, 0.125), (top + 0.09, 0, -0.03, 0.07, 0.07)], 6, code(TOP))
    for s, leg, arm in ((-1, 1, 3), (1, 2, 4)):
        lx = s * g.get('stance', 0.095)
        # Leg: thigh, knee, calf, ankle, and a shoe with a toe.
        bare = g.get('skirt') or g.get('shorts')
        thigh = g['thigh']
        rings = [(0.9, lx, 0, thigh, thigh * 1.08), (0.5, lx, 0.006, thigh * 0.72, thigh * 0.76), (0.3, lx, -0.014, thigh * 0.68, thigh * 0.74), (0.08, lx, -0.005, thigh * 0.46, thigh * 0.5)]
        if g.get('skirt'):
            loft(bm, layer, rings[1:], 5, code(SKIN, leg), cap_bottom=False)
        elif bare:
            loft(bm, layer, rings[:2], 5, code(LEGS, leg))
            loft(bm, layer, rings[1:], 5, code(SKIN, leg), cap_top=False, cap_bottom=False)
        else:
            loft(bm, layer, rings, 5, code(LEGS, leg), cap_bottom=False)
        loft(bm, layer, [(0.0, lx, 0.045, 0.056, 0.13), (0.1, lx, 0.012, 0.046, 0.075)], 4, code(DARK, leg))
        # Arm: sleeve to the elbow or the wrist, forearm, hand.
        ax = s * (sh * 0.94 + 0.04)
        arm_r = g['arm']
        sleeve = g.get('sleeve', 'short')
        upper = [(1.4, ax - s * 0.025, 0, arm_r * 1.1, arm_r * 1.2), (1.3, ax, 0, arm_r * 1.08, arm_r * 1.14), (1.12, ax + s * 0.008, 0, arm_r * 0.92, arm_r * 0.98)]
        lower = [(1.12, ax + s * 0.008, 0, arm_r * 0.86, arm_r * 0.9), (0.9, ax + s * 0.012, 0.015, arm_r * 0.66, arm_r * 0.72)]
        if sleeve == 'long':
            loft(bm, layer, upper + lower[1:], 5, code(TOP, arm), cap_bottom=False)
        else:
            loft(bm, layer, upper, 5, code(TOP, arm))
            loft(bm, layer, lower, 5, code(SKIN, arm), cap_top=False, cap_bottom=False)
        loft(bm, layer, [(0.77, ax + s * 0.012, 0.03, 0.02, 0.036), (0.9, ax + s * 0.012, 0.018, 0.026, 0.046)], 4, code(SKIN, arm))
    if g.get('pack'):
        loft(bm, layer, [(1.0, 0, -0.18, 0.14, 0.075), (1.4, 0, -0.17, 0.125, 0.065)], 4, code(DARK))
    if g.get('bag'):
        loft(bm, layer, [(0.6, sh + 0.11, 0.02, 0.045, 0.14), (0.8, sh + 0.11, 0.02, 0.04, 0.12)], 4, code(DARK, 4))
    # Scale to height, keeping the pivots where the animation expects them.
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces[:])
    bmesh.ops.triangulate(bm, faces=bm.faces[:])
    for f in bm.faces:
        f.smooth = True
    for e in bm.edges:
        e.smooth = len(e.link_faces) == 2 and e.link_faces[0][layer] == e.link_faces[1][layer] and e.calc_face_angle(3.14) < math.radians(70)
    mesh = bpy.data.meshes.new(name)
    bm.to_mesh(mesh)
    bm.free()
    n = len(mesh.loops)
    co = np.zeros(len(mesh.vertices) * 3, np.float32); mesh.vertices.foreach_get('co', co); co = co.reshape(-1, 3)
    vi = np.zeros(n, np.int32); mesh.loops.foreach_get('vertex_index', vi)
    nrm = np.zeros(n * 3, np.float32); mesh.corner_normals.foreach_get('vector', nrm); nrm = nrm.reshape(-1, 3)
    codes = np.zeros(len(mesh.polygons), np.int32); mesh.attributes['code'].data.foreach_get('value', codes)
    start = np.zeros(len(mesh.polygons), np.int32); mesh.polygons.foreach_get('loop_start', start)
    per = np.zeros(n, np.int32)
    for f, s0 in enumerate(start):
        per[s0:s0 + 3] = codes[f]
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
    }

PEOPLE = {
    'man': dict(shoulder=0.2, hip=0.155, waist=0.15, thigh=0.078, arm=0.045, hair='short'),
    'woman': dict(shoulder=0.172, hip=0.165, waist=0.13, thigh=0.07, arm=0.038, hair='full', skirt=True, bag=True, stance=0.085, head=0.96),
    'elder': dict(shoulder=0.205, hip=0.18, waist=0.185, belly=0.05, thigh=0.085, arm=0.05, hair='wrap', sleeve='long'),
    'youth': dict(shoulder=0.18, hip=0.14, waist=0.132, thigh=0.066, arm=0.038, hair='cap', pack=True, shorts=True, sleeve='long', head=0.98),
}

def make_people():
    blob = bytearray()
    listing = []
    for name, build in PEOPLE.items():
        na.fresh()
        data = person(name, build)
        entry = {'name': name, 'vertices': int(len(data['position'])), 'triangles': int(len(data['index']) // 3)}
        entry['height'] = round(float(data['position'][:, 1].max()), 3)
        for key, arr in data.items():
            while len(blob) % 4:
                blob.append(0)
            entry[key] = [len(blob), int(arr.size)]
            blob += arr.tobytes()
        listing.append(entry)
        print('street person', name, entry['vertices'], 'vertices', entry['triangles'], 'triangles', entry['height'], 'm', flush=True)
    with open(os.path.join(OUT, 'people.bin'), 'wb') as f:
        f.write(bytes(blob))
    with open(os.path.join(OUT, 'people.json'), 'w') as f:
        json.dump({'figures': listing, 'parts': ['top', 'trousers', 'skin', 'hair and shoes'], 'limbs': ['none', 'left leg', 'right leg', 'left arm', 'right arm'], 'pivots': {'legs': 0.86, 'arms': 1.38}, 'faces': '+z'}, f, separators=(',', ':'))
    return listing

STAGE_MAKERS = {
    'kit': lambda: export_props(KIT, 'facade-props', {'kinds': ['plain', 'tint', '', '', '', 'lamp']}),
    'chunks': lambda: export_props(CHUNKS, 'debris-props', {'kinds': ['plain', 'tint', '', '', '', 'glass']}),
    'people': make_people,
}

def main():
    report = {}
    if 'bays' in STAGES:
        report['bays'] = make_bays()
    for stage, make in STAGE_MAKERS.items():
        if stage in STAGES:
            report[stage] = make()
    print('street done', STAGES, OUT, flush=True)

if __name__ == '__main__':
    main()
