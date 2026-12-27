# The ending cutscene's comic panels (Dec 27 2026, owner: instead of him hopping behind the cart on YOU WIN, "zoom out into him ... checking out
# with his stuff and running out the store"; a cashier checks him out; the ceiling's leaking into a mop bucket and the bully slips on the wet
# floor while he's checking out, and he gets away). Same look as the opening (build_panels.py: the game's own character.glb, ink hull, AgX,
# then finish.py), inside the corner store: tile floor, the deep rose CHECKOUT boards, the cashier from the first-person game (Rocketbox
# "dee", MIT, public/dash3d/people/), the leak, the bucket and the wet floor sign.
#   python3 tools-story/build_ending.py [e1 ...] [--preview]      -> tools-story/out/e<N>.png   (then: python3 tools-story/finish.py e)
# The cashier's file is meshopt-packed for the web; Blender needs it unpacked once:  npx @gltf-transform/cli copy public/dash3d/people/dee.glb tools-story/out/dee_raw.glb
import bpy, math, os, sys
from mathutils import Vector
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import build_panels as P
from build_panels import box, plane, mat, person, pose, ground, hand_pos, ebt_card, camera, point, render, RUN, OUT, REPO

PEOPLE = os.path.join(REPO, 'public', 'dash3d', 'people')
DEE = os.path.join(OUT, 'dee_raw.glb')

def tex_mat(name, img, rough=0.6, emit=0.0):
    m = bpy.data.materials.new(name); m.use_nodes = True; nt = m.node_tree; b = nt.nodes['Principled BSDF']
    t = nt.nodes.new('ShaderNodeTexImage'); t.image = bpy.data.images.load(img); nt.links.new(t.outputs['Color'], b.inputs['Base Color'])
    b.inputs['Roughness'].default_value = rough
    if emit: nt.links.new(t.outputs['Color'], b.inputs['Emission Color']); b.inputs['Emission Strength'].default_value = emit
    return m

def board_png(name, text, size, bg, fg, font=72, stripes=False):
    from PIL import Image, ImageDraw, ImageFont
    p = os.path.join(OUT, '_' + name + '.png')
    im = Image.new('RGB', size, bg); d = ImageDraw.Draw(im)
    if stripes:
        for x in range(-size[1], size[0], 60): d.polygon([(x, 0), (x + 30, 0), (x + 30 + size[1], size[1]), (x + size[1], size[1])], fill=(20, 18, 16))
        d.rectangle([20, size[1] * 0.22, size[0] - 20, size[1] * 0.78], fill=bg)
    f = ImageFont.truetype('/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf', font)
    lines = text.split('\n'); hs = [d.textbbox((0, 0), l, font=f) for l in lines]; tot = sum(h[3] - h[1] for h in hs) + 14 * (len(lines) - 1); y = (size[1] - tot) / 2
    for l, h in zip(lines, hs): d.text(((size[0] - (h[2] - h[0])) / 2 - h[0], y - h[1]), l, font=f, fill=fg); y += h[3] - h[1] + 14
    im.save(p); return p

def tile_mat():
    m = bpy.data.materials.new('tile'); m.use_nodes = True; nt = m.node_tree; N = nt.nodes; b = N['Principled BSDF']; b.inputs['Roughness'].default_value = 0.42
    tc = N.new('ShaderNodeTexCoord'); br = N.new('ShaderNodeTexBrick'); nt.links.new(tc.outputs['Object'], br.inputs['Vector'])
    br.offset = 0.0; br.inputs['Scale'].default_value = 1.0; br.inputs['Brick Width'].default_value = 0.6; br.inputs['Row Height'].default_value = 0.6; br.inputs['Mortar Size'].default_value = 0.012
    br.inputs['Color1'].default_value = (0.62, 0.52, 0.36, 1); br.inputs['Color2'].default_value = (0.55, 0.45, 0.30, 1); br.inputs['Mortar'].default_value = (0.25, 0.2, 0.14, 1)
    nz = N.new('ShaderNodeTexNoise'); nz.inputs['Scale'].default_value = 1.4; mix = N.new('ShaderNodeMix'); mix.data_type = 'RGBA'; mix.blend_type = 'MULTIPLY'; mix.inputs['Factor'].default_value = 0.4
    nt.links.new(tc.outputs['Object'], nz.inputs['Vector']); nt.links.new(br.outputs['Color'], mix.inputs['A']); nt.links.new(nz.outputs['Color'], mix.inputs['B']); nt.links.new(mix.outputs['Result'], b.inputs['Base Color'])
    return m

