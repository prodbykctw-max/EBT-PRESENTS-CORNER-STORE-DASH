# Bake the full character's colour onto the decimated one with fresh UVs (no smeared seams). python bake_lite.py high.glb low.glb out.glb [size]
import bpy, sys, os
high, low, out = [os.path.abspath(p) for p in sys.argv[1:4]]; size = int(sys.argv[4]) if len(sys.argv) > 4 else 1024
bpy.ops.wm.read_factory_settings(use_empty=True)
def imp(p):
    before = set(bpy.data.objects); bpy.ops.import_scene.gltf(filepath=p, merge_vertices=False)
    new = [o for o in bpy.data.objects if o not in before]
    used = {pb.custom_shape for o in new if o.type == 'ARMATURE' for pb in o.pose.bones if pb.custom_shape}
    return new, [o for o in new if o.type == 'MESH' and o not in used]
H_all, H = imp(high); L_all, L = imp(low)
hi, lo = H[0], L[0]
for o in H_all + L_all:
    if o.type == 'ARMATURE': o.data.pose_position = 'REST'
bpy.context.view_layer.update()
# fresh UVs on the low mesh
bpy.ops.object.select_all(action='DESELECT'); lo.select_set(True); bpy.context.view_layer.objects.active = lo
old_uvs = [u.name for u in lo.data.uv_layers]
uv = lo.data.uv_layers.new(name='bake'); lo.data.uv_layers.active = uv
bpy.ops.object.mode_set(mode='EDIT'); bpy.ops.mesh.select_all(action='SELECT')
bpy.ops.uv.smart_project(angle_limit=1.5, island_margin=0.012, area_weight=0.0, scale_to_bounds=True)
bpy.ops.object.mode_set(mode='OBJECT')
img = bpy.data.images.new('char_lite_basecolor', size, size, alpha=False)
mat = lo.active_material.copy(); lo.active_material = mat
nt = mat.node_tree; tex = nt.nodes.new('ShaderNodeTexImage'); tex.image = img
for n in nt.nodes: n.select = False
tex.select = True; nt.nodes.active = tex
sc = bpy.context.scene; sc.render.engine = 'CYCLES'; sc.cycles.device = 'CPU'; sc.cycles.samples = 4
bake = sc.render.bake; bake.use_selected_to_active = True; bake.cage_extrusion = 0.02; bake.max_ray_distance = 0.06; bake.margin = 24
bake.use_pass_direct = False; bake.use_pass_indirect = False; bake.use_pass_color = True
bpy.ops.object.select_all(action='DESELECT'); hi.select_set(True); lo.select_set(True); bpy.context.view_layer.objects.active = lo
bpy.ops.object.bake(type='DIFFUSE', pass_filter={'COLOR'}, use_clear=True)
# the baked image becomes the base colour; only the new UVs stay
bsdf = next(n for n in nt.nodes if n.type == 'BSDF_PRINCIPLED')
for l in list(bsdf.inputs['Base Color'].links): nt.links.remove(l)
nt.links.new(tex.outputs['Color'], bsdf.inputs['Base Color'])
for n in list(nt.nodes):
    if n.type == 'TEX_IMAGE' and n is not tex: nt.nodes.remove(n)
for nm in old_uvs: lo.data.uv_layers.remove(lo.data.uv_layers[nm])
uv.name = 'UVMap'
img.file_format = 'PNG'; img.filepath_raw = os.path.splitext(out)[0] + '_basecolor.png'; img.save(); img.pack()
for o in H_all: bpy.data.objects.remove(o, do_unlink=True)
keep = None
for o in L_all:
    if o.type == 'ARMATURE':
        o.data.pose_position = 'POSE'; keep = o.animation_data.action if o.animation_data else None
for act in list(bpy.data.actions):
    if act is not keep: bpy.data.actions.remove(act)
if keep: keep.name = 'walk'
bpy.ops.object.select_all(action='DESELECT')
for o in L_all: o.select_set(True)
bpy.ops.export_scene.gltf(filepath=out, use_selection=True, export_format='GLB', export_animations=True, export_skins=True, export_image_format='WEBP')
print('baked', out)
