"""Composite the two transparent Blender takes into an H.264 preview."""
import json, os, subprocess, sys
from functools import lru_cache
from pathlib import Path
import numpy as np
from PIL import Image, ImageDraw, ImageFont, ImageFilter

ROOT = Path(os.getenv('FONT_ROOT','/usr/share/fonts/truetype/artifacts'))
GOLD = '#ffbd5b'
WHITE = '#f6f3ff'
SOFT = '#b7aed2'
@lru_cache(None)
def font(size, kind='mono'):
    path = {'mono':'dm-mono/DMMono_400Regular.ttf',
            'title':'barlow-condensed/BarlowCondensed_700Bold_Italic.ttf',
            'bold':'inter/Inter_700Bold.ttf'}[kind]
    return ImageFont.truetype(str(ROOT/path),size)

def stage():
    y,x=np.mgrid[0:720,0:1280].astype('float32')
    glow=np.exp(-((x-815)/466)**2-((y-333)/455)**2)
    ground=np.exp(-((x-820)/496)**2-((y-645)/103)**2)
    haze=np.exp(-((x-990)/427)**2-((y-57)/280)**2)
    rgb=np.stack([10+48*glow+43*ground+8*haze,
                  9+30*glow+38*ground+12*haze,
                  24+83*glow+49*ground+37*haze],axis=2)
    rgb+=np.random.default_rng(56).normal(0,1.1,(720,1280,1))
    bg=Image.fromarray(rgb.clip(0,255).astype('uint8'))
    d=ImageDraw.Draw(bg,'RGBA')
    for i in range(3):
        a=61+i*13
        d.polygon([(a,45),(a+8,45),(a,64),(a-8,64)],GOLD)
    d.text((107,54),'CLOUDBALL',font=font(21,'bold'),anchor='lm',fill=WHITE)
    d.text((53,167),'O W L S    /    R H P',font=font(17),anchor='lt',fill=GOLD)
    d.text((43,196),'56',font=font(229,'title'),anchor='lt',fill=WHITE)
    d.text((48,385),'YANG',font=font(91,'title'),anchor='lt',fill=WHITE)
    d.line((55,493,290,493),fill=(196,180,241,90),width=1)
    d.text((55,518),'PITCH DELIVERY',font=font(19,'bold'),fill=SOFT,anchor='lt')
    # Project a subtle oval onto the studio floor.
    for width,height,alpha in [(425,55,40),(432,57,18)]:
        d.ellipse((790-width,646-height,790+width,646+height),
                  outline=(220,211,255,alpha),width=1)
    return bg

BG=stage()
def compose(shot,i):
    stem=Path('frames')/f'{shot}_{i}'
    player=Image.open(stem.with_suffix('.png')).convert('RGBA')
    marks=json.loads(stem.with_suffix('.json').read_text())
    frame=BG.copy()
    left=335
    def shadow(x,y,w,h,strength,blur):
        pad=blur*3
        box=(int(x-w-pad),int(y-h-pad),int(x+w+pad),int(y+h+pad))
        mask=Image.new('L',(box[2]-box[0],box[3]-box[1]))
        ImageDraw.Draw(mask).ellipse((pad,pad,mask.width-pad,mask.height-pad),fill=strength)
        frame.paste((8,4,20),box,mask.filter(ImageFilter.GaussianBlur(blur)))
    x,y,_=marks['HipsFloor']
    shadow(x+left-28,y,164,19,125,18)
    for side in ('R','L'):
        key='Foot.'+side
        x,y,_=marks[key+'Floor']
        z=max(0,marks[key][2]-.125)
        shadow(left+x,y,53,7,int(208*np.exp(-8*z)),int(5+30*z))
    frame.paste(player,(left,0),player)
    d=ImageDraw.Draw(frame)
    slow=shot=='B'
    label='REPLAY    0.25×' if slow else 'FULL SPEED    1×'
    d.text((1223,54),label,font=font(18),fill=WHITE,anchor='rm')
    phase=next(name for limit,name in [(310,'SET'),(376,'LEG LIFT'),(430,'STRIDE'),
                (441,'FOOT PLANT'),(453,'RELEASE'),(510,'FOLLOW THROUGH'),(556,'RECOVERY')] if i<limit)
    d.text((55,624),phase,font=font(18),fill=GOLD,anchor='lm')
    d.line((55,654,291,654),fill='#4c4269',width=3)
    d.line((55,654,55+round((i-215)*236/340),654),fill=GOLD,width=3)
    d.line((215,649,215,659),fill=WHITE,width=2)
    return frame

if __name__=='__main__':
    if len(sys.argv)>1:
        for key in sys.argv[1:]:
            compose(key[0],int(key[1:])).save(key+'.jpg',quality=94)
    else:
        target=Path('out/Owls56-Pitch.mp4')
        command=['ffmpeg','-loglevel','error','-y','-f','rawvideo','-pix_fmt','rgb24',
                 '-s','1280x720','-r','30','-i','-','-an','-c:v','libx264',
                 '-crf','16','-pix_fmt','yuv420p','-movflags','+faststart',
                 '-metadata','title=Cloudball | Owls 56 - Yang',
                 '-metadata','comment=Motion adapted from CMU 124_01, NSF EIA-0196217. BVH by cgspeed.',
                 str(target.with_suffix('.tmp.mp4'))]
        with subprocess.Popen(command,stdin=subprocess.PIPE) as video:
            for shot,indices in [('A',range(215,556,4)),('B',range(320,494))]:
                for i in indices:
                    video.stdin.write(compose(shot,i).tobytes())
        if video.returncode: raise SystemExit(video.returncode)
        target.with_suffix('.tmp.mp4').replace(target)