def sign(name, img, w, h, loc, rot=(math.radians(90), 0, 0), back=None):
    o = plane(name, (w, h), loc, tex_mat(name, img, 0.5, 0.6), rot)
    if back is not None: box(name + '_back', (w + 0.04, 0.04, h + 0.04), (loc[0], loc[1] + 0.025, loc[2]), back)
    return o

def cyl(name, r, h, loc, m, verts=24, rot=(0, 0, 0)):
    bpy.ops.mesh.primitive_cylinder_add(vertices=verts, radius=r, depth=h, location=loc, rotation=rot); o = bpy.context.object; o.name = name; o.data.materials.append(m); return o

# ---------------------------------------------------------------- the store
def store():
    sc = P.reset(); sc.view_settings.exposure = -0.7
    w = bpy.data.worlds.new('w'); sc.world = w; w.use_nodes = True; w.node_tree.nodes['Background'].inputs[0].default_value = (0.02, 0.025, 0.06, 1); w.node_tree.nodes['Background'].inputs[1].default_value = 0.3
    plane('floor', (30, 24), (0, 0, 0), tile_mat())
    wall = mat('wall', (0.13, 0.12, 0.25), 0.85); dark = mat('lam', (0.07, 0.07, 0.09), 0.5); top = mat('top', (0.16, 0.16, 0.2), 0.35)
    box('backwall', (30, 0.2, 3.6), (0, 7.0, 1.8), wall); box('ceiling', (30, 24, 0.1), (0, 0, 3.6), mat('ceil', (0.78, 0.77, 0.72), 0.9))
    box('sidewall', (0.2, 24, 3.6), (8.5, 0, 1.8), wall)
    # the shelves along the back: dark gondolas, rows of goods in a few colours, rose header boards
    rose = mat('rose', (0.42, 0.03, 0.14), 0.5)
    cols = [(0.75, 0.12, 0.1), (0.95, 0.75, 0.15), (0.15, 0.35, 0.75), (0.9, 0.9, 0.85), (0.2, 0.55, 0.25), (0.55, 0.2, 0.55)]
    goods = [mat('g%d' % i, c, 0.55) for i, c in enumerate(cols)]
    for gx, label in ((-5.5, 'RICE & BEANS'), (-1.0, 'SNACK AISLE'), (3.5, 'JUICE AISLE')):
        box('gond', (3.8, 0.9, 1.9), (gx, 5.8, 0.95), dark)
        for row, z in enumerate((0.45, 0.95, 1.45)):
            box('shelf', (3.8, 1.0, 0.04), (gx, 5.35, z - 0.02), top)
            for k in range(14):
                hgt = 0.28 + ((k * 7 + row * 3) % 5) * 0.03
                box('item', (0.2, 0.2, hgt), (gx - 1.75 + k * 0.27, 5.05 + ((k + row) % 3) * 0.04, z + hgt / 2), goods[(k + row * 2) % 6], (0, 0, math.radians(((k * 13) % 9) - 4)))
        sign('board' + label, board_png('sign_' + label.replace(' ', '').replace('&', ''), label, (900, 160), (110, 10, 40), (245, 240, 235), 86), 3.6, 0.64, (gx, 5.28, 2.45), back=dark)
    # the checkout lane: cabinet along X at y = 0, customer side -Y, cashier side +Y
    box('cab', (3.4, 1.6, 0.88), (0, 0.4, 0.44), dark); box('ctop', (3.4, 1.6, 0.04), (0, 0.4, 0.9), top)
    box('belt', (2.0, 0.55, 0.03), (-0.55, -0.1, 0.93), mat('belt', (0.03, 0.03, 0.035), 0.7))
    box('till', (0.5, 0.42, 0.12), (1.1, 0.75, 0.98), dark); box('mon', (0.42, 0.06, 0.32), (1.1, 0.65, 1.2), dark)
    box('screen', (0.36, 0.01, 0.26), (1.1, 0.617, 1.2), mat('scr', (0.1, 0.3, 0.8), 0.3, emit=(0.2, 0.45, 1.0), estr=2.0), (math.radians(-8), 0, 0))
    box('reader', (0.12, 0.18, 0.05), (0.75, -0.15, 0.95), dark)
    gold = mat('gold', (0.8, 0.6, 0.15), 0.35, 0.7); box('trim', (3.4, 0.03, 0.04), (0, -0.4, 0.9), gold)
    sign('coboard', board_png('checkout', 'CHECKOUT', (900, 160), (110, 10, 40), (245, 240, 235), 96), 2.6, 0.46, (0, 1.22, 2.3), back=dark); cyl('pole', 0.025, 1.4, (-1.6, 1.2, 1.6), mat('chrome', (0.8, 0.8, 0.82), 0.2, 1.0))
    box('lanelamp', (0.2, 0.2, 0.25), (-1.6, 1.2, 2.4), mat('green', (0.1, 0.8, 0.3), 0.4, emit=(0.2, 1.0, 0.4), estr=3.0))
    # his groceries on the belt: milk, a box of rolls, beans, a lemonade bottle, chips
    box('milk', (0.1, 0.1, 0.24), (-1.2, -0.1, 1.06), mat('milkc', (0.95, 0.95, 0.92), 0.6)); cyl('beans', 0.045, 0.11, (-0.9, -0.05, 1.0), mat('can', (0.7, 0.15, 0.1), 0.4, 0.6))
    box('chips', (0.22, 0.08, 0.28), (-0.55, -0.12, 1.08), goods[1]); cyl('lemonade', 0.04, 0.26, (-0.25, -0.08, 1.07), mat('lem', (0.95, 0.85, 0.3), 0.15))
    # the front: glass doors at y = -6, dusk outside, the OPEN neon steady
    glass = mat('glass', (0.6, 0.7, 0.8), 0.05); glass.node_tree.nodes['Principled BSDF'].inputs['Transmission Weight'].default_value = 1.0; frame = mat('frame', (0.15, 0.15, 0.17), 0.4, 0.6)
    box('front', (30, 0.06, 3.6), (0, -7.5, 1.8), glass)
    for x in (-2.4, -0.6, 1.2): box('mull', (0.08, 0.14, 3.6), (x, -7.5, 1.8), frame)
    box('header', (30, 0.16, 0.5), (0, -7.5, 3.3), frame)
    box('outside', (30, 0.1, 6), (0, -11.0, 3), mat('dusk', (0.4, 0.15, 0.3), 0.9, emit=(0.55, 0.2, 0.4), estr=0.8))
    box('open', (0.9, 0.04, 0.32), (3.2, -7.4, 2.4), mat('neon', (1.0, 0.2, 0.35), 0.4, emit=(1.0, 0.15, 0.3), estr=6.0))
    # the leak: a stained ceiling tile, drops, the yellow bucket with a mop, the wet floor sign, the puddle
    box('stain', (1.1, 1.1, 0.02), (-2.6, -2.2, 3.54), mat('stain', (0.42, 0.3, 0.16), 0.95))
    water = mat('water', (0.2, 0.19, 0.16), 0.04); water.node_tree.nodes['Principled BSDF'].inputs['Specular IOR Level'].default_value = 1.0
    for k, z in enumerate((3.3, 2.6, 1.8)): bpy.ops.mesh.primitive_uv_sphere_add(radius=0.035, location=(-2.6, -2.2, z)); d = bpy.context.object; d.scale = (1, 1, 1.8); d.data.materials.append(water)
    yel = mat('yellow', (0.95, 0.72, 0.05), 0.45)
    cyl('bucket', 0.24, 0.36, (-2.6, -2.2, 0.18), yel); cyl('inbucket', 0.21, 0.02, (-2.6, -2.2, 0.31), mat('dirty', (0.18, 0.16, 0.1), 0.1))
    cyl('mop', 0.015, 1.4, (-2.45, -2.1, 0.85), mat('wood', (0.5, 0.36, 0.2), 0.7), 12, (math.radians(10), math.radians(12), 0))
    bpy.ops.mesh.primitive_cylinder_add(vertices=48, radius=1.2, depth=0.004, location=(-2.3, -2.6, 0.003)); pd = bpy.context.object; pd.scale = (1.0, 0.85, 1); pd.data.materials.append(water)
    cimg = board_png('caution', 'CAUTION\nWET\nFLOOR', (400, 600), (245, 190, 20), (20, 18, 16), 82, True)
    sign('caut_f', cimg, 0.34, 0.6, (-1.55, -3.02, 0.3), (math.radians(90 - 12), 0, math.radians(20)))
    sign('caut_b', cimg, 0.34, 0.6, (-1.52, -2.85, 0.3), (math.radians(90 + 12), 0, math.radians(200)))
    # fluorescent light: three long panels, steady
    for x in (-4, 0, 4):
        box('panel', (2.2, 0.35, 0.03), (x, -1, 3.56), mat('fl', (1, 1, 1), 0.5, emit=(0.92, 0.96, 1.0), estr=3.0))
        bpy.ops.object.light_add(type='AREA', location=(x, -1, 3.5)); L = bpy.context.object; L.data.shape = 'RECTANGLE'; L.data.size = 2.2; L.data.size_y = 0.35; L.data.energy = 320; L.data.color = (0.93, 0.97, 1.0)
    for x in (-4, 3.5): bpy.ops.object.light_add(type='AREA', location=(x, 4.2, 3.5)); L = bpy.context.object; L.data.size = 3; L.data.energy = 250
    return sc

