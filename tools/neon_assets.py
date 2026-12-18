# Neon street furniture for Need for Kassie, made in Blender and written as flat files the game
# reads without any loader library.
#
#   blender -b --factory-startup -P tools/neon_assets.py -- [signs] [props] [tar] [--out DIR] [--threads N]
#
# With no stage named, all three run. Output (default public/assets/):
#   neon-signs.webp   16 fictional shop signs, tubes off, as they look by day      (4 x 4 tiles, 2:1)
#   neon-glow.webp    the same signs lit: the tubes and the light they throw on the board
#   neon-props.bin    meshes: position, normal, colour x baked occlusion, part kind, uv
#   neon-props.json   where each prop sits in the .bin, its size and its mounting point
#   neon-tar.webp     tileable wet tar: R,G surface normal of the stone, B where water stands
#
# Everything here is original: the signs are modelled as glass tubes on a steel board and rendered
# with Cycles, so the glow on the board is the tubes' own light. The names are invented and match
# the fictional storefronts already in public/city.js. Fonts are the game's own (OFL).
import bpy, bmesh, addon_utils, sys, os, json, math, struct, tempfile
from mathutils import Vector, Matrix
import numpy as np

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(HERE)
argv = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else []
def option(name, default):
    return argv[argv.index(name) + 1] if name in argv else default
OUT = os.path.abspath(option('--out', os.path.join(ROOT, 'public', 'assets')))
THREADS = int(option('--threads', '4'))
ONLY = option('--only', '')          # one sign or prop by name, for a quick look
WORK = option('--work', tempfile.mkdtemp(prefix='neon-'))
STAGES = [a for a in argv if a in ('signs', 'props', 'tar')] or ['signs', 'props', 'tar']
os.makedirs(OUT, exist_ok=True)
os.makedirs(WORK, exist_ok=True)

addon_utils.enable('cycles', default_set=False)

# ---- shared -------------------------------------------------------------------------------------
def srgb(hexcode):
    h = hexcode.lstrip('#')
    c = [int(h[i:i + 2], 16) / 255 for i in (0, 2, 4)]
    return tuple(((v + 0.055) / 1.055) ** 2.4 if v > 0.04045 else v / 12.92 for v in c)

def fresh():
    bpy.ops.wm.read_factory_settings(use_empty=True)
    addon_utils.enable('cycles', default_set=False)
    s = bpy.context.scene
    s.render.engine = 'CYCLES'
    s.cycles.device = 'CPU'
    s.render.threads_mode = 'FIXED'
    s.render.threads = THREADS
    s.view_settings.view_transform = 'Standard'
    s.view_settings.look = 'None'
    s.render.film_transparent = False
    if s.world is None:
        s.world = bpy.data.worlds.new('world')
    return s

def nodes_of(owner):
    if owner.node_tree is None:
        owner.use_nodes = True
    return owner.node_tree

def material(name):
    m = bpy.data.materials.new(name)
    t = nodes_of(m)
    t.nodes.clear()
    return m, t

def link(t, a, b):
    t.links.new(a, b)

def principled(name, colour, rough=0.5, metal=0.0, bump=None):
    m, t = material(name)
    out = t.nodes.new('ShaderNodeOutputMaterial')
    p = t.nodes.new('ShaderNodeBsdfPrincipled')
    p.inputs['Base Color'].default_value = (*colour, 1)
    p.inputs['Roughness'].default_value = rough
    p.inputs['Metallic'].default_value = metal
    link(t, p.outputs[0], out.inputs['Surface'])
    if bump:
        scale, strength = bump
        n = t.nodes.new('ShaderNodeTexNoise')
        n.inputs['Scale'].default_value = scale
        n.inputs['Detail'].default_value = 6
        b = t.nodes.new('ShaderNodeBump')
        b.inputs['Strength'].default_value = strength
        link(t, n.outputs[0], b.inputs['Height'])
        link(t, b.outputs[0], p.inputs['Normal'])
        # Grime: the same noise darkens and roughens the paint in patches.
        ramp = t.nodes.new('ShaderNodeMapRange')
        ramp.inputs['From Min'].default_value = 0.3
        ramp.inputs['From Max'].default_value = 0.75
        ramp.inputs['To Min'].default_value = rough * 0.6
        ramp.inputs['To Max'].default_value = min(1, rough * 1.5)
        link(t, n.outputs[0], ramp.inputs['Value'])
        link(t, ramp.outputs[0], p.inputs['Roughness'])
    return m

def emitter(name, colour, strength, core=0.75):
    # A lit glass tube: the middle of the tube, seen face on, burns towards white and the rim
    # keeps the gas colour. The camera sees the tube at 'seen'; the board is lit at 'spill', which
    # is far brighter, as a real tube is far brighter than a photograph can hold.
    m, t = material(name)
    out = t.nodes.new('ShaderNodeOutputMaterial')
    e = t.nodes.new('ShaderNodeEmission')
    w = t.nodes.new('ShaderNodeLayerWeight')
    w.inputs['Blend'].default_value = 0.45
    mix = t.nodes.new('ShaderNodeMix')
    mix.data_type = 'RGBA'
    hot = tuple(c + (1 - c) * core for c in colour)
    mix.inputs['A'].default_value = (*hot, 1)
    mix.inputs['B'].default_value = (*colour, 1)
    path = t.nodes.new('ShaderNodeLightPath')
    power = t.nodes.new('ShaderNodeMix')
    power.name = 'power'
    power.data_type = 'FLOAT'
    power.inputs['A'].default_value = strength   # spill
    power.inputs['B'].default_value = strength   # seen
    link(t, path.outputs['Is Camera Ray'], power.inputs['Factor'])
    link(t, power.outputs['Result'], e.inputs['Strength'])
    link(t, w.outputs['Facing'], mix.inputs['Factor'])
    link(t, mix.outputs['Result'], e.inputs['Color'])
    link(t, e.outputs[0], out.inputs['Surface'])
    return m

def world_light(scene, colour, strength):
    t = nodes_of(scene.world)
    t.nodes.clear()
    out = t.nodes.new('ShaderNodeOutputWorld')
    bg = t.nodes.new('ShaderNodeBackground')
    bg.inputs['Color'].default_value = (*colour, 1)
    bg.inputs['Strength'].default_value = strength
    link(t, bg.outputs[0], out.inputs['Surface'])

def add_object(name, data):
    o = bpy.data.objects.new(name, data)
    bpy.context.scene.collection.objects.link(o)
    return o

def render_to(scene, path, w, h, samples):
    scene.render.resolution_x = w
    scene.render.resolution_y = h
    scene.render.resolution_percentage = 100
    scene.cycles.samples = samples
    scene.cycles.use_denoising = True
    scene.cycles.use_adaptive_sampling = True
    scene.render.image_settings.file_format = 'PNG'
    scene.render.image_settings.color_mode = 'RGB'
    scene.render.filepath = path
    bpy.ops.render.render(write_still=True)

