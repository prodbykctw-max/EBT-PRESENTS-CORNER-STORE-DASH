# The loading cutscene's comic panels (Dec 27 2026, owner: "while the game loads we can be playing a cutscene": he jumps out of a
# girl's apartment window, the bully is waiting, thinks he has money for the corner store, but all he has is the EBT card).
# Rendered in Blender from the game's own character (public/drive/character.glb; the bully is the same model recoloured the way
# public/drive/people.js does it) on a built street at dusk, with the drive's hand-built corner-store row (hero.glb) and props.
#   python3 tools-story/build_panels.py [panel ...] [--preview]      -> tools-story/out/p<N>.png
import bpy, math, sys, os
from mathutils import Vector, Matrix, Euler

REPO = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
DRIVE = os.path.join(REPO, 'public', 'drive')
OUT = os.path.join(REPO, 'tools-story', 'out'); os.makedirs(OUT, exist_ok=True)
ARGS = [a for a in sys.argv[1:] if not a.startswith('--')]
PREVIEW = '--preview' in sys.argv
W, H = (360, 640) if PREVIEW else (720, 1280)
MODEL_H, PLAYER_H, BULLY_H = 0.989, 1.70, 1.88

def reset():
    bpy.ops.wm.read_factory_settings(use_empty=True)
    sc = bpy.context.scene
    sc.render.engine = 'CYCLES'; sc.cycles.device = 'CPU'
    sc.cycles.samples = 24 if PREVIEW else 64; sc.cycles.use_denoising = True
    sc.render.resolution_x, sc.render.resolution_y = W, H; sc.render.resolution_percentage = 100
    sc.view_settings.view_transform = 'AgX'; sc.view_settings.look = 'AgX - Medium High Contrast'
    sc.render.film_transparent = False
    sc.render.use_freestyle = True; sc.render.line_thickness_mode = 'ABSOLUTE'; sc.render.line_thickness = 1.6 if PREVIEW else 2.4
    fs = sc.view_layers[0].freestyle_settings
    ls = fs.linesets[0] if len(fs.linesets) else fs.linesets.new('ink')
    if ls.linestyle is None: ls.linestyle = bpy.data.linestyles.new('ink')
    ls.select_by_visibility = True; ls.select_by_edge_types = True; ls.select_silhouette = True; ls.select_border = True; ls.select_crease = False; ls.select_contour = True; ls.select_external_contour = True
    ls.linestyle.color = (0.04, 0.03, 0.06); ls.linestyle.thickness = 1.0
    sc.view_layers[0].freestyle_settings.crease_angle = math.radians(120)
    col = bpy.data.collections.new('people'); sc.collection.children.link(col)
    ls.select_by_collection = True; ls.collection = col; ls.collection_negation = 'EXCLUSIVE'
    return sc

def mat(name, rgb, rough=0.8, metal=0.0, emit=None, estr=0.0):
    m = bpy.data.materials.new(name); m.use_nodes = True; b = m.node_tree.nodes['Principled BSDF']
    b.inputs['Base Color'].default_value = (*rgb, 1); b.inputs['Roughness'].default_value = rough; b.inputs['Metallic'].default_value = metal
    if emit: b.inputs['Emission Color'].default_value = (*emit, 1); b.inputs['Emission Strength'].default_value = estr
    return m