def cashier(loc, yaw):
    objs = P.import_glb(DEE)
    arm = [o for o in objs if o.type == 'ARMATURE'][0]
    if arm.animation_data and arm.animation_data.action is None and bpy.data.actions: arm.animation_data.action = [a for a in bpy.data.actions if 'idle' in a.name.lower()][0]
    meshes = [o for o in objs if o.type == 'MESH' and any(md.type == 'ARMATURE' and md.object == arm for md in o.modifiers)]
    for o in objs:
        if o.type == 'MESH' and o not in meshes: bpy.data.objects.remove(o)      # a stray icosphere rides along in the file
    for m in bpy.data.materials:
        for part in ('body', 'head', 'opacity'):
            if m.name.endswith('_' + part) and m.node_tree:
                tp = os.path.join(PEOPLE, 'dee_' + part + '.webp'); nt = m.node_tree; bs = [n for n in nt.nodes if n.type == 'BSDF_PRINCIPLED'][0]
                t = nt.nodes.new('ShaderNodeTexImage'); t.image = bpy.data.images.load(tp)
                if part == 'opacity': nt.links.new(t.outputs['Color'], bs.inputs['Alpha']); bs.inputs['Base Color'].default_value = (0.03, 0.02, 0.015, 1)
                else: nt.links.new(t.outputs['Color'], bs.inputs['Base Color'])
    bpy.context.scene.frame_set(1); bpy.context.view_layer.update(); dg = bpy.context.evaluated_depsgraph_get()
    zs = [(o.evaluated_get(dg).matrix_world @ Vector(c)).z for o in meshes for c in o.evaluated_get(dg).bound_box]
    k = 1.66 / (max(zs) - min(zs)); arm.scale = (arm.scale[0] * k,) * 3; arm.rotation_mode = 'XYZ'; arm.rotation_euler = (arm.rotation_euler[0], 0, math.radians(yaw)); arm.location = loc
    bpy.context.view_layer.update(); dg = bpy.context.evaluated_depsgraph_get()
    low = min((o.evaluated_get(dg).matrix_world @ Vector(c)).z for o in meshes for c in o.evaluated_get(dg).bound_box); arm.location.z += loc[2] - low
    col = bpy.data.collections['people']
    for o in [arm] + meshes:
        for c in list(o.users_collection): c.objects.unlink(o)
        col.objects.link(o)
    return arm