def fonts():
    # The game ships its fonts as woff2. Blender wants TrueType, so they are unpacked once.
    from fontTools.ttLib import TTFont
    made = {}
    for key, name in (('title', 'barlow-condensed-latin-800-italic'), ('small', 'space-grotesk-latin-700-normal')):
        ttf = os.path.join(WORK, name + '.ttf')
        if not os.path.exists(ttf):
            f = TTFont(os.path.join(ROOT, 'public', name + '.woff2'))
            f.flavor = None
            f.save(ttf)
        made[key] = ttf
    return made

# ---- signs --------------------------------------------------------------------------------------
# name, line under it, tube colour, second colour, board colour. All invented; the first few are
# the storefronts public/city.js already names.
MAGENTA, CYAN, YELLOW, ORANGE, VIOLET, GREEN, RED, ICE = '#ff2bd6', '#19f0ff', '#ffe23a', '#ff6a1a', '#9a4dff', '#3dff8b', '#ff2a3c', '#bfe6ff'
SIGNS = [
    ('KOTA KING', '24 HR TAKEAWAYS', ORANGE, YELLOW, '#1a1210'),
    ('VAYA', 'MINIBUS PARTS', CYAN, MAGENTA, '#10141c'),
    ('SHISA NYAMA', 'OPEN LATE', RED, YELLOW, '#16100e'),
    ('JOZI VOLT', 'CHARGE · SWAP · GO', GREEN, CYAN, '#0e1614'),
    ('SPAZA 24', 'AIRTIME · DATA', YELLOW, CYAN, '#14141a'),
    ('NEON KASI', 'ARCADE', MAGENTA, CYAN, '#150f1c'),
    ('MZANSI BYTE', 'PHONE REPAIR', CYAN, GREEN, '#0e1418'),
    ('GQOM ROOM', 'LIVE TONIGHT', VIOLET, MAGENTA, '#120e1a'),
    ('BATHO', 'HAIR & BEAUTY', MAGENTA, ICE, '#1a1016'),
    ('UMOYA', 'NOODLE BAR', RED, ICE, '#181010'),
    ('HIGHVELD', 'HARDWARE', YELLOW, ORANGE, '#15130e'),
    ('KASSIE CAB', 'RANK · ALL ROUTES', YELLOW, GREEN, '#12140e'),
    ("THANDI'S", 'TAVERN · POOL', ORANGE, VIOLET, '#17110f'),
    ('DLALA', 'GAMING DEN', GREEN, MAGENTA, '#0f1512'),
    ('MASEKO', 'TYRE & EXHAUST', ICE, RED, '#10131a'),
    ('LEKKER', 'PAWN · LOANS', CYAN, YELLOW, '#0f1318'),
]
TILE_W, TILE_H, COLS = 512, 256, 4
BOARD_W, BOARD_H = 4.0, 2.0

def text_curve(name, body, font, height):
    c = bpy.data.curves.new(name, 'FONT')
    c.body = body
    c.font = font
    c.size = height
    c.align_x = 'CENTER'
    c.align_y = 'CENTER'
    return c

def fit(obj, width, height):
    bpy.context.view_layer.update()
    d = obj.dimensions
    s = min(width / max(d.x, 1e-3), height / max(d.y, 1e-3), 1.0)
    obj.scale = (s, s, s)
    bpy.context.view_layer.update()
    # Italic text leans to the right of its origin. Centre the drawn letters, not the baseline.
    box = [obj.matrix_world @ Vector(v) for v in obj.bound_box]
    cx = (min(v.x for v in box) + max(v.x for v in box)) / 2
    cy = (min(v.y for v in box) + max(v.y for v in box)) / 2
    return cx, cy

def rounded_rect(name, w, h, r, radius, material_):
    c = bpy.data.curves.new(name, 'CURVE')
    c.dimensions = '3D'
    c.bevel_depth = radius
    c.bevel_resolution = 2
    sp = c.splines.new('BEZIER')
    k = 0.5523 * r
    corners = [(-w / 2 + r, -h / 2), (w / 2 - r, -h / 2), (w / 2, -h / 2 + r), (w / 2, h / 2 - r), (w / 2 - r, h / 2), (-w / 2 + r, h / 2), (-w / 2, h / 2 - r), (-w / 2, -h / 2 + r)]
    dirs = [(1, 0), (1, 0), (0, 1), (0, 1), (-1, 0), (-1, 0), (0, -1), (0, -1)]
    sp.bezier_points.add(len(corners) - 1)
    for p, (x, y), (dx, dy) in zip(sp.bezier_points, corners, dirs):
        p.co = (x, y, 0)
        p.handle_left = (x - dx * k, y - dy * k, 0)
        p.handle_right = (x + dx * k, y + dy * k, 0)
    sp.use_cyclic_u = True
    c.materials.append(material_)
    return c

def build_sign(scene, spec, face):
    name, line, tube_hex, second_hex, board_hex = spec
    tube, second, board = srgb(tube_hex), srgb(second_hex), srgb(board_hex)
    lit = bpy.data.materials
    # Board: painted steel sheet with a raised rim, dirty enough to catch the glow unevenly.
    paint = principled('board', board, rough=0.42, metal=0.0, bump=(34, 0.12))
    rim = principled('rim', (0.035, 0.037, 0.04), rough=0.35, metal=0.9, bump=(90, 0.05))
    mesh = bpy.data.meshes.new('board')
    bm = bmesh.new()
    bmesh.ops.create_cube(bm, size=1, matrix=Matrix.Diagonal((BOARD_W * 1.2, BOARD_H * 1.2, 0.04, 1)))
    bm.to_mesh(mesh); bm.free()
    b = add_object('board', mesh)
    b.location = (0, 0, -0.02)
    mesh.materials.append(paint)
    for i, (w, h, x, y) in enumerate([(BOARD_W, 0.07, 0, BOARD_H / 2 - 0.035), (BOARD_W, 0.07, 0, -BOARD_H / 2 + 0.035), (0.07, BOARD_H, BOARD_W / 2 - 0.035, 0), (0.07, BOARD_H, -BOARD_W / 2 + 0.035, 0)]):
        m2 = bpy.data.meshes.new('rim%d' % i)
        bm = bmesh.new()
        bmesh.ops.create_cube(bm, size=1, matrix=Matrix.Diagonal((w, h, 0.07, 1)))
        bm.to_mesh(m2); bm.free()
        m2.materials.append(rim)
        add_object('rim%d' % i, m2).location = (x, y, 0.035)
    # Tube mounts: small steel standoffs behind the lettering.
    bolt = principled('bolt', (0.3, 0.3, 0.32), rough=0.3, metal=1)
    for x in (-1.72, -0.86, 0, 0.86, 1.72):
        for y in (-0.82, 0.82):
            m2 = bpy.data.meshes.new('bolt')
            bm = bmesh.new()
            bmesh.ops.create_cone(bm, cap_ends=True, segments=10, radius1=0.022, radius2=0.022, depth=0.012)
            bm.to_mesh(m2); bm.free()
            m2.materials.append(bolt)
            add_object('bolt', m2).location = (x, y, 0.006)

    glass_main = emitter('tube', tube, 0.0)
    glass_second = emitter('tube2', second, 0.0)
    # Name: the outline of each letter bent from one glass tube.
    title = text_curve('title', name, face['title'], 1.0)
    title.fill_mode = 'NONE'
    title.bevel_depth = 0.021
    title.bevel_resolution = 3
    title.materials.append(glass_main)
    t = add_object('title', title)
    t.location = (0, 0.24, 0.075)
    cx, cy = fit(t, BOARD_W * 0.82, 0.92)
    t.location.x -= cx
    t.location.y -= cy - 0.26
    # Line under it: solid lit channel letters.
    small = text_curve('line', line, face['small'], 0.3)
    small.extrude = 0.012
    small.materials.append(glass_second)
    s = add_object('line', small)
    s.location = (0, 0, 0.03)
    cx, cy = fit(s, BOARD_W * 0.74, 0.27)
    s.location.x -= cx
    s.location.y -= cy + 0.56
    # A tube border in the second colour, and a short rule between the two lines.
    add_object('border', rounded_rect('border', BOARD_W - 0.34, BOARD_H - 0.34, 0.16, 0.017, glass_second)).location = (0, 0, 0.06)
    return {'tube': (glass_main, tube), 'second': (glass_second, second)}