def brick_mat(name, a, b, mortar):
    m = bpy.data.materials.new(name); m.use_nodes = True; nt = m.node_tree; N = nt.nodes
    bsdf = N['Principled BSDF']; bsdf.inputs['Roughness'].default_value = 0.92
    tc = N.new('ShaderNodeTexCoord'); br = N.new('ShaderNodeTexBrick')
    br.inputs['Color1'].default_value = (*a, 1); br.inputs['Color2'].default_value = (*b, 1); br.inputs['Mortar'].default_value = (*mortar, 1)
    br.inputs['Scale'].default_value = 1.0; br.inputs['Mortar Size'].default_value = 0.012; br.inputs['Brick Width'].default_value = 0.24; br.inputs['Row Height'].default_value = 0.08
    nz = N.new('ShaderNodeTexNoise'); nz.inputs['Scale'].default_value = 3.0
    mix = N.new('ShaderNodeMix'); mix.data_type = 'RGBA'; mix.blend_type = 'MULTIPLY'; mix.inputs['Factor'].default_value = 0.35
    sep = N.new('ShaderNodeSeparateXYZ'); com = N.new('ShaderNodeCombineXYZ'); nt.links.new(tc.outputs['Object'], sep.inputs['Vector'])
    nt.links.new(sep.outputs['X'], com.inputs['X']); nt.links.new(sep.outputs['Z'], com.inputs['Y']); nt.links.new(sep.outputs['Y'], com.inputs['Z'])   # the wall is an XZ face
    nt.links.new(com.outputs['Vector'], br.inputs['Vector']); nt.links.new(com.outputs['Vector'], nz.inputs['Vector'])
    nt.links.new(br.outputs['Color'], mix.inputs['A']); nt.links.new(nz.outputs['Color'], mix.inputs['B'])
    nt.links.new(mix.outputs['Result'], bsdf.inputs['Base Color'])
    bump = N.new('ShaderNodeBump'); bump.inputs['Strength'].default_value = 0.25
    nt.links.new(br.outputs['Fac'], bump.inputs['Height']); nt.links.new(bump.outputs['Normal'], bsdf.inputs['Normal'])
    return m

def box(name, size, loc, m, rot=(0, 0, 0)):
    bpy.ops.mesh.primitive_cube_add(size=1, location=loc, rotation=rot); o = bpy.context.object; o.name = name
    o.scale = size; bpy.ops.object.transform_apply(scale=True); o.data.materials.append(m); return o

def plane(name, size, loc, m, rot=(0, 0, 0)):
    bpy.ops.mesh.primitive_plane_add(size=1, location=loc, rotation=rot); o = bpy.context.object; o.name = name
    o.scale = (size[0], size[1], 1); bpy.ops.object.transform_apply(scale=True); o.data.materials.append(m); return o

def import_glb(path):
    before = set(bpy.data.objects); bpy.ops.import_scene.gltf(filepath=path)
    return [o for o in bpy.data.objects if o not in before]

