"""Anatomical pivots are in original scene space (m), not a T-pose."""
import bpy
from mathutils import Vector as V
from pathlib import Path
s=bpy.context.scene
bpy.context.preferences.filepaths.save_version=0
s.cycles.use_denoising=False
parts={o['part']:o for o in s.objects if 'part' in o}
assert parts[1].name=='CB Yang • face'
arm=bpy.data.armatures.new('Owls 56')
rig=bpy.data.objects.new('Owls56',arm)
s.collection.objects.link(rig)
bpy.ops.object.select_all(action='DESELECT')
bpy.context.view_layer.objects.active=rig
rig.select_set(True)
bpy.ops.object.mode_set(mode='EDIT')
def bone(name,head,tail,parent=None):
    b=arm.edit_bones.new(name)
    b.head=head
    b.tail=tail
    if parent: b.parent=arm.edit_bones[parent]
    return V(tail)
belt=bone('Hips',(-.015,.012,.83),(-.015,.012,.91))
mid=bone('Spine',belt,(.023,-.01,1.14),'Hips')
top=bone('Chest',mid,(.057,-.029,1.332),'Spine')
jaw=bone('Neck',top,(.089,-.049,1.431),'Chest')
bone('Head',jaw,(.121,-.069,1.66),'Neck')
for side,shoulder,elbow,wrist,fingers,hip,knee,ankle,toe in [
 ('R',(-.129,-.012,1.359),(-.448,.021,1.436),(-.526,.005,1.702),(-.554,-.018,1.829),(-.102,.023,.827),(-.307,-.068,.468),(-.58,.132,.131),(-.475,-.052,.09)),
 ('L',(.243,-.046,1.305),(.483,-.236,1.175),(.686,-.358,1.265),(.810,-.372,1.365),(.072,.001,.827),(.504,-.158,.522),(.585,-.21,.108),(.795,-.243,.108))]:
    bone('Clavicle.'+side,top,shoulder,'Chest')
    bone('UpperArm.'+side,shoulder,elbow,'Clavicle.'+side)
    bone('Forearm.'+side,elbow,wrist,'UpperArm.'+side)
    bone('Hand.'+side,wrist,fingers,'Forearm.'+side)
    bone('Thigh.'+side,hip,knee,'Hips')
    bone('Shin.'+side,knee,ankle,'Thigh.'+side)
    bone('Foot.'+side,ankle,toe,'Shin.'+side)
bone('Ball',(-.551,-.038,1.793),(-.551,-.038,1.868))
bpy.ops.object.mode_set(mode='OBJECT')
rig.show_in_front=True
arm.display_type='STICK'
def ramp(a,b,v):
    u=min(1,max(0,(v-a)/(b-a)))
    return u*u*(3-2*u)
def weights(i,v):
    if i<=46: return {'Head':1}
    if i==49: return {'Neck':1}
    if i<124:
        low=1-ramp(.936,1.112,v.z)
        high=ramp(1.047,1.22,v.z)
        return {'Hips':low,'Spine':1-low-high,'Chest':high}
    if 158<=i<=267: return {'Ball':1}
    if 154<=i<=277: return {'Hand.R':1}
    if 278<=i<=354: return {'Hand.L':1}
    if i<=153:
        side='R' if i<=136 or i==153 else 'L'
        if i in (134,135,136) or 147<=i<=152: return {'Forearm.'+side:1}
        if i in (133,146): return {'UpperArm.'+side:.5,'Forearm.'+side:.5}
        return {'UpperArm.'+side:1}
    if i<372: return {'Hips':1}
    if i>=394: return {'Foot.R' if i<432 else 'Foot.L':1}
    side='R' if i<383 else 'L'
    if i in range(376,383) or i in range(387,394): return {'Shin.'+side:1}
    b=arm.bones['Thigh.'+side]
    along=(v-b.head_local).dot((b.tail_local-b.head_local).normalized())
    pelvis=1-ramp(.012,.208,along)
    calf=ramp(b.length-.072,b.length+.058,along)
    return {'Hips':pelvis,'Thigh.'+side:1-pelvis-calf,'Shin.'+side:calf}

bpy.ops.object.select_all(action='DESELECT')
for i,o in parts.items():
    for uv in o.data.uv_layers: uv.name='UVMap'
    groups={}
    for v in o.data.vertices:
        for name,w in weights(i,v.co).items():
            if w<1e-7: continue
            if name not in groups: groups[name]=o.vertex_groups.new(name=name)
            groups[name].add([v.index],w,'REPLACE')
    o.select_set(True)
bpy.context.view_layer.objects.active=body=parts[1]
bpy.ops.object.join()
del body['part']
body.name='Yang 56'
body.data.name='Uniform, player and equipment'
body.parent=rig
body.modifiers.new('Skin','ARMATURE').object=rig
assert all(0<len(v.groups)<=4 and abs(sum(g.weight for g in v.groups)-1)<1e-5 for v in body.data.vertices)
assert len(body.data.loop_triangles)==s['player_triangles']
print('RIG',len(arm.bones),len(body.data.vertices),len(body.data.materials),list(body.data.uv_layers.keys()))
bpy.ops.outliner.orphans_purge(do_recursive=True)
bpy.ops.wm.save_as_mainfile(filepath=str(Path('out/Owls56-02-Rig.blend').resolve()),compress=True)