def set_tubes(parts, on):
    for key, (m, colour) in parts.items():
        t = m.node_tree
        power = t.nodes['power']
        mix = next(n for n in t.nodes if n.bl_idname == 'ShaderNodeMix' and n.data_type == 'RGBA')
        peak = max(colour)
        power.inputs['A'].default_value = (15.0 if key == 'tube' else 6.0) if on else 0
        power.inputs['B'].default_value = (1.9 if key == 'tube' else 1.45) / peak if on else 0
        hot = tuple(c + (1 - c) * 0.6 for c in colour)
        mix.inputs['A'].default_value = (*hot, 1)
        mix.inputs['B'].default_value = (*colour, 1)

def unlit_glass(parts):
    # Swap the emitters for frosted tinted glass so the day picture shows real tubes.
    for key, (m, colour) in parts.items():
        t = m.node_tree
        out = next(n for n in t.nodes if n.bl_idname == 'ShaderNodeOutputMaterial')
        p = t.nodes.new('ShaderNodeBsdfPrincipled')
        pale = tuple(0.62 + 0.3 * c for c in colour)
        p.inputs['Base Color'].default_value = (*pale, 1)
        p.inputs['Roughness'].default_value = 0.18
        for l in list(out.inputs['Surface'].links):
            t.links.remove(l)
        link(t, p.outputs[0], out.inputs['Surface'])

def relit(parts):
    for key, (m, colour) in parts.items():
        t = m.node_tree
        out = next(n for n in t.nodes if n.bl_idname == 'ShaderNodeOutputMaterial')
        e = next(n for n in t.nodes if n.bl_idname == 'ShaderNodeEmission')
        for l in list(out.inputs['Surface'].links):
            t.links.remove(l)
        link(t, e.outputs[0], out.inputs['Surface'])