# ---------------------------------------------------------------- the people
def bully_nodes(m):
    """people.js makeBullyMaterial in nodes: white tee -> red hoodie, denim -> charcoal, red kicks -> black, by body height."""
    nt = m.node_tree; N = nt.nodes; L = nt.links
    tex = [n for n in N if n.type == 'TEX_IMAGE'][0]; bsdf = [n for n in N if n.type == 'BSDF_PRINCIPLED'][0]
    gam = N.new('ShaderNodeGamma'); gam.inputs['Gamma'].default_value = 1 / 2.2; L.new(tex.outputs['Color'], gam.inputs['Color'])
    hsv = N.new('ShaderNodeSeparateColor'); hsv.mode = 'HSV'; L.new(gam.outputs['Color'], hsv.inputs['Color'])
    tc = N.new('ShaderNodeTexCoord'); xyz = N.new('ShaderNodeSeparateXYZ'); L.new(tc.outputs['Object'], xyz.inputs['Vector'])
    def mth(op, a, b=None):
        n = N.new('ShaderNodeMath'); n.operation = op
        for i, v in enumerate((a, b)):
            if v is None: continue
            if isinstance(v, (int, float)): n.inputs[i].default_value = v
            else: L.new(v, n.inputs[i])
        return n.outputs[0]
    fy = mth('SUBTRACT', 1.0, mth('DIVIDE', xyz.outputs['Z'], MODEL_H))
    h, s, v = hsv.outputs['Red'], hsv.outputs['Green'], hsv.outputs['Blue']
    tee = mth('MULTIPLY', mth('MULTIPLY', mth('GREATER_THAN', fy, 0.2), mth('LESS_THAN', fy, 0.64)), mth('MULTIPLY', mth('LESS_THAN', s, 0.2), mth('GREATER_THAN', v, 0.55)))
    X, Yb, Z = xyz.outputs['X'], xyz.outputs['Y'], xyz.outputs['Z']   # (Blender's object space: glTF x, -z, y)
    patch = mth('MULTIPLY', mth('MULTIPLY', mth('GREATER_THAN', X, 0.012), mth('LESS_THAN', X, 0.108)),
                mth('MULTIPLY', mth('MULTIPLY', mth('GREATER_THAN', Z, 0.618), mth('LESS_THAN', Z, 0.685)), mth('LESS_THAN', Yb, -0.015)))   # the EBT patch: plain shirt on the bully (people.js does the same)
    den = mth('MULTIPLY', mth('MULTIPLY', mth('GREATER_THAN', h, 0.52), mth('LESS_THAN', h, 0.72)), mth('GREATER_THAN', s, 0.18))
    kick = mth('MULTIPLY', mth('MULTIPLY', mth('GREATER_THAN', fy, 0.86), mth('GREATER_THAN', s, 0.45)), mth('MAXIMUM', mth('LESS_THAN', h, 0.04), mth('GREATER_THAN', h, 0.93)))
    k = mth('POWER', v, 1.2)
    def rgb(r, g, b, mul):
        c = N.new('ShaderNodeCombineColor')
        for i, x in enumerate((r, g, b)): L.new(mth('MULTIPLY', mul, x), c.inputs[i])
        return c.outputs['Color']
    red = rgb(0.784, 0.125, 0.149, k); pred = rgb(0.784, 0.125, 0.149, 0.85); gv = mth('MULTIPLY', v, 0.42); char = rgb(1, 1, 1.06, gv); blk = rgb(1, 1, 1, mth('MULTIPLY', v, 0.22))
    cur = gam.outputs['Color']
    for fac, col in ((kick, blk), (den, char), (tee, red), (patch, pred)):      # later ones win, as the shader's if / else-if order
        mx = N.new('ShaderNodeMix'); mx.data_type = 'RGBA'; L.new(fac, mx.inputs['Factor']); L.new(cur, mx.inputs['A']); L.new(col, mx.inputs['B']); cur = mx.outputs['Result']
    back = N.new('ShaderNodeGamma'); back.inputs['Gamma'].default_value = 2.2; L.new(cur, back.inputs['Color'])
    L.new(back.outputs['Color'], bsdf.inputs['Base Color'])

def hull_mat():
    m = bpy.data.materials.new('hull'); m.use_nodes = True; nt = m.node_tree; N = nt.nodes
    for n in list(N): N.remove(n)
    out = N.new('ShaderNodeOutputMaterial'); geo = N.new('ShaderNodeNewGeometry'); tr = N.new('ShaderNodeBsdfTransparent'); em = N.new('ShaderNodeEmission')
    em.inputs['Color'].default_value = (0.03, 0.02, 0.05, 1); mx = N.new('ShaderNodeMixShader')
    nt.links.new(geo.outputs['Backfacing'], mx.inputs['Fac']); nt.links.new(em.outputs[0], mx.inputs[1]); nt.links.new(tr.outputs[0], mx.inputs[2])
    nt.links.new(mx.outputs[0], out.inputs['Surface']); return m

def person(kind, loc, yaw_deg):
    objs = import_glb(os.environ.get('CHAR_GLB') or os.path.join(DRIVE, 'character.glb'))
    arm = [o for o in objs if o.type == 'ARMATURE'][0]; mesh = [o for o in objs if o.type == 'MESH' and len(o.data.materials)][0]
    for o in objs:
        if o.type == 'MESH' and o is not mesh: bpy.data.objects.remove(o)      # a stray icosphere rides along in the file
    arm.name = kind; mesh.name = kind + '_mesh'
    for a in bpy.data.actions:
        pass
    if arm.animation_data: arm.animation_data.action = None
    s = (PLAYER_H if kind == 'player' else BULLY_H) / MODEL_H
    if kind == 'bully':
        m = mesh.data.materials[0].copy(); mesh.data.materials[0] = m; bully_nodes(m)
        s_xy = s * 1.08                                   # the heavier kid
        arm.scale = (s_xy, s_xy, s)
    else: arm.scale = (s, s, s)
    arm.location = loc; arm.rotation_mode = 'XYZ'; arm.rotation_euler = (0, 0, math.radians(yaw_deg))
    col = bpy.data.collections.get('people') or bpy.data.collections.new('people')
    if col.name not in bpy.context.scene.collection.children: bpy.context.scene.collection.children.link(col)
    for o in (arm, mesh):
        for c in list(o.users_collection): c.objects.unlink(o)
        col.objects.link(o)
    ink = bpy.data.materials.get('hull') or hull_mat()
    hull = mesh.copy(); hull.data = mesh.data.copy(); hull.name = kind + '_ink'; col.objects.link(hull)
    hull.data.materials.clear(); hull.data.materials.append(ink)
    for f in hull.data.polygons: f.flip()
    hull.data.update()
    for k in ('visible_shadow', 'visible_diffuse', 'visible_glossy', 'visible_transmission', 'visible_volume_scatter'): setattr(hull, k, False)   # ink for the camera only: it must not shade the body inside it
    dp = hull.modifiers.new('push', 'DISPLACE'); dp.direction = 'NORMAL'; dp.strength = -0.0032; dp.mid_level = 0   # flipped normals point in: negative pushes out
    return arm

