# #1618: clay / grass colour on a rendered frame, after tone mapping. Shoots the default night park from the centre-field pitch
# camera and the low infield camera, then samples fixed ground patches (world points projected by the frame's own camera, median of a
# 9 x 9 px box, sRGB) so a before (`?off=claytone`) and an after frame read the same patch.
# THREE_DIR=.../node_modules/three/ OUT=dir [TIER=0] [OFF=claytone] [TAG=before] python3 render/tools/claytone_shot.py REPO [T=0.5]
# (npm i three@0.186.1; the CDN is blocked in sessions). Swiftshader: colours are exact, timings are not a phone's.
import sys,os,asyncio,mimetypes,json,statistics
# Compare two runs (the JSON each run prints): python3 render/tools/claytone_shot.py cmp before.json after.json
#   per patch after / before (sRGB), and the mean per camera against the wanted ratio = broadcast photo / owner's game frame (issue #1618).
GAME={'dirt':(199,115,61),'grass':(104,142,66)};REF={'dirt':(169,99,51),'grass':(90,115,40)}  # #c7733d -> #a96333, #688e42 -> #5a7328
def compare(fb,fa):
  B=json.load(open(fb));A=json.load(open(fa))
  for kind in ('dirt','grass'):
    want=[REF[kind][c]/GAME[kind][c] for c in range(3)];every=[]
    for cam in B['cams']:
      b={tuple(p['at']):p for p in B['cams'][cam][kind]};a={tuple(p['at']):p for p in A['cams'][cam][kind]};rs=[]
      for at in b:
        if at in a: rs.append([a[at]['rgb'][c]/max(1,b[at]['rgb'][c]) for c in range(3)]);print(kind,cam,at,b[at]['hex'],'->',a[at]['hex'])
      every+=rs;m=[sum(r[c] for r in rs)/len(rs) for c in range(3)]
      print(f'{kind} {cam}: mean after/before',[round(x,3) for x in m],'want',[round(x,3) for x in want],'off %',[round(100*(m[c]/want[c]-1),1) for c in range(3)])
    m=[sum(r[c] for r in every)/len(every) for c in range(3)]
    print(f'{kind} all: mean after/before',[round(x,3) for x in m],'off %',[round(100*(m[c]/want[c]-1),1) for c in range(3)])
if len(sys.argv)>3 and sys.argv[1]=='cmp': compare(sys.argv[2],sys.argv[3]);sys.exit(0)
from playwright.async_api import async_playwright
from PIL import Image
REPO=sys.argv[1];T=float(sys.argv[2]) if len(sys.argv)>2 else .5
OUT=os.environ.get('OUT','render/shots');TH=os.environ.get('THREE_DIR','node_modules/three/');BASE='http://localhost/'  # localhost = dev site: ?off= applies
TIER=int(os.environ.get('TIER','0'));OFF=os.environ.get('OFF','');TAG=os.environ.get('TAG','after' if not OFF else 'before')
CAMS=[('cf',[1.6,16,-112],[0,0,-30],16),('low',[14,1.2,-8],[0,0,-25],50)]  # relief_shot.py's cameras
PTS={'dirt':[[13,-33],[-13,-33],[22,-25],[-22,-25],[10,-36],[-10,-36]],'grass':[[6,-12],[-6,-12],[0,-28],[5,-24],[-5,-24],[-3,-31]]}  # infield skin; infield square
W,H,BOX=800,450,4
HOOK=('placeCamera(dt);if(window.__cam){const C=window.__cam;rig.rotation.set(0,0,0);rig.position.set(...C.p);camera.position.set(0,0,0);rig.updateMatrixWorld(true);'
      'camera.fov=C.f;camera.lookAt(...C.t);camera.updateProjectionMatrix();camera.updateMatrixWorld(true);'
      'window.__proj=(x,z)=>{const v=new THREE.Vector3(x,0,z).project(camera);return [(v.x+1)/2,(1-v.y)/2,v.z]}}')
def sample(im,u,v):
  x,y=round(u*W),round(v*H)
  if not(BOX<=x<W-BOX and BOX<=y<H-BOX): return None
  px=[im.getpixel((i,j)) for i in range(x-BOX,x+BOX+1) for j in range(y-BOX,y+BOX+1)]
  return [round(statistics.median(p[c] for p in px)) for c in range(3)]
async def main():
  os.makedirs(OUT,exist_ok=True)
  async with async_playwright() as p:
    b=await p.chromium.launch(executable_path=os.environ.get('CHROME','/usr/bin/google-chrome'),args=['--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader','--ignore-gpu-blocklist'])
    pg=await b.new_page(viewport={'width':W,'height':H})
    async def route(r):
      u=r.request.url
      if 'cdn.jsdelivr.net/npm/three@0.186.1/' in u:
        path=TH+u.split('three@0.186.1/')[1].split('?')[0].replace('.min.js','.js')
        return await (r.fulfill(path=path,content_type='application/javascript',headers={'access-control-allow-origin':'*'}) if os.path.exists(path) else r.fulfill(status=404))
      if u.startswith(BASE):
        path=REPO+'/'+u[len(BASE):].split('?')[0]
        if not os.path.exists(path): return await r.fulfill(status=404)
        if path.endswith('render/game.js'):
          return await r.fulfill(body=open(path,encoding='utf-8').read().replace('placeCamera(dt);',HOOK,1),content_type='application/javascript')
        return await r.fulfill(path=path,content_type=mimetypes.guess_type(path)[0] or 'application/octet-stream')
      return await r.abort()
    pg.on('pageerror',lambda e:print('ERR',e,file=sys.stderr))
    await pg.route('**/*',route)
    await pg.add_init_script("try{localStorage.setItem('zu_gl','1');localStorage.setItem('zu_tier','%d@'+Date.now())}catch(e){}"%TIER)
    await pg.goto(BASE+'play.html'+('?off='+OFF if OFF else ''));await pg.wait_for_function("()=>!document.getElementById('enter').disabled",timeout=900000,polling=1000)
    await pg.click('#enter',timeout=150000);await pg.wait_for_timeout(3000)
    await pg.evaluate("()=>document.getElementById('studioBtn').click()");await pg.wait_for_timeout(1500)
    dur=float((await pg.evaluate("()=>{const s=document.getElementById('stScrub');s.value=1000;s.dispatchEvent(new Event('input'));return document.getElementById('stT').textContent}"))[:-1])
    await pg.add_style_tag(content='body>*:not(canvas){visibility:hidden !important}#cv,canvas{visibility:visible !important}')
    res={'tier':TIER,'off':OFF,'tag':TAG,'cams':{}}
    for n,P,Tg,F in CAMS:
      await pg.evaluate(f"()=>{{window.__cam={{p:{P},t:{Tg},f:{F}}};const s=document.getElementById('stScrub');s.value={round(1000*T/dur)};s.dispatchEvent(new Event('input'))}}")
      await pg.wait_for_timeout(2500);f=f'{OUT}/claytone_t{TIER}_{n}_{TAG}.png';await pg.screenshot(path=f,timeout=180000)
      im=Image.open(f).convert('RGB');cam={}
      for kind,pts in PTS.items():
        cam[kind]=[]
        for x,z in pts:
          u,v,d=await pg.evaluate(f"()=>window.__proj({x},{z})");s=sample(im,u,v) if d<1 else None
          if s: cam[kind].append({'at':[x,z],'px':[round(u*W),round(v*H)],'rgb':s,'hex':'#%02x%02x%02x'%tuple(s)})
      res['cams'][n]=cam
    await b.close();print(json.dumps(res))
asyncio.run(main())
