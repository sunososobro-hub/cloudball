import bpy,sys
from mathutils import Vector as V
s=bpy.context.scene
s.cycles.samples=5
s.cycles.max_bounces=0
s.render.image_settings.file_format='PNG'
s.render.image_settings.compression=5
s.render.resolution_x=920
s.render.resolution_y=720
s.camera.data.type='ORTHO'
s.camera.data.ortho_scale=2.57
s.camera.location=(3.05,-6.5,1.65)
s.camera.rotation_euler=(V((.38,0,.83))-s.camera.location).to_track_quat('-Z','Y').to_euler()
for m in bpy.data.materials:
    if m.name.startswith('Stage'): continue
    nt=m.node_tree
    def node(type,*args,operation=None):
        n=nt.nodes.new('ShaderNode'+type)
        if operation: n.operation=operation
        for j,x in enumerate(args):
            if isinstance(x,bpy.types.NodeSocket): nt.links.new(x,n.inputs[j])
            elif x!=None:n.inputs[j].default_value=x
        return n
    base=next(n for n in nt.nodes if n.type=='BSDF_PRINCIPLED').inputs['Base Color']
    color=base.links[0].from_socket if base.is_linked else tuple(base.default_value)
    N=node('NewGeometry').outputs['Normal']
    def dot(v):
        return node('VectorMath',N,V(v).normalized(),operation='DOT_PRODUCT').outputs[1]
    def math(op,a,b):
        return node('Math',a,b,operation=op).outputs[0]
    def mix(op,a,b,c):
        n=node('MixRGB',a,b,c)
        n.blend_type=op
        return n.outputs[0]
    def light(col,d,pow=1):
        f=math('POWER',math('MAXIMUM',0,dot(d)),pow)
        return mix('MULTIPLY',1,col,f)
    def add(a,b):return mix('ADD',1,a,b)
    lighting=add((.36,.34,.46,1),light((1.35,1.14,1.0,1),(.62,-.62,.72)))
    lighting=add(lighting,light((.45,.4,.61,1),(-1,-.36,.4)))
    warm=light((.58,.37,.25,1),(1,.97,.31),6)
    cool=light((.22,.21,.5,1),(-.75,1,.75),5)
    result=add(mix('MULTIPLY',1,color,lighting),add(warm,cool))
    ao=node('AmbientOcclusion',(1,1,1,1),.155)
    ao.samples=2
    result=mix('MULTIPLY',.62,result,ao.outputs[1])
    em=node('Emission',result,1)
    output=next(n for n in nt.nodes if n.type=='OUTPUT_MATERIAL')
    nt.links.new(em.outputs[0],output.inputs[0])
import json
from pathlib import Path
s.render.film_transparent=True
s.render.image_settings.color_mode='RGBA'
s.render.use_persistent_data=True
s.render.use_motion_blur=False
s.render.filter_size=1.25
s.render.image_settings.color_depth='8'
s.render.dither_intensity=0
bpy.data.objects['Plane'].hide_render=True
base=Path('frames').resolve()
base.mkdir(exist_ok=True)
arm=bpy.data.objects['Owls56']
def draw(shot,frame):
    stem=base/f'{shot}_{frame}'
    if stem.with_suffix('.png').exists() and stem.with_suffix('.json').exists(): return
    center=V((.42,-.02,.83))
    delta=V((1.95,-7,1.05))
    if shot=='B':
        delta=V((6.9,-3.65,.58))
        center=V((.40,-.06,.83))
        s.camera.data.ortho_scale=2.62
    else:
        s.camera.data.ortho_scale=2.57
    s.camera.location=center+delta
    s.camera.rotation_euler=(-delta).to_track_quat('-Z','Y').to_euler()
    s.frame_set(frame-214)
    inv=s.camera.matrix_world.inverted()
    def project(p):
        q=inv@p
        k=920/s.camera.data.ortho_scale
        return (460+q.x*k,360-q.y*k,p.z)
    marks={}
    for n in ('Foot.R','Foot.L','Ball','Hips'):
        b=arm.pose.bones[n]
        p=b.head.lerp(b.tail,.28) if n.startswith('Foot') else b.head.copy()
        marks[n]=project(p)
        p.z=0
        marks[n+'Floor']=project(p)
    stem.with_suffix('.json').write_text(json.dumps(marks))
    s.render.filepath=str(stem.with_suffix('.png'))
    bpy.ops.render.render(write_still=True)
if '--' in sys.argv:
    for f in sys.argv[sys.argv.index('--')+1:]:
        draw(f[0],int(f[1:]))
else:
    for i in range(215,556,4): draw('A',i)
    for i in range(320,494): draw('B',i)