def pose(arm, rots):
    """rots: [(bone, axis 'X'|'Y'|'Z' in the character's own frame (X: its left->right... see below), degrees)], applied in order.
    Character frame: it faces -Y, +X is its left side, +Z up. A rotation is about the bone's head, in that frame."""
    bpy.context.view_layer.update()
    for bone, ax, deg in rots:
        pb = arm.pose.bones[bone]
        axis = {'X': Vector((1, 0, 0)), 'Y': Vector((0, 1, 0)), 'Z': Vector((0, 0, 1))}[ax]
        head = pb.matrix.translation.copy()
        R = Matrix.Translation(head) @ Matrix.Rotation(math.radians(deg), 4, axis) @ Matrix.Translation(-head)
        pb.matrix = R @ pb.matrix
        bpy.context.view_layer.update()

def ground(arm, z=0.15):
    """set the posed character down so its lowest point (a sole) rests at height z"""
    bpy.context.view_layer.update(); dg = bpy.context.evaluated_depsgraph_get()
    mesh = [o for o in bpy.data.objects if o.parent == arm and o.type == 'MESH' and not o.name.endswith('_ink')][0]
    ev = mesh.evaluated_get(dg); low = min((ev.matrix_world @ v.co).z for v in ev.data.vertices)
    arm.location.z += z - low; bpy.context.view_layer.update()

def hand_pos(arm, side):
    pb = arm.pose.bones[side + '_Hand']; return arm.matrix_world @ pb.head

# ---------------------------------------------------------------- the card
def ebt_card(loc, rot, scale=1.0):
    from PIL import Image, ImageDraw, ImageFont
    p = os.path.join(OUT, '_card.png')
    if not os.path.exists(p):
        im = Image.new('RGB', (512, 324), (214, 168, 52)); d = ImageDraw.Draw(im)
        for y in range(324): d.line([(0, y), (512, y)], fill=(int(230 - y * .12), int(186 - y * .14), int(64 - y * .05)))
        d.rounded_rectangle([40, 120, 120, 180], 10, fill=(196, 160, 80), outline=(120, 90, 30), width=3)
        try: f = ImageFont.truetype('/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf', 96); f2 = ImageFont.truetype('/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf', 30)
        except Exception: f = f2 = ImageFont.load_default()
        d.text((150, 92), 'E.B.T', font=f, fill=(60, 40, 10)); d.text((42, 250), '5077  ****  ****  2026', font=f2, fill=(90, 62, 20))
        im.save(p)
    m = bpy.data.materials.new('card'); m.use_nodes = True; nt = m.node_tree; t = nt.nodes.new('ShaderNodeTexImage'); t.image = bpy.data.images.load(p)
    b = nt.nodes['Principled BSDF']; nt.links.new(t.outputs['Color'], b.inputs['Base Color']); b.inputs['Metallic'].default_value = 0.55; b.inputs['Roughness'].default_value = 0.3
    bpy.ops.mesh.primitive_plane_add(size=1, location=loc, rotation=rot); o = bpy.context.object; o.name = 'card'
    o.scale = (-0.0856 * scale, 0.054 * scale, 1); o.data.materials.append(m)   # x mirrored: the camera sees this face from behind, so the print reads the right way
    sol = o.modifiers.new('t', 'SOLIDIFY'); sol.thickness = 0.0016; return o