def bag(loc):
    m = mat('paper', (0.62, 0.45, 0.27), 0.85); b = box('bag', (0.32, 0.2, 0.4), loc, m)
    box('celery', (0.05, 0.05, 0.16), (loc[0] + 0.06, loc[1], loc[2] + 0.26), mat('cel', (0.4, 0.7, 0.25), 0.7)); return b

PANELS = {}
def panel(fn): PANELS[fn.__name__] = fn; return fn

@panel
def e1():   # the zoom out: high and wide over the store, him at the register, the cashier ringing him up, the leak waiting by the aisle
    store(); cashier((0.6, 0.95, 0.0), 180)
    p = person('player', (-0.3, -0.75, 0.0), 180); pose(p, [('R_Upperarm', 'X', -45), ('R_Forearm', 'X', -40), ('L_Upperarm', 'Y', -8), ('Head', 'X', 8)]); ground(p, 0.0)
    camera((-4.8, -6.6, 3.25), (-0.6, 0.0, 0.6), 22); render('e1')

@panel
def e2():   # close at the register: he holds out the E.B.T card, she reaches for it
    store(); cashier((0.15, 1.0, 0.0), 200)
    p = person('player', (-0.1, -0.8, 0.0), 165); pose(p, [('R_Upperarm', 'X', -75), ('R_Upperarm', 'Y', 6), ('R_Forearm', 'X', -20), ('L_Upperarm', 'Y', -10), ('Head', 'X', -6)]); ground(p, 0.0)
    hp = hand_pos(p, 'R'); ebt_card(hp + Vector((0.03, 0.12, 0.04)), (math.radians(90), 0, math.radians(200)), 2.4)
    camera((2.3, -2.1, 1.45), (-0.1, 0.25, 1.2), 28); render('e2')