def make_signs():
    from PIL import Image
    made = fonts()
    day = Image.new('RGB', (TILE_W * COLS, TILE_H * math.ceil(len(SIGNS) / COLS)))
    glow = Image.new('RGB', day.size)
    for index, spec in enumerate(SIGNS):
        if ONLY and spec[0] != ONLY:
            continue
        scene = fresh()
        face = {k: bpy.data.fonts.load(v) for k, v in made.items()}
        parts = build_sign(scene, spec, face)
        cam = bpy.data.cameras.new('cam')
        cam.type = 'ORTHO'
        cam.ortho_scale = BOARD_W
        co = add_object('cam', cam)
        co.location = (0, 0, 5)
        scene.camera = co
        stem = os.path.join(WORK, 'sign%02d' % index)
        # Night: nothing but the tubes.
        world_light(scene, (0, 0, 0), 0)
        set_tubes(parts, True)
        render_to(scene, stem + '-glow.png', TILE_W, TILE_H, 48)
        # Day: tubes off under an overcast sky with a low sun for the shadows the tubes cast.
        unlit_glass(parts)
        world_light(scene, (0.75, 0.82, 1.0), 0.55)
        sun = bpy.data.lights.new('sun', 'SUN')
        sun.energy = 2.2
        sun.angle = math.radians(6)
        so = add_object('sun', sun)
        so.rotation_euler = (math.radians(38), math.radians(-24), 0)
        render_to(scene, stem + '-day.png', TILE_W, TILE_H, 20)
        x, y = (index % COLS) * TILE_W, (index // COLS) * TILE_H
        day.paste(Image.open(stem + '-day.png').convert('RGB'), (x, y))
        glow.paste(Image.open(stem + '-glow.png').convert('RGB'), (x, y))
        print('neon sign', index, spec[0], flush=True)
    day.save(os.path.join(OUT, 'neon-signs.webp'), quality=88, method=6)
    glow.save(os.path.join(OUT, 'neon-glow.webp'), quality=90, method=6)
    return [{'name': s[0], 'line': s[1], 'colour': s[2], 'second': s[3]} for s in SIGNS]


# ---- props --------------------------------------------------------------------------------------
# Modelled with the wall behind at y = 0 and the street towards -y, z up, in metres. The game turns
# that into its own axes (x right along the wall, y up, z out towards the street).
# Every face has a kind, which the game's shader reads from the colour's alpha:
PLAIN, TUBE, SIGN, SCREEN, BEACON, PANEL = 0, 1, 2, 3, 4, 5
# TUBE glows in the colour given to each copy, SIGN carries a tile of the sign atlas (uv 0..1),
# SCREEN is a video wall, BEACON is a red aircraft warning light, PANEL glows in its own colour.
STEEL_DARK, STEEL, ZINC, BLACK = (0.045, 0.05, 0.056), (0.16, 0.17, 0.18), (0.4, 0.42, 0.43), (0.012, 0.013, 0.015)
RUST, CONCRETE, PLASTIC, COPPER = (0.2, 0.085, 0.04), (0.33, 0.32, 0.3), (0.55, 0.55, 0.52), (0.35, 0.16, 0.07)

class Prop:
    def __init__(self, name, mount):
        self.name, self.mount = name, mount
        self.bm = bmesh.new()
        self.layers(self.bm)

    @staticmethod
    def layers(bm):
        return (bm.loops.layers.float_color.get('albedo') or bm.loops.layers.float_color.new('albedo'),
                bm.loops.layers.uv.get('uv') or bm.loops.layers.uv.new('uv'),
                bm.faces.layers.int.get('kind') or bm.faces.layers.int.new('kind'))

    def take(self, part, colour, kind, matrix=None, uv=None):
        col, uvl, kl = self.layers(part)
        if matrix is not None:
            bmesh.ops.transform(part, matrix=matrix, verts=part.verts)
        for f in part.faces:
            f[kl] = kind
            for l in f.loops:
                l[col] = (*colour, 1)
                l[uvl].uv = uv(l.vert.co) if uv else (-1, -1)
        bmesh.ops.recalc_face_normals(part, faces=part.faces)
        tmp = bpy.data.meshes.new('part')
        part.to_mesh(tmp)
        part.free()
        self.bm.from_mesh(tmp)
        bpy.data.meshes.remove(tmp)

    def box(self, size, at, colour, kind=PLAIN, bevel=0.0, turn=None):
        part = bmesh.new()
        bmesh.ops.create_cube(part, size=1, matrix=Matrix.Diagonal((*size, 1)))
        if bevel:
            bmesh.ops.bevel(part, geom=part.edges[:], offset=bevel, segments=1, affect='EDGES', profile=0.5)
        m = Matrix.Translation(at)
        if turn is not None:
            m = m @ turn
        self.take(part, colour, kind, m)

    def rod(self, a, b, radius, colour, kind=PLAIN, sides=6, caps=True):
        a, b = Vector(a), Vector(b)
        part = bmesh.new()
        bmesh.ops.create_cone(part, cap_ends=caps, segments=sides, radius1=radius, radius2=radius, depth=(b - a).length)
        turn = Vector((0, 0, 1)).rotation_difference((b - a).normalized()).to_matrix().to_4x4()
        self.take(part, colour, kind, Matrix.Translation((a + b) / 2) @ turn)

    def cone(self, at, r1, r2, depth, colour, kind=PLAIN, sides=12, turn=None, caps=True):
        part = bmesh.new()
        bmesh.ops.create_cone(part, cap_ends=caps, segments=sides, radius1=r1, radius2=r2, depth=depth)
        m = Matrix.Translation(at)
        if turn is not None:
            m = m @ turn
        self.take(part, colour, kind, m)

    def quad(self, corners, colour, kind=PLAIN, uvs=None):
        part = bmesh.new()
        col, uvl, kl = self.layers(part)
        vs = [part.verts.new(c) for c in corners]
        f = part.faces.new(vs)
        f[kl] = kind
        for i, l in enumerate(f.loops):
            l[col] = (*colour, 1)
            l[uvl].uv = uvs[i] if uvs else (-1, -1)
        tmp = bpy.data.meshes.new('part')
        part.to_mesh(tmp)
        part.free()
        self.bm.from_mesh(tmp)
        bpy.data.meshes.remove(tmp)

    def frame(self, x0, x1, z0, z1, y, radius, colour, kind=TUBE, plane='xz'):
        # A closed rectangle of tube. plane 'xz' faces the street, 'yz' faces along the wall (y is then x).
        P = (lambda u, v: (u, y, v)) if plane == 'xz' else (lambda u, v: (y, u, v))
        for a, b in (((x0, z0), (x1, z0)), ((x1, z0), (x1, z1)), ((x1, z1), (x0, z1)), ((x0, z1), (x0, z0))):
            self.rod(P(*a), P(*b), radius, colour, kind, sides=4, caps=False)

    def tube_path(self, points, radius, colour, kind=TUBE, closed=False):
        c = bpy.data.curves.new('path', 'CURVE')
        c.dimensions = '3D'
        c.bevel_depth = radius
        c.bevel_resolution = 1
        c.use_fill_caps = True
        sp = c.splines.new('POLY')
        sp.points.add(len(points) - 1)
        for p, q in zip(sp.points, points):
            p.co = (*q, 1)
        sp.use_cyclic_u = closed
        o = add_object('path', c)
        dg = bpy.context.evaluated_depsgraph_get()
        tmp = bpy.data.meshes.new_from_object(o.evaluated_get(dg))
        part = bmesh.new()
        part.from_mesh(tmp)
        bpy.data.meshes.remove(tmp)
        bpy.data.objects.remove(o)
        bpy.data.curves.remove(c)
        self.take(part, colour, kind)

def turn_x(deg): return Matrix.Rotation(math.radians(deg), 4, 'X')
def turn_y(deg): return Matrix.Rotation(math.radians(deg), 4, 'Y')
def turn_z(deg): return Matrix.Rotation(math.radians(deg), 4, 'Z')
WHITE = (1, 1, 1)

def prop_board():
    # A fascia sign bolted to a wall. Face 4 x 2 m.
    p = Prop('board', 'wall')
    p.box((4.16, 0.2, 2.16), (0, -0.16, 0), STEEL_DARK, bevel=0.025)
    p.quad([(-2, -0.262, -1), (2, -0.262, -1), (2, -0.262, 1), (-2, -0.262, 1)], WHITE, SIGN, [(0, 0), (1, 0), (1, 1), (0, 1)])
    p.frame(-2.05, 2.05, -1.05, 1.05, -0.285, 0.028, WHITE)
    for x in (-1.6, 1.6):
        for z in (-0.8, 0.8):
            p.box((0.09, 0.07, 0.09), (x, -0.03, z), ZINC)
    p.box((4.3, 0.36, 0.035), (0, -0.2, 1.13), STEEL, turn=turn_x(-8))        # rain hood
    p.box((0.16, 0.08, 0.22), (1.7, -0.04, -1.25), PLASTIC, bevel=0.01)        # junction box
    p.rod((1.7, -0.035, -1.36), (1.7, -0.035, -2.6), 0.022, STEEL_DARK)        # conduit down the wall
    p.rod((1.7, -0.035, -1.08), (1.7, -0.1, -1.08), 0.022, STEEL_DARK)
    return p

def prop_blade():
    # A sign standing out from the wall, read from both directions along the street. Faces 1.3 x 2.6 m.
    p = Prop('blade', 'wall')
    p.box((0.24, 1.36, 2.66), (0, -0.93, 0), STEEL_DARK, bevel=0.025)
    # The atlas tile lies on its side and reads from the bottom up, on both faces.
    p.quad([(0.122, -0.28, -1.3), (0.122, -0.28, 1.3), (0.122, -1.58, 1.3), (0.122, -1.58, -1.3)], WHITE, SIGN, [(0, 0), (1, 0), (1, 1), (0, 1)])
    p.quad([(-0.122, -1.58, -1.3), (-0.122, -1.58, 1.3), (-0.122, -0.28, 1.3), (-0.122, -0.28, -1.3)], WHITE, SIGN, [(0, 0), (1, 0), (1, 1), (0, 1)])
    for x in (0.145, -0.145):
        p.frame(-1.61, -0.25, -1.33, 1.33, x, 0.024, WHITE, plane='yz')
    for z in (-1.0, 1.0):
        p.box((0.07, 0.3, 0.07), (0, -0.13, z), ZINC)
        p.box((0.3, 0.02, 0.3), (0, -0.01, z), ZINC, bevel=0.004)
    p.rod((0, -0.01, 2.0), (0, -1.5, 1.34), 0.012, ZINC, sides=4)             # stay rod
    p.box((0.3, 1.42, 0.035), (0, -0.93, 1.36), STEEL)                         # cap
    p.rod((0.06, -0.03, -1.0), (0.06, -0.03, -2.4), 0.02, STEEL_DARK)
    return p

def prop_roofboard():
    # A billboard on a steel frame at the edge of a flat roof. Face 6 x 3 m. Origin on the roof.
    p = Prop('roofboard', 'roof')
    p.box((6.24, 0.3, 3.24), (0, 0, 3.2), STEEL_DARK, bevel=0.03)
    p.quad([(-3, -0.152, 1.7), (3, -0.152, 1.7), (3, -0.152, 4.7), (-3, -0.152, 4.7)], WHITE, SIGN, [(0, 0), (1, 0), (1, 1), (0, 1)])
    p.frame(-3.07, 3.07, 1.63, 4.77, -0.175, 0.035, WHITE)
    for x in (-2.5, 0, 2.5):
        p.box((0.12, 0.12, 1.6), (x, 0, 0.8), STEEL)
        p.rod((x, 1.9, 0.05), (x, 0.16, 3.9), 0.05, STEEL)                    # back stay
        p.box((0.3, 0.3, 0.04), (x, 1.9, 0.02), ZINC)
        p.box((0.3, 0.3, 0.04), (x, 0, 0.02), ZINC)
    for a, b in ((-2.5, 0), (0, 2.5)):
        p.rod((a, 0, 0.1), (b, 0, 1.5), 0.025, STEEL, sides=4)                # cross bracing
        p.rod((b, 0, 0.1), (a, 0, 1.5), 0.025, STEEL, sides=4)
    p.box((6.2, 0.55, 0.04), (0, 0.5, 1.5), ZINC)                              # service walk
    p.rod((-3.1, 0.76, 2.5), (3.1, 0.76, 2.5), 0.02, ZINC, sides=4)
    for x in (-3.1, -1.55, 0, 1.55, 3.1):
        p.rod((x, 0.76, 1.5), (x, 0.76, 2.5), 0.02, ZINC, sides=4)
    for x in (-2, 0, 2):                                                       # lamps over the face
        p.rod((x, -0.1, 4.8), (x, -0.9, 5.0), 0.02, STEEL_DARK, sides=4)
        p.box((0.34, 0.16, 0.08), (x, -0.95, 5.0), STEEL_DARK, turn=turn_x(25))
        p.quad([(x - 0.14, -0.9, 4.93), (x - 0.14, -1.02, 4.99), (x + 0.14, -1.02, 4.99), (x + 0.14, -0.9, 4.93)], (1.0, 0.86, 0.62), PANEL)
    return p

def prop_screen():
    # A video wall, 8 x 4.5 m, with a service gantry below it.
    p = Prop('screen', 'wall')
    p.box((8.3, 0.3, 4.8), (0, -0.16, 0), BLACK, bevel=0.03)
    p.quad([(-4, -0.312, -2.25), (4, -0.312, -2.25), (4, -0.312, 2.25), (-4, -0.312, 2.25)], WHITE, SCREEN, [(0, 0), (1, 0), (1, 1), (0, 1)])
    p.box((8.3, 0.7, 0.05), (0, -0.4, -2.52), ZINC)
    p.rod((-4.15, -0.74, -1.6), (4.15, -0.74, -1.6), 0.022, ZINC, sides=4)
    for i in range(7):
        x = -4.15 + i * 8.3 / 6
        p.rod((x, -0.74, -2.5), (x, -0.74, -1.6), 0.022, ZINC, sides=4)
    for x in (-3.4, 3.4):
        p.box((0.2, 0.12, 0.5), (x, -0.06, 2.6), STEEL)
        p.box((0.2, 0.12, 0.5), (x, -0.06, -2.9), STEEL)
    p.box((0.5, 0.26, 0.7), (4.4, -0.14, -1.9), STEEL, bevel=0.015)            # power cabinet
    p.quad([(4.3, -0.272, -1.7), (4.36, -0.272, -1.7), (4.36, -0.272, -1.64), (4.3, -0.272, -1.64)], (0.2, 1.0, 0.4), PANEL)
    p.rod((4.4, -0.04, -2.25), (4.4, -0.04, -4.2), 0.03, STEEL_DARK)
    return p

def prop_vending():
    # A vending machine standing against a wall. Origin on the ground at the wall.
    p = Prop('vending', 'ground')
    p.box((1.12, 0.82, 0.06), (0, -0.45, 0.03), BLACK)
    p.box((1.1, 0.8, 1.94), (0, -0.45, 1.03), (0.03, 0.05, 0.11), bevel=0.03)
    y = -0.853
    p.quad([(-0.47, y, 0.72), (0.2, y, 0.72), (0.2, y, 1.72), (-0.47, y, 1.72)], (0.5, 0.82, 1.0), PANEL)
    tins = [(1.0, 0.2, 0.25), (0.2, 0.9, 1.0), (1.0, 0.8, 0.15), (0.3, 1.0, 0.45), (1.0, 0.35, 0.85), (0.95, 0.5, 0.1)]
    for row in range(4):
        z = 0.78 + row * 0.24
        p.box((0.69, 0.03, 0.02), (-0.135, y - 0.012, z - 0.012), BLACK)
        for k in range(6):
            x = -0.43 + k * 0.108
            c = tins[(k * 5 + row * 3) % len(tins)]
            p.quad([(x, y - 0.004, z), (x + 0.07, y - 0.004, z), (x + 0.07, y - 0.004, z + 0.15), (x, y - 0.004, z + 0.15)], tuple(v * 0.55 for v in c), PANEL)
    # Brand strip: the name band of an atlas tile.
    p.quad([(-0.5, y, 1.77), (0.5, y, 1.77), (0.5, y, 1.97), (-0.5, y, 1.97)], WHITE, SIGN, [(0.02, 0.44), (0.98, 0.44), (0.98, 0.84), (0.02, 0.84)])
    p.box((0.24, 0.03, 0.62), (0.37, y + 0.005, 1.25), BLACK, bevel=0.008)
    p.quad([(0.29, y - 0.012, 1.38), (0.45, y - 0.012, 1.38), (0.45, y - 0.012, 1.5), (0.29, y - 0.012, 1.5)], WHITE, TUBE)
    for i in range(3):
        for j in range(3):
            p.box((0.035, 0.012, 0.035), (0.32 + i * 0.05, y - 0.014, 1.12 + j * 0.06), STEEL)
    p.box((0.62, 0.03, 0.22), (-0.135, y + 0.002, 0.42), BLACK, bevel=0.008)
    p.quad([(-0.4, y - 0.014, 0.34), (0.13, y - 0.014, 0.34), (0.13, y - 0.014, 0.5), (-0.4, y - 0.014, 0.5)], (0.02, 0.02, 0.025))
    for x in (-0.535, 0.535):
        p.rod((x, y - 0.01, 0.12), (x, y - 0.01, 1.95), 0.014, WHITE, TUBE, sides=4)
    return p

def prop_aircon():
    # A split air-conditioner condenser on wall brackets, with its pipes.
    p = Prop('aircon', 'wall')
    p.box((0.9, 0.34, 0.62), (0, -0.23, 0), PLASTIC, bevel=0.02)
    p.cone((-0.14, -0.405, 0), 0.25, 0.25, 0.02, (0.03, 0.03, 0.035), sides=14, turn=turn_x(90))
    p.cone((-0.14, -0.42, 0), 0.07, 0.05, 0.02, PLASTIC, sides=8, turn=turn_x(90))
    for a in range(0, 180, 45):
        p.box((0.5, 0.012, 0.014), (-0.14, -0.418, 0), ZINC, turn=turn_y(a))
    for i in range(5):
        p.box((0.2, 0.012, 0.02), (0.3, -0.402, -0.2 + i * 0.1), (0.25, 0.25, 0.24))
    for x in (-0.33, 0.33):
        p.box((0.04, 0.44, 0.04), (x, -0.22, -0.33), ZINC)
        p.rod((x, -0.01, -0.33), (x, -0.4, -0.33), 0.001, ZINC, sides=3, caps=False)
        p.rod((x, -0.02, -0.7), (x, -0.4, -0.35), 0.014, ZINC, sides=4)
    p.rod((0.36, -0.035, -0.1), (0.36, -0.035, -2.3), 0.022, (0.5, 0.5, 0.48))
    p.rod((0.41, -0.03, -0.1), (0.41, -0.03, -2.3), 0.012, COPPER, sides=4)
    p.quad([(0.3, -0.402, 0.22), (0.34, -0.402, 0.22), (0.34, -0.402, 0.25), (0.3, -0.402, 0.25)], (0.2, 1.0, 0.4), PANEL)
    return p

def prop_arrow():
    # Bent glass: an arrow pointing down at a doorway, with two chevrons, on a light steel frame.
    p = Prop('arrow', 'wall')
    y = -0.11
    arrow = [(-0.16, 0.9), (0.16, 0.9), (0.16, 0.25), (0.42, 0.25), (0, -0.3), (-0.42, 0.25), (-0.16, 0.25)]
    p.tube_path([(x, y, z) for x, z in arrow], 0.026, WHITE, TUBE, closed=True)
    for dz in (-0.3, -0.58):
        p.tube_path([(-0.42, y, -0.1 + dz), (0, y, -0.62 + dz), (0.42, y, -0.1 + dz)], 0.026, WHITE, TUBE)
    for z in (0.7, -0.75):
        p.box((0.96, 0.03, 0.03), (0, -0.03, z), STEEL)
    for x in (-0.44, 0.44):
        p.box((0.03, 0.03, 1.5), (x, -0.03, -0.03), STEEL)
    for x, z in ((0, 0.9), (0, -0.3), (0, -0.92), (0, -1.2)):
        p.rod((x, -0.03, z), (x, y, z), 0.01, ZINC, sides=4, caps=False)
    p.box((0.14, 0.07, 0.2), (0.44, -0.04, -0.95), BLACK, bevel=0.008)          # transformer
    return p

def prop_pylon():
    # A lattice mast with a ring of projectors on top: the game draws the hologram above it.
    p = Prop('pylon', 'ground')
    p.box((1.3, 1.3, 0.5), (0, 0, 0.25), CONCRETE, bevel=0.05)
    H, half = 7.0, 0.3
    for sx in (-1, 1):
        for sy in (-1, 1):
            p.box((0.07, 0.07, H), (sx * half, sy * half, 0.5 + H / 2), STEEL)
    for i in range(5):
        z0, z1 = 0.5 + i * 1.4, 0.5 + (i + 1) * 1.4
        flip = 1 if i % 2 else -1
        for sx, sy in ((1, 0), (-1, 0), (0, 1), (0, -1)):
            if sx:
                a, b = (sx * half, -half * flip, z0), (sx * half, half * flip, z1)
                p.box((0.03, 0.66, 0.03), (sx * half, 0, z1), STEEL)
            else:
                a, b = (-half * flip, sy * half, z0), (half * flip, sy * half, z1)
                p.box((0.66, 0.03, 0.03), (0, sy * half, z1), STEEL)
            p.rod(a, b, 0.016, STEEL, sides=4, caps=False)
    p.box((1.1, 1.1, 0.1), (0, 0, 7.55), STEEL_DARK, bevel=0.02)
    ring = bmesh.new()
    bmesh.ops.create_circle(ring, segments=14, radius=0.75)
    c = [v.co.copy() for v in ring.verts]
    ring.free()
    p.tube_path([(v.x, v.y, 7.78) for v in c], 0.05, WHITE, TUBE, closed=True)
    for k in range(4):
        a = math.radians(45 + 90 * k)
        x, yy = 0.5 * math.cos(a), 0.5 * math.sin(a)
        p.box((0.2, 0.2, 0.26), (x, yy, 7.73), BLACK, bevel=0.02, turn=turn_z(45 + 90 * k))
        p.quad([(x - 0.06, yy - 0.06, 7.862), (x + 0.06, yy - 0.06, 7.862), (x + 0.06, yy + 0.06, 7.862), (x - 0.06, yy + 0.06, 7.862)], WHITE, TUBE)
        p.rod((x, yy, 7.6), (0.75 * math.cos(a), 0.75 * math.sin(a), 7.78), 0.015, STEEL, sides=4, caps=False)
    p.box((0.5, 0.3, 0.8), (0, -0.48, 0.95), STEEL, bevel=0.015)                # control cabinet
    p.quad([(-0.15, -0.632, 1.15), (0.15, -0.632, 1.15), (0.15, -0.632, 1.25), (-0.15, -0.632, 1.25)], WHITE, TUBE)
    return p

def prop_roofkit():
    # What stands on a tower roof: plant, a mast with antennas and a dish, and a warning light.
    p = Prop('roofkit', 'roof')
    p.box((1.4, 0.8, 1.1), (0, 0, 0.55), (0.3, 0.31, 0.3), bevel=0.02)
    p.box((0.02, 0.6, 0.9), (0.705, 0, 0.55), STEEL_DARK)
    p.cone((-0.35, 0, 1.18), 0.16, 0.16, 0.18, ZINC, sides=10)
    p.cone((-0.35, 0, 1.3), 0.24, 0.1, 0.1, ZINC, sides=10)
    p.box((1.0, 1.0, 0.8), (-1.5, 0.1, 0.45), PLASTIC, bevel=0.02)
    p.cone((-1.5, 0.1, 0.86), 0.4, 0.4, 0.03, (0.03, 0.03, 0.035), sides=14)
    p.box((1.1, 1.1, 0.05), (-1.5, 0.1, 0.025), ZINC)
    mx = 1.1
    p.rod((mx, 0, 0), (mx, 0, 6.0), 0.05, ZINC, sides=6)
    p.box((0.4, 0.4, 0.04), (mx, 0, 0.02), ZINC)
    for k in range(3):
        a = math.radians(90 + 120 * k)
        dx, dy = math.cos(a), math.sin(a)
        p.rod((mx, 0, 4.2), (mx + dx * 0.28, dy * 0.28, 4.2), 0.02, ZINC, sides=4)
        p.rod((mx, 0, 5.2), (mx + dx * 0.28, dy * 0.28, 5.2), 0.02, ZINC, sides=4)
        p.box((0.16, 0.09, 1.4), (mx + dx * 0.3, dy * 0.3, 4.7), (0.62, 0.62, 0.6), bevel=0.01, turn=turn_z(math.degrees(a) + 90))
        p.rod((mx, 0, 2.6), (mx + dx * 1.6, dy * 1.6, 0.02), 0.006, STEEL, sides=3, caps=False)   # guy wires
    p.cone((mx, -0.3, 3.2), 0.5, 0.06, 0.22, (0.6, 0.6, 0.58), sides=14, turn=turn_x(-90))
    p.rod((mx, -0.05, 3.2), (mx, -0.55, 3.2), 0.015, STEEL, sides=4)
    p.cone((mx, 0, 6.1), 0.07, 0.07, 0.2, (1.0, 0.08, 0.05), BEACON, sides=8)
    p.cone((mx, 0, 6.22), 0.07, 0.01, 0.05, (1.0, 0.08, 0.05), BEACON, sides=8)
    return p

PROPS = [prop_board, prop_blade, prop_roofboard, prop_screen, prop_vending, prop_aircon, prop_arrow, prop_pylon, prop_roofkit]

def bake_occlusion(scene, obj, mount):
    # What is behind or beneath the prop shades it too.
    size = 40
    if mount == 'free':
        # A loose piece tumbles: nothing stands behind or under it.
        return _bake(scene, obj)
    back = bpy.data.meshes.new('occluder')
    bm = bmesh.new()
    bmesh.ops.create_grid(bm, x_segments=1, y_segments=1, size=size)
    bm.to_mesh(back); bm.free()
    o = add_object('occluder', back)
    if mount == 'wall':
        o.rotation_euler = (math.radians(90), 0, 0)
        o.location = (0, 0.002, 0)
    else:
        o.location = (0, 0, -0.002)
        if mount == 'ground':
            wall = add_object('occluder2', back.copy())
            wall.rotation_euler = (math.radians(90), 0, 0)
            wall.location = (0, 0.002, 0)
    return _bake(scene, obj)

def _bake(scene, obj):
    mesh = obj.data
    ao = mesh.color_attributes.new('ao', 'FLOAT_COLOR', 'CORNER')
    mesh.color_attributes.active_color = ao
    mesh.color_attributes.render_color_index = mesh.color_attributes.find('ao')
    mesh.materials.append(principled('bake', (0.8, 0.8, 0.8), 0.8))
    bpy.context.view_layer.objects.active = obj
    for other in scene.objects:
        other.select_set(other is obj)
    scene.cycles.samples = 48
    scene.cycles.bake_type = 'AO'
    scene.render.bake.target = 'VERTEX_COLORS'
    bpy.ops.object.bake(type='AO')
    return ao

def finish(p, scene, lit_from=1):
    # Faces of kind lit_from and above give off light and take no baked shade.
    bm = p.bm
    bmesh.ops.triangulate(bm, faces=bm.faces[:])
    # Bevels and round sections shade smooth, hard corners stay hard.
    for f in bm.faces:
        f.smooth = True
    for e in bm.edges:
        e.smooth = len(e.link_faces) == 2 and e.calc_face_angle(3.14) < math.radians(38) and e.link_faces[0][bm.faces.layers.int['kind']] == e.link_faces[1][bm.faces.layers.int['kind']]
    mesh = bpy.data.meshes.new(p.name)
    bm.to_mesh(mesh)
    bm.free()
    obj = add_object(p.name, mesh)
    bake_occlusion(scene, obj, p.mount)
    mesh = obj.data
    n = len(mesh.loops)
    co = np.zeros(len(mesh.vertices) * 3, np.float32); mesh.vertices.foreach_get('co', co); co = co.reshape(-1, 3)
    vi = np.zeros(n, np.int32); mesh.loops.foreach_get('vertex_index', vi)
    nrm = np.zeros(n * 3, np.float32); mesh.corner_normals.foreach_get('vector', nrm); nrm = nrm.reshape(-1, 3)
    alb = np.zeros(n * 4, np.float32); mesh.color_attributes['albedo'].data.foreach_get('color', alb); alb = alb.reshape(-1, 4)
    occ = np.zeros(n * 4, np.float32); mesh.color_attributes['ao'].data.foreach_get('color', occ); occ = occ.reshape(-1, 4)
    uv = np.zeros(n * 2, np.float32); mesh.uv_layers['uv'].data.foreach_get('uv', uv); uv = uv.reshape(-1, 2)
    kind = np.zeros(len(mesh.polygons), np.int32); mesh.attributes['kind'].data.foreach_get('value', kind)
    start = np.zeros(len(mesh.polygons), np.int32); mesh.polygons.foreach_get('loop_start', start)
    loop_kind = np.zeros(n, np.int32)
    for f, s0 in enumerate(start):
        loop_kind[s0:s0 + 3] = kind[f]
    pos = co[vi]
    shade = np.clip(0.22 + 0.9 * occ[:, :1] ** 1.3, 0, 1)
    lit = loop_kind[:, None] >= lit_from
    colour = np.where(lit, alb[:, :3], alb[:, :3] * shade)
    # To the game's axes: x stays, up is y, out from the wall is +z.
    P = np.stack([pos[:, 0], pos[:, 2], -pos[:, 1]], 1)
    N = np.stack([nrm[:, 0], nrm[:, 2], -nrm[:, 1]], 1)
    C = np.concatenate([np.sqrt(np.clip(colour, 0, 1)), loop_kind[:, None] / 7.0], 1)
    rows = np.concatenate([np.round(P, 4), np.round(N, 2), np.round(C, 3), np.round(uv, 4)], 1)
    uniq, inverse = np.unique(rows, axis=0, return_inverse=True)
    index = inverse.reshape(-1).astype(np.uint32)
    out = {
        'position': uniq[:, 0:3].astype(np.float32),
        'normal': np.clip(np.round(uniq[:, 3:6] * 127), -127, 127).astype(np.int8),
        'colour': np.clip(np.round(uniq[:, 6:10] * 255), 0, 255).astype(np.uint8),
        'uv': uniq[:, 10:12].astype(np.float32),
        'index': index.astype(np.uint16 if len(uniq) < 65536 else np.uint32),
    }
    return obj, out

def make_props():
    blob = bytearray()
    listing = []
    for build in PROPS:
        scene = fresh()
        world_light(scene, (1, 1, 1), 1)
        p = build()
        if ONLY and p.name != ONLY:
            continue
        obj, data = finish(p, scene)
        entry = {'name': p.name, 'mount': p.mount, 'vertices': int(len(data['position'])), 'triangles': int(len(data['index']) // 3)}
        lo, hi = data['position'].min(0), data['position'].max(0)
        entry['min'] = [round(float(v), 3) for v in lo]
        entry['max'] = [round(float(v), 3) for v in hi]
        for key, arr in data.items():
            while len(blob) % 4:
                blob.append(0)
            entry[key] = [len(blob), int(arr.size)]
            blob += arr.tobytes()
        listing.append(entry)
        print('neon prop', p.name, entry['vertices'], 'vertices', entry['triangles'], 'triangles', flush=True)
        if '--blend' in argv:
            bpy.ops.wm.save_as_mainfile(filepath=os.path.join(WORK, p.name + '.blend'))
    with open(os.path.join(OUT, 'neon-props.bin'), 'wb') as f:
        f.write(bytes(blob))
    return listing

# ---- wet tar ------------------------------------------------------------------------------------
def make_tar(size=512):
    # Stone chips in bitumen, with shallow hollows where rain stands. The pattern is laid on a torus
    # in four dimensions, so the tile repeats without a seam in both directions.
    from PIL import Image
    scene = fresh()
    mesh = bpy.data.meshes.new('tar')
    bm = bmesh.new()
    bmesh.ops.create_grid(bm, x_segments=1, y_segments=1, size=1)
    uvl = bm.loops.layers.uv.new('uv')
    for f in bm.faces:
        for l in f.loops:
            l[uvl].uv = ((l.vert.co.x + 1) / 2, (l.vert.co.y + 1) / 2)
    bm.to_mesh(mesh); bm.free()
    obj = add_object('tar', mesh)
    m, t = material('tar')
    mesh.materials.append(m)
    N = t.nodes
    uvn = N.new('ShaderNodeTexCoord')
    sep = N.new('ShaderNodeSeparateXYZ')
    link(t, uvn.outputs['UV'], sep.inputs[0])
    def trig(op, src):
        k = N.new('ShaderNodeMath'); k.operation = 'MULTIPLY'; k.inputs[1].default_value = 2 * math.pi
        link(t, src, k.inputs[0])
        f = N.new('ShaderNodeMath'); f.operation = op
        link(t, k.outputs[0], f.inputs[0])
        return f.outputs[0]
    ring = N.new('ShaderNodeCombineXYZ')
    link(t, trig('COSINE', sep.outputs['X']), ring.inputs['X'])
    link(t, trig('SINE', sep.outputs['X']), ring.inputs['Y'])
    link(t, trig('COSINE', sep.outputs['Y']), ring.inputs['Z'])
    w = trig('SINE', sep.outputs['Y'])
    def noise(scale, detail=3.0, rough=0.5):
        n = N.new('ShaderNodeTexNoise'); n.noise_dimensions = '4D'
        n.inputs['Scale'].default_value = scale; n.inputs['Detail'].default_value = detail; n.inputs['Roughness'].default_value = rough
        link(t, ring.outputs[0], n.inputs['Vector']); link(t, w, n.inputs['W'])
        return n.outputs[0]
    def cells(scale, feature):
        v = N.new('ShaderNodeTexVoronoi'); v.voronoi_dimensions = '4D'; v.feature = feature
        v.inputs['Scale'].default_value = scale
        link(t, ring.outputs[0], v.inputs['Vector']); link(t, w, v.inputs['W'])
        return v.outputs['Distance']
    rgb = N.new('ShaderNodeCombineColor')
    def ranged(src, a, b):
        r = N.new('ShaderNodeMapRange'); r.interpolation_type = 'SMOOTHSTEP'
        r.inputs['From Min'].default_value = a; r.inputs['From Max'].default_value = b
        link(t, src, r.inputs['Value'])
        return r.outputs[0]
    # R: stone chips (rounded tops, bitumen between). G: a second, finer layer of grit.
    # B: broad hollows.
    link(t, ranged(cells(9.0, 'DISTANCE_TO_EDGE'), 0.0, 0.16), rgb.inputs[0])
    link(t, ranged(cells(21.0, 'DISTANCE_TO_EDGE'), 0.0, 0.2), rgb.inputs[1])
    link(t, noise(0.55, 3.0, 0.55), rgb.inputs[2])
    e = N.new('ShaderNodeEmission')
    link(t, rgb.outputs[0], e.inputs['Color'])
    out = N.new('ShaderNodeOutputMaterial')
    link(t, e.outputs[0], out.inputs['Surface'])
    img = bpy.data.images.new('tar', size, size, alpha=False, float_buffer=True, is_data=True)
    tex = N.new('ShaderNodeTexImage')
    tex.image = img
    N.active = tex
    bpy.context.view_layer.objects.active = obj
    obj.select_set(True)
    scene.cycles.samples = 12
    scene.cycles.use_denoising = False
    scene.render.bake.target = 'IMAGE_TEXTURES'
    scene.render.bake.margin = 0
    bpy.ops.object.bake(type='EMIT')
    px = np.zeros(size * size * 4, np.float32)
    img.pixels.foreach_get(px)
    px = px.reshape(size, size, 4)[::-1]
    height = 0.7 * px[..., 0] + 0.3 * px[..., 1]
    # Slope of the stone surface, wrapping at the edges. Texture v runs up, image rows run down.
    dx = (np.roll(height, -1, 1) - np.roll(height, 1, 1)) * 0.5
    dy = (np.roll(height, 1, 0) - np.roll(height, -1, 0)) * 0.5
    k = 5.0
    nx, ny = -dx * k, -dy * k
    ln = np.sqrt(nx * nx + ny * ny + 1)
    hollow = px[..., 2]
    hollow = (hollow - hollow.min()) / max(1e-6, hollow.max() - hollow.min())
    out_px = np.stack([nx / ln * 0.5 + 0.5, ny / ln * 0.5 + 0.5, hollow], 2)
    Image.fromarray(np.clip(out_px * 255 + 0.5, 0, 255).astype(np.uint8), 'RGB').save(os.path.join(OUT, 'neon-tar.webp'), quality=92, method=6)
    Image.fromarray(np.clip(height * 255, 0, 255).astype(np.uint8), 'L').save(os.path.join(WORK, 'tar-height.png'))
    print('neon tar', size, flush=True)
    return {'size': size, 'channels': 'R,G normal x,y of the stone; B standing water'}

if __name__ == '__main__':
    index_path = os.path.join(OUT, 'neon-props.json')
    report = json.load(open(index_path)) if os.path.exists(index_path) else {}
    if 'signs' in STAGES:
        report['signs'] = make_signs()
        report['atlas'] = {'columns': COLS, 'rows': math.ceil(len(SIGNS) / COLS), 'tile': [TILE_W, TILE_H]}
    if 'props' in STAGES:
        report['props'] = make_props()
        report['kinds'] = ['plain', 'tube', 'sign', 'screen', 'beacon', 'panel']
    if 'tar' in STAGES:
        report['tar'] = make_tar()
    if not ONLY:
        with open(index_path, 'w') as f:
            json.dump(report, f, separators=(',', ':'))
    print('neon done', STAGES, OUT, flush=True)
