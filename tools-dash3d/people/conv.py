# Rocketbox (Microsoft, MIT) people -> glTF for the first-person store. python3 conv.py  (bpy). Textures are swapped for small WebP after.
import bpy,sys,os,math
from mathutils import Matrix,Quaternion,Vector
R='r/Assets/'
CH={'dee':('Adults/Female_Party_02','f'),'trey':('Adults/Male_Adult_04','m'),'cole':('Professions/Business_Female_01','f'),'unc':('Professions/Wood_Male_01','m'),'nia':('Professions/Medical_Female_01','f'),'marcus':('Adults/Male_Adult_17','m'),'joy':('Adults/Female_Adult_09','f'),'sam':('Adults/Male_Adult_12','m')}
AN={'idle':('static','idle_neutral_01',3),'look':('static','idle_neutral_03',3),'talk':('static','gestic_talk_neutral_01',3),'walk':('xy','walk_neutral',1)}
FACE=('Eye','Jaw','Lip','Tongue','Mouth','Masseter','Caninus','Cheek','brow','Nose')
def imp(p):
    a=set(bpy.data.objects); bpy.ops.import_scene.fbx(filepath=p); return [o for o in bpy.data.objects if o not in a]
def arm(objs): return next(o for o in objs if o.type=='ARMATURE')
for cid,(path,g) in CH.items():
    bpy.ops.wm.read_factory_settings(use_empty=True); bpy.context.scene.render.fps=30
    b=os.path.basename(path); obs=imp(f'{R}Avatars/{path}/Export/{b}.fbx'); A=arm(obs)
    for o in obs:
        if o.type=='EMPTY': bpy.data.objects.remove(o)
    obs=[o for o in bpy.data.objects]
    A.animation_data_clear(); first=cid==('dee' if g=='f' else 'trey')
    bpy.context.view_layer.update()
    restz=(A.matrix_world@A.data.bones['Bip01 Pelvis'].matrix_local).translation.z
    if first:
        A.animation_data_create()
        for name,(kind,f,step) in AN.items():
            src=imp(f'{R}Animations/all_animations_max_motextr_{kind}/{g}_{f}.max.fbx'); S=arm(src); act0=S.animation_data.action if S.animation_data else None
            rng=[a.frame_range for a in bpy.data.actions if not a.name.startswith('csd_')]; f0=int(min(r[0] for r in rng)); f1=int(max(r[1] for r in rng)); print(cid,name,f0,f1)
            if name in('idle','look','talk'): f1=min(f1,f0+330)
            bones=[p.name for p in A.pose.bones if p.name in S.pose.bones and not any(k in p.name for k in FACE)]
            data=[]
            for fr in range(f0,f1+1,step):
                bpy.context.scene.frame_set(fr); row={}
                for n in bones:
                    s=S.pose.bones[n]; W=S.matrix_world@s.matrix
                    row[n]=(W.to_quaternion() if not s.parent or s.parent.name not in S.pose.bones else (s.parent.matrix.inverted()@s.matrix).to_quaternion(), W.translation.copy())
                data.append(row)
            srest=(S.matrix_world@S.data.bones['Bip01 Pelvis'].matrix_local).translation.z
            z0=sum(d['Bip01 Pelvis'][1].z for d in data)/len(data); dx=(data[-1]['Bip01 Pelvis'][1]-data[0]['Bip01 Pelvis'][1]); sp=Vector((dx.x,dx.y)).length/((f1-f0)/30); print('  pelvis',round(z0,3),'rest',round(restz,3),'speed',round(sp,3))
            act=bpy.data.actions.new('csd_'+name); A.animation_data.action=act; Ai=A.matrix_world.inverted(); Aq=A.matrix_world.to_quaternion().inverted(); k=restz/ (z0*1.015) if name!='x' else 1
            prev={}
            for i,row in enumerate(data):
                t=i/max(1,len(data)-1)
                for n in bones:
                    p=A.pose.bones[n]; q,loc=row[n]; bone=p.bone
                    if bone.parent and bone.parent.name in A.pose.bones:
                        rl=(bone.parent.matrix_local.inverted()@bone.matrix_local).to_quaternion(); bq=rl.inverted()@q
                    else:
                        rl=bone.matrix_local; bq=rl.to_quaternion().inverted()@(Aq@q)
                        L=loc.copy(); base=data[0][n][1]; L.x=(L.x-base.x-dx.x*t)*k; L.y=(L.y-base.y-dx.y*t)*k; L.z*=k
                        if name=='walk': pass
                        p.location=(rl.inverted()@(Ai@L)); p.keyframe_insert('location',frame=i*step)
                    if n in prev and prev[n].dot(bq)<0: bq=-bq
                    prev[n]=bq.copy(); p.rotation_mode='QUATERNION'; p.rotation_quaternion=bq; p.keyframe_insert('rotation_quaternion',frame=i*step)
            for o in src: bpy.data.objects.remove(o)
            for a in list(bpy.data.actions):
                if not a.name.startswith('csd_'): bpy.data.actions.remove(a)
        for a in bpy.data.actions:
            t=A.animation_data.nla_tracks.new(); t.name=a.name[4:]; t.strips.new(a.name[4:],0,a)
        A.animation_data.action=None
    for m in bpy.data.materials: m.use_nodes=True
    bpy.ops.object.select_all(action='DESELECT')
    for p in A.pose.bones: p.matrix_basis=Matrix()
    bpy.ops.export_scene.gltf(filepath=f'out/{cid}.glb',export_format='GLB',export_materials='EXPORT',export_image_format='NONE',export_animations=first,export_animation_mode='NLA_TRACKS',export_force_sampling=False,export_optimize_animation_size=True,export_tangents=False,export_yup=True,export_all_influences=False)
    # what each material is (body / head / opacity) by its texture prefix
    pre=[m.name for m in next(o for o in obs if o.type=='MESH').data.materials] if True else []
    print(cid,pre,os.path.getsize(f'out/{cid}.glb'))
