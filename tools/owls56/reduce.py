"""Build the real-time delivery mesh from Owls56.blend (Blender 4.3)."""
import bpy
from pathlib import Path

scene = bpy.context.scene
objects = list(scene.objects)
assert len(objects)==480 and objects[158].name=='Ball' and objects[372].name=='Ball pants'
out = Path('out').resolve()
out.mkdir(exist_ok=True)
bpy.context.preferences.filepaths.save_version=0
# Keep independent pieces until rigging, including the three crest UV maps.
def fraction(i, count):
    if i == 1: return .165
    if i in (46,153,354): return .28
    if i in range(112,124): return .095
    if i in (47,372,383): return .052
    if i in (158,159): return .23
    if i in range(160,268): return .25
    if i in (126,139,135,148,280,279,377,388): return .065
    if i in (395,433): return .055
    if i in (396,397,398,434,435,436): return .025
    if 50<=i<=99: return .19
    if count>=3500: return .09
    if count>=900: return .128
    return max(.21, min(1, 38/count))

dg=bpy.context.evaluated_depsgraph_get()
assets=[]
for i,o in enumerate(objects[:470]):
    if o.type not in {'FONT','MESH','CURVE'}: continue
    src=o.evaluated_get(dg)
    mesh=bpy.data.meshes.new_from_object(src, depsgraph=dg)
    mesh.transform(o.matrix_world)
    if o.matrix_world.to_3x3().determinant()<0: mesh.flip_normals()
    count=len(mesh.loop_triangles)
    target=bpy.data.objects.new('CB '+o.name,mesh)
    scene.collection.objects.link(target)
    target['part']=i
    mod=target.modifiers.new('Silhouette budget','DECIMATE')
    mod.ratio=fraction(i,count)
    mod.use_collapse_triangulate=True
    assets.append((target,count))
for o in objects[:470]:
    bpy.data.objects.remove(o,do_unlink=True)
dg=bpy.context.evaluated_depsgraph_get()
built=[bpy.data.meshes.new_from_object(o.evaluated_get(dg),depsgraph=dg) for o,c in assets]
for (o,count),mesh in zip(assets,built):
    o.modifiers.clear()
    o.data=mesh
    assert len(mesh.loop_triangles)>0,o.name
    print(o['part'],o.name,count,len(mesh.loop_triangles))
scene['source_triangles']=sum(c for o,c in assets)
scene['player_triangles']=sum(len(m.loop_triangles) for m in built)
print('STATS',scene['source_triangles'],scene['player_triangles'])
scene.camera=objects[477]
scene.camera.data.dof.use_dof=False
bpy.ops.outliner.orphans_purge(do_recursive=True)
bpy.ops.file.pack_all()
bpy.ops.wm.save_as_mainfile(filepath=str(out/'Owls56-01-Mesh.blend'),compress=True)
