# #1566: before / after of the ground + stand relief (render/park_looks/ground_relief.js) on the same studio frame, tiers 0 and 1.
# Before = ?off=relief. Fixed cameras (game.js placeCamera override, as studio_shot.py); swiftshader, so ms are CPU raster, not a phone.
# THREE_DIR=.../node_modules/three/ OUT=render/shots python3 render/tools/relief_shot.py REPO [T=0.5]      (npm i three@0.186.1; the CDN is blocked in sessions)
# Any other dev switch (#1615): OFF_KEY=zoomcap TAG=zoomcap_p1 [TIERS=0,1] [CAMS='[["name",[x,y,z],[tx,ty,tz],fov],...]'] -> OUT/<TAG>_tier<n>.jpg, before = ?off=<OFF_KEY>.
import sys,os,asyncio,mimetypes,json
from playwright.async_api import async_playwright
from PIL import Image,ImageDraw
REPO=sys.argv[1];T=float(sys.argv[2]) if len(sys.argv)>2 else .5
OUT=os.environ.get("OUT","render/shots");TH=os.environ.get('THREE_DIR','node_modules/three/');BASE='http://localhost/'  # localhost = dev site: ?off= applies
KEY=os.environ.get('OFF_KEY','relief');TAG=os.environ.get('TAG','relief_p2');TIERS=[int(x) for x in os.environ.get('TIERS','0,1').split(',')]
CAMS=[('cf',[1.6,16,-112],[0,0,-30],16),('low',[14,1.2,-8],[0,0,-25],50),('stand',[0,3,-50],[-55,8,-10],50)]  # centre-field pitch seat (game.js SEATS[3], wider), low infield, stands
if os.environ.get('CAMS'): CAMS=[tuple(c) for c in json.loads(os.environ['CAMS'])]
async def shoot(p,tier,off):
  b=await p.chromium.launch(executable_path='/usr/bin/google-chrome',args=['--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader','--ignore-gpu-blocklist'])
  pg=await b.new_page(viewport={'width':800,'height':450})
  async def route(r):
    u=r.request.url
    if 'cdn.jsdelivr.net/npm/three@0.186.1/' in u:
      path=TH+u.split('three@0.186.1/')[1].split('?')[0].replace('.min.js','.js')
      return await (r.fulfill(path=path,content_type='application/javascript',headers={'access-control-allow-origin':'*'}) if os.path.exists(path) else r.fulfill(status=404))
    if u.startswith(BASE):
      path=REPO+'/'+u[len(BASE):].split('?')[0]
      if not os.path.exists(path): return await r.fulfill(status=404)
      if path.endswith('render/game.js'):
        s=open(path,encoding='utf-8').read().replace('placeCamera(dt);','placeCamera(dt);if(window.__cam){const C=window.__cam;rig.rotation.set(0,0,0);rig.position.set(...C.p);camera.position.set(0,0,0);rig.updateMatrixWorld(true);camera.fov=C.f;camera.lookAt(...C.t);camera.updateProjectionMatrix()}',1)
        return await r.fulfill(body=s,content_type='application/javascript')
      return await r.fulfill(path=path,content_type=mimetypes.guess_type(path)[0] or 'application/octet-stream')
    return await r.abort()
  pg.on('pageerror',lambda e:print('ERR',e))
  await pg.route('**/*',route)
  await pg.add_init_script("try{localStorage.setItem('zu_gl','1');localStorage.setItem('zu_tier','%d')}catch(e){}"%tier)
  await pg.goto(BASE+'play.html'+('?off='+KEY if off else ''));await pg.wait_for_function("()=>!document.getElementById('enter').disabled",timeout=900000,polling=1000)
  await pg.click('#enter',timeout=150000);await pg.wait_for_timeout(3000)
  await pg.evaluate("()=>document.getElementById('studioBtn').click()");await pg.wait_for_timeout(1500)
  dur=float((await pg.evaluate("()=>{const s=document.getElementById('stScrub');s.value=1000;s.dispatchEvent(new Event('input'));return document.getElementById('stT').textContent}"))[:-1])
  await pg.add_style_tag(content='body>*:not(canvas){visibility:hidden !important}#cv,canvas{visibility:visible !important}')
  out=[]
  for n,P,Tg,F in CAMS:
    await pg.evaluate(f"()=>{{window.__cam={{p:{P},t:{Tg},f:{F}}};const s=document.getElementById('stScrub');s.value={round(1000*T/dur)};s.dispatchEvent(new Event('input'))}}")
    await pg.wait_for_timeout(2500);f=f'{OUT}/{TAG}_t{tier}_{n}_{"before" if off else "after"}.png';await pg.screenshot(path=f,timeout=180000);out.append(f)
  await b.close();return out
async def main():
  os.makedirs(OUT,exist_ok=True)
  async with async_playwright() as p:
    for tier in TIERS:
      bef,aft=await shoot(p,tier,True),await shoot(p,tier,False)
      W,H=400,225;sheet=Image.new('RGB',(2*W,len(CAMS)*H))
      for i,(a,c) in enumerate(zip(bef,aft)):
        for j,(f,lab) in enumerate(((a,'before ?off='+KEY),(c,'after'))):
          im=Image.open(f).convert('RGB').resize((W,H));ImageDraw.Draw(im).text((6,6),f'tier {tier} {CAMS[i][0]} {lab}',fill=(255,255,0));sheet.paste(im,(j*W,i*H))
      s=f'{OUT}/{TAG}_tier{tier}.jpg';sheet.save(s,quality=82);print(s)
asyncio.run(main())