# ---------------------------------------------------------------- the street
def street():
    asph = mat('asphalt', (0.05, 0.05, 0.055), 0.95); walk = mat('sidewalk', (0.32, 0.31, 0.30), 0.9); curb = mat('curb', (0.42, 0.41, 0.4), 0.85)
    plane('road', (80, 14), (0, 9, 0), asph)
    box('sidewalk', (80, 5, 0.15), (0, -0.5, 0.075), walk)
    box('curb', (80, 0.25, 0.16), (0, 2.0, 0.08), curb)
    line = mat('line', (0.8, 0.65, 0.12), 0.6)
    for i in range(-20, 21): plane('dash%d' % i, (1.6, 0.12), (i * 3.2, 9, 0.005), line)

def apartment(x0=-6.0):
    """a 3-storey brick walk-up: the back of the sidewalk is y = -3; windows lit warm, one open on the 2nd floor"""
    brk = brick_mat('brick', (0.36, 0.13, 0.09), (0.30, 0.10, 0.07), (0.55, 0.52, 0.48))
    trim = mat('trim', (0.82, 0.79, 0.72), 0.7); dark = mat('glass', (0.03, 0.04, 0.06), 0.15, 0.0)
    lit = mat('glow', (0.5, 0.3, 0.15), 0.5, emit=(1.0, 0.55, 0.25), estr=0.75)
    box('apt', (14, 6, 10.5), (x0, -6.0, 5.25), brk)
    box('cornice', (14.4, 0.5, 0.45), (x0, -2.9, 10.3), trim)
    win = []
    for fl, z in enumerate((1.9, 4.9, 7.9)):
        for i, x in enumerate((-4.5, -1.5, 1.5, 4.5)):
            wx = x0 + x; open_ = (fl == 1 and i == 2)
            box('sill_%d_%d' % (fl, i), (1.5, 0.35, 0.12), (wx, -2.85, z - 0.95), trim)
            box('head_%d_%d' % (fl, i), (1.5, 0.2, 0.18), (wx, -2.9, z + 0.95), trim)
            if open_:
                box('room', (1.3, 0.4, 1.8), (wx, -3.35, z), lit)          # the lit room behind the open window
                cur = mat('curtain', (0.75, 0.35, 0.5), 0.8)
                bpy.ops.mesh.primitive_plane_add(size=1, location=(wx - 0.62, -2.82, z), rotation=(math.radians(90), 0, math.radians(-25)))
                c = bpy.context.object; c.scale = (0.45, 1.7, 1); c.data.materials.append(cur)
                win.append((wx, z))
            else:
                box('win_%d_%d' % (fl, i), (1.2, 0.1, 1.7), (wx, -2.96, z), lit if (fl + i) % 3 != 1 else dark)
                box('mull_%d_%d' % (fl, i), (1.2, 0.12, 0.06), (wx, -2.94, z), trim)
    box('stoop', (2.2, 1.4, 0.5), (x0 - 4.5 + 3, -2.3, 0.25), trim)
    box('door', (1.1, 0.1, 2.3), (x0 - 1.5, -2.96, 1.35), mat('door', (0.12, 0.08, 0.06), 0.6))
    return win

def props(names_at):
    objs = import_glb(os.path.join(DRIVE, 'props.glb')); keep = {}
    for o in objs:
        if o.type != 'MESH': continue
        if o.name in names_at:
            keep[o.name] = o; o.location = names_at[o.name][0]; o.rotation_euler = (0, 0, math.radians(names_at[o.name][1]))
        else: bpy.data.objects.remove(o)
    return keep

def corner_store(offset):
    objs = import_glb(os.path.join(DRIVE, 'hero.glb'))
    root = bpy.data.objects.new('hero_root', None); bpy.context.scene.collection.objects.link(root)
    for o in objs:
        if o.parent is None: o.parent = root
    root.location = offset; return root

