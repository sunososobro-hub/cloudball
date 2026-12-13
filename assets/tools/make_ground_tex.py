# #1600: owner images -> tileable, low-frequency-flattened, tone-matched webp ground colour maps.  usage: make_ground_tex.py <img dir> assets/tex
# #1616: from the same tiles, a height field (band-passed luminance), then a tangent-space normal map (<name>_<px>_n.webp, OpenGL +Y, three.js flipY)
#   and an ORM map (<name>_<px>_orm.webp, R = AO from the height, G = roughness: rougher in the pits, B = 0), so the light answers the painted surface.
#   usage without the owner's source images: make_ground_tex.py --maps assets/tex   (derives from the shipped <name>_2048_c.webp)
from PIL import Image
import numpy as np,sys
SIZES=(1024,2048)
LUM=[.2126,.7152,.0722]
# Height band, in texels of the 2048 tile: below H_LO is codec noise, above H_HI is tone (stains, mowing), not relief.
H_LO,H_HI=1.5,22.0
CAVITY_SIG=7.0        # texels (2048): a pit is a texel lower than its neighbourhood of this radius
# Targets = the mean / spread of the ambientCG maps the ground shader was tuned on (render/game.js roughnessNode, aoNode), measured from
# assets/tex/{dirt,grass}_{n,orm}.jpg, so the swap changes the grain and not the overall brightness. n_std = std of the encoded normal x/y (0..1).
MAPS={'grass_hi':dict(n_std=.075,ao=(.808,.082),rough=(.263,.082)),'dirt_hi':dict(n_std=.065,ao=(.717,.104),rough=(.660,.075))}
NORMAL_Q,ORM_Q=88,80  # webp quality
def lin(a): return np.where(a<=.04045,a/12.92,((a+.055)/1.055)**2.4)
def srgb(l): return np.where(l<=.0031308,l*12.92,1.055*np.power(np.clip(l,0,1),1/2.4)-.055)
def tileable(a):
    n=a.shape[0];r=np.roll(a,(n//2,n//2),(0,1))
    t=np.abs(np.linspace(-1,1,n));m1=np.clip((1-t)/.5,0,1);m1=m1*m1*(3-2*m1)  # 1 in centre, 0 at edges
    m=(m1[:,None]*m1[None,:])[...,None]
    return a*m+r*(1-m)
def blur(x,sig):  # periodic Gaussian (the tile wraps), sig in texels
    n=x.shape[0];f=np.fft.fftfreq(n);k=np.exp(-2*(np.pi*sig)**2*(f[:,None]**2+f[None,:]**2))
    return np.real(np.fft.ifft2(np.fft.fft2(x)*k))
def flat(a,sig):
    l=lin(a);b=np.stack([blur(l[...,c],sig) for c in range(3)],-1)
    return srgb(np.clip(l/np.maximum(b,1e-4)*l.mean((0,1)),0,1))
def tone(a,target_lum):
    l=lin(a);Y=(l@LUM).mean();return np.clip(srgb(l*target_lum/Y),0,1)
def periodic(u):  # Moisan's periodic component: takes the jump across the wrap (resize + codec leave one in the colour tile) out of u,
    n,m=u.shape;v=np.zeros_like(u)  # spread smoothly, so the band-pass below does not turn the tile edge into a ridge every tile
    d=u[-1,:]-u[0,:];v[0,:]+=d;v[-1,:]-=d;d=u[:,-1]-u[:,0];v[:,0]+=d;v[:,-1]-=d
    den=2*np.cos(2*np.pi*np.fft.fftfreq(n))[:,None]+2*np.cos(2*np.pi*np.fft.fftfreq(m))[None,:]-4;den[0,0]=1
    S=np.fft.fft2(v)/den;S[0,0]=0;return u-np.real(np.fft.ifft2(S))
def height(a):  # a: tileable sRGB colour 0..1 at 2048 -> unit-std height, bright = high (lit grain and blades), dark = pit
    Y=periodic(a@LUM);h=blur(Y,H_LO)-blur(Y,H_HI);return h/h.std()
def normal(h,n_std):  # tangent-space, wrap-around central differences; slope scale solved so the encoded x/y spread is n_std
    gx=(np.roll(h,-1,1)-np.roll(h,1,1))/2;gy=(np.roll(h,-1,0)-np.roll(h,1,0))/2  # d/dcol, d/drow (row runs down = -v)
    def enc(s):
        v=np.stack([-s*gx,s*gy,np.ones_like(h)],-1);return v/np.linalg.norm(v,axis=-1,keepdims=True)*.5+.5
    lo,hi=0.,64.
    for _ in range(40):
        s=(lo+hi)/2
        if enc(s)[...,:2].std()<n_std: lo=s
        else: hi=s
    return enc(s)
def orm(h,ao,rough):
    c=blur(h,CAVITY_SIG)-h;c/=c.std()  # cavity: > 0 in a pit
    return np.stack([np.clip(ao[0]-ao[1]*c,0,1),np.clip(rough[0]+rough[1]*c,0,1),np.zeros_like(h)],-1)
def to_img(x): return Image.fromarray((np.clip(x,0,1)*255+.5).astype(np.uint8))
def save_maps(a,name,O):  # a: the finished colour tile (any size); writes <name>_<px>_n.webp and _orm.webp
    P=MAPS[name];big=max(SIZES)
    if a.shape[0]!=big: a=np.asarray(to_img(a).resize((big,big),Image.LANCZOS),dtype=np.float64)/255
    h=height(a);n=normal(h,P['n_std']);o=orm(h,P['ao'],P['rough'])
    for s in SIZES:
        if s==big: ns,os_=n,o
        else:
            ns=np.asarray(to_img(n).resize((s,s),Image.LANCZOS),dtype=np.float64)/255;v=ns*2-1;ns=v/np.linalg.norm(v,axis=-1,keepdims=True)*.5+.5
            os_=np.asarray(to_img(o).resize((s,s),Image.LANCZOS),dtype=np.float64)/255
        to_img(ns).save(O+f'{name}_{s}_n.webp',quality=NORMAL_Q,method=6);to_img(os_).save(O+f'{name}_{s}_orm.webp',quality=ORM_Q,method=6)
if __name__=='__main__':
    if sys.argv[1]=='--maps':
        O=sys.argv[2].rstrip('/')+'/'
        for name in MAPS: save_maps(np.asarray(Image.open(O+f'{name}_{max(SIZES)}_c.webp').convert('RGB'),dtype=np.float64)/255,name,O)
        sys.exit(0)
    A=sys.argv[1].rstrip('/')+'/'   # dir holding grass.jpg and clay.jpg (owner's 1500 px images)
    O=sys.argv[2].rstrip('/')+'/'   # assets/tex/
    for name,src,lum in [('grass_hi','grass.jpg',.118*1.15),('dirt_hi','clay.jpg',.147*1.15)]:
        a=np.asarray(Image.open(A+src).convert('RGB'),dtype=np.float64)/255
        a=tileable(a);a=flat(a,a.shape[0]/14);a=tone(a,lum)
        im=to_img(a)
        for s in SIZES:
            im.resize((s,s),Image.LANCZOS).save(O+f'{name}_{s}_c.webp',quality=82,method=6)
        save_maps(a,name,O)
        t=im.resize((512,512),Image.LANCZOS);big=Image.new('RGB',(1536,1536))
        for i in range(3):
            for j in range(3): big.paste(t,(i*512,j*512))
        big.save(f'{name}_3x3.jpg',quality=85)
