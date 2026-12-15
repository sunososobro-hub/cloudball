"""Run: blender -b Owls56.blend --python render/blender/inspect_asset.py
Read-only inventory; requires Blender. Not yet executed in recovery environment.
"""
import bpy
import json

depsgraph = bpy.context.evaluated_depsgraph_get()
meshes = []
for obj in bpy.context.scene.objects:
    if obj.type != 'MESH':
        continue
    evaluated = obj.evaluated_get(depsgraph)
    mesh = evaluated.to_mesh()
    try:
        mesh.calc_loop_triangles()
        meshes.append({'name': obj.name, 'triangles': len(mesh.loop_triangles),
                       'materials': [m.name if m else None for m in mesh.materials],
                       'vertex_groups': len(obj.vertex_groups),
                       'armatures': [m.object.name for m in obj.modifiers if m.type == 'ARMATURE' and m.object]})
    finally:
        evaluated.to_mesh_clear()
report = {'blender': bpy.app.version_string, 'file': bpy.data.filepath,
          'triangles': sum(m['triangles'] for m in meshes), 'meshes': meshes,
          'armatures': [{'name': o.name, 'bones': [b.name for b in o.data.bones]} for o in bpy.context.scene.objects if o.type == 'ARMATURE'],
          'actions': [a.name for a in bpy.data.actions],
          'images': [{'name': i.name, 'path': i.filepath, 'packed': bool(i.packed_file)} for i in bpy.data.images],
          'fps': bpy.context.scene.render.fps / bpy.context.scene.render.fps_base}
print(json.dumps(report, ensure_ascii=False, indent=2))