# ---------------------------------------------------------------- light
def dusk(sun_dir=(-0.75, 0.55, 0.22), strength=4.0):
    w = bpy.data.worlds.new('w'); bpy.context.scene.world = w; w.use_nodes = True; nt = w.node_tree
    sky = nt.nodes.new('ShaderNodeTexGradient'); tc = nt.nodes.new('ShaderNodeTexCoord'); sep = nt.nodes.new('ShaderNodeSeparateXYZ')
    ramp = nt.nodes.new('ShaderNodeValToRGB'); bg = nt.nodes['Background']
    nt.links.new(tc.outputs['Generated'], sep.inputs['Vector']); nt.links.new(sep.outputs['Z'], ramp.inputs['Fac'])
    cr = ramp.color_ramp; cr.elements[0].position = 0.5; cr.elements[0].color = (1.0, 0.42, 0.32, 1); cr.elements[1].position = 0.75; cr.elements[1].color = (0.16, 0.1, 0.32, 1)
    e = cr.elements.new(0.58); e.color = (0.85, 0.28, 0.45, 1)
    nt.links.new(ramp.outputs['Color'], bg.inputs['Color']); bg.inputs['Strength'].default_value = 0.45
    sd = Vector(sun_dir).normalized()
    bpy.ops.object.light_add(type='SUN'); s = bpy.context.object; s.data.energy = strength; s.data.color = (1.0, 0.55, 0.38); s.data.angle = math.radians(3)
    s.rotation_euler = sd.to_track_quat('Z', 'Y').to_euler()
    return s

def point(loc, energy, color, size=0.3):
    bpy.ops.object.light_add(type='POINT', location=loc); l = bpy.context.object; l.data.energy = energy; l.data.color = color; l.data.shadow_soft_size = size; return l

def camera(loc, look, lens=35):
    bpy.ops.object.camera_add(location=loc); c = bpy.context.object; c.data.lens = lens
    d = Vector(look) - Vector(loc); c.rotation_euler = d.to_track_quat('-Z', 'Y').to_euler(); bpy.context.scene.camera = c
    c.data.clip_end = 400; return c

def render(name):
    sc = bpy.context.scene; sc.render.filepath = os.path.join(OUT, name + '.png'); bpy.ops.render.render(write_still=True); print('wrote', sc.render.filepath)

# ---------------------------------------------------------------- the panels
def base():
    reset(); street(); win = apartment(); dusk()
    props({'prop_lamp': ((-0.2, 1.6, 0.15), 0), 'prop_hydrant': ((-11, 1.4, 0.15), 0), 'prop_sedan': ((4.5, 4.0, 0), 90)})
    point((-0.2, 1.3, 4.6), 380, (1.0, 0.7, 0.4), 0.4)
    box('shop', (12, 6, 5.0), (7.0, -6.0, 2.5), brick_mat('brick2', (0.42, 0.38, 0.33), (0.36, 0.33, 0.29), (0.6, 0.58, 0.55)))
    box('awning', (8, 1.6, 0.12), (7.0, -2.3, 3.0), mat('awn', (0.55, 0.08, 0.12), 0.7), (math.radians(-12), 0, 0))           # the street lamp's pool
    return win

PANELS = {}
def panel(fn): PANELS[fn.__name__] = fn; return fn
# Poses are in the character's own frame (it faces -Y, its left is +X, up +Z), about each bone's head:
#   leg forward = X negative, spine / head forward = X positive, arm forward = X negative, left arm out = Y negative (right arm: positive),
#   elbow / knee bends: forearm forward = X negative, calf back = X positive; head turn to its left = Z positive.
RUN = [('L_Thigh', 'X', -85), ('L_Calf', 'X', 95), ('R_Thigh', 'X', 50), ('R_Calf', 'X', 110), ('Spine01', 'X', 24),
       ('L_Upperarm', 'X', 70), ('L_Forearm', 'X', -80), ('R_Upperarm', 'X', -75), ('R_Forearm', 'X', -95), ('Head', 'X', -18)]

