# #1056 park look preview shots: headless Chrome (swiftshader WebGL) screenshots of park.html?look=a|b1 at 390 px and 1280 px,
# plus the page's own frame-time meter (window.PARK_FT). The CDN is blocked in cloud sessions: three.js comes from THREE_DIR.
# THREE_DIR=.../node_modules/three/ OUT=render/park_looks/shots python3 render/tools/park_looks_shot.py REPO [looks] [t]
import sys,os,asyncio,mimetypes,json
from playwright.async_api import async_playwright
REPO=sys.argv[1];LOOKS=(sys.argv[2] if len(sys.argv)>2 else 'a,b1').split(',');T=sys.argv[3] if len(sys.argv)>3 else '10'
OUT=os.environ.get('OUT','/tmp');CAM=os.environ.get('CAM','')  # CAM=low: the eye-height shot, CAM=cf: the centre-field hero (B1)
TURF=os.environ.get('TURF','')  # TURF=0: the old blades (#1420 before/after); the file name gets _turf0
TH=os.environ.get('THREE_DIR','node_modules/three/')
SIZES=[('390',390,844,2),('1280',1280,720,1)] if not os.environ.get('ONLY1280') else [('1280',1280,720,1)]
async def shot(b,look,name,w,h,dpr,res):
  pg=await b.new_page(viewport={'width':w,'height':h},device_scale_factor=dpr);errs=[];pg.on('pageerror',lambda e:errs.append(str(e)))
  pg.on('console',lambda m:m.type=='error' and errs.append(m.text[:160]))
  async def route(r):
    u=r.request.url
    if 'cdn.jsdelivr.net/npm/three@0.186.1/' in u:
      p=TH+u.split('three@0.186.1/')[1].split('?')[0].replace('.min.js','.js')
      return await (r.fulfill(path=p,content_type='application/javascript') if os.path.exists(p) else r.fulfill(status=404))
    if u.startswith('http://local/'):
      p=REPO+'/'+u[len('http://local/'):].split('?')[0]
      if not os.path.exists(p): return await r.fulfill(status=404)
      return await r.fulfill(path=p,content_type=mimetypes.guess_type(p)[0] or 'application/octet-stream')
    return await r.abort()
  await pg.route('**/*',route)
  await pg.add_init_script("try{localStorage.setItem('zu_gl','1')}catch(e){}")
  await pg.goto(f'http://local/park.html?look={look}&t={T}'+('&cam='+CAM if CAM else '')+('&turf='+TURF if TURF else ''))
  ok=f"()=>window.PARK_FT&&window.PARK_FT.frames>={90 if look=='a' else 60}&&(window.PARK_FT.ready!==false)"
  try: await pg.wait_for_function(ok,timeout=900000,polling=2000)
  except Exception as e: errs.append('timeout '+str(e)[:80])
  f=f'{OUT}/{look}_{name}'+('_'+CAM if CAM else '')+('_turf'+TURF if TURF else '')+'.jpg';await pg.screenshot(path=f,type='jpeg',quality=82,timeout=300000)
  ft=await pg.evaluate("()=>window.PARK_FT&&window.PARK_FT.ms");hud=await pg.evaluate("()=>document.getElementById('ft').textContent")
  res.append({'look':look,'size':name,'cam':CAM,'turf':TURF,'ms':round(ft or 0,1),'hud':hud,'errs':errs[:4]});await pg.close()
async def main():
  async with async_playwright() as p:
    b=await p.chromium.launch(executable_path=os.environ.get('CHROME','/usr/bin/google-chrome'),args=(['--use-angle=d3d11','--enable-gpu','--ignore-gpu-blocklist'] if os.environ.get('GPU') else ['--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader','--ignore-gpu-blocklist']))
    res=[]
    for look in LOOKS:
      for (n,w,h,d) in SIZES: await shot(b,look,n,w,h,d,res);print(json.dumps(res[-1],ensure_ascii=False),flush=True)
    await b.close()
asyncio.run(main())
