# #1600: owner images -> tileable, low-frequency-flattened, tone-matched webp ground colour maps.  usage: make_ground_tex.py <img dir> assets/tex
from PIL import Image
import numpy as np,sys
import sys
A=sys.argv[1].rstrip('/')+'/'   # dir holding grass.jpg and clay.jpg (owner's 1500 px images)
O=sys.argv[2].rstrip('/')+'/'   # assets/tex/
def lin(a): return np.where(a<=.04045,a/12.92,((a+.055)/1.055)**2.4)
def srgb(l): return np.where(l<=.0031308,l*12.92,1.055*np.power(np.clip(l,0,1),1/2.4)-.055)
def tileable(a):
    n=a.shape[0];r=np.roll(a,(n//2,n//2),(0,1))
    t=np.abs(np.linspace(-1,1,n));m1=np.clip((1-t)/.5,0,1);m1=m1*m1*(3-2*m1)  # 1 in centre, 0 at edges
    m=(m1[:,None]*m1[None,:])[...,None]
    return a*m+r*(1-m)
def flat(a,sig):
    n=a.shape[0];f=np.fft.fftfreq(n);k=np.exp(-2*(np.pi*sig)**2*(f[:,None]**2+f[None,:]**2))
    l=lin(a);b=np.stack([np.real(np.fft.ifft2(np.fft.fft2(l[...,c])*k)) for c in range(3)],-1)
    return srgb(np.clip(l/np.maximum(b,1e-4)*l.mean((0,1)),0,1))
def tone(a,target_lum):
    l=lin(a);Y=(l@[.2126,.7152,.0722]).mean();return np.clip(srgb(l*target_lum/Y),0,1)
for name,src,lum,glob in [('grass_hi','grass.jpg',.118*1.15,1),('dirt_hi','clay.jpg',.147*1.15,0)]:
    a=np.asarray(Image.open(A+src).convert('RGB'),dtype=np.float64)/255
    if glob: a=tileable(a)
    else: a=tileable(a)
    a=flat(a,a.shape[0]/14);a=tone(a,lum)
    im=Image.fromarray((a*255+.5).astype(np.uint8))
    for s in (1024,2048):
        im.resize((s,s),Image.LANCZOS).save(O+f'{name}_{s}_c.webp',quality=82,method=6)
    t=im.resize((512,512),Image.LANCZOS);big=Image.new('RGB',(1536,1536))
    for i in range(3):
        for j in range(3): big.paste(t,(i*512,j*512))
    big.save(f'{name}_3x3.jpg',quality=85)