@panel
def p1():   # wide and low: he's out the 2nd-floor window, sitting on the sill, about to drop
    win = base(); wx, wz = win[0]
    p = person('player', (wx, -2.55, wz - 0.95 - 0.1), 180)
    pose(p, [('L_Thigh', 'X', -88), ('L_Calf', 'X', 95), ('R_Thigh', 'X', -70), ('R_Calf', 'X', 70),
             ('L_Upperarm', 'X', 20), ('L_Upperarm', 'Y', -25), ('R_Upperarm', 'X', 20), ('R_Upperarm', 'Y', 25), ('Spine01', 'X', 12), ('Head', 'Z', 35)])
    point((wx, -3.2, wz + 0.3), 80, (1.0, 0.6, 0.35))
    camera((wx + 2.6, 6.0, 1.3), (wx - 0.2, -2.6, wz - 0.1), 40)
    render('p1')

@panel
def p2():   # the drop: crouched on the sidewalk where he landed
    win = base(); wx, wz = win[0]
    p = person('player', (wx + 0.2, -1.6, 0.15), 165)
    pose(p, [('L_Thigh', 'X', -95), ('L_Calf', 'X', 120), ('R_Thigh', 'X', -40), ('R_Calf', 'X', 120), ('Spine01', 'X', 30),
             ('L_Upperarm', 'Y', -45), ('L_Forearm', 'X', -20), ('R_Upperarm', 'X', -40), ('R_Upperarm', 'Y', 30), ('R_Forearm', 'X', -10), ('Head', 'X', -25)])
    ground(p)
    camera((wx + 2.2, 2.2, 0.45), (wx + 0.1, -1.6, 0.7), 26)
    render('p2')

@panel
def p3():   # the bully by the lamp, waiting on him
    base()
    b = person('bully', (-0.75, 1.05, 0.15), 205)
    pose(b, [('L_Thigh', 'Y', -8), ('R_Thigh', 'Y', 8), ('L_Upperarm', 'Y', -14), ('R_Upperarm', 'Y', 14), ('L_Forearm', 'X', -25), ('R_Forearm', 'X', -25), ('Spine01', 'X', -6), ('Head', 'Z', 25), ('Head', 'X', 6)]); ground(b)
    camera((-2.6, 4.6, 0.55), (-0.75, 1.0, 1.35), 32)
    render('p3')

@panel
def p4():   # close: he holds out the gold E.B.T card
    base()
    p = person('player', (-2.0, -0.2, 0.15), 160)
    pose(p, [('R_Upperarm', 'X', -70), ('R_Upperarm', 'Y', 10), ('R_Forearm', 'X', -25), ('L_Upperarm', 'Y', -10), ('Head', 'X', -8), ('Head', 'Z', -10)]); ground(p)
    hp = hand_pos(p, 'R')
    ebt_card(hp + Vector((0.02, 0.10, 0.05)), (math.radians(78), 0, math.radians(-18)), 2.6)
    camera((-1.2, 1.9, 1.55), (-1.9, -0.2, 1.35), 34)
    render('p4')

@panel
def p5():   # the bully points at him: low and close
    base()
    b = person('bully', (-0.75, 1.05, 0.15), 215)
    pose(b, [('R_Upperarm', 'X', -88), ('R_Upperarm', 'Z', 12), ('R_Forearm', 'X', -5), ('L_Upperarm', 'Y', -12), ('L_Forearm', 'X', -40), ('Spine01', 'X', 8), ('Head', 'X', 5)]); ground(b)
    camera((-2.1, 3.1, 0.9), (-0.8, 1.0, 1.6), 26)
    render('p5')

@panel
def p6():   # he's off: running at the camera, the bully a few steps back
    base()
    p = person('player', (-3.4, 0.4, 0.15), 205); pose(p, RUN); ground(p)
    b = person('bully', (0.0, -0.9, 0.15), 215); pose(b, RUN); ground(b)
    camera((-7.4, 2.6, 0.7), (-1.6, -0.3, 1.05), 34)
    render('p6')

@panel
def t_front():   # test: player at yaw 0 and bully at yaw 180, both seen from -Y
    reset(); dusk(); street()
    person('player', (-0.6, 0, 0.15), 0); person('bully', (0.6, 0, 0.15), 180)
    camera((0, -5.5, 1.2), (0, 0, 1.0), 40); render('t_front')

if __name__ == '__main__':
    for n in (ARGS or list(PANELS)): PANELS[n]()
