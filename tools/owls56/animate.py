"""Retarget CMU 124_01 to the original player's bind pose at 120 Hz."""
import bpy,sys
from pathlib import Path
from mathutils import Quaternion as Q
from math import sin,cos,pi,sqrt
sys.path.insert(0,str(Path(__file__).resolve().parent))
from motion import read_motion,V,Matrix,radians

scene=bpy.context.scene
rig=bpy.data.objects['Owls56']
body=bpy.data.objects['Yang 56']
bpy.context.preferences.filepaths.save_version=0
bones=rig.data.bones
frames=read_motion('124_01.bvh')
start,end,release=215,555,446
scene.frame_start=1
scene.frame_end=end-start+1
scene.render.fps=120
scene.render.fps_base=1
X,Y,Z=V((1,0,0)),V((0,1,0)),V((0,0,1))
def basis(x,up):
    x=x.normalized()
    y=up.cross(x).normalized()
    return Matrix((x,y,x.cross(y))).transposed().to_quaternion()
def direction(n):
    b=bones[n]
    return (b.tail_local-b.head_local).normalized()
def align(n,v,q):
    return (q@direction(n)).rotation_difference(v.normalized())@q
def clamp(t): return min(1,max(0,t))
def smooth(t):
    t=clamp(t)
    return t*t*(3-2*t)
def across(n):
    return bones[n+'.L'].head_local-bones[n+'.R'].head_local
basePelvis=basis(across('Thigh'),Z)
baseChest=basis(across('UpperArm'),bones['Chest'].tail_local-bones['Spine'].head_local)
baseHead=basis(V((.57,.822,0)),Z)
turn=Q(Z,radians(108))
sides=[('L','Left'),('R','Right')]
origin=V((8.8,5.5,0))
def point(p): return turn@((p-origin)*.052)
def segment(n,q):
    return q@(bones[n].tail_local-bones[n].head_local)

# Recover a level sole reference at a quiet sample and keep the studs on the floor.
footRef={}
studs={}
for a,label in sides:
    n='Foot.'+a
    g=body.vertex_groups[n].index
    studs[a]=[v.co.copy()-bones[n].head_local for v in body.data.vertices if v.groups[0].group==g]
    p0,r0=frames[40]
    toe=p0[label+'ToeBase']-p0[label+'Foot']
    toe.z=0
    footRef[a]=r0[label+'Foot'].inverted().to_quaternion()@basis(toe,Z)@basis(direction(n),Z).inverted()

