"""Export only the skinned player. Keep the transparent crest portable."""
import bpy,json,struct
from pathlib import Path
s=bpy.context.scene
rig=bpy.data.objects['Owls56']
bpy.ops.object.select_all(action='DESELECT')
for o in (rig,bpy.data.objects['Yang 56']): o.select_set(True)
bpy.context.view_layer.objects.active=rig
s.frame_set(1)
for m in bpy.data.materials:
    if not m.use_nodes or m.name.startswith('Stage'): continue
    nodes=m.node_tree.nodes
    shader=next(n for n in nodes if n.type=='BSDF_PRINCIPLED')
    # Procedural cloth and layered skin shaders are Blender-specific.
    if m.name=='Official team crest':
        image=next(n.image for n in nodes if n.type=='TEX_IMAGE')
        path=Path('out/crest.png').resolve()
        image.filepath_raw=str(path)
        image.file_format='PNG'
        image.save()
        image.unpack(method='REMOVE') if image.packed_file else None
        image.filepath=str(path)
        image.reload()
    else:
        for n in list(nodes):
            if n.type not in ('BSDF_PRINCIPLED','OUTPUT_MATERIAL'): nodes.remove(n)
        if 'facial skin' in m.name:
            shader.inputs['Base Color'].default_value=(.52,.205,.108,1)
    shader.inputs['Roughness'].default_value=.63
    shader.inputs['Specular IOR Level'].default_value=.5
out=Path('out/Owls56-Pitch.glb').resolve()
bpy.ops.export_scene.gltf(filepath=str(out),export_format='GLB',use_selection=True,
    export_animations=True,export_animation_mode='ACTIONS',export_force_sampling=True,
    export_frame_range=True,export_anim_slide_to_zero=True,export_skins=True,
    export_extras=True,export_yup=True,export_cameras=False,export_lights=False)
raw=out.read_bytes()
magic,version,size,n,kind=struct.unpack_from('<4s4I',raw)
assert magic==b'glTF' and version==2 and size==len(raw)
doc=json.loads(raw[20:20+n])
assert len(doc['skins'])==len(doc['animations'])==len(doc['meshes'])==1
assert len(doc['skins'][0]['joints'])==20
clip=doc['animations'][0]
ts=doc['accessors'][clip['samplers'][0]['input']]
tris=sum(doc['accessors'][p['indices']]['count']//3 for p in doc['meshes'][0]['primitives'])
print('GLB',size,clip['name'],len(clip['channels']),ts['min'],ts['max'],tris,doc.get('images'))
assert abs(ts['max'][0]-340/120)<.001 and ts['min'][0]==0
assert all('uri' not in r for k in ['images','buffers'] for r in doc[k])
assert doc['images'][0]['mimeType']=='image/png'
assert tris==s['player_triangles']
