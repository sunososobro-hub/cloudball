# #1674 part 1 (owner 12-13: every fan in the same white T-shirt, only the cap colour differs). Bakes the impostor atlas (crowd_cards.js)
# with the players' real body pack loaded (as play.html does; without the pack makePlayer builds the code body, which never had the bug),
# draws one fan per figure variant, every shirt tinted pure green, and measures on Chrome's swiftshader WebGL and WebGPU backends:
#   shirt: the share of each fan's pixels that are green (tinted). A torso left out of the shirt mask stays white and fails this.
# THREE_DIR=.../node_modules/three/ [OUT=dir] python3 render/tools/crowd_shirt_probe.py REPO     (npm i three@0.186.1; CDN is blocked here)
# Exit 1 on a failure. swiftshader is not the owner's GPU, but both backends go through the same three.js render-target path.
import sys,os,asyncio,mimetypes,json
from playwright.async_api import async_playwright
from PIL import Image
REPO=sys.argv[1];TH=os.environ['THREE_DIR'];OUT=os.environ.get('OUT','');BASE='http://localhost/'
ARGS=['--enable-unsafe-webgpu','--enable-features=Vulkan','--use-vulkan=swiftshader','--use-webgpu-adapter=swiftshader','--use-angle=swiftshader','--enable-unsafe-swiftshader','--ignore-gpu-blocklist']
W,H,FANS=960,320,12         # one fan per 80 px column; the first FANS seat indices cover every figure variant (printed)
SHIRT_MIN=.12               # a seated fan's shirt (torso + sleeves) seen from the front is about a fifth of the figure's pixels
PAGE='''<!doctype html><html><body style="margin:0"><canvas id=c width=%d height=%d></canvas>
<script type="importmap">{"imports":{"three":"https://cdn.jsdelivr.net/npm/three@0.186.1/build/three.webgpu.min.js","three/webgpu":"https://cdn.jsdelivr.net/npm/three@0.186.1/build/three.webgpu.min.js","three/tsl":"https://cdn.jsdelivr.net/npm/three@0.186.1/build/three.tsl.min.js"}}</script>
<script type="module">
import * as THREE from 'three/webgpu';
const q = new URLSearchParams(location.search), P = await import('/render/players.js'), I = await import('/render/park_looks/crowd_imp.js');
let pack = false; if (!q.has('nopack')) { await P.loadPlayerAssets('/assets/'); pack = true; }
const C = await import('/render/park_looks/crowd_cards.js');
const R = new THREE.WebGPURenderer({ canvas: document.getElementById('c'), forceWebGL: q.has('gl'), antialias: false }); await R.init(); R.setSize(%d, %d, false);
const N = %d, A = []; for (let i = 0; i < N; i++) A.push((i - (N - 1) / 2) * 1.6, 0, 0, 0, 0, 1);
const cc = C.cardCrowd(new Float32Array(A), false, { hex: Array.from({ length: N }, () => 0x10b030) });
cc.setAtlas(C.bakeAtlas(R, false, false)); cc.setCount(N);
const scene = new THREE.Scene(); scene.background = new THREE.Color(0xff00ff); scene.add(cc.mesh);
const cam = new THREE.OrthographicCamera(-N * .8, N * .8, 2.4, -.8, .1, 100); cam.position.set(0, 0, 20); cam.lookAt(0, 0, 0);
cc.update(0, 20, 0, 0); R.render(scene, cam); await new Promise(r => requestAnimationFrame(r)); R.render(scene, cam); await new Promise(r => requestAnimationFrame(r));
window.DONE = { webgpu: !!R.backend.isWebGPUBackend, pack, figs: Array.from({ length: N }, (_, i) => I.fanVariant(i).fig) };
</script></body></html>'''%(W,H,W,H,FANS)
def shares(path):
  im=Image.open(path).convert('RGB');out=[]
  for i in range(FANS):
    fig=grn=0
    for x in range(i*W//FANS,(i+1)*W//FANS):
      for y in range(H):
        r,g,b=im.getpixel((x,y))
        if r>200 and b>200 and g<80: continue          # background
        fig+=1;grn+=g>1.4*r and g>1.4*b and g>50
    out.append(round(grn/fig,3) if fig else 0)
  return out
async def main():
  bad=0
  async with async_playwright() as p:
    b=await p.chromium.launch(executable_path='/usr/bin/google-chrome',args=ARGS)
    for be in ('gl','gpu'):
      pg=await b.new_page(viewport={'width':W,'height':H});logs=[]
      pg.on('pageerror',lambda e:logs.append(str(e)[:300]))
      async def route(r):
        u=r.request.url
        if 'three@0.186.1/' in u:
          path=TH+u.split('three@0.186.1/')[1].split('?')[0].replace('.min.js','.js')
          return await r.fulfill(path=path,content_type='application/javascript',headers={'access-control-allow-origin':'*'})
        if u.startswith(BASE+'probe.html'): return await r.fulfill(body=PAGE,content_type='text/html')
        if u.startswith(BASE):
          path=REPO+'/'+u[len(BASE):].split('?')[0]
          if not os.path.exists(path): return await r.fulfill(status=404)
          return await r.fulfill(path=path,content_type=mimetypes.guess_type(path)[0] or 'application/octet-stream')
        return await r.abort()
      await pg.route('**/*',route)
      await pg.goto(BASE+'probe.html?'+be)
      try: await pg.wait_for_function('window.DONE',timeout=180000)
      except Exception: print(be,'FAIL: no frame',logs);bad=1;continue
      done=json.loads(await pg.evaluate('JSON.stringify(window.DONE)'))
      shot=os.path.join(OUT or '/tmp','crowd_shirt_'+be+'.png');await pg.screenshot(path=shot)
      sh=shares(shot);ok=done['pack'] and len(set(done['figs']))==4 and min(sh)>=SHIRT_MIN;bad|=not ok
      print(be,done,'shirt share per fan',sh,'ok' if ok else f'FAIL: want every figure variant, the pack, and >= {SHIRT_MIN} of each fan tinted',logs or '')
    await b.close()
  sys.exit(bad)
asyncio.run(main())
