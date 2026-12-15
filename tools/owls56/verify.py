"""Round trip sample joint positions at 120 Hz, including release."""
from pathlib import Path
import bpy
s=bpy.context.scene
test=[1,86,144,211,232,233,245,340]
def points(arm,f):
    bpy.context.scene.frame_set(f)
    return {b.name:arm.matrix_world@b.head for b in arm.pose.bones}
ref={f:points(bpy.data.objects['Owls56'],f) for f in test}
bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.context.scene.render.fps=120
bpy.ops.import_scene.gltf(filepath=str(Path('out/Owls56-Pitch.glb').resolve()))
rig=next(o for o in bpy.context.scene.objects if o.type=='ARMATURE')
print('action',rig.animation_data.action.frame_range[:],len(rig.pose.bones))
print('crest',[(im.name,im.size[:]) for im in bpy.data.images])
for f in test:
    p=points(rig,f-1)
    err=max((ref[f][k]-p[k]).length for k in ref[f])
    print('frame',f,'max error',err)
    assert err<.0001
