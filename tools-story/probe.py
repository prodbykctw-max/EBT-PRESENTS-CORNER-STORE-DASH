import bpy, sys, mathutils
print('blender', bpy.app.version_string)
bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.import_scene.gltf(filepath='/home/claude/ebt-presents-corner-store-dash/public/drive/character.glb')
arm=[o for o in bpy.context.scene.objects if o.type=='ARMATURE'][0]
mesh=[o for o in bpy.context.scene.objects if o.type=='MESH'][0]
print('arm', arm.name, 'mesh', mesh.name, 'dims', tuple(round(x,3) for x in mesh.dimensions), 'loc', tuple(arm.location), 'rot', tuple(arm.rotation_euler))
for b in arm.pose.bones:
    if b.name in ('Root','Hip','Pelvis','Spine01','L_Thigh','L_Calf','L_Upperarm','L_Forearm','R_Upperarm','Head'):
        bb=arm.data.bones[b.name]; h=arm.matrix_world@bb.head_local; t=arm.matrix_world@bb.tail_local
        print(b.name, 'head', tuple(round(x,3) for x in h), 'tail', tuple(round(x,3) for x in t), 'mode', b.rotation_mode)
print('actions', [a.name for a in bpy.data.actions])
print('cycles devices', bpy.context.preferences.addons.keys())
