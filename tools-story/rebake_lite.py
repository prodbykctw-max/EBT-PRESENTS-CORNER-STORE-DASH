# Re-bake the store's light character's colour from the full character, onto the light model's OWN UVs (Dec 27 2026: after the
# chest patch was repainted to read EBT in character.glb by fix_patch.py, the light copy still carried the old "6BT" in its baked
# texture). Only the picture inside public/store3d/character_lite.glb is replaced: mesh, UVs, rig and the walk stay byte for byte.
#   python3 tools-story/rebake_lite.py [high.glb] [lite.glb]
import bpy, sys, os, io, json, struct
REPO = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
args = [a for a in sys.argv[1:] if not a.startswith('--')]
high = os.path.abspath(args[0]) if args else os.path.join(REPO, 'public/drive/character.glb')
lite = os.path.abspath(args[1]) if len(args) > 1 else os.path.join(REPO, 'public/store3d/character_lite.glb')
png = '/tmp/char_lite_rebake.png'

bpy.ops.wm.read_factory_settings(use_empty=True)
def imp(p):
    before = set(bpy.data.objects); bpy.ops.import_scene.gltf(filepath=p, merge_vertices=False)
    new = [o for o in bpy.data.objects if o not in before]
    return new, [o for o in new if o.type == 'MESH' and len(o.data.materials)]
H_all, H = imp(high); L_all, L = imp(lite)
hi, lo = H[0], L[0]
for o in H_all + L_all:
    if o.type == 'ARMATURE': o.data.pose_position = 'REST'
bpy.context.view_layer.update()
old = next(n for n in lo.active_material.node_tree.nodes if n.type == 'TEX_IMAGE').image
size = old.size[0] or 1024
img = bpy.data.images.new('rebake', size, size, alpha=False)
mat = lo.active_material.copy(); lo.active_material = mat
nt = mat.node_tree; tex = nt.nodes.new('ShaderNodeTexImage'); tex.image = img
for n in nt.nodes: n.select = False
tex.select = True; nt.nodes.active = tex
sc = bpy.context.scene; sc.render.engine = 'CYCLES'; sc.cycles.device = 'CPU'; sc.cycles.samples = 4
bake = sc.render.bake; bake.use_selected_to_active = True; bake.cage_extrusion = 0.02; bake.max_ray_distance = 0.06; bake.margin = 6
bake.use_pass_direct = False; bake.use_pass_indirect = False; bake.use_pass_color = True
bpy.ops.object.select_all(action='DESELECT'); hi.select_set(True); lo.select_set(True); bpy.context.view_layer.objects.active = lo
bpy.ops.object.bake(type='DIFFUSE', pass_filter={'COLOR'}, use_clear=True)
img.file_format = 'PNG'; img.filepath_raw = png; img.save()

# swap the picture inside the .glb (WebP, as embed_tex.py wrote it); everything else untouched
from PIL import Image
b = bytearray(open(lite, 'rb').read())
n = struct.unpack('<I', b[12:16])[0]; j = json.loads(b[20:20 + n]); bo = 20 + n + 8; bl = struct.unpack('<I', b[20 + n:24 + n])[0]
bin_ = bytearray(b[bo:bo + bl])
im = j['images'][0]; bv = j['bufferViews'][im['bufferView']]
buf = io.BytesIO(); Image.open(png).convert('RGB').save(buf, 'WEBP', quality=88, method=6); new = buf.getvalue()
while len(bin_) % 4: bin_.append(0)
bv['byteOffset'] = len(bin_); bv['byteLength'] = len(new); bin_ += new
while len(bin_) % 4: bin_.append(0)
j['buffers'][0]['byteLength'] = len(bin_)
js = json.dumps(j, separators=(',', ':')).encode()
while len(js) % 4: js += b' '
out = struct.pack('<III', 0x46546C67, 2, 12 + 8 + len(js) + 8 + len(bin_)) + struct.pack('<II', len(js), 0x4E4F534A) + js + struct.pack('<II', len(bin_), 0x004E4942) + bytes(bin_)
open(lite, 'wb').write(out); print('rebaked', lite, len(new), 'bytes of texture')