@panel
def e3():   # the leak: a drop off the stained tile into the bucket, the puddle spreading past the sign
    store()
    camera((-0.6, -4.8, 0.55), (-2.5, -2.3, 0.6), 30); render('e3')

@panel
def e4():   # the bully hits the wet floor: feet up, arms out, going down on his back
    store()
    b = person('bully', (-1.0, -3.5, 0.0), 25)
    pose(b, [('L_Thigh', 'X', -95), ('L_Calf', 'X', 20), ('R_Thigh', 'X', -60), ('R_Calf', 'X', 55), ('L_Upperarm', 'Y', -80), ('R_Upperarm', 'Y', 75),
             ('L_Forearm', 'X', -30), ('R_Forearm', 'X', -45), ('Spine01', 'X', -14), ('Head', 'X', 22)])
    b.rotation_euler[0] = math.radians(-62); ground(b, 0.3)   # (about +X, a positive angle tips the top toward -Y: his face. Negative: onto his back)
    camera((0.9, -5.0, 0.5), (-1.2, -3.3, 0.5), 30); render('e4')

@panel
def e5():   # he's out the door with the bag, the bully still on the floor behind him
    store()
    p = person('player', (0.3, -5.4, 0.0), -8); pose(p, RUN); ground(p, 0.0)
    hp = hand_pos(p, 'L'); bag((hp.x, hp.y, hp.z - 0.12))
    b = person('bully', (-2.3, -2.9, 0.0), 30)
    pose(b, [('L_Thigh', 'X', -80), ('R_Thigh', 'X', -40), ('R_Calf', 'X', 60), ('L_Upperarm', 'Y', -70), ('R_Upperarm', 'X', -60), ('Head', 'X', 20)])
    b.rotation_euler[0] = math.radians(-80); ground(b, 0.04)
    camera((1.2, -7.2, 0.8), (-0.6, -3.6, 1.0), 26); render('e5')

if __name__ == '__main__':
    if not os.path.exists(DEE): sys.exit('unpack the cashier first: npx @gltf-transform/cli copy public/dash3d/people/dee.glb ' + DEE)
    args = [a for a in sys.argv[1:] if not a.startswith('--')]
    for n in (args or list(PANELS)): PANELS[n]()
