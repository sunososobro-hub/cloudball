"""Forward kinematics for the cgspeed CMU BVH (ZYX channels, Y up)."""
from math import radians
from mathutils import Vector as V, Euler, Matrix

def read_motion(path):
    stack, joints, frames = [], [], []
    with open(path) as f:
        for line in f:
            a=line.split()
            if not a: continue
            if a[0]=='MOTION': break
            if a[0] in ('JOINT','ROOT','End'): stack.append(a[1])
            elif a[0]=='}': stack.pop()
            elif a[0]=='OFFSET': offset=V(map(float,a[1:]))
            elif a[0]=='CHANNELS':
                assert a[-3:]==['Zrotation','Yrotation','Xrotation']
                joints.append((stack[-1],stack[-2] if len(stack)>1 else None,offset))
        count=int(next(f).split()[-1])
        assert abs(float(next(f).split()[-1])-1/120)<1e-6
        for line in f:
            if not line.strip(): continue
            row=list(map(float,line.split()))
            p={None:V(row[:3])}
            rot={None:Matrix.Rotation(radians(90),3,'X')}
            p[None]=rot[None]@p[None]
            for n,(j,parent,off) in enumerate(joints,1):
                p[j]=p[parent]+rot[parent]@off
                rot[j]=rot[parent]@Euler([radians(a) for a in reversed(row[3*n:3*n+3])]).to_matrix()
            frames.append((p,rot))
    assert count==len(frames)
    return frames
