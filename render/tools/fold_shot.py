# #1421 part 18: cloth-fold before/after sheet from render/players_test.html (swiftshader, WebGL fallback).
# THREE_DIR=.../node_modules/three/ OUT=/tmp python3 render/tools/fold_shot.py REPO [mode] [extra query]
# Rows: front close, side close, broadcast distance (~140 m centre-field lens). Columns: ?off=folds (before) | folds (after).
import sys,os,asyncio,mimetypes
from playwright.async_api import async_playwright
from PIL import Image,ImageDraw
OUT=os.environ.get('OUT','/tmp'); REPO=sys.argv[1]; MODE=sys.argv[2] if len(sys.argv)>2 else 'stand'; EXTRA=sys.argv[3] if len(sys.argv)>3 else ''
BEFORE=os.environ.get('BEFORE','folds')  # part 25: BEFORE=simfolds = analytic folds only vs plus the cloth sim's folds
TH=os.environ.get('THREE_DIR','node_modules/three/')  # npm i three@0.186.1 (the CDN is blocked in sessions)
# name, camera position, target, fov (the viewer's players stand on x in about -3..3, z 0)
CAMS=[('front',(.9,1.1,2.4),(.9,.95,0.),34.),('side',(-5.1,1.1,.3),(-2.7,.95,0.),34.),('broadcast',(0.,2.,26.),(0.,1.,0.),13.5)]  # broadcast: ~100 px/m, head ~23 px
async def shot(b,query,tag):
  pg=await b.new_page(viewport={'width':640,'height':480}); errs=[]; pg.on('pageerror',lambda e:errs.append(str(e)))
  async def route(r):
    u=r.request.url
    if 'cdn.jsdelivr.net/npm/three@0.186.1/' in u:
      path=TH+u.split('three@0.186.1/')[1].split('?')[0]
      return await (r.fulfill(path=path,content_type='application/javascript') if os.path.exists(path) else r.fulfill(status=404))
    if u.startswith('http://local/'):
      path=REPO+'/'+u[len('http://local/'):].split('?')[0]
      if not os.path.exists(path): return await r.fulfill(status=404)
      return await r.fulfill(path=path,content_type=mimetypes.guess_type(path)[0] or 'application/octet-stream')
    return await r.abort()
  await pg.route('**/*',route)
  await pg.goto(f'http://local/render/players_test.html?mode={MODE}{query}',wait_until='domcontentloaded',timeout=300000); await pg.wait_for_function('()=>window.T&&T.players().length>0',timeout=600000,polling=1000)
  await pg.evaluate('()=>{T.stop();T.pose(0)}'); await pg.wait_for_timeout(3000)  # folds_tsl.js loads async: let it land, then rebuild materials
  await pg.evaluate(f"()=>T.setMode('{MODE}')"); await pg.add_style_tag(content='body>*:not(#stage){display:none!important}'); await pg.wait_for_timeout(1500)
  ims=[]
  for n,p,t,f in CAMS:
    await pg.evaluate(f'()=>{{T.stop();T.ctl.enabled=false;T.cam.position.set({p[0]},{p[1]},{p[2]});T.cam.fov={f};T.cam.updateProjectionMatrix();T.ctl.target.set({t[0]},{t[1]},{t[2]});T.cam.lookAt({t[0]},{t[1]},{t[2]});T.render()}}')
    await pg.wait_for_timeout(800); fn=f'{OUT}/fold_{n}_{tag}.png'; await pg.screenshot(path=fn); ims.append(fn)
  if errs: print('page errors',query,errs[:3])
  await pg.close(); return ims
async def main():
  async with async_playwright() as p:
    b=await p.chromium.launch(executable_path='/usr/bin/google-chrome',args=['--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader','--ignore-gpu-blocklist'])
    off=await shot(b,'&off='+BEFORE+EXTRA,'off'); on=await shot(b,EXTRA,'on')  # tag names the files (any BEFORE key, #1678); await b.close()
  W,H=640,480; sheet=Image.new('RGB',(2*W,len(CAMS)*H),'white'); d=ImageDraw.Draw(sheet)
  for r,(a,c) in enumerate(zip(off,on)):
    sheet.paste(Image.open(a).convert('RGB'),(0,r*H)); sheet.paste(Image.open(c).convert('RGB'),(W,r*H))
    d.text((8,r*H+8),f'{CAMS[r][0]}  ?off={BEFORE} (before)',fill='yellow'); d.text((W+8,r*H+8),f'{CAMS[r][0]}  folds (after)',fill='yellow')
  from PIL import ImageChops
  for r,(a,c) in enumerate(zip(off,on)):  # how much of the frame the folds change (pixels with any channel moved by > 6)
    df=ImageChops.difference(Image.open(a).convert('RGB'),Image.open(c).convert('RGB')).convert('L').point(lambda v:255 if v>6 else 0)
    print(CAMS[r][0],'changed px',sum(1 for v in df.getdata() if v))
  sheet.save(f'{OUT}/fold_sheet.png'); print(f'{OUT}/fold_sheet.png')
asyncio.run(main())