prev={}
last={}
path={}
for i in range(start,end+1):
    p,r=frames[i]
    P={j:point(v) for j,v in p.items() if j}
    center=(P['LeftUpLeg']+P['RightUpLeg'])*.5
    shoulders=(P['LeftArm']+P['RightArm'])*.5
    root=center+Z*.035
    q={}
    q['Hips']=basis(P['LeftUpLeg']-P['RightUpLeg'],Z)@basePelvis.inverted()
    q['Chest']=basis(P['LeftArm']-P['RightArm'],shoulders-center)@baseChest.inverted()
    q['Spine']=q['Hips'].slerp(q['Chest'],.57)
    facing=turn@r['Head'].to_quaternion()
    q['Head']=basis(facing@X,facing@V((0,.96,-.28)))@baseHead.inverted()
    q['Neck']=q['Chest'].slerp(q['Head'],.53)
    targets={}
    for a,label in sides:
        names=[k+'.'+a for k in ('Clavicle','UpperArm','Forearm','Hand','Thigh','Shin','Foot')]
        clav,upper,fore,hand,thigh,shin,foot=names
        q[clav]=q['Chest']
        # Transport roll without discontinuities when the elbow straightens.
        for n,j,k in [(upper,'Arm','ForeArm'),(fore,'ForeArm','Hand')]:
            q[n]=align(n,P[label+k]-P[label+j],prev.get(n,q['Chest']))
        # The capture actor had no fielding glove. Clear the lead knee on the pull-in.
        if a=='L':
            tuck=smooth((i-412)/27)*smooth((504-i)/38)
            q[upper]=align(upper,(q[upper]@direction(upper)).lerp(V((-.34,.69,-.61)),tuck*.74),q[upper])
            q[fore]=align(fore,(q[fore]@direction(fore)).lerp(V((.84,-.15,.53)),tuck*.96),q[fore])
        d=(P[label+'HandIndex1']-P[label+'Hand']).normalized()
        armDir=(P[label+'Hand']-P[label+'ForeArm']).normalized()
        d=armDir.lerp(d,.46).normalized()
        if a=='L': d=d.lerp(V((.72,-.27,.61)),tuck).normalized()
        q[hand]=align(hand,d,prev.get(hand,q[fore]))
        q[foot]=turn@r[label+'Foot'].to_quaternion()@footRef[a]
        footPos=P[label+'Foot'].copy()
        floor=-min((q[foot]@v).z for v in studs[a])+.001
        # The tall kick in this take is softened to preserve the trouser silhouette.
        if a=='L':
            kick=smooth((i-317)/39)*smooth((422-i)/52)
            footPos=footPos.lerp(P['LeftLeg']-.34*Z,.55*kick)
        ground=smooth((footPos.z-.075)/.105)
        footPos.z=max(floor,floor*(1-ground)+(footPos.z+.038)*ground)
        targets[a]=footPos
        offset=q['Hips']@(bones[thigh].head_local-bones['Hips'].head_local)
        dist=footPos-root-offset
        reach=bones[thigh].length+bones[shin].length-.001
        if dist.z<0 and dist.length>reach:
            root.z=min(root.z,footPos.z-offset.z+sqrt(max(.01,reach**2-dist.x**2-dist.y**2)))
    for a,label in sides:
        thigh,shin='Thigh.'+a,'Shin.'+a
        hip=root+q['Hips']@(bones[thigh].head_local-bones['Hips'].head_local)
        aim=targets[a]-hip
        pole=P[label+'Leg']-P[label+'UpLeg']
        axis=aim.normalized()
        out=(pole-axis*pole.dot(axis)).normalized()
        length=min(aim.length,bones[thigh].length+bones[shin].length-.0001)
        u=(bones[thigh].length**2+length**2-bones[shin].length**2)/(2*length)
        knee=hip+axis*u+out*sqrt(max(0,bones[thigh].length**2-u*u))
        q[thigh]=align(thigh,knee-hip,q['Hips'])
        q[shin]=align(shin,targets[a]-knee,q[thigh])
    # Compute the grip from the very same hierarchy that drives skinning.
    heads={'Hips':root}
    for b in bones:
        if b.parent:
            heads[b.name]=heads[b.parent.name]+q[b.parent.name]@(b.head_local-b.parent.head_local)
    grip=heads['Hand.R']+q['Hand.R']@(bones['Ball'].head_local-bones['Hand.R'].head_local)
    path[i]=grip
    if i<=release:
        heads['Ball']=grip
        q['Ball']=q['Hand.R']
        spin0=q['Ball']
    else:
        t=min(.48,(i-release)/120)
        heads['Ball']=path[release]+V((34,0,.65))*t-Z*(4.905*t*t)
        q['Ball']=Q(-Y,2*pi*25*t)@spin0
    for b in bones:
        n=b.name
        pb=rig.pose.bones[n]
        local=b.matrix_local.to_quaternion()
        rot=local.inverted()@(q[b.parent.name].inverted() if b.parent else Q())@q[n]@local
        if n in last: rot.make_compatible(last[n])
        last[n]=rot
        pb.rotation_quaternion=rot
        pb.keyframe_insert('rotation_quaternion',frame=i-start+1,group=n)
        if not b.parent:
            pb.location=local.inverted()@(heads[n]-b.head_local)
            pb.keyframe_insert('location',frame=i-start+1,group=n)
    prev=q
    if i%20==0 or 441<=i<=449:
        print('POSE',i,*(tuple(round(x,3) for x in v) for v in (root,grip,heads['Hand.L'],heads['Head'])))
action=rig.animation_data.action
action.name='Owls56_Pitch_R'
for fc in action.fcurves:
    for key in fc.keyframe_points: key.interpolation='LINEAR'
for label,i in [('Set',start),('Lift',358),('Stride',405),('Plant',430),('Release',release),('Follow Through',477)]:
    scene.timeline_markers.new(label,frame=i-start+1)
rig['motion_source']='CMU 124_01 / cgspeed BVH'
rig['release_frame']=release-start+1
rig['release_seconds']=(release-start)/120
scene.frame_set(1)
scene.camera.location=(3.1,-6.6,1.35)
scene.camera.rotation_euler=(V((.37,0,.94))-scene.camera.location).to_track_quat('-Z','Y').to_euler()
scene.camera.data.lens=58
scene.render.resolution_x=1280
scene.render.resolution_y=720
scene.render.resolution_percentage=100
rig.show_in_front=False
bpy.ops.wm.save_as_mainfile(filepath=str(Path('out/Owls56-03-Pitch.blend').resolve()),compress=True)
